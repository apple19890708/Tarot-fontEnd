<script setup lang="ts">
// 托特學習手冊的案例練習（v31，2026-12-05 使用者要求「每個面向各寫 3 個案例」）：章節裡的 [[case:key]]。
// 上面是問題與抽到的牌，下面依面向畫一張結果頁的圖（D4：讀者點的圖和結果頁一樣）：
// dignity 元素關係、correspondence 對應卡片、tree 生命之樹、zodiac 黃道輪（相位）、sky 今日星空＋黃道輪（七顆星、本命旬）。
// 資料是後端 guide.js 的 CASES 用規則引擎實際算出來的，前端不另外算；解讀文字寫在章節 Markdown 裡
import { computed, ref } from 'vue'

import DignityStrip from './DignityStrip.vue'
import SkyBanner from './SkyBanner.vue'
import ThothCorrespondence from './ThothCorrespondence.vue'
import TreeOfLifeDiagram from './TreeOfLifeDiagram.vue'
import ZodiacWheel from './ZodiacWheel.vue'
import { strongPathsOf, treeMarksOf, zodiacAspectsOf, zodiacMarksOf } from '../../lib/thoth/marks'
import type { MarkEntry } from '../../lib/thoth/marks'
import type { ThothGuideCaseFacet, ThothGuideResponse, ThothReadingResponse } from '../../types'

const props = defineProps<{ facet: ThothGuideCaseFacet; reading: ThothReadingResponse; guide: ThothGuideResponse }>()

const cardById = computed(() => new Map(props.guide.cards.map((card) => [card.id, card])))
const themes = computed(() => Object.fromEntries(props.guide.tree.sephiroth.map((s) => [s.number, s.theme])))

// 抽到的牌；單張牌陣另外並列今日旬牌（黃道輪上標「旬」）
const entries = computed<MarkEntry[]>(() => {
  const list: MarkEntry[] = props.reading.cards.map((entry) => ({ card: entry.card, index: entry.index }))
  const companion = props.reading.companion
  if (companion) list.push({ card: companion.card, index: null })
  return list
})
const chips = computed(() => [
  ...props.reading.cards.map((entry) => ({ key: `${entry.index}`, label: entry.position.label, card: entry.card })),
  ...(props.reading.companion ? [{ key: 'companion', label: '今日旬牌（不是抽的）', card: props.reading.companion.card }] : []),
])
const companion = computed(() =>
  props.reading.companion ? { label: props.reading.companion.position.label, card: props.reading.companion.card } : null,
)

const treeMarks = computed(() => treeMarksOf(entries.value, cardById.value))
const strongPaths = computed(() => strongPathsOf(props.reading))
const zodiacMarks = computed(() => zodiacMarksOf(entries.value, cardById.value))
const zodiacAspects = computed(() => zodiacAspectsOf(props.reading))
const firstCard = computed(() => cardById.value.get(props.reading.cards[0]?.card.id ?? -1) ?? null)

// 今日星空的今日旬牌按下去：在下面展開它的對應卡片（再按一次收起）
const skyCardSlug = ref('')
const skyCard = computed(() => props.guide.cards.find((card) => card.slug === skyCardSlug.value) ?? null)
const toggleSkyCard = (slug: string) => (skyCardSlug.value = skyCardSlug.value === slug ? '' : slug)
</script>

<template>
  <figure class="min-w-0 space-y-4 border border-tint/20 bg-raised/60 p-3 sm:p-4">
    <figcaption class="space-y-2">
      <p v-if="reading.question" class="font-serif text-body font-bold text-ink">問：{{ reading.question }}</p>
      <p class="text-caption text-ink-muted">{{ reading.spread.name }}</p>
      <ul class="flex flex-wrap gap-2">
        <li v-for="chip in chips" :key="chip.key" class="flex items-baseline gap-1.5 border border-tint/20 bg-surface px-2.5 py-1 text-caption">
          <span class="text-ink-muted">{{ chip.label }}</span>
          <span class="font-bold text-ink">{{ chip.card.nameZh }}</span>
        </li>
      </ul>
    </figcaption>

    <DignityStrip v-if="facet === 'dignity'" :cards="reading.cards" :dignity="reading.analysis.dignity" :companion="companion" :show-kind="false" />

    <ThothCorrespondence v-else-if="facet === 'correspondence' && firstCard" :card="firstCard" :guide="guide" />

    <div v-else-if="facet === 'tree'" class="mx-auto w-full max-w-xs">
      <TreeOfLifeDiagram :cards="treeMarks" :strong-paths="strongPaths" :themes="themes" />
    </div>

    <div v-else-if="facet === 'zodiac'" class="mx-auto w-full max-w-sm">
      <ZodiacWheel :cards="zodiacMarks" :aspects="zodiacAspects" />
    </div>

    <template v-else-if="facet === 'sky'">
      <SkyBanner :sky="reading.sky" :cards="guide.cards" :signs="guide.astrology.signs" @open-card="toggleSkyCard" />
      <ThothCorrespondence v-if="skyCard" :card="skyCard" :guide="guide" />
      <div class="mx-auto w-full max-w-sm">
        <ZodiacWheel :cards="zodiacMarks" :sky="reading.sky.bodies" :aspects="zodiacAspects" :birth-decan="reading.birth?.decan ?? null" />
      </div>
    </template>
  </figure>
</template>
