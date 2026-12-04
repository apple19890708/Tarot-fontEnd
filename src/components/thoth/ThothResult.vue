<script setup lang="ts">
// 托特的結果頁（v30 3-11、3-15，階段 5）：
// 問題 → 今日星空 → 排列圖（放大的背面是對應卡片）→ 元素關係 → 逐張牌義 → 生命之樹與黃道輪 → 組合分析 → 一段總結。
// - 沒有正逆位；受阻的牌牌義改看受阻說法（ThothCardItem）
// - 單張牌陣旁邊並列今日旬牌（companion，不是抽的）
// - 牌義、對應、對照資料都來自 /cards（api.ts 快取）；抽牌回應只有精簡的牌與分析
// - 保存紀錄（階段 7）：結果預設不留存，按「保存紀錄」才存進托特紀錄；紀錄頁、日記頁用 hide-flow-actions 隱藏這排按鈕
// - AI 解讀（階段 8）：共用的 DeckNarration，放在生命之樹與黃道輪之後、組合分析之前（和雷諾曼一樣是牌義之後、分析之前）
import { computed, ref } from 'vue'

import CardZoomDialog from '../CardZoomDialog.vue'
import DeckNarration from '../DeckNarration.vue'
import SkeletonBlock from '../SkeletonBlock.vue'
import SpreadLayout from '../SpreadLayout.vue'
import DignityStrip from './DignityStrip.vue'
import SkyBanner from './SkyBanner.vue'
import ThothAnalysisPanel from './ThothAnalysisPanel.vue'
import ThothCardItem from './ThothCardItem.vue'
import ThothCorrespondence from './ThothCorrespondence.vue'
import TreeOfLifeDiagram from './TreeOfLifeDiagram.vue'
import ZodiacWheel from './ZodiacWheel.vue'
import { cardImageUrl } from '../../lib/cardStyle'
import { decanPartLabel } from '../../lib/thoth/sky'
import { SIGN_KEYS, SIGN_LABELS } from '../../lib/thoth/zodiac'
import type {
  SpreadShape,
  ThothAstrologyGuide,
  ThothCard,
  NarrationStatus,
  SaveStatus,
  ThothReadingCardRef,
  ThothReadingResponse,
  ThothSpread,
  ThothSpreadPosition,
  ThothTreeGuide,
  ThothTreeMark,
  ThothZodiacAspect,
  ThothZodiacMark,
} from '../../types'

const props = defineProps<{
  reading: ThothReadingResponse
  // 排列圖用的完整牌陣定義（位置座標、companion 的位置）
  spread: ThothSpread | null
  // /cards；還沒載到是空的
  cards: ThothCard[]
  guide: { astrology: ThothAstrologyGuide; tree: ThothTreeGuide } | null
  meaningsLoading: boolean
  meaningsError: string
  // 保存紀錄（階段 7）：沒給就不顯示保存按鈕
  saveStatus?: SaveStatus
  saveError?: string
  // 紀錄頁、日記頁：不顯示保存、重抽、重新開始
  hideFlowActions?: boolean
  // AI 解讀（階段 8）：沒給就不顯示 AI 區；readOnly＝只看（日記頁）
  narration?: { status: NarrationStatus; text: string; error: string; saved: boolean | null; isRecord: boolean; readOnly?: boolean }
}>()

const emit = defineEmits<{ restart: []; redraw: []; saveReading: []; requestNarration: []; stopNarration: [] }>()

const narrating = computed(() => props.narration?.status === 'loading' || props.narration?.status === 'streaming')
// 解讀寫到一半按了保存：等寫完（或停止）再存，按鈕先說明在等什麼
const saveLabel = computed(() => {
  if (props.saveStatus === 'saving') return narrating.value ? '解讀寫完後保存…' : '保存中…'
  return props.saveStatus === 'saved' ? '已保存' : '保存紀錄'
})

const analysis = computed(() => props.reading.analysis)
const sections = computed(() => props.reading.text?.sections ?? [])
const cardById = computed(() => new Map(props.cards.map((card) => [card.id, card])))
const isCeltic = computed(() => props.reading.spread.key === 'celtic-cross')
// 關係不只是「相鄰」的牌陣：元素關係列每組要標種類（交叉、路徑、對宮…）
const KIND_SPREADS = new Set(['celtic-cross', 'tree-of-life', 'zodiac-12'])

// 抽到的牌加上單張牌陣的今日旬牌：排列圖、樹圖、黃道輪都一起畫
type Entry = { key: string; position: ThothSpreadPosition; card: ThothReadingCardRef; index: number | null }
const entries = computed<Entry[]>(() => {
  const list: Entry[] = props.reading.cards.map((entry) => ({
    key: `${entry.position.key}-${entry.card.id}`,
    position: entry.position,
    card: entry.card,
    index: entry.index,
  }))
  const companion = props.reading.companion
  if (companion) list.push({ key: `companion-${companion.card.id}`, position: companion.position, card: companion.card, index: null })
  return list
})

// 排列圖：單張牌陣多一格今日旬牌（牌陣的 grid 已經是 2 欄）
const layoutSpread = computed<SpreadShape | null>(() => {
  const spread = props.spread
  if (!spread) return null
  const companion = props.reading.companion
  if (!companion) return spread
  const position = { ...companion.position, layout: companion.position.layout ?? spread.companion?.layout }
  return { ...spread, cardCount: spread.cardCount + 1, positions: [...spread.positions, position] }
})
const layoutCards = computed(() => entries.value.map((entry) => ({ card: entry.card })))

// ---- 每張牌的標籤（都來自後端的結構化欄位）----
const ACCENT_TAG = 'border-accent-hue/40 bg-accent-hue/10 text-accent'
const INFO_TAG = 'border-info-hue/40 bg-info-hue/10 text-info'
const BIRTH_LABELS = { decan: '本命旬牌', sign: '本命星座', court: '本命範圍', quadrant: '本命象限' } as const

function tagsOf(entry: Entry) {
  const tags: { key: string; label: string; class: string }[] = []
  if (entry.index === null) {
    tags.push({ key: 'companion', label: '今日旬牌．不是抽的', class: INFO_TAG })
    return tags
  }
  const index = entry.index
  const links = analysis.value.sky.links.filter((link) => link.index === index)
  if (links.some((link) => link.type === 'todayDecan')) tags.push({ key: 'today', label: '今日旬牌', class: INFO_TAG })
  else if (analysis.value.sky.primary.some((link) => link.index === index)) tags.push({ key: 'sky', label: '今日星空', class: INFO_TAG })
  if (analysis.value.courts?.youIndexes.includes(index)) tags.push({ key: 'you', label: '可能是你', class: ACCENT_TAG })
  const birth = analysis.value.birth?.matches.find((match) => match.index === index)
  if (birth) tags.push({ key: 'birth', label: BIRTH_LABELS[birth.kind], class: ACCENT_TAG })
  tags.push(...spreadTagsOf(index))
  return tags
}

// T9 牌陣專屬（階段 6）：生命之樹的回到本位、路過；黃道十二宮的入廟、守護、對宮
const OK_TAG = 'border-ok-hue/40 bg-ok-hue/10 text-ok'
function spreadTagsOf(index: number) {
  const spread = analysis.value.spread
  const tags: { key: string; label: string; class: string }[] = []
  if (!spread) return tags
  const has = (list: { index: number }[]) => list.some((item) => item.index === index)
  if (spread.kind === 'tree-of-life') {
    if (has(spread.home)) tags.push({ key: 'home', label: '回到本位', class: OK_TAG })
    if (has(spread.passing)) tags.push({ key: 'passing', label: '路過', class: INFO_TAG })
  } else if (spread.kind === 'zodiac-12') {
    if (has(spread.home)) tags.push({ key: 'home', label: '入廟', class: OK_TAG })
    if (has(spread.ruler)) tags.push({ key: 'ruler', label: '守護', class: OK_TAG })
    if (has(spread.opposite)) tags.push({ key: 'opposite', label: '在對宮', class: 'border-warn/50 bg-warn/10 text-warn' })
  }
  return tags
}

// 黃道十二宮中間那塊：今日太陽與本命旬（只放名稱，句子在組合分析）
const centerSun = computed(() => decanName(props.reading.sky.sun.decan))

// 本命旬（只有填了出生日期時）：射手座第二旬；交界日另一旬也列出
const decanName = (decan: number) => `${SIGN_LABELS[SIGN_KEYS[Math.floor(decan / 3)]!]}座${decanPartLabel(decan)}`
const birthLabel = computed(() => {
  const birth = props.reading.birth
  if (!birth) return ''
  return typeof birth.alt === 'number' ? `${decanName(birth.decan)}、${decanName(birth.alt)}（交界日）` : decanName(birth.decan)
})

// ---- 生命之樹與黃道輪 ----
// 同一張牌只標一次（單張牌陣抽到的剛好就是今日旬牌時）
const uniqueEntries = computed(() => {
  const seen = new Set<number>()
  return entries.value.filter((entry) => !seen.has(entry.card.id) && seen.add(entry.card.id))
})
const markLabel = (entry: Entry) => (entry.index === null ? '旬' : String(entry.index + 1))

const treeMarks = computed<ThothTreeMark[]>(() =>
  uniqueEntries.value.map((entry) => {
    const full = cardById.value.get(entry.card.id)
    return { id: entry.card.id, name: entry.card.nameZh, sephirah: full?.sephirah ?? null, path: full?.path ?? null }
  }),
)
// T5：兩端都有小牌的大牌路徑用粗線
const strongPaths = computed(() =>
  analysis.value.tree.paths.filter((path) => path.connected).map((path) => path.number),
)
const themes = computed(() => Object.fromEntries((props.guide?.tree.sephiroth ?? []).map((s) => [s.number, s.theme])))

const zodiacMarks = computed<ThothZodiacMark[]>(() =>
  uniqueEntries.value.flatMap((entry) => {
    const full = cardById.value.get(entry.card.id)
    return full ? [{ id: entry.card.id, name: entry.card.nameZh, astrology: full.astrology, label: markLabel(entry) }] : []
  }),
)
// T4 的相位：index 換成牌號（黃道輪用牌號找標記）
const zodiacAspects = computed<ThothZodiacAspect[]>(() =>
  (analysis.value.aspects?.pairs ?? []).flatMap((pair) => {
    const a = props.reading.cards[pair.a]?.card.id
    const b = props.reading.cards[pair.b]?.card.id
    return a === undefined || b === undefined ? [] : [{ from: a, to: b, kind: pair.aspect, tone: pair.tone }]
  }),
)

// ---- 今日星空的「今日旬牌」：放大看那張牌，背面是對應卡片 ----
const skyCard = ref<ThothCard | null>(null)
function openSkyCard(slug: string) {
  skyCard.value = props.cards.find((card) => card.slug === slug) ?? null
}
</script>

<template>
  <!-- @container：牌卡的欄數照這個元件自己的寬度決定（和塔羅、雷諾曼結果頁一樣） -->
  <div class="@container flex min-w-0 flex-col gap-5">
    <div class="space-y-3">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-caption text-ink-muted">
            {{ reading.spread.name }}・{{ reading.cards.length }} 張{{ reading.mode === 'manual' ? '・自己挑選的牌' : '' }}
          </p>
          <p v-if="analysis.question.label" class="text-caption text-ink-muted">
            問題類型：{{ analysis.question.label }}{{ analysis.question.source === 'selected' ? '' : '（由問題判斷）' }}
          </p>
          <p v-if="birthLabel" class="text-caption text-ink-muted">本命旬：{{ birthLabel }}</p>
        </div>
        <div v-if="!hideFlowActions" class="flex flex-wrap gap-2">
          <!-- 結果預設不留存，按這個才會存進「托特紀錄」（和塔羅、雷諾曼結果頁一樣） -->
          <button
            v-if="saveStatus"
            class="cursor-pointer border-2 px-3 py-1.5 font-pixel text-button text-accent transition disabled:cursor-not-allowed disabled:opacity-60 active:translate-x-[2px] active:translate-y-[2px]"
            :class="saveStatus === 'saved' ? 'border-accent-hue/40 bg-accent-hue/15' : 'border-accent-hue/30 bg-accent-hue/10 hover:bg-accent-hue/20'"
            type="button"
            :disabled="saveStatus === 'saving' || saveStatus === 'saved'"
            @click="emit('saveReading')"
          >
            {{ saveLabel }}
          </button>
          <button
            class="cursor-pointer border-2 border-tint/15 px-3 py-1.5 font-pixel text-button text-ink-soft transition hover:bg-tint/10 active:translate-x-[2px] active:translate-y-[2px]"
            type="button"
            @click="emit('redraw')"
          >
            重抽
          </button>
          <button
            class="cursor-pointer border-2 border-tint/15 px-3 py-1.5 font-pixel text-button text-ink-soft transition hover:bg-tint/10 active:translate-x-[2px] active:translate-y-[2px]"
            type="button"
            @click="emit('restart')"
          >
            重新開始
          </button>
        </div>
      </div>
      <p class="text-subtitle font-medium text-accent">
        {{ reading.question || '未填寫問題，這次以當下整體的狀況為主。' }}
      </p>
      <p v-if="reading.overview" class="text-body text-ink-soft">{{ reading.overview }}</p>
      <p v-if="saveError" class="border-2 border-danger-hue/20 bg-danger-hue/10 px-4 py-3 text-body text-danger">{{ saveError }}</p>
      <p v-else-if="saveStatus === 'saved'" class="text-body text-ink-muted">
        已經存進「托特紀錄」，之後可以從會員選單回去重看這次的牌與分析；今日星空會留在抽牌的那一刻。
      </p>
    </div>

    <SkyBanner :sky="reading.sky" :cards="cards" :signs="guide?.astrology.signs ?? []" @open-card="openSkyCard" />

    <div v-if="layoutSpread" class="border-2 border-tint/10 bg-sink/45 p-3 sm:p-5">
      <SpreadLayout :spread="layoutSpread" :cards="layoutCards">
        <!-- 放大後翻到背面：這張牌的對應卡片（3-5）；/cards 還沒載到時寫位置的含意 -->
        <template #zoom-back="{ index }">
          <ThothCorrespondence v-if="entries[index] && cardById.get(entries[index]!.card.id)" :card="cardById.get(entries[index]!.card.id)!" :guide="guide" bare />
          <span v-else class="my-auto flex flex-col items-center gap-3">
            <span class="text-title font-semibold text-accent">{{ entries[index]?.position.label }}</span>
            <span class="text-body text-ink-soft">{{ entries[index]?.position.prompt }}</span>
          </span>
        </template>
        <!-- 黃道十二宮中間的 2×2：今日太陽所在的旬與本命旬（完整的星空在上面的今日星空、下面的黃道輪） -->
        <template #center>
          <span class="text-caption font-medium text-accent">今日星空</span>
          <span class="text-caption text-ink-soft">太陽：{{ centerSun }}</span>
          <span v-if="birthLabel" class="text-caption text-ink-soft">本命：{{ birthLabel }}</span>
        </template>
      </SpreadLayout>
    </div>

    <DignityStrip
      :cards="reading.cards"
      :dignity="analysis.dignity"
      :companion="reading.companion ? { label: reading.companion.position.label, card: reading.companion.card } : null"
      :show-kind="KIND_SPREADS.has(reading.spread.key)"
    />

    <div class="grid min-w-0 gap-4 @3xl:grid-cols-2">
      <ThothCardItem
        v-for="entry in entries"
        :key="entry.key"
        :position="entry.position"
        :card="entry.card"
        :full="cardById.get(entry.card.id)"
        :aspect="reading.aspect"
        :dignity="entry.index === null ? null : (reading.cards[entry.index]?.dignity ?? null)"
        :celtic="isCeltic && entry.index !== null"
        :tags="tagsOf(entry)"
        :guide="guide"
        :meanings-loading="meaningsLoading"
        :meanings-error="meaningsError"
      />
    </div>

    <!-- 生命之樹與黃道輪：位置要等 /cards 載到才知道 -->
    <section class="space-y-3 border-2 border-tint/10 bg-sink/45 p-4 sm:p-5" aria-labelledby="thoth-maps">
      <h2 id="thoth-maps" class="font-pixel text-title text-ink">牌在樹上與黃道上的位置</h2>
      <div v-if="cards.length" class="grid min-w-0 grid-cols-1 gap-6 md:grid-cols-2">
        <div class="min-w-0">
          <h3 class="mb-2 text-subtitle font-medium text-accent">生命之樹</h3>
          <TreeOfLifeDiagram :cards="treeMarks" :strong-paths="strongPaths" :themes="themes" />
        </div>
        <div class="min-w-0">
          <h3 class="mb-2 text-subtitle font-medium text-accent">黃道輪</h3>
          <ZodiacWheel :cards="zodiacMarks" :sky="reading.sky.bodies" :aspects="zodiacAspects" :birth-decan="reading.birth?.decan ?? null" />
        </div>
      </div>
      <p v-else-if="meaningsError" class="text-body text-danger">{{ meaningsError }}</p>
      <div v-else class="grid min-w-0 grid-cols-1 gap-6 md:grid-cols-2">
        <SkeletonBlock class="aspect-[260/394] w-full rounded-none" />
        <SkeletonBlock class="aspect-square w-full rounded-none" />
      </div>
    </section>

    <DeckNarration
      v-if="narration"
      record-name="托特紀錄"
      :status="narration.status"
      :text="narration.text"
      :error="narration.error"
      :saved="narration.saved"
      :is-record="narration.isRecord"
      :read-only="narration.readOnly"
      @request="emit('requestNarration')"
      @stop="emit('stopNarration')"
    />

    <ThothAnalysisPanel :analysis="analysis" :sections="sections" />

    <p v-if="reading.guidance" class="border-2 border-tint/10 bg-tint/5 px-4 py-3 text-body text-ink-soft">{{ reading.guidance }}</p>

    <CardZoomDialog
      v-if="skyCard"
      :image="cardImageUrl(skyCard.image)"
      :name="skyCard.nameZh"
      :reversed="false"
      label="今日旬牌"
      :prompt="reading.companion?.position.prompt ?? '抽牌當下太陽所在的旬'"
      @close="skyCard = null"
    >
      <template #back>
        <ThothCorrespondence :card="skyCard" :guide="guide" bare />
      </template>
    </CardZoomDialog>
  </div>
</template>
