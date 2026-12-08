// 書本式的左右翻頁（v31 學習手冊，2026-12-04 使用者要求「寬版、同時顯示兩頁，像書一樣左右翻」）。
// 作法：內容放在固定高度的兩欄容器（CSS 多欄、column-fill: auto），超出的欄位往右排；
// 外框 overflow hidden，一次看兩欄（一個跨頁），翻頁就是把內容往左移一個跨頁的寬度（容器寬＋欄距）。
// 只在寬螢幕用；手機維持一般的上下捲動。
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'

// 1280px 以上：一頁約 460px 寬，表格放得下；再窄的（1024）一頁只剩 330px，表格會擠出頁面
export const BOOK_QUERY = '(min-width: 80rem)'

/** 跨頁數：內容總寬（含最後一欄）÷ 一個跨頁的寬度，至少 1 */
export function spreadCountOf(scrollWidth: number, clientWidth: number, gap: number) {
  if (clientWidth <= 0) return 1
  return Math.max(1, Math.ceil((scrollWidth + gap) / (clientWidth + gap)))
}

/** 跨頁內的頁碼（從 1 起）：第 n 個跨頁是第 2n+1、2n+2 頁；最後一頁超過總頁數時只顯示一頁 */
export function spreadPageLabel(spread: number, pageCount: number) {
  const left = spread * 2 + 1
  const right = Math.min(left + 1, pageCount)
  return right > left ? `${left}–${right}` : String(left)
}

/** 網址的 ?page=N（跨頁左邊那頁的頁碼，從 1 起）→ 第幾個跨頁；不是正整數就回 null */
export function spreadOfPageQuery(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const page = Number(value)
  return page >= 1 ? Math.floor((page - 1) / 2) : null
}

/** 第幾個跨頁 → 網址的 ?page=N；第一個跨頁不寫（網址保持乾淨） */
export function pageQueryOf(spread: number): string | undefined {
  return spread > 0 ? String(spread * 2 + 1) : undefined
}

export function useBookPages(viewport: Ref<HTMLElement | null>, flow: Ref<HTMLElement | null>) {
  const enabled = ref(typeof window !== 'undefined' && window.matchMedia(BOOK_QUERY).matches)
  const spread = ref(0)
  const spreadCount = ref(1)
  const pageCount = ref(2)
  // 量好頁數後要停的跨頁：從下一章往回翻是 'last'，重新整理（網址帶 ?page=N）是那個跨頁。
  // 內容還在載入時頁數會偏少，跨頁會先被壓低；每次量完都再套一次，直到使用者自己翻頁（settle）或跳到別處（goTo）
  let pending: number | 'last' | null = null

  function gapOf(el: HTMLElement) {
    return Number.parseFloat(getComputedStyle(el).columnGap) || 0
  }

  function measure() {
    const el = flow.value
    if (!enabled.value || !el) return
    const gap = gapOf(el)
    spreadCount.value = spreadCountOf(el.scrollWidth, el.clientWidth, gap)
    // 一欄＝一頁：最後一個跨頁的右頁可能是空的
    const columnWidth = (el.clientWidth - gap) / 2
    pageCount.value = Math.max(1, Math.round((el.scrollWidth + gap) / (columnWidth + gap)))
    if (pending === 'last') spread.value = spreadCount.value - 1
    else if (pending !== null) spread.value = pending
    spread.value = Math.min(spread.value, spreadCount.value - 1)
  }

  /** last：停在最後一個跨頁；hold：內容載完前一直維持在 index（重新整理後回到原本那頁） */
  function goTo(index: number, options: { last?: boolean; hold?: boolean } = {}) {
    pending = options.last ? 'last' : options.hold ? Math.max(0, index) : null
    spread.value = Math.max(0, index)
    measure()
  }
  /** 停止「停在指定的跨頁」：使用者自己翻頁後就不再跳 */
  const settle = () => (pending = null)
  /** 還在等內容載完、要停到指定的跨頁 */
  const holding = () => pending !== null

  // 內容高度會變（速查表與示範載入、切換示範分頁、展開對應卡片），每一段都觀察
  let resizeObserver: ResizeObserver | null = null
  function observe() {
    resizeObserver?.disconnect()
    const el = flow.value
    if (!enabled.value || !el || typeof ResizeObserver === 'undefined') return
    resizeObserver = new ResizeObserver(() => measure())
    resizeObserver.observe(el)
    for (const child of Array.from(el.children)) resizeObserver.observe(child)
  }

  // Tab 鍵把焦點移到別的跨頁時：外框會被瀏覽器捲開（overflow hidden 也會），改成翻到那一頁
  function onFocusIn(event: FocusEvent) {
    const box = viewport.value
    const el = flow.value
    const target = event.target as HTMLElement | null
    if (!enabled.value || !box || !el || !target) return
    box.scrollLeft = 0
    const step = el.clientWidth + gapOf(el)
    const offset = target.getBoundingClientRect().left - box.getBoundingClientRect().left
    const shift = Math.floor(offset / step)
    if (shift !== 0) goTo(spread.value + shift)
  }
  const onScroll = () => {
    if (viewport.value) viewport.value.scrollLeft = 0
  }

  let query: MediaQueryList | null = null
  const onQueryChange = (event: MediaQueryListEvent) => {
    enabled.value = event.matches
    spread.value = 0
  }

  onMounted(() => {
    query = window.matchMedia(BOOK_QUERY)
    query.addEventListener('change', onQueryChange)
  })
  onBeforeUnmount(() => {
    query?.removeEventListener('change', onQueryChange)
    resizeObserver?.disconnect()
  })

  watch(
    viewport,
    (box, old) => {
      old?.removeEventListener('focusin', onFocusIn)
      old?.removeEventListener('scroll', onScroll)
      box?.addEventListener('focusin', onFocusIn)
      box?.addEventListener('scroll', onScroll)
    },
    { flush: 'post' },
  )

  return { enabled, spread, spreadCount, pageCount, measure, observe, goTo, settle, holding }
}

/**
 * 翻頁轉場用的畫面複本，只含目前跨頁看得到的那幾段（pageFlip 會再複製 21 份）。
 * 整章複製的話，長章節（第 2 章逐張說明約 97 頁）每份都要重排整章，翻頁前會卡上約 2 秒。
 *
 * 書頁是 CSS 多欄，看得到的第一段如果是從前面的欄接過來的，它在「起始那一欄」的位置決定了後面怎麼分欄。
 * 所以複本＝空白墊位（高度＝第一段在起始那一欄的位置）＋看得到的幾段，整排位移到起始那一欄原本的位置。
 * 段落的上邊界可能和墊位合併（例如小節標題的 margin），所以先放進 host 量一次，再把差距補回墊位。
 *
 * @param host 和書頁一樣大的容器（翻頁轉場的那一層），只拿來量，量完就拿掉
 */
export function spreadSnapshot(viewport: HTMLElement, flow: HTMLElement, host: HTMLElement): HTMLElement {
  const whole = () => viewport.cloneNode(true) as HTMLElement
  const box = viewport.getBoundingClientRect()
  const children = Array.from(flow.children) as HTMLElement[]
  const visible = (el: HTMLElement) => Array.from(el.getClientRects()).some((r) => r.width > 0 && r.right > box.left && r.left < box.right)
  const first = children.findIndex(visible)
  if (first < 0) return whole()
  let last = first
  for (let i = first + 1; i < children.length; i += 1) if (visible(children[i]!)) last = i
  // 多欄裡被切開的段落，每一欄各有一個框；第一個框就是它開始的那一欄
  const start = children[first]!.getClientRects()[0]
  if (!start) return whole()

  const gap = Number.parseFloat(getComputedStyle(flow).columnGap) || 0
  const columnWidth = (flow.clientWidth - gap) / 2
  const flowRect = flow.getBoundingClientRect()
  const column = Math.round((start.left - flowRect.left) / (columnWidth + gap))
  const top = start.top - flowRect.top
  const paddingLeft = Number.parseFloat(getComputedStyle(viewport).paddingLeft) || 0
  // 起始那一欄在畫面上的位置，換算成複本整排要位移多少（flowRect 已含目前跨頁的位移）
  const shift = flowRect.left + column * (columnWidth + gap) - (box.left + paddingLeft)

  const shell = viewport.cloneNode(false) as HTMLElement
  const flowCopy = flow.cloneNode(false) as HTMLElement
  flowCopy.style.transform = `translateX(${shift}px)`
  const spacer = document.createElement('div')
  spacer.style.height = `${top}px`
  // 原本第一段就接在同一欄的前文後面，中間沒有換欄：墊位後面也不准換欄。
  // 否則整塊不切開（break-inside: avoid）又放不下的案例圖，在複本裡會被推到下一欄（原本是前一段的標題不准斷在後面，才留在原處）
  spacer.style.breakAfter = 'avoid'
  const copies = children.slice(first, last + 1).map((el) => el.cloneNode(true) as HTMLElement)
  flowCopy.append(spacer, ...copies)
  shell.append(flowCopy)

  shell.style.visibility = 'hidden'
  host.append(shell)
  const copyStart = copies[0]!.getClientRects()[0]
  if (copyStart) {
    const drift = copyStart.top - flowCopy.getBoundingClientRect().top - top
    // 只修 margin 合併造成的小差距（標題的上邊界最多 2rem）；差很多代表排法不同，修了反而更糟
    if (Math.abs(drift) > 0.5 && Math.abs(drift) <= 48) {
      const height = top - drift
      // 墊位不能是負的高度：改用負的下邊界抵掉合併進來的 margin
      if (height >= 0) spacer.style.height = `${height}px`
      else {
        spacer.style.height = '0'
        spacer.style.marginBottom = `${height}px`
      }
    }
  }
  shell.remove()
  shell.style.visibility = ''
  return shell
}
