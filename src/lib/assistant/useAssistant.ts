// v32 AI 小助手的共用狀態（計畫書 ../Tbackend/doc/v32-ai-assistant-plan.md 2-8）：右下角的小視窗和歷史頁（/assistant）共用同一份。
// - 狀態放在模組層級、不跟元件走：換頁、收合都不會中斷正在產生的回答；收合時回答完成在按鈕上亮小紅點（state.ts）
// - 一次只產生一則（後端同一人共用一把鎖）；停止＝中斷連線，已經寫出的部分留著，狀態是 stopped，可以重新產生
// - 換了登入的人（登出、401、換帳號）：中斷並清掉全部，不留上一個人的對話
// - 回應晚到的（換了聊天室、重新整理列表）用 request id 丟掉
// - 文字一律是後端的：回答、固定答案、錯誤原因（403 沒開通、429 次數用完）都照原文顯示
import { computed, ref, watch } from 'vue'

import {
  createAssistantConversation,
  deleteAssistantConversation,
  fetchAssistantConversation,
  fetchAssistantConversations,
  fetchAssistantMessages,
  fetchAssistantUsage,
  streamAssistantMessage,
  updateAssistantConversation,
} from '../api'
import { currentUser } from '../auth'
import { planRetry, restoreAfterReplace } from './messages'
import { assistantBusy, assistantOpen, assistantPageViewing, assistantUnread } from './state'
import type { AssistantContext, AssistantConversation, AssistantMessage, AssistantUsage } from '../../types'

// 單則輸入上限（2-5；後端也會驗證）
export const ASSISTANT_INPUT_LIMIT = 1000
// 標題列「最近的聊天室」顯示幾個
export const RECENT_COUNT = 5

// 畫面上的一則訊息：後端的欄位＋產生中的狀態
export interface ChatMessage extends AssistantMessage {
  // 還在產生（串流中）
  pending?: boolean
  // 產生中的進度（「查牌義中」「搜尋網路中」）
  statusLabel?: string
  // 失敗原因（顯示在這則下面，附重試）
  error?: string
  // 失敗時用來重試的內容（使用者那一則的問題與設定）
  retry?: { content: string; search?: boolean; regenerateOf?: string; context?: AssistantContext }
}

type LoadState = 'idle' | 'loading' | 'ready' | 'error'

// ---- 聊天室列表 ----
const conversations = ref<AssistantConversation[]>([])
const conversationsState = ref<LoadState>('idle')
const conversationsError = ref('')
const nextCursor = ref<string | null>(null)
const loadingMore = ref(false)
let listRequest = 0

// ---- 目前的聊天室（null＝新聊天室，還沒送出第一題）----
const ACTIVE_KEY = 'assistant_active_conversation'
const activeId = ref<string | null>(readActive())
const messages = ref<ChatMessage[]>([])
const messagesState = ref<LoadState>('idle')
const messagesError = ref('')
const hasOlder = ref(false)
const loadingOlder = ref(false)
let messagesRequest = 0

// ---- 次數 ----
const usage = ref<AssistantUsage | null>(null)

// ---- 串流 ----
let controller: AbortController | null = null
const generating = ref(false)

function readActive() {
  try {
    return localStorage.getItem(ACTIVE_KEY)
  } catch {
    return null
  }
}

function writeActive(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_KEY, id)
    else localStorage.removeItem(ACTIVE_KEY)
  } catch {
    // 無痕或封鎖儲存：只是重新整理後不會回到同一個聊天室
  }
}

// 網路斷線時 fetch 丟的是英文的 TypeError（Failed to fetch），換成白話
const errorText = (err: unknown, fallback: string) =>
  err instanceof TypeError ? '連不上伺服器，請確認網路後再試一次。' : err instanceof Error && err.message ? err.message : fallback
const tempId = () => `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const activeConversation = computed(() => conversations.value.find((item) => item.id === activeId.value) ?? null)
// 釘選的排前面，其餘照最後活動時間（和後端的順序一樣，本機改過的也照這個排）
const sortedConversations = computed(() =>
  [...conversations.value].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
    return (b.lastMessageAt ?? b.createdAt ?? '').localeCompare(a.lastMessageAt ?? a.createdAt ?? '')
  }),
)
const recentConversations = computed(() =>
  [...conversations.value]
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt ?? '').localeCompare(a.lastMessageAt ?? a.createdAt ?? ''))
    .slice(0, RECENT_COUNT),
)

function upsertConversation(conversation: AssistantConversation) {
  const index = conversations.value.findIndex((item) => item.id === conversation.id)
  if (index >= 0) conversations.value.splice(index, 1, { ...conversations.value[index], ...conversation })
  else conversations.value.unshift(conversation)
}

// ---- 列表 ----
async function loadConversations() {
  const id = ++listRequest
  if (!conversations.value.length) conversationsState.value = 'loading'
  conversationsError.value = ''
  try {
    const result = await fetchAssistantConversations()
    if (id !== listRequest) return
    // 第一頁另外附全部釘選的（conversations 不含釘選的）。
    // 產生中、剛開的聊天室可能還不在後端的第一頁：保留本機已有、後端沒回的那幾個
    const fresh = [...(result.pinned ?? []), ...result.conversations]
    const keep = conversations.value.filter((item) => !fresh.some((entry) => entry.id === item.id) && item.id === activeId.value)
    conversations.value = [...keep, ...fresh]
    nextCursor.value = result.nextCursor ?? null
    conversationsState.value = 'ready'
    // 記住的聊天室已經被刪了（別的裝置）：回到新聊天室
    if (activeId.value && !conversations.value.some((item) => item.id === activeId.value) && !result.nextCursor) {
      selectConversation(null)
    }
  } catch (err) {
    if (id !== listRequest) return
    conversationsError.value = errorText(err, '聊天室列表讀取失敗')
    conversationsState.value = 'error'
  }
}

async function loadMoreConversations() {
  if (!nextCursor.value || loadingMore.value) return
  loadingMore.value = true
  const id = listRequest
  try {
    const result = await fetchAssistantConversations(nextCursor.value)
    if (id !== listRequest) return
    const known = new Set(conversations.value.map((item) => item.id))
    conversations.value = [...conversations.value, ...result.conversations.filter((item) => !known.has(item.id))]
    nextCursor.value = result.nextCursor ?? null
  } catch (err) {
    conversationsError.value = errorText(err, '聊天室列表讀取失敗')
  } finally {
    loadingMore.value = false
  }
}

// ---- 訊息 ----
async function loadMessages() {
  const conversationId = activeId.value
  const id = ++messagesRequest
  hasOlder.value = false
  if (!conversationId) {
    messages.value = []
    messagesState.value = 'ready'
    return
  }
  messages.value = []
  messagesState.value = 'loading'
  messagesError.value = ''
  try {
    const result = await fetchAssistantMessages(conversationId)
    if (id !== messagesRequest) return
    // 後端由新到舊，畫面由舊到新
    messages.value = [...result.messages].reverse()
    hasOlder.value = Boolean(result.hasMore)
    messagesState.value = 'ready'
  } catch (err) {
    if (id !== messagesRequest) return
    messagesError.value = errorText(err, '對話讀取失敗')
    messagesState.value = 'error'
  }
}

async function loadOlderMessages() {
  const conversationId = activeId.value
  const oldest = messages.value.find((item) => !item.id.startsWith('local-'))
  if (!conversationId || !hasOlder.value || !oldest || loadingOlder.value) return
  loadingOlder.value = true
  const id = messagesRequest
  try {
    const result = await fetchAssistantMessages(conversationId, oldest.id)
    if (id !== messagesRequest) return
    messages.value = [...[...result.messages].reverse(), ...messages.value]
    hasOlder.value = Boolean(result.hasMore)
  } catch (err) {
    messagesError.value = errorText(err, '對話讀取失敗')
  } finally {
    loadingOlder.value = false
  }
}

// 換聊天室：正在產生的回答繼續在背景寫完（後端照樣存），畫面換過去
function selectConversation(id: string | null) {
  if (id === activeId.value && messagesState.value !== 'idle' && messagesState.value !== 'error') return
  activeId.value = id
  writeActive(id)
  void loadMessages()
}

// 開新聊天室：先不建（送出第一題時才建），避免留下空的聊天室；接續（continueFrom）要馬上建，後端才帶得到摘要
async function startNewConversation(continueFrom?: string) {
  if (!continueFrom) {
    selectConversation(null)
    return
  }
  const result = await createAssistantConversation(continueFrom)
  upsertConversation(result.conversation)
  selectConversation(result.conversation.id)
}

// ---- 次數 ----
async function loadUsage() {
  try {
    usage.value = await fetchAssistantUsage()
  } catch {
    // 讀不到就不顯示剩幾則；送出時後端照樣會擋
  }
}

// ---- 送出、停止、重新產生 ----
async function send(input: {
  content: string
  context?: AssistantContext | null
  search?: boolean
  // 重新產生、上網查：換掉這一則回答（不新增使用者那一則）
  replace?: ChatMessage
}) {
  const content = input.content.trim()
  if (!content || generating.value) return
  generating.value = true
  assistantBusy.value = true
  const own = new AbortController()
  controller = own

  let conversationId = activeId.value
  const context = input.context ?? undefined
  const retry = {
    content,
    search: input.search,
    regenerateOf: input.replace?.id,
    context,
  }

  // 先把問題與「產生中」放上畫面
  let userMessage: ChatMessage | null = null
  if (!input.replace) {
    userMessage = { id: tempId(), role: 'user', content, contextLabel: context?.label ?? null, createdAt: new Date().toISOString() }
    messages.value.push(userMessage)
  }
  const answer: ChatMessage = { id: tempId(), role: 'assistant', content: '', pending: true, retry }
  if (input.replace) {
    const index = messages.value.findIndex((item) => item.id === input.replace!.id)
    if (index >= 0) messages.value.splice(index, 1, answer)
    else messages.value.push(answer)
  } else {
    messages.value.push(answer)
  }
  // 之後都改 messages 裡的那一個（reactive proxy），畫面才會跟著變
  const live = () => messages.value.find((item) => item.id === answer.id)

  try {
    if (!conversationId) {
      const created = await createAssistantConversation()
      conversationId = created.conversation.id
      upsertConversation(created.conversation)
      // 送出途中沒換到別的聊天室：這個新聊天室就是目前的
      if (activeId.value === null) {
        activeId.value = conversationId
        writeActive(conversationId)
      }
    }
    const done = await streamAssistantMessage(
      conversationId,
      { content, context, search: input.search, regenerateOf: input.replace?.id },
      {
        signal: own.signal,
        onEvent: (event) => {
          const target = live()
          if (!target) return
          if (event.type === 'start') {
            if (event.assistantMessageId) target.id = event.assistantMessageId
            if (event.userMessage && userMessage) {
              const mine = messages.value.find((item) => item.id === userMessage!.id)
              if (mine) Object.assign(mine, event.userMessage)
            }
            if (event.conversation) upsertConversation(event.conversation)
          } else if (event.type === 'status') {
            target.statusLabel = event.label
          } else if (event.type === 'delta') {
            target.content += event.text
            target.statusLabel = undefined
          } else if (event.type === 'citations') {
            target.citations = event.items
            target.searchedAt = event.searchedAt ?? null
          }
        },
      },
    )
    const target = live()
    if (target) {
      if (done.message) Object.assign(target, done.message)
      target.pending = false
      target.statusLabel = undefined
      target.status = done.message?.status ?? 'complete'
      target.retry = undefined
    }
    if (done.usage) usage.value = done.usage
    if (done.conversation) upsertConversation(done.conversation)
    else touchConversation(conversationId)
    // 收合著、或在歷史頁看的不是這個聊天室：亮小紅點
    if (!assistantOpen.value && assistantPageViewing.value !== conversationId) assistantUnread.value = true
  } catch (err) {
    const target = live()
    // 重新產生／上網查沒有成功：後端保留了原本那則（出錯、或還沒出字就停止），畫面也放回去，不留空白或只剩錯誤的一則
    const restored =
      target && input.replace
        ? restoreAfterReplace(input.replace, {
            aborted: own.signal.aborted,
            content: target.content,
            error: errorText(err, 'AI 小助手暫時無法使用'),
            retry,
          })
        : null
    if (target && restored) {
      const index = messages.value.findIndex((item) => item.id === target.id)
      if (index >= 0) messages.value.splice(index, 1, restored)
    } else if (target) {
      target.pending = false
      target.statusLabel = undefined
      if (own.signal.aborted) {
        // 使用者按停止：已經寫出的留著（後端存成 stopped）
        target.status = 'stopped'
      } else {
        target.status = 'error'
        target.error = errorText(err, 'AI 小助手暫時無法使用')
      }
    }
    // 失敗的原因可能是次數用完（429）、預算暫停（503）、聊天室滿了（409）；已經顯示部分內容的出錯與停止，後端照算一次：
    // 一律重抓次數（不要從錯誤訊息的字判斷有沒有扣），失敗時另外重抓聊天室
    void loadUsage()
    if (!own.signal.aborted && conversationId) void refreshConversation(conversationId)
  } finally {
    if (controller === own) controller = null
    generating.value = false
    assistantBusy.value = false
  }
}

async function refreshConversation(id: string) {
  try {
    const result = await fetchAssistantConversation(id)
    upsertConversation(result.conversation)
  } catch {
    // 只是更新 nearLimit／full，讀不到就算了
  }
}

function touchConversation(id: string) {
  const conversation = conversations.value.find((item) => item.id === id)
  if (conversation) {
    conversation.lastMessageAt = new Date().toISOString()
    conversation.messageCount = (conversation.messageCount ?? 0) + 2
  }
}

function stop() {
  controller?.abort()
}

// 失敗的那一則再試一次：用原本的內容與設定（怎麼送由 planRetry 決定，見 messages.ts）
// - 新問題串流開始前就失敗（次數用完、沒開通、網路斷了）：後端沒有存這一問一答，拿掉畫面上的兩則、當成新問題重送
// - 新問題串流途中失敗：後端已經存成 status: 'error'（有正式 id），用重新產生換掉它
// - 重新產生／上網查失敗：畫面已經放回原本那則，用 regenerateOf 再換一次
function retryMessage(message: ChatMessage) {
  if (!message.retry || generating.value) return
  const { content, search, context } = message.retry
  const index = messages.value.findIndex((item) => item.id === message.id)
  const plan = planRetry(message, messages.value[index - 1])
  if (!plan) return
  if (plan.kind === 'regenerate') {
    // 換掉後端還留著的那一則（畫面上這則的 id 可能是後端沒存的新 id，一律用 regenerateOf）；
    // 畫面上這則不是後端留著的那則時先拿掉，新的回答才會放回原本的位置
    if (message.id !== plan.regenerateOf && index >= 0) messages.value.splice(index, 1)
    void send({ content, search, context, replace: { ...message, id: plan.regenerateOf } })
    return
  }
  const remove = plan.removeQuestion ? 2 : 1
  if (index >= 0) messages.value.splice(index - remove + 1, remove)
  void send({ content, context })
}

// 找出這則回答對應的問題（前一則使用者訊息）
function questionOf(message: ChatMessage) {
  const index = messages.value.findIndex((item) => item.id === message.id)
  for (let i = index - 1; i >= 0; i -= 1) {
    if (messages.value[i]!.role === 'user') return messages.value[i]!
  }
  return null
}

function regenerate(message: ChatMessage) {
  const question = questionOf(message)
  if (!question) return
  void send({ content: question.content, replace: message })
}

// 「上網查」（D5）：同一題帶 search 重新回答
function searchWeb(message: ChatMessage) {
  const question = questionOf(message)
  if (!question) return
  void send({ content: question.content, search: true, replace: message })
}

// 網站說明（固定答案）不夠：同一題改問 AI（會扣次數）
function askAiInstead(message: ChatMessage, context?: AssistantContext | null) {
  const question = questionOf(message)
  if (!question) return
  void send({ content: question.content, context })
}

// ---- 改名、釘選、刪除 ----
async function renameConversation(id: string, title: string) {
  const result = await updateAssistantConversation(id, { title })
  upsertConversation(result.conversation)
}

async function togglePin(id: string) {
  const current = conversations.value.find((item) => item.id === id)
  const result = await updateAssistantConversation(id, { pinned: !current?.pinned })
  upsertConversation(result.conversation)
}

async function removeConversation(id: string) {
  await deleteAssistantConversation(id)
  conversations.value = conversations.value.filter((item) => item.id !== id)
  if (activeId.value === id) selectConversation(null)
}

// ---- 換人：清掉全部 ----
function resetAll() {
  controller?.abort()
  controller = null
  listRequest += 1
  messagesRequest += 1
  conversations.value = []
  conversationsState.value = 'idle'
  nextCursor.value = null
  messages.value = []
  messagesState.value = 'idle'
  hasOlder.value = false
  usage.value = null
  generating.value = false
  assistantBusy.value = false
  assistantUnread.value = false
  // 登出時收起來：Launcher 會在同一輪被卸載，不一定來得及自己收合，下次登入不要一進來就打開
  assistantOpen.value = false
}

let lastUserId: string | null | undefined
watch(
  () => currentUser.value?.id ?? null,
  (userId) => {
    if (lastUserId !== undefined && userId !== lastUserId) {
      resetAll()
      activeId.value = null
      writeActive(null)
    }
    lastUserId = userId
  },
  { immediate: true },
)

// 第一次用到（打開小視窗、進歷史頁）時載入列表、目前的聊天室與次數
function ensureLoaded() {
  if (!currentUser.value) return
  if (conversationsState.value === 'idle') void loadConversations()
  if (messagesState.value === 'idle') void loadMessages()
  if (!usage.value) void loadUsage()
}

export function useAssistant() {
  return {
    // 列表
    conversations,
    sortedConversations,
    recentConversations,
    conversationsState,
    conversationsError,
    hasMoreConversations: computed(() => Boolean(nextCursor.value)),
    loadingMore,
    loadConversations,
    loadMoreConversations,
    // 目前的聊天室
    activeId,
    activeConversation,
    messages,
    messagesState,
    messagesError,
    hasOlderMessages: hasOlder,
    loadingOlder,
    loadMessages,
    loadOlderMessages,
    selectConversation,
    startNewConversation,
    // 送出
    generating,
    send,
    stop,
    retryMessage,
    regenerate,
    searchWeb,
    askAiInstead,
    // 次數
    usage,
    loadUsage,
    // 管理
    renameConversation,
    togglePin,
    removeConversation,
    ensureLoaded,
  }
}
