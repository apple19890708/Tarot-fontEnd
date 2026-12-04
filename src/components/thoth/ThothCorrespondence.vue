<script setup lang="ts">
// 托特每張牌的對應卡片（v30 3-11）：列出元素、占星、希伯來字母與路徑、質點、四界、子元素，最後是一句白話（correspondenceNote）。
// 結果頁每張牌下方用，放大檢視翻到背面時也用（3-5）。
// 全部來自後端：牌的結構化欄位只拿來當標籤，白話說明只顯示後端的 correspondenceNote；
// 星座、質點、四界的名稱與主題用 /cards 一起回來的對照資料（guide），沒有對照資料時退回前端的短標籤。
// 這張卡片不放按鈕或連結：放大檢視的背面整張是一個按鈕
import { computed } from 'vue'

import { PLANET_NAMES, SIGN_LABELS, formatRange } from '../../lib/thoth/zodiac'
import { sephirahOf, treePathOf } from '../../lib/thoth/treeOfLife'
import type { ThothAstrologyGuide, ThothCard, ThothElement, ThothPlanet, ThothSign, ThothTreeGuide } from '../../types'

const props = withDefaults(
  defineProps<{
    card: ThothCard
    guide?: { astrology: ThothAstrologyGuide; tree: ThothTreeGuide } | null
    // 放大檢視的背面：不畫外框，置中
    bare?: boolean
  }>(),
  { guide: null, bare: false },
)

const ELEMENT_FALLBACK: Record<ThothElement, string> = { fire: '火', water: '水', air: '風', earth: '土' }
const PART_LABELS = ['第一旬', '第二旬', '第三旬']

const elementName = (element: ThothElement) => props.guide?.astrology.elements[element]?.zh ?? ELEMENT_FALLBACK[element]
const planetName = (planet: ThothPlanet) => props.guide?.astrology.planets[planet]?.zh ?? PLANET_NAMES[planet]
const signName = (sign: ThothSign) => props.guide?.astrology.signs.find((s) => s.key === sign)?.zh ?? `${SIGN_LABELS[sign]}座`

function sephirahName(number: number) {
  const info = props.guide?.tree.sephiroth.find((s) => s.number === number)
  const local = sephirahOf(number)
  return `${number} ${info?.name ?? local?.name ?? ''} ${info?.zh ?? local?.zh ?? ''}`.trim()
}

const rows = computed(() => {
  const card = props.card
  const a = card.astrology
  const list: { label: string; value: string; note?: string }[] = []

  // 元素尊貴用的元素；行星大牌是中性（D4）
  list.push({ label: '元素', value: card.element ? elementName(card.element) : '中性（行星牌）' })

  if (a.kind === 'element') list.push({ label: '占星', value: `元素牌：${elementName(a.element)}` })
  else if (a.kind === 'planet') list.push({ label: '占星', value: `行星：${planetName(a.planet)}` })
  else if (a.kind === 'sign') list.push({ label: '占星', value: `星座：${signName(a.sign)}` })
  else if (a.kind === 'decan') {
    list.push({ label: '占星', value: `${signName(a.sign)}${PART_LABELS[a.decan % 3] ?? ''}．${planetName(a.planet)}主導`, note: formatRange(a.from, a.to) })
  } else if (a.kind === 'span') list.push({ label: '占星', value: `黃道範圍：${formatRange(a.from, a.to)}` })
  else list.push({ label: '占星', value: `象限：以${signName(a.quadrant)}為中心`, note: formatRange(a.from, a.to) })

  if (card.subElement) list.push({ label: '性格', value: card.subElement.zh, note: card.subElement.en })

  if (card.path) {
    const path = props.guide?.tree.paths.find((p) => p.number === card.path) ?? treePathOf(card.path)
    list.push({
      label: '路徑',
      value: `第 ${card.path} 路徑`,
      note: path ? `連接 ${sephirahName(path.from)} 與 ${sephirahName(path.to)}` : undefined,
    })
  }
  if (card.sephirah) {
    const theme = props.guide?.tree.sephiroth.find((s) => s.number === card.sephirah)?.theme
    list.push({ label: '質點', value: sephirahName(card.sephirah), note: theme })
  }
  if (card.suit) {
    const world = props.guide?.tree.worlds[card.suit]
    if (world) list.push({ label: '四界', value: `${world.zh} ${world.name}`, note: world.theme })
  }
  return list
})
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
