<script setup lang="ts">
// 問題步驟的「出生日期（可不填）」（v30 3-4、3-11、D6）。
// - 換算出生那天台北中午太陽所在的旬（本命旬），只把旬編號送後端，日期本身不送
// - 勾「記住」才存在這台瀏覽器（localStorage），取消勾選就清掉
// - 交界日（離旬的邊界 0.5° 內）兩旬都會比對，這裡先說明
import { computed, onMounted, watch } from 'vue'

import CheckboxField from '../CheckboxField.vue'
import { loadBirthDate, saveBirthDate } from '../../lib/thoth/birthDate'
import { decanPartLabel } from '../../lib/thoth/sky'
import { SIGN_KEYS, SIGN_LABELS, birthDecanOf } from '../../lib/thoth/zodiac'

const date = defineModel<string>({ required: true })
const remember = defineModel<boolean>('remember', { required: true })

// 後端的今日星空只算 1900～2100 年；出生日期也照這個範圍，而且不能是未來
const MIN_DATE = '1900-01-01'
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })

const result = computed(() => {
  if (!date.value) return null
  if (date.value < MIN_DATE || date.value > today) return { error: '請輸入 1900 年到今天之間的日期。' }
  const decan = birthDecanOf(date.value)
  if (!decan) return { error: '日期格式不正確。' }
  const label = (index: number) => `${SIGN_LABELS[SIGN_KEYS[Math.floor(index / 3)]!]}座${decanPartLabel(index)}`
  return { label: label(decan.decan), neighbor: decan.neighbor === null ? '' : label(decan.neighbor) }
})

// 只在這頁第一次打開時讀一次：有記住的日期就帶入並勾起「記住」
onMounted(() => {
  if (date.value) return
  const saved = loadBirthDate()
  if (saved) {
    date.value = saved
    remember.value = true
  }
})

watch([date, remember], ([value, keep]) => saveBirthDate(keep && !result.value?.error ? value : ''))
</script>

<template>
  <div class="space-y-2">
    <label class="block space-y-2">
      <!-- 和旁邊的「問題類型」「牌陣」標籤（SelectField 的舊字級）對齊：用最接近、又不低於 13px 的 caption -->
      <span class="block text-caption font-medium text-ink-soft">出生日期（可不填）</span>
      <span class="flex flex-wrap items-center gap-2">
        <input
          v-model="date"
          type="date"
          :min="MIN_DATE"
          :max="today"
          class="h-10 w-0 min-w-[10rem] flex-1 border-2 border-tint/10 bg-tint/5 px-3 text-body text-ink outline-none transition focus:border-accent-hue/40 focus:bg-tint/8 sm:max-w-[14rem]"
        />
        <button
          v-if="date"
          type="button"
          class="h-10 cursor-pointer border-2 border-tint/15 px-3 text-button text-ink-soft transition hover:bg-tint/10 active:translate-x-[2px] active:translate-y-[2px]"
          @click="date = ''"
        >
          清除
        </button>
      </span>
    </label>
    <CheckboxField v-model="remember" :disabled="!date || Boolean(result?.error)">
      <span class="text-body">記住在這台瀏覽器</span>
    </CheckboxField>

    <p v-if="result?.error" class="text-caption text-warn">{{ result.error }}</p>
    <p v-else-if="result" class="text-caption text-ink-soft">
      本命旬：{{ result.label }}
      <template v-if="result.neighbor">．交界日，{{ result.neighbor }}也會一起比對</template>
    </p>
    <p class="text-caption text-ink-muted">
      填了會比對抽到的牌和你出生那天的太陽位置。只送出換算後的旬，不送出生日期；不用填出生時間。
    </p>
  </div>
</template>
