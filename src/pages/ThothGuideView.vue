<script setup lang="ts">
// 托特學習手冊（v31）：公開頁（D1），一章一頁（D3）。
// - /thoth/guide 是第 0 章，/thoth/guide/:chapter 是其他章
// - 章節文字在 src/content/thoth-guide/*.md；速查表與互動示範的資料來自後端公開的 /api/thoth/guide（D2）
// - 資料還沒載到時文字照樣先顯示，表格與示範的位置放骨架；載入失敗只影響表格與示範
// - 第 7 章「AI 解讀案例集」（2026-12-08）：[[reading:key]] 的資料另外從 /api/thoth/guide/readings 抓，只有讀到這一章才抓
// - 版面是一本書（2026-12-04 使用者要求「寬版、同時顯示兩頁，像書一樣左右翻」，配色不必照網站的深色玻璃）：
//   寬螢幕一次兩頁、左右翻（useBookPages），一章翻完接下一章；手機是單頁上下捲。書頁一律用和紙配色（style.css 的 .book-paper）
// - 書籤、畫重點、筆記（2026-12-05 使用者要求，會員功能）：選字跳出四色螢光筆（ThothGuideNoteBar），點重點可換色、寫筆記、刪除；
//   書上緣的紅色緞帶把這個跨頁加入書籤（手機是左下角的「書籤」）；書的左緣三張書籤打開目錄／書籤／重點的面板（ThothGuideToc）。
//   位置用引用的文字記（lib/thoth/textAnchor），只畫在章節文字與速查表上
// - 2026-12-08 審查修正：章節全文一章一個 chunk、換章才載（guideContent）；資料載入失敗只在章首放一條訊息；
//   書籤記前一段與小節標題（lib/thoth/guideBookmarks）；換章時筆記編輯器還開著要先問；方向鍵在彈窗、筆記裡不翻頁；
//   換螢幕寬度（含書本⇄單頁）回到原本看的那一段；重點整章只收一次文字、由後往前包
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'

import SkeletonBlock from '../components/SkeletonBlock.vue'
import ThothGuideCardEntry from '../components/thoth/ThothGuideCardEntry.vue'
import ThothMiniTree from '../components/thoth/ThothMiniTree.vue'
import ThothGuideCase from '../components/thoth/ThothGuideCase.vue'
import ThothGuideDemo from '../components/thoth/ThothGuideDemo.vue'
import ThothGuideNoteBar from '../components/thoth/ThothGuideNoteBar.vue'
import ThothGuideReading from '../components/thoth/ThothGuideReading.vue'
import ThothGuideToc from '../components/thoth/ThothGuideToc.vue'
import type { GuideNoteItem, GuidePanelTab, GuideTocItem } from '../components/thoth/ThothGuideToc.vue'
import { AI_TABLE_CLASS, renderAiMarkdown } from '../lib/aiMarkdown'
import { fetchThothGuide, fetchThothGuideReadings } from '../lib/api'
import { guideContext, pickRegionInView } from '../lib/assistant/context'
import type { ViewRect, ViewRegion } from '../lib/assistant/context'
import { useAssistantContext } from '../lib/assistant/state'
import { isLoggedIn } from '../lib/auth'
import { confirmDialog } from '../lib/confirm'
import { bookmarkAnchorOf, locateBookmark } from '../lib/thoth/guideBookmarks'
import type { BookmarkBlock } from '../lib/thoth/guideBookmarks'
import { GUIDE_CHAPTERS, chapterBySlug, loadChapterMarkdown, splitGuideSegments, treeMarkerOf } from '../lib/thoth/guideContent'
import { NOTE_COLOR_CLASS, noteContentOf, useGuideNotes } from '../lib/thoth/guideNotes'
import { guideTableMarkdown } from '../lib/thoth/guideTables'
import { ANNOTATABLE, QUOTE_MAX, anchorOf, clearMarks, collectText, locateAnchor, rangeToOffsets, wrapOffsets } from '../lib/thoth/textAnchor'
import { smoothScrollToElement } from '../lib/motion'
import { flipPage } from '../lib/pageFlip'
import type { FlipDirection } from '../lib/pageFlip'
import { provideSectionNav } from '../lib/sectionNav'
import type { SectionNavItem } from '../lib/sectionNav'
import { useReloadScroll } from '../lib/useReloadScroll'
import { pageQueryOf, spreadOfPageQuery, spreadPageLabel, spreadSnapshot, useBookPages } from '../lib/useBookPages'
import type { GuideNote, GuideNoteAnchor, GuideNoteColor, JournalContent, ThothGuideReadingsResponse, ThothGuideResponse } from '../types'

const route = useRoute()
const router = useRouter()

// 沒帶章節（/thoth/guide）是第 0 章；不認得的章節也回第 0 章
const chapter = computed(() => chapterBySlug(route.params.chapter as string | undefined) ?? GUIDE_CHAPTERS[0]!)
const chapterIndex = computed(() => GUIDE_CHAPTERS.indexOf(chapter.value))
const prev = computed(() => GUIDE_CHAPTERS[chapterIndex.value - 1] ?? null)
const next = computed(() => GUIDE_CHAPTERS[chapterIndex.value + 1] ?? null)
const chapterPath = (slug: string) => (slug === 'start' ? '/thoth/guide' : `/thoth/guide/${slug}`)
const chapterLabel = (number: number) => (number === 0 ? '序' : `第 ${number} 章`)

// 章節全文：一章一個 chunk，打開那一章才載（guideContent）；載到前放段落形狀的骨架
const chapterText = ref<{ slug: string; markdown: string } | null>(null)
const chapterStatus = ref<'loading' | 'ready' | 'error'>('loading')
let chapterLoadId = 0
async function loadChapter() {
  const target = chapter.value
  const id = ++chapterLoadId
  chapterStatus.value = 'loading'
  try {
    const markdown = await loadChapterMarkdown(target)
    if (id !== chapterLoadId) return
    chapterText.value = { slug: target.slug, markdown }
    chapterStatus.value = 'ready'
    // 下一章先在背景載好，翻到章末接下一章時不用等
    const following = GUIDE_CHAPTERS[GUIDE_CHAPTERS.indexOf(target) + 1]
    if (following) void loadChapterMarkdown(following).catch(() => undefined)
  } catch {
    if (id !== chapterLoadId) return
    chapterStatus.value = 'error'
  }
}
watch(() => chapter.value.slug, loadChapter, { immediate: true })
const chapterReady = computed(() => chapterStatus.value === 'ready' && chapterText.value?.slug === chapter.value.slug)

// 文字段先轉成 HTML；表格段等資料載到才組
const segments = computed(() =>
  chapterReady.value
    ? splitGuideSegments(chapterText.value!.markdown).map((segment, index) => ({
        ...segment,
        id: `${chapter.value.slug}-${index}`,
        html: segment.type === 'markdown' ? renderAiMarkdown(segment.text) : '',
      }))
    : [],
)
// 這一章有沒有要等後端資料的段（速查表、示範、案例、逐張說明）：載入失敗的訊息只在有的章出現
const hasDataSegments = computed(() => segments.value.some((segment) => segment.type !== 'markdown'))

const guide = ref<ThothGuideResponse | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const error = ref('')

async function load() {
  status.value = 'loading'
  error.value = ''
  try {
    guide.value = await fetchThothGuide()
    status.value = 'ready'
  } catch (err) {
    error.value = err instanceof Error ? err.message : '讀取失敗'
    status.value = 'error'
  }
}
onMounted(load)

// AI 解讀案例集（第 7 章）的案例：這一章有 [[reading:…]] 才抓（內容幾萬字，不和 /guide 一起抓）；抓過一次就留著
const needsReadings = computed(() => segments.value.some((segment) => segment.type === 'reading'))
const readings = ref<ThothGuideReadingsResponse | null>(null)
const readingsStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const readingsError = ref('')
async function loadReadings() {
  readingsStatus.value = 'loading'
  readingsError.value = ''
  try {
    readings.value = await fetchThothGuideReadings()
    readingsStatus.value = 'ready'
  } catch (err) {
    readingsError.value = err instanceof Error ? err.message : '讀取失敗'
    readingsStatus.value = 'error'
  }
}
watch(
  needsReadings,
  (needed) => {
    if (needed && readingsStatus.value === 'idle') void loadReadings()
  },
  { immediate: true },
)
const readingByKey = computed(() => new Map((readings.value?.readings ?? []).map((item) => [item.key, item])))
// 後端資料載入失敗（/guide 或案例）：章首一條訊息，重試只重抓失敗的那一份
const dataFailed = computed(() => (hasDataSegments.value && status.value === 'error') || (needsReadings.value && readingsStatus.value === 'error'))
const dataError = computed(() => (status.value === 'error' ? error.value : readingsError.value))
function retryData() {
  if (status.value === 'error') void load()
  if (needsReadings.value && readingsStatus.value === 'error') void loadReadings()
}
// 章節文字與後端資料都到了：跳到網址的段落、從面板打開別章的重點，都要等這個
const contentReady = computed(() => status.value === 'ready' && chapterReady.value && (!needsReadings.value || readingsStatus.value === 'ready'))

// ---- 書本翻頁（寬螢幕）----
const viewport = ref<HTMLElement | null>(null)
const flow = ref<HTMLElement | null>(null)
const book = useBookPages(viewport, flow)
const { enabled: bookMode, spread, spreadCount, pageCount } = book
// 欄距：和 flow 的 gap-x-24 一致，翻頁位移＝容器寬＋欄距
const BOOK_GAP = '6rem'
const flowStyle = computed(() => (bookMode.value ? { transform: `translateX(calc(${-spread.value} * (100% + ${BOOK_GAP})))` } : {}))
const pageLabel = computed(() => spreadPageLabel(spread.value, pageCount.value))
const atFirst = computed(() => spread.value === 0)
const atLast = computed(() => spread.value >= spreadCount.value - 1)

// 章節書籤在手機上橫向捲動：目前這一章的書籤捲進畫面
const tabs = ref<HTMLElement | null>(null)
function revealCurrentTab() {
  const list = tabs.value
  const current = list?.querySelector<HTMLElement>('[aria-current="page"]')
  if (list && current) list.scrollLeft = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2
}
onMounted(revealCurrentTab)

// 換章：回到頁首；從下一章往回翻（?page=last）停在最後一個跨頁；
// 網址帶 ?page=N（重新整理、分享連結）停在第 N 頁所在的跨頁（2026-12-05 使用者回報重新整理都回到第一頁）
watch(
  () => chapter.value.slug,
  () => {
    window.scrollTo({ top: 0 })
    const page = route.query.page
    const target = spreadOfPageQuery(page)
    if (page === 'last') book.goTo(0, { last: true })
    else book.goTo(target ?? 0, { hold: target !== null })
    void nextTick(revealCurrentTab)
  },
  { immediate: true },
)
// 翻到哪一頁就寫進網址（replace，不多一筆上一頁）；還在等內容載完、停回原本那頁時不寫，免得被暫時偏少的頁數蓋掉
watch(spread, (value) => {
  if (!bookMode.value || book.holding()) return
  const page = pageQueryOf(value)
  if (route.query.page === page) return
  const query = { ...route.query }
  if (page) query.page = page
  else delete query.page
  void router.replace({ query, hash: route.hash })
})
// 內容換了（換章、資料載到、切成書本模式）：重新觀察每一段的大小並量頁數
watch([segments, guide, readings, bookMode], () => nextTick(() => (book.observe(), book.measure())), { flush: 'post', immediate: true })

// 翻頁轉場（pageFlip）：書頁上疊一層放畫面複本，一張紙以書脊為軸翻過去
const flipLayer = ref<HTMLElement | null>(null)
function turnTo(target: number, direction: FlipDirection) {
  const layer = flipLayer.value
  const source = viewport.value
  const apply = () => ((spread.value = target), nextTick())
  if (!layer || !source) return void apply()
  const box = flow.value
  // 只複製看得到的那兩頁（章節很長時整章複製會卡），見 spreadSnapshot
  const prototype = box ? (host: HTMLElement) => spreadSnapshot(source, box, host) : undefined
  flipping = true
  void flipPage(layer, source, direction, apply, { prototype }).finally(() => (flipping = false))
}
// 翻頁轉場還在播：方向鍵不接著翻（按住不放也不會連翻）
let flipping = false

function nextSpread() {
  book.settle()
  if (!atLast.value) turnTo(spread.value + 1, 'next')
  else if (next.value) void router.push(chapterPath(next.value.slug))
}
function prevSpread() {
  book.settle()
  if (!atFirst.value) turnTo(spread.value - 1, 'prev')
  else if (prev.value) void router.push({ path: chapterPath(prev.value.slug), query: { page: 'last' } })
}

// 手機（上下捲動）重新整理後回到原本捲到的位置；書本模式靠網址的 ?page=N，不用這個。
// 帶 #段落 的網址由 revealHash 負責，不還原
useReloadScroll(() => route.path, {
  ready: () => contentReady.value,
  enabled: () => !bookMode.value && !route.hash,
})

// 鍵盤左右鍵翻頁。不攔的情況（2026-12-08 審查）：
// - 彈窗開著（筆記、看筆記、確認、放大的牌、目錄面板，都有 aria-modal）
// - 焦點在輸入框、對話框裡，或在筆記內容裡（含唯讀的 Tiptap，方向鍵是移動游標）
// 按住不放（repeat）、上一次翻頁還在播：不接著翻
function onKeydown(event: KeyboardEvent) {
  if (!bookMode.value || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  if (document.querySelector('[aria-modal="true"]')) return
  const target = event.target
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable], .ProseMirror, [role="dialog"], [role="alertdialog"]')) return
  event.preventDefault()
  if (event.repeat || flipping) return
  if (event.key === 'ArrowRight') nextSpread()
  else prevSpread()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

// 跳到段落（全站右上角的浮動選單）：本章的小節（h2）與逐張說明、案例（h3）。
// 章節很長（第 2 章逐張說明 78 張），書本模式翻到那一節所在的跨頁，手機捲過去
// 書本模式：這一節落在第幾個跨頁
function spreadOf(el: HTMLElement, box: HTMLElement) {
  const gap = Number.parseFloat(getComputedStyle(box).columnGap) || 0
  // 兩者都跟著內容位移，相減就是這一節在整排內容裡的位置
  const offset = el.getBoundingClientRect().left - box.getBoundingClientRect().left
  return Math.min(Math.max(0, Math.floor(offset / (box.clientWidth + gap))), spreadCount.value - 1)
}
function jumpTo(el: HTMLElement) {
  const box = flow.value
  if (!bookMode.value || !box) return smoothScrollToElement(el)
  const target = spreadOf(el, box)
  book.settle()
  if (target !== spread.value) turnTo(target, target > spread.value ? 'next' : 'prev')
}
// 章節的小節標題：章節文字裡的 h2／h3，加上逐張說明的牌名。
// 元件自己的標題（示範、案例裡的「元素關係」「今日星空」）不算，否則目錄每個案例底下都多出幾行一樣的（2026-12-08）
const SECTION_HEADINGS = `${ANNOTATABLE} :is(h2, h3), section[id^="card-"] h3`
function collectSections(): SectionNavItem[] {
  const headings = Array.from(flow.value?.querySelectorAll<HTMLElement>(SECTION_HEADINGS) ?? [])
  return headings.map((el) => ({ label: el.textContent?.trim() ?? '', level: el.tagName === 'H2' ? 1 : 2, go: () => jumpTo(el) }))
}
// 本章目錄（書邊的書籤）：打開時才量每一節在第幾頁、是不是正在看的跨頁
const tocOpen = ref(false)
const panelTab = ref<GuidePanelTab>('toc')
const tocItems = ref<GuideTocItem[]>([])
function pageOf(el: HTMLElement, box: HTMLElement) {
  const gap = Number.parseFloat(getComputedStyle(box).columnGap) || 0
  const columnWidth = (box.clientWidth - gap) / 2
  const offset = el.getBoundingClientRect().left - box.getBoundingClientRect().left
  return Math.max(0, Math.floor((offset + 1) / (columnWidth + gap))) + 1
}
function toggleToc(tab: GuidePanelTab = 'toc') {
  // 開著時按同一張書籤是關；按另一張是換分頁
  if (tocOpen.value && panelTab.value === tab) return void (tocOpen.value = false)
  panelTab.value = tab
  if (tocOpen.value) return
  const box = flow.value
  const headings = Array.from(box?.querySelectorAll<HTMLElement>(SECTION_HEADINGS) ?? [])
  tocItems.value = headings.map((el) => {
    const page = bookMode.value && box ? pageOf(el, box) : null
    return {
      label: el.textContent?.trim() ?? '',
      level: el.tagName === 'H2' ? 1 : 2,
      page,
      current: page !== null && Math.floor((page - 1) / 2) === spread.value,
      el,
    }
  })
  tocOpen.value = true
}
watch(() => chapter.value.slug, () => (tocOpen.value = false))

let releaseSectionNav: (() => void) | null = null
onMounted(() => (releaseSectionNav = provideSectionNav({ items: collectSections, cardStyle: false })))
onBeforeUnmount(() => releaseSectionNav?.())

const cardBySlug = computed(() => new Map((guide.value?.cards ?? []).map((card) => [card.slug, card])))

// 網址帶 #card-slug 或 #小節標題（結果頁的「在學習手冊看這張牌」連過來）：
// 資料載到、排好版之後直接翻到（捲到）那一節，不播翻頁動畫。逐張說明的牌要等資料載到才畫得出來
function sectionByHash(hash: string) {
  const key = decodeURIComponent(hash.replace(/^#/, ''))
  const box = flow.value
  if (!key || !box) return null
  return (
    Array.from(box.querySelectorAll<HTMLElement>('[id]')).find((el) => el.id === key) ??
    Array.from(box.querySelectorAll<HTMLElement>(SECTION_HEADINGS)).find((el) => el.textContent?.trim() === key) ??
    null
  )
}
function revealHash() {
  const el = sectionByHash(route.hash)
  const box = flow.value
  if (!el || !box) return
  if (!bookMode.value) return el.scrollIntoView({ block: 'start' })
  book.measure()
  book.goTo(spreadOf(el, box))
}
watch(
  [() => route.hash, () => chapter.value.slug, contentReady],
  () => {
    if (contentReady.value && route.hash) void nextTick(revealHash)
  },
  { flush: 'post', immediate: true },
)

const tableHtml = (key: string) => (guide.value ? renderAiMarkdown(guideTableMarkdown(key, guide.value)) : '')

// ---- 書籤、畫重點、筆記（2026-12-05，會員功能）----
// 筆記的編輯與檢視用到 Tiptap（不小），打開時才載入
const ThothGuideNoteEditor = defineAsyncComponent(() => import('../components/thoth/ThothGuideNoteEditor.vue'))
const ThothGuideNoteViewer = defineAsyncComponent(() => import('../components/thoth/ThothGuideNoteViewer.vue'))
const guideNotes = useGuideNotes()
const { notes } = guideNotes
const loginTo = computed(() => `/login?redirect=${encodeURIComponent(route.fullPath)}`)
const errorText = (err: unknown) => (err instanceof Error ? err.message : '存不起來，請稍後再試。')

// 畫在文字上的重點：<mark data-note-id>。有筆記的加虛線底線
const MARK = 'mark[data-note-id]'
const MARK_BASE = 'cursor-pointer rounded-sm text-inherit [box-decoration-break:clone] focus-visible:outline-2 focus-visible:outline-up-hue'
const MARK_WITH_NOTE = 'underline decoration-accent-hue decoration-dotted decoration-2 underline-offset-4'
const chapterHighlights = computed(() => notes.value.filter((note) => note.chapter === chapter.value.slug && note.kind === 'highlight'))
const chapterBookmarks = computed(() => notes.value.filter((note) => note.chapter === chapter.value.slug && note.kind === 'bookmark'))
// 每次重畫完加 1：面板的頁碼、換章後要翻到的重點都等它
const marksVersion = ref(0)
// 有筆記的重點：最後一段後面放一個「看筆記」的小圖示（2026-12-05 使用者要求）。
// 圖示裡沒有文字節點（只有 SVG 圖形），不會算進 collectText，前後文的位置不受影響
const NOTE_VIEW = 'button[data-note-view]'
const NOTE_VIEW_CLASS =
  'mx-0.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-accent-hue/60 bg-surface align-[-0.35em] text-up shadow-sm transition hover:scale-110 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-up-hue'
const NOTE_VIEW_ICON =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>'
function noteViewButton(note: GuideNote) {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.noteView = note.id
  button.className = NOTE_VIEW_CLASS
  button.title = '看筆記'
  button.setAttribute('aria-label', `看筆記：${note.note.slice(0, 30)}`)
  button.innerHTML = NOTE_VIEW_ICON
  return button
}
function applyMarks() {
  const box = flow.value
  if (!box) return
  for (const button of box.querySelectorAll(NOTE_VIEW)) button.remove()
  clearMarks(box, MARK)
  // 整章的文字只收一次（第 2 章很長，每一段重點各收一次會卡）。
  // 包 <mark> 會切開文字節點：從最後面那段往前包，前面各段在 map 裡的位置才不會跑掉
  const map = collectText(box)
  const placed = chapterHighlights.value
    .map((note) => ({ note, found: locateAnchor(map.text, note) }))
    .filter((item): item is { note: GuideNote; found: { start: number; end: number } } => item.found !== null)
    .sort((a, b) => b.found.start - a.found.start)
  for (const { note, found } of placed) {
    const marks = wrapOffsets(map, found.start, found.end, () => {
      const mark = document.createElement('mark')
      mark.dataset.noteId = note.id
      mark.className = `${MARK_BASE} ${NOTE_COLOR_CLASS[note.color ?? 'yellow']} ${note.note ? MARK_WITH_NOTE : ''}`
      return mark
    })
    // 鍵盤也點得到：只有第一段可以聚焦，避免一段重點佔好幾個 Tab
    const first = marks[0]
    if (first) {
      first.tabIndex = 0
      first.setAttribute('role', 'button')
      first.setAttribute('aria-label', `${note.note ? '有筆記的' : ''}重點：${note.quote.slice(0, 30)}`)
    }
    if (note.note) marks[marks.length - 1]?.after(noteViewButton(note))
  }
  marksVersion.value += 1
}
// 只在本章重點的 id、顏色、筆記有變時重畫（加書籤、別章的重點改了不重畫整章）
const highlightKey = computed(() => chapterHighlights.value.map((note) => `${note.id}:${note.color}:${note.note.slice(0, 30)}`).join('|'))
watch([highlightKey, segments, guide, readings, bookMode], () => nextTick(applyMarks), { flush: 'post', immediate: true })

// 選字的工具列：create（選起一段字）、edit（點已畫的重點）、guest（沒登入）
type BarRect = { top: number; bottom: number; left: number; right: number }
const bar = ref<{ mode: 'create' | 'edit' | 'guest'; rect: BarRect; anchor?: GuideNoteAnchor; noteId?: string } | null>(null)
const barBusy = ref(false)
const barError = ref('')
const barNote = computed(() => (bar.value?.noteId ? (notes.value.find((note) => note.id === bar.value!.noteId) ?? null) : null))
const lastColor = ref<GuideNoteColor>('yellow')
const rectOf = (rect: DOMRect): BarRect => ({ top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right })
function closeBar() {
  bar.value = null
  barError.value = ''
}

// 拖曳選字時不跳（放開才跳）；手機長按選字靠 selectionchange
let pointerDown = false
let selectionTimer = 0
function readSelection() {
  const box = flow.value
  const selection = window.getSelection()
  if (!box || !selection || selection.isCollapsed || selection.rangeCount === 0) {
    if (bar.value && bar.value.mode !== 'edit') closeBar()
    return
  }
  const range = selection.getRangeAt(0)
  if (!box.contains(range.commonAncestorContainer)) return
  const map = collectText(box)
  const offsets = rangeToOffsets(map, range)
  if (!offsets) return
  let { start, end } = offsets
  while (start < end && /\s/.test(map.text[start]!)) start += 1
  while (end > start && /\s/.test(map.text[end - 1]!)) end -= 1
  if (start >= end) return
  bar.value = { mode: isLoggedIn.value ? 'create' : 'guest', rect: rectOf(range.getBoundingClientRect()), anchor: anchorOf(map.text, start, end) }
  barError.value = end - start > QUOTE_MAX ? `一次最多畫 ${QUOTE_MAX} 個字，請選短一點。` : ''
}
function scheduleSelection() {
  window.clearTimeout(selectionTimer)
  if (!pointerDown) selectionTimer = window.setTimeout(readSelection, 200)
}
function onPointerDown() {
  pointerDown = true
}
function onPointerUp() {
  if (!pointerDown) return
  pointerDown = false
  scheduleSelection()
}
// 手機捲動：選字的工具列跟著選取範圍重新定位，點重點的那種就收起來
function onScroll() {
  if (bar.value?.mode === 'edit') closeBar()
  else if (bar.value) scheduleSelection()
}
onMounted(() => {
  document.addEventListener('selectionchange', scheduleSelection)
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('pointerup', onPointerUp, true)
  // 在已選起的字上按住拖曳會變成拖放，收不到 pointerup：拖放結束或指標被取消也算放開
  document.addEventListener('pointercancel', onPointerUp, true)
  document.addEventListener('dragend', onPointerUp, true)
  window.addEventListener('scroll', onScroll, { passive: true })
})
onBeforeUnmount(() => {
  window.clearTimeout(selectionTimer)
  document.removeEventListener('selectionchange', scheduleSelection)
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('pointerup', onPointerUp, true)
  document.removeEventListener('pointercancel', onPointerUp, true)
  document.removeEventListener('dragend', onPointerUp, true)
  window.removeEventListener('scroll', onScroll)
})
// 翻頁、換章：工具列收起來
watch([spread, () => chapter.value.slug], closeBar)

// 點（或按 Enter）已畫的重點：換色、筆記、刪除
function openMark(mark: HTMLElement) {
  const selection = window.getSelection()
  if (selection && !selection.isCollapsed) return
  if (!notes.value.some((note) => note.id === mark.dataset.noteId)) return
  bar.value = { mode: 'edit', rect: rectOf(mark.getBoundingClientRect()), noteId: mark.dataset.noteId }
  barError.value = ''
}
const markOf = (event: Event) => (event.target instanceof Element ? event.target.closest<HTMLElement>(MARK) : null)
function onFlowClick(event: MouseEvent) {
  const view = event.target instanceof Element ? event.target.closest<HTMLElement>(NOTE_VIEW) : null
  if (view) {
    viewNote(view.dataset.noteView)
    return
  }
  const mark = markOf(event)
  if (mark) openMark(mark)
}
function onFlowKeydown(event: KeyboardEvent) {
  const mark = markOf(event)
  if (!mark || (event.key !== 'Enter' && event.key !== ' ')) return
  event.preventDefault()
  openMark(mark)
}

async function pickColor(color: GuideNoteColor) {
  const current = bar.value
  if (!current || barBusy.value || barError.value.startsWith('一次最多')) return
  barBusy.value = true
  barError.value = ''
  lastColor.value = color
  try {
    if (current.mode === 'create' && current.anchor) {
      await guideNotes.add({ chapter: chapter.value.slug, kind: 'highlight', ...current.anchor, color })
      window.getSelection()?.removeAllRanges()
    } else if (current.mode === 'edit' && current.noteId) {
      await guideNotes.update(current.noteId, { color })
    }
    closeBar()
  } catch (err) {
    barError.value = errorText(err)
  } finally {
    barBusy.value = false
  }
}

async function removeNote(note: GuideNote) {
  const what = note.kind === 'bookmark' ? '書籤' : '重點'
  if (note.note && !(await confirmDialog({ title: `刪除這個${what}`, message: `寫在上面的筆記也會一起刪掉，刪了不能復原。`, confirmText: '刪除', danger: true }))) return
  try {
    await guideNotes.remove(note.id)
    if (bar.value?.noteId === note.id) closeBar()
  } catch (err) {
    await confirmDialog({ alert: true, title: `${what}沒有刪掉`, message: errorText(err) })
  }
}
function removeFromBar() {
  if (barNote.value) void removeNote(barNote.value)
}

// 筆記：寫在新的一段重點（還沒畫）或已畫的重點上。
// 章節記在打開的當下（2026-12-08 審查：兩個網址共用同一個頁面元件，儲存時才讀目前的章，換章後存會存到別章）
const editor = ref<{ chapter: string; quote: string; initial: JournalContent | null; noteId?: string; anchor?: GuideNoteAnchor } | null>(null)
const editorBusy = ref(false)
const editorError = ref('')
// 編輯器裡的內容改過了（編輯器告訴我們）：換章、離開前要先問
const editorDirty = ref(false)
function openEditor() {
  const current = bar.value
  if (!current || barError.value.startsWith('一次最多')) return
  if (current.mode === 'create' && current.anchor) {
    editor.value = { chapter: chapter.value.slug, quote: current.anchor.quote, initial: null, anchor: current.anchor }
    editorDirty.value = false
  } else if (barNote.value) editNote(barNote.value)
  editorError.value = ''
  closeBar()
}
function editNote(note: GuideNote) {
  editor.value = { chapter: note.chapter, quote: note.quote, initial: noteContentOf(note), noteId: note.id }
  editorDirty.value = false
  editorError.value = ''
}
function closeEditor() {
  editor.value = null
  editorDirty.value = false
}
// 看筆記（點重點後面的小圖示）；「編輯」換成編輯器
const viewingId = ref<string | null>(null)
const viewing = computed(() => (viewingId.value ? (notes.value.find((note) => note.id === viewingId.value) ?? null) : null))
function viewNote(id: string | undefined) {
  if (!id || !notes.value.some((note) => note.id === id)) return
  closeBar()
  viewingId.value = id
}
function editViewing() {
  const note = viewing.value
  viewingId.value = null
  if (note) editNote(note)
}
async function saveNote(content: JournalContent | null) {
  const current = editor.value
  if (!current) return
  editorBusy.value = true
  editorError.value = ''
  try {
    if (current.noteId) await guideNotes.update(current.noteId, { noteContent: content })
    else if (current.anchor) {
      await guideNotes.add({ chapter: current.chapter, kind: 'highlight', ...current.anchor, color: lastColor.value, noteContent: content })
      window.getSelection()?.removeAllRanges()
    }
    // 存好之前使用者可能已經關掉、或打開了別的筆記：只關這一個
    if (editor.value === current) closeEditor()
  } catch (err) {
    editorError.value = errorText(err)
  } finally {
    editorBusy.value = false
  }
}

// 換章或離開手冊時筆記編輯器還開著：寫了內容先問（不存就走、或留下來繼續寫），再把編輯器與看筆記關掉。
// 正在儲存的不攔：存的是打開時記下的那一章，存好自己會關
async function leaveChapter() {
  if (editor.value && editorDirty.value && !editorBusy.value) {
    const ok = await confirmDialog({ title: '筆記還沒存', message: '離開這一章，剛寫的筆記不會保存。', confirmText: '不存，離開', cancelText: '繼續寫', danger: true })
    if (!ok) return false
  }
  if (!editorBusy.value) closeEditor()
  viewingId.value = null
  return true
}
// /thoth/guide 與 /thoth/guide/:chapter 是兩個路由、共用這個元件：換到另一個路由走 leave，同一個路由換章走 update；只換 #段落 不算
onBeforeRouteUpdate((to, from) => (to.path === from.path ? true : leaveChapter()))
onBeforeRouteLeave(() => leaveChapter())

// 書籤：記這一頁開頭那一段的前幾十個字、前一段的結尾、它所在的小節標題（lib/thoth/guideBookmarks）
const BOOKMARK_BLOCKS = `${ANNOTATABLE} :is(p, li, h2, h3, tr, blockquote), section[id^="card-"]`
const blockText = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()
interface PageBlock extends BookmarkBlock {
  el: HTMLElement
}
// 畫面上的段落清單（書籤、面板、正在看哪一段共用）：一次走完整章，順便記每一段所在的小節標題。
// 內容重畫（換章、資料載到、切書本模式、重點重畫）後 marksVersion 會加 1，清單跟著重建
let blockCache: { version: number; box: HTMLElement; blocks: PageBlock[] } | null = null
function pageBlocks(): PageBlock[] {
  const box = flow.value
  if (!box) return []
  if (blockCache && blockCache.version === marksVersion.value && blockCache.box === box) return blockCache.blocks
  const blocks: PageBlock[] = []
  let heading = ''
  for (const el of box.querySelectorAll<HTMLElement>(`${BOOKMARK_BLOCKS}, ${SECTION_HEADINGS}`)) {
    if (el.matches(SECTION_HEADINGS)) heading = blockText(el)
    if (!el.matches(BOOKMARK_BLOCKS)) continue
    const text = blockText(el)
    if (!text) continue
    // 逐張說明的牌：標題是牌名（牌名的 h3 在 section 裡面，排在 section 後面）
    const own = el.matches('section[id^="card-"]') ? blockText(el.querySelector('h3') ?? el) : heading
    blocks.push({ el, text, heading: own || chapter.value.title })
  }
  blockCache = { version: marksVersion.value, box, blocks }
  return blocks
}
// 畫面頂端（頂欄下方）的位置：手機上「正在看的那一段」是底緣超過這裡的第一段
const VIEW_TOP = 96
// 現在看的地方：書本模式是這個跨頁的第一段；手機是畫面頂端（頂欄下方）的第一段
function blockAtView() {
  const box = flow.value
  if (!box) return null
  const blocks = pageBlocks()
  if (bookMode.value) return blocks.find((block) => spreadOf(block.el, box) === spread.value)?.el ?? null
  return blocks.find((block) => block.el.getBoundingClientRect().bottom > VIEW_TOP)?.el ?? null
}
function resolveBookmark(note: GuideNote) {
  const blocks = pageBlocks()
  return blocks[locateBookmark(blocks, note)]?.el ?? null
}

// 換螢幕寬度（含書本⇄單頁切換、手機轉向）：回到原本看的那一段（2026-12-08 審查：原本書本模式停在同一個跨頁編號、
// 切換模式回到第 1 頁，內容全換了位置）。平常翻頁、捲動時記住正在看的那一段；寬度變了，等版面排好再回到那一段
let viewAnchor: HTMLElement | null = null
let resizing = false
let resizeTimer = 0
let rememberTimer = 0
let lastWidth = typeof window === 'undefined' ? 0 : window.innerWidth
function rememberView() {
  if (resizing) return
  viewAnchor = blockAtView()
  rememberReading()
}

// AI 小助手的畫面脈絡（v32 2-2）：章節＋第 7 章正在看的案例（跟著翻頁、捲動更新）。只送定位，內容由後端自己查。
// - 第 7 章（AI 解讀案例集）：用「畫面上正在看的那個案例元素」（ThothGuideReading 的 data-reading-key）決定附上哪個案例。
//   原本從段落所在的標題「案例 N」反推：案例本體不是段落，手機捲到案例 N 的後半時找到的是下面「案例 N+1」的標題，附錯案例（2026-12-09 審查 M6）
// - 其他章：小節沒有穩定的 id（後端對其他章的 section 只會原樣寫成「段落：xxx」），label 只寫到章，不寫 AI 拿不到的小節名或牌名（S13）
// 記下案例屬於哪一章，換章時清掉；換章的那一瞬間舊章的案例也不會配到新章（guideContext 會比對章節）
const viewReading = ref<{ chapter: string; key: string } | null>(null)
// 一個案例＝它前面的「### 案例 N」標題與引言（章節文字裡、標題之後的段落）＋案例本體；h2 代表換了一組，前面的標題不算
const READING_PARTS = `${ANNOTATABLE} :is(h2, h3), [data-reading-key]`
function readingRegions(box: HTMLElement): ViewRegion<string>[] {
  const regions: ViewRegion<string>[] = []
  let lead: Element | null = null
  for (const el of box.querySelectorAll<HTMLElement>(READING_PARTS)) {
    const key = el.dataset.readingKey
    if (key === undefined) {
      lead = el.tagName === 'H3' ? el : null
      continue
    }
    const parts: Element[] = []
    for (let node = lead; node; node = node.nextElementSibling) parts.push(node)
    parts.push(el)
    lead = null
    // getClientRects：書本模式跨欄、跨頁的案例一欄一塊
    regions.push({ key, rects: parts.flatMap((part) => Array.from(part.getClientRects())) })
  }
  return regions
}
// 畫面上看得到的範圍：書本模式是書頁的框（別的跨頁被位移到框外）；手機是頂欄下方到視窗底
function viewRect(): ViewRect {
  const box = viewport.value
  if (bookMode.value && box) return box.getBoundingClientRect()
  return { top: VIEW_TOP, bottom: window.innerHeight, left: 0, right: window.innerWidth }
}
function rememberReading() {
  const box = flow.value
  const key = box && needsReadings.value ? pickRegionInView(readingRegions(box), viewRect()) : null
  const slug = chapter.value.slug
  if (key === (viewReading.value?.key ?? null) && (!key || viewReading.value?.chapter === slug)) return
  viewReading.value = key ? { chapter: slug, key } : null
}
watch(
  () => chapter.value.slug,
  () => (viewReading.value = null),
)
const readingKeys = computed(() => segments.value.flatMap((segment) => (segment.type === 'reading' ? [segment.key] : [])))
useAssistantContext(() =>
  guideContext({
    page: String(route.name ?? 'thoth-guide'),
    chapter: { slug: chapter.value.slug, label: chapterLabel(chapter.value.number), title: chapter.value.title },
    readingKeys: readingKeys.value,
    viewReading: viewReading.value,
  }),
)
function restoreView() {
  resizing = false
  const el = viewAnchor
  const box = flow.value
  if (!el?.isConnected || !box) return rememberView()
  if (bookMode.value) {
    book.settle()
    book.measure()
    book.goTo(spreadOf(el, box))
  } else {
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - VIEW_TOP })
  }
  // 版面換了：正在看的案例重新量一次（viewAnchor 不動，連續縮放才不會越跑越遠）
  void nextTick(rememberReading)
}
function onResize() {
  // 手機捲動時網址列收起來也會觸發 resize（只有高度變）：不理，否則會把人拉回去
  if (window.innerWidth === lastWidth) return
  lastWidth = window.innerWidth
  resizing = true
  window.clearTimeout(resizeTimer)
  // 等縮放停下來、書本模式切好、頁數量好之後再回去
  resizeTimer = window.setTimeout(() => void nextTick(restoreView), 200)
}
// 手機捲動停下來時記一次（書本模式由翻頁記）
function rememberLater() {
  window.clearTimeout(rememberTimer)
  rememberTimer = window.setTimeout(rememberView, 150)
}
watch([spread, marksVersion], () => nextTick(rememberView), { flush: 'post' })
onMounted(() => {
  window.addEventListener('resize', onResize)
  window.addEventListener('scroll', rememberLater, { passive: true })
})
onBeforeUnmount(() => {
  window.clearTimeout(resizeTimer)
  window.clearTimeout(rememberTimer)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('scroll', rememberLater)
})
// 書本模式：這個跨頁有沒有書籤（緞帶標紅）
const bookmarkHere = ref<GuideNote | null>(null)
function refreshBookmarkHere() {
  const box = flow.value
  bookmarkHere.value =
    bookMode.value && box
      ? (chapterBookmarks.value.find((note) => {
          const el = resolveBookmark(note)
          return el !== null && spreadOf(el, box) === spread.value
        }) ?? null)
      : null
}
watch([spread, chapterBookmarks, marksVersion, pageCount], () => nextTick(refreshBookmarkHere), { flush: 'post', immediate: true })

const bookmarkBusy = ref(false)
// 手機的書籤鈕按下後短暫顯示「已加入／已拿掉」
const bookmarkFlash = ref('')
let flashTimer = 0
async function toggleBookmark() {
  if (!isLoggedIn.value) return void router.push(loginTo.value)
  const box = flow.value
  if (!box || bookmarkBusy.value) return
  const el = blockAtView()
  const existing = bookMode.value ? bookmarkHere.value : el ? (chapterBookmarks.value.find((note) => resolveBookmark(note) === el) ?? null) : null
  if (!existing && !el) return
  bookmarkBusy.value = true
  try {
    if (existing) await guideNotes.remove(existing.id)
    else if (el) {
      const blocks = pageBlocks()
      const index = blocks.findIndex((block) => block.el === el)
      if (index >= 0) await guideNotes.add({ chapter: chapter.value.slug, kind: 'bookmark', ...bookmarkAnchorOf(blocks, index) })
    }
    bookmarkFlash.value = existing ? '已拿掉書籤' : '已加入書籤'
    window.clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => (bookmarkFlash.value = ''), 1800)
  } catch (err) {
    await confirmDialog({ alert: true, title: '書籤沒有存起來', message: errorText(err) })
  } finally {
    bookmarkBusy.value = false
  }
}
onBeforeUnmount(() => window.clearTimeout(flashTimer))

// 面板的書籤、重點清單：本章的標頁碼（書本模式），找不到原文的標出來
function noteElement(note: GuideNote) {
  const box = flow.value
  if (!box) return null
  return note.kind === 'bookmark' ? resolveBookmark(note) : box.querySelector<HTMLElement>(`mark[data-note-id="${CSS.escape(note.id)}"]`)
}
const noteItems = computed<GuideNoteItem[]>(() => {
  void marksVersion.value
  const box = flow.value
  return notes.value.map((note) => {
    const target = chapterBySlug(note.chapter)
    const here = note.chapter === chapter.value.slug
    const el = here ? noteElement(note) : null
    return {
      note,
      chapterLabel: here ? null : target ? chapterLabel(target.number) : '已移除的章節',
      chapterOrder: target?.number ?? 99,
      page: el && box && bookMode.value ? pageOf(el, box) : null,
      missing: (here && contentReady.value && !el) || !target,
    }
  })
})

// 從面板打開一筆：本章的直接翻（捲）過去；別章的先換章，畫好重點再翻過去（不播翻頁動畫）
const pendingNote = ref<string | null>(null)
function flashNote(note: GuideNote) {
  if (note.kind !== 'highlight') return
  const marks = flow.value?.querySelectorAll<HTMLElement>(`mark[data-note-id="${CSS.escape(note.id)}"]`) ?? []
  for (const mark of marks) mark.classList.add('ring-2', 'ring-up-hue')
  window.setTimeout(() => marks.forEach((mark) => mark.classList.remove('ring-2', 'ring-up-hue')), 1600)
}
function revealNote(note: GuideNote, instant: boolean) {
  const box = flow.value
  const el = noteElement(note)
  if (!el || !box) return
  if (!instant) jumpTo(el)
  else if (!bookMode.value) el.scrollIntoView({ block: 'center' })
  else {
    book.measure()
    book.goTo(spreadOf(el, box))
  }
  flashNote(note)
}
function openNote(note: GuideNote) {
  if (note.chapter === chapter.value.slug) return revealNote(note, false)
  pendingNote.value = note.id
  void router.push(chapterPath(note.chapter))
}
watch(marksVersion, () => {
  const id = pendingNote.value
  if (!id || !contentReady.value) return
  const note = notes.value.find((item) => item.id === id)
  pendingNote.value = null
  if (note && note.chapter === chapter.value.slug) void nextTick(() => revealNote(note, true))
})

// 書頁的文字：襯線字、深棕墨色；小節標題是朱紅加細線，「重點」是淡金底的框
const PROSE =
  'min-w-0 space-y-4 break-words font-serif text-body leading-8 text-ink [&_pre]:overflow-x-auto ' +
  '[&_h2]:mt-8 [&_h2]:border-b [&_h2]:border-up-hue/30 [&_h2]:pb-1 [&_h2]:text-title [&_h2]:font-bold [&_h2]:text-up ' +
  '[&_h2]:clear-both [&_h3]:clear-both [&_h3]:mt-6 [&_h3]:text-subtitle [&_h3]:font-bold [&_h3]:text-ink ' +
  '[&_li]:my-1 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-6 [&_strong]:font-bold [&_strong]:text-accent ' +
  '[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6 [&_ul]:marker:text-up-hue ' +
  '[&_blockquote]:border-l-4 [&_blockquote]:border-accent-hue [&_blockquote]:bg-accent-soft [&_blockquote]:px-4 [&_blockquote]:py-3'
// 書本模式不讓標題落在一頁的最底、重點框與表格的一列不被切開。
// 表格外層原本可左右捲（overflow-x-auto），捲動的框整塊不能分頁，長表格會整個擠到下一頁、留下大片空白；
// 書頁夠寬放得下，改成不捲，表格才能一列一列接到下一頁
const BOOK_BREAKS =
  '[&_blockquote]:break-inside-avoid [&_h2]:break-after-avoid [&_h3]:break-after-avoid [&_tr]:break-inside-avoid [&_div:has(>table)]:overflow-visible'
// 書本模式：一頁的高度（扣掉頂欄、章節書籤、翻頁列）；樹圖、黃道輪限高，才放得進一頁
const BOOK_PAGE = '[--page-h:max(28rem,calc(100dvh-23rem))] h-[var(--page-h)] [&_svg[role=group]]:max-h-[calc(var(--page-h)-17rem)]'
// 完整示範（第 5 章）太高放不進一頁，允許跨頁；其他示範不切開
const demoBreak = (key: string) => (key === 'example' ? '' : 'break-inside-avoid')
// 案例：今日星空＋黃道輪那種放不進一頁，允許跨頁；其他整塊放在同一頁
const caseBreak = (facet: string) => (facet === 'sky' ? '' : 'break-inside-avoid')
// 書的左緣三張書籤（由上往下）；要避開書中間的翻頁鈕（top-1/2）
const SIDE_TABS: { key: GuidePanelTab; label: string; aria: string }[] = [
  { key: 'toc', label: '目錄', aria: '本章目錄' },
  { key: 'bookmark', label: '書籤', aria: '我的書籤' },
  { key: 'highlight', label: '重點', aria: '我的重點與筆記' },
]
const SIDE_TAB_TOP = ['top-8', 'top-[6.75rem]', 'top-[11.5rem]']
</script>

<template>
  <!-- data-no-corner：書本模式剛好一個畫面高，頁尾不替浮動按鈕留位置（按鈕落在書的外框，沒有蓋到翻頁鈕），留了反而要捲 -->
  <div class="mx-auto flex w-full min-w-0 max-w-[96rem] flex-col py-2 xl:px-16" :data-no-corner="bookMode || undefined">
    <!-- 章節書籤：插在書的上緣，選中的那一章和書頁同色 -->
    <nav aria-label="章節" class="min-w-0 px-2 sm:px-4">
      <ol ref="tabs" class="relative flex gap-1 overflow-x-auto [scrollbar-width:thin]">
        <li v-for="item in GUIDE_CHAPTERS" :key="item.slug" class="shrink-0">
          <router-link
            :to="chapterPath(item.slug)"
            class="book-paper flex min-h-11 items-center gap-2 rounded-t-lg px-3 py-1.5 font-serif text-button transition"
            :class="item.slug === chapter.slug ? 'bg-surface font-bold text-up' : 'bg-raised/80 text-ink-muted hover:bg-raised hover:text-ink'"
            :aria-current="item.slug === chapter.slug ? 'page' : undefined"
          >
            <span>{{ item.number }}</span>
            <span class="whitespace-nowrap">{{ item.title }}</span>
          </router-link>
        </li>
      </ol>
    </nav>

    <!-- 書：深棕的書皮包著和紙書頁；寬螢幕中間有書脊的陰影 -->
    <div class="relative rounded-lg bg-frame p-1.5 shadow-[0_18px_40px_rgb(0_0_0/0.45)] sm:p-2.5">
      <article class="book-paper relative overflow-hidden rounded-md bg-surface shadow-[inset_0_0_40px_rgb(120_80_30/0.18)]">
        <div
          v-if="bookMode"
          class="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-28 -translate-x-1/2 bg-[linear-gradient(to_right,transparent,rgb(90_60_30/0.14)_42%,rgb(70_45_20/0.32)_50%,rgb(90_60_30/0.14)_58%,transparent)]"
          aria-hidden="true"
        />
        <!-- 翻頁轉場的畫面複本放這裡（pageFlip）；平常是空的 -->
        <div v-if="bookMode" ref="flipLayer" class="pointer-events-none absolute inset-0 z-[5]" inert aria-hidden="true" />
        <div ref="viewport" class="relative" :class="bookMode ? 'overflow-hidden px-14 py-10' : 'px-4 py-6 sm:px-8'">
          <div
            ref="flow"
            :style="flowStyle"
            :class="[bookMode ? `columns-2 gap-x-24 [column-fill:auto] ${BOOK_PAGE} ${BOOK_BREAKS}` : 'space-y-6']"
            @click="onFlowClick"
            @keydown="onFlowKeydown"
          >
            <!-- 章首 -->
            <header class="mb-6 break-inside-avoid text-center">
              <p class="font-serif text-caption tracking-[0.3em] text-ink-muted">托特學習手冊・{{ chapterLabel(chapter.number) }}</p>
              <h1 class="mt-2 font-serif text-display font-bold text-up">{{ chapter.title }}</h1>
              <p class="mt-2 font-serif text-caption text-ink-muted">{{ chapter.summary }}</p>
              <p class="mt-3 text-subtitle text-accent-hue" aria-hidden="true">— ❦ —</p>
            </header>

            <!-- 章節文字還在載（一章一個 chunk）：段落形狀的骨架；載入失敗給重試 -->
            <div v-if="!chapterReady && chapterStatus === 'loading'" class="space-y-3">
              <p class="sr-only" role="status">章節讀取中…</p>
              <SkeletonBlock class="h-7 w-1/2 rounded-none" />
              <SkeletonBlock v-for="n in 5" :key="n" class="h-4 w-full rounded-none" />
              <SkeletonBlock class="h-4 w-2/3 rounded-none" />
              <SkeletonBlock class="mt-6 h-4 w-full rounded-none" />
              <SkeletonBlock v-for="n in 3" :key="`b${n}`" class="h-4 w-full rounded-none" />
              <SkeletonBlock class="h-4 w-1/3 rounded-none" />
            </div>
            <p v-else-if="!chapterReady" class="mb-4 flex break-inside-avoid flex-wrap items-center gap-3 border border-tint/15 p-4 text-body text-danger" role="alert">
              這一章沒有載到，請檢查網路後再試。
              <button
                type="button"
                class="cursor-pointer border border-tint/20 bg-tint/5 px-4 py-1.5 text-button text-ink transition hover:bg-tint/10 active:translate-y-[1px]"
                @click="loadChapter"
              >
                重試
              </button>
            </p>
            <!-- 速查表、示範、案例、逐張說明的資料（後端）沒載到：章首一條訊息就好，不要每個位置各一個錯誤框 -->
            <p
              v-if="dataFailed"
              class="mb-4 flex break-inside-avoid flex-wrap items-center gap-3 border border-tint/15 p-4 text-body text-danger"
              role="alert"
            >
              {{ needsReadings ? '這一章的案例、圖與範例解讀' : '這一章的速查表、示範與牌的對應' }}沒有載到：{{ dataError }}（文字照常可以讀）
              <button
                type="button"
                class="cursor-pointer border border-tint/20 bg-tint/5 px-4 py-1.5 text-button text-ink transition hover:bg-tint/10 active:translate-y-[1px]"
                @click="retryData"
              >
                重試
              </button>
            </p>

            <template v-for="segment in segments" :key="segment.id">
              <div v-if="segment.type === 'markdown'" data-annotatable :class="[AI_TABLE_CLASS, PROSE, bookMode ? 'mb-4' : '']" v-html="segment.html" />
              <!-- 第 3 章逐條路徑、逐個質點的小樹圖：浮在小節右邊，文字繞著排（下一個標題會 clear，見 PROSE） -->
              <ThothMiniTree
                v-else-if="segment.type === 'tree'"
                v-bind="treeMarkerOf(segment.key) ?? {}"
                routes
                class="float-right mb-2 ml-3 w-28"
              />
              <template v-else>
                <div v-if="guide && segment.type === 'table'" data-annotatable :class="[AI_TABLE_CLASS, PROSE, bookMode ? 'mb-4' : '']" v-html="tableHtml(segment.key)" />
                <ThothGuideDemo v-else-if="guide && segment.type === 'demo'" :demo="segment.key" :guide="guide" :class="[demoBreak(segment.key), bookMode ? 'mb-4' : '']" />
                <!-- 案例練習：舊版後端沒有 cases，整塊不畫 -->
                <template v-else-if="guide && segment.type === 'case'">
                  <ThothGuideCase
                    v-if="guide.cases?.[segment.key]"
                    :facet="guide.cases[segment.key]!.facet"
                    :reading="guide.cases[segment.key]!.reading"
                    :guide="guide"
                    :class="[caseBreak(guide.cases[segment.key]!.facet), bookMode ? 'mb-4' : '']"
                  />
                </template>
                <!-- 逐張說明：牌名、牌面與對應；標題不落在頁底，和後面的說明文字接在一起 -->
                <template v-else-if="guide && segment.type === 'card'">
                  <ThothGuideCardEntry
                    v-if="cardBySlug.get(segment.key)"
                    :card="cardBySlug.get(segment.key)!"
                    :guide="guide"
                    :class="bookMode ? 'mb-3 break-inside-avoid break-after-avoid' : ''"
                  />
                </template>
                <!-- AI 解讀案例集：一個案例；太高放不進一頁，允許跨頁（同第 5 章的完整示範）。舊版後端沒有這個案例就不畫 -->
                <template v-else-if="guide && segment.type === 'reading' && readingsStatus === 'ready'">
                  <ThothGuideReading v-if="readingByKey.get(segment.key)" :item="readingByKey.get(segment.key)!" :guide="guide" :class="bookMode ? 'mb-4' : ''" />
                </template>
                <!-- 案例載入中：和收起時的案例同樣的形狀（問題、牌、元素關係、今日星空、範例解讀的按鈕） -->
                <div
                  v-else-if="segment.type === 'reading' && (status === 'loading' || readingsStatus === 'loading' || readingsStatus === 'idle')"
                  class="space-y-4 border border-tint/20 p-3 sm:p-4"
                  :class="bookMode ? 'mb-4' : ''"
                >
                  <SkeletonBlock class="h-6 w-3/5 rounded-none" />
                  <SkeletonBlock class="h-4 w-24 rounded-none" />
                  <div class="flex flex-wrap gap-2">
                    <SkeletonBlock v-for="n in 3" :key="n" class="h-7 w-28 rounded-none" />
                  </div>
                  <SkeletonBlock class="h-24 w-full rounded-none" />
                  <SkeletonBlock class="h-16 w-full rounded-none" />
                  <SkeletonBlock class="h-11 w-36 rounded-none" />
                </div>
                <!-- 載入中：逐張說明的骨架和牌的條目同樣大小（牌面 16×28、牌名、三四行對應）；其他放一塊 -->
                <template v-else-if="status === 'loading' && segment.type !== 'reading'">
                  <div v-if="segment.type === 'card'" class="flex gap-3 border-t border-tint/20 pt-4" :class="bookMode ? 'mb-3 break-inside-avoid' : ''">
                    <SkeletonBlock class="h-28 w-16 shrink-0 rounded-none" />
                    <div class="min-w-0 flex-1 space-y-1.5">
                      <SkeletonBlock class="h-7 w-2/5 rounded-none" />
                      <SkeletonBlock class="h-4 w-3/5 rounded-none" />
                      <SkeletonBlock class="h-4 w-full rounded-none" />
                      <SkeletonBlock class="h-4 w-4/5 rounded-none" />
                      <SkeletonBlock class="h-4 w-full rounded-none" />
                      <SkeletonBlock class="h-4 w-1/2 rounded-none" />
                    </div>
                  </div>
                  <SkeletonBlock v-else class="mb-4 h-40 w-full rounded-none" />
                </template>
              </template>
            </template>

            <!-- 章末：上一章、下一章 -->
            <nav aria-label="上一章與下一章" class="flex break-inside-avoid flex-wrap justify-between gap-3 border-t border-tint/15 pt-5 font-serif">
              <router-link
                v-if="prev"
                :to="chapterPath(prev.slug)"
                class="flex min-h-11 items-center border border-tint/20 px-4 py-2 text-button text-ink transition hover:bg-tint/5"
              >
                ← {{ chapterLabel(prev.number) }}　{{ prev.title }}
              </router-link>
              <span v-else />
              <router-link
                v-if="next"
                :to="chapterPath(next.slug)"
                class="flex min-h-11 items-center border border-up-hue/40 bg-up-soft px-4 py-2 text-button text-up transition hover:bg-up-hue/15"
              >
                {{ chapterLabel(next.number) }}　{{ next.title }} →
              </router-link>
              <router-link
                v-else
                :to="isLoggedIn ? '/thoth' : '/register'"
                class="flex min-h-11 items-center border border-up-hue/40 bg-up-soft px-4 py-2 text-button text-up transition hover:bg-up-hue/15"
              >
                {{ isLoggedIn ? '開始托特占卜 →' : '註冊後開始托特占卜 →' }}
              </router-link>
            </nav>
          </div>
        </div>
      </article>

      <!-- 書的左緣三張書籤：目錄、書籤、重點，點開從左邊滑出面板（日夜都是書皮色，字要 on-scene） -->
      <template v-if="bookMode">
        <button
          v-for="(tab, index) in SIDE_TABS"
          :key="tab.key"
          type="button"
          data-toc-toggle
          class="on-scene absolute -left-11 flex w-11 cursor-pointer flex-col items-center gap-1 rounded-l-lg bg-frame py-3 font-serif text-button tracking-[0.3em] text-cream shadow-[-4px_4px_10px_rgb(0_0_0/0.3)] transition [writing-mode:vertical-rl] hover:brightness-125"
          :class="[SIDE_TAB_TOP[index], tocOpen && panelTab === tab.key ? 'brightness-150' : '']"
          :aria-expanded="tocOpen && panelTab === tab.key"
          :aria-label="tab.aria"
          @click="toggleToc(tab.key)"
        >
          {{ tab.label }}
        </button>
        <!-- 書上緣的緞帶：把這個跨頁加入書籤（有書籤時是實心的紅色） -->
        <button
          type="button"
          class="absolute -top-1 right-5 z-20 h-14 w-7 cursor-pointer bg-up-hue shadow-[0_3px_6px_rgb(0_0_0/0.3)] transition-all [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)] hover:h-16 disabled:cursor-wait"
          :class="bookmarkHere ? 'opacity-100' : 'opacity-35 hover:opacity-70'"
          :disabled="bookmarkBusy"
          :aria-pressed="bookmarkHere !== null"
          :aria-label="!isLoggedIn ? '登入後可以加書籤' : bookmarkHere ? '拿掉這一頁的書籤' : '把這一頁加入書籤'"
          :title="!isLoggedIn ? '登入後可以加書籤' : bookmarkHere ? '拿掉這一頁的書籤' : '把這一頁加入書籤'"
          @click="toggleBookmark"
        />
      </template>
      <ThothGuideToc
        v-if="tocOpen"
        v-model:tab="panelTab"
        :items="tocItems"
        :notes="noteItems"
        :book="bookMode"
        :logged-in="isLoggedIn"
        :login-to="loginTo"
        :notes-status="guideNotes.status.value"
        @go="jumpTo"
        @open-note="openNote"
        @remove-note="removeNote"
        @retry="guideNotes.load"
        @close="tocOpen = false"
      />

      <!-- 書的左右兩側：大的翻頁鈕。底色是書皮（日夜不變），字色要用 on-scene 固定成黑夜的配色：
           白天的 text-cream 是深棕，疊在書皮上看不見（2026-12-05 使用者回報） -->
      <template v-if="bookMode">
        <button
          type="button"
          class="on-scene absolute top-1/2 -left-14 flex h-24 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-l-lg bg-frame text-title text-cream transition hover:brightness-125 disabled:cursor-default disabled:opacity-30"
          :disabled="atFirst && !prev"
          :aria-label="atFirst ? '上一章' : '上一頁'"
          @click="prevSpread"
        >
          ‹
        </button>
        <button
          type="button"
          class="on-scene absolute top-1/2 -right-14 flex h-24 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-r-lg bg-frame text-title text-cream transition hover:brightness-125 disabled:cursor-default disabled:opacity-30"
          :disabled="atLast && !next"
          :aria-label="atLast ? '下一章' : '下一頁'"
          @click="nextSpread"
        >
          ›
        </button>
      </template>
    </div>

    <!-- 手機：左下角的目錄（面板裡也有書籤、重點分頁）與書籤（把畫面頂端這一段加入書籤）；書本模式用書邊的書籤與緞帶 -->
    <div v-if="!bookMode" class="fixed bottom-4 left-3 z-40 flex gap-2">
      <button
        type="button"
        data-toc-toggle
        class="on-scene flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-frame px-4 font-serif text-button text-cream shadow-[0_4px_12px_rgb(0_0_0/0.4)] transition hover:brightness-125 active:translate-y-[1px]"
        :aria-expanded="tocOpen"
        @click="toggleToc('toc')"
      >
        ☰ 目錄
      </button>
      <button
        type="button"
        class="on-scene flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-frame px-4 font-serif text-button text-cream shadow-[0_4px_12px_rgb(0_0_0/0.4)] transition hover:brightness-125 active:translate-y-[1px] disabled:cursor-wait"
        :disabled="bookmarkBusy"
        :aria-label="isLoggedIn ? '把畫面頂端這一段加入書籤（已經有就拿掉）' : '登入後可以加書籤'"
        @click="toggleBookmark"
      >
        <span class="text-up-hue" aria-hidden="true">❦</span>
        <span aria-live="polite">{{ bookmarkFlash || '書籤' }}</span>
      </button>
    </div>

    <ThothGuideNoteBar
      v-if="bar"
      :mode="bar.mode"
      :rect="bar.rect"
      :color="barNote?.color ?? null"
      :has-note="Boolean(barNote?.note)"
      :busy="barBusy"
      :error="barError"
      :login-to="loginTo"
      @color="pickColor"
      @note="openEditor"
      @remove="removeFromBar"
      @close="closeBar"
    />
    <ThothGuideNoteEditor
      v-if="editor"
      :quote="editor.quote"
      :initial="editor.initial"
      :busy="editorBusy"
      :error="editorError"
      @save="saveNote"
      @dirty="editorDirty = $event"
      @close="closeEditor"
    />
    <ThothGuideNoteViewer v-if="viewing" :note="viewing" @edit="editViewing" @close="viewingId = null" />

    <!-- 頁碼與翻頁 -->
    <!-- 頁碼列壓在書的下緣，不另外佔一排高度 -->
    <div v-if="bookMode" class="book-paper relative z-20 mx-auto -mt-5 flex items-center gap-2 rounded-full bg-surface/90 px-3 font-serif text-button shadow-[0_4px_12px_rgb(0_0_0/0.3)]">
      <button
        type="button"
        class="min-h-11 cursor-pointer px-3 text-up transition hover:underline disabled:cursor-default disabled:text-ink-muted disabled:no-underline"
        :disabled="atFirst && !prev"
        @click="prevSpread"
      >
        ← {{ atFirst ? '上一章' : '上一頁' }}
      </button>
      <span class="text-ink-muted" aria-live="polite">第 {{ pageLabel }} 頁／共 {{ pageCount }} 頁</span>
      <button
        type="button"
        class="min-h-11 cursor-pointer px-3 text-up transition hover:underline disabled:cursor-default disabled:text-ink-muted disabled:no-underline"
        :disabled="atLast && !next"
        @click="nextSpread"
      >
        {{ atLast ? '下一章' : '下一頁' }} →
      </button>
    </div>
  </div>
</template>
