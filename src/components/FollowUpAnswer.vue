<script setup lang="ts">
import { computed } from 'vue'

import { AI_TABLE_CLASS, READING_PROSE, renderAiMarkdown } from '../lib/aiMarkdown'

// 追問的 AI 回答的一段（某一次追問的回答）。由 FollowUpPanel 依標題切開後，放在各自的追問底下。
// summary：綜合來看，只放在最後一個有回答的追問裡——之後再追問、重新回答時結論會變，跟著移到最新那一次
// （2026-11-13 使用者要求）
const props = defineProps<{ text: string; title: string; summary?: string }>()

const html = computed(() => renderAiMarkdown(props.text))
const summaryHtml = computed(() => (props.summary ? renderAiMarkdown(props.summary) : ''))

// 內文和 AI 解讀共用 READING_PROSE（閱讀字型、行高、一行的字數上限）
const BODY_CLASS = `mt-2 space-y-3 ${READING_PROSE}`
</script>

<template>
  <div class="min-w-0 border-l-4 border-accent-hue/60 bg-accent-hue/5 px-3 py-3 sm:rounded-r-2xl sm:px-6 sm:py-5">
    <template v-if="text">
      <p class="text-caption font-medium text-accent">{{ title }}</p>
      <div :class="[AI_TABLE_CLASS, BODY_CLASS]" v-html="html" />
    </template>

    <div v-if="summaryHtml" :class="text ? 'mt-4 border-t border-tint/10 pt-4' : ''">
      <p class="text-caption font-medium text-accent">綜合來看</p>
      <div :class="[AI_TABLE_CLASS, BODY_CLASS]" v-html="summaryHtml" />
    </div>
  </div>
</template>
