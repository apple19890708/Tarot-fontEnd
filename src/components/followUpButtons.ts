// 追問區（FollowUpPanel、自己抽牌 FollowUpFanDraw、選已抽的牌 FollowUpInputDraw）共用的按鈕樣式。
// 2026-12-11 使用者：「開始抽牌按鈕應該做點區隔 不然很容易誤會」——原本「開始抽牌」和抽牌方式的選項
// 外框差不多、排在同一列，看起來像第三種抽法。
// - 選項（抽幾張、抽牌方式）：分段切換，選中用中性色，手機 44px、桌機 32px
// - 主要動作（開始、送出）：金框金字、比選項大（一律 44px 高；用 px，rem 會跟著手機的根字級縮小）；停用時換成灰色，不只是變淡（淡金色看起來仍能按）。
//   選項選中是中性色，所以整區只有主要動作是金色（實心金底配不出三種主題都看得清楚的字色，所以用全不透明的金框＋語意色 text-accent）
// - 次要動作（取消、收回）：和主要動作同高，並排時才對齊

export const FOLLOW_UP_SEGMENT =
  'h-8 min-h-[44px] cursor-pointer whitespace-nowrap border-2 text-button transition desk:min-h-0 active:translate-x-[1px] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60 font-pixel'
export const FOLLOW_UP_SEGMENT_ON = 'border-ink-soft/60 bg-tint/15 text-ink'
export const FOLLOW_UP_SEGMENT_OFF = 'border-transparent text-ink-muted hover:bg-tint/10 hover:text-ink'

export const FOLLOW_UP_PRIMARY =
  'grid min-h-[44px] cursor-pointer items-center border-2 border-accent-hue bg-accent-hue/25 px-5 text-button font-medium text-accent transition enabled:hover:bg-accent-hue/35 enabled:active:translate-x-[2px] enabled:active:translate-y-[2px] disabled:cursor-not-allowed disabled:border-tint/15 disabled:bg-tint/5 disabled:text-ink-muted font-pixel'

export const FOLLOW_UP_SECONDARY =
  'min-h-[44px] cursor-pointer border-2 border-tint/15 px-4 text-button text-ink-soft transition enabled:hover:bg-tint/10 enabled:active:translate-x-[2px] enabled:active:translate-y-[2px] disabled:cursor-not-allowed disabled:opacity-50 font-pixel'
