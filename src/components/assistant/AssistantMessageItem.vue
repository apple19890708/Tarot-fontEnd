<script setup lang="ts">
// AI 小助手的一則訊息（計畫書 2-8）：小視窗與歷史頁共用。
// - 使用者那一則：問題原文＋當時附上的畫面（contextLabel）
// - 回答：renderAiMarkdown 顯示後端的文字；產生中顯示進度（「查牌義中」）；來源列表（網路資料附查詢時間）
// - 動作等回答真的出來才顯示（ui-check 1）：複製、重新產生（最後一則）、上網查（AI 提議時，D5）、網站說明「還想問 → 問 AI」
// - 失敗：原因照後端原文（403 沒開通、429 次數用完），附「再試一次」；停止：留著寫出的部分，可以重新產生
import { computed, onBeforeUnmount, ref } from 'vue'

import { AI_TABLE_CLASS, renderAiMarkdown } from '../../lib/aiMarkdown'
import type { ChatMessage } from '../../lib/assistant/useAssistant'

const props = defineProps<{
  message: ChatMessage
  // 是不是最後一則回答（重新產生、上網查只給最後一則）
  last: boolean
  // 有別的回答正在產生：動作按鈕先停用（一次只產生一則）
  busy: boolean
}>()

const emit = defineEmits<{
  regenerate: []
  search: []
  retry: []
  'ask-ai': []
}>()

const isUser = computed(() => props.message.role === 'user')
const html = computed(() => (props.message.content ? renderAiMarkdown(props.message.content) : ''))
const finished = computed(() => !props.message.pending && !props.message.error)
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
onBeforeUnmount(() => clearTimeout(copyTimer))

const ACTION = 'inline-flex min-h-8 cursor-pointer items-center gap-1 border border-line bg-surface px-2.5 text-button text-ink-soft transition hover:bg-tint/10 hover:text-ink active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60'
// 回答的排版（2026-12-09 使用者：「這排版跟文字大小讓我閱讀的很痛苦」）：
// - 無襯線、text-chat（比內文小一階、行高 1.75），窄欄裡一行約 28 字
// - 粗體只加粗、不換顏色（整段金色粗體會一直打斷視線）
// - 段落、小標、清單之間拉開距離，不要看起來像一整片字
const PROSE =
  'min-w-0 space-y-3 break-words font-reading text-chat text-ink [&_a]:text-info [&_a]:underline ' +
  '[&_h2]:mt-5 [&_h2]:text-body [&_h2]:font-bold [&_h2]:text-ink [&_h3]:mt-4 [&_h3]:font-bold [&_h3]:text-ink ' +
  '[&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mt-1.5 [&_li]:pl-0.5 [&_li::marker]:text-ink-muted ' +
  '[&_pre]:overflow-x-auto [&_strong]:font-bold [&_strong]:text-ink'
</script>

<template>
  <!-- 使用者的問題：靠右 -->
  <div v-if="isUser" class="flex flex-col items-end gap-1">
    <p v-if="message.contextLabel" class="max-w-[85%] truncate text-caption text-ink-muted" :title="message.contextLabel">在「{{ message.contextLabel }}」問</p>
    <p class="max-w-[85%] whitespace-pre-wrap break-words border border-accent-hue/30 bg-accent-soft px-3 py-2 font-reading text-chat text-ink">{{ message.content }}</p>
  </div>

  <!-- 回答：靠左、整寬 -->
  <!-- 回答是淡底色的卡片，和使用者靠右的琥珀色泡泡一眼分得開 -->
  <article v-else class="min-w-0 space-y-2 border border-line bg-tint/5 px-3 py-3" :aria-busy="message.pending ? 'true' : 'false'">
    <p v-if="sourceLabel" class="inline-block border border-info-hue/40 bg-info-hue/10 px-2 text-caption text-info">{{ sourceLabel }}</p>

    <!-- 產生中、還沒有字：進度或「思考中」 -->
    <p v-if="message.pending && !message.content" class="flex items-center gap-2 text-body text-ink-muted" role="status">
      <span class="inline-block h-3 w-3 animate-pulse bg-accent-hue motion-reduce:animate-none" aria-hidden="true" />
      {{ message.statusLabel || '思考中…' }}
    </p>
    <div v-if="html" :class="[AI_TABLE_CLASS, PROSE]" v-html="html" />
    <p v-if="message.pending && message.content && message.statusLabel" class="text-caption text-ink-muted" role="status">{{ message.statusLabel }}</p>

    <!-- 來源（網路資料一定要附；用後端回傳的引用，不是 AI 自己寫的網址） -->
    <section v-if="message.citations?.length" class="space-y-1 border-l-4 border-info-hue/60 bg-tint/5 px-3 py-2" aria-label="來源">
      <p class="text-caption text-ink-soft">
        來源{{ message.searchedAt ? `（網路資料，查詢時間 ${formatTime(message.searchedAt)}）` : '' }}
      </p>
      <ol class="list-decimal space-y-0.5 pl-5 text-caption">
        <li v-for="(item, index) in message.citations" :key="index" class="break-all">
          <a :href="item.url" target="_blank" rel="noopener noreferrer nofollow" class="text-info underline hover:text-ink">{{ item.title || item.url }}</a>
        </li>
      </ol>
    </section>

    <p v-if="message.status === 'stopped' && !message.pending" class="text-caption text-ink-muted">已停止產生，上面是停止前寫出的部分。</p>

    <!-- 失敗：後端的原因＋再試一次 -->
    <div v-if="message.error" class="flex flex-wrap items-center gap-2 border border-danger-hue/40 bg-danger-hue/10 px-3 py-2" role="alert">
      <p class="min-w-0 flex-1 text-body text-danger">{{ message.error }}</p>
      <button v-if="message.retry" type="button" :class="ACTION" :disabled="busy" @click="emit('retry')">再試一次</button>
    </div>

    <!-- 動作：回答真的出來才顯示 -->
    <div v-if="finished && message.content" class="flex flex-wrap items-center gap-2">
      <button type="button" :class="ACTION" @click="copy">
        {{ copyState === 'done' ? '已複製' : copyState === 'failed' ? '瀏覽器不允許複製' : '複製' }}
      </button>
      <button v-if="last && message.source !== 'site'" type="button" :class="ACTION" :disabled="busy" @click="emit('regenerate')">重新產生</button>
      <button v-if="last && message.suggestSearch" type="button" :class="ACTION" :disabled="busy" @click="emit('search')">🔎 上網查</button>
      <button v-if="message.source === 'site'" type="button" :class="ACTION" :disabled="busy" @click="emit('ask-ai')">還想問 → 問 AI</button>
    </div>
  </article>
</template>
