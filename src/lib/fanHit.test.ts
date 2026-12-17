import { describe, expect, it } from 'vitest'

import { fanCardLift, fanIndexAt, fanIndexByAngle, isOnFanCard, type FanGeometry } from './fanHit'

// 手機上切三落：26 張攤在 116 度裡，牌寬 38、相鄰兩張差約 4.6 度
const COUNT = 26
const fan: FanGeometry = {
  radius: 186,
  cardWidth: 38,
  cardHeight: 65,
  angles: Array.from({ length: COUNT }, (_, i) => -58 + (116 / (COUNT - 1)) * i),
}

// 第 position 張牌自己的座標系（原點在牌的中心，含抬起與讓位）→ 扇形座標
function pointOn(position: number, raised: number | null, u: number, v: number) {
  const rad = ((fan.angles[position] ?? 0) * Math.PI) / 180
  const lift = fanCardLift(position, raised)
  const x = u + lift.x
  const y = v - fan.radius + fan.cardHeight / 2 + lift.y
  return { x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) }
}

// 在整個扇形上每 2px 取一點，收集「最上層是第 position 張」的點
function visiblePoints(position: number, raised: number | null) {
  const points: { x: number; y: number }[] = []
  for (let x = -240; x <= 240; x += 2) {
    for (let y = -240; y <= 0; y += 2) {
      if (!isOnFanCard(x, y, position, raised, fan)) continue
      if (raised !== null && raised !== position && isOnFanCard(x, y, raised, raised, fan)) continue
      let covered = false
      for (let above = position + 1; above < COUNT && raised !== position; above += 1) {
        if (isOnFanCard(x, y, above, raised, fan)) covered = true
      }
      if (!covered) points.push({ x, y })
    }
  }
  return points
}

describe('fanIndexAt', () => {
  it.each([0, 3, 12, 13, 22, 25])('第 %i 張抬起後，整張牌面（含凸出扇形的上半部）都算它', (raised) => {
    for (const [u, v] of [[0, 0], [0, -34], [0, 34], [-20, -34], [20, 34]] as const) {
      const p = pointOn(raised, raised, u, v)
      expect(fanIndexAt(p.x, p.y, raised, fan)).toBe(raised)
    }
  })

  it.each([0, 3, 12, 13, 22, 25])('第 %i 張抬起後，點在看得到鄰牌的地方算鄰牌', (raised) => {
    let checked = 0
    for (let other = Math.max(0, raised - 4); other <= Math.min(COUNT - 1, raised + 4); other += 1) {
      if (other === raised) continue
      for (const p of visiblePoints(other, raised)) {
        expect(fanIndexAt(p.x, p.y, raised, fan)).toBe(other)
        checked += 1
      }
    }
    expect(checked).toBeGreaterThan(100)
  })

  it('斜的牌不用外接矩形：外接矩形的角落不算點到它', () => {
    // 最左邊那張斜 58 度；外接矩形左上角離牌面很遠，原本會被當成點在它身上
    const raised = 0
    const corners = [[-21, -36], [21, -36], [-21, 36], [21, 36]].map(([u, v]) => pointOn(raised, raised, u ?? 0, v ?? 0))
    const left = Math.min(...corners.map((c) => c.x))
    const top = Math.min(...corners.map((c) => c.y))
    expect(isOnFanCard(left + 2, top + 2, raised, raised, fan)).toBe(false)
    expect(isOnFanCard(0, -fan.radius + 30, raised, raised, fan)).toBe(false)
  })

  it('抬起的牌頂端外面一點點（那裡沒有別的牌）也算它，再遠就是空白處', () => {
    for (const raised of [0, 13, 25]) {
      const near = pointOn(raised, raised, 0, -36.4 - 8)
      expect(fanIndexAt(near.x, near.y, raised, fan)).toBe(raised)
      const far = pointOn(raised, raised, 0, -36.4 - 20)
      expect(fanIndexAt(far.x, far.y, raised, fan)).toBeNull()
    }
  })

  it('沒有牌抬起時，點露出來的那一條算那一張', () => {
    for (let position = 0; position < COUNT; position += 1) {
      const p = pointOn(position, null, -fan.cardWidth / 2 + 5, 0)
      expect(fanIndexAt(p.x, p.y, null, fan)).toBe(position)
    }
  })

  it('牌堆的空白處不算任何牌', () => {
    expect(fanIndexAt(0, 0, null, fan)).toBeNull()
    expect(fanIndexAt(0, -400, 12, fan)).toBeNull()
    expect(fanIndexAt(230, -10, 3, fan)).toBeNull()
  })
})

describe('fanIndexByAngle', () => {
  it('由左到右連續對應，不受抬起影響', () => {
    const seen: number[] = []
    for (let deg = -64; deg <= 64; deg += 0.5) {
      const rad = (deg * Math.PI) / 180
      const index = fanIndexByAngle(Math.sin(rad) * 160, -Math.cos(rad) * 160, fan)
      if (index !== null && index !== seen[seen.length - 1]) seen.push(index)
    }
    expect(seen).toEqual(Array.from({ length: COUNT }, (_, i) => i))
  })

  it('只有一張、沒有牌', () => {
    expect(fanIndexByAngle(0, -160, { ...fan, angles: [0] })).toBe(0)
    expect(fanIndexByAngle(0, -160, { ...fan, angles: [] })).toBeNull()
  })
})
