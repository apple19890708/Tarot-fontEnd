// 托特結果頁的短標籤（v30 3-11、3-15）：只把後端的結構化欄位（dignity、relation、aspect…）換成標籤與顏色。
// 解讀的句子一律來自後端（text.sections、overview、guidance、牌義），這裡不組句子
import type {
  ThothAspect,
  ThothAspectTone,
  ThothCard,
  ThothDignityState,
  ThothDomain,
  ThothDrawCard,
  ThothElement,
  ThothElementRelation,
  ThothModality,
  ThothRelationKind,
} from '../../types'

// 元素尊貴的每一組要標出是哪一種關係（交叉、路徑、對宮…）的牌陣；其他牌陣都是相鄰（結果頁與學習手冊的案例共用）
export const DIGNITY_KIND_SPREADS = new Set(['celtic-cross', 'tree-of-life', 'zodiac-12'])

// 問題步驟的問題類型（不含股市，3-7）；標籤和塔羅的一致
export const THOTH_DOMAIN_OPTIONS: { value: ThothDomain | ''; label: string }[] = [
  { value: '', label: '自動判斷' },
  { value: 'work', label: '工作 / 事業' },
  { value: 'money', label: '財務 / 金錢' },
  { value: 'love', label: '感情' },
  { value: 'social', label: '人際 / 家庭' },
  { value: 'study', label: '學業' },
  { value: 'decision', label: '決策' },
]

// 牌義的面向（後端 aspect）
export const ASPECT_LABELS: Record<ThothAspect, string> = {
  core: '核心',
  love: '感情',
  career: '事業',
  money: '財務',
  social: '人際',
}

export const ELEMENT_LABELS: Record<ThothElement, string> = { fire: '火', water: '水', air: '風', earth: '土' }

// T1 元素尊貴的狀態
export const DIGNITY_LABELS: Record<ThothDignityState, string> = {
  well: '發揮得好',
  blocked: '受阻',
  mixed: '拉扯',
  mediator: '調停',
  neutral: '中性',
}

// 受阻不是「凶」：用 warn 標出來，提醒牌義改看受阻說法；發揮得好用 ok
export function dignityClass(state: ThothDignityState) {
  if (state === 'well') return 'border-ok-hue/40 bg-ok-hue/10 text-ok'
  if (state === 'blocked') return 'border-warn/50 bg-warn/10 text-warn'
  if (state === 'mixed') return 'border-info-hue/40 bg-info-hue/10 text-info'
  if (state === 'mediator') return 'border-accent-hue/40 bg-accent-hue/10 text-accent'
  return 'border-tint/15 bg-tint/5 text-ink-soft'
}

// 兩張牌元素之間的關係
export const RELATION_LABELS: Record<ThothElementRelation, string> = {
  same: '同類',
  friendly: '互助',
  neutral: '中性',
  contrary: '相剋',
}

// 牌與牌之間的記號（DignityStrip）：互助、同類是加強，相剋是對立。用一般文字符號，不用 emoji
export const RELATION_SYMBOLS: Record<ThothElementRelation, string> = {
  same: '＝',
  friendly: '＋',
  neutral: '・',
  contrary: '×',
}

export function relationClass(relation: ThothElementRelation) {
  if (relation === 'friendly' || relation === 'same') return 'border-ok-hue/40 bg-ok-hue/10 text-ok'
  if (relation === 'contrary') return 'border-danger-hue/40 bg-danger-hue/10 text-danger'
  return 'border-tint/15 bg-tint/5 text-ink-soft'
}

// 牌陣 relations 的種類（凱爾特十字沿用塔羅 v06 的 7 組關係）
export const RELATION_KIND_LABELS: Record<ThothRelationKind, string> = {
  dignity: '相鄰',
  path: '路徑',
  opposition: '對宮',
  sequence: '前後',
  crossing: '交叉',
  contrast: '對照',
  depth: '深層',
  remedy: '化解',
  projection: '延伸',
  arc: '首尾',
  group: '同組',
}

// ---- 選牌器（輸入實體牌）----
// /cards 的牌 → 抽牌步驟用的牌（id 轉成字串才能和塔羅共用抽牌元件）
export function toThothDrawCard(card: ThothCard): ThothDrawCard {
  return {
    id: String(card.id),
    number: card.id,
    nameZh: card.nameZh,
    nameEn: card.nameEn,
    image: card.image,
    arcana: card.arcana,
    suit: card.suit,
    rank: card.rank,
  }
}

// T4：星座相位的性質、星座的三種模式（開創、固定、變動）
export const TONE_LABELS: Record<ThothAspectTone, string> = { merge: '同星座', support: '互助', tension: '緊張' }
export const MODALITY_LABELS: Record<ThothModality, string> = { cardinal: '開創', fixed: '固定', mutable: '變動' }
