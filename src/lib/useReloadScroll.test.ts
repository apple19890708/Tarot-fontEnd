import { describe, expect, it } from 'vitest'

import { savedScrollFor } from './useReloadScroll'

describe('重新整理後的捲動位置', () => {
  it('同一頁才還原', () => {
    const raw = JSON.stringify({ key: '/thoth/guide/cards', y: 6000 })
    expect(savedScrollFor(raw, '/thoth/guide/cards')).toBe(6000)
    expect(savedScrollFor(raw, '/thoth/guide/tree')).toBeNull()
  })

  it('沒存、格式壞掉、在頂端都不還原', () => {
    expect(savedScrollFor(null, '/a')).toBeNull()
    expect(savedScrollFor('{壞掉', '/a')).toBeNull()
    expect(savedScrollFor(JSON.stringify({ key: '/a', y: 0 }), '/a')).toBeNull()
    expect(savedScrollFor(JSON.stringify({ key: '/a', y: '10' }), '/a')).toBeNull()
  })
})
