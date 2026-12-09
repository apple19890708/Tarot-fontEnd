// AI 小助手：失敗、停止、重試時，畫面上那一則要怎麼處理（純函式，單元測試在 messages.test.ts）
// 對照後端 routes/assistant.js 的存檔規則（a92de29 之後）：
// - 新問題：出錯存成 error（正式 id），停止存成 stopped（就算還沒出字）
// - 重新產生／上網查（有 previous）：出錯不存、保留舊回答；還沒出字就停止也不存、不刪；出了字才停止 → 存成 stopped、刪掉舊回答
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
