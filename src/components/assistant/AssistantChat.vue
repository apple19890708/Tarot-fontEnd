<script setup lang="ts">
// AI 小助手的對話區（計畫書 2-8）：小視窗（AssistantPanel）和歷史頁（AssistantView）共用。
// 由上往下：訊息（往上捲載入更早的）→ 聊天室太長的提示 → 快速提問 → 「已附上：…」→ 今天還可以問幾則 → 輸入框
// - 輸入：Enter 送出、Shift+Enter 換行；注音選字中的 Enter 不送出；最多 1,000 字（快到時顯示字數）
// - 產生中：送出鍵變成「停止」；換頁、收合都不會中斷（狀態在 useAssistant）
// - 自動捲到底：只有原本就在底部附近時才跟著捲，使用者往上看舊訊息時不把他拉下來
// - 沒有 AI 權限：只顯示提示（真正的放行在後端；送了也會收到 403 的原因）
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import AssistantMessageItem from './AssistantMessageItem.vue'
import SkeletonBlock from '../SkeletonBlock.vue'
import { canUseAi } from '../../lib/auth'
import { attachedContext, dismissContext, dismissedContext, restoreContext, screenContext } from '../../lib/assistant/state'
import { ASSISTANT_INPUT_LIMIT, useAssistant, type ChatMessage } from '../../lib/assistant/useAssistant'

const props = defineProps<{
  // 歷史頁：沒有「這個畫面」可附（看的是聊天紀錄本身），也不顯示快速提問
  historyPage?: boolean
}>()

const assistant = useAssistant()
const { messages, messagesState, messagesError, generating, usage, activeId, activeConversation, hasOlderMessages, loadingOlder } = assistant

const draft = ref('')
const scroller = ref<HTMLElement | null>(null)
const input = ref<HTMLTextAreaElement | null>(null)

const context = computed(() => (props.historyPage ? null : attachedContext.value))
// 按 × 拿掉的那一份：原位置顯示「＋ 附上」可以加回來
const dismissed = computed(() => (props.historyPage ? null : dismissedContext.value))
// × 與「＋ 附上」在同一個位置輪流出現：按了之後焦點交給另一顆，用鍵盤的人可以馬上按回來
const dismissButton = ref<HTMLButtonElement | null>(null)
const restoreButton = ref<HTMLButtonElement | null>(null)
function toggleAttach(attach: boolean) {
  if (attach) restoreContext()
  else dismissContext()
  void nextTick(() => (attach ? dismissButton : restoreButton).value?.focus())
}
const page = computed(() => (props.historyPage ? '' : (screenContext.value?.page ?? '')))
const prompts = computed(() => (page.value ? (assistant.promptsByPage.value[page.value] ?? []) : []))
watch(
  page,
  (value) => {
    if (value && canUseAi.value) void assistant.loadPrompts()
  },
  { immediate: true },
)

const lastAnswerId = computed(() => [...messages.value].reverse().find((item) => item.role === 'assistant')?.id ?? null)

// ---- 次數 ----
// remaining 是 null＝不限（管理者）
const usedUp = computed(() => usage.value?.remaining !== null && usage.value?.remaining !== undefined && usage.value.remaining <= 0)
const outOfQuota = computed(() => Boolean(usage.value?.paused) || usedUp.value)
const resetText = computed(() => {
  const value = usage.value?.resetAt
  if (!value) return '明天'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '明天'
  const time = date.toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false })
  return `明天 ${time} `
})

// ---- 輸入 ----
const length = computed(() => draft.value.length)
const tooLong = computed(() => length.value > ASSISTANT_INPUT_LIMIT)
const full = computed(() => Boolean(activeConversation.value?.full))
const canSend = computed(
  () => canUseAi.value && !generating.value && !outOfQuota.value && !full.value && draft.value.trim().length > 0 && !tooLong.value,
)

function submit() {
  if (!canSend.value) return
  const content = draft.value
  draft.value = ''
  void assistant.send({ content, context: context.value })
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

function askQuick(prompt: { id: string; question: string }) {
  if (generating.value || !canUseAi.value || full.value) return
  void assistant.send({ content: prompt.question, quickId: prompt.id, context: context.value })
  restoreContext()
  void nextTick(() => scrollToBottom(true))
}

function onAskAi(message: ChatMessage) {
  assistant.askAiInstead(message, context.value)
  restoreContext()
  void nextTick(() => scrollToBottom(true))
}

async function continueInNew() {
  if (!activeId.value) return
  try {
    await assistant.startNewConversation(activeId.value)
  } catch (err) {
    continueError.value = err instanceof Error ? err.message : '開新聊天室失敗'
  }
}
const continueError = ref('')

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

// 訊息區變矮（下方的快速提問、提示晚一點才出現，手機鍵盤彈出）：原本在底部就維持在底部，最後一則不會被蓋住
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

// 小視窗收合時是 display: none（量不到高度、捲不了），重新打開時由 AssistantPanel 叫這個捲到最新
defineExpose({ focusInput: () => input.value?.focus(), scrollToLatest: () => scrollToBottom(true) })

const CHIP = 'cursor-pointer border border-line bg-surface px-2.5 py-1 text-left text-button text-ink-soft transition hover:bg-tint/10 hover:text-ink active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60'
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
      <!-- 訊息（沒有 AI 權限也看得到自己以前的紀錄：讀歷史只要登入） -->
      <div ref="scroller" class="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4" aria-live="polite" @scroll.passive="onScroll">
        <div v-if="hasOlderMessages" class="flex justify-center">
          <button type="button" :class="CHIP" :disabled="loadingOlder" @click="loadOlder">{{ loadingOlder ? '載入中…' : '載入更早的訊息' }}</button>
        </div>

        <!-- 載入中：一問一答的形狀 -->
        <div v-if="messagesState === 'loading'" class="space-y-4" aria-hidden="true">
          <template v-for="n in 2" :key="n">
            <div class="flex justify-end"><SkeletonBlock class="h-10 w-3/5 rounded-none" /></div>
            <div class="space-y-2">
              <SkeletonBlock class="h-4 w-full rounded-none" />
              <SkeletonBlock class="h-4 w-11/12 rounded-none" />
              <SkeletonBlock class="h-4 w-2/3 rounded-none" />
              <SkeletonBlock class="h-8 w-20 rounded-none" />
            </div>
          </template>
        </div>

        <div v-else-if="messagesState === 'error'" class="flex flex-wrap items-center gap-2 border border-danger-hue/40 bg-danger-hue/10 px-3 py-2" role="alert">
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
            @regenerate="assistant.regenerate(message)"
            @search="assistant.searchWeb(message)"
            @retry="assistant.retryMessage(message)"
            @ask-ai="onAskAi(message)"
          />
        </template>
      </div>

      <!-- 沒有 AI 權限：提示，不給按了沒用的輸入框 -->
      <div v-if="!canUseAi" class="space-y-1 border-t border-line bg-tint/5 px-4 py-3">
        <p class="text-body font-medium text-ink">AI 小助手尚未開通</p>
        <p class="text-caption text-ink-muted">這項功能和 AI 解讀用同一個權限，需要管理者逐一開通，請聯絡管理者。</p>
      </div>

      <!-- 下方：提示、快速提問、已附上、次數、輸入框 -->
      <div v-else class="space-y-2 border-t border-line px-3 py-2 sm:px-4">
        <!-- 聊天室太長（2-5）：開新聊天室並接續；滿了就不能再送出 -->
        <div v-if="activeConversation?.nearLimit || activeConversation?.full" class="flex flex-wrap items-center gap-2 border border-warn/40 bg-tint/5 px-3 py-2">
          <p class="min-w-0 flex-1 text-caption text-ink-soft">
            {{ activeConversation.full ? '這個聊天室已經滿了，不能再問；開新聊天室並接續，會帶著這裡的摘要。' : '這個聊天室很長了，開一個新的會比較快，也比較省次數；新聊天室會帶著這裡的摘要。' }}
          </p>
          <button type="button" :class="CHIP" :disabled="generating" @click="continueInNew">開新聊天室並接續</button>
          <p v-if="continueError" class="w-full text-caption text-danger" role="alert">{{ continueError }}</p>
        </div>

        <!-- 快速提問：題目與答案都是後端寫好的（D11）；有固定答案的（ai: false）不扣次數，次數用完也能按 -->
        <div v-if="prompts.length && !draft && !full" class="flex flex-wrap gap-1.5" aria-label="快速提問">
          <button v-for="prompt in prompts" :key="prompt.id" type="button" :class="CHIP" :disabled="generating || (outOfQuota && prompt.ai !== false)" @click="askQuick(prompt)">{{ prompt.question }}</button>
        </div>

        <!-- 已附上的畫面：只送定位，可以拿掉（這一則不附）；拿掉後同一個位置可以再加回來 -->
        <div v-if="context" class="flex min-w-0 items-center gap-1">
          <span class="inline-flex min-w-0 items-center gap-1 border border-accent-hue/40 bg-accent-soft py-0.5 pl-2 pr-0.5 text-caption text-ink">
            <span class="truncate" :title="context.label">已附上：{{ context.label }}</span>
            <button
              type="button"
              class="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center text-ink-soft hover:bg-tint/10 hover:text-ink active:translate-y-[1px]"
              ref="dismissButton"
              :aria-label="`這一則不附上「${context.label}」`"
              @click="toggleAttach(false)"
            >
              ×
            </button>
          </span>
        </div>
        <div v-else-if="dismissed" class="flex min-w-0 items-center">
          <button
            type="button"
            class="inline-flex min-w-0 cursor-pointer items-center gap-1 border border-dashed border-line px-2 py-1 text-caption text-ink-soft transition hover:bg-tint/10 hover:text-ink active:translate-y-[1px]"
            ref="restoreButton"
            :aria-label="`這一則附上「${dismissed.label}」`"
            @click="toggleAttach(true)"
          >
            <span aria-hidden="true">＋</span>
            <span class="truncate" :title="dismissed.label">附上：{{ dismissed.label }}</span>
          </button>
        </div>

        <!-- 次數（2-1）：用完說明幾點恢復；月預算暫停照後端的說明 -->
        <p v-if="usage?.paused" class="text-caption text-danger" role="status">{{ usage.paused.message }}</p>
        <p v-else-if="usedUp" class="text-caption text-danger" role="status">今天的次數用完了，{{ resetText }}恢復。</p>
        <p v-else-if="usage && usage.remaining !== null" class="text-caption text-ink-muted">今天還可以問 {{ usage.remaining }} 則</p>

        <form class="flex items-end gap-2" @submit.prevent="submit">
          <label class="sr-only" for="assistant-input">問 AI 小助手</label>
          <textarea
            id="assistant-input"
            ref="input"
            v-model="draft"
            rows="1"
            class="min-h-11 w-0 flex-1 resize-none overflow-y-hidden border border-line bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-accent-hue/60 focus:outline-none"
            :placeholder="full ? '這個聊天室滿了，請開新聊天室' : usage?.paused ? '小助手暫停中' : usedUp ? '今天的次數用完了' : '輸入問題'"
            title="Enter 送出，Shift+Enter 換行"
            :aria-invalid="tooLong"
            :disabled="outOfQuota || full"
            @input="resizeInput"
            @keydown="onKeydown"
          />
          <button
            v-if="generating"
            type="button"
            class="min-h-11 shrink-0 cursor-pointer border border-danger-hue/50 bg-danger-hue/10 px-4 text-button text-danger transition hover:bg-danger-hue/20 active:translate-y-[1px]"
            @click="assistant.stop()"
          >
            停止
          </button>
          <button
            v-else
            type="submit"
            class="min-h-11 shrink-0 cursor-pointer border border-accent-hue/50 bg-accent-hue/15 px-4 text-button text-accent transition hover:bg-accent-hue/25 active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="!canSend"
          >
            送出
          </button>
        </form>
        <p v-if="length > ASSISTANT_INPUT_LIMIT * 0.8" class="text-caption" :class="tooLong ? 'text-danger' : 'text-ink-muted'" :role="tooLong ? 'alert' : undefined">
          {{ length }}／{{ ASSISTANT_INPUT_LIMIT }} 字{{ tooLong ? '，太長了，請刪短一點' : '' }}
        </p>
      </div>
  </div>
</template>
