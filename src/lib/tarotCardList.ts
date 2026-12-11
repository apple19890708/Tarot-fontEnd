// 偉特塔羅的全牌清單（/api/cards），同一頁只抓一次：追問的「自己抽牌」（FollowUpFanDraw）與「選已抽的牌」（FollowUpInputDraw）共用。
// 失敗時不記住，下次呼叫重新抓
import { fetchCards } from './api'
import type { CardSummary } from '../types'

let cached: Promise<CardSummary[]> | null = null

export function loadTarotCards(): Promise<CardSummary[]> {
  cached ??= fetchCards().catch((error: unknown) => {
    cached = null
    throw error
  })
  return cached
}
