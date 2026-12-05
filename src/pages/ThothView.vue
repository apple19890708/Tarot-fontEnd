<script setup lang="ts">
// 托特塔羅（v30，計畫書在後端 doc/v30-thoth-tarot-plan.md）。開放給所有登入會員（D2），由路由 meta.auth 擋。
// 三步驟流程和塔羅、雷諾曼共用 useReadingFlow；這頁自己的部分：
// - 問題類型不含股市；多一個「出生日期（可不填）」：只送換算後的旬（birthDecan，交界日多送 birthDecanAlt），日期不送（D6）
// - 沒有正逆位；選牌器分大牌與四個花色；生命之樹牌背
// - 結果頁（ThothResult）：今日星空、排列圖、元素關係、逐張牌義、生命之樹與黃道輪、組合分析
// - 生命之樹、黃道十二宮牌陣（階段 6）照格子輸入實體牌；黃道十二宮中間那塊放今日星空與本命旬
// - 保存紀錄（階段 7）：只送輸入與抽牌時間 at，分析由後端讀取時重算
// - AI 解讀（階段 8）：useThothNarration；完整寫完就連同解讀自動保存，已保存的由後端存回那一筆（和雷諾曼一樣）
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import StepDraw from '../components/StepDraw.vue'
import StepQuestion from '../components/StepQuestion.vue'
import ThothBirthField from '../components/thoth/ThothBirthField.vue'
import ThothResult from '../components/thoth/ThothResult.vue'
import { createThothManualReading, drawThothReading, fetchThothCards, fetchThothSpreads, saveThothReading } from '../lib/api'
import { thothCardGroups, thothCardLabel } from '../lib/cardGroups'
import { installPixelCardBack, installThothCardBack } from '../lib/pixelArt'
import { useSceneSync } from '../lib/sceneBus'
import { THOTH_DOMAIN_OPTIONS, toThothDrawCard } from '../lib/thoth/labels'
import { birthDecanPayload } from '../lib/thoth/zodiac'
import { READING_STEPS as STEPS, useReadingFlow } from '../lib/useReadingFlow'
import { useThothNarration } from '../lib/useThothNarration'
import type {
  DrawMode,
  SaveStatus,
  ThothAstrologyGuide,
  ThothCard,
  ThothDomain,
  ThothDrawCard,
  ThothReadingRequest,
  ThothReadingResponse,
  ThothSpread,
  ThothTreeGuide,
} from '../types'

// 生命之樹牌背：要在子元件畫出牌背之前換好；離開這頁換回塔羅的
installThothCardBack()
onBeforeUnmount(installPixelCardBack)

// 還不能用的牌陣放這裡（後端回 400「這個牌陣還沒開放」）；階段 6 起六種全部開放
const HIDDEN_SPREADS = new Set<string>()
// 照牌陣格子輸入實體牌的牌陣：生命之樹一格一個質點、黃道十二宮一格一個宮位
const GRID_INPUT_SPREADS = new Set(['tree-of-life', 'zodiac-12'])
const ALL_DRAW_MODES: DrawMode[] = ['fan', 'auto', 'input']

// ---- 步驟 1 的狀態 ----
const question = ref('')
const selectedDomain = ref<ThothDomain | ''>('')
const birthDate = ref('')
const rememberBirth = ref(false)

function requestBase(spread: ThothSpread): ThothReadingRequest {
  return {
    question: question.value.trim(),
    spreadKey: spread.key,
    domain: selectedDomain.value || undefined,
    ...birthDecanPayload(birthDate.value),
  }
}

const flow = useReadingFlow<ThothSpread, ThothDrawCard, ThothReadingResponse>({
  defaultSpreadKey: 'dignity-3',
  fetchSpreads: async () => (await fetchThothSpreads()).spreads.filter((spread) => !HIDDEN_SPREADS.has(spread.key)),
  loadCards: async () => (await fetchThothCards()).cards.map(toThothDrawCard),
  orientations: false,
  modesFor: (spread) => spread?.drawModes ?? ALL_DRAW_MODES,
  drawAuto: (spread) => drawThothReading(requestBase(spread)),
  drawManual: (source, spread) => {
    if (!spread) throw new Error('請先選擇牌陣。')
    return createThothManualReading({ ...requestBase(spread), cards: source.map((card) => card.number) })
  },
  onResult: () => {
    resetSave()
    narration.reset(true)
    void loadMeanings()
  },
  onReset: () => {
    resetSave()
    narration.reset(false)
  },
})

const {
  step,
  spreads,
  selectedSpreadKey,
  selectedSpread,
  targetCount,
  availableModes,
  reading,
  pendingAutoReading,
  errorMessage,
  isLoading,
  isBootstrapping,
  bootstrap,
  setDrawMode,
  goToDraw,
  handleAutoDraw,
  onAutoDealDone,
  handleManualSubmit,
  restart,
  redraw,
  backToQuestion,
} = flow

const {
  drawMode,
  allCards,
  cardsError,
  cardSearch,
  deck,
  picked,
  inputCards,
  customPositions,
  reorderInputCards,
  updateCustomPosition,
  shuffleDeck,
  pickFromDeck,
  undoPick,
  setInputCard,
  removeInputCard,
  toggleInputOrientation,
} = flow.draw

// 背景和塔羅首頁同一套：步驟 2 窗戶變暗、每抽一張劃一顆流星（托特沒有逆位，不會雲遮月）
useSceneSync(step, flow.draw.sceneDrawn)

// ---- 步驟 3：牌義與對照資料（/cards，api.ts 快取，同一次瀏覽只載一次）----
const meaningCards = ref<ThothCard[]>([])
const guide = ref<{ astrology: ThothAstrologyGuide; tree: ThothTreeGuide } | null>(null)
const meaningsLoading = ref(false)
const meaningsError = ref('')

async function loadMeanings() {
  if (meaningCards.value.length || meaningsLoading.value) return
  meaningsLoading.value = true
  meaningsError.value = ''
  try {
    const { cards, astrology, tree } = await fetchThothCards()
    meaningCards.value = cards
    guide.value = { astrology, tree }
  } catch (error) {
    meaningsError.value = error instanceof Error ? error.message : '牌義載入失敗，請重新整理再試一次。'
  } finally {
    meaningsLoading.value = false
  }
}

// ---- 保存紀錄（階段 7，計畫書 3-16）----
// 只存輸入（牌號、問題、牌陣、本命旬、抽牌時間）與完整寫完的 AI 解讀
const saveStatus = ref<SaveStatus>('idle')
const saveError = ref('')
// 保存成功後的紀錄 id：之後的 AI 解讀帶上它，後端寫完會存回這一筆
const savedId = ref('')
// 解讀寫到一半時按了保存：等解讀結束再存
let pendingSave = false

function resetSave() {
  saveStatus.value = 'idle'
  saveError.value = ''
  savedId.value = ''
  pendingSave = false
}

// ---- AI 解讀（階段 8，計畫書 3-17）----
const narration = useThothNarration({
  reading,
  readingId: savedId,
  onDone: (result) => {
    // 開始時就是紀錄：後端已經存回那一筆（沒存成時 saved 是 false，AI 區會說明）
    if (result.readingIdAtStart) return
    // 還沒保存（或寫到一半按了保存）：照塔羅、雷諾曼，完整寫完就自動連同解讀保存
    if (saveStatus.value !== 'saved') void performSave()
  },
})
const narrating = computed(() => narration.status.value === 'loading' || narration.status.value === 'streaming')
// 寫到一半按了保存，結果停止或失敗：只存牌
watch(narration.status, (status) => {
  if (pendingSave && (status === 'stopped' || status === 'error')) void performSave()
})

function handleSave() {
  if (!reading.value || saveStatus.value === 'saving' || saveStatus.value === 'saved') return
  saveError.value = ''
  if (narrating.value) {
    pendingSave = true
    saveStatus.value = 'saving'
    return
  }
  void performSave()
}

async function performSave() {
  const current = reading.value
  if (!current) return
  pendingSave = false
  saveStatus.value = 'saving'
  saveError.value = ''
  const includeNarration = narration.status.value === 'done' && Boolean(narration.text.value)
  try {
    const { id } = await saveThothReading({
      question: current.question,
      spreadKey: current.spread.key,
      // 使用者自己選的問題類型才送；由問題文字判斷的讓後端讀取時重新判斷
      domain: current.analysis.question.source === 'selected' ? (current.domain ?? undefined) : undefined,
      // 本命旬照這次抽牌用的（之後改了出生日期也不影響這筆）
      birthDecan: current.birth?.decan,
      birthDecanAlt: current.birth?.alt ?? undefined,
      cards: current.cards.map((entry) => entry.card.id),
      mode: current.mode,
      // 抽牌那一刻的星空：紀錄重看時今日旬牌、逆行都還是那時候的
      at: current.at,
      narration: includeNarration ? { text: narration.text.value, model: narration.model.value || undefined } : undefined,
    })
    // 存的過程中換了一組牌（重抽、重新開始）：這筆紀錄已經不是畫面上這一組
    if (reading.value !== current) return
    savedId.value = id
    saveStatus.value = 'saved'
    if (includeNarration) narration.saved.value = true
  } catch (error) {
    if (reading.value !== current) return
    saveError.value = error instanceof Error ? error.message : '保存失敗，請稍後再試一次'
    saveStatus.value = 'error'
  }
}

// 結果頁的排列圖用完整的牌陣定義（位置座標、今日旬牌的位置）
const resultSpread = computed(() => spreads.value.find((spread) => spread.key === reading.value?.spread.key) ?? null)

watch(selectedSpreadKey, () => {
  errorMessage.value = ''
})

onMounted(bootstrap)
</script>

<template>
  <div class="flex min-h-full flex-col text-ink">
    <div class="mx-auto flex w-full min-w-0 max-w-6xl flex-1 flex-col gap-4 px-0 py-2 sm:gap-6 sm:px-5 md:px-8">
      <!-- 標題與步驟列直接疊在背景上（沒有面板當底）：on-scene 讓它們白天也用黑夜的顏色 -->
      <header class="on-scene text-center">
        <h1 class="font-pixel text-display text-ink">托特塔羅</h1>
        <p class="mt-1 text-caption text-ink-muted">
          托特塔羅．78 張牌、不分正逆位。每張牌都對應占星與生命之樹：結果會看牌落在黃道與樹上的哪裡、和今天的星空有什麼連結，以及相鄰的牌元素是互助還是相剋。
        </p>
        <!-- v31 學習手冊的入口 -->
        <p class="mt-1 text-caption">
          <router-link to="/thoth/guide" class="text-warn hover:underline">第一次用托特？看學習手冊</router-link>
        </p>
      </header>

      <!-- 步驟指示只顯示目前走到哪，不能點。要回到前面一律用「重新開始」 -->
      <ol class="on-scene flex flex-wrap items-center justify-center gap-1 sm:gap-2" aria-label="占卜步驟">
        <template v-for="(item, index) in STEPS" :key="item.value">
          <li
            class="flex items-center gap-1.5 whitespace-nowrap border-2 px-2.5 py-1 font-pixel text-caption select-none sm:gap-2 sm:px-4 sm:py-1.5"
            :class="step === item.value ? 'border-accent-hue/50 bg-accent-hue/15 text-accent' : 'border-tint/10 text-ink-muted'"
            :aria-current="step === item.value ? 'step' : undefined"
          >
            <span
              class="flex h-4 w-4 items-center justify-center sm:h-5 sm:w-5"
              :class="step === item.value ? 'bg-accent-hue text-on-selected' : 'bg-tint/10 text-ink-muted'"
            >
              {{ item.value }}
            </span>
            {{ item.label }}
          </li>
          <span v-if="index < STEPS.length - 1" aria-hidden="true" class="text-ink-muted">—</span>
        </template>
      </ol>

      <!-- 步驟 1 內容不多，收窄並置中；輸入實體牌與結果頁用整個寬度 -->
      <section
        class="flex w-full min-w-0 flex-1 flex-col border-2 border-tint/10 bg-surface p-4 shadow-[4px_4px_0_var(--c-shade)] sm:p-6"
        :class="step === 3 || (step === 2 && drawMode === 'input') ? '' : 'mx-auto max-w-2xl'"
      >
        <Transition
          mode="out-in"
          enter-active-class="transition duration-300 [transition-timing-function:steps(4)] motion-reduce:transition-none"
          enter-from-class="opacity-0 translate-y-2"
          enter-to-class="opacity-100 translate-y-0"
          leave-active-class="transition duration-200 [transition-timing-function:steps(4)] motion-reduce:transition-none"
          leave-from-class="opacity-100 translate-y-0"
          leave-to-class="opacity-0 -translate-y-2"
        >
          <div :key="step" class="flex flex-1 flex-col">
            <StepQuestion
              v-if="step === 1"
              v-model:question="question"
              v-model:domain="selectedDomain"
              v-model:spread-key="selectedSpreadKey"
              :spreads="spreads"
              :disabled="isBootstrapping || spreads.length === 0"
              :domain-options="THOTH_DOMAIN_OPTIONS"
              domain-hint="問題類型決定牌義看哪一面（感情、事業、財務、人際）；留著自動判斷則由問題文字推測。"
              :allow-free-spread="false"
              @next="goToDraw"
            >
              <template #extra>
                <ThothBirthField v-model="birthDate" v-model:remember="rememberBirth" />
              </template>
            </StepQuestion>

            <StepDraw
              v-else-if="step === 2"
              :mode="drawMode"
              :spread="selectedSpread"
              :target-count="targetCount"
              :deck="deck"
              :picked="picked"
              :all-cards="allCards"
              :input-cards="inputCards"
              :card-search="cardSearch"
              :cards-error="cardsError"
              :custom-positions="customPositions"
              :auto-result="pendingAutoReading"
              :is-loading="isLoading"
              :group-cards="thothCardGroups"
              :card-label="thothCardLabel"
              search-placeholder="搜尋牌名，或輸入大牌編號…"
              :orientations="false"
              :modes="availableModes"
              :input-grid="GRID_INPUT_SPREADS.has(selectedSpreadKey)"
              @update:mode="setDrawMode"
              @update:card-search="cardSearch = $event"
              @back="backToQuestion"
              @auto-draw="handleAutoDraw"
              @auto-deal-done="onAutoDealDone"
              @reshuffle="shuffleDeck"
              @pick="pickFromDeck"
              @undo-pick="undoPick"
              @set-input-card="setInputCard"
              @remove-input-card="removeInputCard"
              @toggle-input-orientation="toggleInputOrientation"
              @update-custom-position="updateCustomPosition"
              @reorder-input-cards="reorderInputCards"
              @submit="handleManualSubmit"
            />

            <ThothResult
              v-else-if="reading"
              :reading="reading"
              :spread="resultSpread"
              :cards="meaningCards"
              :guide="guide"
              :meanings-loading="meaningsLoading"
              :meanings-error="meaningsError"
              :save-status="saveStatus"
              :save-error="saveError"
              :narration="{
                status: narration.status.value,
                text: narration.text.value,
                error: narration.error.value,
                saved: narration.saved.value,
                isRecord: Boolean(savedId),
              }"
              @save-reading="handleSave"
              @request-narration="narration.request"
              @stop-narration="narration.stop"
              @restart="restart"
              @redraw="redraw"
            />
          </div>
        </Transition>

        <p v-if="errorMessage" class="mt-4 border-2 border-danger-hue/20 bg-danger-hue/10 px-4 py-3 text-body text-danger">
          {{ errorMessage }}
        </p>
      </section>
    </div>
  </div>
</template>
