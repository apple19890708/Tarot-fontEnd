<script setup lang="ts">
// 學習手冊的看筆記（2026-12-05 使用者要求「有寫筆記的段落後面多一個圖示，點了檢視筆記」）：
// 上面引用那段原文，下面用唯讀的 Tiptap 顯示筆記（和占卜日記的 JournalContentView 同一套，不用 v-html）。
// 「編輯」打開筆記編輯器；Esc、關閉、點背景都會關
import { computed, ref } from 'vue'

import JournalContentView from '../journal/JournalContentView.vue'
import { backdropClose } from '../../lib/backdropClose'
import { noteContentOf } from '../../lib/thoth/guideNotes'
import { useDialogFocus } from '../../lib/useDialogFocus'
import { useScrollLock } from '../../lib/useScrollLock'
import type { GuideNote } from '../../types'

const props = defineProps<{ note: GuideNote }>()
const emit = defineEmits<{ edit: []; close: [] }>()

const panelEl = ref<HTMLElement | null>(null)
const closeEl = ref<HTMLElement | null>(null)
const content = computed(() => noteContentOf(props.note))
const updated = computed(() => new Date(props.note.updatedAt).toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' }))

useScrollLock()
// 按下與放開都在背景上才關（在筆記裡選字拖出去放開不算）
const backdrop = backdropClose(() => emit('close'))
useDialogFocus(panelEl, { initialFocus: closeEl, onEscape: () => emit('close') })
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-[55] flex items-center justify-center bg-overlay p-4" @pointerdown="backdrop.pointerdown" @click="backdrop.click">
      <div
        ref="panelEl"
        role="dialog"
        aria-modal="true"
        aria-label="筆記"
        class="book-paper flex max-h-full w-full max-w-xl flex-col gap-3 rounded-lg border-4 border-frame bg-surface p-5 font-serif text-ink shadow-[0_18px_40px_rgb(0_0_0/0.45)]"
      >
        <div class="flex items-baseline justify-between gap-3">
          <p class="text-subtitle font-bold text-up">筆記</p>
          <p class="text-caption text-ink-muted">{{ updated }}</p>
        </div>
        <blockquote class="max-h-24 shrink-0 overflow-y-auto border-l-4 border-accent-hue bg-accent-soft px-3 py-2 text-body text-ink-soft">{{ note.quote }}</blockquote>
        <div class="min-h-0 flex-1 overflow-y-auto px-1">
          <JournalContentView v-if="content" :content="content" />
          <p v-else class="text-body text-ink-muted">這段重點還沒有筆記。</p>
        </div>
        <div class="flex justify-end gap-2">
          <button
            ref="closeEl"
            type="button"
            class="min-h-11 cursor-pointer border border-tint/20 px-4 text-button text-ink transition hover:bg-tint/5 active:translate-y-[1px]"
            @click="emit('close')"
          >
            關閉
          </button>
          <button
            type="button"
            class="min-h-11 cursor-pointer border border-up-hue/40 bg-up-soft px-5 text-button font-bold text-up transition hover:bg-up-hue/15 active:translate-y-[1px]"
            @click="emit('edit')"
          >
            編輯
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
