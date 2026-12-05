import { describe, expect, it } from 'vitest'

import { stripAngles } from './pageFlip'

const total = (angles: number[]) => angles.reduce((sum, angle) => sum + angle, 0)

describe('翻頁紙的彎曲', () => {
  it('開始時攤平在原處，結束時整張攤平翻到另一側', () => {
    expect(stripAngles(0).every((angle) => angle === 0)).toBe(true)
    const end = stripAngles(1)
    expect(end[0]).toBeCloseTo(180)
    for (const angle of end.slice(1)) expect(angle).toBeCloseTo(0)
  })

  it('翻到一半時紙是彎的（外緣比根部多轉），而且外緣不會轉過 180 度', () => {
    for (let f = 0; f <= 40; f += 1) {
      const angles = stripAngles(f / 40)
      expect(total(angles)).toBeLessThanOrEqual(180 + 1e-9)
      for (const angle of angles) expect(angle).toBeGreaterThanOrEqual(0)
    }
    const middle = stripAngles(0.5)
    expect(total(middle) - middle[0]!).toBeGreaterThan(30)
  })
})
