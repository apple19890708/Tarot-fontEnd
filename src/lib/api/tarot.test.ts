// 追問送回後端的格式（toFollowUpPayload）：補牌方式 method 要照抽牌時後端回的帶回去，
// 保存、更新紀錄、延伸回答才記得這一次是手動選的牌（2026-12-11，後端 6a7924f）
import { describe, expect, it } from 'vitest'

import type { FollowUpRound } from '../../types'
import { toFollowUpPayload } from './tarot'

const round = (method?: FollowUpRound['method']): FollowUpRound =>
  ({
    question: '接下來要注意什麼',
    cards: [{ card: { id: 'c1' }, orientation: 'reversed' }],
    ...(method !== undefined ? { method } : {}),
  }) as FollowUpRound

describe('toFollowUpPayload', () => {
  it('只送牌的 id 與正逆位', () => {
    expect(toFollowUpPayload([round()])).toEqual([{ question: '接下來要注意什麼', cards: [{ id: 'c1', orientation: 'reversed' }] }])
  })

  it('有 method 就帶回去', () => {
    expect(toFollowUpPayload([round('manual'), round('picked'), round('random')]).map((item) => item.method)).toEqual([
      'manual',
      'picked',
      'random',
    ])
  })

  it('舊紀錄沒有 method（null 或不帶）時不送這個欄位，後端保留原本存的值', () => {
    for (const item of toFollowUpPayload([round(null), round()])) expect('method' in item).toBe(false)
  })
})
