import { describe, expect, it } from 'vitest'

import { lenormandCardGroups, tarotCardGroups, thothCardGroups, thothCardLabel } from './cardGroups'
import type { CardSummary, LenormandDrawCard, ThothDrawCard } from '../types'

const tarot = (patch: Partial<CardSummary>): CardSummary => ({
  id: patch.nameZh ?? 'x',
  nameZh: 'x',
  nameEn: 'x',
  suit: null,
  arcanaType: 'minor',
  number: 1,
  image: '',
  ...patch,
})

const lenormand = (number: number, nameZh: string, nameEn: string): LenormandDrawCard => ({
  id: String(number),
  number,
  nameZh,
  nameEn,
  image: '',
})

describe('tarotCardGroups', () => {
  const cards = [
    tarot({ nameZh: '愚者', nameEn: 'The Fool', arcanaType: 'major', number: 0 }),
    tarot({ nameZh: '權杖一', nameEn: 'Ace of Wands', suit: 'wands', number: 1, kind: 'pip' }),
    tarot({ nameZh: '權杖侍者', nameEn: 'Page of Wands', suit: 'wands', number: 11, kind: 'court' }),
  ]

  it('大牌一組、花色的數字牌與宮廷牌分兩排，空的排與組不出現', () => {
    const groups = tarotCardGroups(cards, '')
    expect(groups.map((group) => group.key)).toEqual(['major', 'wands'])
    expect(groups[0]!.rows.map((row) => row.key)).toEqual(['cards'])
    expect(groups[1]!.rows.map((row) => [row.key, row.cards.map((card) => card.nameZh)])).toEqual([
      ['cards', ['權杖一']],
      ['courts', ['權杖侍者']],
    ])
  })

  it('搜尋比對中英文牌名', () => {
    expect(tarotCardGroups(cards, 'page').flatMap((group) => group.rows.flatMap((row) => row.cards.map((card) => card.nameZh)))).toEqual(['權杖侍者'])
  })
})

describe('lenormandCardGroups', () => {
  const cards = [lenormand(37, '月桂', 'Laurel'), lenormand(3, '船', 'Ship'), lenormand(13, '孩童', 'Child'), lenormand(1, '騎士', 'Rider')]

  it('1～36 與 37～52 分兩組，組內依牌號排序', () => {
    const groups = lenormandCardGroups(cards, '')
    expect(groups.map((group) => [group.key, group.rows[0]!.cards.map((card) => card.number)])).toEqual([
      ['traditional', [1, 3, 13]],
      ['extended', [37]],
    ])
  })

  it('純數字只比對牌號，不會把 13 也找出來', () => {
    expect(lenormandCardGroups(cards, '3').flatMap((group) => group.rows[0]!.cards.map((card) => card.number))).toEqual([3])
  })

  it('文字比對中英文牌名，沒有符合的組不出現', () => {
    const groups = lenormandCardGroups(cards, 'ship')
    expect(groups.map((group) => group.key)).toEqual(['traditional'])
    expect(lenormandCardGroups(cards, '月').map((group) => group.key)).toEqual(['extended'])
  })
})

const thoth = (number: number, nameZh: string, patch: Partial<ThothDrawCard> = {}): ThothDrawCard => ({
  id: String(number),
  number,
  nameZh,
  nameEn: nameZh,
  image: '',
  arcana: 'major',
  suit: null,
  rank: null,
  ...patch,
})

describe('thothCardGroups', () => {
  const cards = [
    thoth(33, '權杖王子', { arcana: 'minor', suit: 'wands', rank: 'prince' }),
    thoth(13, '死亡'),
    thoth(30, '權杖九', { arcana: 'minor', suit: 'wands', rank: '9' }),
    thoth(1, '魔法師'),
    thoth(64, '圓盤王牌', { arcana: 'minor', suit: 'disks', rank: 'ace' }),
  ]

  it('大牌一組、花色各一組，宮廷牌另起一排', () => {
    const groups = thothCardGroups(cards, '')
    expect(groups.map((group) => [group.key, group.rows.map((row) => [row.key, row.cards.map((card) => card.number)])])).toEqual([
      ['major', [['cards', [1, 13]]]],
      ['wands', [['cards', [30]], ['courts', [33]]]],
      ['disks', [['cards', [64]]]],
    ])
  })

  it('純數字只找同號的大牌（小牌沒有印編號）', () => {
    expect(thothCardGroups(cards, '1').flatMap((group) => group.rows.flatMap((row) => row.cards.map((card) => card.number)))).toEqual([1])
    expect(thothCardGroups(cards, '30')).toEqual([])
  })

  it('大牌的按鈕帶編號，小牌只寫牌名', () => {
    expect(thothCardLabel(cards[1]!)).toBe('13 死亡')
    expect(thothCardLabel(cards[2]!)).toBe('權杖九')
  })
})
