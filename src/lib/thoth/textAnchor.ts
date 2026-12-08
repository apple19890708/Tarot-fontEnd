// 學習手冊的畫重點：用「引用的文字＋前後各一小段」記位置、再找回原處（2026-12-05 使用者要求書籤、畫重點、筆記）。
// 手冊內容會改、書本模式的頁碼隨螢幕寬度變，所以不記段落編號或頁碼（W3C TextQuoteSelector 的作法）：
// - anchorOf：從整章的文字與選取的起訖位置，切出要存的 quote／prefix／suffix
// - locateAnchor：在（可能改過的）整章文字裡找回位置；同樣的字出現好幾次時，比前後文最像的那一處；
//   短的或重複的引用，前後文要對上一定字數，對不上（原文改過）回 null
// - 下半部是 DOM：收集可畫重點的文字節點、把選取範圍換成整章文字的位置、把一段位置包成 <mark>
import type { GuideNoteAnchor } from '../../types'

// 前後文各記幾個字（後端上限 64）
export const ANCHOR_CONTEXT = 32
// 一次最多畫幾個字（後端上限 1000）
export const QUOTE_MAX = 1000

export function anchorOf(text: string, start: number, end: number): GuideNoteAnchor {
  return {
    quote: text.slice(start, end),
    prefix: text.slice(Math.max(0, start - ANCHOR_CONTEXT), start),
    suffix: text.slice(end, end + ANCHOR_CONTEXT),
  }
}

// a 的結尾和 b 的結尾有幾個字相同
function commonTail(a: string, b: string) {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1
  return n
}
function commonHead(a: string, b: string) {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1
  return n
}

// 引用的字少於這個長度算「短」：短的字在章節裡很容易碰巧出現在別處
export const SHORT_QUOTE = 8
// 短的、或出現好幾次的引用，前後文至少要對上這麼多字才算找到（前後文本來就比這短時，要全部對上）
export const MIN_CONTEXT_SCORE = 8

/**
 * 找回引用的位置。
 * - 引用夠長、整章只出現一次：直接用（前後文改過也算，手冊改字不會讓重點不見）
 * - 引用很短，或出現好幾次：取前後文最像的那一處，但對上的字數要達到 MIN_CONTEXT_SCORE；
 *   達不到代表原文改過、這幾個字只是碰巧出現在別處，回 null（清單標「原文改過了」，不要畫錯地方）
 */
export function locateAnchor(text: string, anchor: GuideNoteAnchor): { start: number; end: number } | null {
  const { quote, prefix, suffix } = anchor
  if (!quote) return null
  let best: { start: number; score: number } | null = null
  let count = 0
  for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) {
    count += 1
    const before = text.slice(Math.max(0, at - prefix.length), at)
    const after = text.slice(at + quote.length, at + quote.length + suffix.length)
    const score = commonTail(before, prefix) + commonHead(after, suffix)
    if (!best || score > best.score) best = { start: at, score }
  }
  if (!best) return null
  const needContext = count > 1 || quote.length < SHORT_QUOTE
  if (needContext && best.score < Math.min(MIN_CONTEXT_SCORE, prefix.length + suffix.length)) return null
  return { start: best.start, end: best.start + quote.length }
}

// ---- DOM ----

// 可畫重點的區塊：章節的文字段與速查表（v-html 畫出來的，Vue 不會再動裡面的節點）。
// 元件畫的（逐張說明的牌名、示範、案例）不包：Vue 還握著那些文字節點，切開會讓之後的更新錯位
export const ANNOTATABLE = '[data-annotatable]'

export interface TextMap {
  text: string
  nodes: { node: Text; start: number }[]
}

// 依文件順序收集可畫重點的文字節點；區塊之間補一個換行，避免一段話的結尾和下一段的開頭被當成連在一起
export function collectText(root: HTMLElement): TextMap {
  const nodes: TextMap['nodes'] = []
  let text = ''
  for (const block of root.querySelectorAll<HTMLElement>(ANNOTATABLE)) {
    if (text) text += '\n'
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (!node.data) continue
      nodes.push({ node, start: text.length })
      text += node.data
    }
  }
  return { text, nodes }
}

// 選取範圍 → 整章文字的起訖位置；範圍裡沒有可畫重點的字回 null
export function rangeToOffsets(map: TextMap, range: Range): { start: number; end: number } | null {
  let start = -1
  let end = -1
  for (const { node, start: base } of map.nodes) {
    if (!range.intersectsNode(node)) continue
    const from = node === range.startContainer ? range.startOffset : 0
    const to = node === range.endContainer ? range.endOffset : node.length
    if (from >= to) continue
    if (start < 0) start = base + from
    end = base + to
  }
  return start >= 0 && end > start ? { start, end } : null
}

// 把整章文字的一段包成 <mark>（跨好幾個文字節點時每段各包一個）；回傳包好的 mark
export function wrapOffsets(map: TextMap, start: number, end: number, make: () => HTMLElement): HTMLElement[] {
  const marks: HTMLElement[] = []
  for (const { node, start: base } of map.nodes) {
    const from = Math.max(start, base) - base
    const to = Math.min(end, base + node.length) - base
    if (from >= to) continue
    // 只留空白的片段（段落之間的換行）不包
    if (!node.data.slice(from, to).trim()) continue
    let middle = node
    if (to < middle.length) middle.splitText(to)
    if (from > 0) middle = middle.splitText(from)
    const mark = make()
    middle.replaceWith(mark)
    mark.append(middle)
    marks.push(mark)
  }
  return marks
}

// 拿掉之前包的 mark（換章、清單變了就整個重包）
export function clearMarks(root: HTMLElement, selector: string) {
  const parents = new Set<Node>()
  for (const mark of root.querySelectorAll(selector)) {
    const parent = mark.parentNode
    if (!parent) continue
    mark.replaceWith(...mark.childNodes)
    parents.add(parent)
  }
  for (const parent of parents) parent.normalize()
}
