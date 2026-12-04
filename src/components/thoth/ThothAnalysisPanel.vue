<script setup lang="ts">
// 托特的組合分析（v30 3-11 ThothAnalysisPanel，規則 T1～T8）。
// 文字全部是後端 formatter 產生的 text.sections，照後端給的順序顯示（dignity、elements、astrology、aspects、tree、courts、sky、birth）。
// 前端只用結構化欄位在段落標題下放一排摘要標籤（尊貴各幾張、相位與模式），不組句子。
// 元素分布的句子本身就列了各幾張，不再重複放標籤
import { computed } from 'vue'

import { DIGNITY_LABELS, MODALITY_LABELS, TONE_LABELS, dignityClass } from '../../lib/thoth/labels'
import type { ThothAnalysis, ThothDignityState, ThothModality, ThothTextSection } from '../../types'

const props = defineProps<{
  analysis: ThothAnalysis
  sections: ThothTextSection[]
}>()

const DIGNITY_ORDER: ThothDignityState[] = ['well', 'blocked', 'mixed', 'mediator', 'neutral']
const MODALITY_ORDER: ThothModality[] = ['cardinal', 'fixed', 'mutable']

const NEUTRAL_TAG = 'border-tint/15 bg-tint/5 text-ink-soft'
const STRONG_TAG = 'border-accent-hue/40 bg-accent-hue/10 text-accent'

type Tag = { key: string; label: string; class: string }

// 每一段的摘要標籤；沒有的段落不放
const tags = computed<Record<string, Tag[]>>(() => {
  const a = props.analysis
  const result: Record<string, Tag[]> = {}

  result.dignity = DIGNITY_ORDER.filter((state) => a.dignity.counts[state] > 0).map((state) => ({
    key: state,
    label: `${DIGNITY_LABELS[state]} ${a.dignity.counts[state]}`,
    class: dignityClass(state),
  }))

  if (a.aspects) {
    const aspects = a.aspects
    result.aspects = [
      ...(['support', 'tension', 'merge'] as const)
        .filter((tone) => aspects.tones[tone] > 0)
        .map((tone) => ({
          key: tone,
          label: `${TONE_LABELS[tone]} ${aspects.tones[tone]}`,
          class: tone === 'support' ? 'border-ok-hue/40 bg-ok-hue/10 text-ok' : tone === 'tension' ? 'border-warn/50 bg-warn/10 text-warn' : NEUTRAL_TAG,
        })),
      ...MODALITY_ORDER.map((modality) => ({
        key: modality,
        label: `${MODALITY_LABELS[modality]} ${aspects.modalities[modality]}`,
        class: aspects.stage === modality ? STRONG_TAG : NEUTRAL_TAG,
      })),
    ]
  }
  return result
})
</script>

<template>
  <section class="space-y-4 border-2 border-tint/10 bg-sink/45 p-4 sm:p-5">
    <h2 class="font-pixel text-title text-ink">組合分析</h2>

    <div v-if="sections.length" class="space-y-4">
      <div v-for="section in sections" :key="section.key" class="space-y-1.5">
        <h3 class="text-subtitle font-medium text-accent">{{ section.title }}</h3>
        <div v-if="tags[section.key]?.length" class="flex flex-wrap gap-1.5">
          <span v-for="tag in tags[section.key]" :key="tag.key" class="border-2 px-2 py-0.5 text-caption tabular-nums" :class="tag.class">
            {{ tag.label }}
          </span>
        </div>
        <ul class="space-y-1.5 text-body text-ink-soft">
          <li v-for="(line, index) in section.lines" :key="index" class="flex gap-2">
            <span class="shrink-0 text-ink-muted" aria-hidden="true">・</span>
            <span class="min-w-0">{{ line }}</span>
          </li>
        </ul>
      </div>
    </div>
    <p v-else class="text-body text-ink-muted">這次沒有可以顯示的組合分析。</p>
  </section>
</template>
