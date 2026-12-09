// 「已附上」按 × 只算這一則（計畫書 2-2）：可以加回來、送出後下一則恢復、換頁標籤變了也恢復。
// 只測 state.ts 的 ref／computed，不掛元件；頁面登記（useAssistantContext）要元件生命週期，這裡直接改 routeContext。
import { nextTick } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'

import { attachedContext, dismissContext, dismissedContext, restoreContext, routeContext } from './state'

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

  it('沒有可以附的畫面時，兩個都是 null（不會出現「＋ 附上」）', () => {
    routeContext.value = null
    dismissContext()
    expect(attachedContext.value).toBeNull()
    expect(dismissedContext.value).toBeNull()
  })
})
