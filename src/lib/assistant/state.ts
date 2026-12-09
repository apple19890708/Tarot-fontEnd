// v32 AI 小助手的「輕量」共用狀態：右下角按鈕（App.vue 一定會載入）和各頁登記畫面脈絡只需要這個檔。
// 聊天室、訊息、串流都在 useAssistant.ts（點開小助手或進 /assistant 才載入），首頁的 JS 才不會變大（預算 190 KB）。
// 這個檔不 import api、不 import 元件。
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'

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
// 各頁用 useAssistantContext 登記「在哪一頁、看哪一筆」；從最後登記的往前找，第一個不是 null 的生效。
// 沒有頁面登記（或都回傳 null）時用路由的名稱與標題（App.vue 的按鈕負責更新 routeContext）。
// 「最後登記」的順序：登記在 onMounted，而 Vue 是子元件先 mounted、父元件後 mounted，
// 所以同一頁的父子元件都登記時，父元件排在後面、優先生效；父元件回傳 null（例如資料還沒載到）才輪到子元件。
// 在 KeepAlive 裡重新顯示時（onActivated）也是子元件先、父元件後，順序一樣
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

// 拿掉／加回比對用的 key（S14）。寫在這個檔、不放 context.ts：這個檔在首頁就會載入，context.ts 的其他函式只有紀錄頁、學習手冊用得到。
// 物件的 key 排序後再序列化（{ a, b } 和 { b, a } 視為同一份）；值是 undefined 的 key 當成沒有
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const entries = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** 同一份畫面脈絡＝page、refs、label 都一樣（兩筆紀錄問題相同時 label 一樣，但 refs 的 id 不同） */
export function contextKey(context: AssistantContext | null | undefined): string | null {
  if (!context) return null
  return stableStringify({ page: context.page, refs: context.refs ?? {}, label: context.label })
}

// 使用者按 × 拿掉「已附上」：只有「這一則」不附（計畫書 2-2）。
// 拿掉後原位置改成「＋ 附上：…」可以加回來；送出一則訊息（restoreContext）或畫面換到別的地方就恢復附上。
// 「同一份」用 page＋refs＋label 比對（2026-12-09 審查 S14：原本只比 label，兩筆紀錄的問題相同時換筆仍是拿掉的狀態）
const dismissedKey = ref<string | null>(null)
const screenKey = computed(() => contextKey(screenContext.value))
const isDismissed = computed(() => screenKey.value !== null && screenKey.value === dismissedKey.value)
export const attachedContext = computed(() => (isDismissed.value ? null : screenContext.value))
// 眼前這一份被拿掉了（畫面上顯示「＋ 附上」的那一份）
export const dismissedContext = computed(() => (isDismissed.value ? screenContext.value : null))
export function dismissContext() {
  dismissedKey.value = screenKey.value
}
export function restoreContext() {
  dismissedKey.value = null
}
watch(screenKey, (key) => {
  if (key !== dismissedKey.value) dismissedKey.value = null
})

// 頁面元件的 setup 裡呼叫；getter 讀 ref／computed，內容變了（換章、換一筆紀錄）自動跟著變。
// 回傳 null 代表這一頁現在沒有可以附的東西（例如資料還沒載到），改用路由的標題。
// 放在 KeepAlive 裡的元件：藏起來（onDeactivated）時取消登記、再顯示（onActivated）時重新登記，藏著的頁面不會蓋掉眼前的頁面；
// 不在 KeepAlive 裡時這兩個 hook 不會被呼叫，行為不變。KeepAlive 第一次掛載時 onMounted 與 onActivated 都會跑，登記不重複
export function useAssistantContext(get: () => AssistantContext | null) {
  const provider: Provider = { id: Symbol('assistant-context'), get }
  const register = () => {
    if (!providers.value.some((entry) => entry.id === provider.id)) providers.value = [...providers.value, provider]
  }
  const unregister = () => {
    providers.value = providers.value.filter((entry) => entry.id !== provider.id)
  }
  onMounted(register)
  onActivated(register)
  onDeactivated(unregister)
  onBeforeUnmount(unregister)
}
