import { describe, expect, it } from 'vitest'

import { GUIDE_CHAPTERS, loadChapterMarkdown, splitGuideSegments, treeMarkerOf } from './guideContent'
import { GUIDE_TABLE_KEYS, guideTableMarkdown } from './guideTables'
import { strongPathsOf, treeMarksOf, zodiacAspectsOf, zodiacMarksOf } from './marks'
import type { MarkCard } from './marks'
import type { ThothGuideResponse, ThothReadingResponse } from '../../types'

const MAJOR_SLUGS = ['fool', 'magus', 'priestess', 'empress', 'emperor', 'hierophant', 'lovers', 'chariot', 'adjustment', 'hermit', 'fortune', 'lust', 'hanged-man', 'death', 'art', 'devil', 'tower', 'star', 'moon', 'sun', 'aeon', 'universe']
const RANKS = ['ace', '02', '03', '04', '05', '06', '07', '08', '09', '10', 'princess', 'prince', 'queen', 'knight']
const ALL_SLUGS = [...MAJOR_SLUGS, ...['wands', 'cups', 'swords', 'disks'].flatMap((suit) => RANKS.map((rank) => `${suit}-${rank}`))]

// 後端 GET /api/thoth/guide/readings 的案例（v31 計畫書第八節）
const READING_KEYS = [
  'single-quit', 'single-ex', 'single-grad-school',
  'three-invest', 'three-credit', 'three-overseas',
  'five-half-year', 'five-dating', 'five-new-team',
  'celtic-layoff', 'celtic-reunion', 'celtic-shop',
  'tree-exam', 'tree-family', 'tree-hometown',
  'zodiac-new-year', 'zodiac-finance', 'zodiac-partner',
]

describe('學習手冊的章節切段', () => {
  it('章節順序：解牌的技巧、AI 解讀案例集排在完整示範之後、速查表之前（和後端 GuideNote 的章節清單一致），章號連續', () => {
    expect(GUIDE_CHAPTERS.map((chapter) => chapter.slug)).toEqual(['start', 'elements', 'cards', 'tree', 'zodiac', 'example', 'practice', 'ai-readings', 'reference'])
    expect(GUIDE_CHAPTERS.map((chapter) => chapter.number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('每章 Markdown 的 # 標題章號和章節清單一致', async () => {
    for (const chapter of GUIDE_CHAPTERS) {
      const heading = /^# 第 (\d) 章/m.exec(await loadChapterMarkdown(chapter))
      expect(Number(heading?.[1]), chapter.slug).toBe(chapter.number)
    }
  })

  it('拿掉註解與第一個 # 標題，標記切成元件段', () => {
    const md = '<!-- 撰寫說明 -->\n\n# 第 1 章\n\n前言\n\n[[table:planets]]\n\n## 小節\n\n內文\n\n  [[demo:tree]]  \n'
    expect(splitGuideSegments(md)).toEqual([
      { type: 'markdown', text: '前言' },
      { type: 'table', key: 'planets' },
      { type: 'markdown', text: '## 小節\n\n內文' },
      { type: 'demo', key: 'tree' },
    ])
  })

  it('逐張說明的標記：slug 可以有數字', () => {
    expect(splitGuideSegments('[[card:wands-02]]\n\n說明')).toEqual([
      { type: 'card', key: 'wands-02' },
      { type: 'markdown', text: '說明' },
    ])
  })

  it('小樹圖的標記：路徑 11～32、質點 1～10，其他不認', () => {
    expect(treeMarkerOf('path-11')).toEqual({ path: 11 })
    expect(treeMarkerOf('sephirah-10')).toEqual({ sephirah: 10 })
    for (const key of ['path-10', 'path-33', 'sephirah-0', 'sephirah-11', 'tree-1', 'path-']) expect(treeMarkerOf(key)).toBeNull()
  })

  it('句中的 [[…]] 不算標記', () => {
    expect(splitGuideSegments('看 [[demo:tree]] 這裡')).toEqual([{ type: 'markdown', text: '看 [[demo:tree]] 這裡' }])
  })

  it('章號從 0 連續排下去，每章的標題和檔案的 # 標題一致（2026-12-05 插入第 6 章時順手加）', async () => {
    for (const [index, chapter] of GUIDE_CHAPTERS.entries()) {
      expect(chapter.number, chapter.slug).toBe(index)
      expect(await loadChapterMarkdown(chapter), chapter.slug).toContain(`# 第 ${index} 章　${chapter.title}`)
    }
  })

  it('每章都有內容，用到的速查表都有對應的組法', async () => {
    const demos = new Set(['element-picker', 'correspondence', 'tree', 'zodiac', 'example'])
    const cases: string[] = []
    const cards: string[] = []
    const readings: string[] = []
    for (const chapter of GUIDE_CHAPTERS) {
      const segments = splitGuideSegments(await loadChapterMarkdown(chapter))
      expect(segments.length, chapter.slug).toBeGreaterThan(0)
      for (const segment of segments) {
        if (segment.type === 'table') expect(GUIDE_TABLE_KEYS, chapter.slug).toContain(segment.key)
        if (segment.type === 'demo') expect(demos.has(segment.key), `${chapter.slug}:${segment.key}`).toBe(true)
        if (segment.type === 'case') cases.push(segment.key)
        if (segment.type === 'card') cards.push(segment.key)
        if (segment.type === 'tree') expect(treeMarkerOf(segment.key), `${chapter.slug}:${segment.key}`).not.toBeNull()
        if (segment.type === 'reading') {
          expect(chapter.slug, segment.key).toBe('ai-readings')
          readings.push(segment.key)
        }
      }
    }
    // 案例練習：每個面向 3 個、共 15 個，key 和後端 guide.js 的 CASES 一致，不重複
    expect(new Set(cases).size).toBe(15)
    expect(cases.length).toBe(15)
    expect(cases.every((key) => key.startsWith('case-'))).toBe(true)
    // 逐張說明（第 2 章）：78 張各一次，slug 和後端 cards.js 一致
    expect([...cards].sort()).toEqual([...ALL_SLUGS].sort())
    // AI 解讀案例集（第 7 章）：18 個案例各一次，順序和 key 照後端 guideReadings.js 的 READING_CASES
    expect(readings).toEqual(READING_KEYS)
  })
})

describe('學習手冊的速查表', () => {
  const zh = { fire: '火', water: '水', air: '風', earth: '土' } as const
  const relations = { fire: { fire: 'same', water: 'contrary', air: 'friendly', earth: 'neutral' } }
  const guide = {
    astrology: {
      elements: Object.fromEntries(Object.entries(zh).map(([key, value]) => [key, { key, zh: value }])),
      planets: { mars: { zh: '火星' } },
      signs: [{ key: 'aries', zh: '牡羊座', element: 'fire', ruler: 'mars' }],
    },
    elementRelations: { ...relations, water: relations.fire, air: relations.fire, earth: relations.fire },
    signForces: { aries: '開創' },
    planetForces: {},
    tree: { sephiroth: [], pillars: {}, tiers: {} },
  } as unknown as ThothGuideResponse

  it('元素關係表：四乘四，用手冊的用詞', () => {
    const lines = guideTableMarkdown('element-relations', guide).split('\n')
    expect(lines[0]).toBe('|  | 火 | 水 | 風 | 土 |')
    expect(lines[2]).toBe('| **火** | 同類 | 相剋 | 互助 | 中性 |')
    expect(lines).toHaveLength(6)
  })

  it('星座表帶出元素與守護星的中文', () => {
    expect(guideTableMarkdown('signs', guide)).toContain('| 牡羊座 | 火 | 火星 | 開創 |')
  })

  it('不認得的 key 回空字串', () => {
    expect(guideTableMarkdown('nope', guide)).toBe('')
  })
})

describe('樹圖與黃道輪的標記', () => {
  const astrology = { kind: 'sign', sign: 'sagittarius' } as unknown as MarkCard['astrology']
  const cardById = new Map<number, MarkCard>([
    [14, { sephirah: null, path: 25, astrology }],
    [41, { sephirah: 6, path: null, astrology }],
  ])
  const entries = [
    { card: { id: 14, nameZh: '藝術' }, index: 0 },
    { card: { id: 41, nameZh: '聖杯六' }, index: 1 },
    // 單張牌陣的今日旬牌剛好就是抽到的牌：只標一次
    { card: { id: 41, nameZh: '聖杯六' }, index: null },
    // 對照表裡沒有的牌：樹圖照樣列（沒位置），黃道輪略過
    { card: { id: 99, nameZh: '未知' }, index: 2 },
  ]

  it('樹圖：同一張牌只標一次，帶出質點與路徑', () => {
    expect(treeMarksOf(entries, cardById)).toEqual([
      { id: 14, name: '藝術', sephirah: null, path: 25 },
      { id: 41, name: '聖杯六', sephirah: 6, path: null },
      { id: 99, name: '未知', sephirah: null, path: null },
    ])
  })

  it('黃道輪：標籤是抽到的第幾張，今日旬牌是「旬」', () => {
    const marks = zodiacMarksOf([{ card: { id: 41, nameZh: '聖杯六' }, index: null }, entries[0]!], cardById)
    expect(marks.map((mark) => mark.label)).toEqual(['旬', '1'])
    expect(zodiacMarksOf(entries, cardById).map((mark) => mark.id)).toEqual([14, 41])
  })

  it('連通的路徑與相位換成牌號', () => {
    const reading = {
      cards: [{ card: { id: 14 } }, { card: { id: 41 } }],
      analysis: {
        tree: { paths: [{ number: 25, connected: true }, { number: 13, connected: false }] },
        aspects: { pairs: [{ a: 0, b: 1, aspect: 'square', tone: 'tension' }, { a: 0, b: 5, aspect: 'trine', tone: 'support' }] },
      },
    } as unknown as ThothReadingResponse
    expect(strongPathsOf(reading)).toEqual([25])
    expect(zodiacAspectsOf(reading)).toEqual([{ from: 14, to: 41, kind: 'square', tone: 'tension' }])
  })
})
