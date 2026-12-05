// 書本的翻頁轉場（v31 學習手冊，2026-12-04 使用者要求「做個翻頁效果，不然直接換文字很怪」、「翻頁紙動畫柔軟一點」）。
// 書頁是一整排兩欄的內容（useBookPages），翻頁本身只是把內容往左移一個跨頁。轉場用畫面的複本疊在上面：
// - 翻頁前先複製一份舊的跨頁，換成新的跨頁後再複製一份新的
// - 翻動的那一頁切成 STRIPS 條直條，一條掛在前一條的外緣（巢狀），各自再轉一點角度：
//   外緣先掀起、紙面彎成弧形，最後攤平落到另一側，像軟的紙而不是一塊硬板
// - 每一條依它實際轉到的角度打明暗（越側著越暗、背面朝上時靠書脊處較暗），弧度才看得出來
// - 紙還沒落下的那一側，先蓋著舊的那一頁；另一側底下已經是新的頁面，紙翻過時投一道陰影上去
// 複本只是畫面（inert），轉場結束就拿掉；系統設定減少動態時直接換頁
import { prefersReducedMotion } from './motion'

export type FlipDirection = 'next' | 'prev'

const DURATION = 950
// 直條數：越多越圓滑，但每條要兩份畫面複本
const STRIPS = 10
// 翻到一半時紙面最大的彎曲（所有直條加起來多轉的角度）
const MAX_BEND = 70
// 關鍵影格數（角度與明暗都先算好）
const FRAMES = 30

// 翻頁的進度曲線：起步慢（手指掀起紙）、中段快、落下時慢慢攤平
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/**
 * 第 i 條直條在進度 t 時「相對於前一條」要轉的角度（往後翻是負的）。
 * - 根部（i = 0）照進度轉 0 → 180 度
 * - 其餘每條多轉一點：中段最彎、頭尾攤平；而且整張紙的外緣不會轉過 180 度（不穿進另一側的紙）
 */
export function stripAngles(t: number, strips = STRIPS, maxBend = MAX_BEND) {
  const base = 180 * ease(t)
  const bend = Math.min(maxBend * Math.sin(Math.PI * t), 180 - base)
  const each = strips > 1 ? bend / (strips - 1) : 0
  return Array.from({ length: strips }, (_, i) => (i === 0 ? base : each))
}

// 複本放進直條：絕對定位在左上角（位移由 stripFace 決定）
function placed(prototype: HTMLElement) {
  const clone = prototype.cloneNode(true) as HTMLElement
  clone.style.position = 'absolute'
  clone.style.top = '0'
  clone.style.margin = '0'
  return clone
}

/** 一條直條的一面：把整頁複本放進去，用位移只露出這一條該有的那一段 */
function stripFace(content: HTMLElement, offsetLeft: number, size: { width: number; height: number }, paper: string, back: boolean) {
  const face = document.createElement('div')
  face.style.cssText = `position:absolute;inset:0;overflow:hidden;background:${paper};backface-visibility:hidden;-webkit-backface-visibility:hidden;`
  if (back) face.style.transform = 'rotateY(180deg)'
  content.style.left = `${offsetLeft}px`
  content.style.width = `${size.width}px`
  content.style.height = `${size.height}px`
  const shade = document.createElement('div')
  shade.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:rgb(60 40 20);opacity:0;'
  face.append(content, shade)
  return { face, shade }
}

let running: Animation[] = []

/**
 * 翻一頁。
 * @param layer   疊在書頁上、和書頁一樣大的空容器（轉場時放複本）
 * @param source  要複製的書頁（含內距，複本的排版才和原本一樣）
 * @param apply   真正換頁（改跨頁編號並等畫面更新）
 * @param options.prototype 產生一份畫面複本（翻頁前後各叫一次，再各複製 11／10 份）。
 *   沒給就整個 source 複製；書頁很長時給一個只含看得到內容的版本（useBookPages 的 spreadSnapshot），
 *   否則 21 份整章的複本光排版就要好幾秒（2026-12-05 第 2 章逐張說明 97 頁時量到約 2 秒）
 */
export async function flipPage(
  layer: HTMLElement,
  source: HTMLElement,
  direction: FlipDirection,
  apply: () => Promise<void>,
  options: { prototype?: (host: HTMLElement) => HTMLElement } = {},
) {
  // 上一次還沒翻完就又翻：先讓它直接翻完
  for (const animation of running) animation.finish()
  if (prefersReducedMotion()) {
    await apply()
    return
  }

  const paper = getComputedStyle(layer.parentElement ?? layer).backgroundColor
  const forward = direction === 'next'
  const size = { width: layer.clientWidth, height: layer.clientHeight }
  const spine = size.width / 2
  const stripWidth = spine / STRIPS
  const sign = forward ? -1 : 1

  const prototypeOf = options.prototype ?? (() => source.cloneNode(true) as HTMLElement)
  // 上一次翻頁的複本可能還在容器裡（finish 之後才清掉）：先清空，量複本時才不會互相影響
  layer.replaceChildren()
  const before = prototypeOf(layer)
  const beforeUnder = placed(before)
  const beforeStrips = Array.from({ length: STRIPS }, () => placed(before))
  await apply()
  const after = prototypeOf(layer)
  const afterStrips = Array.from({ length: STRIPS }, () => placed(after))

  // 紙落下的那一側：翻完之前還是舊的那頁
  const under = document.createElement('div')
  under.style.cssText = `position:absolute;top:0;bottom:0;width:${spine}px;overflow:hidden;background:${paper};${forward ? 'left:0;' : `left:${spine}px;`}`
  beforeUnder.style.left = forward ? '0' : `${-spine}px`
  beforeUnder.style.width = `${size.width}px`
  beforeUnder.style.height = `${size.height}px`
  under.append(beforeUnder)

  // 另一側新頁上的陰影：紙還蓋在附近時較深
  const cast = document.createElement('div')
  cast.style.cssText = `position:absolute;top:0;bottom:0;width:${spine}px;pointer-events:none;opacity:0;${forward ? `left:${spine}px;background:linear-gradient(to right, rgb(40 25 10 / 0.35), transparent 60%);` : 'left:0;background:linear-gradient(to left, rgb(40 25 10 / 0.35), transparent 60%);'}`

  // 巢狀的直條：第 0 條貼著書脊，之後每條掛在前一條的外緣
  // 往後翻：紙在右半邊，直條從書脊往右排、繞左緣轉；往回翻：紙在左半邊，從書脊往左排、繞右緣轉
  const strips: HTMLElement[] = []
  const shades: { front: HTMLElement; back: HTMLElement }[] = []
  let parent: HTMLElement = layer
  for (let i = 0; i < STRIPS; i += 1) {
    const strip = document.createElement('div')
    const left = i === 0 ? (forward ? spine : spine - stripWidth) : forward ? stripWidth : -stripWidth
    strip.style.cssText = `position:absolute;top:0;height:${size.height}px;width:${stripWidth}px;left:${left}px;transform-style:preserve-3d;transform-origin:${forward ? 'left' : 'right'} center;will-change:transform;`
    // 這一條在紙攤平時的左緣 x（相對整本書）
    const x = forward ? spine + i * stripWidth : spine - (i + 1) * stripWidth
    // 背面翻到底時落在書脊另一側的對稱位置
    const landX = forward ? spine - (i + 1) * stripWidth : spine + i * stripWidth
    const front = stripFace(beforeStrips[i]!, -x, size, paper, false)
    const back = stripFace(afterStrips[i]!, -landX, size, paper, true)
    strip.append(front.face, back.face)
    parent.append(strip)
    strips.push(strip)
    shades.push({ front: front.shade, back: back.shade })
    parent = strip
  }

  // 預先算好每一格的角度與明暗
  const stripFrames: Keyframe[][] = strips.map(() => [])
  const frontFrames: Keyframe[][] = strips.map(() => [])
  const backFrames: Keyframe[][] = strips.map(() => [])
  const castFrames: Keyframe[] = []
  for (let f = 0; f <= FRAMES; f += 1) {
    const t = f / FRAMES
    const angles = stripAngles(t)
    let total = 0
    angles.forEach((angle, i) => {
      total += angle
      stripFrames[i]!.push({ transform: `rotateY(${sign * angle}deg)`, offset: t })
      // 側著的角度越接近 90 度越暗；正面朝上時本來就亮，背面朝上時靠近書脊略暗
      const tilt = Math.abs(Math.sin((total * Math.PI) / 180))
      frontFrames[i]!.push({ opacity: tilt * 0.28, offset: t })
      backFrames[i]!.push({ opacity: tilt * 0.22 + (1 - t) * 0.06, offset: t })
    })
    castFrames.push({ opacity: Math.sin(Math.PI * t) * 0.9, offset: t })
  }

  layer.style.perspective = '2200px'
  layer.replaceChildren(under, cast, strips[0]!)

  const timing: KeyframeAnimationOptions = { duration: DURATION, easing: 'linear', fill: 'forwards' }
  running = [
    ...strips.map((strip, i) => strip.animate(stripFrames[i]!, timing)),
    ...shades.map((shade, i) => shade.front.animate(frontFrames[i]!, timing)),
    ...shades.map((shade, i) => shade.back.animate(backFrames[i]!, timing)),
    cast.animate(castFrames, timing),
  ]
  const mine = running
  await Promise.allSettled(mine.map((animation) => animation.finished))
  // 這段期間又開始了新的翻頁：容器已經換成新的複本，不要清掉
  if (running === mine) {
    layer.replaceChildren()
    running = []
  }
}
