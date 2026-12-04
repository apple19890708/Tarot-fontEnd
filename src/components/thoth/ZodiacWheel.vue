<script setup lang="ts">
// 黃道輪（v30 3-11）：一圈 12 個星座、36 旬，標出抽到的牌在黃道上的位置。
// 由外到內：今日七顆星（/sky）→ 12 星座 → 36 旬 → 宮廷牌的範圍弧與王牌／公主的象限 → 牌的標記與相位連線。
// - 數字牌標旬、星座大牌標整個星座、騎士／女王／王子標範圍弧、王牌與公主標象限（D7）；
//   行星大牌不在黃道上，標在下方的行星列；元素大牌（愚者、倒吊人、新時代）列在清單裡。
// - 0°（牡羊）在左、逆時針排，和星盤與黃道十二宮牌陣同方向（3-6）。
// - 牌的位置、相位都是後端算好的結果（card.astrology、規則 T4），這裡只畫；
//   星座名稱、行星簡稱只是標籤（行星用「日月水金火木土」，不用 Unicode 占星符號，手機上會變成彩色 emoji，3-5）。
// - 點清單的一張牌或輪上的標記，會把那張牌和它的相位線標出來
import { computed, ref } from 'vue'

import {
  PLANET_KEYS,
  PLANET_NAMES,
  PLANET_SHORT,
  SIGN_KEYS,
  SIGN_LABELS,
  formatRange,
  rangeMid,
  ringSector,
  wheelArc,
  wheelPoint,
} from '../../lib/thoth/zodiac'
import type { ThothAspectTone, ThothElement, ThothSkyBody, ThothZodiacAspect, ThothZodiacMark } from '../../types'

const props = withDefaults(
  defineProps<{
    cards: ThothZodiacMark[]
    sky?: ThothSkyBody[]
    aspects?: ThothZodiacAspect[]
    // 本命旬 0～35（D6）；沒填出生日期是 null
    birthDecan?: number | null
  }>(),
  { sky: () => [], aspects: () => [], birthDecan: null },
)

const SIZE = 360
const C = SIZE / 2
// 各圈的半徑
const SKY_OUT = 178
const SKY_R = [166, 153]
const SIGN_OUT = 144
const SIGN_IN = 116
const DECAN_IN = 98
const SPAN_R = 91
const QUADRANT_R = 83
const MARK_R = [66, 46, 26]

const ELEMENT_LABELS: Record<ThothElement, string> = { fire: '火', water: '水', air: '風', earth: '土' }

const active = ref<number | null>(null)
function toggle(id: number) {
  active.value = active.value === id ? null : id
}
function onKeydown(event: KeyboardEvent, id: number) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  toggle(id)
}

const labelOf = (card: ThothZodiacMark, index: number) => card.label ?? String(index + 1)

// 每張牌在輪上的位置：範圍的中點。行星、元素大牌沒有位置
const placed = computed(() => {
  const list = props.cards
    .map((card, index) => {
      const a = card.astrology
      if (a.kind === 'planet' || a.kind === 'element') return null
      return { card, label: labelOf(card, index), longitude: rangeMid(a.from, a.to), radius: MARK_R[0]! }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((x, y) => x.longitude - y.longitude)
  // 太靠近的標記往內一圈放，才不會疊在一起
  const used: { longitude: number; radius: number }[] = []
  for (const item of list) {
    item.radius = MARK_R.find((r) => !used.some((u) => u.radius === r && angleGap(u.longitude, item.longitude) < 14)) ?? MARK_R[0]!
    used.push(item)
  }
  return list
})

function angleGap(a: number, b: number) {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

const markPoint = (item: { longitude: number; radius: number }) => wheelPoint(item.longitude, item.radius, C, C)
const pointById = computed(() => new Map(placed.value.map((item) => [item.card.id, markPoint(item)])))

const decanCards = computed(() => props.cards.filter((c) => c.astrology.kind === 'decan'))
const signCards = computed(() => props.cards.filter((c) => c.astrology.kind === 'sign'))
const spanCards = computed(() => props.cards.filter((c) => c.astrology.kind === 'span'))
const quadrantCards = computed(() => props.cards.filter((c) => c.astrology.kind === 'quadrant'))

// 範圍：只有星座、旬、宮廷範圍、象限有 from／to
function rangeOf(card: ThothZodiacMark) {
  const a = card.astrology
  return a.kind === 'planet' || a.kind === 'element' ? null : { from: a.from, to: a.to }
}

// 清單上每張牌的位置說明（標籤，不是解讀）
function placeLabel(card: ThothZodiacMark) {
  const a = card.astrology
  if (a.kind === 'planet') return `行星：${PLANET_NAMES[a.planet]}（不在黃道上，見下方行星列）`
  if (a.kind === 'element') return `元素：${ELEMENT_LABELS[a.element]}（不在黃道上）`
  if (a.kind === 'sign') return `整個${SIGN_LABELS[a.sign]}座`
  if (a.kind === 'decan') return `${formatRange(a.from, a.to)}．${PLANET_NAMES[a.planet]}主導`
  if (a.kind === 'span') return `範圍 ${formatRange(a.from, a.to)}`
  return `象限 ${formatRange(a.from, a.to)}`
}

// 今日七顆星：照黃經排，太靠近的交替放在外圈與內圈
const skyMarks = computed(() => {
  const sorted = [...props.sky].sort((a, b) => a.longitude - b.longitude)
  let last: { longitude: number; ring: number } | null = null
  return sorted.map((body) => {
    const ring = last && angleGap(last.longitude, body.longitude) < 9 ? 1 - last.ring : 0
    last = { longitude: body.longitude, ring }
    return { ...body, point: wheelPoint(body.longitude, SKY_R[ring]!, C, C) }
  })
})

// 行星列：七顆星都列出來，抽到行星大牌的那顆亮起
const planetRow = computed(() =>
  PLANET_KEYS.map((planet) => ({
    planet,
    cards: props.cards.filter((c) => c.astrology.kind === 'planet' && c.astrology.planet === planet),
    sky: props.sky.find((b) => b.planet === planet),
  })),
)

const ASPECT_CLASS: Record<ThothAspectTone, string> = {
  merge: 'stroke-accent',
  support: 'stroke-info',
  tension: 'stroke-danger',
}
const TONE_OF: Record<ThothZodiacAspect['kind'], ThothAspectTone> = {
  conjunction: 'merge',
  sextile: 'support',
  trine: 'support',
  square: 'tension',
  opposition: 'tension',
}
const aspectLines = computed(() =>
  props.aspects
    .map((aspect) => {
      const a = pointById.value.get(aspect.from)
      const b = pointById.value.get(aspect.to)
      if (!a || !b) return null
      const tone = aspect.tone ?? TONE_OF[aspect.kind]
      const dim = active.value !== null && aspect.from !== active.value && aspect.to !== active.value
      return { key: `${aspect.from}-${aspect.to}`, a, b, tone, dim }
    })
    .filter((line): line is NonNullable<typeof line> => line !== null),
)
const tonesShown = computed(() => new Set(aspectLines.value.map((l) => l.tone)))
const hasRetrograde = computed(() => props.sky.some((b) => b.retrograde))
const birthDecanValid = computed(() => typeof props.birthDecan === 'number' && props.birthDecan >= 0 && props.birthDecan < 36)
</script>

<template>
  <div class="min-w-0">
    <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" class="mx-auto block h-auto w-full max-w-[26rem]" role="group" aria-label="黃道輪">
      <!-- 今日星空的外圈底 -->
      <circle v-if="sky.length" :cx="C" :cy="C" :r="(SKY_OUT + SIGN_OUT) / 2" class="fill-none stroke-tint/5" :stroke-width="SKY_OUT - SIGN_OUT" />

      <!-- 12 星座：抽到星座大牌的整格亮起 -->
      <path
        v-for="(sign, index) in SIGN_KEYS"
        :key="sign"
        :d="ringSector(index * 30, index * 30 + 30, SIGN_OUT, SIGN_IN, C, C)"
        :class="signCards.some((c) => c.astrology.kind === 'sign' && c.astrology.sign === sign) ? 'fill-accent-hue/30' : index % 2 ? 'fill-tint/5' : 'fill-tint/10'"
        class="stroke-tint/25"
        stroke-width="1"
      />
      <text
        v-for="(sign, index) in SIGN_KEYS"
        :key="`t${sign}`"
        :x="wheelPoint(index * 30 + 15, (SIGN_OUT + SIGN_IN) / 2, C, C).x"
        :y="wheelPoint(index * 30 + 15, (SIGN_OUT + SIGN_IN) / 2, C, C).y"
        text-anchor="middle"
        dominant-baseline="central"
        font-size="13"
        class="fill-ink-soft"
      >
        {{ SIGN_LABELS[sign] }}
      </text>

      <!-- 36 旬 -->
      <path
        v-for="decan in 36"
        :key="`d${decan}`"
        :d="ringSector((decan - 1) * 10, decan * 10, SIGN_IN, DECAN_IN, C, C)"
        class="fill-none stroke-tint/20"
        stroke-width="1"
      />
      <path
        v-for="card in decanCards"
        :key="`dc${card.id}`"
        :d="ringSector(rangeOf(card)!.from, rangeOf(card)!.to, SIGN_IN, DECAN_IN, C, C)"
        class="fill-accent-hue/70 stroke-accent"
        stroke-width="1"
      />
      <!-- 本命旬：紫色外框 -->
      <path
        v-if="birthDecanValid"
        :d="ringSector(birthDecan! * 10, birthDecan! * 10 + 10, SIGN_IN + 1, DECAN_IN - 1, C, C)"
        class="fill-mystic-hue/20 stroke-mystic-hue"
        stroke-width="2.5"
      />

      <!-- 宮廷牌的範圍弧、王牌與公主的象限（虛線） -->
      <path
        v-for="card in spanCards"
        :key="`sp${card.id}`"
        :d="wheelArc(rangeOf(card)!.from, rangeOf(card)!.to, SPAN_R, C, C)"
        class="fill-none stroke-accent-hue"
        stroke-width="5"
        stroke-linecap="round"
      />
      <path
        v-for="card in quadrantCards"
        :key="`q${card.id}`"
        :d="wheelArc(rangeOf(card)!.from, rangeOf(card)!.to, QUADRANT_R, C, C)"
        class="fill-none stroke-accent-hue/70"
        stroke-width="3"
        stroke-dasharray="6 5"
      />

      <!-- 相位連線（規則 T4 的結果） -->
      <line
        v-for="line in aspectLines"
        :key="line.key"
        :x1="line.a.x"
        :y1="line.a.y"
        :x2="line.b.x"
        :y2="line.b.y"
        :class="[ASPECT_CLASS[line.tone], line.dim ? 'opacity-20' : '']"
        stroke-width="2"
        :stroke-dasharray="line.tone === 'tension' ? '5 4' : undefined"
      />

      <!-- 牌的標記：圓圈裡是位置編號 -->
      <g
        v-for="item in placed"
        :key="`m${item.card.id}`"
        role="button"
        tabindex="0"
        class="cursor-pointer"
        :aria-label="`${item.label} ${item.card.name}：${placeLabel(item.card)}`"
        :aria-pressed="active === item.card.id"
        @click="toggle(item.card.id)"
        @keydown="onKeydown($event, item.card.id)"
      >
        <circle
          v-if="active === item.card.id"
          :cx="markPoint(item).x"
          :cy="markPoint(item).y"
          r="15"
          class="fill-none stroke-info"
          stroke-width="2.5"
        />
        <circle :cx="markPoint(item).x" :cy="markPoint(item).y" r="11" class="fill-surface stroke-accent" stroke-width="2" />
        <text
          :x="markPoint(item).x"
          :y="markPoint(item).y"
          text-anchor="middle"
          dominant-baseline="central"
          font-size="12"
          font-weight="600"
          class="fill-accent"
        >
          {{ item.label }}
        </text>
      </g>

      <!-- 今日七顆星：太陽用金色底；逆行的虛線外框 -->
      <g v-for="body in skyMarks" :key="body.planet" role="img" :aria-label="`${PLANET_NAMES[body.planet]}${body.retrograde ? '（逆行）' : ''}`">
        <circle :cx="body.point.x" :cy="body.point.y" r="9.5" class="fill-surface" />
        <circle
          :cx="body.point.x"
          :cy="body.point.y"
          r="9.5"
          :class="[body.planet === 'sun' ? 'fill-accent-hue/35' : 'fill-surface', body.retrograde ? 'stroke-danger' : body.planet === 'sun' ? 'stroke-accent' : 'stroke-ink-soft']"
          stroke-width="1.5"
          :stroke-dasharray="body.retrograde ? '3 2' : undefined"
        />
        <text
          :x="body.point.x"
          :y="body.point.y"
          text-anchor="middle"
          dominant-baseline="central"
          font-size="12"
          :class="body.planet === 'sun' ? 'fill-accent' : 'fill-ink'"
        >
          {{ PLANET_SHORT[body.planet] }}
        </text>
      </g>
    </svg>

    <!-- 圖例：只列這次真的出現的 -->
    <ul class="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-caption text-ink-muted">
      <li v-if="decanCards.length" class="inline-flex items-center gap-1.5">
        <span class="inline-block h-3 w-3 border border-accent bg-accent-hue/70" aria-hidden="true" />
        數字牌的旬
      </li>
      <li v-if="spanCards.length" class="inline-flex items-center gap-1.5">
        <span class="inline-block h-1 w-5 rounded-full bg-accent-hue" aria-hidden="true" />
        宮廷牌的範圍
      </li>
      <li v-if="quadrantCards.length" class="inline-flex items-center gap-1.5">
        <span class="inline-block w-5 border-t-2 border-dashed border-accent-hue" aria-hidden="true" />
        王牌、公主的象限
      </li>
      <li v-if="birthDecanValid" class="inline-flex items-center gap-1.5">
        <span class="inline-block h-3 w-3 border-2 border-mystic-hue bg-mystic-hue/20" aria-hidden="true" />
        本命旬
      </li>
      <li v-if="tonesShown.has('support')" class="inline-flex items-center gap-1.5">
        <span class="inline-block w-5 border-t-2 border-info" aria-hidden="true" />
        互助的相位
      </li>
      <li v-if="tonesShown.has('tension')" class="inline-flex items-center gap-1.5">
        <span class="inline-block w-5 border-t-2 border-dashed border-danger" aria-hidden="true" />
        緊張的相位
      </li>
      <li v-if="tonesShown.has('merge')" class="inline-flex items-center gap-1.5">
        <span class="inline-block w-5 border-t-2 border-accent" aria-hidden="true" />
        同星座
      </li>
      <li v-if="sky.length" class="inline-flex items-center gap-1.5">
        <span class="inline-block h-3 w-3 rounded-full border border-ink-soft" aria-hidden="true" />
        外圈：今天七顆星的位置
      </li>
      <li v-if="hasRetrograde" class="inline-flex items-center gap-1.5">
        <span class="inline-block h-3 w-3 rounded-full border border-dashed border-danger" aria-hidden="true" />
        逆行中
      </li>
    </ul>

    <!-- 行星列：行星大牌標在這裡（3-11） -->
    <ul class="mt-3 flex flex-wrap justify-center gap-2" aria-label="七顆行星">
      <li
        v-for="row in planetRow"
        :key="row.planet"
        class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-caption"
        :class="row.cards.length ? 'border-accent-hue/40 bg-accent-hue/15 text-accent' : 'border-tint/10 text-ink-muted'"
      >
        <span class="font-semibold">{{ PLANET_SHORT[row.planet] }}</span>
        {{ PLANET_NAMES[row.planet] }}
        <span v-for="card in row.cards" :key="card.id">．{{ card.name }}</span>
        <span v-if="row.sky?.retrograde" class="text-danger">．逆行</span>
      </li>
    </ul>

    <!-- 每張牌在黃道上的位置；點一張會把輪上的標記與相位線標出來 -->
    <ul v-if="cards.length" class="mt-3 space-y-1.5">
      <li v-for="(card, index) in cards" :key="card.id">
        <button
          type="button"
          class="flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-left transition active:bg-tint/15"
          :class="active === card.id ? 'border-info/60 bg-tint/10' : 'border-tint/10 hover:bg-tint/5'"
          :aria-pressed="active === card.id"
          @click="toggle(card.id)"
        >
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-caption font-semibold"
            :class="rangeOf(card) ? 'border-accent text-accent' : 'border-tint/30 text-ink-muted'"
          >
            {{ labelOf(card, index) }}
          </span>
          <span class="min-w-0">
            <span class="block text-body text-ink">{{ card.name }}</span>
            <span class="block text-caption text-ink-muted">{{ placeLabel(card) }}</span>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
