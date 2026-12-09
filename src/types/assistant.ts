// v32 AI 小助手（計畫書 ../Tbackend/doc/v32-ai-assistant-plan.md 2-7）。
// 後端可能比前端舊（Cloud Run 還沒部署），新的欄位一律設成可選

// ---- 畫面脈絡（2-2）：只送「在哪一頁、看哪一筆」的 id，不送畫面上的文字；資料由後端自己查 ----
export interface AssistantContextRefs {
  // 學習手冊：章節 slug 與段落（例如 ai-readings 的 five-dating）
  guide?: { chapter: string; section?: string }
  // 本人的紀錄
  record?: { kind: 'tarot' | 'lenormand' | 'thoth'; id: string }
  // 台股代號（要有金融股市權限，後端沒權限就不附）
  stock?: { code: string }
  // 還沒保存的托特、雷諾曼結果：同該牌組 /readings/manual 的 body（托特另帶 at）；偉特塔羅第一版不支援
  draw?: { kind: 'thoth' | 'lenormand'; [key: string]: unknown }
}

export interface AssistantContext {
  // 路由名稱
  page: string
  // 輸入框上方「已附上：…」的文字（≤ 60 字），只存在訊息的 contextLabel 給歷史頁看，不送給 AI
  label: string
  refs?: AssistantContextRefs
}

// ---- 聊天室與訊息（2-6） ----
export interface AssistantConversation {
  id: string
  title: string
  pinned?: boolean
  messageCount?: number
  lastMessageAt?: string
  createdAt?: string
  // 從哪個聊天室接續過來的
  continuedFrom?: string | null
  // 聊天室快到上限（2-5，50 則或約 250k token）：輸入框上方提示「開新聊天室並接續」
  nearLimit?: boolean
  // 滿了（60 則或約 300k token）：不能再送出（409 CONVERSATION_FULL）
  full?: boolean
}

export interface AssistantCitation {
  title: string
  url: string
}

export type AssistantMessageStatus = 'complete' | 'stopped' | 'error'

export interface AssistantMessage {
  id: string
  conversationId?: string
  role: 'user' | 'assistant'
  content: string
  contextLabel?: string | null
  citations?: AssistantCitation[]
  // 上網查的時間（來源列表上的「網路資料，查詢時間 …」）
  searchedAt?: string | null
  status?: AssistantMessageStatus
  // site：網站寫好的固定答案（不扣次數）；cache：共用快取的回答；ai：這次 AI 產生（2-10 第 2、6 項）；使用者的訊息是 null
  source?: 'ai' | 'site' | 'cache' | null
  // 這則用了哪些網站工具（只有名稱）
  tools?: string[]
  // AI 覺得需要網路資料：這則下面出現「上網查」（D5）
  suggestSearch?: boolean
  // 回答因為長度上限被截斷（只有 status complete 才可能是 true；舊訊息沒有這欄，當 false）：回答下方提示
  truncated?: boolean
  createdAt?: string
}

export interface AssistantConversationsResponse {
  // 只有第一頁有：全部釘選的（最多 20 個）；conversations 不含釘選的
  pinned?: AssistantConversation[]
  conversations: AssistantConversation[]
  nextCursor?: string | null
}

export interface AssistantMessagesResponse {
  // 由新到舊；更早的用 ?before=<最舊那則的 id>
  messages: AssistantMessage[]
  hasMore?: boolean
}

export interface AssistantConversationResponse {
  conversation: AssistantConversation
}

// ---- 次數（2-1、D2、D10） ----
export interface AssistantUsage {
  // admin 是 null（不限）
  limit: number | null
  remaining: number | null
  searchLimit?: number | null
  searchRemaining?: number | null
  // 台灣時間明天 0 點（ISO）
  resetAt?: string | null
  // 月預算到了：顯示後端的說明；until 是下個月 1 日 0 點
  paused?: { scope?: 'site' | 'user'; message: string; until?: string } | null
}

// ---- 送出問題（NDJSON 串流） ----
export interface AssistantSendPayload {
  // 帶 regenerateOf 時可以省略
  content?: string
  context?: AssistantContext
  // 「上網查」（D5）
  search?: boolean
  // 重新產生（或上網查）：聊天室最後一則 AI 回答的 id；新的完成後舊的那則由後端刪掉。
  // 不用再帶 context：後端用那則問題送出時存下的定位（介面 B）
  regenerateOf?: string
  // 「還想問 → 問 AI」：略過名詞的固定答案與共用快取，直接問 AI（介面 A）
  skipFixed?: boolean
}

export type AssistantStreamEvent =
  | { type: 'start'; userMessage?: AssistantMessage; assistantMessageId?: string; conversation?: AssistantConversation }
  | { type: 'status'; label: string }
  | { type: 'delta'; text: string }
  | { type: 'citations'; items: AssistantCitation[]; searchedAt?: string | null }
  // 產生途中聊天室被刪掉時，message 與 conversation 是 null（介面 C）
  | { type: 'done'; message?: AssistantMessage | null; usage?: AssistantUsage | null; conversation?: AssistantConversation | null }
  | { type: 'error'; message: string }
