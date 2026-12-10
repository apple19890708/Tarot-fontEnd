// 回答的回饋（feedback.ts）：哪些回答能給、讚／倒讚的切換、原因的上限、送出前的整理
import { describe, expect, it } from 'vitest'

import {
  FEEDBACK_COMMENT_MAX,
  FEEDBACK_REASONS_MAX,
  canGiveFeedback,
  downFeedback,
  reasonSelectable,
  reasonsFor,
  toggleRating,
} from './feedback'

const SAVED = { id: '0123456789abcdef01234567', role: 'assistant' as const, pending: false }

describe('canGiveFeedback', () => {
  it('後端存下的回答可以給（完成、停止、出錯都可以）', () => {
    expect(canGiveFeedback(SAVED)).toBe(true)
  })

  it('使用者的訊息、產生中、前端暫時 id 都不行', () => {
    expect(canGiveFeedback({ ...SAVED, role: 'user' })).toBe(false)
    expect(canGiveFeedback({ ...SAVED, pending: true })).toBe(false)
    expect(canGiveFeedback({ ...SAVED, id: 'local-abc-123' })).toBe(false)
    expect(canGiveFeedback({ ...SAVED, id: '' })).toBe(false)
  })
})

describe('toggleRating', () => {
  it('沒給過：按哪顆就送哪個，不帶原因', () => {
    expect(toggleRating(null, 'up')).toEqual({ rating: 'up' })
    expect(toggleRating(undefined, 'down')).toEqual({ rating: 'down' })
  })

  it('再按同一顆＝收回', () => {
    expect(toggleRating('up', 'up')).toBeNull()
    expect(toggleRating('down', 'down')).toBeNull()
  })

  it('從倒讚換成讚：只送評分（up 帶原因後端會 400）', () => {
    expect(toggleRating('down', 'up')).toEqual({ rating: 'up' })
  })
})

describe('reasonsFor', () => {
  it('沒上網查過的回答不列「不需要上網查」', () => {
    expect(reasonsFor({ searchedAt: null }).map((reason) => reason.key)).not.toContain('unwantedSearch')
    expect(reasonsFor({ searchedAt: '2026-12-10T01:00:00.000Z' }).map((reason) => reason.key)).toContain('unwantedSearch')
  })
})

describe('原因最多 5 個', () => {
  const five = ['ignoredPage', 'offTopic', 'wrong', 'outdated', 'tooLong']

  it('選滿 5 個時，沒選的不能再按，已選的可以取消', () => {
    expect(reasonSelectable(five, 'other')).toBe(false)
    expect(reasonSelectable(five, 'wrong')).toBe(true)
    expect(reasonSelectable(five.slice(0, 4), 'other')).toBe(true)
  })

  it('downFeedback 最多送 5 個', () => {
    expect(downFeedback([...five, 'other'], '').reasons).toHaveLength(FEEDBACK_REASONS_MAX)
  })
})

describe('downFeedback', () => {
  it('只留白名單的原因、不重複', () => {
    expect(downFeedback(['wrong', 'hack', 'wrong', 'ignoredPage'], '')).toEqual({ rating: 'down', reasons: ['wrong', 'ignoredPage'] })
  })

  it('說明去掉頭尾空白，空的不送', () => {
    expect(downFeedback([], '   ')).toEqual({ rating: 'down' })
    expect(downFeedback([], '  新聞混進政治  ')).toEqual({ rating: 'down', comment: '新聞混進政治' })
  })

  it('說明截到上限', () => {
    expect(downFeedback([], '字'.repeat(FEEDBACK_COMMENT_MAX + 20)).comment).toHaveLength(FEEDBACK_COMMENT_MAX)
  })
})
