// 托特學習手冊（v31）的章節與內容切段。
// 章節全文是 src/content/thoth-guide/*.md（Claude Code 撰寫的原創說明文字，不是後端產生的解讀）。
// 文中單獨一行的 [[table:key]]、[[demo:key]] 換成元件：
// - table：速查表，資料來自後端 /api/thoth/guide（D2：和占卜用同一份），見 guideTables.ts
// - demo：互動示範（結果頁的樹圖、黃道輪、對應卡片），資料是後端實際算出的示範結果
// - case：案例練習的牌與圖（第 1～4 章文末，後端 guide.js 的 CASES）
// - card：逐張說明的牌名、牌面與對應（第 2 章，key 是牌的 slug；說明文字接在後面）
// - tree：小生命之樹（第 3 章逐條路徑、逐個質點），key 是 path-11～path-32 或 sephirah-1～sephirah-10；不需要後端資料
// - reading：AI 解讀案例集的一個案例（第 7 章，key 是後端 /api/thoth/guide/readings 的 key）：牌、圖與範例解讀

export interface GuideChapter {
  slug: string
  // 第幾章（0～8）
  number: number
  title: string
  // 章節目錄與 SEO 描述用的一句話
  summary: string
}

export const GUIDE_CHAPTERS: GuideChapter[] = [
  { slug: 'start', number: 0, title: '開始之前', summary: '托特塔羅是什麼、和一般塔羅的三個不同、這本手冊怎麼讀' },
  { slug: 'elements', number: 1, title: '四元素與元素尊貴', summary: '火水風土、元素合不合，以及取代正逆位的元素尊貴' },
  { slug: 'cards', number: 2, title: '每張牌對應到什麼', summary: '大牌、數字牌、宮廷牌各自的對應，以及 78 張牌逐張說明' },
  { slug: 'tree', number: 3, title: '生命之樹怎麼看', summary: '十個質點、22 條路徑、三柱四層與四界，看懂結果頁的樹圖' },
  { slug: 'zodiac', number: 4, title: '黃道輪怎麼看', summary: '星座、行星與行星落在星座、相位、今日星空與本命旬' },
  { slug: 'example', number: 5, title: '完整示範', summary: '用一組牌從頭讀到尾，附一篇 AI 解讀寫法的範例' },
  { slug: 'practice', number: 6, title: '解牌的技巧', summary: '問題怎麼問、先看整體再看單張、牌說法打架時怎麼辦、常見誤會與練習方法' },
  // 2026-12-08 使用者要求「做一章節，用 AI 解答各種案例集合」：排在完整示範、解牌的技巧之後、速查表之前（slug 順序和後端 GuideNote 的章節清單一致）
  { slug: 'ai-readings', number: 7, title: 'AI 解讀案例集', summary: '六種牌陣共 18 個案例，先自己讀，再對照網站撰寫的範例解讀' },
  { slug: 'reference', number: 8, title: '牌陣與速查表', summary: '六種牌陣與各自的位置、十二宮、速查表與名詞小辭典' },
]

// 檔名以兩位數章號開頭（00-start.md），照章號對到內容。
// 一章一個 chunk，打開那一章才載（2026-12-08 審查：原本 eager 把七章約 144 KB 全包進學習手冊頁的 chunk）
const RAW = import.meta.glob('../../content/thoth-guide/*.md', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>
const RAW_BY_NUMBER = new Map(Object.entries(RAW).map(([path, load]) => [Number(/\/(\d{2})-[^/]+\.md$/.exec(path)?.[1]), load]))
// 載過的章不再載；失敗的不留（下次重試）
const cache = new Map<number, Promise<string>>()

export function chapterBySlug(slug: string | undefined) {
  return GUIDE_CHAPTERS.find((chapter) => chapter.slug === slug) ?? null
}

/** 章節全文（Markdown）。沒有這一章的檔案回空字串 */
export function loadChapterMarkdown(chapter: GuideChapter): Promise<string> {
  const cached = cache.get(chapter.number)
  if (cached) return cached
  const load = RAW_BY_NUMBER.get(chapter.number)
  if (!load) return Promise.resolve('')
  const pending = load().catch((err: unknown) => {
    cache.delete(chapter.number)
    throw err
  })
  cache.set(chapter.number, pending)
  return pending
}

export type GuideSegment =
  | { type: 'markdown'; text: string }
  | { type: 'table'; key: string }
  | { type: 'demo'; key: string }
  | { type: 'case'; key: string }
  | { type: 'card'; key: string }
  | { type: 'tree'; key: string }
  | { type: 'reading'; key: string }

const MARKER = /^\[\[(table|demo|case|card|tree|reading):([a-z0-9-]+)\]\]$/

/**
 * 把章節 Markdown 切成文字段與元件段。
 * - 拿掉 HTML 註解（檔頭的撰寫說明）與第一行的 # 標題（頁面自己畫標題）
 * - 單獨一行的 [[table:key]]、[[demo:key]] 變成元件段
 */
export function splitGuideSegments(markdown: string): GuideSegment[] {
  const lines = markdown.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*# .*\n/, '').split(/\r?\n/)
  const segments: GuideSegment[] = []
  let buffer: string[] = []
  const flush = () => {
    const text = buffer.join('\n').trim()
    if (text) segments.push({ type: 'markdown', text })
    buffer = []
  }
  for (const line of lines) {
    const match = MARKER.exec(line.trim())
    if (match) {
      flush()
      segments.push({ type: match[1] as Exclude<GuideSegment['type'], 'markdown'>, key: match[2]! })
    } else {
      buffer.push(line)
    }
  }
  flush()
  return segments
}

/** [[tree:path-11]]、[[tree:sephirah-6]] 的 key → 小樹圖要標的路徑或質點；不認得回 null */
export function treeMarkerOf(key: string): { path: number } | { sephirah: number } | null {
  const match = /^(path|sephirah)-(\d+)$/.exec(key)
  if (!match) return null
  const number = Number(match[2])
  if (match[1] === 'path') return number >= 11 && number <= 32 ? { path: number } : null
  return number >= 1 && number <= 10 ? { sephirah: number } : null
}
