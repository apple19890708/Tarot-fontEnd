// AI 小助手的次數與「能不能按」的判斷（純函式，單元測試在 usage.test.ts）。
// 真正的放行在後端；這裡只決定畫面顯示什麼、哪些按鈕要藏起來，避免按了只拿到 403／409／429。
import type { AssistantUsage } from '../../types'

type Usage = AssistantUsage | null | undefined

// remaining 是 null＝不限（管理者）
export const isUsedUp = (usage: Usage) => usage?.remaining !== null && usage?.remaining !== undefined && usage.remaining <= 0
export const isPaused = (usage: Usage) => Boolean(usage?.paused)
export const isSearchUsedUp = (usage: Usage) =>
  usage?.searchRemaining !== null && usage?.searchRemaining !== undefined && usage.searchRemaining <= 0

const TAIPEI = 'Asia/Taipei'
function taipeiParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TAIPEI,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') }
}

// 次數幾點恢復：和後端的寫法一致（後端 0ebada1 統一寫「台灣時間明天 0:00」：小時不補零、分鐘兩位）。resetAt 讀不到時只寫「明天」
export function resetText(resetAt: string | null | undefined, now = new Date()) {
  if (!resetAt) return '明天'
  const date = new Date(resetAt)
  if (Number.isNaN(date.getTime())) return '明天'
  const at = taipeiParts(date)
  const today = taipeiParts(now)
  const tomorrow = taipeiParts(new Date(Date.UTC(today.year, today.month - 1, today.day + 1, 12)))
  const time = `${at.hour}:${String(at.minute).padStart(2, '0')}`
  if (at.year === today.year && at.month === today.month && at.day === today.day) return `今天 ${time}`
  if (at.year === tomorrow.year && at.month === tomorrow.month && at.day === tomorrow.day) return `明天 ${time}`
  return `${at.month}/${at.day} ${time}`
}

// 輸入框下方的一行：暫停照後端的說明；用完說明幾點恢復（輸入框照常可用，名詞仍然會回網站的說明，2026-12-09 使用者決定）；
// 其他時候顯示還剩幾則（上網查有上限時一起寫）
export function usageLine(usage: Usage, now = new Date()): { text: string; danger: boolean } | null {
  if (!usage) return null
  if (usage.paused) return { text: usage.paused.message, danger: true }
  if (isUsedUp(usage)) {
    return { text: `今天的次數用完了，台灣時間${resetText(usage.resetAt, now)} 恢復；直接問名詞（例如「元素尊貴」）仍然會回網站寫好的說明。`, danger: true }
  }
  if (usage.remaining === null) return null
  const search = usage.searchRemaining !== null && usage.searchRemaining !== undefined ? `，上網查還剩 ${usage.searchRemaining} 次` : ''
  return { text: `今天還可以問 ${usage.remaining} 則${search}`, danger: false }
}

// 回答下方的「重新產生」「上網查」「問 AI」能不能按（M4）：
// - ai：會問 AI 的動作（重新產生、上網查、問 AI）都要有權限、沒暫停、次數沒用完；原因已經寫在輸入框那一區，按鈕直接藏起來
// - search：另外看上網查的次數；用完時按鈕停用，旁邊寫原因
// - newQuestion：「問 AI」是新的一問，聊天室滿了也不行（重新產生、上網查是換掉最後一則，後端允許）
export function actionAvailability(usage: Usage, options: { canUseAi: boolean; full: boolean }, now = new Date()) {
  const ai = options.canUseAi && !isPaused(usage) && !isUsedUp(usage)
  return {
    ai,
    newQuestion: ai && !options.full,
    searchBlocked: ai && isSearchUsedUp(usage) ? `今天的上網查用完了，台灣時間${resetText(usage?.resetAt, now)} 恢復` : '',
  }
}
