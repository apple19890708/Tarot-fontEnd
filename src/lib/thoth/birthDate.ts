// 本命旬的出生日期（v30 D6）：只存在這台瀏覽器（使用者勾「記住」時），不存帳號、不送後端。
// 後端只收換算後的旬編號（zodiac.ts 的 birthDecanPayload）。讀寫失敗（私密瀏覽、被封鎖）就當成沒記住
const STORAGE_KEY = 'thoth.birthDate'
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function loadBirthDate() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved && ISO_DATE.test(saved) ? saved : ''
  } catch {
    return ''
  }
}

// date 是空字串時清掉
export function saveBirthDate(date: string) {
  try {
    if (date && ISO_DATE.test(date)) localStorage.setItem(STORAGE_KEY, date)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // 存不了就只在這次有效
  }
}
