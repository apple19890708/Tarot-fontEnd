<script setup lang="ts">
// AI 小助手的對話區（計畫書 2-8）：小視窗（AssistantPanel）和歷史頁（AssistantView）共用。
// 由上往下：訊息（往上捲載入更早的）→ 聊天室太長的提示 → 輸入框（框裡上方是「已附上」、右下角是送出）→ 今天還可以問幾則
// - 輸入：Enter 送出、Shift+Enter 換行；注音選字中的 Enter 不送出；最多 1,000 字（快到時顯示字數）
// - 產生中：送出鍵就地變成「停止」（同一顆，焦點不會掉；剛送出的那一下不算停止）；換頁、收合都不會中斷（狀態在 useAssistant）。
//   產生的是別的聊天室時，這裡沒有停止鍵，只寫「另一個聊天室正在產生…」
// - 自動捲到底：只有原本就在底部附近時才跟著捲，使用者往上看舊訊息時不把他拉下來
// - 沒有 AI 權限：只顯示提示（真正的放行在後端；送了也會收到 403 的原因）
// - 次數用完、預算暫停：輸入框照常可用（名詞仍然會回網站的說明，其他問題後端回原因），下方寫幾點恢復（2026-12-09 使用者決定）
// - 讀屏：訊息區不整塊播報，另外一個隱藏的 live region 只在完成、停止、出錯時念一句
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import AssistantIcon from './AssistantIcon.vue'
import AssistantMessageItem from './AssistantMessageItem.vue'
import SkeletonBlock from '../SkeletonBlock.vue'
import { canUseAi } from '../../lib/auth'
import { contextToSend, hasContextRefs } from '../../lib/assistant/messages'
import { attachedContext, dismissContext, dismissedContext, restoreContext } from '../../lib/assistant/state'
import { actionAvailability, usageLine } from '../../lib/assistant/usage'
import { ASSISTANT_INPUT_LIMIT, useAssistant, type ChatMessage } from '../../lib/assistant/useAssistant'

const props = defineProps<{
  // 歷史頁：沒有「這個畫面」可附（看的是聊天紀錄本身）
  historyPage?: boolean
}>()

const assistant = useAssistant()
const {
  messages,
  messagesState,
  messagesError,
  olderError,
  generating,
  generatingHere,
  usage,
  activeId,
  activeConversation,
  hasOlderMessages,
  loadingOlder,
  draft,
} = assistant

const scroller = ref<HTMLElement | null>(null)
const input = ref<HTMLTextAreaElement | null>(null)

// 眼前的畫面脈絡（歷史頁沒有：看的是聊天紀錄本身）
const screen = computed(() => (props.historyPage ? null : attachedContext.value))
// 「已附上」的膠囊：只有真的附上紀錄、章節、案例（有 refs）才顯示；只有頁面名稱的頁面照樣送 page，但不顯示
const context = computed(() => (hasContextRefs(screen.value) ? screen.value : null))
// 按 × 拿掉的那一份：原位置顯示「＋ 附上」可以加回來
const dismissed = computed(() => (!props.historyPage && hasContextRefs(dismissedContext.value) ? dismissedContext.value : null))
// × 與「＋ 附上」在同一個位置輪流出現：按了之後焦點交給另一顆，用鍵盤的人可以馬上按回來
const dismissButton = ref<HTMLButtonElement | null>(null)
const restoreButton = ref<HTMLButtonElement | null>(null)
function toggleAttach(attach: boolean) {
  if (attach) restoreContext()
  else dismissContext()
  void nextTick(() => (attach ? dismissButton : restoreButton).value?.focus())
}

const lastAnswerId = computed(() => [...messages.value].reverse().find((item) => item.role === 'assistant')?.id ?? null)

// ---- 次數與能不能按 ----
const usageNote = computed(() => usageLine(usage.value))
const full = computed(() => Boolean(activeConversation.value?.full))
// 回答下方的重新產生、上網查、問 AI（M4）
const availability = computed(() => actionAvailability(usage.value, { canUseAi: canUseAi.value, full: full.value }))

// ---- 輸入 ----
const length = computed(() => draft.value.length)
const tooLong = computed(() => length.value > ASSISTANT_INPUT_LIMIT)
const canSend = computed(() => canUseAi.value && !generating.value && !full.value && draft.value.trim().length > 0 && !tooLong.value)

function submit() {
  if (!canSend.value) return
  const content = draft.value
  draft.value = ''
  void assistant.send({ content, context: contextToSend(screen.value) })
  // 拿掉只算「這一則」：送出後下一則恢復附上
  restoreContext()
  void nextTick(() => {
    resizeInput()
    scrollToBottom(true)
  })
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey) return
  // 注音、倉頡選字中按 Enter 是選字，不是送出
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  submit()
}

// 輸入框跟著內容長高，最多約 6 行（再多就在框裡捲）
function resizeInput() {
  const el = input.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 168)}px`
  // 超過 6 行才在框裡捲，一行時不要出現捲軸
  el.style.overflowY = el.scrollHeight > 168 ? 'auto' : 'hidden'
}


function onAskAi(message: ChatMessage) {
  assistant.askAiInstead(message, contextToSend(screen.value))
  restoreContext()
  void nextTick(() => scrollToBottom(true))
}

// 連按只建一個；上次的錯誤在重按時清掉
const continuing = ref(false)
const continueError = ref('')
async function continueInNew() {
  if (!activeId.value || continuing.value) return
  continuing.value = true
  continueError.value = ''
  try {
    await assistant.startNewConversation(activeId.value)
  } catch (err) {
    continueError.value = err instanceof Error ? err.message : '開新聊天室失敗'
  } finally {
    continuing.value = false
  }
}

// ---- 捲動 ----
const NEAR_BOTTOM = 80
let stick = true
function onScroll() {
  const el = scroller.value
  if (!el) return
  stick = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM
}
function scrollToBottom(force = false) {
  const el = scroller.value
  if (!el || (!force && !stick)) return
  el.scrollTop = el.scrollHeight
  stick = true
}
// 新訊息、串流中的字變多：原本在底部就跟著捲
watch(
  () => {
    const last = messages.value[messages.value.length - 1]
    return [messages.value.length, last?.content.length ?? 0, last?.statusLabel, last?.error, last?.citations?.length]
  },
  () => void nextTick(() => scrollToBottom()),
)
// 換聊天室、載完：捲到最下面
watch(
  () => [activeId.value, messagesState.value],
  () => void nextTick(() => scrollToBottom(true)),
)

// 載入更早的訊息：保持眼前那一則在原位
async function loadOlder() {
  const el = scroller.value
  const before = el ? el.scrollHeight - el.scrollTop : 0
  await assistant.loadOlderMessages()
  await nextTick()
  if (el) el.scrollTop = el.scrollHeight - before
}

// 訊息區變矮（下方的提示晚一點才出現，手機鍵盤彈出）：原本在底部就維持在底部，最後一則不會被蓋住
let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  assistant.ensureLoaded()
  void nextTick(() => scrollToBottom(true))
  if (typeof ResizeObserver !== 'undefined' && scroller.value) {
    resizeObserver = new ResizeObserver(() => scrollToBottom())
    resizeObserver.observe(scroller.value)
  }
})
onBeforeUnmount(() => resizeObserver?.disconnect())

// 讀屏（S9）：產生結束時念一句（完成、停止、出錯），不念串流中的每一段
const announcement = ref('')
watch(generating, (now, before) => {
  if (now || !before) return
  const last = [...messages.value].reverse().find((item) => item.role === 'assistant')
  if (!last) return
  announcement.value = last.error ? `出錯了：${last.error}` : last.status === 'stopped' ? '已停止產生。' : '回答完成。'
})

// 輸入框停用（聊天室滿了）時回傳 false，由呼叫端把焦點放到別的地方（S8）
function focusInput() {
  const el = input.value
  if (!el || el.disabled) return false
  el.focus()
  return true
}

// 小視窗收合時是 display: none（量不到高度、捲不了），重新打開時由 AssistantPanel 叫這個捲到最新
defineExpose({ focusInput, scrollToLatest: () => scrollToBottom(true) })

// 次要的小按鈕（載入更早、重試、開新聊天室並接續）：灰色膠囊，沒有粗框
const CHIP =
  'inline-flex h-8 cursor-pointer items-center rounded-full border border-line bg-surface px-3 text-caption text-ink-soft transition hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-hue disabled:cursor-not-allowed disabled:opacity-40'
// 輸入框裡的「已附上」：灰色小膠囊（迴紋針＋文字＋×）；拿掉後是虛線的「＋ 附上」
const PILL = 'inline-flex h-7 min-w-0 max-w-full items-center gap-1 rounded-full text-caption text-ink-soft'
// 圓形送出鍵：可送出＝重點色實心；還不能送＝淺灰實心（看起來是「還不能按」，不像壞掉）；產生中＝停止
const SEND = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-hue'
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
      <!-- 長對話裡用 Tab 不必經過每一則的按鈕：平常看不到，Tab 到它才出現 -->
      <button
        v-if="canUseAi"
        type="button"
        class="sr-only cursor-pointer focus:not-sr-only focus:mx-3 focus:mt-2 focus:rounded-lg focus:bg-raised focus:px-3 focus:py-1.5 focus:text-caption focus:text-ink focus-visible:outline-2 focus-visible:outline-accent-hue"
        @click="focusInput"
      >
        跳到輸入框
      </button>
      <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
      <!-- 訊息（沒有 AI 權限也看得到自己以前的紀錄：讀歷史只要登入） -->
      <!-- 歷史頁的對話欄很寬：每則限寬置中，一行不會長到難讀（小視窗本來就窄） -->
      <div
        ref="scroller"
        class="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4"
        :class="historyPage ? '[&>*]:mx-auto [&>*]:max-w-[40rem]' : ''"
        @scroll.passive="onScroll"
      >
        <div v-if="hasOlderMessages" class="flex flex-col items-center gap-1">
          <button type="button" :class="CHIP" :disabled="loadingOlder" @click="loadOlder">{{ loadingOlder ? '載入中…' : olderError ? '再載入一次' : '載入更早的訊息' }}</button>
          <p v-if="olderError" class="text-caption text-danger" role="alert">{{ olderError }}</p>
        </div>

        <!-- 載入中：一問一答的形狀 -->
        <div v-if="messagesState === 'loading'" class="space-y-4" aria-hidden="true">
          <template v-for="n in 2" :key="n">
            <div class="flex justify-end"><SkeletonBlock class="h-10 w-3/5 rounded-2xl" /></div>
            <div class="space-y-2">
              <SkeletonBlock class="h-4 w-full rounded" />
              <SkeletonBlock class="h-4 w-11/12 rounded" />
              <SkeletonBlock class="h-4 w-2/3 rounded" />
            </div>
          </template>
        </div>

        <div v-else-if="messagesState === 'error'" class="flex flex-wrap items-center gap-2 rounded-xl bg-danger-hue/10 px-3 py-2" role="alert">
          <p class="min-w-0 flex-1 text-body text-danger">{{ messagesError }}</p>
          <button type="button" :class="CHIP" @click="assistant.loadMessages()">重試</button>
        </div>

        <!-- 新聊天室：還沒有訊息 -->
        <div v-else-if="!messages.length" class="space-y-2 py-2">
          <p class="text-body text-ink">有什麼想問的？</p>
        </div>

        <template v-else>
          <AssistantMessageItem
            v-for="message in messages"
            :key="message.id"
            :message="message"
            :last="message.id === lastAnswerId"
            :busy="generating"
            :availability="availability"
            @regenerate="assistant.regenerate(message)"
            @search="assistant.searchWeb(message)"
            @retry="assistant.retryMessage(message)"
            @ask-ai="onAskAi(message)"
          />
        </template>
      </div>

      <!-- 沒有 AI 權限：提示，不給按了沒用的輸入框 -->
      <div v-if="!canUseAi" class="px-3 pb-3 sm:px-4">
        <div class="space-y-1 rounded-2xl bg-raised px-4 py-3">
          <p class="text-body font-medium text-ink">AI 小助手尚未開通</p>
          <p class="text-caption text-ink-muted">這項功能和 AI 解讀用同一個權限，需要管理者逐一開通，請聯絡管理者。</p>
        </div>
      </div>

      <!-- 下方：聊天室太長的提示 → 輸入框（已附上、輸入、送出）→ 次數；歷史頁和上面的訊息一樣限寬置中 -->
      <div v-else class="space-y-2 px-3 pb-3 pt-1 sm:px-4" :class="historyPage ? '[&>*]:mx-auto [&>*]:max-w-[40rem]' : ''">
        <!-- 聊天室太長（2-5）：開新聊天室並接續；滿了就不能再送出 -->
        <div v-if="activeConversation?.nearLimit || activeConversation?.full" class="flex flex-wrap items-center gap-2 rounded-xl bg-raised px-3 py-2">
          <p class="min-w-0 flex-1 text-caption text-ink-soft">
            {{ activeConversation.full ? '這個聊天室已經滿了，不能再問；開新聊天室並接續，會帶著這裡的摘要。' : '這個聊天室很長了，開一個新的會比較快，也比較省次數；新聊天室會帶著這裡的摘要。' }}
          </p>
          <button type="button" :class="CHIP" :disabled="generating || continuing" @click="continueInNew">開新聊天室並接續</button>
          <p v-if="continueError" class="w-full text-caption text-danger" role="alert">{{ continueError }}</p>
        </div>

        <!-- 一整個圓角輸入框（像主流聊天視窗的輸入區）：淺灰底，焦點時變白底、框線變重點色 -->
        <form
          class="rounded-2xl border border-line bg-raised transition focus-within:border-accent-hue focus-within:bg-surface"
          :class="full ? 'opacity-70' : ''"
          @submit.prevent="submit"
        >
          <!-- 已附上的畫面：只送定位，可以拿掉（這一則不附）；拿掉後同一個位置可以再加回來 -->
          <div v-if="context || dismissed" class="flex min-w-0 px-3 pt-2.5">
            <span v-if="context" :class="PILL" class="border border-line bg-surface pl-2 pr-0.5">
              <AssistantIcon name="paperclip" class="h-3.5 w-3.5 text-ink-muted" />
              <span class="truncate" :title="context.label">已附上：{{ context.label }}</span>
              <button
                ref="dismissButton"
                type="button"
                class="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-muted transition hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-hue"
                :aria-label="`這一則不附上「${context.label}」`"
                @click="toggleAttach(false)"
              >
                <AssistantIcon name="close" class="h-3.5 w-3.5" />
              </button>
            </span>
            <button
              v-else-if="dismissed"
              ref="restoreButton"
              type="button"
              :class="PILL"
              class="cursor-pointer border border-dashed border-ink-muted/50 px-2 transition hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-hue"
              :aria-label="`這一則附上「${dismissed.label}」`"
              @click="toggleAttach(true)"
            >
              <AssistantIcon name="plus" class="h-3.5 w-3.5" />
              <span class="truncate" :title="dismissed.label">附上：{{ dismissed.label }}</span>
            </button>
          </div>

          <div class="flex items-end gap-2 py-1.5 pl-1 pr-1.5">
            <label class="sr-only" for="assistant-input">問 AI 小助手</label>
            <textarea
              id="assistant-input"
              ref="input"
              v-model="draft"
              rows="1"
              class="min-h-10 w-0 flex-1 resize-none overflow-y-hidden bg-transparent px-2.5 py-2 font-reading text-chat text-ink placeholder:text-ink-muted focus:outline-none disabled:cursor-not-allowed"
              :placeholder="full ? '這個聊天室滿了，請開新聊天室' : '輸入問題'"
              title="Enter 送出，Shift+Enter 換行"
              :aria-invalid="tooLong"
              :disabled="full"
              @input="resizeInput"
              @keydown="onKeydown"
            />
            <!-- 送出與停止是同一顆（只換圖示與說明）：鍵盤焦點不會掉到 body；雙擊送出時第二下不算停止（useAssistant 的 STOP_GUARD_MS） -->
            <button
              :type="generatingHere ? 'button' : 'submit'"
              :class="[
                SEND,
                generatingHere
                  ? 'cursor-pointer bg-ink text-surface hover:opacity-85'
                  : canSend
                    ? 'cursor-pointer bg-accent-hue text-surface hover:opacity-90'
                    : 'cursor-not-allowed bg-line text-ink-muted',
              ]"
              class="mb-0.5"
              :disabled="!generatingHere && !canSend"
              :aria-label="generatingHere ? '停止產生' : '送出'"
              :title="generatingHere ? '停止產生' : '送出（Enter）'"
              @click="generatingHere && assistant.stop()"
            >
              <AssistantIcon v-if="generatingHere" name="stop" class="h-4 w-4" />
              <AssistantIcon v-else name="arrow-up" class="h-[18px] w-[18px]" />
            </button>
          </div>
        </form>

        <!-- 次數（2-1）放在輸入框下方：用完說明幾點恢復；月預算暫停照後端的說明 -->
        <div class="flex items-start justify-between gap-3 px-1">
          <p v-if="generating && !generatingHere" class="text-caption text-ink-muted" role="status">另一個聊天室正在產生…</p>
          <p v-else-if="usageNote" class="text-caption" :class="usageNote.danger ? 'text-danger' : 'text-ink-muted'" :role="usageNote.danger ? 'status' : undefined">
            {{ usageNote.text }}
          </p>
          <p
            v-if="length > ASSISTANT_INPUT_LIMIT * 0.8"
            class="ml-auto shrink-0 text-caption"
            :class="tooLong ? 'text-danger' : 'text-ink-muted'"
            :role="tooLong ? 'alert' : undefined"
          >
            {{ length }}／{{ ASSISTANT_INPUT_LIMIT }} 字{{ tooLong ? '，太長了' : '' }}
          </p>
        </div>
      </div>
  </div>
</template>
