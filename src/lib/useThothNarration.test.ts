import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import type { ThothReadingResponse } from '../types'

// 不打真的 AI：把串流換成可以手動控制的假函式
const streamMock = vi.fn()
vi.mock('./api', () => ({ streamThothNarration: (...args: unknown[]) => streamMock(...args) }))

const { useThothNarration } = await import('./useThothNarration')

function reading(patch: Partial<ThothReadingResponse> = {}, source = 'keywords') {
  return {
    question: '這份工作還要繼續嗎',
    domain: 'work',
    spread: { key: 'dignity-3', name: '三張元素尊貴', description: '', cardCount: 3 },
    at: '2026-12-04T04:00:00.000Z',
    birth: { decan: 35, alt: 0 },
    cards: [{ card: { id: 16 } }, { card: { id: 40 } }, { card: { id: 75 } }],
    analysis: { question: { domain: 'work', label: '工作', source, aspect: 'career' } },
    ...patch,
  } as unknown as ThothReadingResponse
}

describe('托特 AI 解讀狀態', () => {
  it('送出：at 原樣送回、本命旬照結果（交界日的替代旬 0 也要送）、由問題判斷的類型不送；帶開始時的紀錄 id', async () => {
    streamMock.mockImplementationOnce(async (_payload, options) => {
      options.onDelta('星空')
      options.onDelta('與牌')
      return { model: 'm', saved: true, checks: ['noDecanCard'] }
    })
    const onDone = vi.fn()
    const narration = useThothNarration({ reading: ref(reading()), readingId: ref('rec1'), onDone })
    narration.reset(true)
    await narration.request()
    expect(streamMock.mock.calls[0]![0]).toEqual({
      question: '這份工作還要繼續嗎',
      spreadKey: 'dignity-3',
      domain: undefined,
      birthDecan: 35,
      birthDecanAlt: 0,
      cards: [16, 40, 75],
      at: '2026-12-04T04:00:00.000Z',
      readingId: 'rec1',
    })
    expect(narration.text.value).toBe('星空與牌')
    expect(narration.checks.value).toEqual(['noDecanCard'])
    expect(onDone).toHaveBeenCalledWith({ text: '星空與牌', model: 'm', saved: true, readingIdAtStart: 'rec1' })
  })

  it('使用者自己選的類型才送；沒有本命旬、還沒保存時這幾個欄位都不帶', async () => {
    streamMock.mockResolvedValueOnce({ model: 'm', saved: null, checks: [] })
    const narration = useThothNarration({ reading: ref(reading({ birth: null }, 'selected')), readingId: ref('') })
    narration.reset(true)
    await narration.request()
    const payload = streamMock.mock.lastCall![0]
    expect(payload.domain).toBe('work')
    expect(payload.birthDecan).toBeUndefined()
    expect(payload.birthDecanAlt).toBeUndefined()
    expect(payload.readingId).toBeUndefined()
  })

  it('開始前的錯誤（另一個解讀在跑 409）：顯示後端的訊息，狀態是 error', async () => {
    streamMock.mockRejectedValueOnce(new Error('另一個托特解讀正在進行，請稍後再試。'))
    const narration = useThothNarration({ reading: ref(reading()), readingId: ref('') })
    narration.reset(true)
    await narration.request()
    expect(narration.status.value).toBe('error')
    expect(narration.error.value).toContain('正在進行')
  })
})
