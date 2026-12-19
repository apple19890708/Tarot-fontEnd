<script setup lang="ts">
// 結果頁的段落標題：兩側細線夾著 ✦ 與標題，置中（2026-12-14 參考其他塔羅網站的排版）。
// 只在寬的容器（@xl，桌機與平板）顯示；手機版面不變，由呼叫端決定手機要不要另外放小標
defineProps<{ title: string }>()
</script>

<template>
  <h3 class="hidden items-center gap-4 text-title font-semibold tracking-[0.12em] text-ink @xl:flex">
    <span class="h-px flex-1 bg-gradient-to-r from-transparent to-accent-hue/40" aria-hidden="true" />
    <span class="text-caption text-accent" aria-hidden="true">✦</span>
    {{ title }}
    <span class="text-caption text-accent" aria-hidden="true">✦</span>
    <span class="h-px flex-1 bg-gradient-to-l from-transparent to-accent-hue/40" aria-hidden="true" />
  </h3>
</template>
