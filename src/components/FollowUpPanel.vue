<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'

import FollowUpAnswer from './FollowUpAnswer.vue'
import FollowUpFanDraw from './FollowUpFanDraw.vue'
import FollowUpInputDraw from './FollowUpInputDraw.vue'
import { FOLLOW_UP_PRIMARY, FOLLOW_UP_SEGMENT, FOLLOW_UP_SEGMENT_OFF, FOLLOW_UP_SEGMENT_ON } from './followUpButtons'
import NarrationFeedback from './NarrationFeedback.vue'
import SkeletonBlock from './SkeletonBlock.vue'
import { splitFollowUpAnswer } from '../lib/aiMarkdown'
import { canUseAi, isLoggedIn } from '../lib/auth'
import { CARD_IMAGE_HEIGHT, CARD_IMAGE_WIDTH, cardImageUrl, cardSrcset } from '../lib/cardStyle'
import { smoothScrollTo } from '../lib/motion'
import type { FollowUpController } from '../lib/useFollowUps'
import { FOLLOW_UP_MAX_CARDS, FOLLOW_UP_MAX_ROUNDS, FOLLOW_UP_QUESTION_MAX, type ManualCardPick } from '../types'

// 抽牌追問（v23，2026-11-13 使用者要求）：放在牌陣下面。
// 由上到下：已經抽出的補充牌與各自的 AI 回答（每次追問一組）→ 專屬的 AI 追問按鈕 → 下一次追問的輸入與抽牌。
// AI 的回答是一篇，依「## 追問 N」切開放在各自的追問底下；「綜合來看」放進最後一個有回答的追問裡
// （再追問、重新回答時結論會變，跟著移到最新那一次）
// （2026-11-13 使用者要求；原本整篇接在 AI 解讀下面，要上下來回對照）。
const props = defineProps<{ followUp: FollowUpController }>()
// 同一頁有兩個追問區（例如紀錄頁）時 label 的 id 不能撞
const uid = useId()

// 未登入時按 AI 追問：交給外層帶去登入頁（先存好目前的結果）
const emit = defineEmits<{ requestLogin: [] }>()

const question = ref('')
const count = ref(1)
const COUNTS = Array.from({ length: FOLLOW_UP_MAX_CARDS }, (_, index) => index + 1)

const roundsLeft = computed(() => FOLLOW_UP_MAX_ROUNDS - props.followUp.rounds.length)
const canDraw = computed(() => question.value.trim().length > 0 && !props.followUp.drawing)

// 抽牌方式：自己抽（扇形牌堆，同手動抽牌，預設）、自動抽（2026-11-13 使用者要求能自己抽），
// 或選已抽的牌（手上用實體牌抽好了，直接指定是哪幾張、正逆位；2026-12-11 使用者要求）
type DrawWay = 'fan' | 'auto' | 'input'
const DRAW_WAYS: { key: DrawWay; label: string }[] = [
  { key: 'fan', label: '自己抽牌' },
  { key: 'auto', label: '自動抽牌' },
  { key: 'input', label: '選已抽的牌' },
]
const drawWay = ref<DrawWay>('fan')
// 自己抽、選已抽的牌：按「開始抽牌／開始選牌」才展開（牌堆很高，不要一進頁面就擋住下面的內容）
const drawOpen = ref(false)
const START_LABELS: Record<DrawWay, string> = { fan: '開始抽牌', auto: '抽補充牌', input: '開始選牌' }

// 把畫面帶到第 N 次追問的開頭。
// 原因（2026-11-19 使用者回報「追問完視窗自動往下，看不到剛才的追問」）：使用者這時看著的是下面的牌堆或按鈕，
// 新的追問、AI 回答都插在它們上面，瀏覽器的捲動錨定（scroll anchoring）會讓眼前的元素維持在原位，
// 結果新內容全被推到畫面上方看不見；牌堆收起來時整頁又變短，看起來像被往下帶。所以主動捲到那一次追問
const panelEl = ref<HTMLElement | null>(null)
async function scrollToRound(roundIndex: number) {
  await nextTick()
  const el = panelEl.value?.querySelector<HTMLElement>(`[data-round="${roundIndex}"]`)
  if (!el) return
  smoothScrollTo(el.getBoundingClientRect().top + window.scrollY - 16)
}

// 不帶 picks＝自動抽；自己抽牌是 picked、選已抽的牌是 manual（後端存進紀錄，畫面標「手動選的牌」）
async function draw(picks?: { cards: ManualCardPick[]; method: 'picked' | 'manual' }) {
  if (!canDraw.value) return
  const ok = await props.followUp.draw(question.value.trim(), picks?.cards.length ?? count.value, picks)
  // 抽成功才清掉輸入、收起牌堆；失敗時留著，使用者不用重來
  if (ok) {
    question.value = ''
    drawOpen.value = false
    // 抽完直接請 AI 回答，不用再按一次（2026-11-19 使用者要求）。
    // 沒開通或沒登入時照舊停在這裡，由下面的按鈕說明要怎麼做；上一篇回答還在寫時，useFollowUps.ask 會略過，等寫完再按
    if (canUseAi.value && !isAnswering.value) ask()
    else void scrollToRound(props.followUp.rounds.length - 1)
  }
}

// 請 AI 回答：帶到這次要寫的第一個追問（新的追問；重新回答時是最後一次），看得到回答從那裡長出來
function ask() {
  const rounds = props.followUp.rounds.length
  const target = hasNewRounds.value ? props.followUp.answeredRounds : props.followUp.narrationText ? rounds - 1 : 0
  void props.followUp.ask()
  void scrollToRound(Math.min(Math.max(target, 0), rounds - 1))
}

function startDraw() {
  if (!canDraw.value) return
  if (drawWay.value === 'auto') {
    void draw()
  } else {
    drawOpen.value = true
  }
}

// 換抽牌方式或抽滿了：收起牌堆
watch(drawWay, () => (drawOpen.value = false))

// 點補充牌看牌義，一次只開一張；換一組牌時收起來
const openCard = ref<string | null>(null)
const cardKey = (roundIndex: number, cardIndex: number) => `${roundIndex}-${cardIndex}`
function toggleCard(key: string) {
  openCard.value = openCard.value === key ? null : key
}
watch(
  () => props.followUp.rounds.length,
  (length, previous) => {
    if (length < previous) openCard.value = null
  },
)

const isAnswering = computed(
  () => props.followUp.narrationStatus === 'loading' || props.followUp.narrationStatus === 'streaming',
)
// 延伸回答寫完之後又追問：按鈕與說明要講清楚現在的回答還沒包含新的追問
const hasNewRounds = computed(
  () => props.followUp.narrationStatus === 'done' && props.followUp.answeredRounds < props.followUp.rounds.length,
)
const AI_LABELS = { first: '請 AI 回答追問', again: '重新回答', withNew: '請 AI 回答新的追問' } as const
const aiLabelKey = computed<keyof typeof AI_LABELS>(() => {
  if (hasNewRounds.value) return 'withNew'
  return props.followUp.narrationText ? 'again' : 'first'
})

const answer = computed(() => splitFollowUpAnswer(props.followUp.narrationText))
// 綜合來看放在哪一次追問裡：最後一個有回答的。AI 沒照標題寫（一節都切不出來）時是 -1，改放在所有追問的最後
const summaryIndex = computed(() => {
  const rounds = answer.value.rounds
  for (let index = rounds.length - 1; index >= 0; index -= 1) {
    if (rounds[index]) return index
  }
  return -1
})
// 寫完之後又追問的那幾次還沒有回答
const isUnanswered = (roundIndex: number) =>
  props.followUp.narrationStatus === 'done' && roundIndex >= props.followUp.answeredRounds

const orientationLabel = (orientation: 'upright' | 'reversed') => (orientation === 'upright' ? '正位' : '逆位')
</script>

<template>
  <section ref="panelEl" class="min-w-0 border-2 border-tint/10 bg-sink/45 p-3 sm:rounded-[1.75rem] sm:border sm:p-8">
    <p class="text-caption uppercase tracking-[0.3em] text-ink-muted">Follow-up</p>
    <h3 class="mt-2 text-title font-semibold text-ink">追問與補充牌</h3>
    <p class="mt-1 text-caption text-ink-muted">
      還想知道更多？針對同一件事再問、再抽 1～{{ FOLLOW_UP_MAX_CARDS }} 張補充牌，最多 {{ FOLLOW_UP_MAX_ROUNDS }} 次。補充牌和上面的牌來自同一副，不會重複。
    </p>

    <!-- 已經抽出的補充牌：每次追問一組 -->
    <ol v-if="followUp.rounds.length > 0" class="mt-4 space-y-4">
      <li
        v-for="(round, roundIndex) in followUp.rounds"
        :key="roundIndex"
        :data-round="roundIndex"
        class="min-w-0 border-2 border-tint/10 bg-tint/5 p-3 sm:rounded-2xl sm:border sm:p-6"
      >
        <p class="text-caption text-ink-muted">
          追問 {{ roundIndex + 1 }}<template v-if="round.method === 'manual'">・手動選的牌</template>
        </p>
        <p class="mt-1 break-words text-body font-medium text-accent sm:text-subtitle">{{ round.question }}</p>

        <div class="mt-3 flex flex-wrap gap-3">
          <button
            v-for="(entry, cardIndex) in round.cards"
            :key="entry.card.id"
            type="button"
            class="flex w-[7.5em] cursor-pointer flex-col items-center gap-2 border-2 p-2 text-center transition hover:bg-tint/10 active:translate-x-[1px] active:translate-y-[1px]"
            :class="
              openCard === cardKey(roundIndex, cardIndex) ? 'border-ink-soft/60 bg-tint/10' : 'border-tint/10 bg-sink/30'
            "
            :aria-expanded="openCard === cardKey(roundIndex, cardIndex)"
            :aria-label="`${entry.card.nameZh}${orientationLabel(entry.orientation)}，看牌義`"
            @click="toggleCard(cardKey(roundIndex, cardIndex))"
          >
            <img
              v-if="cardImageUrl(entry.card.image)"
              :src="cardImageUrl(entry.card.image)"
              :srcset="cardSrcset(entry.card.image)"
              sizes="56px"
              :width="CARD_IMAGE_WIDTH" :height="CARD_IMAGE_HEIGHT"
              loading="lazy"
              decoding="async"
              :alt="entry.card.nameZh"
              class="h-24 w-14 object-cover shadow-lg"
              :class="{ 'rotate-180': entry.orientation === 'reversed' }"
            />
            <span class="block w-full truncate text-body text-ink" :title="entry.card.nameZh">{{ entry.card.nameZh }}</span>
            <span class="border-2 border-accent-hue/20 bg-accent-hue/10 px-2 py-0.5 text-caption text-accent">
              {{ orientationLabel(entry.orientation) }}
            </span>
          </button>
        </div>

        <!-- 點了哪一張就在這組下面顯示它的牌義 -->
        <template v-for="(entry, cardIndex) in round.cards" :key="`meaning-${entry.card.id}`">
          <div
            v-if="openCard === cardKey(roundIndex, cardIndex)"
            class="mt-3 max-h-[18rem] min-w-0 overflow-y-auto border-2 border-tint/10 bg-sink/30 p-3"
          >
            <p class="text-body font-medium text-ink">{{ entry.card.nameZh }}・{{ orientationLabel(entry.orientation) }}</p>
            <div class="mt-2 flex flex-wrap gap-2">
              <span
                v-for="keyword in entry.card.keywords.slice(0, 4)"
                :key="keyword"
                class="bg-tint/8 px-2 py-0.5 text-caption text-ink-soft"
              >
                {{ keyword }}
              </span>
            </div>
            <div v-if="entry.meaning?.length" class="mt-3 space-y-3">
              <div v-for="group in entry.meaning" :key="group.heading">
                <p class="text-caption font-medium text-accent">{{ group.heading }}</p>
                <ul class="mt-1 space-y-1 text-body text-ink-soft">
                  <li v-for="line in group.lines" :key="line">{{ line }}</li>
                </ul>
              </div>
            </div>
            <ul v-else class="mt-3 space-y-1 text-body text-ink-soft">
              <li v-for="line in entry.highlights" :key="line">{{ line }}</li>
            </ul>
          </div>
        </template>

        <!-- 這次追問的 AI 回答 -->
        <FollowUpAnswer
          v-if="answer.rounds[roundIndex]"
          class="mt-3"
          title="AI 回答"
          :text="answer.rounds[roundIndex]!"
          :summary="roundIndex === summaryIndex ? answer.summary : ''"
        />
        <div v-else-if="isAnswering" class="mt-3 space-y-2.5" aria-hidden="true">
          <SkeletonBlock class="h-3 w-full" />
          <SkeletonBlock class="h-3 w-11/12" />
          <SkeletonBlock class="h-3 w-3/5" />
        </div>
        <p v-else-if="isUnanswered(roundIndex)" class="mt-3 text-caption text-ink-muted">
          這次追問還沒有 AI 回答，到下面按「請 AI 回答新的追問」。
        </p>
      </li>
    </ol>

    <!-- AI 沒照「## 追問 N」寫、切不出各次的回答時，整篇放在所有追問的最後，不會不見 -->
    <FollowUpAnswer v-if="answer.summary && summaryIndex < 0" class="mt-4" title="AI 回答" text="" :summary="answer.summary" />

    <!-- 專屬的 AI 追問按鈕：有補充牌才出現。放在所有追問與綜合來看的正下方，
         看完回答就能按「重新回答」，不用越過下一次追問的輸入區（2026-11-13 使用者要求） -->
    <div v-if="followUp.rounds.length > 0" class="mt-4 flex flex-wrap items-center gap-3 border-t border-tint/10 pt-4">
      <!-- 回饋（v25）：已經是紀錄、每一次追問都有回答時才顯示（有新的追問還沒回答時不顯示，2026-11-19 使用者回報）；
           重新回答後是新的一篇，用 key 換一個新的 -->
      <NarrationFeedback
        v-if="followUp.readingId && followUp.narrationStatus === 'done' && followUp.narrationText && !hasNewRounds"
        :key="`${followUp.readingId}-${followUp.answerVersion}`"
        class="w-full"
        :reading-id="followUp.readingId"
        target="followUp"
        :initial="followUp.feedback"
      />
      <template v-if="isAnswering">
        <span class="text-caption text-ink-muted" aria-live="polite">
          {{ followUp.narrationStatus === 'loading' ? '正在整理追問的回答…' : 'AI 正在撰寫，回答會出現在每個追問底下…' }}
        </span>
        <button
          type="button"
          class="h-8 cursor-pointer border-2 border-tint/15 bg-tint/5 px-4 text-button text-ink transition hover:bg-tint/10 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
          @click="followUp.stop()"
        >
          停止
        </button>
      </template>
      <template v-else-if="canUseAi">
        <button
          type="button"
          class="grid h-9 cursor-pointer items-center border-2 border-accent-hue/40 bg-accent-hue/15 px-5 text-button font-medium text-accent transition hover:bg-accent-hue/25 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
          @click="ask()"
        >
          <span
            v-for="(label, key) in AI_LABELS"
            :key="key"
            class="[grid-area:1/1] text-center"
            :class="aiLabelKey === key ? '' : 'invisible'"
            :aria-hidden="aiLabelKey !== key"
          >
            {{ label }}
          </span>
        </button>
        <span class="min-w-0 flex-1 basis-[14em] text-caption text-ink-muted">
          <template v-if="followUp.narrationStatus === 'error'">{{ followUp.narrationError }}</template>
          <template v-else-if="followUp.narrationStatus === 'stopped'">已停止，以上是目前寫出的部分。</template>
          <template v-else-if="hasNewRounds">最新的追問還沒有回答；之前的回答會保留，只寫新的與綜合來看。</template>
          <template v-else-if="followUp.synced === true">回答已存進這筆紀錄。</template>
          <template v-else-if="followUp.synced === false">這次的回答沒有存進紀錄，可以再回答一次。</template>
          <template v-else-if="followUp.narrationStatus === 'done'">不滿意可以重新回答，只會重寫最後一次追問與綜合來看。</template>
          <template v-else>AI 會把原本的牌陣和所有補充牌放在一起看，回答放在每個追問底下。</template>
        </span>
      </template>
      <template v-else-if="!isLoggedIn">
        <button
          type="button"
          class="h-9 cursor-pointer border-2 border-accent-hue/40 bg-accent-hue/15 px-5 text-button font-medium text-accent transition hover:bg-accent-hue/25 active:translate-x-[2px] active:translate-y-[2px] font-pixel"
          @click="emit('requestLogin')"
        >
          請 AI 回答追問（需登入）
        </button>
        <span class="min-w-0 flex-1 basis-[14em] text-caption text-ink-muted">補充牌的牌義不用登入就能看；AI 回答會產生費用，登入後才能用。</span>
      </template>
      <span v-else class="text-caption text-ink-muted">AI 解讀尚未開通，無法請 AI 回答追問；補充牌的牌義可以照常看。</span>
    </div>

    <!-- 追問的輸入與抽牌：有追問時和上面的回答、按鈕用分隔線隔開 -->
    <div v-if="roundsLeft > 0" class="mt-4 space-y-3" :class="{ 'border-t border-tint/10 pt-4': followUp.rounds.length > 0 }">
      <label class="block">
        <span class="text-caption text-ink-soft">
          想追問什麼？（還可以追問 {{ roundsLeft }} 次）
        </span>
        <textarea
          v-model="question"
          rows="2"
          :maxlength="FOLLOW_UP_QUESTION_MAX"
          :disabled="followUp.drawing"
          placeholder="例如：接下來三個月要注意什麼？有什麼是我還沒看到的？"
          class="mt-1 block w-full resize-y border-2 border-tint/15 bg-sink/40 px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-accent-hue/50 focus:outline-none disabled:opacity-60"
        />
      </label>

      <!-- 設定和動作分開（2026-12-11 使用者：「開始抽牌按鈕應該做點區隔 不然很容易誤會」）：
           抽幾張、抽牌方式是兩組分段切換（選中用中性色，同頁的設定類按鈕，見 ui-check 第 0 節），
           「開始」放在分隔線下面，用主要按鈕的樣子、比選項大，原本三顆排一列像是第三種抽法 -->
      <div class="flex flex-wrap gap-x-6 gap-y-3">
        <div class="min-w-0">
          <span :id="`${uid}-count`" class="block text-caption text-ink-soft">抽幾張</span>
          <div class="mt-1 inline-flex gap-1 border-2 border-tint/10 bg-sink/20 p-1" role="group" :aria-labelledby="`${uid}-count`">
            <button
              v-for="option in COUNTS"
              :key="option"
              type="button"
              :class="[FOLLOW_UP_SEGMENT, 'w-9 min-w-[44px] desk:min-w-0', count === option ? FOLLOW_UP_SEGMENT_ON : FOLLOW_UP_SEGMENT_OFF]"
              :aria-pressed="count === option"
              :disabled="followUp.drawing"
              @click="count = option"
            >
              {{ option }}
            </button>
          </div>
        </div>
        <div class="w-full min-w-0 sm:w-auto">
          <span :id="`${uid}-way`" class="block text-caption text-ink-soft">抽牌方式</span>
          <!-- 手機三格等寬排滿一行（320 寬時用 flex 會把第三個擠到下一行；內距縮小，「選已抽的牌」才放得下） -->
          <div class="mt-1 grid grid-cols-3 gap-0.5 border-2 border-tint/10 bg-sink/20 p-0.5 sm:inline-flex sm:gap-1 sm:p-1" role="group" :aria-labelledby="`${uid}-way`">
            <button
              v-for="way in DRAW_WAYS"
              :key="way.key"
              type="button"
              :class="[FOLLOW_UP_SEGMENT, 'px-0.5 sm:px-3', drawWay === way.key ? FOLLOW_UP_SEGMENT_ON : FOLLOW_UP_SEGMENT_OFF]"
              :aria-pressed="drawWay === way.key"
              :disabled="followUp.drawing"
              @click="drawWay = way.key"
            >
              {{ way.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- 主要動作：自己抽、選已抽的牌展開後就不顯示這顆（展開的面板裡有自己的送出鈕）。
           兩種字疊在同一格，抽牌中按鈕不變寬；不能按時原因寫在按鈕旁邊 -->
      <div v-if="!drawOpen" class="flex flex-col-reverse gap-2 border-t border-tint/10 pt-3 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <p v-if="!question.trim() && !followUp.drawing" :id="`${uid}-why`" class="text-caption text-ink-muted sm:text-right">
          先在上面寫下想追問什麼，才能抽牌。
        </p>
        <button
          type="button"
          :class="[FOLLOW_UP_PRIMARY, 'w-full sm:w-auto sm:min-w-[11em]']"
          :disabled="!canDraw"
          :aria-describedby="!question.trim() ? `${uid}-why` : undefined"
          @click="startDraw"
        >
          <span class="[grid-area:1/1]" :class="followUp.drawing ? 'invisible' : ''" :aria-hidden="followUp.drawing">
            {{ START_LABELS[drawWay] }} →
          </span>
          <span class="[grid-area:1/1]" :class="followUp.drawing ? '' : 'invisible'" :aria-hidden="!followUp.drawing">抽牌中…</span>
        </button>
      </div>

      <!-- 自己抽：扇形牌堆（洗牌 → 切牌 → 點牌），桌上已有的牌不會出現 -->
      <FollowUpFanDraw
        v-if="drawOpen && drawWay === 'fan'"
        :count="count"
        :exclude-ids="followUp.usedCardIds"
        :busy="followUp.drawing"
        @submit="(cards) => draw({ cards, method: 'picked' })"
        @cancel="drawOpen = false"
      />

      <!-- 選已抽的牌：照張數排好位置，點一格挑牌、選正逆位；桌上已有的牌不能選 -->
      <FollowUpInputDraw
        v-else-if="drawOpen && drawWay === 'input'"
        :count="count"
        :exclude-ids="followUp.usedCardIds"
        :busy="followUp.drawing"
        @submit="(cards) => draw({ cards, method: 'manual' })"
        @cancel="drawOpen = false"
      />

      <p v-if="followUp.drawError" class="border-2 border-danger-hue/20 bg-danger-hue/10 px-3 py-2 text-caption text-danger">
        {{ followUp.drawError }}
      </p>
    </div>
    <p v-else class="mt-4 border-t border-tint/10 pt-4 text-caption text-ink-muted">已經追問 {{ FOLLOW_UP_MAX_ROUNDS }} 次，這次占卜的追問用完了。</p>

  </section>
</template>
