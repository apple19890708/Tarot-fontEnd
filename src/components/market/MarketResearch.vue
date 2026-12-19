<script setup lang="ts">
// 欄數用 container query（@container／@md: 這類）照元件自己的寬度決定，不照螢幕寬度：放進日記頁的半寬欄也不會擠壞（2026-11-20）
import { computed } from 'vue'
import DataTable from '../DataTable.vue'
import HelpTip from '../HelpTip.vue'

import MarketBacktestChart from './MarketBacktestChart.vue'
import MarketPredictionChart from './MarketPredictionChart.vue'
import MarketStrategyChart from './MarketStrategyChart.vue'
import { formatNumber, formatSigned } from '../../lib/marketChart'
import { signalGlossaryKeys } from '../../lib/marketGlossary'
import type { MarketResearch, MarketSignalBacktest, MarketStrategyResult } from '../../types'

// 歷史回測、策略比較、機器學習預測。數字全由後端算好，這裡只排版、貼標籤與上色。
// 用語一律白話（看的人不一定學過技術分析）：年化→平均每年、最大回落→最慘時從高點跌、買進持有→買了一直抱著。
const props = defineProps<{
  research: MarketResearch
}>()

function pct(value: number | null | undefined, digits = 1) {
  return value === null || value === undefined ? '—' : `${formatNumber(value, digits)}%`
}

function trendClass(value: number | null | undefined) {
  if (!value) return 'text-ink-soft'
  return value > 0 ? 'text-up' : 'text-down'
}

// ---- 訊號回測：每個訊號的 10 日上漲機率和基準比 ----
// 結論用後端的 verdict（依出現次數算合理範圍）；舊版後端沒有時，退回「差 5 個百分點」
type Edge = 'better' | 'same' | 'worse'
const EDGE_LABELS: Record<Edge, string> = { better: '比平常更常漲', same: '跟平常差不多', worse: '比平常更常跌' }
const EDGE_STYLES: Record<Edge, string> = {
  better: 'border-up-hue/40 bg-up-hue/10 text-up-ink',
  same: 'border-tint/15 bg-tint/5 text-ink-soft',
  worse: 'border-down-hue/40 bg-down-hue/10 text-down-ink',
}

const baselineOf = (days: number) => props.research.backtest?.baseline.find((b) => b.days === days) ?? null
const baseline10 = computed(() => baselineOf(10)?.winRate ?? null)

const win10 = (signal: MarketSignalBacktest) => signal.horizons.find((h) => h.days === 10) ?? null

function diffOf(signal: MarketSignalBacktest) {
  const rate = win10(signal)?.winRate
  if (rate === null || rate === undefined || baseline10.value === null) return null
  return rate - baseline10.value
}

// null：不列入（次數太少、前後期相反，旁邊另有標籤）
function edgeOf(signal: MarketSignalBacktest): Edge | null {
  if (signal.verdict) {
    if (!signal.verdict.counted) return null
    return signal.verdict.direction > 0 ? 'better' : signal.verdict.direction < 0 ? 'worse' : 'same'
  }
  const diff = diffOf(signal)
  if (diff === null) return null
  if (diff >= 5) return 'better'
  if (diff <= -5) return 'worse'
  return 'same'
}

// 10 天上漲機會的顏色：比平常高紅、低綠（台股慣例），一樣灰。只看高低；算不算有優勢由旁邊的標籤表達
function winRateClass(signal: MarketSignalBacktest) {
  const diff = diffOf(signal)
  if (diff === null || Math.abs(diff) < 0.05) return 'text-ink'
  return diff > 0 ? 'text-up' : 'text-down'
}

// 平均漲跌：正的寫「漲」、負的寫「跌」
function moveText(value: number | null | undefined) {
  if (value === null || value === undefined) return '—'
  if (value === 0) return '持平'
  return `${value > 0 ? '漲' : '跌'} ${formatNumber(Math.abs(value), 2)}%`
}

// 重點整理：只算次數夠多的訊號
const signalCounts = computed(() => {
  const counts: Record<Edge, number> = { better: 0, same: 0, worse: 0 }
  // 原本「次數太少」和「前後期相反」合在一起寫成「次數太少看不出來」，0050 的 5 個裡其實都是次數夠、但前後期相反（2026-12-19），分開算
  let few = 0
  let mixed = 0
  for (const signal of props.research.backtest?.signals ?? []) {
    const edge = edgeOf(signal)
    if (!signal.sufficient) few += 1
    else if (!edge) mixed += 1
    else counts[edge] += 1
  }
  return { ...counts, few, mixed }
})

// 列入操作建議計分的訊號（和操作建議分頁的「歷史回測」依據是同一批，每個 0.5 分）
const countedSignals = computed(() => (props.research.backtest?.signals ?? []).filter((s) => s.verdict?.counted && s.verdict.direction !== 0))

// ---- 策略回測：每個照規則買賣的做法和「買了一直抱著」比總報酬 ----
const buyHold = computed(() => props.research.strategies?.strategies.find((s) => s.key === 'buyHold') ?? null)
const activeStrategies = computed(() =>
  [...(props.research.strategies?.strategies ?? [])]
    .filter((s) => s.key !== 'buyHold')
    .sort((a, b) => (b.totalReturn ?? -Infinity) - (a.totalReturn ?? -Infinity)),
)
const bestStrategy = computed(() => activeStrategies.value[0] ?? null)

function beatsBuyHold(strategy: MarketStrategyResult): boolean | null {
  const base = buyHold.value?.totalReturn
  if (strategy.totalReturn === null || base === null || base === undefined) return null
  return strategy.totalReturn > base
}

const BEAT_LABELS = { true: '比一直抱著賺', false: '不如一直抱著' } as const

// 停損列的白話說明：新版後端是「依波動調整」（ATR 倍數，帶今天換算的 %），舊版（Cloud Run 還沒更新時）是固定 %
const stopRule = computed(() => {
  const s = props.research.strategies
  if (!s) return null
  if (s.stopAtrMultiple) return s.stopNowPct ? `比買進價跌約 ${s.stopNowPct}% 就賣` : '跌太多就賣'
  if (s.stopLossPct) return `比買進價跌 ${s.stopLossPct}% 就賣`
  return null
})

// 小表的數字只留一位小數，手機上兩欄才不會擠在一起
const signed1 = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${formatNumber(value, 1)}%`

// ---- 電腦模型：分析成績差多少、今天把機率往上推／往下拉最多的因素 ----
const accuracyGap = computed(() =>
  props.research.prediction ? props.research.prediction.testAccuracy - props.research.prediction.baselineAccuracy : 0,
)
const topFactors = computed(() => {
  const factors = (props.research.prediction?.factors ?? []).filter((f) => f.contribution !== null && f.contribution !== 0)
  const byImpact = [...factors].sort((a, b) => Math.abs(b.contribution!) - Math.abs(a.contribution!))
  return {
    up: byImpact.filter((f) => f.contribution! > 0).slice(0, 3),
    down: byImpact.filter((f) => f.contribution! < 0).slice(0, 3),
  }
})
</script>

<template>
  <div class="@container space-y-6">
    <!-- ── 重點整理 ── -->
    <section class="space-y-2 border-2 border-accent-hue/25 bg-accent-hue/5 p-3 sm:p-4">
      <p class="text-body font-semibold text-accent">重點整理</p>
      <dl class="space-y-2.5 text-body">
        <div v-if="research.backtest" class="space-y-1">
          <dt class="text-ink-muted">現在出現的這些現象，過去出現後多半漲還是跌？</dt>
          <dd class="flex flex-wrap items-center gap-1.5">
            <span v-if="signalCounts.better" class="border px-1.5 text-caption" :class="EDGE_STYLES.better">{{ EDGE_LABELS.better }} {{ signalCounts.better }} 個</span>
            <span v-if="signalCounts.same" class="border px-1.5 text-caption" :class="EDGE_STYLES.same">{{ EDGE_LABELS.same }} {{ signalCounts.same }} 個</span>
            <span v-if="signalCounts.worse" class="border px-1.5 text-caption" :class="EDGE_STYLES.worse">{{ EDGE_LABELS.worse }} {{ signalCounts.worse }} 個</span>
            <span v-if="signalCounts.mixed" class="text-caption text-ink-muted">早期和近期結果相反 {{ signalCounts.mixed }} 個</span>
            <span v-if="signalCounts.few" class="text-caption text-ink-muted">次數太少看不出來 {{ signalCounts.few }} 個</span>
          </dd>
          <dd class="text-caption text-ink-muted">
            <template v-if="countedSignals.length">
              其中 {{ countedSignals.map((s) => `${s.label} ${s.value}`).join('、') }} 有列入操作建議的計分（每個 0.5 分）。
            </template>
            <template v-else>沒有一個訊號明顯比平常更常漲或更常跌，操作建議沒有用到這裡的訊號。</template>
          </dd>
        </div>
        <div v-if="bestStrategy" class="space-y-1">
          <dt class="text-ink-muted">
            照固定規則買賣，有比一直抱著好嗎？
            <!-- 起算日要寫出來（2026-11-12 使用者問：自己 20 元買、現在 13 元，「一直抱著」是從哪天算？）：
                 兩邊都是從回測起點那天收盤買進，不是使用者自己的買進價，不寫會被當成「我抱著會是這個報酬」 -->
            <span v-if="research.strategies" class="block text-caption">
              兩邊都從 {{ research.strategies.from }} 收盤買進起算，到 {{ research.strategies.to }}；不是你自己的買進價
            </span>
          </dt>
          <!-- 兩個數字各一行、名稱靠左數字靠右，結論標籤在下面一行。原本寫成一整句（「…賺最多 +97.31%，一直抱著是 +267.34%」），
               手機上句子從中間斷開、逗號掉到下一行開頭，數字也對不齊（2026-11-12 使用者回報） -->
          <dd class="space-y-1">
            <!-- 「最賺」只在照規則買賣的做法裡比，買了一直抱著另外列，避免「最賺卻不如抱著」的矛盾說法 -->
            <p class="flex items-baseline justify-between gap-3">
              <span class="min-w-0 text-ink">照規則買賣最賺：{{ bestStrategy.label }}</span>
              <span class="shrink-0 tabular-nums" :class="trendClass(bestStrategy.totalReturn)">{{ formatSigned(bestStrategy.totalReturn, '%') }}</span>
            </p>
            <p v-if="buyHold" class="flex items-baseline justify-between gap-3">
              <span class="min-w-0 text-ink">買了一直抱著</span>
              <span class="shrink-0 tabular-nums" :class="trendClass(buyHold.totalReturn)">{{ formatSigned(buyHold.totalReturn, '%') }}</span>
            </p>
            <p v-if="beatsBuyHold(bestStrategy) !== null">
              <span class="border px-1.5 text-caption" :class="beatsBuyHold(bestStrategy) ? EDGE_STYLES.better : EDGE_STYLES.worse">
                {{ beatsBuyHold(bestStrategy) ? '照規則買賣比較好' : '一直抱著比較好' }}
              </span>
            </p>
          </dd>
        </div>
        <div v-if="research.prediction" class="space-y-1">
          <dt class="text-ink-muted">電腦預測 {{ research.prediction.horizon }} 天後會漲嗎？</dt>
          <dd class="flex flex-wrap items-center gap-1.5">
            <span class="text-ink">上漲機率</span>
            <span class="tabular-nums text-ink">{{ pct(research.prediction.probabilityUp) }}</span>
            <span class="border px-1.5 text-caption" :class="research.prediction.reliable ? EDGE_STYLES.better : EDGE_STYLES.same">
              {{ research.prediction.reliable ? '模型預測，可以參考' : '模型預測，僅供參考' }}
            </span>
          </dd>
        </div>
      </dl>
    </section>

    <!-- ── 訊號回測 ── -->
    <section v-if="research.backtest" class="space-y-3">
      <div>
        <h4 class="flex items-center gap-1.5 text-subtitle font-semibold text-ink">特定現象出現後歷史表現 <HelpTip term="backtest" /></h4>
        <p class="mt-1 text-body text-ink-muted">
          翻這檔股票近 5 年的日 K：每次出現下面這些現象（連續好幾天只算出現的第一天）之後，股價多半是漲還是跌？再和同一段期間「不看任何現象、每個交易日都買」的結果比，明顯比較常漲，這個現象才值得參考。
        </p>
      </div>

      <!-- 平常的上漲機率：所有現象的比較基準 -->
      <div class="space-y-1 border-2 border-tint/10 bg-tint/[0.03] px-3 py-2 text-body tabular-nums">
        <p class="text-ink-muted">比較基準：同期間每個交易日都以收盤價買進，N 個交易日後收盤價比買進價高的比例</p>
        <p class="flex flex-wrap gap-x-4 gap-y-1 text-ink">
          <span v-for="base in research.backtest.baseline" :key="base.days">{{ base.days }} 個交易日後 {{ pct(base.winRate) }}</span>
        </p>
      </div>

      <!-- 每個現象一列：標題、結論、10 天後上漲的機會 vs 平常；5／10／20 天與最慘的一次收在「細節」裡。
           原本每張卡片都印一大段「合理範圍」的說明，一檔有六七個現象就要捲很久（2026-12-19），說明改放進標題旁的「?」 -->
      <p class="flex items-center gap-1.5 text-caption text-ink-muted">
        黃條是出現後 10 天上漲的機會，白線是平常；下面細條是合理範圍<HelpTip term="backtestInterval" />
      </p>
      <ul class="space-y-2">
        <li
          v-for="signal in research.backtest.signals"
          :key="signal.key"
          class="space-y-2 border-2 border-tint/10 bg-tint/5 p-3"
          :class="signal.sufficient ? '' : 'opacity-75'"
        >
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="font-semibold text-ink">{{ signal.label }} {{ signal.value }}</span>
            <HelpTip v-if="signalGlossaryKeys([signal]).length" :terms="signalGlossaryKeys([signal])" />
            <span v-if="edgeOf(signal) && signal.sufficient" class="border px-1.5 text-caption" :class="EDGE_STYLES[edgeOf(signal)!]">
              {{ EDGE_LABELS[edgeOf(signal)!] }}
            </span>
            <span v-if="signal.verdict?.counted && signal.verdict.direction !== 0" class="border border-accent-hue/40 px-1.5 text-caption text-accent">列入操作建議</span>
            <span v-if="!signal.sufficient" class="border border-accent-hue/40 px-1.5 text-caption text-accent">次數太少，參考就好</span>
            <span v-if="signal.consistent === false" class="border border-accent-hue/40 px-1.5 text-caption text-accent">早期和近期結果相反</span>
            <span v-if="signal.verdict?.reason === 'horizonConflict'" class="border border-accent-hue/40 px-1.5 text-caption text-accent">5／20 天方向相反</span>
            <span class="ml-auto text-caption tabular-nums text-ink-muted">5 年內出現 {{ signal.occurrences }} 次</span>
          </div>

          <!-- 主要比較：10 天後上漲的機會 vs 平常 -->
          <div>
            <div class="flex flex-wrap items-baseline justify-between gap-x-3 text-body tabular-nums">
              <span class="text-ink-muted">
                出現後 10 天上漲的機會
                <span class="ml-1 text-subtitle font-semibold" :class="winRateClass(signal)">{{ pct(win10(signal)?.winRate) }}</span>
              </span>
              <span class="text-ink-muted">平常 {{ pct(baseline10) }}<template v-if="signal.verdict?.interval">・合理範圍 {{ pct(signal.verdict.interval.low, 0) }}～{{ pct(signal.verdict.interval.high, 0) }}</template></span>
            </div>
            <!-- 長條：這個現象之後的上漲機會；白線：平常；下方細條：依出現次數估的合理範圍 -->
            <div class="relative mt-1.5 h-2.5 bg-tint/10" aria-hidden="true">
              <div class="h-full bg-accent-hue/70" :style="{ width: `${win10(signal)?.winRate ?? 0}%` }" />
              <div v-if="baseline10 !== null" class="absolute -top-1 h-[calc(100%+0.5rem)] w-0.5 bg-ink" :style="{ left: `${baseline10}%` }" />
            </div>
            <div v-if="signal.verdict?.interval" class="relative mt-1 h-1" aria-hidden="true">
              <div
                class="absolute h-full bg-ink-muted/60"
                :style="{ left: `${signal.verdict.interval.low}%`, width: `${signal.verdict.interval.high - signal.verdict.interval.low}%` }"
              />
            </div>
          </div>

          <details class="group">
            <summary class="cursor-pointer text-caption text-ink-soft hover:text-ink">看 5／10／20 天的細節</summary>
            <div class="mt-2 space-y-2">
              <dl class="grid grid-cols-3 gap-2 text-body tabular-nums">
                <div v-for="h in signal.horizons" :key="h.days" class="border border-tint/10 px-2 py-1.5">
                  <dt class="text-caption text-ink-muted">過 {{ h.days }} 天</dt>
                  <dd class="text-ink">{{ pct(h.winRate) }} 會漲</dd>
                  <dd class="text-caption">平均 <span :class="trendClass(h.avgReturn)">{{ moveText(h.avgReturn) }}</span></dd>
                </div>
              </dl>
              <p class="text-caption tabular-nums text-ink-muted">
                10 天內最慘的一次：<span :class="trendClass(win10(signal)?.worst)">{{ moveText(win10(signal)?.worst) }}</span>
              </p>
            </div>
          </details>
          <p v-if="signal.consistent === false && signal.periods" class="text-caption tabular-nums text-accent">
            早期出現後 {{ pct(signal.periods.early.winRate) }} 會漲（當時平常 {{ pct(signal.periods.early.baseline) }}），
            近期變成 {{ pct(signal.periods.late.winRate) }}（當時平常 {{ pct(signal.periods.late.baseline) }}），前後相反，可能只是剛好碰上，僅供參考。
          </p>
        </li>
      </ul>

      <details class="border-2 border-tint/10">
        <summary class="cursor-pointer px-3 py-2 text-body text-ink-soft hover:bg-tint/5">看 5／10／20 天的完整對照圖</summary>
        <div class="p-3">
          <MarketBacktestChart :backtest="research.backtest" />
        </div>
      </details>
    </section>

    <!-- ── 策略回測 ── -->
    <section v-if="research.strategies" class="space-y-3">
      <div>
        <h4 class="flex items-center gap-1.5 text-subtitle font-semibold text-ink">照規則買賣的模擬 <HelpTip term="strategies" /></h4>
        <p class="mt-1 text-body text-ink-muted">
          假設從 {{ research.strategies.from }} 到 {{ research.strategies.to }}（約 {{ research.strategies.years }} 年）都照一套固定規則買賣，最後會賺多少？
          每次買賣都已扣掉手續費和稅（來回約 {{ research.strategies.roundTripCost }}%）。拿來和「買了就一直抱著」（圖上的虛線）比，照規則買賣還賺得比較少，就沒必要這樣操作。
        </p>
      </div>
      <MarketStrategyChart :strategies="research.strategies" />

      <!-- 對照組：買了一直抱著 -->
      <div v-if="buyHold" class="space-y-1 border-2 border-tint/10 bg-tint/[0.03] px-3 py-2 text-body tabular-nums">
        <p class="text-ink-muted">對照組：一開始買進，之後都不賣</p>
        <p class="flex flex-wrap gap-x-4 gap-y-1 text-ink">
          <span>總共 <span :class="trendClass(buyHold.totalReturn)">{{ formatSigned(buyHold.totalReturn, '%') }}</span></span>
          <span>平均每年 <span :class="trendClass(buyHold.annualReturn)">{{ formatSigned(buyHold.annualReturn, '%') }}</span></span>
          <span>最慘時從高點跌了 <span class="text-down">{{ pct(buyHold.maxDrawdown === null ? null : Math.abs(buyHold.maxDrawdown), 2) }}</span></span>
        </p>
      </div>

      <ul class="space-y-2">
        <!-- 卡片放在 MarketPanel 的面板與卡片裡：固定欄照「這張卡＋外層」的半透明層數疊（--sticky-layers），用 ROW_TINT（只以 surface 混色）會比卡片深一塊（2026-12-19） -->
        <li
          v-for="s in activeStrategies"
          :key="s.key"
          class="space-y-2.5 border-2 border-tint/10 bg-tint/5 p-3 [--sticky-layers:linear-gradient(color-mix(in_srgb,var(--c-tint)_5%,transparent),color-mix(in_srgb,var(--c-tint)_5%,transparent)),var(--panel-layers,none)]"
        >
          <!-- 標題列：名稱＋白話說明放進「?」；標籤（含現在該持有或空手）一律同一排換行，手機上不會只剩一個靠右的孤字 -->
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="flex items-center gap-1.5 font-semibold text-ink">
              {{ s.label }}
              <HelpTip v-if="s.plain" :entry="{ title: s.label, body: s.plain }" />
            </span>
            <span v-if="beatsBuyHold(s) !== null" class="border px-1.5 text-caption" :class="beatsBuyHold(s) ? EDGE_STYLES.better : EDGE_STYLES.worse">
              {{ BEAT_LABELS[`${beatsBuyHold(s)!}`] }}
            </span>
            <span v-if="s.robust === true" class="border border-accent-hue/40 px-1.5 text-caption text-accent">前後兩段都比抱著好</span>
            <span class="border border-tint/15 px-1.5 text-caption text-ink-soft">現在應該{{ s.holdingNow ? '持有' : '空手' }}</span>
          </div>
          <p class="text-body text-info">規則：{{ s.description }}</p>

          <dl class="grid grid-cols-2 gap-2 text-body tabular-nums @lg:grid-cols-4">
            <div class="border border-tint/10 px-2 py-1.5">
              <dt class="text-caption text-ink-muted">總共賺</dt>
              <dd class="font-semibold" :class="trendClass(s.totalReturn)">{{ formatSigned(s.totalReturn, '%') }}</dd>
            </div>
            <div class="border border-tint/10 px-2 py-1.5">
              <dt class="text-caption text-ink-muted">平均每年</dt>
              <dd :class="trendClass(s.annualReturn)">{{ formatSigned(s.annualReturn, '%') }}</dd>
            </div>
            <div class="border border-tint/10 px-2 py-1.5">
              <dt class="text-caption text-ink-muted">最慘時從高點跌了</dt>
              <dd class="text-down">{{ pct(s.maxDrawdown === null ? null : Math.abs(s.maxDrawdown), 2) }}</dd>
            </div>
            <div class="border border-tint/10 px-2 py-1.5">
              <dt class="text-caption text-ink-muted">買賣幾次／幾成有賺</dt>
              <dd class="text-ink">{{ s.trades }} 次／{{ pct(s.tradeWinRate) }}</dd>
            </div>
          </dl>

          <!-- 停損版本與分段檢查：原本是一長串句子，手機上數字被拆行很難對照，改成「照規則／一直抱著」兩欄的小表。
               列名只寫白話，細節放第二行小字；數字一位小數、不換行，兩欄之間的間距由 DataTable 的精簡樣式給 -->
          <!-- 第一欄有說明小字（停損的規則、分段日期），DataTable 預設第一欄不換行會把整張表撐寬、數字欄被推出卡片（2026-11-12 手機破版）。
               這張表的第一欄改成可以換行，最少 8em；數字欄維持不換行 -->
          <DataTable variant="compact" class="text-ink-soft">
            <template #head>
              <tr>
                <th class="w-full">總共賺</th>
                <th class="whitespace-nowrap align-top">照規則</th>
                <th class="whitespace-nowrap align-top">一直抱著</th>
              </tr>
            </template>
              <!-- 全期間放第一列，下面的停損、分段都和它對照 -->
              <tr>
                <td class="min-w-[8em] whitespace-normal">全期間</td>
                <td class="whitespace-nowrap align-top" :class="trendClass(s.totalReturn)">{{ signed1(s.totalReturn) }}</td>
                <td class="whitespace-nowrap align-top" :class="trendClass(buyHold?.totalReturn)">{{ signed1(buyHold?.totalReturn) }}</td>
              </tr>
              <tr v-if="s.withStop && stopRule">
                <td class="min-w-[8em] whitespace-normal">
                  <span class="inline-flex items-center gap-1">加上停損 <HelpTip term="strategyStopLoss" /></span>
                  <span class="block text-ink-muted">
                    {{ stopRule }}<template v-if="s.withStop.stops !== undefined">，賣過 {{ s.withStop.stops }} 次</template>，最慘從高點跌
                    <span class="text-down">{{ pct(s.withStop.maxDrawdown === null ? null : Math.abs(s.withStop.maxDrawdown)) }}</span>
                  </span>
                </td>
                <td class="whitespace-nowrap align-top" :class="trendClass(s.withStop.totalReturn)">{{ signed1(s.withStop.totalReturn) }}</td>
                <!-- 一直抱著本來就不賣，加停損就變成「跌一次就永遠出場」，沒有可比的數字 -->
                <td class="whitespace-nowrap align-top text-ink-muted">不適用</td>
              </tr>
              <template v-if="s.periods && research.strategies.splitDate">
                <tr>
                  <td class="min-w-[8em] whitespace-normal">
                    <span class="inline-flex items-center gap-1">前段 <HelpTip term="strategySplit" /></span>
                    <span class="block text-ink-muted">{{ research.strategies.splitDate }} 以前</span>
                  </td>
                  <td class="whitespace-nowrap align-top" :class="trendClass(s.periods.early.totalReturn)">{{ signed1(s.periods.early.totalReturn) }}</td>
                  <td class="whitespace-nowrap align-top" :class="trendClass(s.periods.early.buyHold)">{{ signed1(s.periods.early.buyHold) }}</td>
                </tr>
                <tr>
                  <td class="min-w-[8em] whitespace-normal">
                    後段
                    <span class="block text-ink-muted">{{ research.strategies.splitDate }} 以後</span>
                  </td>
                  <td class="whitespace-nowrap align-top" :class="trendClass(s.periods.late.totalReturn)">{{ signed1(s.periods.late.totalReturn) }}</td>
                  <td class="whitespace-nowrap align-top" :class="trendClass(s.periods.late.buyHold)">{{ signed1(s.periods.late.buyHold) }}</td>
                </tr>
              </template>
          </DataTable>
        </li>
      </ul>
    </section>

    <!-- ── 機器學習 ── -->
    <section v-if="research.prediction" class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <h4 class="flex items-center gap-1.5 text-subtitle font-semibold text-ink">電腦模型預測 <HelpTip term="prediction" /></h4>
        <span class="border-2 px-2 py-0.5 text-caption" :class="research.prediction.reliable ? EDGE_STYLES.better : EDGE_STYLES.same">
          {{ research.prediction.reliable ? '模型預測，可以參考' : '模型預測，僅供參考' }}
        </span>
      </div>
      <ul class="list-disc space-y-1 pl-5 text-body text-ink-muted marker:text-warn">
        <li>讓電腦看這檔股票過去的走勢資料，學著預測「{{ research.prediction.horizon }} 天後的收盤會不會比今天高」。</li>
        <li>
          再拿電腦沒看過的 {{ research.prediction.testFrom }} 到 {{ research.prediction.testTo }}（{{ research.prediction.testSamples }} 天）來分析，看預測對幾成。
        </li>
        <li>對照組是「每次都預測比較常發生的那一邊」，至少能預測對一半。電腦要比對照組準，它給的機率才有參考價值。</li>
      </ul>

      <div class="grid gap-3 @sm:grid-cols-2">
        <!-- 上漲機率：50% 在中間，左邊偏跌、右邊偏漲，白點是電腦給的機率；不可靠時數字變灰變小 -->
        <div class="border-2 border-tint/10 bg-tint/5 p-3">
          <p class="text-body text-ink-muted">電腦認為 {{ research.prediction.horizon }} 天後上漲的機率</p>
          <p
            class="mt-1 font-semibold tabular-nums"
            :class="research.prediction.reliable ? 'text-display text-ink' : 'text-title text-ink-muted'"
          >
            {{ pct(research.prediction.probabilityUp) }}
          </p>
          <div class="relative mt-3 h-2 w-full" aria-hidden="true">
            <div class="absolute inset-y-0 left-0 w-1/2 bg-down-hue/30" />
            <div class="absolute inset-y-0 right-0 w-1/2 bg-up-hue/30" />
            <div class="absolute -top-1 left-1/2 h-4 w-0.5 -translate-x-1/2 bg-ink-muted/70" />
            <div
              v-if="research.prediction.probabilityUp !== null"
              class="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink"
              :style="{ left: `${research.prediction.probabilityUp}%` }"
            />
          </div>
          <p class="mt-1.5 flex justify-between text-caption text-ink-muted">
            <span class="text-down">← 比較可能跌</span><span>50%</span><span class="text-up">比較可能漲 →</span>
          </p>
        </div>

        <!-- 分析成績：直接寫出比「每次預測同一邊」多或少預測對幾個百分點 -->
        <div class="border-2 border-tint/10 bg-tint/5 p-3">
          <p class="text-body text-ink-muted">分析時預測對的比例</p>
          <div class="mt-2 space-y-2 text-body">
            <div>
              <div class="flex justify-between text-ink"><span>電腦</span><span class="tabular-nums">{{ pct(research.prediction.testAccuracy) }}</span></div>
              <div class="mt-1 h-2 w-full bg-tint/5"><div class="h-2 bg-accent-hue/70" :style="{ width: `${research.prediction.testAccuracy}%` }" /></div>
            </div>
            <div>
              <div class="flex justify-between text-ink-muted"><span>每次預測同一邊</span><span class="tabular-nums">{{ pct(research.prediction.baselineAccuracy) }}</span></div>
              <div class="mt-1 h-2 w-full bg-tint/5"><div class="h-2 bg-ink-muted/50" :style="{ width: `${research.prediction.baselineAccuracy}%` }" /></div>
            </div>
          </div>
          <p
            class="mt-2 text-body tabular-nums"
            :class="accuracyGap > 0 ? 'text-up-ink' : 'text-down-ink'"
          >
            電腦比每次預測同一邊{{ accuracyGap > 0 ? '多' : '少' }}預測對 {{ formatNumber(Math.abs(accuracyGap), 1) }} 個百分點<template v-if="!research.prediction.reliable">，這個機率不要參考</template>
          </p>
          <!-- 贏了一點但在誤差內：說明為什麼還是不可靠（後端給的合理範圍；舊版後端沒有） -->
          <p v-if="research.prediction.accuracyInterval && research.prediction.effectiveSamples" class="mt-1 text-caption tabular-nums text-ink-muted">
            預測的是 {{ research.prediction.horizon }} 天後的漲跌，相鄰幾天的答案幾乎一樣，獨立的測試只有約 {{ research.prediction.effectiveSamples }} 次；
            準確率的合理範圍是 {{ pct(research.prediction.accuracyInterval.low) }}～{{ pct(research.prediction.accuracyInterval.high) }}，整段都高於「每次預測同一邊」才算可以參考。
          </p>
        </div>
      </div>

      <!-- 今天的因素：把機率往上推、往下拉最多的各 3 個 -->
      <div v-if="topFactors.up.length || topFactors.down.length" class="grid gap-3 @sm:grid-cols-2">
        <div class="border-2 border-up-hue/20 bg-up-hue/5 p-3">
          <p class="text-body font-medium text-danger">今天讓電腦覺得會漲的原因</p>
          <ol class="mt-2 list-decimal space-y-1 pl-5 text-body text-ink">
            <li v-for="factor in topFactors.up" :key="factor.key">{{ factor.plain || factor.label }}</li>
            <li v-if="!topFactors.up.length" class="list-none text-ink-muted">沒有</li>
          </ol>
        </div>
        <div class="border-2 border-down-hue/20 bg-down-hue/5 p-3">
          <p class="text-body font-medium text-down-ink">今天讓電腦覺得會跌的原因</p>
          <ol class="mt-2 list-decimal space-y-1 pl-5 text-body text-ink">
            <li v-for="factor in topFactors.down" :key="factor.key">{{ factor.plain || factor.label }}</li>
            <li v-if="!topFactors.down.length" class="list-none text-ink-muted">沒有</li>
          </ol>
        </div>
      </div>

      <p v-if="research.prediction.marketContext" class="text-body text-ink-muted">
        電腦有一起參考{{ research.prediction.marketContext.label }}的走勢；不參考的話預測對
        {{ pct(research.prediction.marketContext.accuracyWithoutMarket) }}，
        {{
          research.prediction.testAccuracy > research.prediction.marketContext.accuracyWithoutMarket
            ? '參考大盤後比較準。'
            : '參考了也沒有比較準，這檔股票短期的漲跌和大盤關係不大。'
        }}
      </p>

      <details class="border-2 border-tint/10">
        <summary class="cursor-pointer px-3 py-2 text-body text-ink-soft hover:bg-tint/5">看所有因素的影響大小</summary>
        <div class="p-3">
          <p class="mb-2 text-caption text-ink-muted">往右（紅）是今天把機率往上推，往左（綠）是往下拉；越長影響越大。</p>
          <MarketPredictionChart :prediction="research.prediction" />
        </div>
      </details>
      <p class="text-caption text-ink-muted">
        幾天內的漲跌本來就很難預測，能比對照組多預測對幾成就算不錯；沒有比較準的時候，這個機率看看就好，不要拿來決定買賣。
      </p>
    </section>
  </div>
</template>
