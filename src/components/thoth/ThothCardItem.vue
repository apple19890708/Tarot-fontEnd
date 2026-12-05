<script setup lang="ts">
// 托特結果頁的一張牌（v30 3-11、3-15）：牌面、位置、元素尊貴、牌義、凱爾特十字的位置提示、對應卡片。
// - 沒有正逆位；元素尊貴判成受阻（blocked）時，牌義區改顯示受阻說法 blocked[aspect]，外框也換成 warn
// - 牌義全文（/cards）還沒載到時放骨架；載入失敗顯示原因
// - 凱爾特十字每張牌顯示自己在這個位置的提示 celticHints[position.key]（D9），不用通用的位置說明
import { computed } from 'vue'

import SkeletonBlock from '../SkeletonBlock.vue'
import ThothCorrespondence from './ThothCorrespondence.vue'
import { cardImageUrl } from '../../lib/cardStyle'
import { ASPECT_LABELS, DIGNITY_LABELS, dignityClass } from '../../lib/thoth/labels'
import type {
  ThothAspect,
  ThothAstrologyGuide,
  ThothCard,
  ThothCelticKey,
  ThothDignityState,
  ThothReadingCardRef,
  ThothSpreadPosition,
  ThothTreeGuide,
} from '../../types'

const props = defineProps<{
  position: ThothSpreadPosition
  card: ThothReadingCardRef
  // /cards 的完整牌（牌義、對應）；還沒載到是 undefined
  full?: ThothCard
  aspect: ThothAspect
  // null＝這個位置不判斷元素尊貴
  dignity: ThothDignityState | null
  celtic: boolean
  // 額外的標籤：今日旬牌、可能是你自己、本命旬…（文字由呼叫端依後端的結構化欄位決定）
  tags?: { key: string; label: string; class: string }[]
  guide?: { astrology: ThothAstrologyGuide; tree: ThothTreeGuide } | null
  meaningsLoading: boolean
  meaningsError: string
}>()

const blocked = computed(() => props.dignity === 'blocked')
const meaning = computed(() => {
  const full = props.full
  if (!full) return null
  return blocked.value
    ? { label: `受阻時．${ASPECT_LABELS[props.aspect]}`, text: full.blocked[props.aspect] }
    : { label: ASPECT_LABELS[props.aspect], text: full.meaning[props.aspect] }
})
const celticHint = computed(() =>
  props.celtic && props.full ? (props.full.celticHints[props.position.key as ThothCelticKey] ?? '') : '',
)
</script>

<template>
  <article class="flex min-w-0 flex-col border-2 bg-sink/45 p-4 sm:p-5" :class="blocked ? 'border-warn/50' : 'border-tint/10'">
    <div class="flex min-w-0 items-start gap-3">
      <img
        v-if="cardImageUrl(card.image)"
        :src="cardImageUrl(card.image)"
        width="350"
        height="600"
        loading="lazy"
        decoding="async"
        :alt="card.nameZh"
        class="h-24 w-14 shrink-0 object-cover shadow-lg"
      />
      <div class="min-w-0 flex-1">
        <p class="text-caption text-ink-muted">{{ position.label }}</p>
        <h3 class="mt-1 break-words font-pixel text-title text-ink">{{ card.nameZh }}</h3>
        <p class="text-caption text-ink-muted">
          {{ card.nameEn }}
          <template v-if="full?.title">．{{ full.title.zh }}</template>
        </p>
      </div>
      <div class="flex shrink-0 flex-col items-end gap-1">
        <span v-if="dignity" class="border-2 px-2 py-0.5 text-caption font-medium" :class="dignityClass(dignity)">
          {{ DIGNITY_LABELS[dignity] }}
        </span>
        <span v-for="tag in tags ?? []" :key="tag.key" class="border-2 px-2 py-0.5 text-caption font-medium" :class="tag.class">
          {{ tag.label }}
        </span>
      </div>
    </div>

    <template v-if="full">
      <div v-if="full.keywords.length" class="mt-3 flex flex-wrap gap-1.5">
        <span v-for="keyword in full.keywords" :key="keyword" class="bg-tint/8 px-2 py-0.5 text-caption text-ink-soft">{{ keyword }}</span>
      </div>
      <div class="mt-3 space-y-2">
        <div v-if="meaning">
          <p class="text-caption font-medium" :class="blocked ? 'text-warn' : 'text-accent'">{{ meaning.label }}</p>
          <p class="text-body text-ink-soft">{{ meaning.text }}</p>
        </div>
        <div v-if="celticHint">
          <p class="text-caption font-medium text-accent">在「{{ position.label }}」</p>
          <p class="text-body text-ink-soft">{{ celticHint }}</p>
        </div>
        <p v-else-if="!celtic && position.prompt" class="text-caption text-ink-muted">這個位置：{{ position.prompt }}</p>
      </div>
      <details class="mt-3 border-2 border-tint/10">
        <summary class="cursor-pointer px-3 py-2 text-body text-ink-soft hover:bg-tint/5 active:bg-tint/10">占星與生命之樹的對應</summary>
        <div class="p-3">
          <ThothCorrespondence :card="full" :guide="guide" bare />
          <!-- 學習手冊第 2 章的逐張說明：為什麼是這個對應、兩種狀態怎麼讀（v31） -->
          <router-link :to="`/thoth/guide/cards#card-${full.slug}`" class="mt-3 inline-flex min-h-11 items-center text-body text-warn hover:underline">
            在學習手冊看這張牌的對應 →
          </router-link>
        </div>
      </details>
    </template>
    <p v-else-if="meaningsError" class="mt-3 text-body text-danger">{{ meaningsError }}</p>
    <div v-else-if="meaningsLoading" class="mt-3 space-y-2">
      <SkeletonBlock class="h-3.5 w-12 rounded-none" />
      <SkeletonBlock class="h-4 w-full rounded-none" />
      <SkeletonBlock class="h-4 w-4/5 rounded-none" />
    </div>
  </article>
</template>
