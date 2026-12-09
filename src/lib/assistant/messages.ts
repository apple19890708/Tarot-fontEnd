// AI 小助手：失敗、停止、重試時，畫面上那一則要怎麼處理（純函式，單元測試在 messages.test.ts）
// 對照後端 routes/assistant.js 的存檔規則（a92de29 之後）：
// - 新問題：出錯存成 error（正式 id），停止存成 stopped（就算還沒出字）
// - 重新產生／上網查（有 previous）：出錯不存、保留舊回答；還沒出字就停止也不存、不刪；出了字才停止 → 存成 stopped、刪掉舊回答
import type { AssistantContext } from '../../types'
import type { ChatMessage } from './useAssistant'

export const isLocalId = (id: string) => id.startsWith('local-')

// 重新產生／上網查沒有成功時，要不要把原本那則放回畫面：
// - 失敗（不論出了幾個字）：放回原本那則，附上錯誤與「再試一次」（重試時換的是原本那則）
// - 還沒出字就停止：放回原本那則，不附錯誤（不能留下空白的回答）
// - 出了字才停止：回傳 null（留著停止前寫出的部分，後端也存了這一則）
export function restoreAfterReplace(
  original: ChatMessage,
  outcome: { aborted: boolean; content: string; error?: string; retry?: ChatMessage['retry'] },
): ChatMessage | null {
  if (outcome.aborted && outcome.content.trim()) return null
  const restored: ChatMessage = { ...original, pending: false, statusLabel: undefined, error: undefined, retry: undefined }
  if (!outcome.aborted) {
    restored.error = outcome.error
    if (outcome.retry) restored.retry = { ...outcome.retry, regenerateOf: original.id }
  }
  return restored
}

// 「再試一次」要怎麼重送
// - regenerate：後端還留著一則（重新產生的原本那則，或新問題串流途中出錯存下的 error），用 regenerateOf 換掉它
//   有 retry.regenerateOf 就一律用它：畫面上這則的 id 可能是 start 事件給的新 id，但後端出錯時沒有存那一則（會 404）
// - resend：串流開始前就失敗，後端什麼都沒存；拿掉畫面上本機的這一則（和它前面本機的問題）當新問題重送
export type RetryPlan = { kind: 'regenerate'; regenerateOf: string } | { kind: 'resend'; removeQuestion: boolean }

export function planRetry(message: ChatMessage, previous?: ChatMessage): RetryPlan | null {
  if (!message.retry) return null
  if (message.retry.regenerateOf) return { kind: 'regenerate', regenerateOf: message.retry.regenerateOf }
  if (!isLocalId(message.id)) return { kind: 'regenerate', regenerateOf: message.id }
  return { kind: 'resend', removeQuestion: previous?.role === 'user' && isLocalId(previous.id) }
}

// 失敗後值不值得給「再試一次」（S2）：看後端的狀態碼，不從錯誤訊息的字判斷
// - 不給：400 格式不對、401 登出、403 沒開通、404 找不到、409 聊天室滿了／只能重新產生最後一則、429 次數用完、503 預算暫停或沒設定
//   （再試也只會再失敗一次；原因照後端原文顯示）
// - 給：409 BUSY（同一人另一則還在產生，等一下就好）、其他 5xx、網路斷線（TypeError）、串流途中斷掉或 AI 出錯（沒有狀態碼）
const FINAL_STATUSES = new Set([400, 401, 403, 404, 409, 429, 503])
export function canRetry(err: unknown) {
  const status = (err as { status?: unknown } | null)?.status
  if (typeof status !== 'number') return true
  if (status === 409 && (err as { code?: unknown }).code === 'BUSY') return true
  return !FINAL_STATUSES.has(status)
}

// 正在產生的那一則（M3）：換到別的聊天室時它不在畫面上，但串流照樣寫進這個物件；切回來時接回去
export interface StreamingEntry {
  // 新聊天室在建好之前是 null
  conversationId: string | null
  // 新問題：使用者那一則（重新產生、上網查沒有）
  question: ChatMessage | null
  answer: ChatMessage
  // 重新產生、上網查：被換掉的原本那則（後端在完成前還留著）
  replacedId?: string
}

// 載入聊天室的訊息後，正在產生的是這個聊天室的：把問題與回答接回尾端。
// 後端這時可能已經存了問題（start 之後）、還留著被換掉的舊回答，這幾則先拿掉，不要出現兩次
export function attachStreaming(loaded: ChatMessage[], entry: StreamingEntry | null, conversationId: string | null) {
  if (!entry || !conversationId || entry.conversationId !== conversationId) return loaded
  const skip = new Set([entry.answer.id, entry.replacedId, entry.question?.id].filter(Boolean))
  const rest = loaded.filter((item) => !skip.has(item.id))
  return entry.question ? [...rest, entry.question, entry.answer] : [...rest, entry.answer]
}

// 記住目前聊天室的 localStorage key：分使用者（S11），換人登入不會帶著上一個人的聊天室
export const activeStorageKey = (userId: string) => `assistant_active_conversation:${userId}`

// 送出時附上的畫面脈絡（2026-12-09 使用者決定）：
// - 真的附上紀錄、章節、案例（有 refs）才顯示「已附上」，照原樣送
// - 只有頁面名稱的頁面不顯示膠囊，送出時仍然帶 page（後端拿來當頁面名稱）；label 留空，
//   訊息上也不會寫「附上：占卜」這種 AI 其實沒看到內容的字
export const hasContextRefs = (context: AssistantContext | null | undefined) =>
  Boolean(context?.refs && Object.values(context.refs).some((value) => value !== undefined && value !== null))
export function contextToSend(context: AssistantContext | null | undefined): AssistantContext | null {
  if (!context) return null
  return hasContextRefs(context) ? context : { page: context.page, label: '' }
}
