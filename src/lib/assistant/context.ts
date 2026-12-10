// v32 AI 小助手的畫面脈絡（計畫書 2-2）：各頁組 context 時共用的純函式（不碰 DOM、不 import api，可以直接單元測試）。
// - 紀錄頁：detail 載到、而且就是網址那一筆，才附上（2026-12-09 審查 S12）；label 截斷時保留收尾的「」」
// - 學習手冊第 7 章：畫面上正在看的是哪一個案例（M6）
import type { AssistantContext, AssistantContextRefs } from '../../types'

// 後端 parseContext 的上限（label 超過 60 字整則訊息會被拒）；以 UTF-16 長度計（JS 的 .length，和後端一致）
export const CONTEXT_LABEL_MAX = 60
const NO_QUESTION = '沒有寫問題'

// 紀錄 id：後端只收 24 位 hex（MongoDB ObjectId），其他的當成沒附
export const isRecordId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)

// 截到 max 個 UTF-16 單位；最後一個字如果是被切開的表情符號（surrogate pair 的前半），一起拿掉
function clipUtf16(text: string, max: number) {
  let clipped = text.slice(0, Math.max(0, max))
  const last = clipped.charCodeAt(clipped.length - 1)
  if (last >= 0xd800 && last <= 0xdbff) clipped = clipped.slice(0, -1)
  return clipped
}

// `前綴「文字」`，整體不超過 60 字：太長時先把文字截短加「…」再包進「」（原本整串 .slice(0, 60) 會把收尾的「」」切掉）。
// 文字裡的換行、連續空白壓成一個空白
function quotedLabel(prefix: string, text: string) {
  const whole = `${prefix}「${text}」`
  if (whole.length <= CONTEXT_LABEL_MAX) return whole
  // 「、…、」三個字的位置先留下來
  const room = CONTEXT_LABEL_MAX - prefix.length - 3
  if (room <= 0) return clipUtf16(prefix, CONTEXT_LABEL_MAX)
  return `${prefix}「${clipUtf16(text, room).trimEnd()}…」`
}
const squashSpaces = (text: string | null | undefined) => String(text ?? '').replace(/\s+/g, ' ').trim()

/** 紀錄的「已附上」標籤：`塔羅紀錄「問題」`；沒有問題時寫「沒有寫問題」 */
export function recordContextLabel(kindLabel: string, question?: string | null) {
  return quotedLabel(kindLabel, squashSpaces(question) || NO_QUESTION)
}

type RecordKind = NonNullable<AssistantContextRefs['record']>['kind']

/**
 * 紀錄頁的畫面脈絡（S12）：
 * - 網址沒有 id、id 不是 24 位 hex（手改網址、舊連結）→ null（不然後端會把它當沒附，標籤卻寫著已附上）
 * - 紀錄還沒載到、載入失敗、或載到的不是網址那一筆（換筆的空檔）→ null
 * - 載到了 → 附上；標籤用 detail 的問題，detail 沒有問題時用清單那一筆的問題
 * 回傳 null 時，小助手改用路由的標題（state.ts 的 routeContext）
 */
export function recordContext(options: {
  page: string
  kind: RecordKind
  kindLabel: string
  routeId: string
  detail: { id: string; question?: string | null } | null
  summaryQuestion?: string | null
}): AssistantContext | null {
  const { page, kind, kindLabel, routeId, detail } = options
  if (!isRecordId(routeId) || !detail || detail.id !== routeId) return null
  return {
    page,
    label: recordContextLabel(kindLabel, detail.question || options.summaryQuestion),
    refs: { record: { kind, id: routeId } },
  }
}

// ---- 學習手冊（M6、S13）----

// 後端 parseContext 收的 guide.section 格式（不合的整個 guide 會被丟掉）
const SECTION_PATTERN = /^[a-z0-9-]{1,60}$/

/**
 * 學習手冊的畫面脈絡。label 只寫 AI 拿得到的東西（S13）：
 * - 第 7 章（AI 解讀案例集）正在看某個案例：refs 帶 section＝案例的 key（後端會附上那個案例的牌、標示與範例解讀），
 *   label 寫「案例 N」，N 是這個 key 在本章案例裡的順序（不從標題文字反推）
 * - 其他情況（其他章、第 7 章沒有在看案例）：後端只知道是哪一章（其他章的小節沒有穩定的 id，後端也只會把 section 原樣寫成「段落：xxx」），
 *   label 只寫到章：`托特學習手冊・第 N 章「章名」`
 * viewReading 記下它屬於哪一章：換章的那一瞬間，舊章的案例不會配到新章
 */
export function guideContext(options: {
  page: string
  chapter: { slug: string; label: string; title: string }
  readingKeys: string[]
  viewReading: { chapter: string; key: string } | null
}): AssistantContext {
  const { page, chapter, readingKeys, viewReading } = options
  const prefix = `托特學習手冊・${chapter.label}`
  const key = viewReading && viewReading.chapter === chapter.slug && SECTION_PATTERN.test(viewReading.key) ? viewReading.key : null
  const index = key ? readingKeys.indexOf(key) : -1
  if (key && index >= 0) {
    return { page, label: clipUtf16(`${prefix} 案例 ${index + 1}`, CONTEXT_LABEL_MAX), refs: { guide: { chapter: chapter.slug, section: key } } }
  }
  return { page, label: quotedLabel(prefix, squashSpaces(chapter.title)), refs: { guide: { chapter: chapter.slug } } }
}

// ---- 學習手冊：畫面上正在看的是哪一個區塊（M6）----

export interface ViewRect {
  top: number
  bottom: number
  left: number
  right: number
}
// 一個區塊可能被分成好幾塊（書本模式跨欄、跨頁時，getClientRects 一欄一塊）
export interface ViewRegion<K> {
  key: K
  rects: ViewRect[]
}

/** 這些方塊落在 view 裡的面積總和 */
export function visibleArea(rects: ViewRect[], view: ViewRect) {
  let area = 0
  for (const rect of rects) {
    const width = Math.min(rect.right, view.right) - Math.max(rect.left, view.left)
    const height = Math.min(rect.bottom, view.bottom) - Math.max(rect.top, view.top)
    if (width > 0 && height > 0) area += width * height
  }
  return area
}

/**
 * 畫面上正在看的那一個：和 view 相交面積最大的區塊；一樣大時取前面的；都不在畫面上回傳 null。
 * 手機（上下捲）view 是頂欄下方到視窗底；書本模式 view 是書頁的框，別的跨頁被位移到框外，自然不算
 */
export function pickRegionInView<K>(regions: ViewRegion<K>[], view: ViewRect): K | null {
  let best: K | null = null
  let bestArea = 0
  for (const region of regions) {
    const area = visibleArea(region.rects, view)
    if (area > bestArea) {
      best = region.key
      bestArea = area
    }
  }
  return best
}

// ---- 財經新聞（2026-12-10 使用者：AI 要先看目前頁面）----

const NEWS_REGION_LABELS = { all: '國內外', tw: '國內', intl: '國外' } as const
type NewsRegion = keyof typeof NEWS_REGION_LABELS

/**
 * 財經新聞分頁的畫面脈絡：只送篩選條件（區域、主題、只看我追蹤的），新聞由後端用同一份快取自己查，不送列表。
 * - 新聞還沒載到（或載入失敗）→ null，改用路由的標題（後端也就不會說「頁面上的新聞」）
 * - label：`財經新聞（國內・半導體・只看我追蹤的）`；主題 key 找不到名稱時不寫主題
 * - 正在看某一則的「新聞重點」彈窗：另外帶 openedId（後端會附上那一則），label 改成 `財經新聞「標題」`；id 不是 24 位 hex 就不帶
 */
export function newsContext(options: {
  page: string
  loaded: boolean
  region: NewsRegion
  theme: string | null
  themeLabel?: string | null
  watchedOnly: boolean
  opened?: { id: string; title: string } | null
}): AssistantContext | null {
  const { page, loaded, region, theme, watchedOnly, opened } = options
  if (!loaded) return null
  const parts: string[] = [NEWS_REGION_LABELS[region] ?? NEWS_REGION_LABELS.all]
  const themeName = theme ? squashSpaces(options.themeLabel) : ''
  if (themeName) parts.push(themeName)
  if (watchedOnly) parts.push('只看我追蹤的')
  // 四個欄位都送（後端的格式）：沒選主題、沒開彈窗是 null
  const news: NonNullable<AssistantContextRefs['news']> = {
    region: NEWS_REGION_LABELS[region] ? region : 'all',
    theme: theme || null,
    watchedOnly,
    openedId: null,
  }
  if (opened && isRecordId(opened.id)) {
    news.openedId = opened.id
    return { page, label: quotedLabel('財經新聞', squashSpaces(opened.title) || '這則新聞'), refs: { news } }
  }
  return { page, label: clipUtf16(`財經新聞（${parts.join('・')}）`, CONTEXT_LABEL_MAX), refs: { news } }
}
