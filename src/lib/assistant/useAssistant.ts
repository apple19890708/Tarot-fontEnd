// v32 AI 小助手的共用狀態（計畫書 ../Tbackend/doc/v32-ai-assistant-plan.md 2-8）：右下角的小視窗和歷史頁（/assistant）共用同一份。
// - 狀態放在模組層級、不跟元件走：換頁、收合都不會中斷正在產生的回答；收合時回答完成在按鈕上亮小紅點（state.ts）
// - 一次只產生一則（後端同一人共用一把鎖）；停止＝中斷連線，已經寫出的部分留著，狀態是 stopped，可以重新產生
// - 產生中換到別的聊天室：回答在背景照樣寫（寫進 stream 這個物件），切回來時接回畫面（M3）；停止鍵只在那個聊天室出現
// - 換了登入的人（登出、401、換帳號）：中斷並清掉全部，不留上一個人的對話；記住的聊天室也分使用者（S11）
// - 回應晚到的（換了聊天室、重新整理列表）用 request id 丟掉
// - 文字一律是後端的：回答、固定答案、錯誤原因（403 沒開通、429 次數用完）都照原文顯示
import { computed, reactive, ref, watch } from 'vue'

import {
  createAssistantConversation,
  deleteAssistantConversation,
  fetchAssistantConversation,
  fetchAssistantConversations,
  fetchAssistantMessages,
  deleteAssistantFeedback,
  fetchAssistantUsage,
  saveAssistantFeedback,
  streamAssistantMessage,
  updateAssistantConversation,
} from '../api'
import { currentUser } from '../auth'
import { activeStorageKey, attachStreaming, canRetry, isLocalId, planRetry, restoreAfterReplace, type StreamingEntry } from './messages'
import { assistantBusy, assistantOpen, assistantPageViewing, assistantUnread } from './state'
import type { AssistantContext, AssistantConversation, AssistantFeedback, AssistantFeedbackInput, AssistantMessage, AssistantUsage } from '../../types'

// 單則輸入上限（2-5；後端也會驗證）
export const ASSISTANT_INPUT_LIMIT = 1000
// 標題列「最近的聊天室」顯示幾個
export const RECENT_COUNT = 5
// 剛送出後這麼久之內不接受停止：送出鍵和停止鍵是同一顆，雙擊送出不會變成馬上停止（S4）
export const STOP_GUARD_MS = 400

// 畫面上的一則訊息：後端的欄位＋產生中的狀態
export interface ChatMessage extends AssistantMessage {
  // 還在產生（串流中）
  pending?: boolean
  // 產生中的進度（「查牌義中」「搜尋網路中」）
  statusLabel?: string
  // 失敗原因（顯示在這則下面）
  error?: string
  // 失敗時用來重試的內容（使用者那一則的問題與設定）；再試也不會成功的錯誤（429、403…）沒有這個
  retry?: { content: string; search?: boolean; regenerateOf?: string; context?: AssistantContext; skipFixed?: boolean }
}

type LoadState = 'idle' | 'loading' | 'ready' | 'error'

// ---- 聊天室列表 ----
const conversations = ref<AssistantConversation[]>([])
const conversationsState = ref<LoadState>('idle')
const conversationsError = ref('')
// 「載入更早的聊天室」失敗（列表本身還在，另外顯示）
const moreError = ref('')
const nextCursor = ref<string | null>(null)
const loadingMore = ref(false)
let listRequest = 0
// 已經刪掉的聊天室：產生途中刪掉時，晚到的回應不會把它加回列表（S10）
const deletedIds = new Set<string>()

// ---- 目前的聊天室（null＝新聊天室，還沒送出第一題）----
const LEGACY_ACTIVE_KEY = 'assistant_active_conversation'
const activeId = ref<string | null>(null)
const messages = ref<ChatMessage[]>([])
const messagesState = ref<LoadState>('idle')
const messagesError = ref('')
// 「載入更早的訊息」失敗（訊息本身還在，另外顯示）
const olderError = ref('')
const hasOlder = ref(false)
const loadingOlder = ref(false)
let messagesRequest = 0

// ---- 輸入框的草稿：放在這裡，去到不顯示小助手的頁面（視窗被卸掉）再回來也還在 ----
const draft = ref('')

// ---- 次數 ----
const usage = ref<AssistantUsage | null>(null)

// ---- 串流 ----
let controller: AbortController | null = null
let stream: StreamingEntry | null = null
let streamStartedAt = 0
const generating = ref(false)
// 正在產生的那一則屬於哪個聊天室（新聊天室建好前是 null）
const streamingConversationId = ref<string | null>(null)
// 換人（resetAll）就加一：送出途中發現變了，就不再動畫面與列表
let epoch = 0

function readActive(userId: string) {
  try {
    // 舊版的 key 不分使用者：換人登入會帶著上一個人的聊天室，順手清掉
    localStorage.removeItem(LEGACY_ACTIVE_KEY)
    return localStorage.getItem(activeStorageKey(userId))
  } catch {
    return null
  }
}

function writeActive(id: string | null) {
  const userId = currentUser.value?.id
  if (!userId) return
  try {
    if (id) localStorage.setItem(activeStorageKey(userId), id)
    else localStorage.removeItem(activeStorageKey(userId))
  } catch {
    // 無痕或封鎖儲存：只是重新整理後不會回到同一個聊天室
  }
}

// 網路斷線時 fetch 丟的是英文的 TypeError（Failed to fetch），換成白話
const errorText = (err: unknown, fallback: string) =>
  err instanceof TypeError ? '連不上伺服器，請確認網路後再試一次。' : err instanceof Error && err.message ? err.message : fallback
const statusOf = (err: unknown) => (err as { status?: unknown } | null)?.status
const tempId = () => `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const activeConversation = computed(() => conversations.value.find((item) => item.id === activeId.value) ?? null)
// 正在產生的是眼前這個聊天室：停止鍵只在這時出現；在別的聊天室時顯示「另一個聊天室正在產生…」
const generatingHere = computed(() => generating.value && streamingConversationId.value === activeId.value)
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
  if (deletedIds.has(conversation.id)) return
  const index = conversations.value.findIndex((item) => item.id === conversation.id)
  if (index >= 0) conversations.value.splice(index, 1, { ...conversations.value[index], ...conversation })
  else conversations.value.unshift(conversation)
}

// ---- 列表 ----
async function loadConversations() {
  const id = ++listRequest
  if (!conversations.value.length) conversationsState.value = 'loading'
  conversationsError.value = ''
  moreError.value = ''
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
  moreError.value = ''
  const id = listRequest
  try {
    const result = await fetchAssistantConversations(nextCursor.value)
    if (id !== listRequest) return
    const known = new Set(conversations.value.map((item) => item.id))
    conversations.value = [...conversations.value, ...result.conversations.filter((item) => !known.has(item.id))]
    nextCursor.value = result.nextCursor ?? null
  } catch (err) {
    if (id === listRequest) moreError.value = errorText(err, '更早的聊天室讀取失敗')
  } finally {
    loadingMore.value = false
  }
}

// ---- 訊息 ----
async function loadMessages() {
  const conversationId = activeId.value
  const id = ++messagesRequest
  hasOlder.value = false
  olderError.value = ''
  if (!conversationId) {
    messages.value = []
    messagesState.value = 'ready'
    return
  }
  messages.value = []
  messagesState.value = 'loading'
  messagesError.value = ''
  // 這個聊天室不在列表已經載入的頁裡（例如記住的是很久以前的）：另外讀它的資料，標題、滿了沒有才對得上
  if (!conversations.value.some((item) => item.id === conversationId)) void refreshConversation(conversationId)
  try {
    const result = await fetchAssistantMessages(conversationId)
    if (id !== messagesRequest) return
    // 後端由新到舊，畫面由舊到新；正在產生的是這個聊天室的，接回尾端（M3）
    messages.value = attachStreaming([...result.messages].reverse(), stream, conversationId)
    hasOlder.value = Boolean(result.hasMore)
    messagesState.value = 'ready'
  } catch (err) {
    if (id !== messagesRequest) return
    // 聊天室不在了（別的裝置刪掉、舊的 id）：回到新聊天室，不要一直停在錯誤畫面
    if (statusOf(err) === 404) {
      conversations.value = conversations.value.filter((item) => item.id !== conversationId)
      selectConversation(null)
      return
    }
    messagesError.value = errorText(err, '聊天室內容讀取失敗')
    messagesState.value = 'error'
  }
}

async function loadOlderMessages() {
  const conversationId = activeId.value
  const oldest = messages.value.find((item) => !isLocalId(item.id))
  if (!conversationId || !hasOlder.value || !oldest || loadingOlder.value) return
  loadingOlder.value = true
  olderError.value = ''
  const id = messagesRequest
  try {
    const result = await fetchAssistantMessages(conversationId, oldest.id)
    if (id !== messagesRequest) return
    messages.value = [...[...result.messages].reverse(), ...messages.value]
    hasOlder.value = Boolean(result.hasMore)
  } catch (err) {
    if (id === messagesRequest) olderError.value = errorText(err, '更早的訊息讀取失敗')
  } finally {
    loadingOlder.value = false
  }
}

// 換聊天室：正在產生的回答繼續在背景寫完（後端照樣存），畫面換過去；切回來時接回去
function selectConversation(id: string | null) {
  if (id === activeId.value && messagesState.value !== 'idle' && messagesState.value !== 'error') {
    // 已經在新聊天室又按「新聊天室」：清掉畫面上留著的（例如建立聊天室就失敗的第一題）
    if (id === null && !generatingHere.value) messages.value = []
    return
  }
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
  // 「還想問 → 問 AI」：略過固定答案與共用快取（介面 A）
  skipFixed?: boolean
  // 重新產生、上網查：換掉這一則回答（不新增使用者那一則）；畫面脈絡由後端用那則問題存下的定位（介面 B）
  replace?: ChatMessage
}) {
  const content = input.content.trim()
  if (!content || generating.value) return
  generating.value = true
  assistantBusy.value = true
  const own = new AbortController()
  controller = own
  streamStartedAt = Date.now()
  const myEpoch = epoch

  let conversationId = activeId.value
  const context = input.context ?? undefined
  const retry: NonNullable<ChatMessage['retry']> = {
    content,
    search: input.search,
    regenerateOf: input.replace?.id,
    context,
    skipFixed: input.skipFixed,
  }

  // 先把問題與「產生中」放上畫面。兩則都是 reactive：換到別的聊天室時不在畫面上，串流照樣寫進來，切回來時接回去
  const question: ChatMessage | null = input.replace
    ? null
    : reactive<ChatMessage>({ id: tempId(), role: 'user', content, contextLabel: context?.label || null, createdAt: new Date().toISOString() })
  const answer = reactive<ChatMessage>({ id: tempId(), role: 'assistant', content: '', pending: true, retry })
  if (question) messages.value.push(question)
  if (input.replace) {
    const index = messages.value.findIndex((item) => item.id === input.replace!.id)
    if (index >= 0) messages.value.splice(index, 1, answer)
    else messages.value.push(answer)
  } else {
    messages.value.push(answer)
  }
  const entry: StreamingEntry = { conversationId, question, answer, replacedId: input.replace?.id }
  stream = entry
  streamingConversationId.value = conversationId
  const onScreen = () => messages.value.findIndex((item) => item.id === answer.id)

  try {
    if (!conversationId) {
      const created = await createAssistantConversation()
      // 建立聊天室的途中登出、換人：不再動畫面（停止的話下面的串流會馬上丟 AbortError）
      if (myEpoch !== epoch) return
      conversationId = created.conversation.id
      entry.conversationId = conversationId
      streamingConversationId.value = conversationId
      upsertConversation(created.conversation)
      // 送出途中沒換到別的聊天室：這個新聊天室就是目前的
      if (activeId.value === null) {
        activeId.value = conversationId
        writeActive(conversationId)
      }
    }
    const done = await streamAssistantMessage(
      conversationId,
      {
        content,
        context,
        search: input.search,
        regenerateOf: input.replace?.id,
        ...(input.skipFixed ? { skipFixed: true } : {}),
      },
      {
        signal: own.signal,
        onEvent: (event) => {
          if (event.type === 'start') {
            if (event.assistantMessageId) answer.id = event.assistantMessageId
            if (event.userMessage && question) {
              Object.assign(question, event.userMessage)
              // 產生中切回這個聊天室時，載入的訊息裡可能已經有後端存好的這一問：留畫面上這一則就好
              messages.value = messages.value.filter((item) => item === question || item.id !== question.id)
            }
            if (event.conversation) upsertConversation(event.conversation)
          } else if (event.type === 'status') {
            answer.statusLabel = event.label
          } else if (event.type === 'delta') {
            answer.content += event.text
            answer.statusLabel = undefined
          } else if (event.type === 'citations') {
            answer.citations = event.items
            answer.searchedAt = event.searchedAt ?? null
          }
        },
      },
    )
    if (myEpoch !== epoch) return
    if (done.message) Object.assign(answer, done.message)
    answer.pending = false
    answer.statusLabel = undefined
    answer.status = done.message?.status ?? 'complete'
    answer.retry = undefined
    if (done.usage) usage.value = done.usage
    if (done.conversation) upsertConversation(done.conversation)
    else touchConversation(conversationId)
    // 收合著、或在歷史頁看的不是這個聊天室：亮小紅點
    if (!assistantOpen.value && assistantPageViewing.value !== conversationId) assistantUnread.value = true
  } catch (err) {
    if (myEpoch !== epoch) return
    const aborted = own.signal.aborted
    const retryable = canRetry(err)
    // 重新產生／上網查沒有成功：後端保留了原本那則（出錯、或還沒出字就停止），畫面也放回去，不留空白或只剩錯誤的一則
    const restored = input.replace
      ? restoreAfterReplace(input.replace, {
          aborted,
          content: answer.content,
          error: errorText(err, 'AI 小助手暫時無法使用'),
          retry: retryable ? retry : undefined,
        })
      : null
    if (restored) {
      const index = onScreen()
      if (index >= 0) messages.value.splice(index, 1, restored)
    } else {
      answer.pending = false
      answer.statusLabel = undefined
      if (aborted) {
        // 使用者按停止：已經寫出的留著（後端存成 stopped）
        answer.status = 'stopped'
        answer.retry = undefined
      } else {
        answer.status = 'error'
        answer.error = errorText(err, 'AI 小助手暫時無法使用')
        // 再試也不會成功的（429 次數用完、403 沒開通、409 聊天室滿了…）不給「再試一次」（S2）
        if (!retryable) answer.retry = undefined
      }
    }
    // 失敗的原因可能是次數用完（429）、預算暫停（503）、聊天室滿了（409）；已經顯示部分內容的出錯與停止，後端照算一次：
    // 一律重抓次數（不要從錯誤訊息的字判斷有沒有扣）；停止與失敗都重抓聊天室（最後時間、則數、快滿了沒有）。
    // 刪掉聊天室造成的中斷不用抓（聊天室已經不在了）
    void loadUsage()
    if (conversationId && !deletedIds.has(conversationId)) void refreshConversation(conversationId)
  } finally {
    if (controller === own) {
      controller = null
      stream = null
      streamingConversationId.value = null
      generating.value = false
      assistantBusy.value = false
    }
  }
}

async function refreshConversation(id: string) {
  try {
    const result = await fetchAssistantConversation(id)
    upsertConversation(result.conversation)
  } catch {
    // 只是更新標題、nearLimit／full，讀不到就算了
  }
}

function touchConversation(id: string) {
  const conversation = conversations.value.find((item) => item.id === id)
  if (conversation) {
    conversation.lastMessageAt = new Date().toISOString()
    conversation.messageCount = (conversation.messageCount ?? 0) + 2
  }
}

// 使用者按停止：剛送出的那一下不算（雙擊送出）
function stop() {
  if (Date.now() - streamStartedAt < STOP_GUARD_MS) return
  controller?.abort()
}

// 失敗的那一則再試一次：用原本的內容與設定（怎麼送由 planRetry 決定，見 messages.ts）
// - 新問題串流開始前就失敗（網路斷了、伺服器錯誤）：後端沒有存這一問一答，拿掉畫面上的兩則、當成新問題重送
// - 新問題串流途中失敗：後端已經存成 status: 'error'（有正式 id），用重新產生換掉它
// - 重新產生／上網查失敗：畫面已經放回原本那則，用 regenerateOf 再換一次
function retryMessage(message: ChatMessage) {
  if (!message.retry || generating.value) return
  const { content, search, context, skipFixed } = message.retry
  const index = messages.value.findIndex((item) => item.id === message.id)
  const plan = planRetry(message, messages.value[index - 1])
  if (!plan) return
  if (plan.kind === 'regenerate') {
    // 換掉後端還留著的那一則（畫面上這則的 id 可能是後端沒存的新 id，一律用 regenerateOf）；
    // 畫面上這則不是後端留著的那則時先拿掉，新的回答才會放回原本的位置
    if (message.id !== plan.regenerateOf && index >= 0) messages.value.splice(index, 1)
    void send({ content, search, replace: { ...message, id: plan.regenerateOf } })
    return
  }
  const remove = plan.removeQuestion ? 2 : 1
  if (index >= 0) messages.value.splice(index - remove + 1, remove)
  void send({ content, context, skipFixed })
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

// 網站說明（固定答案）不夠：同一題改問 AI（會扣次數）；帶 skipFixed，後端才不會又回同一段網站說明（M2）
function askAiInstead(message: ChatMessage, context?: AssistantContext | null) {
  const question = questionOf(message)
  if (!question) return
  void send({ content: question.content, context, skipFixed: true })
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

// 回答的回饋（2026-12-10）：feedback 是 null＝收回。後端存好才更新畫面上那一則的評分；失敗丟錯誤給元件顯示原因。
// 回傳後端存下的整份回饋（含原因），收回時回傳 null。
// 送出途中換了聊天室或換了人：messages 裡找不到那一則就不動畫面（後端已經存好，下次載入會帶回來）
async function saveFeedback(messageId: string, feedback: AssistantFeedbackInput | null): Promise<AssistantFeedback | null> {
  const startedEpoch = epoch
  const saved = feedback ? (await saveAssistantFeedback(messageId, feedback)).feedback : (await deleteAssistantFeedback(messageId), null)
  if (startedEpoch === epoch) {
    const target = messages.value.find((item) => item.id === messageId)
    if (target) target.feedback = saved?.rating ?? null
  }
  return saved
}

// 刪掉正在產生的聊天室（S10）：刪掉之後停止串流（後端也不會再寫入，介面 C），晚到的回應不會把它加回列表
async function removeConversation(id: string) {
  await deleteAssistantConversation(id)
  deletedIds.add(id)
  if (stream?.conversationId === id) controller?.abort()
  conversations.value = conversations.value.filter((item) => item.id !== id)
  if (activeId.value === id) selectConversation(null)
}

// ---- 換人：清掉全部 ----
function resetAll() {
  epoch += 1
  controller?.abort()
  controller = null
  stream = null
  streamingConversationId.value = null
  listRequest += 1
  messagesRequest += 1
  conversations.value = []
  conversationsState.value = 'idle'
  conversationsError.value = ''
  moreError.value = ''
  nextCursor.value = null
  deletedIds.clear()
  messages.value = []
  messagesState.value = 'idle'
  olderError.value = ''
  hasOlder.value = false
  draft.value = ''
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
    if (lastUserId !== undefined && userId !== lastUserId) resetAll()
    // 記住的聊天室分使用者：換人時讀這個人自己的
    if (userId !== lastUserId) activeId.value = userId ? readActive(userId) : null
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
    moreError,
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
    olderError,
    hasOlderMessages: hasOlder,
    loadingOlder,
    loadMessages,
    loadOlderMessages,
    selectConversation,
    startNewConversation,
    // 送出
    draft,
    generating,
    generatingHere,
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
    // 回饋
    saveFeedback,
  }
}
