// 托特牌的對應欄位（元素、占星、性格、路徑、質點、四界），整理成「標籤／值／補充」的列。
// 結果頁的對應卡片（ThothCorrespondence）和學習手冊的逐張說明（ThothGuideCardEntry）共用。
// 全部來自後端的結構化欄位；星座、質點、四界的名稱與主題用後端一起回來的對照資料（guide），沒有時退回前端的短標籤。
import { PLANET_NAMES, SIGN_LABELS, formatRange } from './zodiac'
import { sephirahOf, treePathOf } from './treeOfLife'
import type { ThothAstrologyGuide, ThothElement, ThothGuideCard, ThothPlanet, ThothSign, ThothTreeGuide } from '../../types'

export type CorrespondenceGuide = { astrology: ThothAstrologyGuide; tree: ThothTreeGuide } | null | undefined
export interface CorrespondenceRow {
  label: string
  value: string
  note?: string
}

const ELEMENT_FALLBACK: Record<ThothElement, string> = { fire: '火', water: '水', air: '風', earth: '土' }
const PART_LABELS = ['第一旬', '第二旬', '第三旬']

export function correspondenceRows(card: ThothGuideCard, guide: CorrespondenceGuide): CorrespondenceRow[] {
  const elementName = (element: ThothElement) => guide?.astrology.elements[element]?.zh ?? ELEMENT_FALLBACK[element]
  const planetName = (planet: ThothPlanet) => guide?.astrology.planets[planet]?.zh ?? PLANET_NAMES[planet]
  const signName = (sign: ThothSign) => guide?.astrology.signs.find((s) => s.key === sign)?.zh ?? `${SIGN_LABELS[sign]}座`
  const sephirahName = (number: number) => {
    const info = guide?.tree.sephiroth.find((s) => s.number === number)
    const local = sephirahOf(number)
    return `${number} ${info?.name ?? local?.name ?? ''} ${info?.zh ?? local?.zh ?? ''}`.trim()
  }

  const a = card.astrology
  const list: CorrespondenceRow[] = []

  // 元素尊貴用的元素；行星大牌是中性（D4）
  list.push({ label: '元素', value: card.element ? elementName(card.element) : '中性（行星牌）' })

  if (a.kind === 'element') list.push({ label: '占星', value: `元素牌：${elementName(a.element)}` })
  else if (a.kind === 'planet') list.push({ label: '占星', value: `行星：${planetName(a.planet)}` })
  else if (a.kind === 'sign') list.push({ label: '占星', value: `星座：${signName(a.sign)}` })
  else if (a.kind === 'decan') {
    list.push({ label: '占星', value: `${signName(a.sign)}${PART_LABELS[a.decan % 3] ?? ''}．${planetName(a.planet)}主導`, note: formatRange(a.from, a.to) })
  } else if (a.kind === 'span') list.push({ label: '占星', value: `黃道範圍：${formatRange(a.from, a.to)}` })
  else list.push({ label: '占星', value: `象限：以${signName(a.quadrant)}為中心`, note: formatRange(a.from, a.to) })

  if (card.subElement) list.push({ label: '性格', value: card.subElement.zh, note: card.subElement.en })

  if (card.path) {
    const path = guide?.tree.paths.find((p) => p.number === card.path) ?? treePathOf(card.path)
    list.push({
      label: '路徑',
      value: `第 ${card.path} 路徑`,
      note: path ? `連接 ${sephirahName(path.from)} 與 ${sephirahName(path.to)}` : undefined,
    })
  }
  if (card.sephirah) {
    const theme = guide?.tree.sephiroth.find((s) => s.number === card.sephirah)?.theme
    list.push({ label: '質點', value: sephirahName(card.sephirah), note: theme })
  }
  if (card.suit) {
    const world = guide?.tree.worlds[card.suit]
    if (world) list.push({ label: '四界', value: `${world.zh} ${world.name}`, note: world.theme })
  }
  return list
}
