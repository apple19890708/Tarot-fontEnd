<script setup lang="ts">
// AI 小助手的視窗（計畫書 2-8、D8）：AssistantLauncher 第一次打開時才載入，之後一直掛著（收合只是藏起來）。
// - 桌機（640px 以上）：右下角約 400×600 的浮動面板，不擋住頁面、不鎖捲動，可以一邊看一邊問；焦點在面板裡按 Esc 收合
// - 手機：全螢幕，開著時鎖背景捲動（useScrollLock）、Tab 只在視窗裡循環（useDialogFocus）、Esc 收合
// - 標題列：新聊天室、最近 5 個聊天室的選單、「全部紀錄」（/assistant）、收合
// - 層級：桌機 z-[42]（高過頁面上的浮動按鈕 z-40、低過頂欄選單 z-[45]）；手機全螢幕 z-[46]（蓋過頂欄選單，低過通知與彈窗 z-50）
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import AssistantChat from './AssistantChat.vue'
import AssistantIcon from './AssistantIcon.vue'
import { canUseAi } from '../../lib/auth'
import { assistantOpen, closeAssistant } from '../../lib/assistant/state'
import { useAssistant } from '../../lib/assistant/useAssistant'
import { useDialogFocus } from '../../lib/useDialogFocus'
import { useScrollLock } from '../../lib/useScrollLock'

const route = useRoute()
const assistant = useAssistant()
const { recentConversations, activeId, activeConversation, generating } = assistant

const panel = ref<HTMLElement | null>(null)
const chat = ref<InstanceType<typeof AssistantChat> | null>(null)

// sm 斷點（640px）以下是全螢幕
const MOBILE_QUERY = '(max-width: 639px)'
const isMobile = ref(typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches)
let mediaQuery: MediaQueryList | null = null
const onMedia = (event: MediaQueryListEvent) => (isMobile.value = event.matches)
onMounted(() => {
  mediaQuery = window.matchMedia(MOBILE_QUERY)
  isMobile.value = mediaQuery.matches
  mediaQuery.addEventListener('change', onMedia)
})
onBeforeUnmount(() => mediaQuery?.removeEventListener('change', onMedia))

const modal = computed(() => assistantOpen.value && isMobile.value)
useScrollLock(modal)
useDialogFocus(panel, { active: modal, onEscape: () => collapse() })

// 打開時把焦點放進輸入框（桌機；手機由 useDialogFocus 放到第一個按鈕，避免一打開就彈出鍵盤）
watch(assistantOpen, (open) => {
  if (!open) return
  setTimeout(() => {
    chat.value?.scrollToLatest()
    if (!isMobile.value) chat.value?.focusInput()
  }, 0)
})
onMounted(() => {
  if (assistantOpen.value && !isMobile.value) setTimeout(() => chat.value?.focusInput(), 0)
})

function collapse() {
  menuOpen.value = false
  closeAssistant()
}

// 桌機：焦點在面板裡按 Esc 收合（手機由 useDialogFocus 處理）；選單開著時先關選單；注音選字中的 Esc 不算
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (event.isComposing || event.keyCode === 229) return
  // 選單開著：先關選單（手機的 useDialogFocus 看到展開中的選單會讓給這裡）
  if (menuOpen.value) {
    event.stopPropagation()
    menuOpen.value = false
    menuButton.value?.focus()
    return
  }
  if (isMobile.value) return
  event.stopPropagation()
  collapse()
}

// 進歷史頁就收合（那裡有完整的畫面）
watch(
  () => route.name,
  (name) => {
    if (name === 'assistant') collapse()
  },
)

// ---- 最近的聊天室選單 ----
const menuOpen = ref(false)
const menuButton = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
function toggleMenu() {
  menuOpen.value = !menuOpen.value
  if (menuOpen.value && assistant.conversationsState.value === 'error') void assistant.loadConversations()
}
function pick(id: string) {
  menuOpen.value = false
  assistant.selectConversation(id)
}
function onDocumentPointer(event: PointerEvent) {
  if (!menuOpen.value) return
  const target = event.target as Node
  if (menuEl.value?.contains(target) || menuButton.value?.contains(target)) return
  menuOpen.value = false
}
onMounted(() => document.addEventListener('pointerdown', onDocumentPointer, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointer, true))

function newChat() {
  menuOpen.value = false
  void assistant.startNewConversation()
  setTimeout(() => chat.value?.focusInput(), 0)
}

const title = computed(() => activeConversation.value?.title || (activeId.value ? '聊天室' : '新聊天室'))

// 標題列右邊：只有圖示的幽靈按鈕（沒有框，滑過才有淡灰底），文字放在 aria-label 與 title
const HEAD_BUTTON =
  'flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-hue disabled:cursor-not-allowed disabled:opacity-40'
</script>

<template>
  <Teleport to="body">
    <section
      v-show="assistantOpen"
      ref="panel"
      class="assistant-sheet fixed inset-0 z-[46] flex flex-col bg-surface sm:inset-auto sm:bottom-4 sm:right-4 sm:z-[42] sm:h-[min(720px,calc(100dvh-8rem))] sm:w-[min(480px,calc(100vw-2rem))] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-line sm:shadow-[0_12px_40px_var(--c-shade)] md:bottom-8 md:right-8"
      :role="modal ? 'dialog' : 'region'"
      :aria-modal="modal ? 'true' : undefined"
      aria-labelledby="assistant-panel-title"
      @keydown="onKeydown"
    >
      <!-- 標題列 -->
      <!-- 標題列：白底＋下方淡分隔線；左邊聊天室名稱與 ▾，右邊三個圖示按鈕 -->
      <header class="flex items-center gap-1 border-b border-line bg-surface px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-2">
        <div class="relative min-w-0 flex-1">
          <button
            ref="menuButton"
            type="button"
            class="flex min-h-9 max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-left transition hover:bg-raised focus-visible:outline-2 focus-visible:outline-accent-hue"
            aria-haspopup="menu"
            :aria-expanded="menuOpen"
            aria-controls="assistant-recent-menu"
            @click="toggleMenu"
          >
            <span id="assistant-panel-title" class="min-w-0 truncate text-body font-semibold text-ink">{{ title }}</span>
            <AssistantIcon name="chevron" class="h-4 w-4 text-ink-muted transition-transform" :class="menuOpen ? 'rotate-180' : ''" />
          </button>
          <!-- 最近 5 個聊天室 -->
          <div
            v-if="menuOpen"
            id="assistant-recent-menu"
            ref="menuEl"
            class="absolute left-0 top-full z-10 mt-1 w-[min(20rem,calc(100vw-1rem))] rounded-xl border border-line bg-surface p-1 shadow-[0_8px_24px_var(--c-shade)]"
            role="menu"
            aria-label="最近的聊天室"
          >
            <p v-if="assistant.conversationsState.value === 'loading'" class="px-3 py-2 text-caption text-ink-muted">載入中…</p>
            <p v-else-if="assistant.conversationsState.value === 'error'" class="px-3 py-2 text-caption text-danger">{{ assistant.conversationsError.value }}</p>
            <p v-else-if="!recentConversations.length" class="px-3 py-2 text-caption text-ink-muted">還沒有聊天室</p>
            <button
              v-for="item in recentConversations"
              :key="item.id"
              type="button"
              role="menuitem"
              class="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-body text-ink transition hover:bg-raised"
              :class="item.id === activeId ? 'bg-raised font-semibold' : ''"
              @click="pick(item.id)"
            >
              <span v-if="item.pinned" class="shrink-0 text-caption text-ink-muted" aria-label="已釘選">📌</span>
              <span class="min-w-0 truncate">{{ item.title || '未命名的聊天室' }}</span>
            </button>
            <router-link to="/assistant" role="menuitem" class="mt-1 block rounded-lg border-t border-line px-3 py-2 text-body text-accent transition hover:bg-raised" @click="collapse">全部紀錄 →</router-link>
          </div>
        </div>
        <button type="button" :class="HEAD_BUTTON" :disabled="generating || !canUseAi" title="新聊天室" aria-label="新聊天室" @click="newChat">
          <AssistantIcon name="new" class="h-5 w-5" />
        </button>
        <router-link to="/assistant" :class="HEAD_BUTTON" title="全部紀錄" aria-label="全部紀錄" @click="collapse">
          <AssistantIcon name="history" class="h-5 w-5" />
        </router-link>
        <button type="button" :class="HEAD_BUTTON" aria-label="收合 AI 小助手" title="收合（Esc）" @click="collapse">
          <AssistantIcon name="collapse" class="h-5 w-5" />
        </button>
      </header>

      <AssistantChat ref="chat" />
    </section>
  </Teleport>
</template>
