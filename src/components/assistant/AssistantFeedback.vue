<script setup lang="ts">
// AI 小助手回答的回饋（2026-12-10 使用者：「要有針對回復做出回饋，方便你後續校正」）：放在回答下方的動作列。
// - 有幫助／沒幫助兩顆（aria-pressed 表示目前的選擇，來自訊息的 feedback）；再按一次同一顆＝收回
// - 按「沒幫助」先存下來，再展開原因（可以不選，最多 5 個）與補充說明；「送出」用同一個 PUT 覆蓋，「略過」只收起來
// - 不先改畫面：後端存好才更新（失敗時畫面不會停在沒存的狀態），存的時候按鈕停用，失敗照後端原因顯示
// - 後端會把這一則問答與當時的畫面另外存給開發者看：原因表單裡、按了有幫助之後都寫一句說明
import { computed, nextTick, ref } from 'vue'

import AssistantIcon from './AssistantIcon.vue'
import { ACTION_BUTTON } from './actionClass'
import { FEEDBACK_COMMENT_MAX, FEEDBACK_REASONS_MAX, downFeedback, reasonSelectable, reasonsFor, toggleRating } from '../../lib/assistant/feedback'
import { useAssistant, type ChatMessage } from '../../lib/assistant/useAssistant'
import type { AssistantFeedbackInput, AssistantFeedbackRating } from '../../types'

const props = defineProps<{ message: ChatMessage }>()

const assistant = useAssistant()
const rating = computed(() => props.message.feedback ?? null)
const reasonOptions = computed(() => reasonsFor(props.message))
// 保存規則照後端（2026-12-10 審查後：最後一次送出後保存 180 天，刪聊天室、刪帳號一起刪）
const SAVED_NOTE = '送出回饋時，這一則問答與當時的畫面內容會保存 180 天，用來改進小助手；再按同一個按鈕可以收回。'

const saving = ref(false)
const error = ref('')
// 讀屏與畫面上的結果（「已記下」）
const notice = ref('')
const formOpen = ref(false)
const reasons = ref<string[]>([])
const comment = ref('')
const firstReason = ref<HTMLButtonElement[] | null>(null)
const formEl = ref<HTMLFormElement | null>(null)

async function save(payload: AssistantFeedbackInput | null) {
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await assistant.saveFeedback(props.message.id, payload)
    return true
  } catch (err) {
    error.value = err instanceof Error && err.message ? err.message : '回饋沒有送出，請稍後再試。'
    return false
  } finally {
    saving.value = false
  }
}

async function rate(clicked: AssistantFeedbackRating) {
  const payload = toggleRating(props.message.feedback, clicked)
  if (!(await save(payload))) return
  if (payload?.rating === 'down') {
    reasons.value = []
    comment.value = ''
    formOpen.value = true
    notice.value = '已記下「沒幫助」，可以補上原因。'
    await nextTick()
    // 整個表單捲進畫面（只 focus 第一個原因的話，下面的「送出」會停在訊息區外面）
    formEl.value?.scrollIntoView({ block: 'nearest' })
    firstReason.value?.[0]?.focus({ preventScroll: true })
    return
  }
  formOpen.value = false
  notice.value = payload ? `謝謝，已記下「有幫助」。${SAVED_NOTE}` : '已收回回饋。'
}

function toggleReason(key: string) {
  if (!reasonSelectable(reasons.value, key)) return
  reasons.value = reasons.value.includes(key) ? reasons.value.filter((item) => item !== key) : [...reasons.value, key]
}

async function submitReasons() {
  if (!(await save(downFeedback(reasons.value, comment.value)))) return
  formOpen.value = false
  notice.value = '謝謝，已記下原因。'
}

function skip() {
  formOpen.value = false
  notice.value = ''
}

const RATINGS = [
  { key: 'up', icon: 'thumb-up', label: '有幫助' },
  { key: 'down', icon: 'thumb-down', label: '沒幫助' },
] as const
const CHIP =
  'inline-flex min-h-[44px] cursor-pointer items-center rounded-full border px-3 text-caption transition panel-float:min-h-8 ' +
  'focus-visible:outline-2 focus-visible:outline-accent-hue disabled:cursor-not-allowed disabled:opacity-40'
</script>

<template>
  <button
    v-for="item in RATINGS"
    :key="item.key"
    type="button"
    :class="[ACTION_BUTTON, rating === item.key && 'text-accent']"
    :disabled="saving"
    :aria-pressed="rating === item.key"
    :aria-label="item.label"
    :title="rating === item.key ? `${item.label}（再按一次取消）` : item.label"
    @click="rate(item.key)"
  >
    <AssistantIcon :name="item.icon" class="h-4 w-4" :class="rating === item.key && 'fill-current'" />
  </button>
  <!-- 結果：一直在 DOM 裡（讀屏才念得到）；原因表單開著時只給讀屏 -->
  <span role="status" :class="notice && !formOpen ? 'text-caption text-ink-muted' : 'sr-only'">{{ notice }}</span>
  <p v-if="error" class="basis-full text-caption text-danger" role="alert">{{ error }}</p>

  <!-- 沒幫助的原因：佔滿一整行，放在動作列下方 -->
  <form v-if="formOpen" ref="formEl" class="mt-1 basis-full space-y-2 rounded-xl bg-raised px-3 py-2.5" @submit.prevent="submitReasons">
    <fieldset class="space-y-2">
      <legend class="text-caption text-ink-soft">哪裡不好？（可以不選，最多 {{ FEEDBACK_REASONS_MAX }} 個）</legend>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="reason in reasonOptions"
          :key="reason.key"
          ref="firstReason"
          type="button"
          :class="[CHIP, reasons.includes(reason.key) ? 'border-accent-hue bg-surface text-ink' : 'border-line text-ink-muted hover:text-ink']"
          :aria-pressed="reasons.includes(reason.key)"
          :disabled="saving || !reasonSelectable(reasons, reason.key)"
          @click="toggleReason(reason.key)"
        >
          {{ reason.label }}
        </button>
      </div>
    </fieldset>
    <label class="block space-y-1">
      <span class="text-caption text-ink-soft">想補充的（選填）</span>
      <textarea
        v-model="comment"
        rows="2"
        :maxlength="FEEDBACK_COMMENT_MAX"
        class="block w-full resize-y rounded-lg border border-line bg-surface px-2.5 py-2 font-reading text-chat text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-accent-hue"
        placeholder="例如：問今天的新聞，卻混進了政治新聞"
        :disabled="saving"
      />
    </label>
    <p class="text-caption text-ink-muted">{{ SAVED_NOTE }}</p>
    <div class="flex justify-end gap-1">
      <button type="button" :class="ACTION_BUTTON" :disabled="saving" @click="skip">略過</button>
      <button
        type="submit"
        class="inline-flex h-8 min-h-[44px] cursor-pointer items-center rounded-lg bg-accent-hue px-3 text-caption text-surface transition hover:opacity-90 panel-float:min-h-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-hue disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="saving"
      >
        {{ saving ? '送出中…' : '送出' }}
      </button>
    </div>
  </form>
</template>
