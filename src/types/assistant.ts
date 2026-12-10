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
  // 財經新聞分頁的篩選（2026-12-10）：後端用同一份新聞資料依篩選取新聞（總數、各主題則數、最新 15 則），前端不送列表；
  // 沒有金融股市權限的帳號後端不附。openedId：正在看「新聞重點」彈窗的那一則（24 位 hex），沒開彈窗是 null
  news?: { region: 'all' | 'tw' | 'intl'; theme: string | null; watchedOnly: boolean; openedId: string | null }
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
  // AI 判斷畫面和網站資料答不了，自己上網查的（2026-12-10）；舊訊息沒有這欄，當 false
  autoSearched?: boolean
  // 使用者對這則回答的評分（2026-12-10）；只有評分，原因在 PUT 的回傳。沒給過是 null 或沒有這欄
  feedback?: AssistantFeedbackRating | null
  createdAt?: string
}

// ---- 回答的回饋（2026-12-10 使用者：「要有針對回復做出回饋，方便你後續校正」）----
export type AssistantFeedbackRating = 'up' | 'down'
// 沒幫助的原因（後端白名單；只有 down 能帶，最多 5 個）
export type AssistantFeedbackReason = 'ignoredPage' | 'offTopic' | 'wrong' | 'outdated' | 'unwantedSearch' | 'tooLong' | 'other'
// PUT /api/assistant/messages/:id/feedback 的 body：同一則重送會覆蓋；up 帶 reasons 會 400
export interface AssistantFeedbackInput {
  rating: AssistantFeedbackRating
  reasons?: AssistantFeedbackReason[]
  // 最多 500 字
  comment?: string
}
export interface AssistantFeedback {
  rating: AssistantFeedbackRating
  reasons?: AssistantFeedbackReason[]
  comment?: string | null
  updatedAt?: string
}
export interface AssistantFeedbackResponse {
  feedback: AssistantFeedback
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
