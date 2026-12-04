// 雷諾曼、托特 AI 解讀的共用狀態（v27 階段 7 的 useLenormandNarration 抽出來，v30 階段 8 托特也用）：
// 兩套牌的串流 API 同一套（NDJSON：delta／done／error），差別只在送什麼、打哪一支，由呼叫端給 payload 與 stream。
// 寫法照塔羅 HomeView 的 loadNarration：
// - 一次只有一個請求；新的請求、停止、換結果都會中斷舊的，過期的回應用 controller 比對丟掉
// - 停止：後端跟著中斷 AI、停止計費；已經寫出的部分留著，狀態是 stopped
// - 有 readingId（已保存的紀錄）時，後端完整產生後把解讀存回那一筆（saved 告訴我們有沒有存成）
// 離開頁面（元件卸載）時中斷，避免繼續計費
import { onBeforeUnmount, ref, type Ref } from 'vue'

import type { NarrationStatus } from '../types'

export interface NarrationResult {
  text: string
  model: string
  saved: boolean | null
  // 開始時帶的紀錄 id（空字串＝當時還沒保存）
  readingIdAtStart: string
}

export interface DeckNarrationStream<P, K extends string> {
  (payload: P, options: { signal: AbortSignal; onDelta: (text: string) => void }): Promise<{ model: string; saved: boolean | null; checks: K[] }>
}

export function useDeckNarration<R, P, K extends string>(options: {
  reading: Readonly<Ref<R | null>>
  // 已保存的紀錄 id；還沒保存是空字串
  readingId: Readonly<Ref<string>>
  // 這次要送的內容（readingId 空字串時不帶）
  payload: (current: R, readingId: string) => P
  stream: DeckNarrationStream<P, K>
  // 完整寫完時（不含停止、失敗）
  onDone?: (result: NarrationResult) => void
}) {
  const status = ref<NarrationStatus>('idle')
  const text = ref('')
  const error = ref('')
  const saved = ref<boolean | null>(null)
  const model = ref('')
  const checks = ref<K[]>([]) as Ref<K[]>
  let controller: AbortController | null = null

  function cancel() {
    controller?.abort()
    controller = null
  }

  // 換了一組牌（新結果、重抽、重新開始、紀錄頁換一筆）：清掉並回到「可以請 AI」或什麼都沒有
  function reset(hasReading: boolean) {
    cancel()
    status.value = hasReading ? 'ready' : 'idle'
    text.value = ''
    error.value = ''
    saved.value = null
    model.value = ''
    checks.value = []
  }

  // 紀錄裡已經存了一篇：直接顯示，狀態是已完成（可以重新產生）
  function restore(saved_: { text: string; model?: string; checks?: K[] }) {
    cancel()
    text.value = saved_.text
    model.value = saved_.model ?? ''
    checks.value = saved_.checks ?? []
    error.value = ''
    saved.value = null
    status.value = 'done'
  }

  async function request() {
    const current = options.reading.value
    if (!current || status.value === 'loading' || status.value === 'streaming') return
    cancel()
    const own = new AbortController()
    controller = own
    const readingIdAtStart = options.readingId.value
    text.value = ''
    error.value = ''
    saved.value = null
    model.value = ''
    checks.value = []
    status.value = 'loading'
    try {
      const result = await options.stream(options.payload(current, readingIdAtStart), {
        signal: own.signal,
        onDelta: (delta) => {
          if (own !== controller) return
          text.value += delta
          status.value = 'streaming'
        },
      })
      if (own !== controller) return
      status.value = 'done'
      saved.value = result.saved
      model.value = result.model
      checks.value = result.checks
      controller = null
      options.onDone?.({ text: text.value, model: result.model, saved: result.saved, readingIdAtStart })
    } catch (err) {
      // 被停止或被新的請求取代：狀態由呼叫端處理
      if (own !== controller) return
      controller = null
      error.value = err instanceof Error ? err.message : 'AI 解讀暫時無法使用'
      status.value = 'error'
    }
  }

  // 停止：已經寫出來的留著
  function stop() {
    cancel()
    status.value = text.value ? 'stopped' : 'ready'
  }

  onBeforeUnmount(cancel)

  return { status, text, error, saved, model, checks, request, stop, reset, restore }
}
