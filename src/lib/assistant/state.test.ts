// 「已附上」按 × 只算這一則（計畫書 2-2）：可以加回來、送出後下一則恢復、換頁標籤變了也恢復。
// 拿掉／加回只測 state.ts 的 ref／computed，直接改 routeContext。
// 頁面登記（useAssistantContext）要元件生命週期：用 Vue 的 createRenderer 接一個只在記憶體裡的「畫面」（不需要瀏覽器、不加 jsdom），
// 測父子元件的優先順序與 KeepAlive
import { KeepAlive, createRenderer, defineComponent, h, nextTick, ref } from 'vue'
import type { Component } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'

import type { AssistantContext } from '../../types'
import { recordContext } from './context'
import { attachedContext, contextKey, dismissContext, dismissedContext, restoreContext, routeContext, screenContext, stableStringify, useAssistantContext } from './state'

const ID = '0123456789abcdef01234567'
const OTHER_ID = 'fedcba9876543210fedcba98'

const GUIDE = { page: 'thoth-guide', label: '托特學習手冊・第 7 章 案例 1' }
const CALENDAR = { page: 'calendar', label: '占卜月曆' }

afterEach(async () => {
  restoreContext()
  routeContext.value = null
  await nextTick()
})

describe('已附上的畫面脈絡', () => {
  it('按 × 之後同一個位置變成可以加回來的那一份，按了就恢復附上', () => {
    routeContext.value = GUIDE
    expect(attachedContext.value).toEqual(GUIDE)
    expect(dismissedContext.value).toBeNull()

    dismissContext()
    expect(attachedContext.value).toBeNull()
    expect(dismissedContext.value).toEqual(GUIDE)

    restoreContext()
    expect(attachedContext.value).toEqual(GUIDE)
    expect(dismissedContext.value).toBeNull()
  })

  it('按 × 只算這一則：送出（restoreContext）後，下一則自動附上同一份', () => {
    routeContext.value = GUIDE
    dismissContext()
    // 送出這一則時不附
    expect(attachedContext.value).toBeNull()
    // AssistantChat 送出後呼叫 restoreContext
    restoreContext()
    expect(attachedContext.value).toEqual(GUIDE)
  })

  it('換到別的地方（標籤不同）照舊恢復附上，回到原本那一份也是附上', async () => {
    routeContext.value = GUIDE
    dismissContext()
    expect(attachedContext.value).toBeNull()

    routeContext.value = CALENDAR
    await nextTick()
    expect(attachedContext.value).toEqual(CALENDAR)
    expect(dismissedContext.value).toBeNull()

    routeContext.value = GUIDE
    await nextTick()
    expect(attachedContext.value).toEqual(GUIDE)
  })

  it('兩筆紀錄的問題相同（label 一樣）：在 A 按 ×，換到 B 恢復附上（S14：原本只比 label，B 也是拿掉的狀態）', async () => {
    const recordA = { page: 'history', label: '塔羅紀錄「沒有寫問題」', refs: { record: { kind: 'tarot' as const, id: 'a'.repeat(24) } } }
    const recordB = { page: 'history', label: '塔羅紀錄「沒有寫問題」', refs: { record: { kind: 'tarot' as const, id: 'b'.repeat(24) } } }
    routeContext.value = recordA
    dismissContext()
    expect(attachedContext.value).toBeNull()

    routeContext.value = recordB
    await nextTick()
    expect(attachedContext.value).toEqual(recordB)
    expect(dismissedContext.value).toBeNull()
  })

  it('同一份脈絡重新組出來（新的物件、key 順序不同）仍然是拿掉的狀態', async () => {
    routeContext.value = { page: 'history', label: 'L', refs: { record: { kind: 'tarot', id: 'a'.repeat(24) } } }
    dismissContext()
    routeContext.value = { refs: { record: { id: 'a'.repeat(24), kind: 'tarot' } }, label: 'L', page: 'history' }
    await nextTick()
    expect(attachedContext.value).toBeNull()
    expect(dismissedContext.value).not.toBeNull()
  })

  it('沒有可以附的畫面時，兩個都是 null（不會出現「＋ 附上」）', () => {
    routeContext.value = null
    dismissContext()
    expect(attachedContext.value).toBeNull()
    expect(dismissedContext.value).toBeNull()
  })
})

describe('contextKey（拿掉／加回比對的是哪一份，S14）', () => {
  it('問題相同的兩筆紀錄：label 一樣但 key 不同', () => {
    const a = recordContext({ page: 'history', kind: 'tarot', kindLabel: '塔羅紀錄', routeId: ID, detail: { id: ID } })
    const b = recordContext({ page: 'history', kind: 'tarot', kindLabel: '塔羅紀錄', routeId: OTHER_ID, detail: { id: OTHER_ID } })
    expect(a?.label).toBe(b?.label)
    expect(contextKey(a)).not.toBe(contextKey(b))
  })

  it('同一份的內容、不同的物件與 key 順序：key 一樣', () => {
    const a = { page: 'thoth-guide-chapter', label: 'L', refs: { guide: { chapter: 'ai-readings', section: 'single-quit' } } }
    const b = { refs: { guide: { section: 'single-quit', chapter: 'ai-readings' } }, label: 'L', page: 'thoth-guide-chapter' }
    expect(contextKey(a)).toBe(contextKey(b))
  })

  it('page 不同、label 不同也是不同的 key；null 沒有 key', () => {
    expect(contextKey({ page: 'a', label: 'L' })).not.toBe(contextKey({ page: 'b', label: 'L' }))
    expect(contextKey({ page: 'a', label: 'L' })).not.toBe(contextKey({ page: 'a', label: 'M' }))
    expect(contextKey(null)).toBeNull()
  })

  it('stableStringify：undefined 的欄位當成沒有，沒有 refs 和空的 refs 一樣', () => {
    expect(stableStringify({ a: 1, b: undefined })).toBe(stableStringify({ a: 1 }))
    expect(contextKey({ page: 'a', label: 'L' })).toBe(contextKey({ page: 'a', label: 'L', refs: {} }))
    expect(stableStringify([{ b: 2, a: 1 }])).toBe('[{"a":1,"b":2}]')
  })
})

// ---- useAssistantContext 的登記順序（記憶體裡的 renderer）----
type FakeNode = { tag: string; text: string; children: FakeNode[]; parent: FakeNode | null }
const fakeNode = (tag: string, text = ''): FakeNode => ({ tag, text, children: [], parent: null })
const { createApp } = createRenderer<FakeNode, FakeNode>({
  createElement: (tag) => fakeNode(tag),
  createText: (text) => fakeNode('#text', text),
  createComment: (text) => fakeNode('#comment', text),
  setText: (node, text) => void (node.text = text),
  setElementText: (node, text) => void ((node.children = []), (node.text = text)),
  insert: (child, parent, anchor) => {
    if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    if (index >= 0) parent.children.splice(index, 0, child)
    else parent.children.push(child)
    child.parent = parent
  },
  remove: (child) => {
    if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
    child.parent = null
  },
  parentNode: (node) => node.parent,
  nextSibling: (node) => {
    const siblings = node.parent?.children ?? []
    return siblings[siblings.indexOf(node) + 1] ?? null
  },
  patchProp: () => undefined,
})

// 登記一份畫面脈絡的元件；children 是它底下的元件
function provider(get: () => AssistantContext | null, children: Component[] = []) {
  return defineComponent({
    setup() {
      useAssistantContext(get)
      return () => h('div', children.map((child) => h(child)))
    },
  })
}
const ctx = (label: string): AssistantContext => ({ page: 'test', label })

describe('useAssistantContext 的登記順序', () => {
  it('父子元件都登記：子元件先 mounted、父元件後登記，父元件優先；父元件回傳 null 才輪到子元件', async () => {
    const parentValue = ref<AssistantContext | null>(ctx('父'))
    const Child = provider(() => ctx('子'))
    const Parent = provider(() => parentValue.value, [Child])
    const app = createApp(Parent)
    app.mount(fakeNode('root'))
    await nextTick()
    expect(screenContext.value?.label).toBe('父')

    parentValue.value = null
    expect(screenContext.value?.label).toBe('子')

    app.unmount()
    expect(screenContext.value).toBeNull()
  })

  it('KeepAlive：藏起來的頁面取消登記，再顯示時重新登記（父元件照樣優先）', async () => {
    const showA = ref(true)
    const PageA = provider(() => ctx('A'), [provider(() => ctx('A 的子元件'))])
    const PageB = defineComponent({ setup: () => () => h('div') })
    const app = createApp({ setup: () => () => h(KeepAlive, null, [showA.value ? h(PageA) : h(PageB)]) })
    app.mount(fakeNode('root'))
    await nextTick()
    expect(screenContext.value?.label).toBe('A')

    // 換到 B：A 被 KeepAlive 留著但藏起來，不能再蓋掉眼前的頁面（B 沒登記，回到路由的標題）
    routeContext.value = ctx('路由')
    showA.value = false
    await nextTick()
    await nextTick()
    expect(screenContext.value?.label).toBe('路由')

    // 回到 A：重新登記，父元件（頁面）仍然優先
    showA.value = true
    await nextTick()
    await nextTick()
    expect(screenContext.value?.label).toBe('A')

    // 卸載後清掉，回到路由的標題
    app.unmount()
    expect(screenContext.value?.label).toBe('路由')
  })
})
