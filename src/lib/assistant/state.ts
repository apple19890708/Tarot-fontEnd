// v32 AI 小助手的「輕量」共用狀態：右下角按鈕（App.vue 一定會載入）和各頁登記畫面脈絡只需要這個檔。
// 聊天室、訊息、串流都在 useAssistant.ts（點開小助手或進 /assistant 才載入），首頁的 JS 才不會變大（預算 190 KB）。
// 這個檔不 import api、不 import 元件。
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { AssistantContext } from '../../types'

// 視窗是否打開（收合＝false）；換頁不會改變它，正在產生的回答也不會中斷
export const assistantOpen = ref(false)
// 收合時回答完成：按鈕上的小紅點，打開就清掉
export const assistantUnread = ref(false)
// 正在產生回答（按鈕上顯示轉圈，收合也看得出來還在寫）
export const assistantBusy = ref(false)
// 歷史頁（/assistant）正在看哪個聊天室：在那裡看著的回答完成時不算未讀
export const assistantPageViewing = ref<string | null>(null)

export function openAssistant() {
  assistantOpen.value = true
  assistantUnread.value = false
}

export function closeAssistant() {
  assistantOpen.value = false
}

// ---- 畫面脈絡（計畫書 2-2）----
// 各頁用 useAssistantContext 登記「在哪一頁、看哪一筆」，最後登記、還掛著的那一個生效；
// 沒有頁面登記時用路由的名稱與標題（App.vue 的按鈕負責更新 routeContext）
type Provider = { id: symbol; get: () => AssistantContext | null }
const providers = ref<Provider[]>([])
export const routeContext = ref<AssistantContext | null>(null)

export const screenContext = computed<AssistantContext | null>(() => {
  for (let i = providers.value.length - 1; i >= 0; i -= 1) {
    const context = providers.value[i]!.get()
    if (context) return context
  }
  return routeContext.value
})

// 使用者按 × 拿掉「已附上」：只有「這一則」不附（計畫書 2-2）。
// 拿掉後原位置改成「＋ 附上：…」可以加回來；送出一則訊息（restoreContext）或畫面換到別的地方（標籤不同）就恢復附上
const dismissedLabel = ref<string | null>(null)
export const attachedContext = computed(() => {
  const context = screenContext.value
  if (!context || context.label === dismissedLabel.value) return null
  return context
})
// 眼前這一份被拿掉了（畫面上顯示「＋ 附上」的那一份）
export const dismissedContext = computed(() => {
  const context = screenContext.value
  return context && context.label === dismissedLabel.value ? context : null
})
export function dismissContext() {
  dismissedLabel.value = screenContext.value?.label ?? null
}
export function restoreContext() {
  dismissedLabel.value = null
}
watch(
  () => screenContext.value?.label,
  (label) => {
    if (label !== dismissedLabel.value) dismissedLabel.value = null
  },
)

// 頁面元件的 setup 裡呼叫；getter 讀 ref／computed，內容變了（換章、換一筆紀錄）自動跟著變。
// 回傳 null 代表這一頁現在沒有可以附的東西（例如資料還沒載到），改用路由的標題
export function useAssistantContext(get: () => AssistantContext | null) {
  const provider: Provider = { id: Symbol('assistant-context'), get }
  onMounted(() => {
    providers.value = [...providers.value, provider]
  })
  onBeforeUnmount(() => {
    providers.value = providers.value.filter((entry) => entry.id !== provider.id)
  })
}
