// 今日星空（v30 3-4、3-14）的顯示用小工具：查詢時間對齊、台北時間、第幾旬。
// 星空本身由後端算（astronomy-engine），前端不重算

const TEN_MINUTES = 10 * 60 * 1000

// /sky?at= 要帶時間時先對齊到 10 分鐘：後端以 10 分鐘為一段計算，同一段的網址一樣，瀏覽器快取才用得上（3-14）
export function alignSkyTime(date: Date) {
  return new Date(Math.floor(date.getTime() / TEN_MINUTES) * TEN_MINUTES).toISOString()
}

const TAIPEI_TIME = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// 「12/4 12:00」：後端回的 at 是 UTC，畫面一律用台北時間（3-4）
export function taipeiTimeLabel(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const parts = Object.fromEntries(TAIPEI_TIME.formatToParts(date).map((p) => [p.type, p.value]))
  return `${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`
}

const PARTS = ['第一旬', '第二旬', '第三旬']

// 旬編號 0～35 → 該星座的第幾旬
export function decanPartLabel(decan: number) {
  return PARTS[((decan % 3) + 3) % 3]!
}
