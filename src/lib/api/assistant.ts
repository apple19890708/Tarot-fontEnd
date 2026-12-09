// v32 AI 小助手（計畫書 ../Tbackend/doc/v32-ai-assistant-plan.md 2-7）：/api/assistant 全部要登入，只看得到自己的
import type {
  AssistantConversation,
  AssistantConversationResponse,
  AssistantConversationsResponse,
  AssistantMessagesResponse,
  AssistantQuickAnswersResponse,
  AssistantSendPayload,
  AssistantStreamEvent,
  AssistantUsage,
} from '../../types'

import { postStream, request } from './client'

const BASE = '/api/assistant'

export function fetchAssistantConversations(cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
  return request<AssistantConversationsResponse>(`${BASE}/conversations${query}`)
}

// 開新聊天室；continueFrom：帶著舊聊天室的摘要接續（2-5）
export function createAssistantConversation(continueFrom?: string) {
  return request<AssistantConversationResponse>(`${BASE}/conversations`, {
    method: 'POST',
    body: JSON.stringify(continueFrom ? { continueFrom } : {}),
  })
}

export function fetchAssistantConversation(id: string) {
  return request<AssistantConversationResponse>(`${BASE}/conversations/${encodeURIComponent(id)}`)
}

// 由新到舊，每頁 30 則；before 是目前最舊那則的 id
export function fetchAssistantMessages(id: string, before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : ''
  return request<AssistantMessagesResponse>(`${BASE}/conversations/${encodeURIComponent(id)}/messages${query}`)
}

export function updateAssistantConversation(id: string, changes: Partial<Pick<AssistantConversation, 'title' | 'pinned'>>) {
  return request<AssistantConversationResponse>(`${BASE}/conversations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  })
}

export function deleteAssistantConversation(id: string) {
  return request<{ deleted: boolean }>(`${BASE}/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function fetchAssistantUsage() {
  return request<AssistantUsage>(`${BASE}/usage`)
}

// 全部頁面的快速提問與名詞清單（D11，不含答案；後端帶 ETag，瀏覽器自己處理 304）
export function fetchAssistantQuickAnswers() {
  return request<AssistantQuickAnswersResponse>(`${BASE}/quick-answers`)
}

// 送出問題：NDJSON 串流（start／status／delta／citations／done／error）。停止＝中斷連線
export function streamAssistantMessage(
  conversationId: string,
  payload: AssistantSendPayload,
  options: { signal: AbortSignal; onEvent: (event: Exclude<AssistantStreamEvent, { type: 'done' } | { type: 'error' }>) => void },
) {
  return postStream<AssistantStreamEvent>(`${BASE}/conversations/${encodeURIComponent(conversationId)}/messages`, payload, {
    signal: options.signal,
    label: 'AI 小助手',
    unauthorizedMessage: '請先登入才能使用 AI 小助手。',
    onEvent: options.onEvent,
  })
}
