// 畫面脈絡的純函式（context.ts）：紀錄頁什麼時候附上（S12）、label 截斷（小事）、
// 學習手冊的 label 與正在看的案例（M6、S13）
import { describe, expect, it } from 'vitest'

import { CONTEXT_LABEL_MAX, guideContext, isRecordId, newsContext, pickRegionInView, recordContext, recordContextLabel, visibleArea } from './context'

const ID = '0123456789abcdef01234567'
const OTHER_ID = 'fedcba9876543210fedcba98'

describe('recordContextLabel（紀錄的「已附上」標籤）', () => {
  it('短的問題原樣包進「」', () => {
    expect(recordContextLabel('塔羅紀錄', '這個月該不該提離職？')).toBe('塔羅紀錄「這個月該不該提離職？」')
  })

  it('沒有問題時沿用「沒有寫問題」', () => {
    expect(recordContextLabel('托特紀錄', '')).toBe('托特紀錄「沒有寫問題」')
    expect(recordContextLabel('托特紀錄', null)).toBe('托特紀錄「沒有寫問題」')
    expect(recordContextLabel('托特紀錄', '  \n ')).toBe('托特紀錄「沒有寫問題」')
  })

  it('太長時問題截短加「…」，收尾的「」」保留，整體不超過 60 字', () => {
    const label = recordContextLabel('雷諾曼紀錄', '我'.repeat(100))
    expect(label.length).toBeLessThanOrEqual(CONTEXT_LABEL_MAX)
    expect(label.length).toBe(CONTEXT_LABEL_MAX)
    expect(label.startsWith('雷諾曼紀錄「我')).toBe(true)
    expect(label.endsWith('…」')).toBe(true)
  })

  it('剛好 60 字不加「…」', () => {
    // 塔羅紀錄（4）＋「」（2）＋ 54 字＝60
    const label = recordContextLabel('塔羅紀錄', '問'.repeat(54))
    expect(label.length).toBe(60)
    expect(label.endsWith('問」')).toBe(true)
  })

  it('不會把表情符號（兩個 UTF-16 單位）切成一半', () => {
    // 前綴 4＋「…」3，問題的位置有 53 個 UTF-16 單位：52 個字之後剛好卡在表情符號中間
    const label = recordContextLabel('塔羅紀錄', `${'問'.repeat(52)}😀${'問'.repeat(20)}`)
    expect(label.length).toBeLessThanOrEqual(CONTEXT_LABEL_MAX)
    expect(label).toBe(`塔羅紀錄「${'問'.repeat(52)}…」`)
  })

  it('問題裡的換行壓成一個空白', () => {
    expect(recordContextLabel('塔羅紀錄', '第一行\n\n第二行')).toBe('塔羅紀錄「第一行 第二行」')
  })
})

describe('recordContext（紀錄頁什麼時候附上，S12）', () => {
  const base = { page: 'history', kind: 'tarot' as const, kindLabel: '塔羅紀錄', routeId: ID }

  it('紀錄還沒載到（或載入失敗）時不附', () => {
    expect(recordContext({ ...base, detail: null, summaryQuestion: '清單裡的問題' })).toBeNull()
  })

  it('網址的 id 不是 24 位 hex 時不附（後端會丟掉，標籤卻寫著已附上）', () => {
    expect(recordContext({ ...base, routeId: 'abc', detail: { id: 'abc', question: 'Q' } })).toBeNull()
    expect(recordContext({ ...base, routeId: '', detail: null })).toBeNull()
  })

  it('載到的不是網址那一筆（換筆的空檔）時不附', () => {
    expect(recordContext({ ...base, detail: { id: OTHER_ID, question: '上一筆' } })).toBeNull()
  })

  it('載到網址那一筆：附上 id，標籤用 detail 的問題', () => {
    expect(recordContext({ ...base, detail: { id: ID, question: '詳細的問題' }, summaryQuestion: '清單的問題' })).toEqual({
      page: 'history',
      label: '塔羅紀錄「詳細的問題」',
      refs: { record: { kind: 'tarot', id: ID } },
    })
  })

  it('detail 沒有問題時用清單那一筆的問題，都沒有就寫「沒有寫問題」', () => {
    expect(recordContext({ ...base, detail: { id: ID, question: '' }, summaryQuestion: '清單的問題' })?.label).toBe('塔羅紀錄「清單的問題」')
    expect(recordContext({ ...base, detail: { id: ID } })?.label).toBe('塔羅紀錄「沒有寫問題」')
  })

  it('isRecordId 大小寫都收、長度要剛好 24', () => {
    expect(isRecordId(ID.toUpperCase())).toBe(true)
    expect(isRecordId(`${ID}0`)).toBe(false)
    expect(isRecordId('g'.repeat(24))).toBe(false)
    expect(isRecordId(undefined)).toBe(false)
  })
})

describe('guideContext（學習手冊的 label 只寫 AI 拿得到的東西，S13、M6）', () => {
  const ch7 = { slug: 'ai-readings', label: '第 7 章', title: 'AI 解讀案例集' }
  const keys = ['single-quit', 'single-ex', 'single-grad-school']

  it('第 7 章正在看第 2 個案例：section 是它的 key，label 是「案例 2」（順序來自 key，不看標題文字）', () => {
    expect(guideContext({ page: 'thoth-guide-chapter', chapter: ch7, readingKeys: keys, viewReading: { chapter: 'ai-readings', key: 'single-ex' } })).toEqual({
      page: 'thoth-guide-chapter',
      label: '托特學習手冊・第 7 章 案例 2',
      refs: { guide: { chapter: 'ai-readings', section: 'single-ex' } },
    })
  })

  it('第 7 章沒有在看案例：label 只寫到章，沒有 section', () => {
    expect(guideContext({ page: 'thoth-guide-chapter', chapter: ch7, readingKeys: keys, viewReading: null })).toEqual({
      page: 'thoth-guide-chapter',
      label: '托特學習手冊・第 7 章「AI 解讀案例集」',
      refs: { guide: { chapter: 'ai-readings' } },
    })
  })

  it('換章的瞬間：記下的案例屬於別章，不會配到新章（就算新章剛好有同名的 key）', () => {
    const ch8 = { slug: 'reference', label: '第 8 章', title: '速查表' }
    const context = guideContext({ page: 'thoth-guide-chapter', chapter: ch8, readingKeys: ['single-ex'], viewReading: { chapter: 'ai-readings', key: 'single-ex' } })
    expect(context.label).toBe('托特學習手冊・第 8 章「速查表」')
    expect(context.refs).toEqual({ guide: { chapter: 'reference' } })
  })

  it('key 不在本章的案例裡、或格式不是後端收的（^[a-z0-9-]{1,60}$）：當成沒有在看案例', () => {
    expect(guideContext({ page: 'p', chapter: ch7, readingKeys: keys, viewReading: { chapter: 'ai-readings', key: 'missing' } }).refs).toEqual({ guide: { chapter: 'ai-readings' } })
    expect(guideContext({ page: 'p', chapter: ch7, readingKeys: ['Bad_Key'], viewReading: { chapter: 'ai-readings', key: 'Bad_Key' } }).refs).toEqual({ guide: { chapter: 'ai-readings' } })
  })

  it('序章的 label 是「序」（呼叫端傳 chapterLabel），章名太長時收尾的「」」保留', () => {
    expect(guideContext({ page: 'thoth-guide', chapter: { slug: 'start', label: '序', title: '開始之前' }, readingKeys: [], viewReading: null }).label).toBe('托特學習手冊・序「開始之前」')
    const long = guideContext({ page: 'p', chapter: { slug: 'cards', label: '第 2 章', title: '長'.repeat(80) }, readingKeys: [], viewReading: null }).label
    expect(long.length).toBeLessThanOrEqual(CONTEXT_LABEL_MAX)
    expect(long.endsWith('…」')).toBe(true)
  })
})

describe('pickRegionInView（畫面上正在看的是哪一個案例，M6）', () => {
  // 手機：一欄，寬 375；畫面是頂欄下方 96 到視窗底 800
  const phone = { top: 96, bottom: 800, left: 0, right: 375 }
  const column = (top: number, bottom: number) => ({ top, bottom, left: 16, right: 359 })

  it('捲到案例 1 的後半：畫面上大部分是案例 1，下面露出一點案例 2 的開頭 → 案例 1（原本會附上案例 2）', () => {
    const regions = [
      { key: 'case-1', rects: [column(-1200, 600)] },
      { key: 'case-2', rects: [column(640, 2400)] },
    ]
    expect(pickRegionInView(regions, phone)).toBe('case-1')
  })

  it('案例 2 佔了大半個畫面時換成案例 2', () => {
    const regions = [
      { key: 'case-1', rects: [column(-1200, 200)] },
      { key: 'case-2', rects: [column(240, 2400)] },
    ]
    expect(pickRegionInView(regions, phone)).toBe('case-2')
  })

  it('畫面上沒有任何案例（例如章首的說明）→ null', () => {
    expect(pickRegionInView([{ key: 'case-1', rects: [column(900, 2000)] }], phone)).toBeNull()
    expect(pickRegionInView([], phone)).toBeNull()
  })

  it('書本模式：別的跨頁被位移到書頁框外，不算；跨兩欄的案例把兩塊加起來', () => {
    // 書頁框：左右兩頁，x 0～1200
    const book = { top: 100, bottom: 700, left: 0, right: 1200 }
    const regions = [
      // 案例 1：左頁的下面一小段
      { key: 'case-1', rects: [{ top: 100, bottom: 250, left: 50, right: 550 }] },
      // 案例 2：左頁下半＋右頁上半（跨欄，getClientRects 兩塊）
      {
        key: 'case-2',
        rects: [
          { top: 260, bottom: 700, left: 50, right: 550 },
          { top: 100, bottom: 400, left: 650, right: 1150 },
        ],
      },
      // 案例 3：下一個跨頁（x 在框外），面積很大也不算
      { key: 'case-3', rects: [{ top: 100, bottom: 700, left: 1300, right: 1800 }] },
    ]
    expect(pickRegionInView(regions, book)).toBe('case-2')
    expect(visibleArea(regions[2]!.rects, book)).toBe(0)
  })

  it('一樣大時取前面那個', () => {
    const regions = [
      { key: 'a', rects: [column(96, 448)] },
      { key: 'b', rects: [column(448, 800)] },
    ]
    expect(pickRegionInView(regions, phone)).toBe('a')
  })
})

describe('newsContext（財經新聞的畫面脈絡）', () => {
  const base = { page: 'market', loaded: true, region: 'all' as const, theme: null, watchedOnly: false }

  it('新聞還沒載到時不附（改用路由標題）', () => {
    expect(newsContext({ ...base, loaded: false })).toBeNull()
  })

  it('只送篩選條件，不送新聞列表', () => {
    expect(newsContext(base)).toEqual({ page: 'market', label: '財經新聞（國內外）', refs: { news: { region: 'all', theme: null, watchedOnly: false, openedId: null } } })
  })

  it('區域、主題、只看我追蹤的都寫進 label 與 refs', () => {
    expect(newsContext({ ...base, region: 'tw', theme: 'semi', themeLabel: '半導體', watchedOnly: true })).toEqual({
      page: 'market',
      label: '財經新聞（國內・半導體・只看我追蹤的）',
      refs: { news: { region: 'tw', theme: 'semi', watchedOnly: true, openedId: null } },
    })
  })

  it('主題找不到名稱時 label 不寫主題，refs 照樣帶 key', () => {
    const context = newsContext({ ...base, region: 'intl', theme: 'unknown', themeLabel: '' })
    expect(context?.label).toBe('財經新聞（國外）')
    expect(context?.refs?.news).toEqual({ region: 'intl', theme: 'unknown', watchedOnly: false, openedId: null })
  })

  it('正在看某一則：帶 openedId，label 寫那則的標題', () => {
    expect(newsContext({ ...base, region: 'tw', opened: { id: ID, title: '台積電  法說會\n上修全年' } })).toEqual({
      page: 'market',
      label: '財經新聞「台積電 法說會 上修全年」',
      refs: { news: { region: 'tw', theme: null, watchedOnly: false, openedId: ID } },
    })
  })

  it('打開的那則 id 格式不對：不帶 openedId，照篩選寫', () => {
    expect(newsContext({ ...base, opened: { id: 'https://example.com/a', title: '標題' } })).toEqual({
      page: 'market',
      label: '財經新聞（國內外）',
      refs: { news: { region: 'all', theme: null, watchedOnly: false, openedId: null } },
    })
  })

  it('label 不超過 60 字', () => {
    expect(newsContext({ ...base, opened: { id: ID, title: '長'.repeat(100) } })!.label.length).toBeLessThanOrEqual(CONTEXT_LABEL_MAX)
    const context = newsContext({ ...base, theme: 'x', themeLabel: '很長'.repeat(40) })
    expect(context!.label.length).toBeLessThanOrEqual(CONTEXT_LABEL_MAX)
  })
})
