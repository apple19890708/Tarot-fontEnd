// 托特塔羅（v30）：牌庫、牌陣、今日星空、抽牌、紀錄（階段 7）、AI 解讀（階段 8）
import type {
  GuideNote,
  GuideNoteCreate,
  GuideNotePatch,
  ThothCardsResponse,
  ThothGuideReadingsResponse,
  ThothGuideResponse,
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

// 學習手冊（v31）：公開、不用登入，內容固定（約 23KB gzip），載過一次就留著；失敗時不留，下次再試
// 手冊資料的版本：後端手冊資料的欄位有增加時加 1，讓瀏覽器丟掉舊的快取
// （2：加了案例練習 cases。後端以前設一天的瀏覽器快取，不換網址的話舊資料會留到隔天）
const GUIDE_DATA_VERSION = 3
let thothGuideCache: Promise<ThothGuideResponse> | null = null
export function fetchThothGuide() {
  if (!thothGuideCache) {
    thothGuideCache = request<ThothGuideResponse>(`/api/thoth/guide?v=${GUIDE_DATA_VERSION}`).catch((error) => {
      thothGuideCache = null
      throw error
    })
  }
  return thothGuideCache
}

// 學習手冊「AI 解讀案例集」（v31，2026-12-08）：公開，只在讀到那一章時才抓；內容固定，載過一次就留著，失敗時不留
// 版本：後端案例內容改版時加 1（後端快取 5 分鐘＋ETag）
const GUIDE_READINGS_VERSION = 1
let thothGuideReadingsCache: Promise<ThothGuideReadingsResponse> | null = null
export function fetchThothGuideReadings() {
  if (!thothGuideReadingsCache) {
    thothGuideReadingsCache = request<ThothGuideReadingsResponse>(`/api/thoth/guide/readings?v=${GUIDE_READINGS_VERSION}`).catch((error) => {
      thothGuideReadingsCache = null
      throw error
    })
  }
  return thothGuideReadingsCache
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

// ---- 學習手冊的書籤、畫重點與筆記（2026-12-05，會員功能：要登入）----
export function fetchGuideNotes() {
  return request<{ notes: GuideNote[] }>('/api/guide-notes?guide=thoth')
}

export function createGuideNote(input: GuideNoteCreate) {
  return request<{ note: GuideNote }>('/api/guide-notes', { method: 'POST', body: JSON.stringify(input) })
}

// 只能改顏色與筆記；位置與引用的文字不能改
export function updateGuideNote(id: string, input: GuideNotePatch) {
  return request<{ note: GuideNote }>(`/api/guide-notes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) })
}

export function deleteGuideNote(id: string) {
  return request<{ ok: boolean }>(`/api/guide-notes/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
