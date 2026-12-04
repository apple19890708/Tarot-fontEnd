<script setup lang="ts">
// 托特塔羅（v30，計畫書在後端 doc/v30-thoth-tarot-plan.md）。開放給所有登入會員（D2），由路由 meta.auth 擋。
// 目前是階段 1F 的骨架：入口、牌背、兩張固定的圖（生命之樹、黃道輪）。
// 占卜流程（問題 → 抽牌 → 結果，用 useReadingFlow）在後端的 /cards、/spreads、draw 定案後接上（階段 5）
import { onBeforeUnmount } from 'vue'

import TreeOfLifeDiagram from '../components/thoth/TreeOfLifeDiagram.vue'
import ZodiacWheel from '../components/thoth/ZodiacWheel.vue'
import { installPixelCardBack, installThothCardBack } from '../lib/pixelArt'

// 生命之樹牌背：要在子元件畫出牌背之前換好；離開這頁換回塔羅的
installThothCardBack()
onBeforeUnmount(installPixelCardBack)
</script>

<template>
  <div class="flex min-h-full flex-col text-ink">
    <div class="mx-auto flex w-full min-w-0 max-w-6xl flex-1 flex-col gap-4 px-0 py-2 sm:gap-6 sm:px-5 md:px-8">
      <!-- 標題直接疊在背景上（沒有面板當底）：on-scene 讓它白天也用黑夜的顏色 -->
      <header class="on-scene text-center">
        <h1 class="font-pixel text-display text-ink">托特塔羅</h1>
        <p class="mt-1 text-caption text-ink-muted">
          托特塔羅．78 張牌、不分正逆位。每張牌都對應占星與生命之樹：結果會看牌落在黃道與樹上的哪裡、和今天的星空有什麼連結，以及相鄰的牌元素是互助還是相剋。
        </p>
      </header>

      <section class="flex w-full min-w-0 flex-1 flex-col gap-5 border-2 border-tint/10 bg-surface p-4 shadow-[4px_4px_0_var(--c-shade)] sm:p-6">
        <p class="text-body text-ink-soft">托特塔羅的占卜流程還在開發中。下面是結果頁會用到的兩張圖，抽到的牌會標在上面。</p>
        <div class="@container grid min-w-0 grid-cols-1 gap-6 md:grid-cols-2">
          <div class="min-w-0">
            <h2 class="mb-2 text-title font-semibold text-ink">生命之樹</h2>
            <TreeOfLifeDiagram :cards="[]" />
          </div>
          <div class="min-w-0">
            <h2 class="mb-2 text-title font-semibold text-ink">黃道輪</h2>
            <ZodiacWheel :cards="[]" />
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
