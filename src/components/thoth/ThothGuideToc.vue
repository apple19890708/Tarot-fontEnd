<script setup lang="ts">
// 托特學習手冊的側邊面板（2026-12-05 使用者要求：章節很長，書邊要有一張書籤，展開後快速找到對應的標題；
// 同一天再要求書籤、畫重點、筆記）。書本模式從書的左緣滑出、蓋在左頁上；手機是從左邊滑出的抽屜。
// 三個分頁：
// - 目錄：本章的小節（h2）與底下的逐張說明、案例（h3）；書本模式標頁碼，正在看的跨頁標亮
// - 書籤、重點：自己的書籤與畫重點（含筆記），全部章節，依章節排；本章的標頁碼，別章的標章名，點了翻過去
//   （會員功能：沒登入時顯示登入的入口）
// 上方可以打字篩選（目錄找標題、書籤找標題與文字、重點找原文與筆記）。
// 開著時鎖住頁面捲動；Esc、點外面、選了項目都會關上（選項目由外層翻頁）。
// 焦點（2026-12-08 審查）：Tab 只在面板裡循環，關上後焦點回到打開它的書籤（useDialogFocus）。
// 手機的抽屜後面墊一層透明的遮罩：點外面只關面板，不會順便點到底下的連結或按鈕
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

import { NOTE_COLOR_CLASS } from '../../lib/thoth/guideNotes'
import { useDialogFocus } from '../../lib/useDialogFocus'
import { useScrollLock } from '../../lib/useScrollLock'
import type { GuideNote } from '../../types'

export interface GuideTocItem {
  label: string
  level: 1 | 2
  // 書本模式的頁碼（從 1 起）；手機沒有頁碼
  page: number | null
  // 在目前看的跨頁上
  current: boolean
  el: HTMLElement
}

export interface GuideNoteItem {
  note: GuideNote
  // 「第 2 章」；本章的是 null（改標頁碼）
  chapterLabel: string | null
  chapterOrder: number
  page: number | null
  // 本章裡找不到原文（手冊內容改過）
  missing: boolean
}

export type GuidePanelTab = 'toc' | 'bookmark' | 'highlight'

const props = defineProps<{
  items: GuideTocItem[]
  notes: GuideNoteItem[]
  book: boolean
  loggedIn: boolean
  loginTo: string
  notesStatus: 'idle' | 'loading' | 'ready' | 'error'
  tab: GuidePanelTab
}>()
const emit = defineEmits<{ go: [el: HTMLElement]; openNote: [note: GuideNote]; removeNote: [note: GuideNote]; retry: []; close: []; 'update:tab': [tab: GuidePanelTab] }>()

useScrollLock()

const TABS: { key: GuidePanelTab; label: string }[] = [
  { key: 'toc', label: '目錄' },
  { key: 'bookmark', label: '書籤' },
  { key: 'highlight', label: '重點' },
]
const PLACEHOLDER: Record<GuidePanelTab, string> = { toc: '打字找標題或牌名', bookmark: '找書籤', highlight: '找重點或筆記' }

const query = ref('')
const rootEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const q = computed(() => query.value.trim())

// ---- 目錄 ----
// 依小節分組；篩選時，小節標題符合就整組留著，否則只留符合的子項目
const groups = computed(() => {
  const list: { head: GuideTocItem | null; children: GuideTocItem[] }[] = []
  for (const item of props.items) {
    if (item.level === 1 || list.length === 0) list.push({ head: item.level === 1 ? item : null, children: item.level === 1 ? [] : [item] })
    else list[list.length - 1]!.children.push(item)
  }
  if (!q.value) return list
  return list
    .map((group) => (group.head?.label.includes(q.value) ? group : { ...group, children: group.children.filter((child) => child.label.includes(q.value)) }))
    .filter((group) => group.head?.label.includes(q.value) || group.children.length > 0)
})

// ---- 書籤、重點 ----
const counts = computed(() => ({
  bookmark: props.notes.filter((item) => item.note.kind === 'bookmark').length,
  highlight: props.notes.filter((item) => item.note.kind === 'highlight').length,
}))
// 本章的排前面（依頁碼），其他章依章節順序；同一章裡依建立順序
const noteList = computed(() => {
  const kind = props.tab === 'bookmark' ? 'bookmark' : 'highlight'
  return props.notes
    .filter((item) => item.note.kind === kind)
    .filter((item) => !q.value || [item.note.quote, item.note.note, item.note.label].some((text) => text.includes(q.value)))
    .sort((a, b) => {
      const here = Number(b.chapterLabel === null) - Number(a.chapterLabel === null)
      if (here) return here
      if (a.chapterOrder !== b.chapterOrder) return a.chapterOrder - b.chapterOrder
      return (a.page ?? 0) - (b.page ?? 0)
    })
})

const emptyText = computed(() => {
  if (props.tab === 'toc') return groups.value.length ? '' : `找不到「${q.value}」，換個字試試。`
  if (noteList.value.length) return ''
  if (q.value) return `找不到「${q.value}」，換個字試試。`
  return props.tab === 'bookmark'
    ? '還沒有書籤。看到想回來的地方，按書上緣的紅色書籤（手機是左下角的「❦ 書籤」）。'
    : '還沒有畫重點。選起一段文字，就會出現四色螢光筆與「筆記」。'
})

function go(item: GuideTocItem) {
  emit('go', item.el)
  emit('close')
}
function openNote(item: GuideNoteItem) {
  emit('openNote', item.note)
  emit('close')
}
// Enter：直接跳到篩選後的第一項
function goFirst() {
  if (props.tab !== 'toc') {
    const first = noteList.value.find((item) => !item.missing)
    if (first) openNote(first)
    return
  }
  const first = groups.value[0]
  const item = first?.children.find((child) => child.label.includes(q.value)) ?? first?.head ?? first?.children[0]
  if (item) go(item)
}

function selectTab(tab: GuidePanelTab) {
  emit('update:tab', tab)
  query.value = ''
  void nextTick(() => inputEl.value?.focus())
}

// Esc（上面疊著刪除確認時交給確認視窗，useDialogFocus 只讓最上層處理）、Tab 循環、焦點還回書籤
useDialogFocus(rootEl, { initialFocus: inputEl, onEscape: () => emit('close') })

function onOutside(event: PointerEvent) {
  const target = event.target
  if (!(target instanceof Node) || rootEl.value?.contains(target)) return
  // 書籤本身也算外面：再按一次由書籤自己關；確認彈窗（刪除）不算外面；手機的遮罩自己處理（點了才關）
  if (target instanceof Element && target.closest('[data-toc-toggle], [data-toc-overlay], [role="alertdialog"], [aria-modal="true"]')) return
  emit('close')
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutside, true)
  // 正在看的那一項捲進清單中間
  void nextTick(() => listEl.value?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'center' }))
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside, true)
})
</script>

<template>
  <!-- 手機：抽屜後面的透明遮罩，點了只關面板 -->
  <div v-if="!book" data-toc-overlay class="fixed inset-0 z-50" aria-hidden="true" @click="emit('close')" />
  <div
    ref="rootEl"
    role="dialog"
    aria-modal="true"
    aria-label="目錄、書籤與重點"
    class="book-paper flex flex-col border-r-4 border-frame bg-surface font-serif text-ink shadow-[8px_0_24px_rgb(0_0_0/0.35)]"
    :class="book ? 'absolute inset-y-1.5 left-1.5 z-30 w-[23rem] rounded-l-md sm:inset-y-2.5 sm:left-2.5' : 'fixed inset-y-0 left-0 z-50 w-[min(23rem,88vw)]'"
  >
    <div class="flex items-end justify-between gap-2 border-b border-tint/20 px-2 pt-2">
      <div role="tablist" aria-label="面板" class="flex gap-0.5">
        <button
          v-for="item in TABS"
          :key="item.key"
          type="button"
          role="tab"
          class="flex min-h-11 cursor-pointer items-center gap-1 border-b-2 px-3 text-button transition"
          :class="tab === item.key ? 'border-up-hue font-bold text-up' : 'border-transparent text-ink-muted hover:text-ink'"
          :aria-selected="tab === item.key"
          @click="selectTab(item.key)"
        >
          {{ item.label }}
          <span v-if="item.key !== 'toc' && loggedIn && counts[item.key]" class="text-caption font-normal text-ink-muted">{{ counts[item.key] }}</span>
        </button>
      </div>
      <button
        type="button"
        class="flex h-11 w-11 cursor-pointer items-center justify-center text-title text-ink-muted transition hover:text-ink active:translate-y-[1px]"
        aria-label="關閉面板"
        @click="emit('close')"
      >
        ×
      </button>
    </div>

    <!-- 書籤、重點是會員功能 -->
    <div v-if="tab !== 'toc' && !loggedIn" class="flex flex-col items-start gap-3 px-4 py-5 text-body text-ink-soft">
      <p>書籤、畫重點與筆記是會員功能：登入後存在你的帳號裡，換電腦、換手機都看得到。</p>
      <router-link :to="loginTo" class="flex min-h-11 items-center border border-up-hue/40 bg-up-soft px-4 text-button text-up transition hover:bg-up-hue/15">登入 →</router-link>
    </div>
    <template v-else>
      <div class="border-b border-tint/20 px-4 py-3">
        <input
          ref="inputEl"
          v-model="query"
          type="search"
          enterkeyhint="go"
          :placeholder="PLACEHOLDER[tab]"
          :aria-label="`篩選${TABS.find((item) => item.key === tab)?.label}`"
          class="w-full border border-tint/25 bg-raised/60 px-3 py-2 text-body text-ink outline-none transition placeholder:text-ink-muted focus:border-up-hue/60"
          @keydown.enter.prevent="goFirst"
        />
      </div>
      <div ref="listEl" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2 [scrollbar-width:thin]">
        <!-- 目錄 -->
        <template v-if="tab === 'toc'">
          <section v-for="(group, index) in groups" :key="group.head?.label ?? `top-${index}`" class="mb-1">
            <button
              v-if="group.head"
              type="button"
              class="flex min-h-11 w-full cursor-pointer items-baseline gap-2 px-2 py-1.5 text-left text-body font-bold transition hover:bg-tint/10 active:bg-tint/15"
              :class="group.head.current ? 'text-up' : 'text-ink'"
              :aria-current="group.head.current ? 'true' : undefined"
              @click="go(group.head)"
            >
              <span class="min-w-0 flex-1">{{ group.head.label }}</span>
              <span v-if="group.head.page" class="shrink-0 text-caption font-normal text-ink-muted">{{ group.head.page }}</span>
            </button>
            <ul v-if="group.children.length" class="ml-3 border-l border-tint/20">
              <li v-for="child in group.children" :key="child.label">
                <button
                  type="button"
                  class="flex min-h-9 w-full cursor-pointer items-baseline gap-2 py-1 pr-2 pl-3 text-left text-body transition hover:bg-tint/10 active:bg-tint/15"
                  :class="child.current ? 'font-bold text-up' : 'text-ink-soft'"
                  :aria-current="child.current ? 'true' : undefined"
                  @click="go(child)"
                >
                  <span class="min-w-0 flex-1">{{ child.label }}</span>
                  <span v-if="child.page" class="shrink-0 text-caption font-normal text-ink-muted">{{ child.page }}</span>
                </button>
              </li>
            </ul>
          </section>
        </template>

        <!-- 書籤、重點 -->
        <template v-else>
          <p v-if="notesStatus === 'loading'" class="px-2 py-4 text-body text-ink-muted">讀取中…</p>
          <p v-else-if="notesStatus === 'error'" class="flex flex-wrap items-center gap-3 px-2 py-4 text-body text-danger">
            讀取失敗
            <button type="button" class="min-h-11 cursor-pointer border border-tint/20 px-4 text-button text-ink transition hover:bg-tint/5" @click="emit('retry')">重試</button>
          </p>
          <ul v-else class="space-y-1">
            <li v-for="item in noteList" :key="item.note.id" class="flex items-stretch gap-1">
              <button
                type="button"
                class="flex min-h-11 min-w-0 flex-1 cursor-pointer gap-2 px-2 py-2 text-left transition hover:bg-tint/10 active:bg-tint/15 disabled:cursor-default disabled:hover:bg-transparent"
                :disabled="item.missing"
                @click="openNote(item)"
              >
                <span v-if="item.note.kind === 'highlight' && item.note.color" class="mt-1.5 h-3 w-3 shrink-0 rounded-full" :class="NOTE_COLOR_CLASS[item.note.color]" aria-hidden="true" />
                <span v-else class="mt-0.5 shrink-0 text-up" aria-hidden="true">❦</span>
                <span class="min-w-0 flex-1 space-y-0.5">
                  <span v-if="item.note.kind === 'bookmark'" class="block truncate text-body font-bold text-ink">{{ item.note.label || '書籤' }}</span>
                  <span class="line-clamp-2 text-body text-ink-soft">{{ item.note.quote }}</span>
                  <span v-if="item.note.note" class="line-clamp-2 border-l-2 border-accent-hue pl-2 text-caption text-ink">✎ {{ item.note.note }}</span>
                  <span v-if="item.missing" class="block text-caption text-danger">原文改過了，找不到這段的位置</span>
                </span>
                <span class="shrink-0 text-caption text-ink-muted">{{ item.chapterLabel ?? (item.page ? item.page : '本章') }}</span>
              </button>
              <button
                type="button"
                class="flex w-9 shrink-0 cursor-pointer items-center justify-center text-subtitle text-ink-muted transition hover:text-danger"
                :aria-label="item.note.kind === 'bookmark' ? '刪除這個書籤' : '刪除這段重點'"
                @click="emit('removeNote', item.note)"
              >
                ×
              </button>
            </li>
          </ul>
        </template>

        <p v-if="emptyText && notesStatus !== 'loading' && (tab === 'toc' || notesStatus !== 'error')" class="px-2 py-4 text-body text-ink-muted">{{ emptyText }}</p>
      </div>
    </template>
  </div>
</template>
