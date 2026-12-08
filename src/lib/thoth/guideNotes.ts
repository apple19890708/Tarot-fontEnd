// 學習手冊的書籤、畫重點與筆記的狀態（2026-12-05，會員功能）。
// 全站共用一份：登入後載一次全部章節的（一個人最多 2000 筆，量很小），登出就清掉；
// 新增、修改、刪除等後端回應了才改清單（不做樂觀更新：失敗時畫面不會先畫上又消失）
import { effectScope, ref, watch } from 'vue'
import type { EffectScope } from 'vue'

import { createGuideNote, deleteGuideNote, fetchGuideNotes, updateGuideNote } from '../api'
import { isLoggedIn } from '../auth'
import type { GuideNote, GuideNoteColor, GuideNoteCreate, GuideNotePatch, JournalContent } from '../../types'

export const NOTE_COLORS: { key: GuideNoteColor; label: string }[] = [
  { key: 'yellow', label: '黃' },
  { key: 'green', label: '綠' },
  { key: 'blue', label: '藍' },
  { key: 'pink', label: '粉紅' },
]

// 螢光筆的底色（書頁一律是和紙配色，日夜不變，顏色可以寫死）；色票與畫在文字上的 mark 共用
export const NOTE_COLOR_CLASS: Record<GuideNoteColor, string> = {
  yellow: 'bg-[rgb(250_210_70/0.5)]',
  green: 'bg-[rgb(130_205_110/0.45)]',
  blue: 'bg-[rgb(120_185_240/0.45)]',
  pink: 'bg-[rgb(245_140_185/0.45)]',
}

// 筆記的內容（Tiptap JSON）：有格式的直接用；只有純文字的（舊資料、後端還是舊版）一行一段；沒有筆記回 null
export function noteContentOf(note: Pick<GuideNote, 'note' | 'noteContent'>): JournalContent | null {
  if (note.noteContent) return note.noteContent
  if (!note.note.trim()) return null
  const lines = note.note.split('\n')
  return { type: 'doc', content: lines.map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })) }
}

const notes = ref<GuideNote[]>([])
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const error = ref('')
let loadId = 0

async function load() {
  const id = ++loadId
  status.value = 'loading'
  error.value = ''
  try {
    const result = await fetchGuideNotes()
    if (id !== loadId) return
    notes.value = result.notes
    status.value = 'ready'
  } catch (err) {
    if (id !== loadId) return
    error.value = err instanceof Error ? err.message : '讀取失敗'
    status.value = 'error'
  }
}

// 登入狀態的監看只建一次，放在獨立的 effectScope（detached）：
// 在元件的 setup 裡直接 watch 的話，監看跟著第一次用到的元件（學習手冊頁）卸載就停了，
// 之後在別頁登入、登出都不會重載或清掉（2026-12-08 審查：訪客選字後去登入，回來筆記沒載；登出後上一個人的重點還在）
let scope: EffectScope | null = null
function start() {
  if (scope) return
  scope = effectScope(true)
  scope.run(() =>
    watch(
      isLoggedIn,
      (loggedIn) => {
        loadId += 1
        if (loggedIn) return void load()
        notes.value = []
        status.value = 'idle'
        error.value = ''
      },
      { immediate: true },
    ),
  )
}

async function add(input: Omit<GuideNoteCreate, 'guide'>) {
  const { note } = await createGuideNote({ guide: 'thoth', ...input })
  notes.value = [...notes.value, note]
  return note
}

async function update(id: string, input: GuideNotePatch) {
  const { note } = await updateGuideNote(id, input)
  notes.value = notes.value.map((item) => (item.id === id ? note : item))
  return note
}

async function remove(id: string) {
  await deleteGuideNote(id)
  notes.value = notes.value.filter((item) => item.id !== id)
}

export function useGuideNotes() {
  start()
  return { notes, status, error, load, add, update, remove }
}
