// 雷諾曼 AI 解讀的狀態（v27 階段 7，計畫書 3-14）：占卜頁與雷諾曼紀錄頁共用。
// 串流、停止、存回的狀態在共用的 useDeckNarration（v30 托特也用），這裡只決定送什麼
import type { Ref } from 'vue'

import { streamLenormandNarration } from './api'
import { useDeckNarration, type NarrationResult } from './useDeckNarration'
import type { LenormandDomain, LenormandReadingResponse } from '../types'

export type { NarrationResult } from './useDeckNarration'

export function useLenormandNarration(options: {
  reading: Readonly<Ref<LenormandReadingResponse | null>>
  // 已保存的紀錄 id；還沒保存是空字串
  readingId: Readonly<Ref<string>>
  // 紀錄頁：照紀錄存下的問題類型送（null＝存的時候沒指定）。後端要牌陣、牌號、代表牌、問題類型都和紀錄一致才會存回（3-14）。
  // 沒給（占卜頁）就用「使用者自己選的才送」的規則，和保存時一致
  recordDomain?: Readonly<Ref<LenormandDomain | null | undefined>>
  // 完整寫完時（不含停止、失敗）
  onDone?: (result: NarrationResult) => void
}) {
  // 送給後端的問題類型：紀錄頁照紀錄存的；占卜頁只送使用者自己選的，由問題文字判斷的讓後端重新判斷（和保存一樣）
  function domainOf(current: LenormandReadingResponse) {
    const recorded = options.recordDomain?.value
    if (recorded !== undefined) return recorded ?? undefined
    return current.analysis.domain.source === 'selected' ? (current.analysis.domain.key ?? undefined) : undefined
  }

  return useDeckNarration({
    reading: options.reading,
    readingId: options.readingId,
    onDone: options.onDone,
    stream: streamLenormandNarration,
    payload: (current, readingId) => ({
      question: current.question,
      spreadKey: current.spread.key,
      domain: domainOf(current),
      significator: current.significator ?? undefined,
      cards: current.cards.map((entry) => entry.card.id),
      readingId: readingId || undefined,
    }),
  })
}
