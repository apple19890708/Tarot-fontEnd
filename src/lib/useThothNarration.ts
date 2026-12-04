// 托特 AI 解讀的狀態（v30 階段 8，計畫書 3-17）：占卜頁與托特紀錄頁共用。
// 串流、停止、存回的狀態在共用的 useDeckNarration（和雷諾曼同一套），這裡只決定送什麼：
// - at 原樣送回畫面上那次的抽牌時間：AI 讀的星空就是畫面上那片，紀錄存回時後端也用它比對
// - 問題類型只送「使用者自己選的」（analysis.question.source 是 selected）：
//   占卜頁和保存時的規則一致；紀錄頁的詳情由存下的類型重算，存了類型就是 selected、沒存就是由問題判斷，送出去也和紀錄一致
// - 本命旬照這次結果用的（birth），和保存時一樣
import type { Ref } from 'vue'

import { streamThothNarration } from './api'
import { useDeckNarration, type NarrationResult } from './useDeckNarration'
import type { ThothReadingResponse } from '../types'

export function useThothNarration(options: {
  reading: Readonly<Ref<ThothReadingResponse | null>>
  // 已保存的紀錄 id；還沒保存是空字串
  readingId: Readonly<Ref<string>>
  // 完整寫完時（不含停止、失敗）
  onDone?: (result: NarrationResult) => void
}) {
  return useDeckNarration({
    reading: options.reading,
    readingId: options.readingId,
    onDone: options.onDone,
    stream: streamThothNarration,
    payload: (current, readingId) => ({
      question: current.question,
      spreadKey: current.spread.key,
      domain: current.analysis.question.source === 'selected' ? (current.domain ?? undefined) : undefined,
      birthDecan: current.birth?.decan,
      birthDecanAlt: current.birth?.alt ?? undefined,
      cards: current.cards.map((entry) => entry.card.id),
      at: current.at,
      readingId: readingId || undefined,
    }),
  })
}
