<script setup lang="ts">
// 學習手冊逐張說明的小樹圖（2026-12-05 使用者看愚者的「路徑 11，從第 1 站到第 2 站」：「有圖例嗎，有點抽象難懂」）。
// 大牌：把它走的那條路徑畫成亮線，兩端的站點一起亮；小牌、宮廷牌：亮它所在的那一站。
// 不能點、不列牌（那是結果頁 TreeOfLifeDiagram 的事），座標和它共用 lib/thoth/treeOfLife
// routes：質點另外把經過它的路徑畫成淡金色（第 3 章逐個質點，對照文字裡「經過的路徑」）
import { computed } from 'vue'

import { sephirahOf, treeLayout, treePathOf } from '../../lib/thoth/treeOfLife'

const props = defineProps<{ path?: number | null; sephirah?: number | null; routes?: boolean }>()

const WIDTH = 120
const HEIGHT = 188
const NODE_R = 9
const layout = treeLayout({ centerX: WIDTH / 2, top: 14, xUnit: 36, yUnit: 20 })

const route = computed(() => (props.path ? treePathOf(props.path) ?? null : null))
const lit = computed(() => {
  if (route.value) return new Set([route.value.from, route.value.to])
  return new Set(props.sephirah ? [props.sephirah] : [])
})

// 經過這一站的路徑（只在 routes 時畫）
const through = computed(() => {
  const at = props.sephirah
  if (!props.routes || !at || props.path) return new Set<number>()
  return new Set(layout.paths.filter((p) => p.from === at || p.to === at).map((p) => p.number))
})

const name = (number: number) => `${number} ${sephirahOf(number)?.zh ?? ''}`
// 圖下的說明，也當成整張圖的替代文字
const caption = computed(() => {
  // 橫的路徑（皇后 2↔3、慾望 4↔5、高塔 7↔8）沒有上下之分，和第 3 章的標題一樣用 ↔
  if (route.value) return `${name(route.value.from)} ${sephirahOf(route.value.from)?.y === sephirahOf(route.value.to)?.y ? '↔' : '→'} ${name(route.value.to)}`
  return props.sephirah ? `第 ${props.sephirah} 站 ${sephirahOf(props.sephirah)?.zh ?? ''}` : ''
})
const label = computed(() =>
  route.value ? `生命之樹：第 ${props.path} 路徑，連接 ${caption.value.replace(/ [→↔] /, ' 與 ')}` : `生命之樹：落在${caption.value}`,
)
</script>

<template>
  <figure v-if="caption" class="flex flex-col items-center gap-1">
    <svg :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" class="block h-auto w-full" role="img" :aria-label="label">
      <!-- 22 條路徑先畫成淡線，這張牌的那一條最後畫、蓋在上面 -->
      <line
        v-for="p in layout.paths"
        :key="p.number"
        :x1="p.a.x"
        :y1="p.a.y"
        :x2="p.b.x"
        :y2="p.b.y"
        :class="through.has(p.number) ? 'stroke-accent-hue' : 'stroke-tint/25'"
        :stroke-width="through.has(p.number) ? 3 : 1.5"
      />
      <line
        v-if="route"
        :x1="layout.point(route.from).x"
        :y1="layout.point(route.from).y"
        :x2="layout.point(route.to).x"
        :y2="layout.point(route.to).y"
        class="stroke-accent"
        stroke-width="5"
        stroke-linecap="round"
      />
      <g v-for="node in layout.nodes" :key="node.number">
        <circle
          :cx="node.x"
          :cy="node.y"
          :r="NODE_R"
          :class="lit.has(node.number) ? 'fill-accent stroke-accent' : 'fill-surface stroke-tint/40'"
          stroke-width="1.5"
        />
        <text
          :x="node.x"
          :y="node.y"
          text-anchor="middle"
          dominant-baseline="central"
          font-size="10"
          font-weight="600"
          :class="lit.has(node.number) ? 'fill-surface' : 'fill-ink-muted'"
        >
          {{ node.number }}
        </text>
      </g>
    </svg>
    <figcaption class="whitespace-nowrap text-center text-caption leading-tight text-accent" aria-hidden="true">{{ caption }}</figcaption>
  </figure>
</template>
