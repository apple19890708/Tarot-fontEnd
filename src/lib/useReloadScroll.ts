// 重新整理後回到原本捲到的位置（2026-12-05，使用者回報學習手冊「重新整理後都會回到該章節第一頁」）。
// 瀏覽器自己的捲動還原在這種頁面沒用：元件掛載時會先 scrollTo(0)，內容又是非同步載入的，
// 瀏覽器還原的當下頁面還沒那麼高。改成自己記在 sessionStorage（分頁關掉就清），只在「重新整理」時還原，
// 從別頁點進來照樣從頂端開始。
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'

const STORAGE_KEY = 'reload-scroll'
// 內容載完後再補一次：圖片、非同步元件可能還在長高
const SETTLE_MS = 400
const SAVE_MS = 200

export interface SavedScroll {
  key: string
  y: number
}

/** 讀出存的位置；格式不對或不是這一頁的回 null */
export function savedScrollFor(raw: string | null, key: string): number | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<SavedScroll>
    return value.key === key && typeof value.y === 'number' && value.y > 0 ? value.y : null
  } catch {
    return null
  }
}

// 「這次是重新整理」是整份網頁的狀態，之後在站內換頁回來也還是 reload；
// 只認網頁載入後的第一次掛載，而且重新整理時的網址就是這一頁（在別頁重新整理、之後才點進來的不算）
let reloadConsumed = false
function reloadedAt(key: string) {
  if (reloadConsumed) return false
  reloadConsumed = true
  const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  if (entry?.type !== 'reload') return false
  try {
    return decodeURI(new URL(entry.name).pathname).endsWith(key)
  } catch {
    return false
  }
}

/**
 * @param key 這一頁的識別（例如路徑），換頁時跟著變
 * @param options.ready 內容載完了沒（載完才還原）
 * @param options.enabled 這種版面要不要記（例如書本翻頁模式不靠捲動，就不記）
 */
export function useReloadScroll(key: () => string, options: { ready: () => boolean; enabled: () => boolean }) {
  let pending = reloadedAt(key()) ? savedScrollFor(sessionStorage.getItem(STORAGE_KEY), key()) : null
  // 使用者自己動了就不再拉回去
  const cancel = () => (pending = null)

  // 用計時器節流（不用 requestAnimationFrame：分頁在背景時它不會跑）；離開頁面（pagehide）時再存一次
  let timer = 0
  const save = () => {
    window.clearTimeout(timer)
    timer = 0
    if (!options.enabled() || pending !== null) return
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ key: key(), y: Math.round(window.scrollY) } satisfies SavedScroll))
  }
  const onScroll = () => {
    if (!timer) timer = window.setTimeout(save, SAVE_MS)
  }

  async function restore() {
    const y = pending
    if (y === null || !options.enabled()) return void (pending = null)
    await nextTick()
    window.scrollTo({ top: y })
    window.setTimeout(() => {
      if (pending !== null) window.scrollTo({ top: pending })
      pending = null
    }, SETTLE_MS)
  }

  const stop = watch(
    () => [options.ready(), key()] as const,
    ([ready], old) => {
      // 換頁了：不是重新整理進來的那一頁，不還原
      if (old && old[1] !== key()) pending = null
      if (ready && pending !== null) void restore()
    },
    { flush: 'post', immediate: true },
  )

  const interactions = ['wheel', 'touchstart', 'keydown'] as const
  onMounted(() => {
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', save)
    for (const name of interactions) window.addEventListener(name, cancel, { passive: true })
  })
  onBeforeUnmount(() => {
    stop()
    window.clearTimeout(timer)
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('pagehide', save)
    for (const name of interactions) window.removeEventListener(name, cancel)
  })
}
