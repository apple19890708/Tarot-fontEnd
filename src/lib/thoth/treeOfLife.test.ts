import { describe, expect, it } from 'vitest'

import { SEPHIROT, TREE_PATHS, treeLayout } from './treeOfLife'

describe('生命之樹的圖形', () => {
  it('10 個質點、22 條路徑，路徑編號 11～32 各一次', () => {
    expect(SEPHIROT.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(TREE_PATHS.map((p) => p.number)).toEqual(Array.from({ length: 22 }, (_, i) => i + 11))
  })

  it('每條路徑連接兩個不同的質點，沒有重複的連線', () => {
    const pairs = new Set<string>()
    for (const p of TREE_PATHS) {
      expect(p.from).not.toBe(p.to)
      expect(SEPHIROT.some((s) => s.number === p.from)).toBe(true)
      expect(SEPHIROT.some((s) => s.number === p.to)).toBe(true)
      pairs.add(`${Math.min(p.from, p.to)}-${Math.max(p.from, p.to)}`)
    }
    expect(pairs.size).toBe(22)
  })

  it('托特的皇帝與星星：第 15 路徑是 2–6、第 28 路徑是 7–9（附錄 A）', () => {
    expect(TREE_PATHS.find((p) => p.number === 15)).toMatchObject({ from: 2, to: 6 })
    expect(TREE_PATHS.find((p) => p.number === 28)).toMatchObject({ from: 7, to: 9 })
  })

  it('三柱：慈悲柱在右（2、4、7），嚴厲柱在左（3、5、8）', () => {
    const right = SEPHIROT.filter((s) => s.x === 1).map((s) => s.number)
    const left = SEPHIROT.filter((s) => s.x === -1).map((s) => s.number)
    expect(right).toEqual([2, 4, 7])
    expect(left).toEqual([3, 5, 8])
  })

  it('換算座標：由上往下', () => {
    const layout = treeLayout({ centerX: 100, top: 20, xUnit: 50, yUnit: 30 })
    expect(layout.point(1)).toEqual({ x: 100, y: 20 })
    expect(layout.point(2)).toEqual({ x: 150, y: 50 })
    expect(layout.point(10)).toEqual({ x: 100, y: 260 })
    expect(layout.paths).toHaveLength(22)
  })
})
