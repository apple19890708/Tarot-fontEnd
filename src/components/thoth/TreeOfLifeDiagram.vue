<script setup lang="ts">
// 生命之樹圖（v30 3-11）：固定的 10 個質點、22 條路徑，把抽到的牌點亮在上面。
// - 小牌點亮質點（圓圈），大牌點亮路徑（線）；後端規則 T5 算出的連通路徑（strongPaths）用較粗的線。
// - 點一個質點或一條路徑，下方列出落在那裡的牌（鍵盤：Tab 移動、Enter／空白鍵選取）。
// - 哪張牌在哪裡全看後端給的 sephirah／path，白話主題也由後端提供（themes），這裡只負責畫。
// - SVG 用 viewBox 縮放，手機上跟著容器寬度縮小，不會撐寬頁面
import { computed, ref } from 'vue'

import { sephirahOf, treeLayout, treePathOf } from '../../lib/thoth/treeOfLife'
import type { ThothTreeMark } from '../../types'

const props = withDefaults(
  defineProps<{
    cards: ThothTreeMark[]
    // 規則 T5：兩端的質點都有牌、連成一條線的路徑
    strongPaths?: number[]
    // 質點的白話主題（後端 treeOfLife.js 的 theme），key 是質點編號
    themes?: Record<number, string>
  }>(),
  { strongPaths: () => [], themes: () => ({}) },
)

const WIDTH = 260
const HEIGHT = 394
const NODE_R = 17
const layout = treeLayout({ centerX: WIDTH / 2, top: 30, xUnit: 72, yUnit: 42 })

function group<K extends 'sephirah' | 'path'>(key: K) {
  const map = new Map<number, ThothTreeMark[]>()
  for (const card of props.cards) {
    const at = card[key]
    if (typeof at !== 'number') continue
    map.set(at, [...(map.get(at) ?? []), card])
  }
  return map
}
const onSephirah = computed(() => group('sephirah'))
const onPath = computed(() => group('path'))
const strong = computed(() => new Set(props.strongPaths))

type Target = { kind: 'sephirah' | 'path'; number: number }
const selected = ref<Target | null>(null)

function isSelected(kind: Target['kind'], number: number) {
  return selected.value?.kind === kind && selected.value.number === number
}

// 再點一次同一個就取消選取
function select(kind: Target['kind'], number: number) {
  selected.value = isSelected(kind, number) ? null : { kind, number }
}

function onKeydown(event: KeyboardEvent, kind: Target['kind'], number: number) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  select(kind, number)
}

function sephirahTitle(number: number) {
  const s = sephirahOf(number)
  return s ? `${number} ${s.name} ${s.zh}` : String(number)
}

function pathTitle(number: number) {
  const p = treePathOf(number)
  return p ? `第 ${number} 路徑（${sephirahOf(p.from)?.zh}－${sephirahOf(p.to)?.zh}）` : `第 ${number} 路徑`
}

function ariaOf(kind: Target['kind'], number: number) {
  const names = (kind === 'sephirah' ? onSephirah.value : onPath.value).get(number)?.map((c) => c.name) ?? []
  const title = kind === 'sephirah' ? sephirahTitle(number) : pathTitle(number)
  return names.length ? `${title}：${names.join('、')}` : title
}

const detail = computed(() => {
  const target = selected.value
  if (!target) return null
  if (target.kind === 'sephirah') {
    return { title: sephirahTitle(target.number), theme: props.themes[target.number] ?? '', cards: onSephirah.value.get(target.number) ?? [] }
  }
  return { title: pathTitle(target.number), theme: '', cards: onPath.value.get(target.number) ?? [] }
})

function pathClass(number: number) {
  if (isSelected('path', number)) return 'stroke-info'
  if (strong.value.has(number) && onPath.value.has(number)) return 'stroke-accent'
  if (onPath.value.has(number)) return 'stroke-accent-hue'
  return 'stroke-tint/25'
}

function pathWidth(number: number) {
  if (!onPath.value.has(number)) return isSelected('path', number) ? 3 : 2
  return strong.value.has(number) ? 7 : 4.5
}
</script>

<template>
  <div class="min-w-0">
    <svg :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" class="mx-auto block h-auto w-full max-w-[22rem]" role="group" aria-label="生命之樹">
      <!-- 路徑先畫，質點蓋在上面；每條路徑多一條透明的粗線當點擊範圍（細線在手機上點不到） -->
      <g
        v-for="path in layout.paths"
        :key="`p${path.number}`"
        role="button"
        tabindex="0"
        class="cursor-pointer"
        :aria-label="ariaOf('path', path.number)"
        :aria-pressed="isSelected('path', path.number)"
        @click="select('path', path.number)"
        @keydown="onKeydown($event, 'path', path.number)"
      >
        <line :x1="path.a.x" :y1="path.a.y" :x2="path.b.x" :y2="path.b.y" stroke="transparent" stroke-width="16" />
        <line
          :x1="path.a.x"
          :y1="path.a.y"
          :x2="path.b.x"
          :y2="path.b.y"
          :class="pathClass(path.number)"
          :stroke-width="pathWidth(path.number)"
          stroke-linecap="round"
        />
      </g>

      <g
        v-for="node in layout.nodes"
        :key="`s${node.number}`"
        role="button"
        tabindex="0"
        class="cursor-pointer"
        :aria-label="ariaOf('sephirah', node.number)"
        :aria-pressed="isSelected('sephirah', node.number)"
        @click="select('sephirah', node.number)"
        @keydown="onKeydown($event, 'sephirah', node.number)"
      >
        <circle v-if="isSelected('sephirah', node.number)" :cx="node.x" :cy="node.y" :r="NODE_R + 5" class="fill-none stroke-info" stroke-width="2.5" />
        <!-- 先墊一層不透明的底，亮起時的半透明金色才不會透出後面的路徑 -->
        <circle :cx="node.x" :cy="node.y" :r="NODE_R" class="fill-surface" />
        <circle
          :cx="node.x"
          :cy="node.y"
          :r="NODE_R"
          :class="onSephirah.has(node.number) ? 'fill-accent-hue/35 stroke-accent' : 'fill-surface stroke-tint/40'"
          :stroke-width="onSephirah.has(node.number) ? 2.5 : 2"
        />
        <text
          :x="node.x"
          :y="node.y"
          text-anchor="middle"
          dominant-baseline="central"
          font-size="13"
          font-weight="600"
          :class="onSephirah.has(node.number) ? 'fill-accent' : 'fill-ink-muted'"
        >
          {{ node.number }}
        </text>
        <!-- 名稱放在質點旁邊（左柱放左邊，中柱與右柱放右邊），避開往下走的路徑；描一圈底色，碰到線也看得清楚 -->
        <text
          :x="node.x + (node.x < WIDTH / 2 ? -(NODE_R + 4) : NODE_R + 4)"
          :y="node.y"
          :text-anchor="node.x < WIDTH / 2 ? 'end' : 'start'"
          dominant-baseline="central"
          font-size="13"
          class="fill-ink-soft stroke-surface [paint-order:stroke]"
          stroke-width="4"
          stroke-linejoin="round"
        >
          {{ node.zh }}
        </text>
        <!-- 同一個質點有兩張以上的牌：右上角標張數 -->
        <g v-if="(onSephirah.get(node.number)?.length ?? 0) > 1">
          <circle :cx="node.x + NODE_R - 2" :cy="node.y - NODE_R + 2" r="9" class="fill-surface stroke-accent" stroke-width="1.5" />
          <text
            :x="node.x + NODE_R - 2"
            :y="node.y - NODE_R + 2"
            text-anchor="middle"
            dominant-baseline="central"
            font-size="12"
            font-weight="600"
            class="fill-accent"
          >
            {{ onSephirah.get(node.number)?.length }}
          </text>
        </g>
      </g>
    </svg>

    <!-- 圖例：只列這次真的出現的樣式 -->
    <ul class="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-caption text-ink-muted">
      <li class="inline-flex items-center gap-1.5">
        <span class="inline-block h-3 w-3 rounded-full border border-accent bg-accent-hue/35" aria-hidden="true" />
        小牌落在的質點
      </li>
      <li class="inline-flex items-center gap-1.5">
        <span class="inline-block h-1 w-5 rounded-full bg-accent-hue" aria-hidden="true" />
        大牌的路徑
      </li>
      <li v-if="strongPaths.some((n) => onPath.has(n))" class="inline-flex items-center gap-1.5">
        <span class="inline-block h-1.5 w-5 rounded-full bg-accent" aria-hidden="true" />
        兩端都有牌的路徑
      </li>
    </ul>

    <div class="mt-3 rounded-2xl border border-tint/10 bg-tint/5 px-4 py-3" aria-live="polite">
      <template v-if="detail">
        <p class="text-body font-medium text-ink">{{ detail.title }}</p>
        <p v-if="detail.theme" class="text-caption text-ink-muted">{{ detail.theme }}</p>
        <ul v-if="detail.cards.length" class="mt-2 flex flex-wrap gap-2">
          <li v-for="card in detail.cards" :key="card.id" class="rounded-full border border-accent-hue/30 bg-accent-hue/10 px-3 py-0.5 text-caption text-accent">
            {{ card.name }}
          </li>
        </ul>
        <p v-else class="mt-1 text-caption text-ink-muted">這裡沒有抽到的牌。</p>
      </template>
      <p v-else class="text-caption text-ink-muted">點一個質點或一條路徑，看落在那裡的牌。小牌落在質點（圓圈），大牌是連接兩個質點的路徑（線）。</p>
    </div>
  </div>
</template>
