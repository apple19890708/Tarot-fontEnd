import { describe, expect, it } from 'vitest'

import { actionAvailability, isUsedUp, resetText, usageLine } from './usage'
import type { AssistantUsage } from '../../types'

// 台灣時間 2026-12-09 15:00
const now = new Date('2026-12-09T07:00:00Z')
// 台灣時間 2026-12-10 0:00（後端的 resetAt）
const tomorrowMidnight = '2026-12-09T16:00:00.000Z'
const base: AssistantUsage = { limit: 30, remaining: 12, searchLimit: 5, searchRemaining: 3, resetAt: tomorrowMidnight, paused: null }

describe('resetText（幾點恢復，寫法和後端一致）', () => {
  it('台灣時間明天 0 點寫「明天 0:00」（和後端一致，小時不補零）', () => {
    expect(resetText(tomorrowMidnight, now)).toBe('明天 0:00')
  })

  it('跨過 UTC 的日期也照台灣時間算（台灣 12/10 0 點是 UTC 12/9）', () => {
    // 台灣時間 2026-12-09 23:30
    expect(resetText(tomorrowMidnight, new Date('2026-12-09T15:30:00Z'))).toBe('明天 0:00')
  })

  it('有分鐘時寫出分鐘；不是今天或明天時寫日期', () => {
    expect(resetText('2026-12-09T16:30:00.000Z', now)).toBe('明天 0:30')
    expect(resetText('2027-01-01T08:00:00.000Z', now)).toBe('1/1 16:00')
  })

  it('沒有或讀不到時只寫「明天」', () => {
    expect(resetText(null, now)).toBe('明天')
    expect(resetText('不是日期', now)).toBe('明天')
  })
})

describe('usageLine（輸入框下方的一行）', () => {
  it('還有次數：寫剩幾則，上網查有上限時一起寫', () => {
    expect(usageLine(base, now)).toEqual({ text: '今天還可以問 12 則，上網查還剩 3 次', danger: false })
    expect(usageLine({ ...base, searchRemaining: null }, now)?.text).toBe('今天還可以問 12 則')
  })

  it('管理者不限次數：不顯示', () => {
    expect(usageLine({ ...base, limit: null, remaining: null }, now)).toBeNull()
  })

  it('用完：寫恢復時間，並說明名詞仍然會回網站的說明（輸入框照常可用）', () => {
    const line = usageLine({ ...base, remaining: 0 }, now)
    expect(line?.danger).toBe(true)
    expect(line?.text).toContain('明天 0:00 恢復')
    expect(line?.text).toContain('直接問名詞')
  })

  it('暫停：照後端的說明', () => {
    expect(usageLine({ ...base, paused: { scope: 'site', message: '本月預算已到' } }, now)).toEqual({ text: '本月預算已到', danger: true })
  })
})

describe('actionAvailability（重新產生、上網查、問 AI 能不能按）', () => {
  it('一般情況都可以', () => {
    expect(actionAvailability(base, { canUseAi: true, full: false }, now)).toEqual({ ai: true, newQuestion: true, searchBlocked: '' })
  })

  it('沒有 AI 權限、暫停、次數用完：會問 AI 的動作都不行', () => {
    for (const [usage, canUseAi] of [
      [base, false],
      [{ ...base, paused: { message: '暫停' } }, true],
      [{ ...base, remaining: 0 }, true],
    ] as const) {
      const result = actionAvailability(usage, { canUseAi, full: false }, now)
      expect(result.ai).toBe(false)
      expect(result.newQuestion).toBe(false)
    }
  })

  it('聊天室滿了：「問 AI」（新的一問）不行，重新產生、上網查（換掉最後一則）還可以', () => {
    expect(actionAvailability(base, { canUseAi: true, full: true }, now)).toMatchObject({ ai: true, newQuestion: false })
  })

  it('上網查次數用完：只有上網查停用，並寫原因', () => {
    const result = actionAvailability({ ...base, searchRemaining: 0 }, { canUseAi: true, full: false }, now)
    expect(result.ai).toBe(true)
    expect(result.searchBlocked).toBe('今天的上網查用完了，台灣時間明天 0:00 恢復')
  })

  it('次數還沒讀到（null）：先不擋，送出時後端照樣會擋', () => {
    expect(actionAvailability(null, { canUseAi: true, full: false }, now).ai).toBe(true)
    expect(isUsedUp(null)).toBe(false)
  })
})
