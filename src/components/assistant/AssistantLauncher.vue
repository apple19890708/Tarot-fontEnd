<script setup lang="ts">
// v32 AI 小助手的右下角按鈕（計畫書 2-8），掛在 App.vue。
// - 登入後才出現（訪客不能用）；登入、註冊、重設密碼這類頁面（meta.guest／hidden 且不用登入）、管理頁、歷史頁本身不出現
// - 位置：手機 bottom-4 right-4、md 以上 bottom-8 right-8；「回到頂端」（BackToTop）疊在它上面（bottom-20／md:bottom-24），不互相蓋住。
//   學習手冊的目錄、書籤在左下，不會碰到
// - 層級 z-40：任何打開的東西（下拉、選單、通知、抽屜、彈窗）都要高過它（層級表在 ui-check「層級要排過一次」）
// - 視窗本身（AssistantPanel）第一次打開才載入，首頁的 JS 不會變大；打開過就一直掛著（收合只是藏起來），捲動位置與輸入框的字都留著
// - 收合時回答完成：按鈕右上角小紅點；正在產生：按鈕下方一條會動的線
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { isLoggedIn } from '../../lib/auth'
import { assistantBusy, assistantOpen, assistantUnread, closeAssistant, openAssistant, routeContext } from '../../lib/assistant/state'

const AssistantPanel = defineAsyncComponent(() => import('./AssistantPanel.vue'))

const route = useRoute()

const HIDDEN_PAGES = new Set(['assistant', 'reset-password', 'verify-email', 'forgot-password'])
const visible = computed(
  () => isLoggedIn.value && !route.meta?.guest && route.meta?.role !== 'admin' && !HIDDEN_PAGES.has(String(route.name ?? '')),
)

// 沒有頁面登記畫面脈絡時，用路由的名稱與標題（「已附上：占卜月曆」）
watch(
  () => [route.name, route.meta?.title] as const,
  ([name, title]) => {
    routeContext.value = name ? { page: String(name), label: String(title || name) } : null
  },
  { immediate: true },
)

// 不該出現的頁面（例如進了歷史頁、登出）就收合。
// 有按鈕的頁面在 <html> 標 data-corner-assistant，頁尾替它留位置（style.css 的 pb-corner），捲到底時不蓋住最後一個按鈕
watch(
  visible,
  (show) => {
    if (!show) closeAssistant()
    document.documentElement.toggleAttribute('data-corner-assistant', show)
  },
  { immediate: true },
)
onBeforeUnmount(() => document.documentElement.removeAttribute('data-corner-assistant'))

const mounted = ref(false)
const button = ref<HTMLButtonElement | null>(null)
watch(
  assistantOpen,
  (open, wasOpen) => {
    if (open) mounted.value = true
    // 收合後焦點回到這顆按鈕：視窗開著時按鈕是藏起來的（v-show），useDialogFocus 還不回去，等按鈕顯示了再給。
    // 焦點已經在別的地方（例如點了頁面上的東西才收合）就不搶
    else if (wasOpen) {
      void nextTick(() => {
        const active = document.activeElement
        if (!active || active === document.body || active.closest('[aria-labelledby="assistant-panel-title"]')) button.value?.focus({ preventScroll: true })
      })
    }
  },
  { immediate: true },
)
// 換了人（登出）就整個卸掉，下次再打開重新載入
watch(isLoggedIn, (loggedIn) => {
  if (!loggedIn) mounted.value = false
})

const label = computed(() => {
  if (assistantBusy.value) return '打開 AI 小助手（正在回答）'
  if (assistantUnread.value) return '打開 AI 小助手（有新的回答）'
  return '打開 AI 小助手'
})
</script>

<template>
  <template v-if="visible">
    <!-- 掛到 body：外層有 transform 的話 fixed 會被困住（同 BackToTop） -->
    <Teleport to="body">
      <button
        v-show="!assistantOpen"
        ref="button"
        type="button"
        class="fixed bottom-4 right-4 z-40 flex h-12 w-12 cursor-pointer items-center justify-center border-2 border-[#1e1b4b] bg-indigo-500 text-white shadow-[inset_3px_3px_0_#a5b4fc,inset_-3px_-3px_0_#3730a3,4px_4px_0_#1e1b4b] transition-transform [transition-timing-function:steps(2)] hover:-translate-y-0.5 active:translate-x-[2px] active:translate-y-[2px] active:shadow-[inset_3px_3px_0_#a5b4fc,inset_-3px_-3px_0_#3730a3,2px_2px_0_#1e1b4b] md:bottom-8 md:right-8"
        :aria-label="label"
        :title="label"
        aria-haspopup="dialog"
        :aria-expanded="assistantOpen"
        @click="openAssistant"
      >
        <!-- 12×12 格的像素對話框，裡面三個點 -->
        <svg class="h-7 w-7" viewBox="0 0 12 12" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
          <rect x="1" y="2" width="10" height="1" />
          <rect x="0" y="3" width="1" height="5" />
          <rect x="11" y="3" width="1" height="5" />
          <rect x="1" y="8" width="5" height="1" />
          <rect x="8" y="8" width="3" height="1" />
          <rect x="6" y="9" width="1" height="1" />
          <rect x="7" y="8" width="1" height="2" />
          <rect x="3" y="5" width="1" height="1" />
          <rect x="5" y="5" width="2" height="1" />
          <rect x="8" y="5" width="1" height="1" />
        </svg>
        <span v-if="assistantUnread" class="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 border-2 border-[#1e1b4b] bg-rose-500" aria-hidden="true" />
        <span v-if="assistantBusy" class="absolute inset-x-1 -bottom-2 h-1 animate-pulse bg-amber-300 motion-reduce:animate-none" aria-hidden="true" />
      </button>
    </Teleport>
    <AssistantPanel v-if="mounted" />
  </template>
</template>
