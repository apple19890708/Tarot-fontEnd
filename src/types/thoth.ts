// ===== 托特塔羅（v30，後端 src/data/thoth/、src/routes/thoth.js）=====
// 計畫書：後端 doc/v30-thoth-tarot-plan.md。和塔羅、雷諾曼分開定義，不放寬塔羅的型別（3-11）：
// 托特沒有正逆位，多了占星、生命之樹、希伯來字母的對應。
// /cards、/spreads 照計畫書 3-13（後端階段 1 定稿）；抽牌回應在階段 4 定案後補上。
// 之後新增的欄位一律可選，線上後端可能還是舊版
import type { DrawMode, PositionLayout, RelationKind, SpreadPosition, SpreadShape } from './tarot'
import type { JournalContent } from './journal'

export type ThothSign =
  | 'aries'
  | 'taurus'
  | 'gemini'
  | 'cancer'
  | 'leo'
  | 'virgo'
  | 'libra'
  | 'scorpio'
  | 'sagittarius'
  | 'capricorn'
  | 'aquarius'
  | 'pisces'

// 托特體系只用七顆星（3-4）
export type ThothPlanet = 'sun' | 'moon' | 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn'

export type ThothElement = 'fire' | 'water' | 'air' | 'earth'

export type ThothSuit = 'wands' | 'cups' | 'swords' | 'disks'

// 每張牌的占星對應（3-2）。from／to 是黃經度數（0°～360°，0° 是牡羊座起點）；
// 騎士、女王、王子的範圍會跨過 0°（例如權杖女王 350°～20°），這時 to 比 from 小
export type ThothAstrology =
  | { kind: 'element'; element: ThothElement }
  | { kind: 'planet'; planet: ThothPlanet }
  | { kind: 'sign'; sign: ThothSign; from: number; to: number }
  | { kind: 'decan'; sign: ThothSign; planet: ThothPlanet; decan: number; from: number; to: number }
  | { kind: 'span'; sign: ThothSign; from: number; to: number }
  | { kind: 'quadrant'; quadrant: ThothSign; from: number; to: number }

// 星座相位的性質（後端 astrology.js 的 ASPECTS.tone）：同星座、互助（六合、三分）、緊張（四分、對分）
export type ThothAspectKind = 'conjunction' | 'sextile' | 'square' | 'trine' | 'opposition'
export type ThothAspectTone = 'merge' | 'support' | 'tension'

// ---- 生命之樹圖（TreeOfLifeDiagram）要的資料 ----
// 小牌落在質點（sephirah 1～10），大牌是一條路徑（path 11～32）
export interface ThothTreeMark {
  id: number
  name: string
  sephirah?: number | null
  path?: number | null
}

// ---- 黃道輪（ZodiacWheel）要的資料 ----
export interface ThothZodiacMark {
  id: number
  name: string
  astrology: ThothAstrology
  // 標在輪上的短標籤（通常是位置編號）；沒給就用抽到的順序 1、2、3…
  label?: string
}

// ---- GET /api/thoth/sky（3-14）----
// 今日星空的一顆星。bodies 固定 7 筆，順序 sun、moon、mercury、venus、mars、jupiter、saturn
export interface ThothSkyBody {
  key: ThothPlanet
  // 黃經 0°～360°
  longitude: number
  sign?: ThothSign
  // 在該星座的第幾度（0～30）
  degree?: number
  decan?: number
  // 這一旬的數字牌 slug
  decanCard?: string
  // 每天幾度，負的是逆行；太陽、月亮是 null
  speed?: number | null
  retrograde?: boolean
  stationary?: boolean
}

export type ThothMoonPhaseKey =
  | 'new'
  | 'waxing-crescent'
  | 'first-quarter'
  | 'waxing-gibbous'
  | 'full'
  | 'waning-gibbous'
  | 'last-quarter'
  | 'waning-crescent'

export interface ThothSky {
  // 10 分鐘段的開始（UTC ISO）；顯示時由前端換成台北時間
  at: string
  taipeiDate: string
  bodies: ThothSkyBody[]
  // 太陽所在的旬（今日旬牌）、範圍內的宮廷牌、象限的王牌與公主（D7）
  sun: {
    decan: number
    sign: ThothSign
    planet: ThothPlanet
    decanCard: string
    court: string
    quadrantSuit: ThothSuit
    quadrantCards: string[]
  }
  moonPhase: { key: ThothMoonPhaseKey; zh: string; angle: number }
  retrograde: ThothPlanet[]
  stationary: ThothPlanet[]
}

// 兩張牌之間的星座相位（規則 T4 算好的結果，前端只畫線）
export interface ThothZodiacAspect {
  from: number
  to: number
  kind: ThothAspectKind
  tone?: ThothAspectTone
}

// ---- GET /api/thoth/cards（3-13）----
export type ThothRank = 'ace' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'princess' | 'prince' | 'queen' | 'knight'

// 牌義與受阻說法的面向。問題類型只決定顯示哪一個（3-7）：感情→love、工作與學業→career、財務→money、人際→social、其他→core
export type ThothMeaningKey = 'core' | 'love' | 'career' | 'money' | 'social' | 'spirit'

// 凱爾特十字 10 個位置的 key，和牌陣的 position.key 相同（D9）
export type ThothCelticKey =
  | 'present'
  | 'challenge'
  | 'foundation'
  | 'past'
  | 'conscious'
  | 'near-future'
  | 'self'
  | 'environment'
  | 'hopes-fears'
  | 'outcome'

export interface ThothCard {
  id: number
  slug: string
  nameZh: string
  nameEn: string
  // 數字牌的標題，例如權杖九「力量」
  title: { zh: string; en: string } | null
  // 對應的偉特名稱：只給對照與 AI 檢查用，結果頁不顯示（3-2）
  rwsName?: string
  arcana: 'major' | 'minor'
  suit: ThothSuit | null
  rank: ThothRank | null
  // 元素尊貴用的元素；行星大牌是 null（當中性，D4）
  element: ThothElement | null
  astrology: ThothAstrology
  // 只有大牌
  hebrew: { letter: string; name: string; meaning: string } | null
  path: number | null
  // 只有小牌
  sephirah: number | null
  // 只有宮廷牌，例如權杖女王「火中之水」
  subElement: { zh: string; en: string; suitElement: ThothElement; rankElement: ThothElement } | null
  keywords: string[]
  meaning: Record<ThothMeaningKey, string>
  // 元素尊貴判成受阻時的說法（D3）
  blocked: Record<ThothMeaningKey, string>
  celticHints: Record<ThothCelticKey, string>
  // 一兩句白話：占星與生命之樹的位置代表什麼
  correspondenceNote: string
  // /thoth/<slug>.svg；後端階段 2 才產生，之前會 404
  image: string
}

export interface ThothSuitInfo {
  key: ThothSuit
  zh: string
  en: string
  rws: string
  element: ThothElement
}

export type ThothModality = 'cardinal' | 'fixed' | 'mutable'

export interface ThothSignInfo {
  key: ThothSign
  zh: string
  en: string
  element: ThothElement
  modality: ThothModality
  ruler: ThothPlanet
  index: number
  from: number
  to: number
}

export interface ThothDecanInfo {
  index: number
  sign: ThothSign
  part: number
  planet: ThothPlanet
  from: number
  to: number
  cardSlug: string
}

// 對照資料：星座、行星、旬、象限、相位的名稱與關係（後端 astrology.js）
export interface ThothAstrologyGuide {
  elements: Record<ThothElement, { key: ThothElement; zh: string; suit: ThothSuit }>
  modalities: Record<ThothModality, { key: ThothModality; zh: string; stage: string; firstNumber: number }>
  planets: Record<ThothPlanet, { key: ThothPlanet; zh: string; en: string }>
  signs: ThothSignInfo[]
  decans: ThothDecanInfo[]
  quadrants: Record<ThothSuit, { center: ThothSign; from: number; to: number }>
  aspects: { key: ThothAspectKind; zh: string; distance: number; angle: number; tone: ThothAspectTone }[]
}

export type ThothPillar = 'mercy' | 'severity' | 'balance'
export type ThothTier = 'supernal' | 'ethical' | 'astral' | 'material'

export interface ThothSephirahInfo {
  number: number
  key: string
  name: string
  zh: string
  theme: string
  planet: ThothPlanet | null
  body: string
  pillar: ThothPillar
  tier: ThothTier
  // 生命之樹牌陣的格子位置（階段 6）：x 0～2、y 0～6
  layout: { x: number; y: number }
}

// 對照資料：生命之樹（後端 treeOfLife.js）
export interface ThothTreeGuide {
  sephiroth: ThothSephirahInfo[]
  paths: { number: number; from: number; to: number; cardSlug: string }[]
  pillars: Record<ThothPillar, { key: ThothPillar; zh: string; side?: string; theme: string }>
  tiers: Record<ThothTier, { key: ThothTier; zh: string; theme: string }>
  worlds: Record<ThothSuit, { key: string; name: string; zh: string; theme: string }>
}

export interface ThothCardsResponse {
  cards: ThothCard[]
  suits: ThothSuitInfo[]
  astrology: ThothAstrologyGuide
  tree: ThothTreeGuide
}

// ---- GET /api/thoth/guide（v31 學習手冊，公開）----
// 示範牌只有對應，沒有牌義（牌義要登入，v30 D2）
export type ThothGuideCard = Omit<ThothCard, 'meaning' | 'blocked' | 'celticHints' | 'rwsName'>

export type ThothGuideCaseFacet = 'dignity' | 'correspondence' | 'tree' | 'zodiac' | 'sky'

export interface ThothGuideResponse {
  astrology: ThothAstrologyGuide
  tree: ThothTreeGuide
  elementRelations: Record<ThothElement, Record<ThothElement, ThothElementRelation>>
  planetForces: Record<ThothPlanet, string>
  signForces: Record<ThothSign, string>
  spreads: { key: string; name: string; cardCount: number; description: string }[]
  cards: ThothGuideCard[]
  // 第 2 章對應卡片示範的三張牌（牌號）
  correspondenceCards: number[]
  // 規則引擎實際算出的示範結果（星空固定在 2026-12-04 15:50 台北）
  demos: { example: ThothReadingResponse; lower: ThothReadingResponse; center: ThothReadingResponse }
  // 案例練習（第 1～4 章文末，2026-12-05）：facet 決定畫哪一張圖。舊版後端沒有這個欄位
  cases?: Record<string, { facet: ThothGuideCaseFacet; reading: ThothReadingResponse }>
}

// ---- GET /api/thoth/guide/readings（v31 學習手冊「AI 解讀案例集」，2026-12-08）----
// 網站撰寫的範例解讀（Claude 照 AI 解讀的寫法手寫，不是 AI 輸出），頁面一定要標明 notice
export interface ThothGuideReadingSource {
  // dignity／elements／astrology／aspects／tree／courts／sky／birth／spread
  rule: string
  // 規則的中文名稱（元素尊貴、今日星空…）
  label: string
  text: string
}

export interface ThothGuideSampleNarration {
  kind: 'sample'
  label: string
  // Markdown，和 AI 解讀同一種格式
  text: string
  sources: ThothGuideReadingSource[]
}

export interface ThothGuideReadingCase {
  key: string
  // 和 /readings/draw 的回應同形狀；牌只有 id、slug、名稱、圖（對應資料用 /guide 的 cards）
  reading: ThothReadingResponse
  narration: ThothGuideSampleNarration
}

export interface ThothGuideReadingsResponse {
  // 「範例解讀（網站撰寫，示範 AI 解讀的寫法）」
  notice: string
  readings: ThothGuideReadingCase[]
}

// ---- GET /api/thoth/spreads（3-13）----
// dignity：相鄰兩張比元素尊貴；凱爾特十字沿用塔羅的 crossing、depth、contrast、projection、arc；
// 生命之樹牌陣是 path（樹上有路徑相連的兩個質點），黃道十二宮牌陣的對宮是 opposition（階段 6）
export type ThothRelationKind = 'dignity' | 'path' | 'opposition' | RelationKind

export interface ThothSpreadPosition extends SpreadPosition {
  // 四元素十字的四臂：這個位置代表的元素（規則 T2 看「得位」）
  element?: ThothElement
  // 生命之樹牌陣：這一格是第幾個質點（1～10）
  sephirah?: number
  // 黃道十二宮牌陣：第幾宮與它的自然星座（第 1 宮牡羊…第 12 宮雙魚）
  house?: number
  sign?: ThothSign
}

export interface ThothSpread extends SpreadShape {
  positions: ThothSpreadPosition[]
  // path：生命之樹牌陣的路徑編號
  relations?: { from: number; to: number; kind: ThothRelationKind; path?: number }[]
  // centerPanel（黃道十二宮中間的今日星空與本命旬）在 SpreadShape
  // 單張牌陣旁邊的今日旬牌：不是抽的，由抽牌回應帶回
  companion?: { key: string; label: string; prompt: string; layout?: PositionLayout }
  // 可用的抽牌方式；沒有這個欄位時三種都給（黃道十二宮只有自動與輸入，3-6）
  drawModes?: DrawMode[]
}

export interface ThothSpreadsResponse {
  spreads: ThothSpread[]
}

// ---- POST /api/thoth/readings/draw、/manual（3-15，後端階段 4 定稿）----
// 解讀文字（overview、guidance、text.sections）由後端 formatter 產生，前端照順序顯示；
// 結構化欄位（analysis）只用來標示、上色、在樹圖與黃道輪上標位置

// 問題類型：不開放股市（3-7）
export type ThothDomain = 'work' | 'money' | 'love' | 'social' | 'study' | 'decision'
// 牌義看哪一面（問題類型決定，3-7）
export type ThothAspect = Exclude<ThothMeaningKey, 'spirit'>

// 抽牌步驟（牌堆、選牌器）用的牌：id 轉成字串才能和塔羅共用抽牌元件，number 是真正的牌號 0～77
export interface ThothDrawCard {
  id: string
  number: number
  nameZh: string
  nameEn: string
  image: string
  arcana: 'major' | 'minor'
  suit: ThothSuit | null
  rank: ThothRank | null
}

export interface ThothReadingRequest {
  question: string
  spreadKey: string
  domain?: ThothDomain
  birthDecan?: number
  birthDecanAlt?: number
}

// T1 元素尊貴：well 發揮得好、blocked 受阻、mixed 拉扯、mediator 調停、neutral 中性
export type ThothDignityState = 'well' | 'blocked' | 'mixed' | 'mediator' | 'neutral'
// 兩張牌元素之間的關係：same 同類、friendly 互助、neutral 中性、contrary 相剋
export type ThothElementRelation = 'same' | 'friendly' | 'neutral' | 'contrary'

// 抽牌回應裡的精簡牌資料（牌義全文從 /cards 取）
export interface ThothReadingCardRef {
  id: number
  slug: string
  nameZh: string
  nameEn: string
  image: string
  element: ThothElement | null
}

export interface ThothReadingCard {
  index: number
  position: ThothSpreadPosition
  card: ThothReadingCardRef
  // null＝這個位置不判斷（三張的兩側、凱爾特十字只有一個鄰居的位置）
  dignity: ThothDignityState | null
}

export interface ThothTextSection {
  key: string
  title: string
  lines: string[]
}

export type ThothSkyLink =
  | {
      type: 'planet'
      priority: number
      index: number
      body: ThothPlanet
      sign: ThothSign
      decan: number
      retrograde: boolean
      stationary: boolean
      moonPhase: { key: ThothMoonPhaseKey; zh: string; angle: number } | null
    }
  | { type: 'sign'; priority: number; index: number; sign: ThothSign; bodies: ThothPlanet[] }
  | { type: 'todayDecan'; priority: number; index: number; decan: number }
  | { type: 'retrograde'; priority: number; index: number; planet: ThothPlanet; via: 'decan' | 'ruler'; sign?: ThothSign }
  | { type: 'decanTransit'; priority: number; index: number; decan: number; bodies: ThothPlanet[] }
  | { type: 'court'; priority: number; index: number }
  | { type: 'quadrant'; priority: number; index: number }

// 3-14 的 sky.sun：太陽所在的旬、範圍內的宮廷牌、象限的王牌與公主
export type ThothSunInfo = ThothSky['sun']

// T9 牌陣專屬（階段 6）：生命之樹牌陣的回到本位（home）與路過（passing）；
// 黃道十二宮的入廟（home）、守護（ruler）、對宮（opposite）；凱爾特十字的 7 組關係（每組附元素尊貴）
export type ThothSpreadAnalysis =
  | {
      kind: 'tree-of-life'
      home: { index: number; sephirah: number; via: 'sephirah' | 'planet' }[]
      passing: { index: number; sephirah: number; path: number; otherEnd: number }[]
    }
  | {
      kind: 'zodiac-12'
      home: { index: number; house: number; sign: ThothSign }[]
      ruler: { index: number; house: number; planet: ThothPlanet; sign: ThothSign }[]
      opposite: { index: number; house: number; sign: ThothSign }[]
    }
  | { kind: 'celtic-cross'; pairs: { from: number; to: number; kind: ThothRelationKind; relation?: ThothElementRelation }[] }

export interface ThothAnalysis {
  question: { domain: ThothDomain | null; label: string | null; source: string; aspect: ThothAspect; kinds?: string[] }
  dignity: {
    cards: {
      index: number
      judged: boolean
      state: ThothDignityState | null
      neighbors: ({ index: number; relation: ThothElementRelation } | { companion: true; relation: ThothElementRelation })[]
    }[]
    // 牌陣的每一組 relations（凱爾特十字的 kind 是 crossing、depth…）
    pairs: { from: number; to: number; kind: ThothRelationKind; relation: ThothElementRelation }[]
    counts: Record<ThothDignityState, number>
    blocked: number[]
    companion: { slug: string; id: number } | null
  }
  elements: {
    counts: Record<ThothElement, number>
    planets: number
    dominant: ThothElement[]
    missing: ThothElement[]
    placements: { index: number; positionElement: ThothElement; cardElement: ThothElement | null; relation: ThothElementRelation }[]
    inPlace: number[]
    against: number[]
  }
  astrology: {
    planets: { planet: ThothPlanet; indexes: number[]; majorIndexes: number[] }[]
    rulerships: { planet: ThothPlanet; planetIndex: number; sign: ThothSign; signIndex: number }[]
    signs: { sign: ThothSign; indexes: number[] }[]
    present: { planets: ThothPlanet[]; signs: ThothSign[] }
  }
  // 有星座的牌不到 2 張時是 null
  aspects: {
    signedCount: number
    pairs: { a: number; b: number; aspect: ThothAspectKind; tone: ThothAspectTone }[]
    tones: Record<ThothAspectTone, number>
    lean: 'support' | 'tension' | null
    modalities: Record<ThothModality, number>
    stage: ThothModality | null
  } | null
  tree: {
    minorCount: number
    sephiroth: { number: number; indexes: number[] }[]
    pillars: Record<ThothPillar, number>
    tiers: Record<ThothTier, number>
    worlds: Record<ThothSuit, number>
    dominantPillar: ThothPillar | null
    dominantTier: ThothTier | null
    dominantWorld: ThothSuit | null
    paths: { index: number; number: number; from: number; to: number; litEnds: number[]; connected: boolean }[]
    // 路徑兩端都有小牌的大牌 index
    connected: number[]
    chains: { indexes: number[]; sephiroth: number[] }[]
  }
  // 沒有宮廷牌時是 null
  courts: {
    courts: {
      index: number
      rank: ThothRank
      suit: ThothSuit
      suitElement: ThothElement
      rankElement: ThothElement
      sign: ThothSign | null
      quadrant: ThothSign | null
      from: number
      to: number
      // span 可能是你自己、quadrant 公主的象限（優先順序最低）
      birthMatch: 'span' | 'quadrant' | null
      viaAlt: boolean
    }[]
    youIndexes: number[]
  } | null
  sky: {
    at: string
    todayDecanCard: string
    retrograde: ThothPlanet[]
    // 全部的星空連結（黃道輪標示用）；priority 1 的寫進文字，最多 3 項＝primary
    links: ThothSkyLink[]
    primary: ThothSkyLink[]
    primaryOmitted: number
  }
  // T9 牌陣專屬；單張、三張、四元素十字是 null。舊版後端沒有這個欄位
  spread?: ThothSpreadAnalysis | null
  // 沒送本命旬時是 null
  birth: {
    main: ThothSunInfo
    alt: ThothSunInfo | null
    matches: { kind: 'decan' | 'sign' | 'court' | 'quadrant'; index: number; decan?: number; viaAlt: boolean; priority: number }[]
  } | null
}

export interface ThothReadingResponse {
  deck: 'thoth'
  mode: 'draw' | 'manual'
  question: string
  domain: ThothDomain | null
  aspect: ThothAspect
  spread: { key: string; name: string; description: string; cardCount: number; grid?: { cols: number; rows: number } }
  // 今日星空的時間（10 分鐘一段的開始），階段 7 存紀錄時當 skyAt
  at: string
  birth: { decan: number; alt: number | null } | null
  overview: string
  guidance: string
  cards: ThothReadingCard[]
  // 單張牌陣才有：今日旬牌（不是抽的）
  companion: { position: ThothSpreadPosition; card: ThothReadingCardRef } | null
  analysis: ThothAnalysis
  sky: ThothSky
  text: { sections: ThothTextSection[] }
}

// ---- 托特紀錄（階段 7，計畫書 3-16）：只存輸入，讀取時後端依存下的牌號與抽牌時間重算 ----
export interface ThothSaveRequest extends ThothReadingRequest {
  cards: number[]
  // 後端洗牌的送 draw；扇形、輸入實體牌送 manual
  mode?: 'draw' | 'manual'
  // 抽牌回應的 at 原樣送回（7 天內）：紀錄的今日星空依它重算
  at?: string
  // 先解讀、後保存（階段 8，3-17）：完整寫完的 AI 解讀一起存；checks 由後端算
  narration?: { text: string; model?: string }
}

export interface ThothSaveResponse {
  id: string
  createdAt: string
}

// 列表的一筆：cards 只有前 5 張
export interface ThothReadingSummary {
  id: string
  question: string
  domain: ThothDomain | null
  spreadKey: string
  spreadName: string
  cardCount: number
  cards: { id: number; nameZh: string }[]
  hasNarration: boolean
  // 抽牌時間（今日星空用的那一刻）
  skyAt?: string
  createdAt: string
}

export interface ThothReadingsResponse {
  page: number
  pageSize: number
  total: number
  readings: ThothReadingSummary[]
}

// 詳情：和抽牌回應同一個形狀，多了紀錄的 id、時間與 AI 解讀（階段 8 才有內容，目前一律 null）
export interface ThothReadingDetail extends ThothReadingResponse {
  id: string
  createdAt: string
  narration: { text: string; model?: string; createdAt?: string; checks?: ThothNarrationCheck[] } | null
}

// ---- 托特 AI 解讀（階段 8，計畫書 3-17）----
// 寫完的程式檢查（只給前端參考，不擋顯示）：寫了正逆位、用了偉特的牌名或階級、沒提到今日旬牌
export type ThothNarrationCheck = 'orientation' | 'waiteNames' | 'noDecanCard'

export interface ThothNarrateRequest extends ThothReadingRequest {
  cards: number[]
  // 畫面上那次的抽牌時間（抽牌回應或紀錄詳情的 at），AI 讀的就是那片星空；帶 readingId 時必送
  at?: string
  // 已保存的紀錄：完整產生後後端把解讀存回那一筆（問題、牌陣、牌、類型、本命旬、星空都一致才存）
  readingId?: string
}

// NDJSON 串流的事件（ping 由 ndjsonEvents 吃掉）
export type ThothNarrationEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; model: string; saved?: boolean | null; checks?: ThothNarrationCheck[] }
  | { type: 'error'; message: string }

// ---- 學習手冊的書籤、畫重點與筆記（2026-12-05，會員功能）----
// 位置用引用的文字＋前後各一小段記，前端用文字找回原處（lib/thoth/textAnchor）
export type GuideNoteKind = 'bookmark' | 'highlight'
export type GuideNoteColor = 'yellow' | 'green' | 'blue' | 'pink'

export interface GuideNoteAnchor {
  quote: string
  prefix: string
  suffix: string
}

export interface GuideNote extends GuideNoteAnchor {
  id: string
  guide: 'thoth'
  chapter: string
  kind: GuideNoteKind
  // 書籤：那一頁所在的小節標題
  label: string
  // 書籤是 null
  color: GuideNoteColor | null
  // 筆記的純文字（清單摘要、搜尋用）；有格式的內容在 noteContent
  note: string
  // 有格式的筆記（Tiptap JSON，和占卜日記同一套）；沒有筆記、或舊的純文字筆記是 null／沒有這個欄位
  noteContent?: JournalContent | null
  createdAt: string
  updatedAt: string
}

export interface GuideNoteCreate extends GuideNoteAnchor {
  guide: 'thoth'
  chapter: string
  kind: GuideNoteKind
  label?: string
  color?: GuideNoteColor | null
  noteContent?: JournalContent | null
}

export interface GuideNotePatch {
  color?: GuideNoteColor
  // null＝拿掉筆記
  noteContent?: JournalContent | null
}
