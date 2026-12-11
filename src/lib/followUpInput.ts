// 追問的「選已抽的牌」（2026-12-11 使用者：「多一個手動選擇已抽取的牌」）：使用者手上用實體牌抽好了，
// 直接指定補充牌是哪幾張、正逆位，不經過畫面上的抽牌。送出的格式和「自己抽牌」一樣是 picks（後端照樣驗證張數、格式、不重複）。
// 這裡是不碰 DOM、不 import api 的純函式；畫面在 components/FollowUpInputDraw.vue
import type { ManualCardPick } from '../types'

export type Orientation = ManualCardPick['orientation']
// 一個補充牌位置：還沒選是 null
export type InputSlot<C extends { id: string }> = { card: C; orientation: Orientation } | null

/** 張數改了：多的位置收掉，少的補空位（已經選好的牌留著） */
export function resizeSlots<C extends { id: string }>(slots: InputSlot<C>[], count: number): InputSlot<C>[] {
  const size = Math.max(0, Math.floor(count))
  return Array.from({ length: size }, (_, index) => slots[index] ?? null)
}

/**
 * 選牌視窗裡某張牌能不能選、旁邊寫什麼（補充牌和上面的牌來自同一副，不會重複）：
 * - 已經在牌面上（原牌陣、之前的補充牌）→ 不能選，「已在牌面上」
 * - 這次已經選在別的補充牌位置 → 不能選，「已選為補充牌 N」
 * - 就是目前這個位置的牌 → 可以選（等於不換）
 */
export function pickAvailability<C extends { id: string }>(
  cardId: string,
  options: { excludeIds: readonly string[]; slots: InputSlot<C>[]; index: number },
): { disabled: boolean; note: string | null } {
  if (options.excludeIds.includes(cardId)) return { disabled: true, note: '已在牌面上' }
  const at = options.slots.findIndex((slot, slotIndex) => slotIndex !== options.index && slot?.card.id === cardId)
  if (at >= 0) return { disabled: true, note: `已選為補充牌 ${at + 1}` }
  return { disabled: false, note: null }
}

/** 放一張牌到某個位置：換牌時沿用這個位置原本選的正逆位，新放的預設正位 */
export function placeCard<C extends { id: string }>(slots: InputSlot<C>[], index: number, card: C): InputSlot<C>[] {
  return slots.map((slot, slotIndex) => (slotIndex === index ? { card, orientation: slot?.orientation ?? 'upright' } : slot))
}

/** 全部位置都選好才回傳 picks（照位置順序）；還有空位、或有重複（不該發生，保險）時回傳 null */
export function slotsToPicks<C extends { id: string }>(slots: InputSlot<C>[]): ManualCardPick[] | null {
  if (slots.length === 0 || slots.some((slot) => !slot)) return null
  const picks = slots.map((slot) => ({ id: slot!.card.id, orientation: slot!.orientation }))
  return new Set(picks.map((pick) => pick.id)).size === picks.length ? picks : null
}
