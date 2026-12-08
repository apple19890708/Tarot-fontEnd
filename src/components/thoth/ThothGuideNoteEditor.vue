<script setup lang="ts">
// 學習手冊的筆記（2026-12-05）：寫在一段重點上。上面引用那段原文，下面是筆記，純文字最多 2000 字。
// 有編輯工具（使用者要求「筆記要有編輯工具」）：粗體、斜體、刪除線、標示、小標題、清單、編號、引用，
// 用占卜日記同一套 Tiptap 設定（lib/journalEditor），後端用同一份白名單驗（services/journalContent.js）。
// 工具列一直顯示在上面（不靠選字跳出），Markdown 快捷鍵（# - 1. >）照樣能用。
// 清空再儲存＝拿掉筆記（重點本身留著）。Esc、取消、點背景都是不存就關；儲存中不能關。
// 內容改過時關閉要先確認（2026-12-08 審查）；點背景要按下與放開都在背景上才算（選字拖出去不算）；
// 選字中（注音）的 Esc 交給輸入法（useDialogFocus）。有沒有改過也告訴外層（dirty），換章前要確認
import type { Editor } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { computed, onBeforeUnmount, ref } from 'vue'

import { backdropClose } from '../../lib/backdropClose'
import { confirmDialog } from '../../lib/confirm'
import { journalExtensions } from '../../lib/journalEditor'
import { useDialogFocus } from '../../lib/useDialogFocus'
import { useScrollLock } from '../../lib/useScrollLock'
import type { JournalContent } from '../../types'

const NOTE_MAX = 2000

const props = defineProps<{ quote: string; initial: JournalContent | null; busy?: boolean; error?: string }>()
// null＝沒有筆記（全部清空）
const emit = defineEmits<{ save: [content: JournalContent | null]; close: []; dirty: [dirty: boolean] }>()

const panelEl = ref<HTMLElement | null>(null)
const length = ref(0)
// 打開時的內容（JSON 字串），比對有沒有改過
let baseline = ''
const dirty = ref(false)
// 工具列的按下狀態要跟著游標更新
const tick = ref(0)
// 純文字字數：段落之間算一個換行，和後端整理出的純文字（services/journalContent.js）一致
// （清單裡的段落會連出好幾個換行，後端收成一個）
const plainLength = (current: Editor) =>
  current
    .getText({ blockSeparator: '\n' })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim().length

const editor = useEditor({
  content: props.initial ?? { type: 'doc', content: [{ type: 'paragraph' }] },
  extensions: journalExtensions({ placeholder: '寫下你的理解、疑問，或和哪一段一起看' }),
  autofocus: 'end',
  editorProps: {
    attributes: {
      class: 'journal-prose min-h-40 px-3 py-2 text-body text-ink outline-none',
      'aria-label': '筆記內容',
      role: 'textbox',
      'aria-multiline': 'true',
    },
    handleKeyDown: (_view, event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        save()
        return true
      }
      return false
    },
  },
  onCreate: ({ editor: current }) => {
    length.value = plainLength(current)
    baseline = JSON.stringify(current.getJSON())
  },
  onUpdate: ({ editor: current }) => {
    length.value = plainLength(current)
    const changed = JSON.stringify(current.getJSON()) !== baseline
    if (changed !== dirty.value) emit('dirty', (dirty.value = changed))
  },
  onTransaction: () => {
    tick.value += 1
  },
})
onBeforeUnmount(() => editor.value?.destroy())

const tooLong = computed(() => length.value > NOTE_MAX)

interface Tool {
  key: string
  label: string
  icon: string
  // 字的樣式（讓按鈕本身看得出是什麼）
  iconClass?: string
  run: () => void
  active: () => boolean
}
const chain = () => editor.value!.chain().focus()
const is = (name: string, attrs?: Record<string, unknown>) => editor.value?.isActive(name, attrs) ?? false
const TOOLS: Tool[][] = [
  [
    { key: 'bold', label: '粗體', icon: 'B', iconClass: 'font-bold', run: () => chain().toggleBold().run(), active: () => is('bold') },
    { key: 'italic', label: '斜體', icon: 'I', iconClass: 'italic', run: () => chain().toggleItalic().run(), active: () => is('italic') },
    { key: 'strike', label: '刪除線', icon: 'S', iconClass: 'line-through', run: () => chain().toggleStrike().run(), active: () => is('strike') },
    { key: 'highlight', label: '標示', icon: '✦', run: () => chain().toggleHighlight().run(), active: () => is('highlight') },
  ],
  [
    { key: 'h3', label: '小標題', icon: 'H', iconClass: 'font-bold', run: () => chain().toggleHeading({ level: 3 }).run(), active: () => is('heading', { level: 3 }) },
    { key: 'bullet', label: '項目清單', icon: '•', run: () => chain().toggleBulletList().run(), active: () => is('bulletList') },
    { key: 'ordered', label: '編號清單', icon: '1.', run: () => chain().toggleOrderedList().run(), active: () => is('orderedList') },
    { key: 'quote', label: '引用', icon: '❝', run: () => chain().toggleBlockquote().run(), active: () => is('blockquote') },
  ],
  [
    { key: 'undo', label: '復原', icon: '↶', run: () => chain().undo().run(), active: () => false },
    { key: 'redo', label: '重做', icon: '↷', run: () => chain().redo().run(), active: () => false },
  ],
]
const isActive = (tool: Tool) => {
  void tick.value
  return tool.active()
}

// 改過的內容關掉前先問；確認視窗開著時不重複問
let asking = false
async function close() {
  if (props.busy || asking) return
  if (dirty.value) {
    asking = true
    const ok = await confirmDialog({ title: '筆記還沒存', message: '剛寫的內容會不見。', confirmText: '不存，關閉', cancelText: '繼續寫', danger: true })
    asking = false
    if (!ok) return void editor.value?.commands.focus()
  }
  emit('close')
}
const backdrop = backdropClose(() => void close())
function save() {
  const current = editor.value
  if (!current || props.busy || tooLong.value) return
  emit('save', plainLength(current) ? (current.getJSON() as JournalContent) : null)
}

useScrollLock()
// 打開時游標直接在筆記裡（不是工具列的第一個鈕）
const editorDom = computed(() => (editor.value?.view.dom as HTMLElement | undefined) ?? null)
useDialogFocus(panelEl, { initialFocus: editorDom, onEscape: close })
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
        <p class="text-subtitle font-bold text-up">筆記</p>
        <blockquote class="max-h-24 shrink-0 overflow-y-auto border-l-4 border-accent-hue bg-accent-soft px-3 py-2 text-body text-ink-soft">{{ quote }}</blockquote>
        <div class="flex min-h-0 flex-1 flex-col border border-tint/25 bg-raised/60 transition focus-within:border-up-hue/60">
          <div role="toolbar" aria-label="筆記的編輯工具" class="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-tint/20 px-1 py-1">
            <template v-for="(group, index) in TOOLS" :key="index">
              <span v-if="index > 0" class="mx-1 h-6 w-px bg-tint/25" aria-hidden="true" />
              <button
                v-for="tool in group"
                :key="tool.key"
                type="button"
                class="flex h-9 min-w-9 cursor-pointer items-center justify-center rounded px-1.5 text-body transition hover:bg-tint/10 disabled:cursor-wait"
                :class="[tool.iconClass, isActive(tool) ? 'bg-up-soft text-up' : 'text-ink']"
                :title="tool.label"
                :aria-label="tool.label"
                :aria-pressed="tool.key === 'undo' || tool.key === 'redo' ? undefined : isActive(tool)"
                :disabled="busy"
                @mousedown.prevent
                @click="tool.run()"
              >
                {{ tool.icon }}
              </button>
            </template>
          </div>
          <EditorContent :editor="editor" class="min-h-0 flex-1 overflow-y-auto" />
        </div>
        <p class="flex justify-between gap-2 text-caption" :class="tooLong ? 'text-danger' : 'text-ink-muted'">
          <span>清空再儲存＝拿掉筆記，重點會留著。Ctrl+Enter 儲存</span>
          <span class="shrink-0">{{ length }}／{{ NOTE_MAX }}</span>
        </p>
        <p v-if="error" class="text-body text-danger" role="alert">{{ error }}</p>
        <div class="flex justify-end gap-2">
          <button
            type="button"
            class="min-h-11 cursor-pointer border border-tint/20 px-4 text-button text-ink transition hover:bg-tint/5 active:translate-y-[1px] disabled:cursor-wait"
            :disabled="busy"
            @click="close"
          >
            取消
          </button>
          <button
            type="button"
            class="min-h-11 cursor-pointer border border-up-hue/40 bg-up-soft px-5 text-button font-bold text-up transition hover:bg-up-hue/15 active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="busy || tooLong"
            @click="save"
          >
            {{ busy ? '儲存中…' : '儲存' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
