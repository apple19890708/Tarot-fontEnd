// 托特塔羅（v30）：牌庫、牌陣、今日星空、抽牌、紀錄（階段 7）、AI 解讀（階段 8）
import type {
  ThothCardsResponse,
  ThothNarrateRequest,
  ThothNarrationCheck,
  ThothNarrationEvent,
  ThothReadingDetail,
  ThothReadingRequest,
  ThothReadingResponse,
  ThothReadingsResponse,
  ThothSaveRequest,
  ThothSaveResponse,
  ThothSky,
  ThothSpreadsResponse,
} from '../../types'
import { alignSkyTime } from '../thoth/sky'

import { postStream, request } from './client'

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

// ---- 托特紀錄（階段 7，計畫書 3-16）：只看得到、動得到自己的；別人的、不存在的一律 404，資料庫沒連上 503 ----
export function saveThothReading(payload: ThothSaveRequest) {
  return request<ThothSaveResponse>('/api/thoth/readings', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// 新到舊；pageSize 最多 50
export function fetchThothReadings(params: { page?: number; pageSize?: number } = {}) {
  const query = new URLSearchParams()
  if (params.page) query.set('page', String(params.page))
  if (params.pageSize) query.set('pageSize', String(params.pageSize))
  const suffix = query.toString() ? `?${query}` : ''
  return request<ThothReadingsResponse>(`/api/thoth/readings${suffix}`)
}

// 存下的資料重算不了（牌陣改版後張數不符）時 409
export function fetchThothReadingDetail(id: string) {
  return request<ThothReadingDetail>(`/api/thoth/readings/${encodeURIComponent(id)}`)
}

// 連同這筆的日記一起刪
export function deleteThothReading(id: string) {
  return request<{ deleted: boolean }>(`/api/thoth/readings/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

// AI 解讀（3-17）：要 AI 權限。NDJSON 串流，和雷諾曼的 streamLenormandNarration 同一套
// （不走 request()，Authorization 自己帶；心跳判斷斷線在 ndjsonEvents）。
// 開始前的錯誤（沒權限 403、另一個解讀在跑 409、今天次數用完 429…）丟出後端給的訊息
export async function streamThothNarration(
  payload: ThothNarrateRequest,
  options: { signal: AbortSignal; onDelta: (text: string) => void },
): Promise<{ model: string; saved: boolean | null; checks: ThothNarrationCheck[] }> {
  const done = await postStream<ThothNarrationEvent>('/api/thoth/readings/narrate', payload, {
    signal: options.signal,
    label: 'AI 解讀',
    unauthorizedMessage: '請先登入後再使用 AI 解讀。',
    onEvent: (event) => options.onDelta(event.text),
  })
  return { model: done.model, saved: done.saved ?? null, checks: done.checks ?? [] }
}
