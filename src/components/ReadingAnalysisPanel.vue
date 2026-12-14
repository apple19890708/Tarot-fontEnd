<script setup lang="ts">
// 欄數用 container query（@container／@md: 這類）照元件自己的寬度決定，不照螢幕寬度：放進日記頁的半寬欄也不會擠壞（2026-11-20）
import { computed } from 'vue'

import { CARD_IMAGE_HEIGHT, CARD_IMAGE_WIDTH, cardImageUrl, cardSrcset } from '../lib/cardStyle'
import type { Element, NumberStageStep, PairRelation, ReadingAnalysis, ReadingCard, Suit } from '../types'

const props = defineProps<{
  analysis: ReadingAnalysis
  cards: ReadingCard[]
}>()

const SUIT_LABELS: Record<Suit, string> = {
  wands: '權杖',
  cups: '聖杯',
  swords: '寶劍',
  pentacles: '錢幣',
}

const ELEMENT_LABELS: Record<Element, string> = {
  fire: '火',
  water: '水',
  air: '風',
  earth: '土',
}

const COURT_RANK_LABELS: Record<string, string> = {
  page: '侍者',
  knight: '騎士',
  queen: '皇后',
  king: '國王',
}

// 這個徽章講的是元素關係，不是好壞。原本綠配紅會讓人以為綠色＝好事，
// 但旁邊的辭典文字講的是牌義，兩者常常相反。改成不帶褒貶的色系。
const RELATION_STYLES: Record<PairRelation, string> = {
  enhance: 'border-accent-hue/25 bg-accent-hue/8 text-accent/90',
  weaken: 'border-mystic-hue/25 bg-mystic-hue/8 text-mystic-ink/90',
  cause: 'border-info-hue/25 bg-info-hue/8 text-info-ink/90',
  neutral: 'border-tint/15 bg-tint/5 text-ink-muted',
}

// 「整體在說什麼」只留議題性質、花色與宮廷階級
const themeTags = computed(() => {
  const { theme } = props.analysis
  const DOMINANCE_TAGS = { fate: '外在／命運主導', elevated: '大牌比例偏高', personal: '日常／個人可控' }
  const tags = [DOMINANCE_TAGS[theme.dominance] ?? '日常／個人可控']

  theme.dominantSuits.forEach(({ suit, count }) => tags.push(`${SUIT_LABELS[suit]}主導 ×${count}`))
  theme.emphasizedCourtRanks.forEach(({ rank, count }) => tags.push(`${COURT_RANK_LABELS[rank]} ×${count}`))

  return tags
})

// 「元素」區的標籤。數字重複改由「走到哪個階段」講（v11），這裡只留元素與缺少的花色
const elementNumberTags = computed(() => {
  const { theme } = props.analysis
  const tags: string[] = []

  if (theme.dominantElements.length > 0) {
    tags.push(`${theme.dominantElements.map((element) => ELEMENT_LABELS[element]).join('、')}元素最多`)
  }
  if (theme.missingSuits.length > 0) {
    tags.push(`沒有${theme.missingSuits.map((suit) => SUIT_LABELS[suit]).join('、')}`)
  }

  return tags
})

const notes = computed(() => [...props.analysis.conflicts, ...props.analysis.uncertainties])

// 數字階段的時間軸。後端有給 steps／timeline（v11）才畫，否則退回整段文字。
// 時間線上的格子依時間先後串箭頭；其他格（負面影響、資源…）不是時間點，只列出不串。
const stageView = computed(() => {
  const stage = props.analysis.numberStage
  if (!stage?.steps || !stage.timeline || stage.summary === undefined) {
    return null
  }
  const byIndex = new Map(stage.steps.map((step) => [step.index, step]))
  const timeline = stage.timeline
    .map((index) => byIndex.get(index))
    .filter((step): step is NumberStageStep => Boolean(step))
  const inTimeline = new Set(stage.timeline)
  // 少於兩格不算時間線，全部當成「各格」列出
  const hasTimeline = timeline.length >= 2
  return {
    timeline: hasTimeline ? timeline : [],
    others: stage.steps.filter((step) => !hasTimeline || !inTimeline.has(step.index)),
    summary: stage.summary,
  }
})

const ALIGNMENT_BADGES: Record<string, { label: string; style: string }> = {
  aligned: { label: '對焦', style: 'border-down-hue/30 bg-down-hue/10 text-down-ink' },
  partial: { label: '部分回應', style: 'border-info-hue/30 bg-info-hue/10 text-info-ink' },
  mismatch: { label: '偏離', style: 'border-danger-hue/30 bg-danger-hue/10 text-danger' },
  noMinor: { label: '全為大牌', style: 'border-accent-hue/20 bg-accent-hue/10 text-accent' },
}

// 以三格傾向條呈現，不顯示精確分數。
// 阻力只在指向分析顯示一次：那邊有計入牌陣位置權重，與這裡的算法不同，同時出現會互相矛盾。
const weightMeters = computed(() => {
  const weights = props.analysis.weights
  if (!weights) {
    return []
  }
  return [
    {
      name: '事情規模',
      label: weights.intensityLabel,
      level: { daily: 1, medium: 2, major: 3 }[weights.intensity],
    },
  ]
})

function cardName(index: number) {
  return props.cards[index]?.card.nameZh ?? `第 ${index + 1} 張`
}

function cardAt(index: number) {
  return props.cards[index]
}

function isReversed(index: number) {
  return props.cards[index]?.orientation === 'reversed'
}

// 手動選牌沒有牌陣位置，退回「第 N 張」
function positionLabel(index: number) {
  return props.cards[index]?.position?.label ?? `第 ${index + 1} 張`
}
</script>

<template>
  <div class="min-w-0 space-y-4 rounded-[1.5rem] border border-tint/10 bg-sink/45 p-4 sm:space-y-7 sm:rounded-[1.75rem] sm:p-8">
    <p class="text-caption uppercase tracking-[0.3em] text-ink-muted">Combination Analysis</p>

    <!-- data-nav：浮動選單「跳到段落」的目標（見 lib/sectionNav.ts），文字和標題一致 -->

    <section data-nav="整體在說什麼" data-nav-level="2" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">整體在說什麼</h3>
      <div class="flex flex-wrap gap-2">
        <span
          v-for="tag in themeTags"
          :key="tag"
          class="rounded-full border border-accent-hue/20 bg-accent-hue/10 px-3 py-1 text-caption text-accent"
        >
          {{ tag }}
        </span>
      </div>
      <p class="max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">{{ analysis.theme.text }}</p>
    </section>

    <section data-nav="牌面有回答到你的問題嗎" data-nav-level="2" v-if="analysis.question" class="space-y-3">
      <div class="flex items-center gap-2">
        <h3 class="text-subtitle font-semibold text-ink">牌面有回答到你的問題嗎</h3>
        <span
          class="rounded-full border px-2.5 py-0.5 text-caption"
          :class="ALIGNMENT_BADGES[analysis.question.alignment]?.style"
        >
          {{ ALIGNMENT_BADGES[analysis.question.alignment]?.label }}
        </span>
      </div>
      <p class="max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">{{ analysis.question.text }}</p>
    </section>

    <section data-nav="這件事有多大" data-nav-level="2" v-if="analysis.weights" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">這件事有多大</h3>
      <div class="grid min-w-0 gap-3 @lg:grid-cols-2">
        <div
          v-for="meter in weightMeters"
          :key="meter.name"
          class="rounded-2xl border border-tint/10 bg-tint/5 px-4 py-3"
        >
          <div class="flex items-center justify-between text-body">
            <span class="text-ink-muted">{{ meter.name }}</span>
            <span class="font-medium text-accent">{{ meter.label }}</span>
          </div>
          <div class="mt-2 flex gap-1.5" :aria-label="`${meter.name}：${meter.label}`">
            <span
              v-for="step in 3"
              :key="step"
              class="h-1.5 flex-1 rounded-full"
              :class="step <= (meter.level ?? 0) ? 'bg-accent-hue/80' : 'bg-tint/10'"
            />
          </div>
        </div>
      </div>
      <p class="max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">{{ analysis.weights.text }}</p>
    </section>

    <section data-nav="各個位置看出什麼" data-nav-level="2" v-if="analysis.positions && analysis.positions.length > 0" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">各個位置看出什麼</h3>
      <ul class="max-w-[44em] list-disc space-y-1 pl-5 font-reading text-body leading-[1.85] text-ink-soft marker:text-warn">
        <li v-for="finding in analysis.positions" :key="`${finding.type}-${finding.evidence.join('-')}`">
          {{ finding.text }}
        </li>
      </ul>
    </section>

    <section data-nav="牌跟牌之間的關係" data-nav-level="2" v-if="analysis.pairs.length > 0" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">牌跟牌之間的關係</h3>
      <!-- 寬的容器排兩欄（2026-12-11 桌機閱讀排版）：每組只有一兩句，單欄一行太長 -->
      <ul class="grid min-w-0 gap-3 @5xl:grid-cols-2">
        <li
          v-for="pair in analysis.pairs"
          :key="`${pair.from}-${pair.to}`"
          class="min-w-0 rounded-2xl border border-tint/10 bg-tint/5 p-4 sm:p-5"
        >
          <!-- 每張縮圖貼著自己的牌名，不要兩張疊在一起看不出誰是誰 -->
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-body text-ink">
            <span class="inline-flex items-center gap-2">
              <img
                v-if="cardImageUrl(cardAt(pair.from)?.card.image)"
                :src="cardImageUrl(cardAt(pair.from)?.card.image)"
                :srcset="cardSrcset(cardAt(pair.from)?.card.image)"
                sizes="28px"
                :width="CARD_IMAGE_WIDTH" :height="CARD_IMAGE_HEIGHT"
                loading="lazy"
                decoding="async"
                :alt="cardName(pair.from)"
                class="h-12 w-7 shrink-0 rounded object-cover shadow"
                :class="{ 'rotate-180': cardAt(pair.from)?.orientation === 'reversed' }"
              />
              <span class="leading-tight">
                <span class="font-medium">{{ cardName(pair.from) }}</span>
                <span v-if="isReversed(pair.from)" class="text-danger/90">逆</span>
                <span class="ml-1 text-caption text-ink-muted">（{{ positionLabel(pair.from) }}）</span>
              </span>
            </span>

            <span class="text-ink-muted">──{{ pair.kindLabel ?? '對應' }}──</span>

            <span class="inline-flex items-center gap-2">
              <img
                v-if="cardImageUrl(cardAt(pair.to)?.card.image)"
                :src="cardImageUrl(cardAt(pair.to)?.card.image)"
                :srcset="cardSrcset(cardAt(pair.to)?.card.image)"
                sizes="28px"
                :width="CARD_IMAGE_WIDTH" :height="CARD_IMAGE_HEIGHT"
                loading="lazy"
                decoding="async"
                :alt="cardName(pair.to)"
                class="h-12 w-7 shrink-0 rounded object-cover shadow"
                :class="{ 'rotate-180': cardAt(pair.to)?.orientation === 'reversed' }"
              />
              <span class="leading-tight">
                <span class="font-medium">{{ cardName(pair.to) }}</span>
                <span v-if="isReversed(pair.to)" class="text-danger/90">逆</span>
                <span class="ml-1 text-caption text-ink-muted">（{{ positionLabel(pair.to) }}）</span>
              </span>
            </span>

            <span class="rounded-full border px-2.5 py-0.5 text-caption" :class="RELATION_STYLES[pair.relation]">
              {{ pair.relationLabel }}
            </span>
          </div>

          <p class="mt-3 max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">{{ pair.text }}</p>
        </li>
      </ul>
    </section>

    <section data-nav="走到哪個階段" data-nav-level="2" v-if="analysis.numberStage" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">走到哪個階段</h3>
      <p class="text-caption text-ink-muted">
        數字 1 到 10 是一件事從開始到結束的過程；大牌取化簡後的數字，宮廷牌依階級對應。
      </p>

      <template v-if="stageView">
        <!-- 時間線：依時間先後串箭頭。下面還有「其他位置」時才標小標，兩排對照才看得出差別（2026-11-20 口語化） -->
        <p v-if="stageView.timeline.length > 0 && stageView.others.length > 0" class="text-caption text-ink-muted">照時間順序</p>
        <div v-if="stageView.timeline.length > 0" class="flex flex-wrap items-center gap-x-1.5 gap-y-2">
          <template v-for="(step, i) in stageView.timeline" :key="step.index">
            <span v-if="i > 0" class="text-ink-muted" aria-hidden="true">→</span>
            <div class="min-w-0 rounded-2xl border border-accent-hue/20 bg-accent-hue/5 px-3 py-1.5">
              <p v-if="step.label" class="text-caption text-ink-muted">{{ step.label }}</p>
              <p class="text-body text-ink">
                {{ step.name }}<span class="ml-1 text-caption text-ink-muted">{{ step.mark }}</span>
              </p>
              <p class="text-caption text-accent">{{ step.stageLabel }}</p>
            </div>
          </template>
        </div>

        <!-- 其他格：不是時間點，只列出落在哪個階段 -->
        <div v-if="stageView.others.length > 0" class="space-y-2">
          <p v-if="stageView.timeline.length > 0" class="text-caption text-ink-muted">其他位置</p>
          <div class="flex flex-wrap gap-2">
            <div
              v-for="step in stageView.others"
              :key="step.index"
              class="min-w-0 rounded-2xl border border-tint/10 bg-tint/5 px-3 py-1.5"
            >
              <p v-if="step.label" class="text-caption text-ink-muted">{{ step.label }}</p>
              <p class="text-body text-ink-soft">
                {{ step.name }}<span class="ml-1 text-caption text-ink-muted">{{ step.mark }}</span>
              </p>
              <p class="text-caption text-ink-muted">{{ step.stageLabel }}</p>
            </div>
          </div>
        </div>

        <p v-if="stageView.summary" class="max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">{{ stageView.summary }}</p>
      </template>
      <!-- 舊版後端沒有 steps，直接顯示整段文字 -->
      <p v-else class="max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">{{ analysis.numberStage.text }}</p>
    </section>

    <!-- 元素區：數字重複已移到「走到哪個階段」，這裡只講元素與缺少的花色 -->
    <section data-nav="元素" data-nav-level="2" v-if="elementNumberTags.length > 0 || analysis.theme.elementNumberText" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">元素</h3>
      <div v-if="elementNumberTags.length > 0" class="flex flex-wrap gap-2">
        <span
          v-for="tag in elementNumberTags"
          :key="tag"
          class="rounded-full border border-accent-hue/20 bg-accent-hue/10 px-3 py-1 text-caption text-accent"
        >
          {{ tag }}
        </span>
      </div>
      <p v-if="analysis.theme.elementNumberText" class="max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">
        {{ analysis.theme.elementNumberText }}
      </p>
    </section>

    <!-- 沒有宮廷牌時後端也會給一句說明，所以有 courtSummary 就要顯示整區 -->
    <section data-nav="宮廷牌的影響" data-nav-level="2" v-if="analysis.courts.length > 0 || analysis.courtSummary" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">宮廷牌的影響</h3>
      <p v-if="analysis.courtSummary" class="max-w-[44em] font-reading text-body leading-[1.85] text-ink-soft">
        {{ analysis.courtSummary }}
      </p>
      <ul v-if="analysis.courts.length > 0" class="max-w-[44em] space-y-2 font-reading text-body leading-[1.85] text-ink-soft">
        <li v-for="court in analysis.courts" :key="court.index">{{ court.text }}</li>
      </ul>
    </section>

    <section data-nav="互相矛盾、還不明朗的地方" data-nav-level="2" v-if="notes.length > 0" class="space-y-3">
      <h3 class="text-subtitle font-semibold text-ink">互相矛盾、還不明朗的地方</h3>
      <ul class="space-y-2">
        <li
          v-for="(note, index) in notes"
          :key="`${note.type}-${index}`"
          class="max-w-[52em] rounded-2xl border border-dashed border-tint/15 bg-sink/15 px-4 py-2.5 font-reading text-body leading-[1.85] text-ink-soft"
        >
          {{ note.text }}
        </li>
      </ul>
    </section>
  </div>
</template>
