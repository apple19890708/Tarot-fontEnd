import { describe, expect, it } from 'vitest'

import { ANCHOR_CONTEXT, anchorOf, locateAnchor } from './textAnchor'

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
})
