<script setup lang="ts">
// 學習手冊的畫重點工具列（2026-12-05 使用者要求書籤、畫重點、筆記）：
// - create：選起一段字後浮在選取範圍上方：四色螢光筆＋「筆記」
// - edit：點已畫的重點：換顏色、寫或改筆記、刪除
// - guest：沒登入時選字，提示登入後才能用（會員功能）
// 浮在畫面上（fixed），上方放不下就放到下方；手機長按選字時系統選單在上方，改放下方避開。
// 按鈕用 pointerdown.prevent：點下去時不讓瀏覽器把選取範圍清掉。Esc、點外面（不是重點本身）就關
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { NOTE_COLORS, NOTE_COLOR_CLASS } from '../../lib/thoth/guideNotes'
import type { GuideNoteColor } from '../../types'

const props = defineProps<{
  mode: 'create' | 'edit' | 'guest'
  // 選取範圍（或點到的那段重點）在畫面上的位置
  rect: { top: number; bottom: number; left: number; right: number }
  color?: GuideNoteColor | null
  hasNote?: boolean
  busy?: boolean
  error?: string
  loginTo?: string
}>()
const emit = defineEmits<{ color: [color: GuideNoteColor]; note: []; remove: []; close: [] }>()

const rootEl = ref<HTMLElement | null>(null)
const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

// 位置：水平置中在範圍上，左右留 8px；上方放不下（或手機）就放下方
const BAR_HEIGHT = 52
const style = computed(() => {
  const width = Math.min(320, window.innerWidth - 16)
  const center = (props.rect.left + props.rect.right) / 2
  const left = Math.min(Math.max(8, center - width / 2), window.innerWidth - width - 8)
  const above = props.rect.top - BAR_HEIGHT - 8
  const top = !coarse && above >= 8 ? above : Math.min(props.rect.bottom + 8, window.innerHeight - BAR_HEIGHT - 8)
  return { left: `${left}px`, top: `${top}px`, width: `${width}px` }
})

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.stopPropagation()
  emit('close')
}
function onOutside(event: PointerEvent) {
  const target = event.target
  if (!(target instanceof Node) || rootEl.value?.contains(target)) return
  // 點另一段重點由外層換成那一段；點書頁其他地方（可能是要重新選字）就關
  if (target instanceof Element && target.closest('mark[data-note-id]')) return
  emit('close')
}
onMounted(() => {
  document.addEventListener('keydown', onKeydown, true)
  document.addEventListener('pointerdown', onOutside, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true)
  document.removeEventListener('pointerdown', onOutside, true)
})
</script>

<template>
  <Teleport to="body">
    <div
      ref="rootEl"
      role="toolbar"
      :aria-label="mode === 'edit' ? '這段重點' : '畫重點'"
      class="book-paper fixed z-[45] flex min-h-[52px] items-center gap-1 rounded-lg border-2 border-frame bg-surface px-2 font-serif text-ink shadow-[0_6px_18px_rgb(0_0_0/0.35)]"
      :style="style"
    >
      <template v-if="mode === 'guest'">
        <p class="min-w-0 flex-1 px-1 text-caption text-ink-soft">畫重點、寫筆記是會員功能</p>
        <router-link :to="loginTo ?? '/login'" class="flex min-h-11 shrink-0 items-center px-2 text-button text-up hover:underline">登入 →</router-link>
      </template>
      <template v-else>
        <button
          v-for="item in NOTE_COLORS"
          :key="item.key"
          type="button"
          class="flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center transition hover:-translate-y-0.5 disabled:cursor-wait"
          :aria-label="mode === 'edit' ? `換成${item.label}色` : `用${item.label}色畫重點`"
          :aria-pressed="mode === 'edit' ? color === item.key : undefined"
          :disabled="busy"
          @pointerdown.prevent
          @click="emit('color', item.key)"
        >
          <span
            class="block h-6 w-6 rounded-full border-2"
            :class="[NOTE_COLOR_CLASS[item.key], mode === 'edit' && color === item.key ? 'border-ink' : 'border-tint/30']"
          />
        </button>
        <span class="mx-0.5 h-6 w-px shrink-0 bg-tint/25" aria-hidden="true" />
        <button
          type="button"
          class="flex min-h-11 shrink-0 cursor-pointer items-center px-2 text-button text-ink transition hover:text-up disabled:cursor-wait"
          :disabled="busy"
          @pointerdown.prevent
          @click="emit('note')"
        >
          {{ hasNote ? '改筆記' : '筆記' }}
        </button>
        <button
          v-if="mode === 'edit'"
          type="button"
          class="flex min-h-11 shrink-0 cursor-pointer items-center px-2 text-button text-danger transition hover:underline disabled:cursor-wait"
          :disabled="busy"
          @pointerdown.prevent
          @click="emit('remove')"
        >
          刪除
        </button>
      </template>
      <p v-if="error" class="absolute top-full right-0 left-0 mt-1 rounded bg-surface px-2 py-1 text-caption text-danger shadow" role="alert">{{ error }}</p>
    </div>
  </Teleport>
</template>
