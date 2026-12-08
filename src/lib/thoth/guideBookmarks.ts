// 學習手冊的書籤怎麼記位置、怎麼找回來（2026-12-05 書籤；2026-12-08 審查修正）。
// 書籤記的是「這一頁開頭那一段」：段落開頭的幾十個字（quote）、前一段的結尾（prefix）、所在的小節標題（label）。
// 只比開頭幾十個字的話，逐張說明裡每張牌都有的短段落（「**看到什麼**」「**怎麼讀**」）全部一樣，
// 書籤會被認成第一張牌的那一段；所以同樣開頭的段落有好幾段時，再比小節標題與前一段的結尾。
// 這裡只處理「段落清單」，不碰 DOM：頁面把畫面上的段落整理成 BookmarkBlock 傳進來（測試直接用 Markdown 組）
import { ANCHOR_CONTEXT } from './textAnchor'

export interface BookmarkBlock {
  // 這一段的文字（空白已收成一個）
  text: string
  // 所在的小節標題（小節標題本身就是自己）；沒有時是章名
  heading: string
}

export interface BookmarkAnchor {
  quote: string
  prefix: string
  suffix: string
  label: string
}

// 書籤記段落開頭幾個字
export const BOOKMARK_QUOTE = 40

/** 第 index 段的書籤要存的內容 */
export function bookmarkAnchorOf(blocks: BookmarkBlock[], index: number): BookmarkAnchor {
  const block = blocks[index]!
  const previous = blocks[index - 1]?.text ?? ''
  return { quote: block.text.slice(0, BOOKMARK_QUOTE), prefix: previous.slice(-ANCHOR_CONTEXT), suffix: '', label: block.heading }
}

function commonTail(a: string, b: string) {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1
  return n
}

/**
 * 找回書籤是第幾段；找不到回 -1（清單標「原文改過了」）。
 * - 開頭對得上的只有一段：就是它
 * - 好幾段：小節標題相同的優先，再比前一段的結尾；都分不出來（舊書籤沒有記前一段、標題也對不上）就不猜
 */
export function locateBookmark(blocks: BookmarkBlock[], anchor: Pick<BookmarkAnchor, 'quote' | 'prefix' | 'label'>): number {
  if (!anchor.quote) return -1
  const candidates: number[] = []
  blocks.forEach((block, index) => {
    if (block.text.startsWith(anchor.quote)) candidates.push(index)
  })
  if (candidates.length <= 1) return candidates[0] ?? -1
  let best = -1
  let bestScore = 0
  for (const index of candidates) {
    const headingScore = anchor.label && blocks[index]!.heading === anchor.label ? 1000 : 0
    const score = headingScore + commonTail(blocks[index - 1]?.text ?? '', anchor.prefix)
    if (score > bestScore) {
      best = index
      bestScore = score
    }
  }
  return best
}
