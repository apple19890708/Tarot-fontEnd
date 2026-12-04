// 黃道輪的幾何與日期換算（v30 3-3-2、3-4、附錄 B）。
// - 星座名稱、行星簡稱只用來當標籤；哪張牌在哪一旬、範圍多大、牌之間的相位，都看後端給的資料。
// - 黃經 0°～360°，0° 是牡羊座起點，每個星座 30°、每一旬 10°（共 36 旬，編號 0～35）。
// - 輪盤照星盤的方向：0°（牡羊）在左邊（九點鐘方向），黃經增加時逆時針走（和黃道十二宮牌陣一致，3-6）。
// - 本命旬（D6）：出生日期在前端換算成旬編號，只送編號給後端，日期本身不送
import type { ThothPlanet, ThothSign } from '../../types'

export const SIGN_KEYS: readonly ThothSign[] = [
  'aries',
  'taurus',
  'gemini',
  'cancer',
  'leo',
  'virgo',
  'libra',
  'scorpio',
  'sagittarius',
  'capricorn',
  'aquarius',
  'pisces',
]

// 輪上的短標籤（兩個字）；完整名稱加「座」
export const SIGN_LABELS: Record<ThothSign, string> = {
  aries: '牡羊',
  taurus: '金牛',
  gemini: '雙子',
  cancer: '巨蟹',
  leo: '獅子',
  virgo: '處女',
  libra: '天秤',
  scorpio: '天蠍',
  sagittarius: '射手',
  capricorn: '摩羯',
  aquarius: '水瓶',
  pisces: '雙魚',
}

export const PLANET_KEYS: readonly ThothPlanet[] = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn']

// 輪上用一個字（七政的傳統簡稱）；占星符號在手機上常被畫成彩色 emoji，所以不用 Unicode 符號（3-5）
export const PLANET_SHORT: Record<ThothPlanet, string> = {
  sun: '日',
  moon: '月',
  mercury: '水',
  venus: '金',
  mars: '火',
  jupiter: '木',
  saturn: '土',
}

export const PLANET_NAMES: Record<ThothPlanet, string> = {
  sun: '太陽',
  moon: '月亮',
  mercury: '水星',
  venus: '金星',
  mars: '火星',
  jupiter: '木星',
  saturn: '土星',
}

export function normalizeLongitude(longitude: number) {
  return ((longitude % 360) + 360) % 360
}

export function signIndexAt(longitude: number) {
  return Math.floor(normalizeLongitude(longitude) / 30)
}

export function decanAt(longitude: number) {
  return Math.floor(normalizeLongitude(longitude) / 10)
}

// 範圍的長度（度）。跨過 0° 的範圍（例如 350°～20°）to 比 from 小，長度照樣是 30°
export function rangeSpan(from: number, to: number) {
  const span = normalizeLongitude(to - from)
  return span === 0 && to !== from ? 360 : span
}

export function rangeMid(from: number, to: number) {
  return normalizeLongitude(from + rangeSpan(from, to) / 2)
}

// 「射手 10°～20°」「天蠍 20°～射手 20°」「牡羊 0°～雙子 30°」：顯示用的範圍標籤
export function formatRange(from: number, to: number) {
  const start = normalizeLongitude(from)
  const startSign = SIGN_KEYS[signIndexAt(start)]!
  // 終點落在星座交界上時寫成前一個星座的 30°（雙子 30°，不是巨蟹 0°）
  const end = start + rangeSpan(from, to)
  const endIndex = Math.ceil(end / 30) - 1
  const endSign = SIGN_KEYS[((endIndex % 12) + 12) % 12]!
  const endDegree = Math.round(end - endIndex * 30)
  const startDegree = Math.round(start - signIndexAt(start) * 30)
  if (startSign === endSign) return `${SIGN_LABELS[startSign]} ${startDegree}°～${endDegree}°`
  return `${SIGN_LABELS[startSign]} ${startDegree}°～${SIGN_LABELS[endSign]} ${endDegree}°`
}

// ---- 輪盤座標 ----
// 0° 在左、逆時針增加：x = cx − r·cos λ，y = cy + r·sin λ（SVG 的 y 往下）
export function wheelPoint(longitude: number, radius: number, cx: number, cy: number) {
  const rad = (normalizeLongitude(longitude) * Math.PI) / 180
  return { x: cx - radius * Math.cos(rad), y: cy + radius * Math.sin(rad) }
}

const round = (n: number) => Math.round(n * 100) / 100

// 環形扇區（from 到 to、外半徑 outer、內半徑 inner）的 SVG path。
// 黃經增加是逆時針，SVG 的 sweep-flag 1 是順時針，所以外弧用 0、回程的內弧用 1
export function ringSector(from: number, to: number, outer: number, inner: number, cx: number, cy: number): string {
  const span = rangeSpan(from, to)
  // 整圈畫不出單一弧，分成兩半
  if (span >= 360) {
    return `${ringSector(0, 180, outer, inner, cx, cy)} ${ringSector(180, 360, outer, inner, cx, cy)}`
  }
  const large = span > 180 ? 1 : 0
  const a = wheelPoint(from, outer, cx, cy)
  const b = wheelPoint(from + span, outer, cx, cy)
  const c = wheelPoint(from + span, inner, cx, cy)
  const d = wheelPoint(from, inner, cx, cy)
  return [
    `M${round(a.x)} ${round(a.y)}`,
    `A${outer} ${outer} 0 ${large} 0 ${round(b.x)} ${round(b.y)}`,
    `L${round(c.x)} ${round(c.y)}`,
    `A${inner} ${inner} 0 ${large} 1 ${round(d.x)} ${round(d.y)}`,
    'Z',
  ].join(' ')
}

// 一段弧線（不封閉，給 stroke 用）
export function wheelArc(from: number, to: number, radius: number, cx: number, cy: number) {
  const span = Math.min(rangeSpan(from, to), 359.99)
  const a = wheelPoint(from, radius, cx, cy)
  const b = wheelPoint(from + span, radius, cx, cy)
  return `M${round(a.x)} ${round(a.y)} A${radius} ${radius} 0 ${span > 180 ? 1 : 0} 0 ${round(b.x)} ${round(b.y)}`
}

// ---- 太陽黃經與本命旬 ----
// Meeus《Astronomical Algorithms》第 25 章的低精度公式，誤差約 0.01°，判斷落在哪一旬綽綽有餘。
// 今日星空由後端用 astronomy-engine 算（3-4）；前端只在換算出生日期時用到太陽，不為此加套件
export function sunLongitude(date: Date) {
  const jd = date.getTime() / 86400000 + 2440587.5
  const t = (jd - 2451545) / 36525
  const rad = Math.PI / 180
  const l0 = 280.46646 + 36000.76983 * t + 0.0003032 * t * t
  const m = (357.52911 + 35999.05029 * t - 0.0001537 * t * t) * rad
  const c =
    (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(m) + (0.019993 - 0.000101 * t) * Math.sin(2 * m) + 0.000289 * Math.sin(3 * m)
  const omega = (125.04 - 1934.136 * t) * rad
  return normalizeLongitude(l0 + c - 0.00569 - 0.00478 * Math.sin(omega))
}

// 交界日（3-4）：離旬的邊界 0.5° 以內
const DECAN_EDGE = 0.5

// 出生日期（YYYY-MM-DD）→ 本命旬。沒有出生時間，以當天台北中午（UTC 04:00）計算（3-4）。
// 日期不合法時回傳 null
export function birthDecanOf(isoDate: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day, 4))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  const longitude = sunLongitude(date)
  const offset = longitude % 10
  return {
    decan: decanAt(longitude),
    longitude,
    // 剛好在兩旬交界附近：另一旬是哪一個
    neighbor: offset < DECAN_EDGE ? decanAt(longitude - 10) : offset > 10 - DECAN_EDGE ? decanAt(longitude + 10) : null,
  }
}

// 抽牌請求要帶的本命欄位（D6：只送旬編號，日期不送）。
// 交界日多送 birthDecanAlt（相鄰的那一旬，2026-12-04 使用者決定），後端兩旬都列出並標「交界日」。
// 沒填或日期不合法時回傳空物件，請求就不帶這兩個欄位
export function birthDecanPayload(isoDate: string): { birthDecan?: number; birthDecanAlt?: number } {
  const result = birthDecanOf(isoDate)
  if (!result) return {}
  return result.neighbor === null ? { birthDecan: result.decan } : { birthDecan: result.decan, birthDecanAlt: result.neighbor }
}
