import { describe, expect, it } from 'vitest'

import { planRetry, restoreAfterReplace } from './messages'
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
