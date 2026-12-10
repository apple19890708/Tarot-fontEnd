<script setup lang="ts">
// AI 小助手的一則訊息（計畫書 2-8）：小視窗與歷史頁共用。
// - 使用者那一則：問題原文＋當時附上的畫面（contextLabel，寫成「附上：…」）
// - 回答：renderAiMarkdown 顯示後端的文字；產生中顯示進度（「查牌義中」），每 100ms 才重新排版一次（S16）；
//   來源列表（網路資料附查詢時間）；回答裡的連結開新分頁，不會離開網站、中斷正在產生的回答
// - 動作等回答真的出來才顯示（ui-check 1）：複製、重新產生（最後一則）、上網查（最後一則、還沒查過）、網站說明「還想問 → 問 AI」、回饋（有幫助／沒幫助）。
// - 來源：上網查到的寫查詢時間，AI 自己決定上網查的（autoSearched）另外註明；頁面上的新聞（沒有查詢時間）只寫「來源」
//   不能問 AI 時（沒開通、暫停、次數用完）會問 AI 的動作藏起來，原因寫在輸入框那一區（M4）
// - 失敗：原因照後端原文（403 沒開通、429 次數用完）；再試會成功的才附「再試一次」（S2）
// - 停止：留著寫出的部分，可以重新產生；還沒寫出字就停止、從紀錄載回的出錯回答，也寫清楚並可以重新產生（S4、S5）
// - 回答因長度上限被截斷（truncated）：下方提示可以重新產生或把問題拆小
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import AssistantFeedback from './AssistantFeedback.vue'
import AssistantIcon from './AssistantIcon.vue'
import { ACTION_BUTTON as ACTION } from './actionClass'
import { AI_TABLE_CLASS, renderAiMarkdown } from '../../lib/aiMarkdown'
import { canGiveFeedback } from '../../lib/assistant/feedback'
import type { actionAvailability } from '../../lib/assistant/usage'
import type { ChatMessage } from '../../lib/assistant/useAssistant'

const props = defineProps<{
  message: ChatMessage
  // 是不是最後一則回答（重新產生、上網查只給最後一則）
  last: boolean
  // 有別的回答正在產生：動作按鈕先停用（一次只產生一則）
  busy: boolean
  // 會問 AI 的動作能不能按（AssistantChat 依權限、次數、聊天室滿了沒有算好）
  availability: ReturnType<typeof actionAvailability>
}>()

const emit = defineEmits<{
  regenerate: []
  search: []
  retry: []
  'ask-ai': []
}>()

const isUser = computed(() => props.message.role === 'user')

// 串流中每一段都整份重新轉 Markdown 是 O(n²)，選取的文字也會一直被清掉：產生中最多每 100ms 更新一次，完成時馬上更新
const RENDER_INTERVAL_MS = 100
const rendered = ref(props.message.content)
let renderTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => [props.message.content, props.message.pending] as const,
  ([content, pending]) => {
    if (!pending) {
      clearTimeout(renderTimer)
      renderTimer = undefined
      rendered.value = content
      return
    }
    if (renderTimer) return
    renderTimer = setTimeout(() => {
      renderTimer = undefined
      rendered.value = props.message.content
    }, RENDER_INTERVAL_MS)
  },
)
const html = computed(() => (rendered.value ? renderAiMarkdown(rendered.value) : ''))

const hasContent = computed(() => Boolean(props.message.content.trim()))
const stopped = computed(() => props.message.status === 'stopped' && !props.message.pending)
// 從紀錄載回、後端存成 error 的回答（這次在畫面上出錯的有 message.error，另外顯示原因）
const savedError = computed(() => props.message.status === 'error' && !props.message.pending && !props.message.error)
// 動作列：產生完才出現；失敗但畫面放回了原本那則（重新產生失敗）時，原本那則照樣可以複製
const showActions = computed(() => !props.message.pending && (hasContent.value || stopped.value || savedError.value))
// 重新產生：最後一則、不是網站說明、可以問 AI；已經有「再試一次」時不重複
const canRegenerate = computed(() => props.last && props.message.source !== 'site' && props.availability.ai && !props.message.retry)
// 上網查（手動）：最後一則、這則還沒上網查過、不是網站說明、可以問 AI。
// 2026-12-10 起 AI 判斷需要時會自己上網查（autoSearched），幾乎不再提議（suggestSearch），
// 所以不再只在提議時出現：使用者對只根據頁面的回答不滿意時，還是可以自己要它上網查
const canSearch = computed(
  () => props.last && !props.message.searchedAt && props.message.source !== 'site' && props.availability.ai && !props.message.retry,
)
// 來源的標題：上網查到的寫查詢時間（自動查的另外註明）；沒有查詢時間＝頁面上的新聞，只寫「來源」
const citationsTitle = computed(() => {
  if (!props.message.searchedAt) return '來源'
  const time = formatTime(props.message.searchedAt)
  return props.message.autoSearched ? `來源（畫面上的資料不夠，自動上網查，查詢時間 ${time}）` : `來源（網路資料，查詢時間 ${time}）`
})
const sourceLabel = computed(() => {
  if (props.message.source === 'site') return '網站說明（不扣次數）'
  if (props.message.source === 'cache') return '別人問過的公開內容（不扣次數）'
  return ''
})

function formatTime(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

// 回答裡的連結：開新分頁（引用來源本來就是新分頁），不要離開網站、中斷正在產生的回答
function onProseClick(event: MouseEvent) {
  const link = (event.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!link || !/^https?:/i.test(link.href)) return
  event.preventDefault()
  window.open(link.href, '_blank', 'noopener,noreferrer')
}

// 複製：按了顯示「已複製」兩秒；瀏覽器不給複製時說明原因
const copyState = ref<'idle' | 'done' | 'failed'>('idle')
let copyTimer: ReturnType<typeof setTimeout> | undefined
async function copy() {
  try {
    await navigator.clipboard.writeText(props.message.content)
    copyState.value = 'done'
  } catch {
    copyState.value = 'failed'
  }
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => (copyState.value = 'idle'), 2000)
}
onBeforeUnmount(() => {
  clearTimeout(copyTimer)
  clearTimeout(renderTimer)
})

// 回答的排版（2026-12-09 使用者：「這排版跟文字大小讓我閱讀的很痛苦」）：
// - 無襯線、text-chat（比內文小一階、行高 1.75），窄欄裡一行約 28 字
// - 粗體只加粗、不換顏色（整段金色粗體會一直打斷視線）
// - 段落、小標、清單之間拉開距離，不要看起來像一整片字
const PROSE =
  'min-w-0 space-y-3 break-words font-reading text-chat text-ink [&_a]:text-accent [&_a]:underline ' +
  '[&_h2]:mt-5 [&_h2]:text-body [&_h2]:font-bold [&_h2]:text-ink [&_h3]:mt-4 [&_h3]:font-bold [&_h3]:text-ink ' +
  '[&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mt-1.5 [&_li]:pl-0.5 [&_li::marker]:text-ink-muted ' +
  '[&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-raised [&_pre]:px-3 [&_pre]:py-2 [&_strong]:font-bold [&_strong]:text-ink'
</script>

<template>
  <!-- 使用者的問題：靠右的淺灰圓角泡泡 -->
  <div v-if="isUser" class="flex flex-col items-end gap-1">
    <p v-if="message.contextLabel" class="max-w-[85%] truncate text-caption text-ink-muted" :title="message.contextLabel">附上：{{ message.contextLabel }}</p>
    <p class="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-raised px-4 py-2.5 font-reading text-chat text-ink">{{ message.content }}</p>
  </div>

  <!-- 回答：靠左、整寬，直接是白底上的文字（沒有卡片） -->
  <article v-else class="min-w-0 space-y-2" :aria-busy="message.pending ? 'true' : 'false'">
    <p v-if="sourceLabel" class="inline-block rounded-full bg-raised px-2.5 py-0.5 text-caption text-ink-soft">{{ sourceLabel }}</p>

    <!-- 產生中、還沒有字：進度或「思考中」 -->
    <p v-if="message.pending && !html" class="flex items-center gap-2 text-body text-ink-muted" role="status">
      <span class="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-ink-muted motion-reduce:animate-none" aria-hidden="true" />
      {{ message.statusLabel || '思考中…' }}
    </p>
    <div v-if="html" :class="[AI_TABLE_CLASS, PROSE]" @click="onProseClick" v-html="html" />
    <p v-if="message.pending && html && message.statusLabel" class="text-caption text-ink-muted" role="status">{{ message.statusLabel }}</p>

    <!-- 來源（網路資料一定要附；用後端回傳的引用，不是 AI 自己寫的網址） -->
    <section v-if="message.citations?.length" class="space-y-1 rounded-xl bg-raised px-3 py-2" aria-label="來源">
      <p class="text-caption text-ink-soft">{{ citationsTitle }}</p>
      <ol class="list-decimal space-y-0.5 pl-5 text-caption">
        <li v-for="(item, index) in message.citations" :key="index" class="break-all">
          <a :href="item.url" target="_blank" rel="noopener noreferrer nofollow" class="text-accent underline hover:text-ink">{{ item.title || item.url }}</a>
        </li>
      </ol>
    </section>

    <!-- 回答因為長度上限被截斷（後端 truncated）：能重新產生時提示按它，不然只建議把問題拆小 -->
    <p v-if="message.truncated && !message.pending && !stopped" class="text-caption text-ink-muted">
      {{ canRegenerate ? '回答太長被截斷了，可以按「重新產生」，或把問題拆小再問。' : '回答太長被截斷了，可以把問題拆小再問。' }}
    </p>
    <p v-if="stopped" class="text-caption text-ink-muted">{{ hasContent ? '已停止產生，上面是停止前寫出的部分。' : '已停止，還沒寫出內容。' }}</p>
    <p v-else-if="savedError" class="text-caption text-ink-muted">{{ hasContent ? '這則回答中途出錯，上面是出錯前寫出的部分。' : '這則回答出錯了，沒有內容。' }}</p>

    <!-- 失敗：後端的原因；再試會成功的才有「再試一次」 -->
    <div v-if="message.error" class="flex flex-wrap items-center gap-2 rounded-xl bg-danger-hue/10 px-3 py-2" role="alert">
      <p class="min-w-0 flex-1 text-body text-danger">{{ message.error }}</p>
      <button v-if="message.retry && availability.ai" type="button" :class="ACTION" :disabled="busy" @click="emit('retry')">
        <AssistantIcon name="refresh" class="h-4 w-4" />再試一次
      </button>
    </div>

    <!-- 動作：回答真的出來才顯示 -->
    <div v-if="showActions" class="-ml-2 flex flex-wrap items-center gap-0.5">
      <button v-if="hasContent" type="button" :class="ACTION" @click="copy">
        <AssistantIcon :name="copyState === 'done' ? 'check' : 'copy'" class="h-4 w-4" />
        {{ copyState === 'done' ? '已複製' : copyState === 'failed' ? '瀏覽器不允許複製' : '複製' }}
      </button>
      <button v-if="canRegenerate" type="button" :class="ACTION" :disabled="busy" @click="emit('regenerate')">
        <AssistantIcon name="refresh" class="h-4 w-4" />重新產生
      </button>
      <template v-if="canSearch">
        <button type="button" :class="ACTION" :disabled="busy || Boolean(availability.searchBlocked)" @click="emit('search')">
          <AssistantIcon name="search" class="h-4 w-4" />上網查
        </button>
        <span v-if="availability.searchBlocked" class="text-caption text-ink-muted">{{ availability.searchBlocked }}</span>
      </template>
      <button v-if="message.source === 'site' && availability.newQuestion" type="button" :class="ACTION" :disabled="busy" @click="emit('ask-ai')">
        還想問 → 問 AI
      </button>
      <!-- 回饋（2026-12-10）：後端存下來的回答才有 -->
      <AssistantFeedback v-if="canGiveFeedback(message)" :message="message" />
    </div>
  </article>
</template>
