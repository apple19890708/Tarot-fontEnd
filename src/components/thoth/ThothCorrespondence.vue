<script setup lang="ts">
// 托特每張牌的對應卡片（v30 3-11）：列出元素、占星、希伯來字母與路徑、質點、四界、子元素，最後是一句白話（correspondenceNote）。
// 結果頁每張牌下方用，放大檢視翻到背面時也用（3-5）。
// 全部來自後端：牌的結構化欄位只拿來當標籤，白話說明只顯示後端的 correspondenceNote；
// 星座、質點、四界的名稱與主題用 /cards 一起回來的對照資料（guide），沒有對照資料時退回前端的短標籤。
// 這張卡片不放按鈕或連結：放大檢視的背面整張是一個按鈕
import { computed } from 'vue'

import { correspondenceRows } from '../../lib/thoth/correspondence'
import type { ThothAstrologyGuide, ThothGuideCard, ThothTreeGuide } from '../../types'

const props = withDefaults(
  defineProps<{
    // 只用到對應的欄位：學習手冊的示範牌（沒有牌義，v31）也能用；ThothCard 是它的超集合
    card: ThothGuideCard
    guide?: { astrology: ThothAstrologyGuide; tree: ThothTreeGuide } | null
    // 放大檢視的背面：不畫外框，置中
    bare?: boolean
  }>(),
  { guide: null, bare: false },
)

const rows = computed(() => correspondenceRows(props.card, props.guide))
</script>

<template>
  <div class="w-full min-w-0 text-left" :class="bare ? 'my-auto' : 'rounded-2xl border border-tint/10 bg-tint/5 p-4'">
    <div class="flex items-center gap-3">
      <!-- 大牌的希伯來字母：字型照系統備援（3-5：階段 2 在手機上確認，畫不出來再改成路徑） -->
      <span
        v-if="card.hebrew"
        lang="he"
        class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-accent-hue/40 bg-accent-hue/10 text-display leading-none text-accent"
        aria-hidden="true"
      >
        {{ card.hebrew.letter }}
      </span>
      <div class="min-w-0">
        <p class="text-subtitle font-semibold text-ink">
          {{ card.nameZh }}<span v-if="card.title" class="ml-1.5 text-body font-normal text-ink-muted">{{ card.title.zh }}</span>
        </p>
        <p v-if="card.hebrew" class="text-caption text-ink-muted">希伯來字母 {{ card.hebrew.name }}．{{ card.hebrew.meaning }}</p>
        <p v-else class="text-caption text-ink-muted">{{ card.nameEn }}</p>
      </div>
    </div>

    <dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-body">
      <template v-for="row in rows" :key="row.label">
        <dt class="w-[2.5em] whitespace-nowrap text-ink-muted">{{ row.label }}</dt>
        <dd class="min-w-0 text-ink-soft">
          {{ row.value }}
          <span v-if="row.note" class="block text-caption text-ink-muted">{{ row.note }}</span>
        </dd>
      </template>
    </dl>

    <p v-if="card.correspondenceNote" class="mt-3 border-t border-tint/10 pt-3 text-body text-ink-soft">{{ card.correspondenceNote }}</p>
  </div>
</template>
