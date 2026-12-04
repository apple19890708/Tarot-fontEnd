// ===== 托特塔羅（v30，後端 src/data/thoth/、src/routes/thoth.js）=====
// 計畫書：後端 doc/v30-thoth-tarot-plan.md。和塔羅、雷諾曼分開定義，不放寬塔羅的型別（3-11）：
// 托特沒有正逆位，多了占星、生命之樹、希伯來字母的對應。
// API 形狀在後端階段 1～4 定案；這裡先照後端資料檔（src/data/thoth/cards.js、astrology.js）的欄位寫，
// 階段 5 接 API 時再對一次。新欄位一律可選，線上後端可能還是舊版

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

// 今日星空的一顆星（/sky，3-4）
export interface ThothSkyBody {
  planet: ThothPlanet
  longitude: number
  retrograde?: boolean
  stationary?: boolean
}

// 兩張牌之間的星座相位（規則 T4 算好的結果，前端只畫線）
export interface ThothZodiacAspect {
  from: number
  to: number
  kind: ThothAspectKind
  tone?: ThothAspectTone
}
