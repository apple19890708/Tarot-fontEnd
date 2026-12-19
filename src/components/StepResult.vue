<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { AI_TABLE_CLASS, READING_PROSE, renderAiMarkdown } from '../lib/aiMarkdown'
import { canUseAi, isLoggedIn } from '../lib/auth'

import BackToTop from './BackToTop.vue'
import ExportButton from './ExportButton.vue'
import NarrationFeedback from './NarrationFeedback.vue'
import PixelChevron from './PixelChevron.vue'
import ReadingAnalysisPanel from './ReadingAnalysisPanel.vue'
import ResultHeading from './ResultHeading.vue'
import SkeletonBlock from './SkeletonBlock.vue'
import SpreadLayout from './SpreadLayout.vue'

// 股市圖表（chart.js、hammerjs 縮放）只有股市諮詢與量化分析才用得到，分開載入（2026-11-26 前端優化 3）：
// 原本靜態 import，首頁一打開就多下載約 120KB（gzip）。寫法照 JournalView 的 JournalTimeline
const MarketPanel = asyncPanel(() => import('./MarketPanel.vue'))
const QuantPanel = asyncPanel(() => import('./QuantPanel.vue'))
// 追問區在結果頁最下面、抽完牌才用得到，晚點載入（首頁 JS 預算 190 KB，2026-12-11 加「選已抽的牌」時只剩 0.1 KB）
const FollowUpPanel = asyncPanel(() => import('./FollowUpPanel.vue'), 'h-48 w-full')
import { asyncPanel } from '../lib/asyncPanel'
import type { NarrationView } from '../lib/useTarotNarration'
import { CARD_IMAGE_HEIGHT, CARD_IMAGE_WIDTH, cardImageUrl, cardSrcset } from '../lib/cardStyle'
import { prefersReducedMotion, scrollParentOf, smoothScrollToElement } from '../lib/motion'
import { tarotExport } from '../lib/recordExport'
import { provideSectionNav, type SectionNavItem } from '../lib/sectionNav'
import type { FollowUpController } from '../lib/useFollowUps'
import type {
  Element,
  MarketSnapshot,
  MarketStatus,
  NarrationFeedback as NarrationFeedbackData,
  ReadingResponse,
  SaveStatus,
  Spread,
} from '../types'

const props = defineProps<{
  reading: ReadingResponse
  // 結果回傳的 spread 只有基本欄位，排列圖需要完整定義（positions / layout）
  resultSpread: Spread | null
  // AI 解讀的狀態、文字與操作（見 lib/useTarotNarration 的 NarrationView）
  narration: NarrationView
  // 回顧舊紀錄時沒有「重抽／重新開始」可言，由外層自己放刪除與返回
  hideFlowActions?: boolean
  // 保存紀錄；回顧舊紀錄時不給（本來就已經是紀錄了）
  saveStatus?: SaveStatus
  saveError?: string
  // 回顧「我的紀錄」時為 true：這筆本來就是紀錄，重新產生會取代裡面的解讀
  isRecord?: boolean
  // 股市諮詢：結果頁順序是「AI 股市分析 → 牌面輔助 → 牌義 → 行情與分析（最下面）」，不顯示一般塔羅的判斷依據與結語
  stockMode?: boolean
  market?: MarketSnapshot | null
  marketStatus?: MarketStatus
  marketError?: string
  // 回顧紀錄時顯示的是當時存下來的行情
  marketIsSaved?: boolean
  // 抽牌追問（v23）：補充牌區在 AI 解讀下面，AI 的回答放在各個追問底下（都在 FollowUpPanel 裡）。沒給就不顯示
  followUp?: FollowUpController
  // 這次結果對應的紀錄 id（還沒保存是空字串）。有 id 才顯示 AI 解讀的回饋（v25）
  readingId?: string
  // 占卜當下的結果頁：最下面放「匯出」（我的紀錄的匯出按鈕在外層的標題列，這裡不放）
  exportable?: boolean
}>()

const emit = defineEmits<{
  restart: []
  redraw: []
  saveReading: []
  refreshMarket: []
}>()

// 判斷依據：還沒有 AI 解讀時預設展開；解讀開始出現就自動收合，讓位給解讀。
// 只在「出現」時收合，文字被清空時不自動展開 —— 按重新產生會先清空舊文字，
// 那時把下方整片判斷依據展開、等新文字出來又收起，整頁高度大起大落，畫面就會亂跳。
const analysisOpen = ref(!props.narration.text)
watch(
  () => Boolean(props.narration.text),
  (hasText) => {
    if (hasText) analysisOpen.value = false
  },
)

// AI 解讀的收合。開始產生新的解讀時一律展開，否則按了重新產生卻什麼都看不到
const narrationOpen = ref(true)
watch(
  () => props.narration.status,
  (status) => {
    if (status === 'loading') narrationOpen.value = true
  },
)

const narrationEl = ref<HTMLElement | null>(null)

// 回饋：重新產生後是新的一篇，回饋從頭來；換一筆紀錄時用那筆原本的回饋。
// 用 key 換一個新的回饋元件，元件裡的狀態就不會帶到另一篇
const feedbackInitial = ref<NarrationFeedbackData | null>(props.narration.feedback ?? null)
const feedbackRound = ref(0)
watch(
  () => props.narration.feedback,
  (value) => {
    feedbackInitial.value = value ?? null
  },
)
watch(
  () => props.narration.status,
  (status) => {
    if (status === 'loading') {
      feedbackInitial.value = null
      feedbackRound.value += 1
    }
  },
)
const feedbackKey = computed(() => `${props.readingId}-${feedbackRound.value}-${feedbackInitial.value?.value ?? ''}`)

function scrollToNarrationTop() {
  const el = narrationEl.value
  if (!el) return
  smoothScrollToElement(el)
}

// 讀到一半收合時，區塊開頭可能已經捲出畫面上方；收起來後把畫面帶回開頭，不會停在不相干的地方
function toggleNarration() {
  narrationOpen.value = !narrationOpen.value
  if (!narrationOpen.value && narrationEl.value && narrationEl.value.getBoundingClientRect().top < (scrollParentOf(narrationEl.value)?.getBoundingClientRect().top ?? 0)) {
    scrollToNarrationTop()
  }
}

// 重新產生：先把畫面帶回 AI 解讀的開頭，再開始產生，使用者看得到新的解讀從頭長出來
function regenerateNarration() {
  narrationOpen.value = true
  const el = narrationEl.value
  if (el) smoothScrollToElement(el)
  props.narration.request?.()
}

// 未登入時按鈕照樣顯示，點了會先存快照再帶去登入頁
const saveLabel = computed(() => {
  if (props.saveStatus === 'saving') {
    return '保存中…'
  }
  if (props.saveStatus === 'saved') {
    return '已保存'
  }
  return isLoggedIn.value ? '保存紀錄' : '保存紀錄（需登入）'
})

// AI 回覆是 Markdown；轉 HTML、DOMPurify 清理、方向表上色、分區卡片都在 renderAiMarkdown
const narrationHtml = computed(() => renderAiMarkdown(props.narration.text, { sections: true }))

// 這次結果已經是一筆紀錄：首頁按過保存，或是在「我的紀錄」裡回顧
const isRecorded = computed(() => props.isRecord || props.saveStatus === 'saved')

const isNarrating = computed(
  () => props.narration.status === 'loading' || props.narration.status === 'streaming',
)

const courtRoles = computed(() => {
  const roles = new Map<number, string>()
  props.reading.analysis?.courts.forEach((court) => {
    roles.set(court.index, court.role === 'person' ? '人物' : '性格／行動')
  })
  return roles
})

// ── 浮動選單的「跳到段落」──
// 段落用 data-nav 標在模板上，選單打開時才收集，哪些段落有出現完全照畫面走，不在這裡重寫 v-if 條件。
const rootEl = ref<HTMLElement | null>(null)
const analysisWrapEl = ref<HTMLElement | null>(null)
const analysisDetailsEl = ref<HTMLElement | null>(null)

// 判斷依據收合時，裡面的段落高度是 0；要先展開、等展開動畫跑完再捲，不然會停在錯的位置
function waitForExpand(el: HTMLElement) {
  if (prefersReducedMotion()) return nextTick()
  return new Promise<void>((resolve) => {
    const done = () => {
      el.removeEventListener('transitionend', onEnd)
      clearTimeout(fallback)
      resolve()
    }
    const onEnd = (event: TransitionEvent) => {
      if (event.target === el && event.propertyName === 'grid-template-rows') done()
    }
    el.addEventListener('transitionend', onEnd)
    // 動畫 500ms；transitionend 沒觸發（例如分頁在背景）也不要卡住
    const fallback = setTimeout(done, 700)
  })
}

async function scrollToSection(el: HTMLElement) {
  // 跳到「AI 解讀」時，收合著就先展開
  if (el === narrationEl.value) narrationOpen.value = true
  const details = analysisDetailsEl.value
  const inAnalysis = el === analysisWrapEl.value || Boolean(details?.contains(el))
  if (inAnalysis && details && !analysisOpen.value) {
    analysisOpen.value = true
    await nextTick()
    await waitForExpand(details)
  }
  // 頂部導覽列不是固定的，只留一點呼吸空間；在日記頁的左欄時捲那一欄
  smoothScrollToElement(el)
}

function collectSections(): SectionNavItem[] {
  const nodes = Array.from(rootEl.value?.querySelectorAll<HTMLElement>('[data-nav]') ?? [])
  // 股市諮詢用 CSS order 重排了區塊，DOM 順序和畫面不同，改照畫面上的位置排
  if (props.stockMode) {
    nodes.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
  }
  return nodes.map((el) => ({
    label: el.dataset.nav ?? '',
    level: el.dataset.navLevel === '2' ? 2 : 1,
    go: () => void scrollToSection(el),
  }))
}

let releaseSectionNav: (() => void) | null = null
onMounted(() => {
  releaseSectionNav = provideSectionNav({ items: collectSections })
})
onBeforeUnmount(() => releaseSectionNav?.())

// ── 匯出（v13 階段 5）──
// AI 還在寫（解讀或追問的回答）時不顯示，避免匯出寫到一半的內容；還沒請 AI 的結果照樣可以匯出牌與分析
const canExport = computed(
  () =>
    !isNarrating.value &&
    !(props.followUp && ['loading', 'streaming'].includes(props.followUp.narrationStatus)),
)
function buildExport() {
  const hasNarration = !['idle', 'ready', 'loading'].includes(props.narration.status)
  return tarotExport({
    reading: props.reading,
    stockMode: props.stockMode,
    narrationText: hasNarration ? props.narration.text : '',
    followUps: props.followUp?.rounds,
    followUpText: props.followUp?.narrationText,
  })
}

function formatElement(element: Element) {
  const map: Record<Element, string> = { fire: '火', water: '水', air: '風', earth: '土' }
  return map[element]
}

function formatOrientation(orientation: 'upright' | 'reversed') {
  return orientation === 'upright' ? '正位' : '逆位'
}

function formatSuit(suit: string | null) {
  if (!suit) {
    return '大阿卡納'
  }
  const map: Record<string, string> = { wands: '權杖', cups: '聖杯', swords: '寶劍', pentacles: '錢幣' }
  return map[suit] || suit
}
</script>

<template>
  <!-- data-nav：浮動選單「跳到段落」的目標（見 lib/sectionNav.ts） -->
  <!-- 用 flex + order：股市諮詢時依序是牌面輔助、牌義、AI 分析、追問、行情與分析（最下面），區塊本身不必寫兩份。
       2026-11-20 使用者要求 AI 分析與追問放在牌義下面（原本在最上面） -->
  <!-- @container：裡面的欄數照這個元件自己的寬度決定，放進日記頁的半寬欄也不會擠（2026-11-20） -->
  <div ref="rootEl" class="@container flex min-w-0 flex-col gap-4 sm:gap-6">
    <!-- 2026-12-14 參考其他塔羅網站：寬容器裡標題置中、問題放大成整頁的主標，牌陣名稱是上面的小標 -->
    <div class="space-y-3 border-b border-tint/10 pb-4 sm:space-y-4 sm:pb-6 @xl:flex @xl:flex-col @xl:items-center @xl:gap-5 @xl:space-y-0 @xl:border-0 @xl:py-6 @xl:text-center">
      <div class="flex min-w-0 flex-wrap items-end justify-between gap-4 @xl:contents">
        <div class="min-w-0">
          <p class="text-[10px] uppercase tracking-[0.2em] text-ink-muted sm:text-xs sm:tracking-[0.35em]">
            {{ stockMode ? 'Market Consult' : 'Reading Result' }}
          </p>
          <h2 class="mt-1.5 text-display font-semibold text-ink sm:mt-2 @xl:text-title @xl:font-normal @xl:tracking-[0.2em] @xl:text-accent">
            {{ stockMode ? `股市諮詢 · ${reading.spread.name}` : reading.spread.name }}
          </h2>
        </div>
        <div v-if="!hideFlowActions" class="flex flex-wrap gap-2 @xl:order-1 @xl:justify-center">
          <!-- 占卜結果預設不留存，按這個才會存進「我的紀錄」 -->
          <button
            v-if="saveStatus"
            class="cursor-pointer border-2 px-3 py-1 text-[14px] transition disabled:cursor-not-allowed disabled:opacity-60 sm:px-4 sm:py-1.5 sm:text-[12px] active:translate-x-[2px] active:translate-y-[2px] font-pixel"
            :class="
              saveStatus === 'saved'
                ? 'border-accent-hue/40 bg-accent-hue/15 text-accent'
                : 'border-accent-hue/30 bg-accent-hue/10 text-accent hover:bg-accent-hue/20'
            "
            type="button"
            :disabled="saveStatus === 'saving' || saveStatus === 'saved'"
            @click="emit('saveReading')"
          >
            {{ saveLabel }}
          </button>
          <button
            class="cursor-pointer border-2 border-tint/15 px-3 py-1 text-[14px] text-ink-soft transition hover:bg-tint/10 sm:px-4 sm:py-1.5 sm:text-[12px] active:translate-x-[2px] active:translate-y-[2px] font-pixel"
            type="button"
            @click="emit('redraw')"
          >
            重抽
          </button>
          <button
            class="cursor-pointer border-2 border-tint/15 px-3 py-1 text-[14px] text-ink-soft transition hover:bg-tint/10 sm:px-4 sm:py-1.5 sm:text-[12px] active:translate-x-[2px] active:translate-y-[2px] font-pixel"
            type="button"
            @click="emit('restart')"
          >
            重新開始
          </button>
        </div>
      </div>

      <!-- 問題是整頁的主詞，放在牌面清單上方並給足字級，不要縮在角落 -->
      <p class="text-subtitle font-medium leading-relaxed text-accent @xl:max-w-[24em] @xl:text-balance @xl:text-display @xl:font-semibold @xl:leading-[1.5] @xl:text-ink">
        {{ reading.question || '未填寫問題，這次抽牌以當下整體能量為主。' }}
      </p>


      <p
        v-if="saveError"
        class="border-2 border-danger-hue/20 bg-danger-hue/10 px-4 py-3 text-sm text-danger"
      >
        {{ saveError }}
      </p>
      <p v-else-if="saveStatus === 'saved'" class="text-sm text-ink-muted">
        已經存進「塔羅紀錄」，之後可以回去重看這次的牌與分析。
      </p>

    </div>

    <!-- 行情與分析：和個股分析彈窗同一種分頁排版（tabs），放在整頁最下面
         （2026-11-12 使用者要求：快速占卜的結果頁還是舊的長條排版，改成和個股分析一樣、移到最下面） -->
    <MarketPanel
      v-if="stockMode"
      data-nav="行情與技術指標"
      class="order-6"
      tabs
      :snapshot="market ?? null"
      :status="marketStatus ?? 'idle'"
      :error="marketError"
      :is-saved="marketIsSaved"
      @refresh="emit('refreshMarket')"
    />

    <div
      v-if="resultSpread"
      :data-nav="stockMode ? '牌面輔助' : '牌陣'"
      class="rounded-[1.5rem] border border-tint/10 bg-sink/45 p-3 sm:p-6 @xl:bg-starry @xl:py-8"
      :class="{ 'order-2': stockMode }"
    >
      <ResultHeading class="mb-6" :title="stockMode ? '牌面輔助' : '牌陣'" />
      <p class="mb-3 text-caption uppercase tracking-[0.3em] text-ink-muted @xl:hidden">
        {{ stockMode ? 'Tarot Guidance' : 'Spread Layout' }}
      </p>
      <p v-if="stockMode" class="mb-4 text-sm leading-7 text-ink-muted">
        牌面不預測價格，只用來提醒這次操作的心態與風險；AI 分析會挑出關鍵的幾張放進判斷裡。
      </p>
      <SpreadLayout :spread="resultSpread" :cards="reading.cards" />
    </div>

    <!-- 2026-12-11 桌機閱讀排版：容器寬度 36rem 以上（@xl，桌機與平板）卡片不再固定高度、不在卡片裡捲動，牌圖放大；
         @3xl 起排兩欄。手機維持原本固定高度、在卡片裡捲（使用者只要求調整桌機） -->
    <ResultHeading title="每張牌的牌義" class="mt-4" :class="{ 'order-3': stockMode }" />
    <!-- 2026-12-14：寬容器裡牌圖固定在卡片左側放大，文字全部在右邊（圖用 absolute、卡片留左內距，手機的結構不用另寫一份） -->
    <div data-nav="每張牌的牌義" class="grid min-w-0 gap-4 @3xl:grid-cols-2 @3xl:gap-5" :class="{ 'order-3': stockMode }">
      <article
        v-for="(entry, index) in reading.cards"
        :key="`${entry.position?.key ?? index}-${entry.card.id}`"
        class="flex h-[24rem] min-w-0 flex-col border-2 bg-sink/45 p-4 @xl:relative @xl:h-auto @xl:min-h-[17rem] @xl:rounded-[1.5rem] @xl:border @xl:p-6 @xl:pl-[10.5rem] @7xl:min-h-[20rem] @7xl:p-7 @7xl:pl-[13rem]"
        :class="reading.analysis?.theme.focusIndex === index ? 'border-accent-hue/40 @xl:shadow-[0_0_0_1px_var(--c-accent-line)]' : 'border-tint/10'"
      >
        <div class="flex min-w-0 flex-shrink-0 items-start justify-between gap-3 @xl:flex-col">
          <div class="flex min-w-0 items-start gap-3">
            <img
              v-if="cardImageUrl(entry.card.image)"
              :src="cardImageUrl(entry.card.image)"
              :srcset="cardSrcset(entry.card.image)"
              sizes="(min-width: 640px) 152px, 46px"
              :width="CARD_IMAGE_WIDTH" :height="CARD_IMAGE_HEIGHT"
              loading="lazy"
              decoding="async"
              :alt="entry.card.nameZh"
              class="h-20 w-[2.9rem] flex-shrink-0 object-cover shadow-lg transition sm:h-24 sm:w-14 @xl:absolute @xl:left-6 @xl:top-6 @xl:h-auto @xl:w-[7.5rem] @xl:rounded-lg @xl:object-contain @xl:shadow-[0_0.75rem_2rem_var(--c-shade)] @xl:ring-1 @xl:ring-accent-hue/30 @7xl:left-7 @7xl:top-7 @7xl:w-[9.5rem]"
              :class="{ 'rotate-180': entry.orientation === 'reversed' }"
            />
            <div class="min-w-0">
              <p class="text-caption tracking-[0.2em] text-accent">
                <span v-if="entry.position" class="mr-1.5 hidden tabular-nums opacity-70 @xl:inline">{{ String(index + 1).padStart(2, '0') }}</span>{{ entry.position?.label ?? `第 ${index + 1} 張` }}
              </p>
              <h3 class="mt-1.5 break-words font-pixel text-[24px] text-ink sm:mt-2 @xl:text-title @xl:font-semibold @xl:[font-family:inherit]">{{ entry.card.nameZh }}</h3>
              <p class="mt-1 break-words text-caption italic text-ink-muted">{{ entry.card.nameEn || formatSuit(entry.card.suit) }}</p>
            </div>
          </div>
          <div class="flex flex-col items-end gap-1 sm:gap-2 @xl:flex-row @xl:flex-wrap @xl:items-center">
            <span class="whitespace-nowrap border-2 border-accent-hue/20 bg-accent-hue/10 px-2 py-0.5 text-caption font-medium text-accent sm:px-3 @xl:rounded-full @xl:border">
              {{ formatOrientation(entry.orientation) }}
            </span>
            <span
              v-if="reading.analysis?.theme.focusIndex === index"
              class="whitespace-nowrap bg-accent-hue px-2 py-0.5 text-caption font-semibold text-surface sm:px-3 @xl:rounded-full"
            >
              焦點牌
            </span>
            <span v-if="entry.card.element" class="whitespace-nowrap bg-tint/8 px-2 py-0.5 text-caption text-ink-soft sm:px-3 @xl:rounded-full">
              {{ formatElement(entry.card.element) }}元素
            </span>
            <span v-if="courtRoles.has(index)" class="whitespace-nowrap bg-tint/8 px-2 py-0.5 text-caption text-ink-soft sm:px-3 @xl:rounded-full">
              {{ courtRoles.get(index) }}
            </span>
          </div>
        </div>

        <!-- 內容區：手機固定卡片高度，超出的牌義在這裡捲動；桌機整張展開 -->
        <div class="mt-4 min-h-0 min-w-0 flex-1 overflow-y-auto pr-1 @xl:mt-4 @xl:overflow-visible @xl:pr-0">
          <!-- 關鍵字：手機是標籤；寬容器改成一行字用「·」隔開，標籤只留給正逆位、元素 -->
          <div class="flex flex-wrap gap-2 @xl:gap-x-0">
            <span
              v-for="keyword in entry.card.keywords.slice(0, 4)"
              :key="keyword"
              class="bg-tint/8 px-3 py-1 text-caption text-ink-soft @xl:bg-transparent @xl:p-0 @xl:text-ink-muted @xl:not-last:after:mx-2 @xl:not-last:after:text-accent @xl:not-last:after:content-['·']"
            >
              {{ keyword }}
            </span>
          </div>

          <!-- 沒有分組牌義時才顯示開場句；有分組時它與「核心訊息」重複 -->
          <p v-if="!entry.meaning?.length" class="mt-4 font-reading text-body leading-[1.85] text-ink-soft">
            {{ entry.interpretation }}
          </p>

          <!-- 完整牌義，依小標題分組 -->
          <div v-if="entry.meaning?.length" class="mt-4 space-y-4 @xl:mt-5">
            <div v-for="(group, groupIndex) in entry.meaning" :key="group.heading" class="min-w-0">
              <p class="text-caption font-semibold tracking-[0.15em] text-accent">
                <span class="mr-1.5" aria-hidden="true">✦</span>{{ group.heading }}
              </p>
              <!-- 第一組是核心訊息，字放大一級 -->
              <ul
                class="mt-1.5 space-y-1 font-reading text-body leading-[1.85] text-ink-soft"
                :class="{ '@xl:text-subtitle @xl:leading-[1.7] @xl:text-ink': groupIndex === 0 }"
              >
                <li v-for="line in group.lines" :key="line">{{ line }}</li>
              </ul>
            </div>
          </div>

          <ul v-else class="mt-4 space-y-2 font-reading text-body leading-[1.85] text-ink-soft">
            <li v-for="highlight in entry.highlights" :key="highlight">{{ highlight }}</li>
          </ul>
        </div>
      </article>
    </div>

    <div
      v-if="narration.status !== 'idle'"
      ref="narrationEl"
      :data-nav="stockMode ? 'AI 股市分析' : 'AI 解讀'"
      class="border-2 border-accent-hue/15 bg-gradient-to-br from-accent-hue/10 via-tint/5 to-up-hue/10 p-4 sm:rounded-[1.75rem] sm:border sm:border-accent-hue/20 sm:p-8"
      :class="{ 'order-4': stockMode }"
    >
      <!--
        有內容（產生中或已產生）時，整個標題列就是收合開關，右邊只放箭頭，和「查看判斷依據」同一個樣子。
        還沒請 AI 解讀時只有一顆按鈕，不需要收合，標題列就是一般文字
      -->
      <component
        :is="narration.status !== 'ready' ? 'button' : 'div'"
        :type="narration.status !== 'ready' ? 'button' : undefined"
        class="flex w-full items-center justify-between gap-3 text-left"
        :class="narration.status !== 'ready' ? 'cursor-pointer sm:-mr-2 sm:w-[calc(100%+0.5rem)]' : ''"
        :aria-expanded="narration.status !== 'ready' ? narrationOpen : undefined"
        :aria-controls="narration.status !== 'ready' ? 'narration-body' : undefined"
        :aria-label="narration.status !== 'ready' ? (narrationOpen ? '收合 AI 解讀' : '展開 AI 解讀') : undefined"
        @click="narration.status !== 'ready' && toggleNarration()"
      >
        <span class="block min-w-0">
          <span class="block text-caption uppercase tracking-[0.3em] text-ink-muted">
            {{ stockMode ? 'Analysis' : 'Reading' }}
          </span>
          <span class="mt-2 block text-title font-semibold text-ink">
            {{ stockMode ? 'AI 股市分析' : '這組牌想說的事' }}
          </span>
        </span>
        <PixelChevron v-if="narration.status !== 'ready'" class="text-ink-muted" :open="narrationOpen" />
      </component>

      <div v-if="narration.status === 'ready'" class="mt-4 space-y-4">
        <p v-if="stockMode" class="text-sm leading-7 text-ink-muted">
          AI 會先逐張解讀這組牌對你這次操作的提醒，再依頁面最下面的即時行情與技術指標，寫出附觸發價位的操作情境與短線判斷。文字會陸續出現，隨時可以停止；完整寫完會自動存進「塔羅紀錄」。
        </p>
        <p v-else class="text-sm leading-7 text-ink-muted">
          想要更完整的白話解讀嗎？AI 會把這組牌串成這件事接下來會怎麼發展，並給出具體的做法。文字會陸續出現，隨時可以停止；完整寫完會自動存進「塔羅紀錄」。
        </p>
        <button
          v-if="canUseAi"
          class="cursor-pointer border-2 border-accent-hue/40 bg-accent-hue/15 px-5 py-2.5 text-[14px] font-medium text-accent transition hover:bg-accent-hue/25 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
          type="button"
          @click="narration.request?.()"
        >
          {{ stockMode ? '請 AI 分析行情' : '請 AI 解讀這組牌' }}
        </button>

        <!-- 未登入：按鈕照樣顯示，點了會帶去登入頁 -->
        <template v-else-if="!isLoggedIn">
          <button
            class="cursor-pointer border-2 border-accent-hue/40 bg-accent-hue/15 px-5 py-2.5 text-[14px] font-medium text-accent transition hover:bg-accent-hue/25 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
            type="button"
            @click="narration.request?.()"
          >
            請 AI 解讀這組牌（需登入）
          </button>
          <p class="text-xs text-ink-muted">
            抽牌與上面的組合分析不需要帳號；AI 解讀會產生費用，所以要登入後才能用。
          </p>
        </template>

        <!-- 已登入但還沒被開通：不要給一個按了也沒用的按鈕 -->
        <template v-else>
          <div class="border-2 border-tint/10 bg-tint/5 px-4 py-3">
            <p class="text-sm font-medium text-ink">AI 解讀尚未開通</p>
            <p class="mt-1 text-xs leading-6 text-ink-muted">
              這項功能需要管理者逐一開通，請聯絡管理者。上面的牌義與組合分析不受影響，可以照常看。
            </p>
          </div>
        </template>
      </div>

      <!-- 和判斷依據一樣用 grid-rows 0fr↔1fr 收合，不必量高度 -->
      <div
        v-else
        id="narration-body"
        class="grid transition-[grid-template-rows,opacity] duration-500 ease-out motion-reduce:transition-none"
        :class="narrationOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'"
        :inert="!narrationOpen"
      >
      <div class="min-h-0 overflow-hidden">
        <div v-if="narration.status === 'loading'" class="mt-4 space-y-5">
          <div class="space-y-2.5">
            <SkeletonBlock class="h-3 w-full" />
            <SkeletonBlock class="h-3 w-11/12" />
            <SkeletonBlock class="h-3 w-4/5" />
          </div>
          <SkeletonBlock class="h-5 w-40" />
          <div class="space-y-2.5">
            <SkeletonBlock class="h-3 w-full" />
            <SkeletonBlock class="h-3 w-10/12" />
            <SkeletonBlock class="h-3 w-full" />
            <SkeletonBlock class="h-3 w-3/5" />
          </div>
        </div>

        <div
          v-if="narration.text"
          :class="[AI_TABLE_CLASS, READING_PROSE]"
          class="mt-4 space-y-4 sm:mt-6 sm:space-y-5"
          v-html="narrationHtml"
        />

        <div
          v-if="isNarrating"
          class="mt-5 flex flex-wrap items-center gap-3 border-t border-tint/10 pt-4"
          aria-live="polite"
        >
          <span class="text-sm text-ink-muted">
            {{ narration.status === 'loading' ? '正在整理這次的解讀…' : 'AI 正在撰寫…' }}
          </span>
          <button
            class="cursor-pointer border-2 border-tint/15 bg-tint/5 px-4 py-1.5 text-[14px] text-ink transition hover:bg-tint/10 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
            type="button"
            @click="narration.stop?.()"
          >
            停止
          </button>
        </div>

        <!--
          解讀完成後也要能重新產生（原本只有停止、失敗時才有按鈕）。
          已是紀錄時，新的那篇完整產生後會直接取代紀錄裡原本那篇，不另開一筆
        -->
        <!--
          不限有沒有開通：重新整理後救回的解讀是「已完成」（2026-11-12 起，以前救回是「已停止」），
          這時登入可能已經過期，只在開通時才顯示的話整列會不見（2026-11-12 使用者回報「重新產生的畫面沒了」）
        -->
        <div
          v-else-if="narration.status === 'done'"
          class="mt-5 flex flex-wrap items-center gap-3 border-t border-tint/10 pt-4"
        >
          <!-- 回饋（v25）：已經是紀錄才有地方存，放在重新產生的上面一列 -->
          <NarrationFeedback
            v-if="readingId"
            :key="feedbackKey"
            class="w-full"
            :reading-id="readingId"
            target="narration"
            :initial="feedbackInitial"
          />
          <template v-if="canUseAi">
            <span class="text-sm leading-7 text-ink-muted">
              <template v-if="narration.saved === true">已更新到這筆紀錄。</template>
              <template v-else-if="narration.saved === false">這篇沒有存進紀錄，可以再產生一次。</template>
              {{ isRecorded ? '重新產生的解讀完成後，會取代紀錄裡的這一篇。' : '不滿意可以重新產生一篇。' }}
            </span>
            <button
              class="cursor-pointer border-2 border-accent-hue/30 bg-accent-hue/10 px-4 py-1.5 text-[14px] font-medium text-accent transition hover:bg-accent-hue/20 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
              type="button"
              @click="regenerateNarration"
            >
              重新產生
            </button>
          </template>
          <!-- 未登入（例如登入過期）：按了先存結果、帶去登入頁，回來還是這一組牌 -->
          <template v-else-if="!isLoggedIn">
            <span class="text-sm leading-7 text-ink-muted">登入已過期或還沒登入，登入後可以重新產生一篇。</span>
            <button
              class="cursor-pointer border-2 border-accent-hue/30 bg-accent-hue/10 px-4 py-1.5 text-[14px] font-medium text-accent transition hover:bg-accent-hue/20 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
              type="button"
              @click="narration.request?.()"
            >
              重新產生（需登入）
            </button>
          </template>
          <span v-else class="text-sm leading-7 text-ink-muted">AI 解讀尚未開通，無法重新產生；請聯絡管理者。</span>
        </div>

        <div
          v-else-if="narration.status === 'stopped' || narration.status === 'error'"
          class="mt-5 flex flex-wrap items-center gap-3 border-t border-tint/10 pt-4"
        >
          <span class="text-sm leading-7 text-ink-muted">
            <template v-if="narration.status === 'stopped'">已停止產生，以上是目前寫出的部分。</template>
            <template v-else-if="stockMode">{{ narration.error }}可以先參考頁面最下面的行情與技術指標，或稍後再試一次。</template>
            <template v-else>{{ narration.error }}可以先參考下方規則分析的結果，或稍後再試一次。</template>
          </span>
          <button
            class="cursor-pointer border-2 border-accent-hue/30 bg-accent-hue/10 px-4 py-1.5 text-[14px] font-medium text-accent transition hover:bg-accent-hue/20 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
            type="button"
            @click="regenerateNarration"
          >
            {{ narration.status === 'stopped' ? '重新產生' : '再試一次' }}
          </button>
        </div>
      </div>
      </div>
    </div>

    <!-- 抽牌追問：補充牌、追問輸入與專屬的 AI 追問按鈕。放在 AI 解讀（這組牌想說的事）下面：
         先看完原本的解讀再追問（2026-11-14 使用者要求；原本接在牌陣下面）。
         未登入時按 AI 追問，和 AI 解讀走同一條路：外層先存好結果再帶去登入頁 -->
    <FollowUpPanel
      v-if="followUp"
      data-nav="追問與補充牌"
      :class="{ 'order-5': stockMode }"
      :follow-up="followUp"
      @request-login="narration.request?.()"
    />

    <!-- 原生 details 收合時沒辦法做動畫，改用 grid-rows 0fr↔1fr 展開收合，不必量高度 -->
    <!-- 股市諮詢不顯示一般塔羅的判斷依據與結語：那一頁的主體是行情與技術分析 -->
    <div v-if="reading.analysis && !stockMode" ref="analysisWrapEl" data-nav="判斷依據">
      <button
        type="button"
        class="flex w-full items-center justify-between border-2 border-tint/10 bg-tint/5 px-4 py-2 text-left text-[14px] text-ink-soft transition hover:bg-tint/10 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
        :aria-expanded="analysisOpen"
        aria-controls="analysis-details"
        @click="analysisOpen = !analysisOpen"
      >
        <span>{{ analysisOpen ? '收合判斷依據' : '查看判斷依據' }}</span>
        <PixelChevron class="text-ink-muted" :open="analysisOpen" />
      </button>
      <div
        id="analysis-details"
        ref="analysisDetailsEl"
        class="grid transition-[grid-template-rows,opacity] duration-500 ease-out motion-reduce:transition-none"
        :class="analysisOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'"
        :inert="!analysisOpen"
      >
        <div class="min-h-0 overflow-hidden">
          <QuantPanel
            v-if="reading.analysis.quant"
            data-nav="整體看起來"
            data-nav-level="2"
            class="mt-3"
            :quant="reading.analysis.quant"
            :cards="reading.cards"
          />
          <ReadingAnalysisPanel class="mt-3" :analysis="reading.analysis" :cards="reading.cards" />
        </div>
      </div>
    </div>

    <div v-if="!stockMode" data-nav="結語" class="border-2 border-accent-hue/10 bg-gradient-to-r from-accent-hue/10 via-tint/5 to-up-hue/10 p-4 sm:rounded-[1.75rem] sm:border sm:border-accent-hue/20 sm:px-8 sm:py-7">
      <p class="text-caption uppercase tracking-[0.3em] text-ink-muted"><span class="mr-1.5 text-accent" aria-hidden="true">✦</span>Guidance</p>
      <p class="mt-3 max-w-[44em] text-body leading-[1.9] text-ink sm:text-subtitle sm:leading-[1.9]">{{ reading.guidance }}</p>
    </div>

    <!-- 匯出：放在整頁最下面（股市諮詢用 order 重排過，要排在行情 order-6 後面） -->
    <div
      v-if="exportable && canExport"
      class="flex flex-wrap items-center gap-3 border-t border-tint/10 pt-4"
      :class="{ 'order-7': stockMode }"
    >
      <ExportButton :build="buildExport" />
      <span class="text-caption text-ink-muted">把這次的牌、分析{{ narration.text ? '與 AI 解讀' : '' }}存成一份檔案。</span>
    </div>

    <!-- 結果頁很長，捲超過一個畫面高就給一顆回頂的按鈕 -->
    <BackToTop />
  </div>
</template>
