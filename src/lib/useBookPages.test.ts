import { describe, expect, it } from 'vitest'

import { pageQueryOf, spreadCountOf, spreadOfPageQuery, spreadPageLabel } from './useBookPages'

describe('書本翻頁', () => {
  // 容器 1000、欄距 100：一欄 450，一個跨頁 1100
  it('跨頁數：剛好兩欄是 1 個跨頁，多一欄就要翻到第 2 個', () => {
    expect(spreadCountOf(1000, 1000, 100)).toBe(1)
    expect(spreadCountOf(1550, 1000, 100)).toBe(2)
    expect(spreadCountOf(2100, 1000, 100)).toBe(2)
    expect(spreadCountOf(2650, 1000, 100)).toBe(3)
  })

  it('還沒量到寬度時當成 1 個跨頁', () => {
    expect(spreadCountOf(0, 0, 0)).toBe(1)
  })

  it('頁碼：兩頁一組，最後只剩一頁時只寫一頁', () => {
    expect(spreadPageLabel(0, 6)).toBe('1–2')
    expect(spreadPageLabel(2, 6)).toBe('5–6')
    expect(spreadPageLabel(2, 5)).toBe('5')
  })

  it('網址的頁碼：寫跨頁左邊那頁，第一個跨頁不寫；讀回來對到同一個跨頁', () => {
    expect(pageQueryOf(0)).toBeUndefined()
    expect(pageQueryOf(2)).toBe('5')
    expect(spreadOfPageQuery('5')).toBe(2)
    expect(spreadOfPageQuery('6')).toBe(2)
    expect(spreadOfPageQuery('1')).toBe(0)
  })

  it('網址的頁碼不是正整數時不理它', () => {
    for (const value of ['0', '-1', '2.5', 'abc', 'last', '', undefined, null, ['3']]) expect(spreadOfPageQuery(value)).toBeNull()
  })
})
