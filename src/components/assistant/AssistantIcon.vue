<script setup lang="ts">
// AI 小助手專用的線條圖示（inline SVG，不加套件）。顏色跟著文字（currentColor）。
// 只給小助手用：網站其他地方是像素風的圖示（CrystalBallIcon、PixelChevron…），不要拿這個去換。
// 一律是裝飾（aria-hidden）：按鈕自己要有 aria-label 或文字
import { computed } from 'vue'

export type AssistantIconName =
  | 'new'
  | 'history'
  | 'collapse'
  | 'chevron'
  | 'copy'
  | 'check'
  | 'refresh'
  | 'search'
  | 'paperclip'
  | 'close'
  | 'plus'
  | 'arrow-up'
  | 'stop'
  | 'arrow-left'
  | 'thumb-up'
  | 'thumb-down'

type Shape = { tag: 'path' | 'circle' | 'rect'; attrs: Record<string, string | number> }

const p = (d: string): Shape => ({ tag: 'path', attrs: { d } })

const SHAPES: Record<AssistantIconName, Shape[]> = {
  new: [p('M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6'), p('M18.4 3.6a2 2 0 0 1 2.9 2.9L13 14.8l-3.8 1 1-3.8Z')],
  history: [{ tag: 'circle', attrs: { cx: 12, cy: 12, r: 9 } }, p('M12 7v5l3.2 2')],
  collapse: [p('m6 9 6 6 6-6')],
  chevron: [p('m7 10 5 5 5-5')],
  copy: [{ tag: 'rect', attrs: { x: 9, y: 9, width: 11, height: 11, rx: 2 } }, p('M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5')],
  check: [p('M20 6 9 17l-5-5')],
  refresh: [p('M20 12a8 8 0 1 1-2.4-5.7L20 8.5'), p('M20 3.5v5h-5')],
  search: [{ tag: 'circle', attrs: { cx: 11, cy: 11, r: 7 } }, p('m20 20-4-4')],
  paperclip: [p('m20.5 11.5-8.2 8.2a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9')],
  close: [p('M18 6 6 18'), p('m6 6 12 12')],
  plus: [p('M12 5v14'), p('M5 12h14')],
  'arrow-up': [p('M12 19V5'), p('m5 12 7-7 7 7')],
  stop: [{ tag: 'rect', attrs: { x: 7, y: 7, width: 10, height: 10, rx: 1.5, fill: 'currentColor', stroke: 'none' } }],
  'arrow-left': [p('M19 12H5'), p('m12 19-7-7 7-7')],
  'thumb-up': [p('M7 10v11'), p('M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 8a2 2 0 0 1-1.9 1.4H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8a2 2 0 0 0 1.8-1.1L12 2a3.1 3.1 0 0 1 3 3.9Z')],
  'thumb-down': [p('M17 14V3'), p('M9 18.1 10 14H4.2a2 2 0 0 1-1.9-2.6l2.3-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.8a2 2 0 0 0-1.8 1.1L12 22a3.1 3.1 0 0 1-3-3.9Z')],
}

const props = defineProps<{ name: AssistantIconName }>()
const shapes = computed(() => SHAPES[props.name])
</script>

<template>
  <!-- 大小：預設 1em（width／height 屬性），要別的大小在使用的地方加 class（例如 h-5 w-5），class 會蓋過屬性 -->
  <svg
    class="shrink-0"
    width="1em"
    height="1em"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <component :is="shape.tag" v-for="(shape, index) in shapes" :key="index" v-bind="shape.attrs" />
  </svg>
</template>
