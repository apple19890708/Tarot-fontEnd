<script setup lang="ts">
// 追問的「選已抽的牌」（2026-12-11 使用者：「多一個手動選擇已抽取的牌」）：
// 使用者手上用實體牌抽好了，照張數排好「補充牌 1～N」，點一格跳出選牌視窗（和主抽牌「輸入已抽到的牌」同一個 CardPickerDialog），
// 每張另外選正位／逆位。已經在牌面上的牌與這次選在別格的牌不能選，視窗裡寫出原因。
// 全部選好按確定，交給外層用 picks 送到後端（和「自己抽牌」同一支，後端驗證張數、格式、不重複）
import { computed, onMounted, ref, watch } from 'vue'

import CardPickerDialog from './CardPickerDialog.vue'
import SkeletonBlock from './SkeletonBlock.vue'
import { CARD_IMAGE_HEIGHT, CARD_IMAGE_WIDTH, cardImageUrl, cardSrcset } from '../lib/cardStyle'
import { tarotCardGroups } from '../lib/cardGroups'
import { pickAvailability, placeCard, resizeSlots, slotsToPicks, type InputSlot, type Orientation } from '../lib/followUpInput'
import { loadTarotCards } from '../lib/tarotCardList'
import type { CardSummary, ManualCardPick } from '../types'

const props = defineProps<{
  count: number
  // 桌上已經有的牌 id（原牌陣與之前的補充牌），不能再選
  excludeIds: string[]
  busy: boolean
}>()
const emit = defineEmits<{ submit: [picks: ManualCardPick[]]; cancel: [] }>()

const allCards = ref<CardSummary[]>([])
const loadError = ref('')
const loading = ref(true)

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    allCards.value = await loadTarotCards()
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '無法載入牌卡清單'
  } finally {
    loading.value = false
  }
}
onMounted(load)

const slots = ref<InputSlot<CardSummary>[]>(resizeSlots([], props.count))
// 張數改了：多選的收掉，少的補空位
watch(
  () => props.count,
  (count) => (slots.value = resizeSlots(slots.value, count)),
)

const filled = computed(() => slots.value.filter(Boolean).length)
const picks = computed(() => slotsToPicks(slots.value))

// ---- 選牌視窗 ----
const pickerIndex = ref<number | null>(null)
const search = ref('')
// 關掉視窗後焦點回到剛才點的那一格（CardPickerDialog 的 useDialogFocus 處理）
function openPicker(index: number) {
  if (props.busy) return
  search.value = ''
  pickerIndex.value = index
}
function closePicker() {
  pickerIndex.value = null
}
function choose(card: CardSummary) {
  const index = pickerIndex.value
  if (index === null || availability(card).disabled) return
  slots.value = placeCard(slots.value, index, card)
  closePicker()
}
const availability = (card: CardSummary) =>
  pickAvailability(card.id, { excludeIds: props.excludeIds, slots: slots.value, index: pickerIndex.value ?? -1 })
const groups = computed(() => tarotCardGroups(allCards.value, search.value))
// 關閉的淡出動畫期間 pickerIndex 已經是 null，標題照舊寫第一張，不要變成空白
const pickerTitle = computed(() => `補充牌 ${(pickerIndex.value ?? 0) + 1}`)

function setOrientation(index: number, orientation: Orientation) {
  slots.value = slots.value.map((slot, slotIndex) => (slotIndex === index && slot ? { ...slot, orientation } : slot))
}
function clearSlot(index: number) {
  slots.value = slots.value.map((slot, slotIndex) => (slotIndex === index ? null : slot))
}

function submit() {
  if (!picks.value || props.busy) return
  emit('submit', picks.value)
}

const ORIENTATIONS: { key: Orientation; label: string }[] = [
  { key: 'upright', label: '正位' },
  { key: 'reversed', label: '逆位' },
]
// 手機（含矮螢幕的橫向）觸控目標 44px：rem 尺寸會跟著根字級縮小，用 px 下限（ui-check）
const SMALL_BUTTON =
  'min-h-[44px] cursor-pointer whitespace-nowrap border-2 px-3 text-button transition active:translate-x-[1px] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60 desk:min-h-8 font-pixel'
</script>

<template>
  <div class="min-w-0 space-y-3 sm:border-2 sm:border-tint/10 sm:bg-sink/30 sm:p-4">
    <p class="text-caption text-ink-soft">
      照手上抽好的實體牌，點一格選是哪一張，再選正位或逆位。已經在牌面上的牌不能再選。（已選 {{ filled }} / {{ count }} 張）
    </p>

    <p v-if="loadError" class="border-2 border-danger-hue/20 bg-danger-hue/10 px-3 py-2 text-caption text-danger" role="alert">
      {{ loadError }}
      <button type="button" class="ml-2 min-h-[44px] cursor-pointer underline desk:min-h-0" @click="load">再試一次</button>
    </p>

    <div v-else-if="loading" class="space-y-2" aria-hidden="true">
      <SkeletonBlock v-for="index in count" :key="index" class="h-16 w-full" />
    </div>

    <ol v-else class="grid gap-2 md:grid-cols-2">
      <li v-for="(slot, index) in slots" :key="index" class="flex min-w-0 flex-wrap items-center gap-2 border-2 border-tint/10 bg-tint/5 p-2">
        <button
          type="button"
          class="flex min-h-[44px] min-w-[11rem] flex-1 cursor-pointer items-center gap-2 px-1 py-1 text-left transition hover:bg-tint/5 active:translate-x-[2px] active:translate-y-[2px] disabled:cursor-not-allowed disabled:opacity-60"
          :aria-label="`補充牌 ${index + 1}：${slot ? `${slot.card.nameZh}（${slot.orientation === 'upright' ? '正位' : '逆位'}），點一下換牌` : '還沒選牌，點一下選牌'}`"
          :disabled="busy"
          @click="openPicker(index)"
        >
          <span class="shrink-0 whitespace-nowrap text-caption text-ink-muted">補充牌 {{ index + 1 }}</span>
          <span class="relative h-12 w-7 shrink-0">
            <img
              v-if="slot && cardImageUrl(slot.card.image)"
              :src="cardImageUrl(slot.card.image)"
              :srcset="cardSrcset(slot.card.image)"
              sizes="28px"
              :width="CARD_IMAGE_WIDTH"
              :height="CARD_IMAGE_HEIGHT"
              decoding="async"
              :alt="slot.card.nameZh"
              class="absolute inset-0 h-full w-full object-cover"
              :class="{ 'rotate-180': slot.orientation === 'reversed' }"
            />
            <span v-else class="absolute inset-0 flex items-center justify-center border-2 border-dashed border-tint/20 text-ink-muted" aria-hidden="true">＋</span>
          </span>
          <span class="min-w-0 flex-1 truncate text-body" :class="slot ? 'text-ink' : 'text-ink-muted'">
            {{ slot ? slot.card.nameZh : '點一下選牌' }}
          </span>
        </button>

        <template v-if="slot">
          <!-- 手機放不下時正逆位與 ✕ 換到下一行（牌名不會被擠成一個字，2026-12-11 375 寬截圖發現） -->
          <div class="ml-auto flex gap-1" role="group" :aria-label="`補充牌 ${index + 1} 的正逆位`">
            <button
              v-for="option in ORIENTATIONS"
              :key="option.key"
              type="button"
              :class="[SMALL_BUTTON, slot.orientation === option.key ? 'border-ink-soft/60 bg-tint/10 text-ink' : 'border-tint/15 text-ink-muted hover:bg-tint/10']"
              :aria-pressed="slot.orientation === option.key"
              :disabled="busy"
              @click="setOrientation(index, option.key)"
            >
              {{ option.label }}
            </button>
          </div>
          <button
            type="button"
            class="min-h-[44px] min-w-[44px] cursor-pointer text-button text-ink-muted transition hover:text-danger active:translate-x-[1px] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60 desk:min-h-8 desk:min-w-8 font-pixel"
            :aria-label="`清除補充牌 ${index + 1}`"
            title="清除這一張"
            :disabled="busy"
            @click="clearSlot(index)"
          >
            ✕
          </button>
        </template>
      </li>
    </ol>

    <div class="flex flex-wrap items-center justify-end gap-2">
      <button type="button" :class="[SMALL_BUTTON, 'border-tint/15 text-ink-soft hover:bg-tint/10']" :disabled="busy" @click="emit('cancel')">取消</button>
      <button
        type="button"
        class="grid min-h-[44px] cursor-pointer items-center border-2 border-accent-hue/40 bg-accent-hue/15 px-4 text-button font-medium text-accent transition hover:bg-accent-hue/25 active:translate-x-[2px] active:translate-y-[2px] disabled:cursor-not-allowed disabled:opacity-60 desk:min-h-8 font-pixel"
        :disabled="!picks || busy"
        @click="submit"
      >
        <!-- 字疊在同一格，切換時按鈕不變寬 -->
        <span class="[grid-area:1/1]" :class="busy ? 'invisible' : ''" :aria-hidden="busy">
          {{ picks ? '用這幾張補充牌' : `還要再選 ${count - filled} 張` }}
        </span>
        <span class="[grid-area:1/1]" :class="busy ? '' : 'invisible'" :aria-hidden="!busy">送出中…</span>
      </button>
    </div>

    <CardPickerDialog
      :open="pickerIndex !== null"
      :title="pickerTitle"
      prompt="選手上這一張是哪張牌（正逆位在外面選）"
      :groups="groups"
      :search="search"
      :error="loadError"
      :current-id="slots[pickerIndex ?? 0]?.card.id"
      :label-of="(card) => card.nameZh"
      :is-used-elsewhere="(card) => availability(card).disabled"
      :used-note="(card) => availability(card).note"
      @close="closePicker"
      @choose="choose"
      @update:search="search = $event"
    />
  </div>
</template>
