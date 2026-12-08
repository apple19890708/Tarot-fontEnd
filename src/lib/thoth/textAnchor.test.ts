import { describe, expect, it } from 'vitest'

import { ANCHOR_CONTEXT, MIN_CONTEXT_SCORE, anchorOf, locateAnchor } from './textAnchor'

describe('畫重點的位置', () => {
  const text = '大牌是線，不是點。數字牌是點。宮廷牌是一段範圍，不是點。'

  it('切出引用的文字與前後文', () => {
    const start = text.indexOf('不是點')
    expect(anchorOf(text, start, start + 3)).toEqual({ quote: '不是點', prefix: '大牌是線，', suffix: '。數字牌是點。宮廷牌是一段範圍，不是點。' })
    // 前後文最多 ANCHOR_CONTEXT 個字
    const long = '字'.repeat(100) + '重點' + '字'.repeat(100)
    const anchor = anchorOf(long, 100, 102)
    expect(anchor.prefix).toHaveLength(ANCHOR_CONTEXT)
    expect(anchor.suffix).toHaveLength(ANCHOR_CONTEXT)
  })

  it('同樣的字出現好幾次：找前後文最像的那一處', () => {
    const second = text.lastIndexOf('不是點')
    const anchor = anchorOf(text, second, second + 3)
    expect(locateAnchor(text, anchor)).toEqual({ start: second, end: second + 3 })
    const first = text.indexOf('不是點')
    expect(locateAnchor(text, anchorOf(text, first, first + 3))).toEqual({ start: first, end: first + 3 })
  })

  it('內容改過（前面加了字）照樣找得到；引用的字被改掉就回 null', () => {
    const start = text.lastIndexOf('不是點')
    const anchor = anchorOf(text, start, start + 3)
    const edited = '（新增的前言）' + text.replace('數字牌是點', '數字牌是一個點')
    const found = locateAnchor(edited, anchor)
    expect(found && edited.slice(found.start, found.end)).toBe('不是點')
    expect(found!.start).toBe(edited.lastIndexOf('不是點'))
    expect(locateAnchor(text.split('不是點').join('不算點'), anchor)).toBeNull()
    expect(locateAnchor(text, { quote: '', prefix: '', suffix: '' })).toBeNull()
  })

  it('短的引用：前後文對不上（原文改過、只是碰巧有同樣的字）就當作找不到', () => {
    const start = text.indexOf('不是點')
    const anchor = anchorOf(text, start, start + 3)
    // 整章改寫，只剩一處「不是點」而且前後文完全不同
    expect(locateAnchor('第二版：這裡寫的不是點，而是線條。', anchor)).toBeNull()
    // 前後文還對得上夠多字：照樣找得到
    const edited = text.replace('大牌是線，', '大牌是一條線，')
    const found = locateAnchor(edited, { ...anchor, prefix: '這一章說：大牌是一條線，' })
    expect(found && edited.slice(found.start, found.end)).toBe('不是點')
  })

  it('重複出現的引用：每一處的前後文都不像就不猜', () => {
    const repeated = ['看到什麼', '牌面一。', '看到什麼', '牌面二。'].join('\n')
    expect(locateAnchor(repeated, { quote: '看到什麼', prefix: '完全不同的前文', suffix: '完全不同的後文' })).toBeNull()
    // 第二處的前文對上：找第二處，不是第一處
    const second = repeated.lastIndexOf('看到什麼')
    expect(locateAnchor(repeated, anchorOf(repeated, second, second + 4))).toEqual({ start: second, end: second + 4 })
  })

  it('夠長、只出現一次的引用：前後文都改了也找得到', () => {
    const quote = '宮廷牌是一段範圍，不是點'
    const edited = '全新的前言。' + quote + '。全新的結尾'
    expect(locateAnchor(edited, { quote, prefix: '舊的前文', suffix: '舊的後文' })).toEqual({ start: 6, end: 6 + quote.length })
    expect(quote.length).toBeGreaterThanOrEqual(MIN_CONTEXT_SCORE)
  })

  it('前後文本來就很短（在章節開頭）：要全部對上', () => {
    const start = 0
    const anchor = anchorOf('點線面。點線面。', start, 3)
    expect(anchor.prefix).toBe('')
    expect(locateAnchor('點線面。點線面。', anchor)).toEqual({ start: 0, end: 3 })
  })
})
