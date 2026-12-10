// AI 小助手回答的回饋（2026-12-10 使用者：「要有針對回復做出回饋，方便你後續校正」）。
// 純函式：哪些回答可以給回饋、按讚／倒讚的切換、送出前整理原因與補充說明。畫面在 AssistantFeedback.vue
// 介面（後端）：PUT／DELETE /api/assistant/messages/:id/feedback；訊息上的 feedback 只有評分（'up'｜'down'｜null）
import type { AssistantFeedbackInput, AssistantFeedbackRating, AssistantFeedbackReason } from '../../types'
import { isLocalId } from './messages'
import type { ChatMessage } from './useAssistant'

// 沒幫助的原因（後端的白名單，一起改）。searchOnly：只有上網查過的回答才問「不需要上網查」
export const FEEDBACK_REASONS: readonly { key: AssistantFeedbackReason; label: string; searchOnly?: boolean }[] = [
  { key: 'ignoredPage', label: '沒有用畫面上的資料' },
  { key: 'offTopic', label: '答非所問' },
  { key: 'wrong', label: '內容錯誤' },
  { key: 'outdated', label: '資料過時' },
  { key: 'unwantedSearch', label: '不需要上網查', searchOnly: true },
  { key: 'tooLong', label: '太長或難讀' },
  { key: 'other', label: '其他' },
]
const REASON_KEYS = new Set<string>(FEEDBACK_REASONS.map((reason) => reason.key))

// 後端的上限
export const FEEDBACK_REASONS_MAX = 5
export const FEEDBACK_COMMENT_MAX = 500

/** 這則回答要列出哪些原因：沒上網查過的不列「不需要上網查」 */
export function reasonsFor(message: Pick<ChatMessage, 'searchedAt'>) {
  return FEEDBACK_REASONS.filter((reason) => !reason.searchOnly || Boolean(message.searchedAt))
}

/**
 * 可以給回饋的回答：後端存下來的 AI 回答（id 不是前端暫時的 local-…）、產生完。
 * 完成、停止、出錯的都可以（後端的說明）；網站說明、共用快取的回答也可以（寫錯一樣要校正）
 */
export function canGiveFeedback(message: Pick<ChatMessage, 'id' | 'role' | 'pending'>) {
  return message.role === 'assistant' && !message.pending && Boolean(message.id) && !isLocalId(message.id)
}

/** 按了讚或倒讚之後要送什麼：再按一次同一顆＝收回（null）；換一顆時不帶原因（up 帶原因後端會 400） */
export function toggleRating(current: AssistantFeedbackRating | null | undefined, clicked: AssistantFeedbackRating): AssistantFeedbackInput | null {
  if (current === clicked) return null
  return { rating: clicked }
}

/** 已經選了幾個原因時，其他沒選的還能不能按（最多 5 個） */
export function reasonSelectable(selected: readonly string[], key: string) {
  return selected.includes(key) || selected.length < FEEDBACK_REASONS_MAX
}

/** 倒讚之後補上的原因與說明：原因只留白名單裡的、不重複、最多 5 個；說明去掉頭尾空白、截到上限，空的不送 */
export function downFeedback(reasons: readonly string[], comment: string): AssistantFeedbackInput {
  const payload: AssistantFeedbackInput = { rating: 'down' }
  const kept = [...new Set(reasons.filter((key) => REASON_KEYS.has(key)))].slice(0, FEEDBACK_REASONS_MAX) as AssistantFeedbackReason[]
  if (kept.length) payload.reasons = kept
  const text = comment.trim().slice(0, FEEDBACK_COMMENT_MAX)
  if (text) payload.comment = text
  return payload
}
