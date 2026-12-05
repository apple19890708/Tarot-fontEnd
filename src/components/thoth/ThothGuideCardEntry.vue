<script setup lang="ts">
// 托特學習手冊的逐張說明（v31，2026-12-05 使用者要求「每張牌對應到什麼，要詳細到每張牌都說明」）：章節裡的 [[card:slug]]。
// 這裡只畫牌名、牌面與對應（和結果頁的對應卡片同一份欄位，lib/thoth/correspondence），
// 後面接的說明文字寫在章節 Markdown 裡。牌面與對應都來自後端 /api/thoth/guide 的 78 張牌（不含牌義，v30 D2）
// 牌面點一下滿版放大（2026-12-05 使用者要求），和結果頁的今日旬牌同一個 CardZoomDialog：再點翻到背面看對應
import { computed, ref } from 'vue'

import CardZoomDialog from '../CardZoomDialog.vue'
import ThothCorrespondence from './ThothCorrespondence.vue'
import { cardImageUrl } from '../../lib/cardStyle'
import { correspondenceRows } from '../../lib/thoth/correspondence'
import type { ThothGuideCard, ThothGuideResponse } from '../../types'

const props = defineProps<{ card: ThothGuideCard; guide: ThothGuideResponse }>()

const image = computed(() => cardImageUrl(props.card.image))
// 元素那一列在每張牌的說明裡都會講到，這裡省掉，讓條目短一點
const rows = computed(() => correspondenceRows(props.card, props.guide).filter((row) => row.label !== '元素'))
const zoomed = ref(false)
</script>

<template>
  <section :id="`card-${card.slug}`" class="flex min-w-0 gap-3 border-t border-tint/20 pt-4">
    <button
      v-if="image"
      type="button"
      class="h-28 w-16 shrink-0 cursor-zoom-in shadow-md transition hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-hue"
      :aria-label="`放大看${card.nameZh}`"
      @click="zoomed = true"
    >
      <img :src="image" width="350" height="600" decoding="async" :alt="card.nameZh" class="h-full w-full object-cover" />
    </button>
    <div class="min-w-0 flex-1 space-y-1.5">
      <h3 class="font-serif text-subtitle font-bold text-ink">
        {{ card.nameZh }}<span v-if="card.title" class="ml-1.5 text-body font-normal text-ink-muted">{{ card.title.zh }}</span>
      </h3>
      <p class="text-caption text-ink-muted">
        {{ card.nameEn }}
        <template v-if="card.hebrew">
          ．<span lang="he">{{ card.hebrew.letter }}</span> {{ card.hebrew.name }}（{{ card.hebrew.meaning }}）
        </template>
      </p>
      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-caption">
        <template v-for="row in rows" :key="row.label">
          <dt class="whitespace-nowrap text-ink-muted">{{ row.label }}</dt>
          <dd class="min-w-0 text-ink-soft">
            {{ row.value }}<span v-if="row.note" class="text-ink-muted">．{{ row.note }}</span>
          </dd>
        </template>
      </dl>
      <p v-if="card.keywords?.length" class="text-caption text-accent">{{ card.keywords.join('・') }}</p>
    </div>
    <CardZoomDialog v-if="zoomed" :image="image" :name="card.nameZh" :reversed="false" :label="card.nameZh" :prompt="card.nameEn" @close="zoomed = false">
      <template #back>
        <ThothCorrespondence :card="card" :guide="guide" bare />
      </template>
    </CardZoomDialog>
  </section>
</template>
