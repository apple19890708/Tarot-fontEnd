import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// GitHub Pages 的網址帶 repo 名稱作為子路徑，打包時要有 base，否則資源會 404。
// 開發伺服器維持 '/'，不然本機要打 localhost:5173/Tarot-fontEnd/ 才進得去。
// 部署到別的地方（例如自訂網域或 Render）時，用 VITE_BASE_PATH=/ 覆蓋。
const GITHUB_PAGES_BASE = '/Tarot-fontEnd/'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? process.env.VITE_BASE_PATH || GITHUB_PAGES_BASE : '/',
  plugins: [vue(), tailwindcss()],
  build: {
    // 首頁 JS 大小預算（scripts/js-budget.mjs）要靠 manifest 找出首頁一定會下載的 chunk
    manifest: true,
    // 唯一超過 500KB 的是匯出 PDF 的 recordPdf（jspdf＋html2canvas-pro），只有按「匯出 PDF」才載入，不影響首頁。
    // 首頁真正會下載多少改由 scripts/js-budget.mjs 把關，這裡把警告門檻放到 700KB，避免每次 build 都出現同一則警告
    chunkSizeWarningLimit: 700,
  },
  server: {
    port: 5173,
    proxy: {
      // 預設連本機後端 4000；Claude 測試時用 API_PROXY_TARGET 指到自己的後端，避免干擾開發中的伺服器
      '/api': process.env.API_PROXY_TARGET || 'http://localhost:4000',
      // 牌卡圖片由後端的 /cards 靜態提供
      '/cards': process.env.API_PROXY_TARGET || 'http://localhost:4000',
      // 雷諾曼（v27）、托特（v30）的牌面由後端的 /lenormand、/thoth 靜態提供（一層 .svg）。前端也有 /lenormand、
      // /lenormand/records、/thoth、/thoth/records 這些頁面，所以只轉 .svg 檔（^ 開頭是正規表示式），
      // 開發時重新整理這些頁面才不會被轉去後端（原本的 ^/lenormand/.+ 會把 /lenormand/records 也轉走）
      '^/(lenormand|thoth)/[^/]+\\.svg$': process.env.API_PROXY_TARGET || 'http://localhost:4000',
    },
  },
}))
