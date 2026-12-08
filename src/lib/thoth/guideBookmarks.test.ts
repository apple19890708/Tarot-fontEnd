import { describe, expect, it } from 'vitest'

import { BOOKMARK_QUOTE, bookmarkAnchorOf, locateBookmark } from './guideBookmarks'
import type { BookmarkBlock } from './guideBookmarks'
import { GUIDE_CHAPTERS, loadChapterMarkdown, splitGuideSegments } from './guideContent'

// 用 Markdown 粗略組出頁面上的段落（小節標題、段落、清單的每一項、引用、表格的每一列），
// 和頁面一樣記每一段所在的小節標題；逐張說明的牌（[[card:…]]）在頁面上是一段、而且帶自己的標題
const plain = (line: string) =>
  line
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

function blocksOf(markdown: string, chapterTitle: string): BookmarkBlock[] {
  const blocks: BookmarkBlock[] = []
  let heading = chapterTitle
  let paragraph: string[] = []
  const flush = () => {
    const text = plain(paragraph.join(' '))
    if (text) blocks.push({ text, heading })
    paragraph = []
  }
  for (const segment of splitGuideSegments(markdown)) {
    if (segment.type === 'card') {
      flush()
      heading = `card:${segment.key}`
      blocks.push({ text: `card:${segment.key}`, heading })
      continue
    }
    if (segment.type !== 'markdown') continue
    for (const raw of segment.text.split('\n')) {
      const line = raw.trim()
      const head = /^#{2,3} (.*)$/.exec(line)
      if (!line || /^\|?\s*-{3}/.test(line) || /^---+$/.test(line)) {
        flush()
      } else if (head) {
        flush()
        heading = plain(head[1]!)
        blocks.push({ text: heading, heading })
      } else if (/^([-*]|\d+\.) /.test(line) || line.startsWith('|') || line.startsWith('>')) {
        flush()
        const text = plain(line.replace(/^([-*]|\d+\.|>) /, '').replace(/\|/g, ' '))
        if (text) blocks.push({ text, heading })
      } else {
        paragraph.push(line)
      }
    }
    flush()
  }
  return blocks
}

describe('學習手冊的書籤位置', () => {
  const blocks: BookmarkBlock[] = [
    { text: '魔法師', heading: '魔法師' },
    { text: '看到什麼', heading: '魔法師' },
    { text: '魔法師對應水星。', heading: '魔法師' },
    { text: '寶劍八', heading: '寶劍八' },
    { text: '看到什麼', heading: '寶劍八' },
    { text: '寶劍八是風。', heading: '寶劍八' },
  ]

  it('開頭一樣的短段落：書籤找回自己那一段，不是第一段', () => {
    const anchor = bookmarkAnchorOf(blocks, 4)
    expect(anchor).toEqual({ quote: '看到什麼', prefix: '寶劍八', suffix: '', label: '寶劍八' })
    expect(locateBookmark(blocks, anchor)).toBe(4)
    expect(locateBookmark(blocks, bookmarkAnchorOf(blocks, 1))).toBe(1)
  })

  it('舊書籤（沒有記前一段）：靠小節標題分；標題也對不上就不猜', () => {
    expect(locateBookmark(blocks, { quote: '看到什麼', prefix: '', label: '寶劍八' })).toBe(4)
    expect(locateBookmark(blocks, { quote: '看到什麼', prefix: '', label: '已經改名的小節' })).toBe(-1)
  })

  it('只有一段對得上：小節改名也找得到；開頭的字改掉就找不到', () => {
    expect(locateBookmark(blocks, { quote: '寶劍八是風', prefix: '', label: '改過的標題' })).toBe(5)
    expect(locateBookmark(blocks, { quote: '寶劍八是火', prefix: '', label: '寶劍八' })).toBe(-1)
    expect(locateBookmark(blocks, { quote: '', prefix: '', label: '' })).toBe(-1)
  })

  it('七章的每一段加書籤，都找回同一段（逐張說明、案例裡重複的「看到什麼」「怎麼讀」也是）', async () => {
    let duplicated = 0
    for (const chapter of GUIDE_CHAPTERS) {
      const list = blocksOf(await loadChapterMarkdown(chapter), chapter.title)
      expect(list.length, chapter.slug).toBeGreaterThan(0)
      list.forEach((block, index) => {
        const anchor = bookmarkAnchorOf(list, index)
        const same = list.filter((other) => other.text.startsWith(anchor.quote)).length
        if (same > 1) duplicated += 1
        expect(locateBookmark(list, anchor), `${chapter.slug} 第 ${index} 段：${block.text.slice(0, BOOKMARK_QUOTE)}`).toBe(index)
      })
    }
    // 內容裡確實有開頭重複的段落（只比開頭 40 字會認錯的那種），這個檢查才有意義
    expect(duplicated).toBeGreaterThan(10)
  })
})
