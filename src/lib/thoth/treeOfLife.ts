// 生命之樹的固定圖形（v30 3-3-5、附錄 A、附錄 D）：10 個質點的位置、22 條路徑連接哪兩個質點。
// 這是畫圖用的幾何，不是解讀規則：哪張牌落在哪個質點或路徑、哪些路徑連通，都看後端給的資料
// （牌的 sephirah／path、規則 T5 的結果）。名稱用傳統名稱，白話主題由後端提供（/cards 或分析結果）。
// 樹圖（TreeOfLifeDiagram）和托特牌背（pixelArt.ts）共用這份座標

export interface Sephirah {
  number: number
  name: string
  zh: string
  // 圖上的位置：x 是 -1（左，嚴厲柱）、0（中，平衡柱）、1（右，慈悲柱）；y 是由上往下的高度
  x: -1 | 0 | 1
  y: number
}

// 傳統畫法：Kether 0、Chokmah／Binah 1、（Daath 2，不畫）、Chesed／Geburah 3、Tiphareth 4、
// Netzach／Hod 5、Yesod 6、Malkuth 8。慈悲柱在右（2、4、7），和計畫書 3-3-5、3-6 的牌陣位置一致
export const SEPHIROT: readonly Sephirah[] = [
  { number: 1, name: 'Kether', zh: '王冠', x: 0, y: 0 },
  { number: 2, name: 'Chokmah', zh: '智慧', x: 1, y: 1 },
  { number: 3, name: 'Binah', zh: '理解', x: -1, y: 1 },
  { number: 4, name: 'Chesed', zh: '慈悲', x: 1, y: 3 },
  { number: 5, name: 'Geburah', zh: '嚴厲', x: -1, y: 3 },
  { number: 6, name: 'Tiphareth', zh: '美', x: 0, y: 4 },
  { number: 7, name: 'Netzach', zh: '勝利', x: 1, y: 5 },
  { number: 8, name: 'Hod', zh: '榮耀', x: -1, y: 5 },
  { number: 9, name: 'Yesod', zh: '基礎', x: 0, y: 6 },
  { number: 10, name: 'Malkuth', zh: '王國', x: 0, y: 8 },
]

export interface TreePath {
  number: number
  from: number
  to: number
}

// 22 條路徑（附錄 A 的「連接」欄）。托特把皇帝、星星的字母對調，但路徑的位置不變：
// 第 15 路徑還是 2–6、第 28 路徑還是 7–9，只是走在上面的牌不同（由後端的 card.path 決定）
export const TREE_PATHS: readonly TreePath[] = [
  { number: 11, from: 1, to: 2 },
  { number: 12, from: 1, to: 3 },
  { number: 13, from: 1, to: 6 },
  { number: 14, from: 2, to: 3 },
  { number: 15, from: 2, to: 6 },
  { number: 16, from: 2, to: 4 },
  { number: 17, from: 3, to: 6 },
  { number: 18, from: 3, to: 5 },
  { number: 19, from: 4, to: 5 },
  { number: 20, from: 4, to: 6 },
  { number: 21, from: 4, to: 7 },
  { number: 22, from: 5, to: 6 },
  { number: 23, from: 5, to: 8 },
  { number: 24, from: 6, to: 7 },
  { number: 25, from: 6, to: 9 },
  { number: 26, from: 6, to: 8 },
  { number: 27, from: 7, to: 8 },
  { number: 28, from: 7, to: 9 },
  { number: 29, from: 7, to: 10 },
  { number: 30, from: 8, to: 9 },
  { number: 31, from: 8, to: 10 },
  { number: 32, from: 9, to: 10 },
]

export function sephirahOf(number: number) {
  return SEPHIROT.find((s) => s.number === number)
}

export function treePathOf(number: number) {
  return TREE_PATHS.find((p) => p.number === number)
}

// 把質點換算成畫布座標：中心線在 centerX，左右柱離中心 xUnit，每一層高 yUnit，最上面從 top 開始
export function treeLayout(options: { centerX: number; top: number; xUnit: number; yUnit: number }) {
  const point = (number: number) => {
    const s = sephirahOf(number)
    if (!s) return { x: options.centerX, y: options.top }
    return { x: options.centerX + s.x * options.xUnit, y: options.top + s.y * options.yUnit }
  }
  return {
    point,
    nodes: SEPHIROT.map((s) => ({ ...s, ...point(s.number) })),
    paths: TREE_PATHS.map((p) => ({ ...p, a: point(p.from), b: point(p.to) })),
  }
}
