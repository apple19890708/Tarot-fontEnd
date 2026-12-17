// 扇形牌堆「點到哪張牌」的幾何計算（FanDeck 用）。座標一律以扇形圓心為原點，x 往右、y 往下。

export interface FanGeometry {
  // 圓心到牌頂的距離（--fan-r）
  radius: number
  // 牌沒抬起時的寬高
  cardWidth: number
  cardHeight: number
  // 每張攤開的牌的角度（度，0 為正上方，往右為正），由左到右等距
  angles: number[]
}

// 指到的牌抬起的高度與放大倍率；左右鄰牌依距離遞減抬起並往兩旁讓開
export const LIFT_PX = 26
export const HOVER_SCALE = 1.12
export const NEIGHBOR_RANGE = 3
const NEIGHBOR_PUSH_PX = 6
// 抬起的牌外圍的容許值：手指點偏一點也算，但只用在沒有壓到其他牌的地方
const RAISED_SLOP_PX = 10

// 抬起第 raised 張時，第 position 張牌面在自己的座標系裡的位移與縮放（動畫的終點）
export function fanCardLift(position: number, raised: number | null): { x: number; y: number; scale: number } {
  if (raised === null) {
    return { x: 0, y: 0, scale: 1 }
  }
  const distance = Math.abs(position - raised)
  if (distance === 0) {
    return { x: 0, y: -LIFT_PX, scale: HOVER_SCALE }
  }
  if (distance > NEIGHBOR_RANGE) {
    return { x: 0, y: 0, scale: 1 }
  }
  const weight = (NEIGHBOR_RANGE + 1 - distance) / (NEIGHBOR_RANGE + 1)
  return { x: Math.sign(position - raised) * NEIGHBOR_PUSH_PX * weight * 2, y: -LIFT_PX * 0.45 * weight, scale: 1 }
}

// 用角度換算最近的那張。不受抬起、讓位影響，滑鼠移動與手指滑動用它，換牌才不會在相鄰兩張之間來回跳
export function fanIndexByAngle(x: number, y: number, fan: FanGeometry): number | null {
  const count = fan.angles.length
  if (count === 0) {
    return null
  }
  const distance = Math.hypot(x, y)
  // 只在牌所在的環帶上才算指到。
  // 被指到的牌會沿自己的軸向往外移 LIFT_PX 再放大，牌頂會跑到 radius + LIFT_PX 之外，
  // 外緣要連那一段一起算進來，否則指在抬起那張牌的上半部會被當成沒指到牌
  const outerEdge = fan.radius + LIFT_PX + (fan.cardHeight * (HOVER_SCALE - 1)) / 2
  if (distance < fan.radius - fan.cardHeight || distance > outerEdge) {
    return null
  }
  const angle = (Math.atan2(x, -y) * 180) / Math.PI
  // 半張牌寬在這個半徑上對應的角度（越靠近圓心，同樣的寬度角度越大）
  const halfWidth = (Math.atan(fan.cardWidth / 2 / distance) * 180) / Math.PI
  const first = fan.angles[0] ?? 0
  const last = fan.angles[count - 1] ?? 0
  if (angle < first - halfWidth || angle > last + halfWidth) {
    return null
  }
  if (count === 1) {
    return 0
  }
  // 後面的牌疊在前面的牌上，每張露出來的是「自己的左緣到下一張的左緣」那一條，
  // 不是以牌的中心為準；最上面那張完整露出，所以超過範圍的都算它
  const step = (last - first) / (count - 1)
  return Math.min(count - 1, Math.floor((angle - first + halfWidth) / step))
}

// 這個點是不是在第 position 張牌看得到的形狀裡。把點轉回那張牌的座標系再比寬高；
// 不能用 getBoundingClientRect：牌斜到五十幾度時，外接矩形會蓋到左右好幾張鄰牌
export function isOnFanCard(x: number, y: number, position: number, raised: number | null, fan: FanGeometry, slop = 0): boolean {
  const angle = fan.angles[position]
  if (angle === undefined) {
    return false
  }
  const rad = (angle * Math.PI) / 180
  const lift = fanCardLift(position, raised)
  const localX = x * Math.cos(rad) + y * Math.sin(rad) - lift.x
  const localY = -x * Math.sin(rad) + y * Math.cos(rad) - (-fan.radius + fan.cardHeight / 2 + lift.y)
  return (
    Math.abs(localX) <= (fan.cardWidth * lift.scale) / 2 + slop && Math.abs(localY) <= (fan.cardHeight * lift.scale) / 2 + slop
  )
}

// 點下去的是哪張：抬起的那張在最上層，其他的後面疊前面，取最上面那張（也就是眼睛看到的那張）。
// 沒有壓在任何牌上：先看是不是在抬起的牌旁邊一點點，再用角度找（牌抬起後空出來的縫）
export function fanIndexAt(x: number, y: number, raised: number | null, fan: FanGeometry): number | null {
  if (raised !== null && isOnFanCard(x, y, raised, raised, fan)) {
    return raised
  }
  for (let position = fan.angles.length - 1; position >= 0; position -= 1) {
    if (isOnFanCard(x, y, position, raised, fan)) {
      return position
    }
  }
  if (raised !== null && isOnFanCard(x, y, raised, raised, fan, RAISED_SLOP_PX)) {
    return raised
  }
  return fanIndexByAngle(x, y, fan)
}
