import { describe, expect, it } from 'vitest'

import { activeStorageKey, attachStreaming, canRetry, contextToSend, hasContextRefs, planRetry, restoreAfterReplace } from './messages'
import type { ChatMessage } from './useAssistant'

const original: ChatMessage = { id: 'a'.repeat(24), role: 'assistant', content: '原本的回答', status: 'complete' }
const retry = { content: '問題', search: true, regenerateOf: original.id }

describe('restoreAfterReplace（重新產生／上網查沒有成功）', () => {
  it('還沒出字就停止：放回原本那則，不附錯誤（不能留下空白的回答）', () => {
    const restored = restoreAfterReplace(original, { aborted: true, content: '', retry })
    expect(restored).toMatchObject({ id: original.id, content: '原本的回答', status: 'complete' })
    expect(restored?.error).toBeUndefined()
    expect(restored?.retry).toBeUndefined()
    expect(restored?.pending).toBe(false)
  })

  it('只停在空白字元也算還沒出字', () => {
    expect(restoreAfterReplace(original, { aborted: true, content: ' \n', retry })?.content).toBe('原本的回答')
  })

  it('出了字才停止：不放回（後端存了停止前的部分、刪掉舊的）', () => {
    expect(restoreAfterReplace(original, { aborted: true, content: '寫到一半', retry })).toBeNull()
  })

  it('失敗（不論出了幾個字）：放回原本那則，附錯誤，重試時換的是原本那則', () => {
    for (const content of ['', '寫到一半']) {
      const restored = restoreAfterReplace(original, { aborted: false, content, error: 'AI 服務暫時沒有回應', retry })
      expect(restored).toMatchObject({ id: original.id, content: '原本的回答', error: 'AI 服務暫時沒有回應' })
      expect(restored?.retry).toEqual({ content: '問題', search: true, regenerateOf: original.id })
    }
  })

  it('不改到原本的物件', () => {
    restoreAfterReplace(original, { aborted: false, content: '', error: '錯', retry })
    expect(original.error).toBeUndefined()
  })
})

describe('planRetry（再試一次怎麼送）', () => {
  const question: ChatMessage = { id: 'local-q', role: 'user', content: '問題' }

  it('有 regenerateOf 一律用它：畫面上這則的 id 是後端沒存的新 id 時不會 404', () => {
    const failed: ChatMessage = { id: 'b'.repeat(24), role: 'assistant', content: '寫到一半', error: '錯', retry }
    expect(planRetry(failed, question)).toEqual({ kind: 'regenerate', regenerateOf: original.id })
  })

  it('本機 id 但有 regenerateOf：一樣換原本那則', () => {
    const failed: ChatMessage = { id: 'local-x', role: 'assistant', content: '', error: '錯', retry }
    expect(planRetry(failed, question)).toEqual({ kind: 'regenerate', regenerateOf: original.id })
  })

  it('新問題串流途中失敗（正式 id、沒有 regenerateOf）：用重新產生換掉後端存的 error', () => {
    const failed: ChatMessage = { id: 'c'.repeat(24), role: 'assistant', content: '寫到一半', error: '錯', retry: { content: '問題' } }
    expect(planRetry(failed, question)).toEqual({ kind: 'regenerate', regenerateOf: 'c'.repeat(24) })
  })

  it('新問題串流開始前就失敗：拿掉本機的問題與回答，重送', () => {
    const failed: ChatMessage = { id: 'local-a', role: 'assistant', content: '', error: '錯', retry: { content: '問題' } }
    expect(planRetry(failed, question)).toEqual({ kind: 'resend', removeQuestion: true })
  })

  it('前一則是後端已存的問題：只拿掉回答', () => {
    const failed: ChatMessage = { id: 'local-a', role: 'assistant', content: '', error: '錯', retry: { content: '問題' } }
    expect(planRetry(failed, { ...question, id: 'd'.repeat(24) })).toEqual({ kind: 'resend', removeQuestion: false })
    expect(planRetry(failed, undefined)).toEqual({ kind: 'resend', removeQuestion: false })
  })

  it('沒有 retry：不重試', () => {
    expect(planRetry(original, question)).toBeNull()
  })
})

describe('restoreAfterReplace：再試也不會成功的錯誤', () => {
  it('沒給 retry（429、403…）：放回原本那則與原因，但沒有「再試一次」', () => {
    const restored = restoreAfterReplace(original, { aborted: false, content: '', error: '今天的次數用完了' })
    expect(restored?.error).toBe('今天的次數用完了')
    expect(restored?.retry).toBeUndefined()
  })
})

describe('canRetry（看狀態碼決定給不給「再試一次」，S2）', () => {
  const apiError = (status: number, code?: string) => Object.assign(new Error('錯'), { status, code })

  it('再試也只會再失敗一次的：不給', () => {
    for (const status of [400, 401, 403, 404, 409, 429, 503]) expect(canRetry(apiError(status)), String(status)).toBe(false)
    expect(canRetry(apiError(409, 'CONVERSATION_FULL'))).toBe(false)
    expect(canRetry(apiError(503, 'BUDGET_PAUSED'))).toBe(false)
  })

  it('同一人另一則還在產生（409 BUSY）、伺服器錯誤：給', () => {
    expect(canRetry(apiError(409, 'BUSY'))).toBe(true)
    expect(canRetry(apiError(500))).toBe(true)
    expect(canRetry(apiError(502))).toBe(true)
  })

  it('沒有狀態碼（網路斷線、串流途中斷掉、AI 出錯）：給', () => {
    expect(canRetry(new TypeError('Failed to fetch'))).toBe(true)
    expect(canRetry(new Error('AI 小助手連線意外中斷，請再試一次。'))).toBe(true)
    expect(canRetry(null)).toBe(true)
  })
})

describe('attachStreaming（產生中切回這個聊天室，M3）', () => {
  const conversationId = 'e'.repeat(24)
  const older: ChatMessage[] = [
    { id: '1'.repeat(24), role: 'user', content: '前一題' },
    { id: '2'.repeat(24), role: 'assistant', content: '前一題的回答' },
  ]

  it('新問題：把問題與產生中的回答接回尾端；後端已經存好的同一問不重複', () => {
    const question: ChatMessage = { id: '3'.repeat(24), role: 'user', content: '這一題' }
    const answer: ChatMessage = { id: '4'.repeat(24), role: 'assistant', content: '寫到一半', pending: true }
    const loaded = [...older, { ...question }]
    const result = attachStreaming(loaded, { conversationId, question, answer }, conversationId)
    expect(result.map((item) => item.content)).toEqual(['前一題', '前一題的回答', '這一題', '寫到一半'])
    // 接回去的是同一個物件：串流之後寫進來的字才會出現在畫面上
    expect(result[3]).toBe(answer)
  })

  it('重新產生：拿掉後端還留著的舊回答，換成產生中的那一則', () => {
    const answer: ChatMessage = { id: 'local-a', role: 'assistant', content: '', pending: true }
    const result = attachStreaming(older, { conversationId, question: null, answer, replacedId: older[1]!.id }, conversationId)
    expect(result.map((item) => item.id)).toEqual([older[0]!.id, 'local-a'])
  })

  it('不是這個聊天室、沒有在產生：照載入的原樣', () => {
    const answer: ChatMessage = { id: 'local-a', role: 'assistant', content: '', pending: true }
    expect(attachStreaming(older, { conversationId: 'f'.repeat(24), question: null, answer }, conversationId)).toBe(older)
    expect(attachStreaming(older, null, conversationId)).toBe(older)
    expect(attachStreaming([], { conversationId: null, question: null, answer }, null)).toEqual([])
  })
})

describe('activeStorageKey（記住的聊天室分使用者，S11）', () => {
  it('不同的人用不同的 key', () => {
    expect(activeStorageKey('userA')).not.toBe(activeStorageKey('userB'))
  })
})

describe('contextToSend（只有頁面名稱時不顯示「已附上」，2026-12-09 使用者決定）', () => {
  it('有紀錄、章節、案例：照原樣送', () => {
    const context = { page: 'history', label: '塔羅紀錄「問題」', refs: { record: { kind: 'tarot' as const, id: 'a'.repeat(24) } } }
    expect(hasContextRefs(context)).toBe(true)
    expect(contextToSend(context)).toBe(context)
  })

  it('只有頁面名稱：仍然送 page，label 留空（訊息上不會寫「附上：占卜」）', () => {
    expect(hasContextRefs({ page: 'home', label: '占卜' })).toBe(false)
    expect(hasContextRefs({ page: 'home', label: '占卜', refs: {} })).toBe(false)
    expect(contextToSend({ page: 'home', label: '占卜' })).toEqual({ page: 'home', label: '' })
  })

  it('沒有脈絡（歷史頁、按 × 拿掉）：不送', () => {
    expect(contextToSend(null)).toBeNull()
  })
})
