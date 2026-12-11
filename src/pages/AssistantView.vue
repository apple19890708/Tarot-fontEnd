<script setup lang="ts">
// AI 小助手的歷史紀錄頁 /assistant（計畫書 2-8，v32 階段 6）。
// - 桌機：左邊聊天室列表（搜尋標題、釘選、改名、刪除），右邊對話，可以直接繼續聊
// - 手機：列表 → 內容兩層；網址的 ?c=<聊天室 id>（新聊天室是 ?c=new）決定看哪一層，上一頁回到列表、重新整理停在原本的聊天室
// - 對話與小視窗是同一份狀態（useAssistant）：在這裡問的，打開小視窗也看得到；小視窗正在產生的，這裡也跟著顯示
// - 讀歷史、改名、刪除只要登入（被收回 AI 權限的人仍然看得到、刪得掉自己的紀錄）；繼續問要 AI 權限
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AssistantChat from '../components/assistant/AssistantChat.vue'
import AssistantIcon from '../components/assistant/AssistantIcon.vue'
import ConversationActionsMenu from '../components/assistant/ConversationActionsMenu.vue'
import SkeletonBlock from '../components/SkeletonBlock.vue'
import { canUseAi } from '../lib/auth'
import { assistantPageViewing } from '../lib/assistant/state'
import { useAssistant } from '../lib/assistant/useAssistant'
import { confirmDialog } from '../lib/confirm'

const route = useRoute()
const router = useRouter()
const assistant = useAssistant()
const { sortedConversations, conversationsState, conversationsError, moreError, activeId, activeConversation, generating, loadingMore } = assistant

// ---- 網址 ?c= 與目前的聊天室 ----
const queryId = computed(() => (typeof route.query.c === 'string' ? route.query.c : ''))
// 手機看哪一層：網址有 ?c 就是內容
const showingChat = computed(() => Boolean(queryId.value))

function applyQuery() {
  const id = queryId.value
  if (!id) return
  const target = id === 'new' ? null : id
  if (target !== activeId.value) assistant.selectConversation(target)
}
watch(queryId, applyQuery)

function open(id: string | null) {
  void router.push({ query: { ...route.query, c: id ?? 'new' } })
}
function backToList() {
  const { c: _c, ...rest } = route.query
  void router.push({ query: rest })
}

// 聊天室在別的地方換了（第一題送出後建立、接續到新的聊天室）：網址跟著換，不留歷史
watch(activeId, (id) => {
  assistantPageViewing.value = id
  if (showingChat.value && queryId.value !== (id ?? 'new')) void router.replace({ query: { ...route.query, c: id ?? 'new' } })
})

onMounted(() => {
  assistant.ensureLoaded()
  applyQuery()
  assistantPageViewing.value = activeId.value
})
onBeforeUnmount(() => {
  assistantPageViewing.value = null
})

// ---- 桌機的列表可以收合成窄欄（記在 localStorage）；手機本來就是列表、內容兩層，不收合 ----
const COLLAPSE_KEY = 'assistant_list_collapsed'
const desktopQuery = typeof window !== 'undefined' ? window.matchMedia('(min-width: 48rem)') : null
const isDesktop = ref(desktopQuery?.matches ?? true)
const isCollapsed = ref(readCollapsed())
const showRail = computed(() => isDesktop.value && isCollapsed.value)

// 無痕視窗或封鎖儲存時 localStorage 會丟例外，當成沒有偏好（展開）
function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}
function toggleCollapsed() {
  isCollapsed.value = !isCollapsed.value
  try {
    localStorage.setItem(COLLAPSE_KEY, isCollapsed.value ? '1' : '0')
  } catch {
    // 存不了只是下次不記得
  }
}
function onDesktopChange(event: MediaQueryListEvent) {
  isDesktop.value = event.matches
}
onMounted(() => desktopQuery?.addEventListener('change', onDesktopChange))
onBeforeUnmount(() => desktopQuery?.removeEventListener('change', onDesktopChange))

// ---- 搜尋（標題；只搜已經載入的，還有更多時提示） ----
const keyword = ref('')
const filtered = computed(() => {
  const word = keyword.value.trim().toLowerCase()
  if (!word) return sortedConversations.value
  return sortedConversations.value.filter((item) => (item.title || '').toLowerCase().includes(word))
})

function formatTime(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

// ---- 改名、釘選、刪除 ----
const actionError = ref('')
const busyId = ref<string | null>(null)
const renamingId = ref<string | null>(null)
const renameDraft = ref('')
const renameInput = ref<HTMLInputElement[] | HTMLInputElement | null>(null)
const TITLE_MAX = 40

function startRename(id: string, title: string) {
  renamingId.value = id
  renameDraft.value = title
  actionError.value = ''
  void nextTick(() => {
    const el = Array.isArray(renameInput.value) ? renameInput.value[0] : renameInput.value
    el?.focus()
    el?.select()
  })
}
function cancelRename() {
  renamingId.value = null
}
async function saveRename(id: string) {
  const title = renameDraft.value.trim()
  if (!title || title.length > TITLE_MAX) return
  busyId.value = id
  actionError.value = ''
  try {
    await assistant.renameConversation(id, title)
    renamingId.value = null
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : '改名失敗'
  } finally {
    busyId.value = null
  }
}
function onRenameKey(event: KeyboardEvent, id: string) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter') {
    event.preventDefault()
    void saveRename(id)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancelRename()
  }
}

async function pin(id: string) {
  busyId.value = id
  actionError.value = ''
  try {
    await assistant.togglePin(id)
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : '釘選失敗'
  } finally {
    busyId.value = null
  }
}

async function remove(id: string, title: string) {
  const ok = await confirmDialog({
    title: '刪除聊天室',
    message: `確定要刪除「${title || '未命名的聊天室'}」？裡面的對話會一起刪掉，無法復原。`,
    confirmText: '刪除',
    danger: true,
  })
  if (!ok) return
  busyId.value = id
  actionError.value = ''
  try {
    const wasActive = activeId.value === id
    await assistant.removeConversation(id)
    if (wasActive && showingChat.value) backToList()
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : '刪除失敗'
  } finally {
    busyId.value = null
  }
}

// 讀屏用的名稱：標題是空的時不要念成「釘選「」」
const nameOf = (title?: string) => title || '未命名的聊天室'

const TEXT_BUTTON =
  'min-h-9 shrink-0 cursor-pointer border border-line bg-surface px-3 text-button text-ink-soft transition hover:bg-tint/10 hover:text-ink active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60'
</script>

<template>
  <!-- 滿版（路由 meta.fill）：貼齊頂欄以下的整個畫面，頁面不捲動；左邊列表固定，只有列表本身和右邊的對話各自捲動 -->
  <section
    class="grid h-full min-h-0 grid-cols-1 overflow-clip bg-surface/95 transition-[grid-template-columns] duration-200 ease-out motion-reduce:transition-none"
    :class="showRail ? 'md:grid-cols-[3.5rem_minmax(0,1fr)]' : 'md:grid-cols-[19rem_minmax(0,1fr)]'"
  >
      <!-- 左：聊天室列表（手機在沒選聊天室時才顯示） -->
      <aside class="min-h-0 min-w-0 flex-col overflow-clip border-line md:flex md:border-r" :class="showingChat ? 'hidden' : 'flex'" aria-label="聊天室列表">
        <!-- 收合後的窄欄：展開、開新聊天室 -->
        <div v-if="showRail" class="flex flex-col items-center gap-2 py-3">
          <button
            type="button"
            class="flex h-10 w-10 cursor-pointer items-center justify-center border border-line text-button text-ink-soft transition hover:bg-tint/10 hover:text-ink active:translate-y-[1px]"
            aria-label="展開聊天室列表"
            title="展開聊天室列表"
            @click="toggleCollapsed"
          >
            <span aria-hidden="true">»</span>
          </button>
          <button
            type="button"
            class="flex h-10 w-10 cursor-pointer items-center justify-center border border-accent-hue/50 bg-accent-hue/15 text-button text-accent transition hover:bg-accent-hue/25 active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="!canUseAi || generating"
            aria-label="新聊天室"
            :title="canUseAi ? '新聊天室' : 'AI 小助手尚未開通'"
            @click="open(null)"
          >
            <span aria-hidden="true">＋</span>
          </button>
          <span class="mt-1 text-caption text-ink-muted [writing-mode:vertical-rl]">共 {{ sortedConversations.length }} 個聊天室</span>
        </div>
        <template v-else>
        <div class="space-y-2 border-b border-line p-3">
          <!-- 右上留位置給固定在畫面右上的水晶球選單（FloatingMenu），滿版時它會壓在這一列上 -->
          <div class="flex items-start gap-2 pr-14 md:pr-0">
            <div class="min-w-0 flex-1">
              <h1 class="text-title font-semibold text-ink">AI 小助手</h1>
              <p class="text-caption text-ink-soft">點聊天室可以接著問；右下角的小視窗也是同一份。</p>
            </div>
            <button
              type="button"
              class="hidden min-h-9 shrink-0 cursor-pointer border border-line px-2 text-button text-ink-soft transition hover:bg-tint/10 hover:text-ink active:translate-y-[1px] md:block"
              aria-label="收合聊天室列表"
              @click="toggleCollapsed"
            >
              « 收合
            </button>
          </div>
          <button
            type="button"
            class="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1 border border-accent-hue/50 bg-accent-hue/15 text-button text-accent transition hover:bg-accent-hue/25 active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="!canUseAi || generating"
            :title="canUseAi ? '' : 'AI 小助手尚未開通'"
            @click="open(null)"
          >
            ＋ 新聊天室
          </button>
          <label class="sr-only" for="assistant-search">搜尋聊天室標題</label>
          <input
            id="assistant-search"
            v-model="keyword"
            type="search"
            class="min-h-10 w-full border border-line bg-surface px-3 text-body text-ink placeholder:text-ink-muted focus:border-accent-hue/60 focus:outline-none"
            placeholder="搜尋標題"
          />
        </div>

        <p v-if="actionError" class="border-b border-line bg-danger-hue/10 px-3 py-2 text-caption text-danger" role="alert">{{ actionError }}</p>

        <div class="min-h-0 flex-1 overflow-y-auto">
          <!-- 載入中：和列表同樣的一列兩行 -->
          <ul v-if="conversationsState === 'loading' || conversationsState === 'idle'" class="divide-y divide-line" aria-hidden="true">
            <li v-for="n in 6" :key="n" class="flex items-center gap-2 px-3 py-2.5">
              <div class="min-w-0 flex-1 space-y-1.5">
                <SkeletonBlock class="h-4 w-4/5 rounded-none" />
                <SkeletonBlock class="h-3.5 w-24 rounded-none" />
              </div>
              <SkeletonBlock class="h-8 w-8 rounded-none" />
            </li>
          </ul>

          <div v-else-if="conversationsState === 'error'" class="m-3 space-y-2 border border-danger-hue/40 bg-danger-hue/10 p-3" role="alert">
            <p class="text-body text-danger">{{ conversationsError }}</p>
            <button type="button" :class="TEXT_BUTTON" @click="assistant.loadConversations()">重試</button>
          </div>

          <p v-else-if="!sortedConversations.length" class="p-4 text-body text-ink-muted">還沒有聊天室。按「新聊天室」或右下角的按鈕開始問。</p>
          <p v-else-if="!filtered.length" class="p-4 text-body text-ink-muted">找不到標題有「{{ keyword }}」的聊天室。</p>

          <ul v-else class="divide-y divide-line">
            <li v-for="item in filtered" :key="item.id" class="flex items-center gap-1 pr-1.5" :class="item.id === activeId ? 'bg-selected/40' : ''">
              <!-- 改名中 -->
              <div v-if="renamingId === item.id" class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 px-3 py-2">
                <label class="sr-only" :for="`rename-${item.id}`">新的標題</label>
                <input
                  :id="`rename-${item.id}`"
                  ref="renameInput"
                  v-model="renameDraft"
                  type="text"
                  :maxlength="TITLE_MAX"
                  class="min-h-9 w-0 min-w-[8rem] flex-1 border border-accent-hue/50 bg-surface px-2 text-body text-ink focus:outline-none"
                  @keydown="onRenameKey($event, item.id)"
                />
                <button type="button" :class="TEXT_BUTTON" :disabled="busyId === item.id || !renameDraft.trim()" @click="saveRename(item.id)">
                  {{ busyId === item.id ? '儲存中…' : '儲存' }}
                </button>
                <button type="button" :class="TEXT_BUTTON" @click="cancelRename">取消</button>
              </div>
              <template v-else>
                <button
                  type="button"
                  class="min-w-0 flex-1 cursor-pointer px-3 py-2.5 text-left hover:bg-tint/10 active:bg-tint/15"
                  :aria-current="item.id === activeId ? 'true' : undefined"
                  @click="open(item.id)"
                >
                  <span class="flex min-w-0 items-center gap-1">
                    <span v-if="item.pinned" class="shrink-0 text-caption"><span aria-hidden="true">📌</span><span class="sr-only">已釘選：</span></span>
                    <span class="min-w-0 truncate text-body" :class="item.id === activeId ? 'text-accent' : 'text-ink'" :title="item.title">
                      {{ item.title || '未命名的聊天室' }}
                    </span>
                  </span>
                  <span class="block text-caption text-ink-muted">
                    {{ formatTime(item.lastMessageAt ?? item.createdAt) }}<template v-if="item.messageCount">．{{ item.messageCount }} 則</template>
                  </span>
                </button>
                <!-- 釘選、改名、刪除收進「⋯」選單（2026-12-10 使用者要求：一列三個圖示太擠） -->
                <ConversationActionsMenu
                  :name="nameOf(item.title)"
                  :pinned="item.pinned"
                  :disabled="busyId === item.id"
                  @pin="pin(item.id)"
                  @rename="startRename(item.id, item.title)"
                  @remove="remove(item.id, item.title)"
                />
              </template>
            </li>
          </ul>

          <div v-if="assistant.hasMoreConversations.value && conversationsState === 'ready'" class="flex flex-col items-center gap-1 p-3">
            <button type="button" :class="TEXT_BUTTON" :disabled="loadingMore" @click="assistant.loadMoreConversations()">
              {{ loadingMore ? '載入中…' : moreError ? '再載入一次' : keyword ? '載入更早的聊天室（一起搜尋）' : '載入更早的聊天室' }}
            </button>
            <p v-if="moreError" class="text-caption text-danger" role="alert">{{ moreError }}</p>
          </div>
        </div>
        </template>
      </aside>

      <!-- 右：對話（手機在選了聊天室時才顯示）；和右下角的小視窗同一套樣式（.assistant-sheet：固定淺色、中性灰），頁面本身照網站主題 -->
      <div class="assistant-sheet min-h-0 min-w-0 flex-col bg-surface md:flex" :class="showingChat ? 'flex' : 'hidden'">
        <!-- pr-16：讓開水晶球選單（固定在畫面右上） -->
        <div class="flex items-center gap-2 border-b border-line bg-surface py-2 pl-3 pr-16">
          <button
            type="button"
            class="flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-caption text-ink-muted transition hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-hue md:hidden"
            @click="backToList"
          >
            <AssistantIcon name="arrow-left" class="h-4 w-4" />列表
          </button>
          <h2 class="min-w-0 flex-1 truncate text-subtitle font-semibold text-ink" :title="activeConversation?.title">
            {{ activeConversation?.title || (activeId ? '聊天室' : '新聊天室') }}
          </h2>
          <span v-if="activeConversation?.continuedFrom" class="hidden shrink-0 text-caption text-ink-muted sm:inline">接續自上一個聊天室</span>
        </div>
        <AssistantChat history-page />
      </div>
  </section>
</template>
