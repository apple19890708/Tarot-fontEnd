// 點彈窗背景關閉：按下與放開都在背景上才算（2026-12-08 審查）。
// 只用 @click.self 的話，在彈窗裡選字、拖到背景才放開，瀏覽器會把 click 發在背景上，彈窗就被關掉（筆記白寫）。
// 用法：const backdrop = backdropClose(close)
//      <div class="fixed inset-0 …" @pointerdown="backdrop.pointerdown" @click="backdrop.click">
export function backdropClose(close: () => void) {
  let downOnBackdrop = false
  return {
    pointerdown(event: PointerEvent) {
      downOnBackdrop = event.target === event.currentTarget
    },
    click(event: MouseEvent) {
      const ok = downOnBackdrop && event.target === event.currentTarget
      downOnBackdrop = false
      if (ok) close()
    },
  }
}
