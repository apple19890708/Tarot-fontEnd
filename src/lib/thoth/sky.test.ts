import { describe, expect, it } from 'vitest'

import { alignSkyTime, decanPartLabel, taipeiTimeLabel } from './sky'

describe('今日星空的顯示工具', () => {
  it('查詢時間對齊到 10 分鐘', () => {
    expect(alignSkyTime(new Date('2026-12-04T04:07:59.123Z'))).toBe('2026-12-04T04:00:00.000Z')
    expect(alignSkyTime(new Date('2026-12-04T04:10:00.000Z'))).toBe('2026-12-04T04:10:00.000Z')
  })

  it('UTC 換成台北時間（跨日）', () => {
    expect(taipeiTimeLabel('2026-12-04T04:00:00.000Z')).toBe('12/4 12:00')
    expect(taipeiTimeLabel('2026-12-04T16:30:00.000Z')).toBe('12/5 00:30')
    expect(taipeiTimeLabel('not a date')).toBe('')
  })

  it('第幾旬', () => {
    expect(decanPartLabel(0)).toBe('第一旬')
    expect(decanPartLabel(25)).toBe('第二旬')
    expect(decanPartLabel(35)).toBe('第三旬')
  })
})
