<script setup lang="ts">
// 托特學習手冊（v31）的互動示範：章節 Markdown 裡的 [[demo:key]]。
// 元件全部沿用結果頁的（D4），資料是後端 /api/thoth/guide 用真的規則引擎算出來的示範結果，前端不另外算、不組解讀句子。
// - element-picker：選兩個元素看關係（第 1 章）
// - correspondence：三張牌的對應卡片（第 2 章）
// - tree：三組示範牌的生命之樹（第 3 章）
// - zodiac：示範牌的黃道輪＋那天的七顆星（第 4 章）
// - example：完整示範的今日星空與元素關係（第 5 章）
import { computed, ref } from 'vue'

import DignityStrip from './DignityStrip.vue'
import SkyBanner from './SkyBanner.vue'
import ThothCorrespondence from './ThothCorrespondence.vue'
import TreeOfLifeDiagram from './TreeOfLifeDiagram.vue'
import ZodiacWheel from './ZodiacWheel.vue'
import { RELATION_LABELS } from '../../lib/thoth/guideTables'
import { strongPathsOf, treeMarksOf, zodiacAspectsOf, zodiacMarksOf } from '../../lib/thoth/marks'
import type { MarkEntry } from '../../lib/thoth/marks'
import type { ThothElement, ThothElementRelation, ThothGuideResponse, ThothReadingResponse } from '../../types'

const props = defineProps<{ demo: string; guide: ThothGuideResponse }>()

const cardById = computed(() => new Map(props.guide.cards.map((card) => [card.id, card])))
const themes = computed(() => Object.fromEntries(props.guide.tree.sephiroth.map((s) => [s.number, s.theme])))
const entriesOf = (reading: ThothReadingResponse): MarkEntry[] => reading.cards.map((entry) => ({ card: entry.card, index: entry.index }))
const cardNames = (reading: ThothReadingResponse) => reading.cards.map((entry) => entry.card.nameZh).join('、')

// 分頁的樣式同股價視窗的時間範圍（MarketQuoteDialog）
const TAB = '-mb-[2px] shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-3 py-2 text-button transition'
const tabClass = (active: boolean) => (active ? 'border-accent-hue bg-selected text-on-selected' : 'border-transparent text-ink-muted hover:bg-tint/5 hover:text-ink')

// ---- element-picker ----
const ELEMENTS: ThothElement[] = ['fire', 'water', 'air', 'earth']
const first = ref<ThothElement>('fire')
const second = ref<ThothElement>('water')
const relation = computed<ThothElementRelation>(() => props.guide.elementRelations[first.value][second.value])
const RELATION_TONES: Record<ThothElementRelation, string> = {
  same: 'border-ok-hue/40 bg-ok-hue/10 text-ok',
  friendly: 'border-ok-hue/40 bg-ok-hue/10 text-ok',
  neutral: 'border-tint/15 bg-tint/5 text-ink',
  contrary: 'border-warn/50 bg-warn/10 text-warn',
}
const elementZh = (key: ThothElement) => props.guide.astrology.elements[key].zh
// 兩排按鈕：第 0 排改第一個元素、第 1 排改第二個
const SLOTS = [0, 1] as const
const picked = (slot: 0 | 1) => (slot === 0 ? first.value : second.value)
const pick = (slot: 0 | 1, element: ThothElement) => {
  if (slot === 0) first.value = element
  else second.value = element
}

// ---- correspondence ----
const correspondenceCards = computed(() => props.guide.correspondenceCards.flatMap((id) => cardById.value.get(id) ?? []))
const correspondenceIndex = ref(0)
const correspondenceCard = computed(() => correspondenceCards.value[correspondenceIndex.value] ?? correspondenceCards.value[0])

// ---- tree ----
type TreeDemoKey = 'example' | 'lower' | 'center'
const TREE_DEMOS: { key: TreeDemoKey; label: string }[] = [
  { key: 'example', label: '連通' },
  { key: 'lower', label: '走向偏下' },
  { key: 'center', label: '中柱空著' },
]
const treeDemo = ref<TreeDemoKey>('example')
const treeReading = computed(() => props.guide.demos[treeDemo.value])
const treeMarks = computed(() => treeMarksOf(entriesOf(treeReading.value), cardById.value))
const strongPaths = computed(() => strongPathsOf(treeReading.value))

// ---- zodiac、example ----
const example = computed(() => props.guide.demos.example)
const zodiacMarks = computed(() => zodiacMarksOf(entriesOf(example.value), cardById.value))
const zodiacAspects = computed(() => zodiacAspectsOf(example.value))
// 今日星空的今日旬牌按下去：結果頁是放大看牌，這裡直接在下面展開它的對應卡片（再按一次收起）
const skyCardSlug = ref('')
const skyCard = computed(() => props.guide.cards.find((card) => card.slug === skyCardSlug.value) ?? null)
const toggleSkyCard = (slug: string) => (skyCardSlug.value = skyCardSlug.value === slug ? '' : slug)
</script>

<template>
  <div class="min-w-0 border-2 border-tint/10 bg-sink/45 p-3 sm:p-5">
    <!-- 第 1 章：選兩個元素 -->
    <div v-if="demo === 'element-picker'" class="space-y-4">
      <div v-for="slot in SLOTS" :key="slot" class="flex flex-wrap items-center gap-2">
        <span class="w-16 text-caption text-ink-muted">{{ slot === 0 ? '第一個' : '第二個' }}</span>
        <button
          v-for="element in ELEMENTS"
          :key="element"
          type="button"
          class="min-h-11 min-w-11 cursor-pointer border-2 px-3 text-button transition active:translate-x-[1px] active:translate-y-[1px]"
          :class="picked(slot) === element ? 'border-accent-hue bg-selected text-on-selected' : 'border-tint/15 bg-tint/5 text-ink hover:bg-tint/10'"
          :aria-pressed="picked(slot) === element"
          @click="pick(slot, element)"
        >
          {{ elementZh(element) }}
        </button>
      </div>
      <p class="flex flex-wrap items-center gap-2 text-body text-ink" aria-live="polite">
        {{ elementZh(first) }} ＋ {{ elementZh(second) }}：
        <span class="border-2 px-3 py-1 font-semibold" :class="RELATION_TONES[relation]">{{ RELATION_LABELS[relation] }}</span>
      </p>
    </div>

    <!-- 第 2 章：三張牌的對應卡片 -->
    <div v-else-if="demo === 'correspondence'" class="space-y-4">
      <div class="flex overflow-x-auto overflow-y-hidden border-b-2 border-tint/10" role="tablist" aria-label="示範牌">
        <button
          v-for="(card, index) in correspondenceCards"
          :key="card.id"
          type="button"
          role="tab"
          :aria-selected="correspondenceIndex === index"
          :class="[TAB, tabClass(correspondenceIndex === index)]"
          @click="correspondenceIndex = index"
        >
          {{ card.nameZh }}
        </button>
      </div>
      <ThothCorrespondence v-if="correspondenceCard" :card="correspondenceCard" :guide="guide" />
    </div>

    <!-- 第 3 章：三組示範牌的生命之樹 -->
    <div v-else-if="demo === 'tree'" class="space-y-4">
      <div class="flex overflow-x-auto overflow-y-hidden border-b-2 border-tint/10" role="tablist" aria-label="示範牌組">
        <button
          v-for="item in TREE_DEMOS"
          :key="item.key"
          type="button"
          role="tab"
          :aria-selected="treeDemo === item.key"
          :class="[TAB, tabClass(treeDemo === item.key)]"
          @click="treeDemo = item.key"
        >
          {{ item.label }}
        </button>
      </div>
      <p class="text-caption text-ink-muted">{{ cardNames(treeReading) }}</p>
      <div class="mx-auto w-full max-w-sm">
        <TreeOfLifeDiagram :key="treeDemo" :cards="treeMarks" :strong-paths="strongPaths" :themes="themes" />
      </div>
    </div>

    <!-- 第 4 章：示範牌的黃道輪 -->
    <div v-else-if="demo === 'zodiac'" class="space-y-3">
      <p class="text-caption text-ink-muted">{{ cardNames(example) }}</p>
      <div class="mx-auto w-full max-w-md">
        <ZodiacWheel :cards="zodiacMarks" :sky="example.sky.bodies" :aspects="zodiacAspects" />
      </div>
    </div>

    <!-- 第 5 章：完整示範的今日星空、元素關係、樹與黃道輪 -->
    <div v-else-if="demo === 'example'" class="space-y-5">
      <SkyBanner :sky="example.sky" :cards="guide.cards" :signs="guide.astrology.signs" @open-card="toggleSkyCard" />
      <ThothCorrespondence v-if="skyCard" :card="skyCard" :guide="guide" />
      <DignityStrip :cards="example.cards" :dignity="example.analysis.dignity" :show-kind="false" />
      <div class="grid min-w-0 grid-cols-1 gap-6 md:grid-cols-2">
        <div class="min-w-0">
          <h3 class="mb-2 text-subtitle font-medium text-accent">生命之樹</h3>
          <TreeOfLifeDiagram :cards="treeMarksOf(entriesOf(example), cardById)" :strong-paths="strongPathsOf(example)" :themes="themes" />
        </div>
        <div class="min-w-0">
          <h3 class="mb-2 text-subtitle font-medium text-accent">黃道輪</h3>
          <ZodiacWheel :cards="zodiacMarks" :sky="example.sky.bodies" :aspects="zodiacAspects" />
        </div>
      </div>
    </div>
  </div>
</template>
