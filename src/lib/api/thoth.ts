// 托特塔羅（v30）：牌庫、牌陣、今日星空、抽牌。紀錄、AI 解讀在後端階段 7、8 定案後補上
import type { ThothCardsResponse, ThothReadingRequest, ThothReadingResponse, ThothSky, ThothSpreadsResponse } from '../../types'
import { alignSkyTime } from '../thoth/sky'

import { request } from './client'

// ===== 托特（v30，計畫書 3-13）=====
// 整組 /api/thoth 只要登入（D2），未登入或停用帳號 401。

// 78 張牌與對照資料（約 88KB gzip）。內容是靜態的，載過一次就留著（選牌器、結果頁、對應卡片共用）；
// 失敗時不留，下次再試
let thothCardsCache: Promise<ThothCardsResponse> | null = null
export function fetchThothCards() {
  if (!thothCardsCache) {
    thothCardsCache = request<ThothCardsResponse>('/api/thoth/cards').catch((error) => {
      thothCardsCache = null
      throw error
    })
  }
  return thothCardsCache
}

export function fetchThothSpreads() {
  return request<ThothSpreadsResponse>('/api/thoth/spreads')
}

// 今日星空（3-14）：省略 at 就是現在（後端快取 5 分鐘）；要查別的時間會先對齊到 10 分鐘，瀏覽器快取才用得上
export function fetchThothSky(at?: Date) {
  const suffix = at ? `?at=${encodeURIComponent(alignSkyTime(at))}` : ''
  return request<ThothSky>(`/api/thoth/sky${suffix}`)
}

// 後端洗牌抽牌（3-15）：分析、今日星空都由後端算；錯誤一律 400 { message }（request 會把訊息帶出來）
export function drawThothReading(payload: ThothReadingRequest) {
  return request<ThothReadingResponse>('/api/thoth/readings/draw', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// 扇形挑牌或輸入實體牌：cards 是牌號 0～77，依位置順序
export function createThothManualReading(payload: ThothReadingRequest & { cards: number[] }) {
  return request<ThothReadingResponse>('/api/thoth/readings/manual', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
