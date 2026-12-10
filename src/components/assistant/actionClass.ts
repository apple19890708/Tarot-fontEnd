// 回答下方的動作按鈕（複製、重新產生、上網查、回饋）：小的灰色幽靈按鈕（圖示＋短字，沒有框，滑過才有淡灰底）。
// 手機（小視窗變全螢幕時）觸控目標至少 44px（ui-check：rem 尺寸會跟著根字級縮小，用 px 下限）；桌機的浮動小視窗維持 32px
export const ACTION_BUTTON =
  'inline-flex h-8 min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-caption text-ink-muted transition ' +
  'panel-float:min-h-0 panel-float:min-w-0 hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-hue ' +
  'disabled:cursor-not-allowed disabled:opacity-40'
