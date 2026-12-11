// 追問的「選已抽的牌」（followUpInput.ts）：張數改變、不能重複的牌、正逆位、送出的 picks
import { describe, expect, it } from 'vitest'

import { pickAvailability, placeCard, resizeSlots, slotsToPicks, type InputSlot } from './followUpInput'

type Card = { id: string; nameZh: string }
const A: Card = { id: 'a', nameZh: '愚者' }
const B: Card = { id: 'b', nameZh: '魔術師' }
const C: Card = { id: 'c', nameZh: '女祭司' }

describe('resizeSlots', () => {
  it('張數變多補空位，已選的留著', () => {
    expect(resizeSlots<Card>([{ card: A, orientation: 'reversed' }], 3)).toEqual([{ card: A, orientation: 'reversed' }, null, null])
  })

  it('張數變少收掉後面的位置', () => {
    expect(resizeSlots<Card>([{ card: A, orientation: 'upright' }, { card: B, orientation: 'upright' }], 1)).toEqual([
      { card: A, orientation: 'upright' },
    ])
  })
})

describe('pickAvailability（同一副牌，不能重複）', () => {
  const slots: InputSlot<Card>[] = [{ card: A, orientation: 'upright' }, null]

  it('已經在牌面上的牌不能選', () => {
    expect(pickAvailability('c', { excludeIds: ['c'], slots, index: 1 })).toEqual({ disabled: true, note: '已在牌面上' })
  })

  it('這次選在別的位置的牌不能選，寫出在第幾張', () => {
    expect(pickAvailability('a', { excludeIds: [], slots, index: 1 })).toEqual({ disabled: true, note: '已選為補充牌 1' })
  })

  it('目前這個位置自己的牌可以選（等於不換）；其他牌可以選', () => {
    expect(pickAvailability('a', { excludeIds: [], slots, index: 0 })).toEqual({ disabled: false, note: null })
    expect(pickAvailability('b', { excludeIds: ['c'], slots, index: 1 })).toEqual({ disabled: false, note: null })
  })
})

describe('placeCard', () => {
  it('新放的牌預設正位', () => {
    expect(placeCard<Card>([null, null], 1, B)).toEqual([null, { card: B, orientation: 'upright' }])
  })

  it('換牌時沿用這個位置原本選的正逆位', () => {
    expect(placeCard<Card>([{ card: A, orientation: 'reversed' }], 0, C)).toEqual([{ card: C, orientation: 'reversed' }])
  })
})

describe('slotsToPicks', () => {
  it('全部選好才回傳，照位置順序帶正逆位', () => {
    expect(
      slotsToPicks<Card>([
        { card: B, orientation: 'reversed' },
        { card: A, orientation: 'upright' },
      ]),
    ).toEqual([
      { id: 'b', orientation: 'reversed' },
      { id: 'a', orientation: 'upright' },
    ])
  })

  it('還有空位、沒有位置、或重複時是 null', () => {
    expect(slotsToPicks<Card>([{ card: A, orientation: 'upright' }, null])).toBeNull()
    expect(slotsToPicks<Card>([])).toBeNull()
    expect(slotsToPicks<Card>([{ card: A, orientation: 'upright' }, { card: A, orientation: 'reversed' }])).toBeNull()
  })
})
