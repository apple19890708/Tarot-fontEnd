import { describe, expect, it } from 'vitest'

import { birthDecanOf, birthDecanPayload, decanAt, formatRange, rangeMid, rangeSpan, ringSector, signIndexAt, sunLongitude, wheelPoint } from './zodiac'

// 兩個角度的差（考慮 0°／360° 繞回）
function angleDiff(a: number, b: number) {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

describe('黃經換算', () => {
  it('星座與旬的編號', () => {
    expect(signIndexAt(0)).toBe(0)
    expect(signIndexAt(359.9)).toBe(11)
    expect(signIndexAt(-10)).toBe(11)
    expect(decanAt(252)).toBe(25) // 射手座第二旬（權杖九）
    expect(decanAt(360)).toBe(0)
  })

  it('跨過 0° 的範圍', () => {
    expect(rangeSpan(350, 20)).toBe(30)
    expect(rangeSpan(0, 360)).toBe(360)
    expect(rangeMid(350, 20)).toBe(5)
    expect(rangeMid(230, 260)).toBe(245)
  })

  it('範圍標籤', () => {
    expect(formatRange(250, 260)).toBe('射手 10°～20°')
    expect(formatRange(230, 260)).toBe('天蠍 20°～射手 20°')
    expect(formatRange(350, 20)).toBe('雙魚 20°～牡羊 20°')
    expect(formatRange(0, 30)).toBe('牡羊 0°～30°')
    expect(formatRange(0, 90)).toBe('牡羊 0°～雙子 30°')
    expect(formatRange(270, 360)).toBe('摩羯 0°～雙魚 30°')
  })
})

describe('輪盤座標', () => {
  it('0° 在左、90° 在下（逆時針）', () => {
    const left = wheelPoint(0, 100, 200, 200)
    expect(left.x).toBeCloseTo(100)
    expect(left.y).toBeCloseTo(200)
    const bottom = wheelPoint(90, 100, 200, 200)
    expect(bottom.x).toBeCloseTo(200)
    expect(bottom.y).toBeCloseTo(300)
  })

  it('扇區超過 180° 時用大弧', () => {
    expect(ringSector(0, 90, 100, 80, 0, 0)).toContain('A100 100 0 0 0')
    expect(ringSector(0, 270, 100, 80, 0, 0)).toContain('A100 100 0 1 0')
  })
})

describe('太陽黃經（Meeus 低精度）', () => {
  // 2026 年的春分、夏至、冬至（UTC），誤差 0.1° 以內（太陽一小時走約 0.04°）
  it.each([
    ['2026-03-20T14:46:00Z', 0],
    ['2026-06-21T08:24:00Z', 90],
    ['2026-12-21T20:50:00Z', 270],
  ])('%s → %d°', (iso, expected) => {
    expect(angleDiff(sunLongitude(new Date(iso)), expected)).toBeLessThan(0.1)
  })
})

describe('本命旬（台北中午）', () => {
  it.each([
    ['2026-12-04', 25], // 射手座第二旬：權杖九（附錄 B：12/2～12/11）
    ['1990-06-26', 9], // 巨蟹座第一旬：聖杯二（6/21～7/1）
    ['2001-01-25', 30], // 水瓶座第一旬：寶劍五（1/20～1/29）
    ['1985-04-25', 3], // 金牛座第一旬：圓盤五（4/20～4/29）
  ])('%s → 第 %d 旬', (date, decan) => {
    expect(birthDecanOf(date)?.decan).toBe(decan)
    expect(birthDecanOf(date)?.neighbor).toBeNull()
  })

  it('交界日標出另一旬', () => {
    // 2026-03-20 台北中午：太陽在雙魚座 29.9° 左右，下一旬是牡羊第一旬
    const result = birthDecanOf('2026-03-20')
    expect(result?.decan).toBe(35)
    expect(result?.neighbor).toBe(0)
  })

  it('請求欄位：交界日才帶 birthDecanAlt', () => {
    expect(birthDecanPayload('2026-12-04')).toEqual({ birthDecan: 25 })
    expect(birthDecanPayload('2026-03-20')).toEqual({ birthDecan: 35, birthDecanAlt: 0 })
    expect(birthDecanPayload('')).toEqual({})
  })

  it('不合法的日期回傳 null', () => {
    expect(birthDecanOf('')).toBeNull()
    expect(birthDecanOf('2026-02-30')).toBeNull()
    expect(birthDecanOf('2026/12/04')).toBeNull()
  })
})
