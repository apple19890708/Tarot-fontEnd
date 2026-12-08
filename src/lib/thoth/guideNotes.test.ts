import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'

// 登入狀態換成可以手動切的 ref；後端呼叫換成假的
const auth = vi.hoisted(() => ({ loggedIn: null as unknown as { value: boolean } }))
vi.mock('../auth', async () => {
  const { ref: vueRef } = await import('vue')
  auth.loggedIn = vueRef(false)
  return { isLoggedIn: auth.loggedIn }
})
const fetchGuideNotes = vi.fn()
vi.mock('../api', () => ({
  fetchGuideNotes: () => fetchGuideNotes(),
  createGuideNote: vi.fn(),
  updateGuideNote: vi.fn(),
  deleteGuideNote: vi.fn(),
}))

const { useGuideNotes } = await import('./guideNotes')

const note = (id: string) => ({ id, chapter: 'start', kind: 'highlight', quote: '字', prefix: '', suffix: '', note: '', color: 'yellow', label: '' })
const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

describe('學習手冊筆記的登入監看', () => {
  it('第一個用到的元件卸載後，登入、登出照樣重載與清空；再掛載也不會多一個監看', async () => {
    // 第一次掛載（學習手冊頁）時是訪客：不載
    const page = effectScope()
    const first = page.run(() => useGuideNotes())!
    await flush()
    expect(fetchGuideNotes).not.toHaveBeenCalled()
    expect(first.status.value).toBe('idle')

    // 卸載（離開學習手冊去登入頁）
    page.stop()

    // 在登入頁登入：要載這個人的筆記
    fetchGuideNotes.mockResolvedValueOnce({ notes: [note('a')] })
    auth.loggedIn.value = true
    await flush()
    expect(fetchGuideNotes).toHaveBeenCalledTimes(1)
    expect(first.notes.value.map((item) => item.id)).toEqual(['a'])
    expect(first.status.value).toBe('ready')

    // 再掛載（回到學習手冊）：共用同一份，不重載
    const again = effectScope()
    const second = again.run(() => useGuideNotes())!
    await flush()
    expect(second.notes.value.map((item) => item.id)).toEqual(['a'])
    expect(fetchGuideNotes).toHaveBeenCalledTimes(1)
    again.stop()

    // 卸載後登出：上一個人的重點要清掉
    auth.loggedIn.value = false
    await flush()
    expect(second.notes.value).toEqual([])
    expect(second.status.value).toBe('idle')

    // 換一個人登入：只載一次（監看只有一個）
    fetchGuideNotes.mockResolvedValueOnce({ notes: [note('b')] })
    auth.loggedIn.value = true
    await flush()
    expect(fetchGuideNotes).toHaveBeenCalledTimes(2)
    expect(second.notes.value.map((item) => item.id)).toEqual(['b'])
  })

  it('登出時還在載的回應不會蓋回清單', async () => {
    let resolve!: (value: unknown) => void
    fetchGuideNotes.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const { notes, load } = useGuideNotes()
    void load()
    auth.loggedIn.value = false
    await flush()
    resolve({ notes: [note('late')] })
    await flush()
    expect(notes.value).toEqual([])
  })
})
