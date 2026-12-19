<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'

import CardZoomDialog from './CardZoomDialog.vue'
import { CARD_IMAGE_HEIGHT, CARD_IMAGE_WIDTH, cardImageUrl, cardSrcset } from '../lib/cardStyle'
import type { Orientation, SpreadShape } from '../types'

// 位置上的一張牌：塔羅的 ReadingCard、雷諾曼的結果都符合。沒有正逆位的牌組不給 orientation，就不轉、不寫正逆位（v27）
interface LayoutCard {
  card: { nameZh: string; image?: string }
  orientation?: Orientation
}

// 畫出牌陣的實際排列。cards 省略時為預覽（空格＋位置名稱），帶入時填上實際抽到的牌。
const props = defineProps<{
  spread: SpreadShape
  cards?: LayoutCard[]
}>()

// 牌陣中間跨格的一塊（托特黃道十二宮的 2×2「今日星空與本命旬」，v30 階段 6）。內容放 center 插槽，沒給就只寫名稱
const center = computed(() => props.spread.centerPanel ?? null)

// 已翻到背面的位置。背面顯示這個位置代表什麼，取代原本列在下方的說明。
// 只用點擊切換：滑過就翻會讓整排牌跟著游標亂翻。
// 2026-11-26 使用者要求：有牌的位置（結果頁）點一下改成「滿版放大」（CardZoomDialog，放大後再點才翻面）；
// 沒有牌的預覽（問題步驟）照舊在原地翻面；「全部翻面」照舊在原地翻。
const flippedKeys = reactive(new Set<string>())

// 圖片載入失敗的位置，改顯示牌名而不是破圖（OneDrive 雲端檔案偶爾會讀取失敗）
const failedImages = reactive(new Set<string>())

function toggleFlip(key: string) {
  if (flippedKeys.has(key)) {
    flippedKeys.delete(key)
  } else {
    flippedKeys.add(key)
  }
}

// 放大中的位置（index）；null＝沒開
const zoomIndex = ref<number | null>(null)
const zoomSlot = computed(() => (zoomIndex.value === null ? null : (slots.value[zoomIndex.value] ?? null)))

function onSlotClick(index: number) {
  const slot = slots.value[index]
  if (!slot) return
  if (slot.card) zoomIndex.value = index
  else toggleFlip(slot.position.key)
}

const allFlipped = computed(() => props.spread.positions.every((position) => flippedKeys.has(position.key)))

function toggleAll() {
  if (allFlipped.value) {
    flippedKeys.clear()
    return
  }
  props.spread.positions.forEach((position) => flippedKeys.add(position.key))
}

// 換牌陣或重抽時全部翻回正面，否則會留著上一個牌陣的 key
watch(
  () => [props.spread.key, props.cards],
  () => {
    flippedKeys.clear()
    zoomIndex.value = null
  },
)

const grid = computed(() => props.spread.grid ?? { cols: props.spread.cardCount, rows: 1 })

// 沒有 layout 的牌陣（舊版後端）退回單排橫列
const slots = computed(() =>
  props.spread.positions.map((position, index) => ({
    index,
    position,
    layout: position.layout ?? { col: index + 1, row: 1 },
    card: props.cards?.[index] ?? null,
  })),
)

// 手機的牌位最窄只有 2.75rem，牌名用 caption（13px）會被截斷，維持 11px；寬容器才換成語意字級
const SLOT_TEXT = 'text-[11px] @xl:text-caption' // check-rules-ignore：同上，窄牌位放不下 13px

// 牌下面直接寫位置名稱，不用翻面就看得出這張牌在講什麼（2026-12-14）。
// 欄數多的牌陣（雷諾曼大牌陣）牌位太窄、張數太多，不加
const showPositionLabel = computed(() => grid.value.cols <= 6)

function orientationLabel(card: LayoutCard | null) {
  if (!card?.orientation) {
    return ''
  }
  return card.orientation === 'upright' ? '正位' : '逆位'
}
</script>

<template>
  <div class="space-y-3">
    <!--
      牌寬跟著容器縮放（手機最寬 4rem、sm 以上 5rem），盡量一排放得下不用橫向捲動；
      縮到 2.75rem 還放不下時才捲動。justify-center-safe 讓溢出時從左邊開始，不會把左側切掉。
      lg 以上放寬到 7rem：張數少的牌陣原本只佔容器中間一小塊，兩側留下大片空白
    -->
    <div class="-mx-1 overflow-x-auto px-1 pb-1">
      <div
        class="grid w-full justify-center-safe gap-1.5 [--slot-max:4rem] sm:gap-3 sm:[--slot-max:5rem] lg:[--slot-max:7rem]"
        :style="{
          gridTemplateColumns: `repeat(${grid.cols}, minmax(2.75rem, var(--slot-max)))`,
          gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
        }"
      >
        <div
          v-for="slot in slots"
          :key="slot.position.key"
          class="relative"
          :style="{ gridColumn: slot.layout.col, gridRow: slot.layout.row }"
        >
          <button
            type="button"
            class="group block w-full cursor-pointer text-left [perspective:600px] active:translate-x-[2px] active:translate-y-[2px]"
            :aria-pressed="slot.card ? undefined : flippedKeys.has(slot.position.key)"
            :aria-haspopup="slot.card ? 'dialog' : undefined"
            :aria-label="slot.card ? `${slot.position.label}：${slot.card.card.nameZh}，點一下放大` : `${slot.position.label}：${slot.position.prompt}`"
            :title="`${slot.position.label}：${slot.position.prompt}`"
            @click="onSlotClick(slot.index)"
          >
            <!-- 翻面容器：正反面各自絕對定位疊在一起，整個容器繞 Y 軸轉 -->
            <span
              class="relative block aspect-[7/12] transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none"
              :class="flippedKeys.has(slot.position.key) ? '[transform:rotateY(180deg)]' : ''"
            >
              <!-- 正面：有抽到牌就顯示圖，否則是空格 -->
              <span
                class="absolute inset-0 flex items-center justify-center overflow-hidden border-2 border-tint/15 bg-tint/5 transition-colors [backface-visibility:hidden] group-hover:border-tint/25 @xl:rounded-lg @xl:border @xl:border-accent-hue/30 @xl:shadow-[0_0.5rem_1.5rem_var(--c-shade)] @xl:group-hover:border-accent-hue/80"
              >
                <img
                  v-if="slot.card && cardImageUrl(slot.card.card.image) && !failedImages.has(slot.position.key)"
                  :src="cardImageUrl(slot.card.card.image)"
                  :srcset="cardSrcset(slot.card.card.image)"
                  sizes="(min-width: 768px) 144px, 96px"
                  :width="CARD_IMAGE_WIDTH" :height="CARD_IMAGE_HEIGHT"
                  decoding="async"
                  :alt="slot.card.card.nameZh"
                  class="h-full w-full object-cover"
                  :class="{ 'rotate-180': slot.card.orientation === 'reversed' }"
                  @error="failedImages.add(slot.position.key)"
                />
                <!-- 圖載不出來時顯示牌名，不要留一個破圖 -->
                <span v-else-if="slot.card" class="px-1 text-center text-[11px] leading-tight text-ink-muted">
                  {{ slot.card.card.nameZh }}
                </span>
                <span v-else class="text-lg font-semibold text-ink-muted">{{ slot.index + 1 }}</span>
              </span>

              <!--
                背面：這個位置代表什麼。牌陣格子多時牌會縮到很窄，字放不下就截斷加刪節號，
                完整文字放在按鈕的 title（滑過顯示）與 aria-label。
                justify-center-safe：內容超出時從上方對齊，切掉的是說明尾端，不會把位置名稱切掉
              -->
              <span
                class="absolute inset-0 flex flex-col justify-center-safe gap-0.5 overflow-hidden border-2 border-accent-hue/40 bg-accent-hue/8 px-1.5 py-1 text-center [backface-visibility:hidden] [transform:rotateY(180deg)] @xl:rounded-lg @xl:border"
              >
                <span class="line-clamp-2 shrink-0 break-words font-medium text-accent text-[11px] leading-tight lg:text-xs">
                  {{ slot.position.label }}
                </span>
                <span
                  class="line-clamp-4 break-words text-ink-soft/85 text-[11px] leading-[1.2] sm:line-clamp-6 lg:line-clamp-none lg:leading-snug"
                >
                  {{ slot.position.prompt }}
                </span>
              </span>
            </span>

            <span
              class="mt-1 block truncate text-center leading-tight @xl:mt-2.5 @xl:leading-snug"
              :class="[SLOT_TEXT, flippedKeys.has(slot.position.key) ? 'text-accent' : 'text-ink-muted']"
            >
              <template v-if="slot.card">
                <!-- 位置名稱：寬容器才放得下 -->
                <span v-if="showPositionLabel" class="hidden truncate tracking-[0.1em] text-accent @xl:block" :title="slot.position.label">{{ slot.position.label }}</span>
                {{ slot.card.card.nameZh }}
                <span class="block text-ink-muted">{{ orientationLabel(slot.card) }}</span>
              </template>
              <template v-else>{{ slot.index + 1 }}. {{ slot.position.label }}</template>
            </span>
          </button>
        </div>
        <!-- 中間跨格的一塊（托特黃道十二宮的今日星空與本命旬）：不是牌位，不能點 -->
        <div
          v-if="center"
          class="flex min-w-0 flex-col items-center justify-center gap-1 overflow-hidden border-2 border-dashed border-tint/15 bg-tint/5 p-1.5 text-center"
          :style="{
            gridColumn: `${center.layout.col} / span ${center.layout.colSpan ?? 1}`,
            gridRow: `${center.layout.row} / span ${center.layout.rowSpan ?? 1}`,
          }"
        >
          <slot name="center">
            <span class="text-caption text-ink-muted">{{ center.label }}</span>
          </slot>
        </div>
      </div>
    </div>

    <!-- 位置說明已經移到卡背，這裡只留操作提示與一次翻完的捷徑 -->
    <div class="flex items-center justify-between gap-3 text-xs text-ink-muted">
      <span>{{ cards?.length ? '點一下牌放大，再點一下翻到背面看這個位置代表什麼。' : '點一下牌，翻到背面看這個位置代表什麼。' }}</span>
      <button
        type="button"
        class="shrink-0 border-2 border-tint/15 px-3 py-1 transition hover:border-accent-hue/50 hover:text-accent active:translate-x-[2px] active:translate-y-[2px] font-pixel"
        @click="toggleAll"
      >
        {{ allFlipped ? '全部翻回正面' : '全部翻面' }}
      </button>
    </div>

    <!-- 點牌放大：先顯示正面（原圖），點牌翻面；點空白處或 Esc 關閉，焦點回到這張牌 -->
    <CardZoomDialog
      v-if="zoomSlot && zoomSlot.card"
      :image="cardImageUrl(zoomSlot.card.card.image)"
      :name="zoomSlot.card.card.nameZh + (orientationLabel(zoomSlot.card) ? `（${orientationLabel(zoomSlot.card)}）` : '')"
      :reversed="zoomSlot.card.orientation === 'reversed'"
      :label="zoomSlot.position.label"
      :prompt="zoomSlot.position.prompt"
      @close="zoomIndex = null"
    >
      <!-- 放大背面換成自訂內容（托特的對應卡片）：外層給 zoom-back 插槽才換，index 是第幾個位置 -->
      <template v-if="$slots['zoom-back']" #back>
        <slot name="zoom-back" :index="zoomIndex!" />
      </template>
    </CardZoomDialog>
  </div>
</template>
