<script setup lang="ts">
// 欄數用 container query（@container／@md: 這類）照元件自己的寬度決定，不照螢幕寬度：放進日記頁的半寬欄也不會擠壞（2026-11-20）
// 2026-12-19 重新整理版面：結論卡（多空票數）→ 價位地圖（由高到低、現價夾在中間）＋部位 → 怎麼做 → 要注意 → 判斷依據（不計分的收起來）
import { computed, ref } from 'vue'
import HelpTip from '../HelpTip.vue'
import MarketAdviceLevel from './MarketAdviceLevel.vue'

import { addMarketAlert } from '../../lib/marketAlerts'
import { formatNumber } from '../../lib/marketChart'
import type { MarketAdvice, MarketAdviceEvidence, MarketAlert, MarketItem } from '../../types'

// 操作建議：後端依技術面、回測、策略、機器學習以固定規則算出來的結論。文字全來自後端。
// 分「短中期（5～20 天）」與「長期（半年以上）」兩份，版面相同，只有價位那一區不同；舊版後端沒有長期時不顯示切換
const props = defineProps<{
  advice: MarketAdvice
  // 一鍵設定價位提醒要用到標的資訊
  item?: MarketItem
  // 使用者的平均成本（有持股才有）：價位地圖標出來，並換算碰到出場點時相對成本的損益
  avgCost?: number | null
}>()

// 一鍵把停損或目標價設成提醒：key 是價格，值是設定狀態
const alertState = ref<Record<string, 'saving' | 'saved' | string>>({})

async function setAlert(condition: 'above' | 'below', price: number, note: string) {
  const item = props.item
  if (!item) return
  const key = `${condition}-${price}`
  alertState.value = { ...alertState.value, [key]: 'saving' }
  try {
    await addMarketAlert({
      target: {
        symbol: item.symbol,
        code: item.code,
        exchange: item.exchange ?? null,
        market: item.market,
        kind: item.kind,
        name: item.name,
      },
      condition,
      price,
      note,
    })
    alertState.value = { ...alertState.value, [key]: 'saved' }
  } catch (error) {
    alertState.value = { ...alertState.value, [key]: error instanceof Error ? error.message : '設定失敗' }
  }
}

// 按鈕的狀態；失敗時回到 idle（可以再按一次），錯誤訊息由 alertError 另外顯示
function alertStatus(condition: 'above' | 'below', price: number): 'idle' | 'saving' | 'saved' {
  const state = alertState.value[`${condition}-${price}`]
  return state === 'saving' || state === 'saved' ? state : 'idle'
}

function alertError(condition: MarketAlert['condition'], price: number) {
  const state = alertState.value[`${condition}-${price}`]
  return state && state !== 'saving' && state !== 'saved' ? state : ''
}

type Mode = 'short' | 'long'
const MODES = [
  { key: 'short', label: '短中期（5～20 天）' },
  { key: 'long', label: '長期（半年以上）' },
] as const
const mode = ref<Mode>('short')
const long = computed(() => props.advice.longTerm ?? null)
// 目前顯示的那一份（結論、怎麼做、依據、風險的欄位兩份相同）
const view = computed(() => (mode.value === 'long' && long.value ? long.value : props.advice))
const price = computed(() => props.item?.quote.price ?? null)

// 年線提醒：現價在年線上就提醒「跌破」、在下就提醒「站回」
const yearLineCondition = computed<'above' | 'below'>(() =>
  (price.value ?? 0) >= (long.value?.keyLevel.price ?? 0) ? 'below' : 'above',
)
const yearLineNote = computed(() => (yearLineCondition.value === 'below' ? '跌破年線（長期轉弱）' : '站回年線（長期轉強）'))

// 台灣習慣：偏多紅、偏空綠
const STANCE_STYLES: Record<MarketAdvice['stance'], string> = {
  bullish: 'border-up-hue/40 bg-up-hue/15 text-up-ink',
  bearish: 'border-down-hue/40 bg-down-hue/15 text-down-ink',
  neutral: 'border-tint/20 bg-tint/10 text-ink',
}

function directionMark(direction: number) {
  if (direction > 0) return { text: '偏多', cls: 'text-up' }
  if (direction < 0) return { text: '偏空', cls: 'text-down' }
  return { text: '中性', cls: 'text-ink-muted' }
}

// 多空票數：列入判斷的依據裡幾項偏多、幾項偏空（結論卡的長條）
const votes = computed(() => {
  const counted = view.value.evidence.filter((e) => e.counted)
  const bull = counted.filter((e) => e.direction > 0).length
  const bear = counted.filter((e) => e.direction < 0).length
  return { bull, bear, total: bull + bear }
})

// 判斷依據：列入判斷的直接列出，只列出參考的（不計分）收進折疊區，依群組分組
function groupBy(list: MarketAdviceEvidence[]) {
  const map = new Map<string, MarketAdviceEvidence[]>()
  for (const item of list) map.set(item.group, [...(map.get(item.group) ?? []), item])
  return [...map.entries()]
}
const countedGroups = computed(() => groupBy(view.value.evidence.filter((e) => e.counted)))
const referenceItems = computed(() => view.value.evidence.filter((e) => !e.counted))
const referenceGroups = computed(() => groupBy(referenceItems.value))

// ---- 價位地圖（短中期）：出場點、近期低點、現價、目標／減碼點由高到低排；% 用後端給的，舊版後端沒有時用現價換算 ----
type LadderRow =
  | { kind: 'now'; price: number }
  | { kind: 'cost'; price: number; pct: number | null }
  | { kind: 'anchor'; price: number; label: string }
  | { kind: 'stop'; price: number; pct: number | null; label: string }
  | { kind: 'target'; price: number; pct: number | null; label: string; index: number }

const pctFrom = (value: number) => (price.value ? Math.round(((value - price.value) / price.value) * 1000) / 10 : null)

const ladder = computed<LadderRow[]>(() => {
  const levels = props.advice.levels
  const rows: LadderRow[] = levels.targets.map((target, index) => ({
    kind: 'target',
    price: target.price,
    pct: target.pct ?? pctFrom(target.price),
    label: target.label,
    index,
  }))
  if (price.value !== null) rows.push({ kind: 'now', price: price.value })
  const anchor = levels.stopLoss.anchor
  if (anchor) rows.push({ kind: 'anchor', price: anchor.price, label: anchor.label })
  // 均價那一列的 % 是「現價相對你的成本」（帳上漲跌），不是離現價多遠
  if (props.avgCost && price.value !== null)
    rows.push({ kind: 'cost', price: props.avgCost, pct: Math.round(((price.value - props.avgCost) / props.avgCost) * 1000) / 10 })
  rows.push({ kind: 'stop', price: levels.stopLoss.price, pct: levels.stopLoss.pct ?? pctFrom(levels.stopLoss.price), label: levels.stopLoss.label })
  return rows.sort((a, b) => b.price - a.price)
})

// 碰到出場點時，相對使用者成本的漲跌 %（只算價格，不含手續費與股利）
const stopVsCost = computed(() => {
  if (!props.avgCost) return null
  return Math.round(((props.advice.levels.stopLoss.price - props.avgCost) / props.avgCost) * 1000) / 10
})

const DOT_STYLES = {
  now: 'bg-ink border-ink',
  cost: 'bg-surface border-accent-hue',
  anchor: 'bg-surface border-ink-muted',
  stop: 'bg-down-hue border-down-hue',
  target: 'bg-up-hue border-up-hue',
} as const

// 減碼點有兩個時標「第 1／第 2」
function targetTitle(index: number) {
  const name = props.advice.levels.targetsLabel
  return props.advice.levels.targets.length > 1 ? `${name}（${index === 0 ? '第一個' : '第二個'}）` : name
}
</script>

<template>
  <div class="@container space-y-4">
    <!-- 短中期／長期切換 -->
    <div v-if="long" class="flex flex-wrap gap-1.5" role="group" aria-label="建議的期間">
      <button
        v-for="option in MODES"
        :key="option.key"
        type="button"
        class="cursor-pointer border-2 px-3 py-1 text-button transition active:translate-x-[2px] active:translate-y-[2px] font-pixel"
        :class="mode === option.key ? 'border-accent-hue/40 bg-accent-hue/15 text-accent' : 'border-tint/15 text-ink-muted hover:bg-tint/10'"
        :aria-pressed="mode === option.key"
        @click="mode = option.key"
      >
        {{ option.label }}
      </button>
    </div>

    <!-- 結論：方向、信心、期間，一句總結，多空票數 -->
    <div class="space-y-3 border-2 border-tint/10 bg-tint/5 p-3 sm:p-4">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span class="flex items-center gap-1.5">
          <span class="border-2 px-3 py-1 text-subtitle font-semibold" :class="STANCE_STYLES[view.stance]">
            {{ view.stanceLabel }}
          </span>
          <HelpTip :term="mode === 'long' ? 'longTerm' : 'stance'" />
        </span>
        <span class="flex items-center gap-1.5 text-body text-ink-soft">信心 <span class="font-semibold text-ink">{{ view.confidenceLabel }}</span> <HelpTip term="confidence" /></span>
        <span class="flex items-center gap-1.5 text-body text-ink-muted">適用 {{ view.horizon }}<HelpTip v-if="mode === 'short'" term="horizon" /></span>
      </div>
      <p class="text-body text-ink-soft">{{ view.summary }}</p>
      <!-- 多空票數：紅是偏多、綠是偏空（台灣習慣），長度是列入判斷的項數 -->
      <div v-if="votes.total" class="space-y-1">
        <div class="flex h-2.5 w-full overflow-hidden bg-tint/10" role="img" :aria-label="`列入判斷的依據：${votes.bull} 項偏多、${votes.bear} 項偏空`">
          <div class="h-full bg-up-hue/80" :style="{ width: `${(votes.bull / votes.total) * 100}%` }" />
          <div class="h-full bg-down-hue/80" :style="{ width: `${(votes.bear / votes.total) * 100}%` }" />
        </div>
        <p class="flex justify-between text-caption tabular-nums">
          <span class="text-up">偏多 {{ votes.bull }} 項</span>
          <span class="text-down">偏空 {{ votes.bear }} 項</span>
        </p>
      </div>
    </div>

    <!-- 短中期和長期結論相反：說明各自給誰看（兩個分頁都顯示） -->
    <p v-if="advice.horizonNote" class="border-2 border-info-hue/30 bg-info-hue/10 px-3 py-2 text-body text-ink">
      {{ advice.horizonNote }}
    </p>

    <!-- 長期的關鍵價位：只有年線 -->
    <div v-if="mode === 'long' && long" class="grid gap-3 @2xl:grid-cols-2">
      <div class="border-2 border-accent-hue/20 bg-accent-hue/5 p-3">
        <p class="flex items-center gap-1.5 text-body text-accent">關鍵價位：年線 <HelpTip term="yearLine" /></p>
        <MarketAdviceLevel
          class="mt-1"
          :price="long.keyLevel.price"
          :pct="pctFrom(long.keyLevel.price)"
          :label="item ? `現價 ${formatNumber(item.quote.price)}，${item.quote.price >= long.keyLevel.price ? '在年線之上' : '在年線之下'}` : undefined"
          tone="accent"
          :can-alert="!!item"
          :state="alertStatus(yearLineCondition, long.keyLevel.price)"
          :error="alertError(yearLineCondition, long.keyLevel.price)"
          @alert="setAlert(yearLineCondition, long.keyLevel.price, yearLineNote)"
        />
      </div>
      <!-- 建議部位：手機標題與內容同一行（省高度），寬一點時上下排 -->
      <div class="flex items-baseline justify-between gap-3 border-2 border-tint/10 bg-tint/5 p-3 @md:block">
        <p class="flex shrink-0 items-center gap-1.5 text-body text-ink-muted">建議部位 <HelpTip term="position" /></p>
        <p class="text-right text-body font-medium text-ink @md:mt-1 @md:text-left">{{ long.positionSize }}</p>
      </div>
    </div>

    <!-- 短中期：價位地圖＋部位 -->
    <div v-else class="grid gap-3 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section class="border-2 border-tint/10 bg-tint/5 p-3" aria-label="價位地圖">
        <p class="flex items-center gap-1.5 text-body font-medium text-ink">價位地圖 <HelpTip term="priceMap" /></p>
        <p class="mt-0.5 text-caption text-ink-muted">由高到低，右邊是離現價多少</p>
        <!-- 左邊一條直線串起所有價位：現價是實心白點，出場點綠、目標／減碼點紅、參考低點空心 -->
        <ol class="relative mt-3 space-y-3 before:absolute before:bottom-2 before:left-[0.4rem] before:top-2 before:w-0.5 before:bg-tint/15">
          <li v-for="row in ladder" :key="`${row.kind}-${row.price}`" class="relative pl-7">
            <span class="absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border-2" :class="DOT_STYLES[row.kind]" aria-hidden="true" />
            <!-- 現價 -->
            <div v-if="row.kind === 'now'" class="flex items-baseline justify-between gap-3 border-y border-dashed border-tint/20 py-1">
              <span class="text-body font-semibold text-ink">現價</span>
              <span class="text-subtitle font-semibold tabular-nums text-ink">{{ formatNumber(row.price) }}</span>
            </div>
            <!-- 使用者的平均成本 -->
            <div v-else-if="row.kind === 'cost'" class="flex items-baseline justify-between gap-3 text-body">
              <span class="shrink-0 whitespace-nowrap text-accent">你的均價</span>
              <span class="text-right tabular-nums text-ink">
                {{ formatNumber(row.price) }}
                <span v-if="row.pct !== null" class="ml-1 text-caption text-ink-muted">（帳上 <span :class="row.pct >= 0 ? 'text-up' : 'text-down'">{{ row.pct > 0 ? '+' : '' }}{{ formatNumber(row.pct, 1) }}%</span>）</span>
              </span>
            </div>
            <!-- 出場點參考的近期低點（不能設提醒，只是說明出場點為什麼在這裡） -->
            <div v-else-if="row.kind === 'anchor'" class="flex items-baseline justify-between gap-3 text-body text-ink-muted">
              <span>{{ row.label }}（參考）</span>
              <span class="tabular-nums">{{ formatNumber(row.price) }}</span>
            </div>
            <!-- 出場點 -->
            <div v-else-if="row.kind === 'stop'">
              <p class="flex items-center gap-1.5 text-body text-down-ink">{{ advice.levels.stopLossLabel }} <HelpTip term="stopLoss" /></p>
              <MarketAdviceLevel
                class="mt-0.5"
                :price="row.price"
                :pct="row.pct"
                :label="row.label"
                tone="down"
                :can-alert="!!item"
                :state="alertStatus('below', row.price)"
                :error="alertError('below', row.price)"
                @alert="setAlert('below', row.price, `${advice.levels.stopLossLabel}：${row.label}`)"
              />
              <p v-if="stopVsCost !== null" class="mt-1 text-caption text-ink-muted">
                以你的均價算，碰到這裡是 <span class="tabular-nums" :class="stopVsCost >= 0 ? 'text-up' : 'text-down'">{{ stopVsCost > 0 ? '+' : '' }}{{ formatNumber(stopVsCost, 1) }}%</span>（不含手續費與股利）
              </p>
            </div>
            <!-- 目標價／反彈減碼點 -->
            <div v-else>
              <p class="flex items-center gap-1.5 text-body text-danger">{{ targetTitle(row.index) }} <HelpTip v-if="row.index === 0" term="targets" /></p>
              <MarketAdviceLevel
                class="mt-0.5"
                :price="row.price"
                :pct="row.pct"
                :label="row.label"
                tone="up"
                :can-alert="!!item"
                :state="alertStatus('above', row.price)"
                :error="alertError('above', row.price)"
                @alert="setAlert('above', row.price, `${advice.levels.targetsLabel}：${row.label}`)"
              />
            </div>
          </li>
        </ol>
      </section>

      <!-- 部位：建議部位、部位上限（每次最多賠 1%）、風險報酬比 -->
      <section class="space-y-3 border-2 border-tint/10 bg-tint/5 p-3" aria-label="建議部位">
        <div>
          <p class="flex items-center gap-1.5 text-body text-ink-muted">建議部位 <HelpTip term="position" /></p>
          <p class="mt-1 text-subtitle font-semibold text-ink">{{ advice.positionSize }}</p>
        </div>
        <div v-if="advice.sizing" class="border-t border-tint/10 pt-3">
          <p class="flex items-center gap-1.5 text-body text-ink-muted">部位上限 <HelpTip term="positionSizing" /></p>
          <p class="mt-1 text-body text-ink">
            最多放總資金的 <span class="text-subtitle font-semibold tabular-nums">{{ advice.sizing.maxPositionPct }}%</span>
          </p>
          <p class="mt-1 text-caption text-ink-muted">{{ advice.sizing.text }}</p>
        </div>
        <div v-if="advice.levels.riskReward !== null" class="border-t border-tint/10 pt-3">
          <p class="flex items-center gap-1.5 text-body text-ink-muted">風險報酬比 <HelpTip term="riskReward" /></p>
          <p class="mt-1 text-body">
            <span class="text-subtitle font-semibold tabular-nums" :class="advice.levels.riskReward >= 1.5 ? 'text-up' : advice.levels.riskReward < 1 ? 'text-down' : 'text-ink'">
              {{ advice.levels.riskReward }}
            </span>
            <span class="ml-2 text-caption text-ink-muted">可能賺的空間是可能賠的 {{ advice.levels.riskReward }} 倍</span>
          </p>
        </div>
      </section>
    </div>

    <!-- 怎麼做 -->
    <div class="grid gap-3 @sm:grid-cols-2">
      <div class="border-2 border-accent-hue/20 bg-accent-hue/5 p-3">
        <p class="text-body font-medium text-accent">還沒進場</p>
        <p class="mt-1 text-body text-ink">{{ view.forNew }}</p>
      </div>
      <div class="border-2 border-accent-hue/20 bg-accent-hue/5 p-3">
        <p class="text-body font-medium text-accent">已經持有</p>
        <p class="mt-1 text-body text-ink">{{ view.forHolders }}</p>
      </div>
    </div>

    <!-- 要注意：接下來的事件（短中期才有）＋風險 -->
    <section
      v-if="view.risks.length || (mode === 'short' && advice.events?.length)"
      class="space-y-2 border-2 border-accent-hue/25 bg-accent-hue/5 p-3"
      aria-label="要注意"
    >
      <p class="text-body font-medium text-accent">要注意</p>
      <ul class="space-y-1.5 text-body text-ink">
        <template v-if="mode === 'short'">
          <li v-for="event in advice.events ?? []" :key="`${event.kind}-${event.date}`" class="flex gap-2">
            <span class="shrink-0 border border-accent-hue/40 px-1.5 text-caption text-accent">{{ event.kind === 'exDividend' ? '除權息' : '營收' }}</span>
            <span class="min-w-0">{{ event.text }}</span>
          </li>
        </template>
        <li v-for="risk in view.risks" :key="risk" class="flex gap-2">
          <span class="shrink-0 border border-tint/20 px-1.5 text-caption text-ink-muted">風險</span>
          <span class="min-w-0">{{ risk }}</span>
        </li>
      </ul>
    </section>

    <!-- 判斷依據：列入判斷的直接列出；只列出參考的收起來 -->
    <div class="space-y-2">
      <p class="flex items-center gap-1.5 text-body font-medium text-ink-muted">判斷依據 <HelpTip term="evidence" /></p>
      <div v-for="[group, items] in countedGroups" :key="group" class="space-y-1">
        <p class="text-caption tracking-wide text-ink-muted">{{ group }}</p>
        <ul class="space-y-1 text-body">
          <li v-for="item in items" :key="item.label" class="flex gap-2">
            <span class="w-[2.5em] flex-shrink-0 whitespace-nowrap font-medium" :class="directionMark(item.direction).cls">
              {{ directionMark(item.direction).text }}
            </span>
            <span class="min-w-0 text-ink-soft">
              {{ item.label }}
              <span v-if="item.detail" class="block text-caption text-ink-muted">{{ item.detail }}</span>
            </span>
          </li>
        </ul>
      </div>
      <p v-if="!countedGroups.length" class="text-body text-ink-muted">沒有列入判斷的依據。</p>

      <details v-if="referenceItems.length" class="border-2 border-tint/10">
        <summary class="cursor-pointer px-3 py-2 text-body text-ink-soft hover:bg-tint/5">另外 {{ referenceItems.length }} 項只列出參考（不計分）</summary>
        <div class="space-y-2 px-3 pb-3">
          <div v-for="[group, items] in referenceGroups" :key="group" class="space-y-1">
            <p class="text-caption tracking-wide text-ink-muted">{{ group }}</p>
            <ul class="space-y-1 text-body">
              <li v-for="item in items" :key="item.label" class="flex gap-2">
                <span class="w-[2.5em] flex-shrink-0 whitespace-nowrap text-ink-muted">不計</span>
                <span class="min-w-0 text-ink-soft">
                  {{ item.label }}<span v-if="item.direction" class="ml-1 text-caption" :class="directionMark(item.direction).cls">（{{ directionMark(item.direction).text }}）</span>
                  <span v-if="item.detail" class="block text-caption text-ink-muted">{{ item.detail }}</span>
                </span>
              </li>
            </ul>
          </div>
        </div>
      </details>
    </div>

    <p v-if="mode === 'long' && long" class="text-caption text-ink-muted">
      長期建議由固定規則計算：年線的位置與方向、近一年和大盤比、過去一直抱著的報酬，台股個股再加上估值與營收。歷史表現不代表未來，存股前請再確認公司基本面。
    </p>
    <p v-else class="text-caption text-ink-muted">
      這份建議由固定規則計算：長期趨勢（年線、離一年高點）、均線排列、在這檔標的有歷史優勢的訊號、法人與融資。用歷史資料驗證過，偏多之後確實比較常漲，但差距不大；歷史表現不代表未來，出場點請確實執行。
    </p>
  </div>
</template>
