// 抽牌結果 → 生命之樹圖、黃道輪的標記（v30 結果頁；v31 學習手冊的示範共用）
import type { ThothAstrology, ThothReadingResponse, ThothTreeMark, ThothZodiacAspect, ThothZodiacMark } from '../../types'

// 只要對應欄位：/cards 的完整牌、或學習手冊沒有牌義的示範牌都可以
export type MarkCard = { sephirah: number | null; path: number | null; astrology: ThothAstrology }

// 排列裡的一張牌：index 是抽到的順序，單張牌陣旁邊的今日旬牌是 null
export type MarkEntry = { card: { id: number; nameZh: string }; index: number | null }

/** 同一張牌只標一次（單張牌陣抽到的剛好就是今日旬牌時） */
export function uniqueByCard<T extends MarkEntry>(entries: T[]) {
  const seen = new Set<number>()
  return entries.filter((entry) => !seen.has(entry.card.id) && seen.add(entry.card.id))
}

/** 標記上的短標籤：抽到的第幾張；今日旬牌是「旬」 */
export const markLabel = (entry: MarkEntry) => (entry.index === null ? '旬' : String(entry.index + 1))

export function treeMarksOf(entries: MarkEntry[], cardById: Map<number, MarkCard>): ThothTreeMark[] {
  return uniqueByCard(entries).map((entry) => {
    const full = cardById.get(entry.card.id)
    return { id: entry.card.id, name: entry.card.nameZh, sephirah: full?.sephirah ?? null, path: full?.path ?? null }
  })
}

export function zodiacMarksOf(entries: MarkEntry[], cardById: Map<number, MarkCard>): ThothZodiacMark[] {
  return uniqueByCard(entries).flatMap((entry) => {
    const full = cardById.get(entry.card.id)
    return full ? [{ id: entry.card.id, name: entry.card.nameZh, astrology: full.astrology, label: markLabel(entry) }] : []
  })
}

/** T5：兩端都有小牌的大牌路徑用粗線 */
export function strongPathsOf(reading: ThothReadingResponse) {
  return reading.analysis.tree.paths.filter((path) => path.connected).map((path) => path.number)
}

/** T4 的相位：index 換成牌號（黃道輪用牌號找標記） */
export function zodiacAspectsOf(reading: ThothReadingResponse): ThothZodiacAspect[] {
  return (reading.analysis.aspects?.pairs ?? []).flatMap((pair) => {
    const a = reading.cards[pair.a]?.card.id
    const b = reading.cards[pair.b]?.card.id
    return a === undefined || b === undefined ? [] : [{ from: a, to: b, kind: pair.aspect, tone: pair.tone }]
  })
}
