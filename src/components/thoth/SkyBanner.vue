<script setup lang="ts">
// 今日星空（v30 3-4、3-11）：結果頁頂端的一條，顯示抽牌當下的
// - 太陽在哪個星座、第幾旬，以及今日旬牌（點了交給外層打開那張牌）
// - 月亮的星座與月相
// - 正在逆行（與停滯）的行星
// 資料是後端 /sky 或抽牌回應的 sky（3-14），這裡只排版；七顆星完整的位置在黃道輪（ZodiacWheel）。
// 今日星空只是加註，不改變牌義（3-4），所以這裡不寫任何解讀
import { computed } from 'vue'

import { PLANET_NAMES, SIGN_LABELS } from '../../lib/thoth/zodiac'
import { decanPartLabel, taipeiTimeLabel } from '../../lib/thoth/sky'
import type { ThothGuideCard, ThothSign, ThothSignInfo, ThothSky } from '../../types'

const props = withDefaults(
  defineProps<{
    sky: ThothSky
    // /cards 的牌：拿今日旬牌的名稱與標題；還沒載到時只顯示「今日旬牌」
    cards?: ThothGuideCard[]
    // /cards 的星座對照（牡羊座…）；沒有時用前端的短標籤加「座」
    signs?: ThothSignInfo[]
  }>(),
  { cards: () => [], signs: () => [] },
)

const emit = defineEmits<{ openCard: [slug: string] }>()

const signName = (sign?: ThothSign) => (sign ? (props.signs.find((s) => s.key === sign)?.zh ?? `${SIGN_LABELS[sign]}座`) : '')

const sunBody = computed(() => props.sky.bodies.find((b) => b.key === 'sun'))
const moonBody = computed(() => props.sky.bodies.find((b) => b.key === 'moon'))
const decanCard = computed(() => props.cards.find((c) => c.slug === props.sky.sun.decanCard))
const time = computed(() => taipeiTimeLabel(props.sky.at))

const sunLabel = computed(() => {
  const degree = sunBody.value?.degree
  const at = typeof degree === 'number' ? ` ${Math.floor(degree)}°` : ''
  return `${signName(props.sky.sun.sign)}${at}．${decanPartLabel(props.sky.sun.decan)}`
})
const moonLabel = computed(() => [signName(moonBody.value?.sign), props.sky.moonPhase?.zh].filter(Boolean).join('．'))
const retrogradeLabel = computed(() => props.sky.retrograde.map((p) => PLANET_NAMES[p]).join('、'))
const stationaryLabel = computed(() => props.sky.stationary.map((p) => PLANET_NAMES[p]).join('、'))
</script>

<template>
  <section class="@container rounded-2xl border border-accent-hue/20 bg-accent-hue/5 px-4 py-3" aria-label="今日星空">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 class="text-subtitle font-semibold text-ink">今日星空</h3>
      <p v-if="time" class="text-caption text-ink-muted">{{ time }}（台北時間）</p>
    </div>

    <dl class="mt-2 grid grid-cols-1 gap-x-6 gap-y-2 @2xl:grid-cols-3">
      <div class="min-w-0">
        <dt class="text-caption text-ink-muted">太陽</dt>
        <dd class="text-body text-ink-soft">
          {{ sunLabel }}
          <span class="mt-1 flex flex-wrap items-center gap-2">
            <span class="text-caption text-ink-muted">今日旬牌</span>
            <button
              type="button"
              class="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-accent-hue/40 bg-accent-hue/10 px-3 text-button text-accent transition hover:bg-accent-hue/15 active:bg-accent-hue/25 disabled:cursor-wait disabled:opacity-60"
              :disabled="!decanCard"
              :aria-label="`看今日旬牌${decanCard?.nameZh ?? ''}`"
              @click="emit('openCard', sky.sun.decanCard)"
            >
              {{ decanCard?.nameZh ?? '牌義載入中…' }}
              <span v-if="decanCard?.title" class="text-ink-muted">{{ decanCard.title.zh }}</span>
            </button>
          </span>
        </dd>
      </div>
      <div class="min-w-0">
        <dt class="text-caption text-ink-muted">月亮</dt>
        <dd class="text-body text-ink-soft">{{ moonLabel }}</dd>
      </div>
      <div class="min-w-0">
        <dt class="text-caption text-ink-muted">逆行中</dt>
        <dd class="text-body" :class="retrogradeLabel ? 'text-warn' : 'text-ink-soft'">{{ retrogradeLabel || '沒有行星逆行' }}</dd>
        <dd v-if="stationaryLabel" class="text-caption text-ink-muted">停滯：{{ stationaryLabel }}</dd>
      </div>
    </dl>
  </section>
</template>
