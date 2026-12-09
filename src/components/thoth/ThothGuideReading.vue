<script setup lang="ts">
// 托特學習手冊「AI 解讀案例集」的一個案例（v31 第 7 章，2026-12-08 使用者要求「做一章節，用 AI 解答各種案例集合」）：章節裡的 [[reading:key]]。
// 由上往下：問題與牌陣、抽到的牌、元素尊貴、和這個案例有關的生命之樹或黃道輪、今日星空，最後是範例解讀（預設收起）與「這段解讀從哪來」。
// - 資料來自後端 GET /api/thoth/guide/readings：分析與星空由規則引擎實際算出；範例解讀是網站撰寫的（Claude 照 AI 解讀的寫法手寫），
//   一定要標明 notice，不能讓人以為是真的 AI 輸出。前端只顯示後端的文字，不組句子
// - 圖都沿用結果頁與案例練習（ThothGuideCase）的元件；對應資料（樹上、黃道上的位置）用 /api/thoth/guide 的 cards
// - 外框的 data-reading-key：學習手冊用它判斷畫面上正在看哪一個案例（AI 小助手附上的案例，2026-12-09 審查 M6）
// - 範例解讀先收起：章首請讀者先自己讀牌，再展開對照。元件裡的文字不能畫重點（和其他元件一樣，見 textAnchor 的 ANNOTATABLE）
import { computed, ref } from 'vue'

import DignityStrip from './DignityStrip.vue'
import SkyBanner from './SkyBanner.vue'
import ThothCorrespondence from './ThothCorrespondence.vue'
import TreeOfLifeDiagram from './TreeOfLifeDiagram.vue'
import ZodiacWheel from './ZodiacWheel.vue'
import { AI_TABLE_CLASS, renderAiMarkdown } from '../../lib/aiMarkdown'
import { DIGNITY_KIND_SPREADS } from '../../lib/thoth/labels'
import { strongPathsOf, treeMarksOf, zodiacAspectsOf, zodiacMarksOf } from '../../lib/thoth/marks'
import type { MarkEntry } from '../../lib/thoth/marks'
import type { ThothGuideReadingCase, ThothGuideResponse } from '../../types'

const props = defineProps<{ item: ThothGuideReadingCase; guide: ThothGuideResponse }>()

const reading = computed(() => props.item.reading)
const narration = computed(() => props.item.narration)
const cardById = computed(() => new Map(props.guide.cards.map((card) => [card.id, card])))
const themes = computed(() => Object.fromEntries(props.guide.tree.sephiroth.map((s) => [s.number, s.theme])))

// 抽到的牌；單張牌陣另外並列今日旬牌
const entries = computed<MarkEntry[]>(() => {
  const list: MarkEntry[] = reading.value.cards.map((entry) => ({ card: entry.card, index: entry.index }))
  const companion = reading.value.companion
  if (companion) list.push({ card: companion.card, index: null })
  return list
})
const chips = computed(() => [
  ...reading.value.cards.map((entry) => ({ key: `${entry.index}`, label: entry.position.label, card: entry.card })),
  ...(reading.value.companion ? [{ key: 'companion', label: '今日旬牌（不是抽的）', card: reading.value.companion.card }] : []),
])
const companion = computed(() => (reading.value.companion ? { label: reading.value.companion.position.label, card: reading.value.companion.card } : null))

// 和這個案例有關的圖：生命之樹牌陣、或解讀用到生命之樹的規則 → 樹圖；黃道十二宮、或用到行星星座、相位、本命旬 → 黃道輪
const sourceRules = computed(() => new Set(narration.value.sources.map((source) => source.rule)))
const showTree = computed(() => reading.value.spread.key === 'tree-of-life' || sourceRules.value.has('tree'))
const showZodiac = computed(
  () => reading.value.spread.key === 'zodiac-12' || ['astrology', 'aspects', 'birth'].some((rule) => sourceRules.value.has(rule)),
)
const treeMarks = computed(() => treeMarksOf(entries.value, cardById.value))
const strongPaths = computed(() => strongPathsOf(reading.value))
const zodiacMarks = computed(() => zodiacMarksOf(entries.value, cardById.value))
const zodiacAspects = computed(() => zodiacAspectsOf(reading.value))

// 今日星空的今日旬牌按下去：在下面展開它的對應卡片（再按一次收起）
const skyCardSlug = ref('')
const skyCard = computed(() => props.guide.cards.find((card) => card.slug === skyCardSlug.value) ?? null)
const toggleSkyCard = (slug: string) => (skyCardSlug.value = skyCardSlug.value === slug ? '' : slug)

// 範例解讀：預設收起，先讓讀者自己讀
const open = ref(false)
const html = computed(() => (open.value ? renderAiMarkdown(narration.value.text) : ''))
const panelId = computed(() => `reading-${props.item.key}-text`)

const NARRATION_PROSE =
  'min-w-0 space-y-3 break-words font-serif text-body leading-8 text-ink [&_pre]:overflow-x-auto ' +
  '[&_h2]:mt-5 [&_h2]:text-subtitle [&_h2]:font-bold [&_h2]:text-up [&_h3]:mt-4 [&_h3]:font-bold [&_h3]:text-ink ' +
  '[&_li]:my-1 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-6 [&_strong]:font-bold [&_strong]:text-accent ' +
  '[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6 [&_ul]:marker:text-up-hue'
</script>

<template>
  <figure :id="`reading-${item.key}`" :data-reading-key="item.key" class="min-w-0 space-y-4 border border-tint/20 bg-raised/60 p-3 sm:p-4">
    <figcaption class="space-y-2">
      <p v-if="reading.question" class="font-serif text-body font-bold text-ink">問：{{ reading.question }}</p>
      <p class="text-caption text-ink-muted">{{ reading.spread.name }}</p>
      <ul class="flex flex-wrap gap-2" aria-label="抽到的牌">
        <li v-for="chip in chips" :key="chip.key" class="flex items-baseline gap-1.5 border border-tint/20 bg-surface px-2.5 py-1 text-caption">
          <span class="text-ink-muted">{{ chip.label }}</span>
          <span class="font-bold text-ink">{{ chip.card.nameZh }}</span>
        </li>
      </ul>
    </figcaption>

    <DignityStrip :cards="reading.cards" :dignity="reading.analysis.dignity" :companion="companion" :show-kind="DIGNITY_KIND_SPREADS.has(reading.spread.key)" />

    <div v-if="showTree || showZodiac" class="grid min-w-0 grid-cols-1 gap-4" :class="showTree && showZodiac ? 'sm:grid-cols-2' : ''">
      <div v-if="showTree" class="mx-auto w-full max-w-xs min-w-0">
        <p class="mb-1 text-caption font-bold text-ink-soft">生命之樹</p>
        <TreeOfLifeDiagram :cards="treeMarks" :strong-paths="strongPaths" :themes="themes" />
      </div>
      <div v-if="showZodiac" class="mx-auto w-full max-w-sm min-w-0">
        <p class="mb-1 text-caption font-bold text-ink-soft">黃道輪</p>
        <ZodiacWheel :cards="zodiacMarks" :sky="reading.sky.bodies" :aspects="zodiacAspects" :birth-decan="reading.birth?.decan ?? null" />
      </div>
    </div>

    <SkyBanner :sky="reading.sky" :cards="guide.cards" :signs="guide.astrology.signs" @open-card="toggleSkyCard" />
    <ThothCorrespondence v-if="skyCard" :card="skyCard" :guide="guide" />

    <!-- 範例解讀：網站撰寫，一定要標明不是 AI 輸出 -->
    <div class="space-y-3 border-t border-tint/20 pt-3">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          class="flex min-h-11 cursor-pointer items-center gap-2 border border-up-hue/40 bg-up-soft px-4 font-serif text-button text-up transition hover:bg-up-hue/15 active:translate-y-[1px]"
          :aria-expanded="open"
          :aria-controls="panelId"
          @click="open = !open"
        >
          <span class="inline-block transition-transform" :class="open ? 'rotate-90' : ''" aria-hidden="true">▸</span>
          {{ open ? '收起範例解讀' : '看範例解讀' }}
        </button>
        <span class="text-caption text-ink-muted">{{ narration.label }}</span>
      </div>
      <div v-if="open" :id="panelId" class="space-y-4">
        <div :class="[AI_TABLE_CLASS, NARRATION_PROSE]" v-html="html" />
        <section v-if="narration.sources.length" class="space-y-1.5 border-l-4 border-accent-hue bg-accent-soft px-4 py-3" :aria-labelledby="`${panelId}-sources`">
          <p :id="`${panelId}-sources`" class="font-serif text-body font-bold text-ink">這段解讀從哪來</p>
          <ul class="space-y-1.5 text-body text-ink-soft">
            <li v-for="(source, index) in narration.sources" :key="index">
              <span class="mr-1.5 inline-block border border-tint/25 bg-surface px-1.5 text-caption text-ink">{{ source.label }}</span>{{ source.text }}
            </li>
          </ul>
        </section>
      </div>
    </div>
  </figure>
</template>
