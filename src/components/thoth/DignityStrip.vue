<script setup lang="ts">
// 元素尊貴的關係列（v30 3-11 DignityStrip，規則 T1）：牌陣裡每一組相鄰或有關係的兩張牌，元素是互助、同類、中性還是相剋。
// - 關係、哪幾組要比都是後端算好的（analysis.dignity.pairs；單張是和今日旬牌比），這裡只排版、上色
// - 受阻的牌名用 warn 標出（牌卡本身的外框也會換色）
// - 一組一個小方塊、自動換行，手機上不會撐寬
import { computed } from 'vue'

import { RELATION_KIND_LABELS, RELATION_LABELS, RELATION_SYMBOLS, relationClass } from '../../lib/thoth/labels'
import type { ThothAnalysis, ThothElementRelation, ThothReadingCard, ThothReadingCardRef } from '../../types'

const props = defineProps<{
  cards: ThothReadingCard[]
  dignity: ThothAnalysis['dignity']
  companion?: { label: string; card: ThothReadingCardRef } | null
  // 凱爾特十字：每組標出是哪一種關係（交叉、深層…）；其他牌陣都是相鄰
  showKind: boolean
}>()

type Side = { key: string; label: string; name: string; blocked: boolean }
type Row = { key: string; a: Side; b: Side; relation: ThothElementRelation; kind: string }

const blocked = computed(() => new Set(props.dignity.blocked))

function sideOf(index: number): Side | null {
  const entry = props.cards[index]
  if (!entry) return null
  return { key: `card-${index}`, label: entry.position.label, name: entry.card.nameZh, blocked: blocked.value.has(index) }
}

const rows = computed<Row[]>(() => {
  const list: Row[] = []
  for (const pair of props.dignity.pairs) {
    const a = sideOf(pair.from)
    const b = sideOf(pair.to)
    if (!a || !b) continue
    list.push({ key: `${pair.from}-${pair.to}-${pair.kind}`, a, b, relation: pair.relation, kind: RELATION_KIND_LABELS[pair.kind] ?? '' })
  }
  // 單張牌陣：抽到的牌和今日旬牌比（neighbors 裡 companion: true 的那一筆）
  const companion = props.companion
  if (companion) {
    for (const entry of props.dignity.cards) {
      const a = sideOf(entry.index)
      for (const neighbor of entry.neighbors) {
        if (!a || !('companion' in neighbor)) continue
        list.push({
          key: `${entry.index}-companion`,
          a,
          b: { key: 'companion', label: companion.label, name: companion.card.nameZh, blocked: false },
          relation: neighbor.relation,
          kind: '',
        })
      }
    }
  }
  return list
})
</script>

<template>
  <section v-if="rows.length" class="space-y-3" aria-labelledby="thoth-dignity-strip">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id="thoth-dignity-strip" class="font-pixel text-title text-ink">元素關係</h2>
      <p class="text-caption text-ink-muted">＋ 互助　＝ 同類　・ 中性　× 相剋</p>
    </div>
    <ul class="flex flex-wrap gap-2">
      <li
        v-for="row in rows"
        :key="row.key"
        class="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 border-2 border-tint/10 bg-tint/5 px-3 py-2 text-body"
      >
        <span class="min-w-0" :class="row.a.blocked ? 'text-warn' : 'text-ink'">
          <span class="block text-caption text-ink-muted">{{ row.a.label }}</span>
          {{ row.a.name }}
        </span>
        <span
          class="inline-flex shrink-0 items-center gap-1 border-2 px-1.5 py-0.5 text-caption font-medium"
          :class="relationClass(row.relation)"
        >
          <span aria-hidden="true">{{ RELATION_SYMBOLS[row.relation] }}</span>{{ RELATION_LABELS[row.relation] }}
        </span>
        <span class="min-w-0" :class="row.b.blocked ? 'text-warn' : 'text-ink'">
          <span class="block text-caption text-ink-muted">{{ row.b.label }}</span>
          {{ row.b.name }}
        </span>
        <span v-if="showKind && row.kind" class="shrink-0 text-caption text-ink-muted">（{{ row.kind }}）</span>
      </li>
    </ul>
  </section>
</template>
