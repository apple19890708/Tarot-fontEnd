<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

// 聊天室列表每一列的「⋯」選單：釘選／改名／刪除收在一起，列表只留一個按鈕（2026-12-10 使用者要求）。
// 列表本身會捲動（overflow-y-auto），選單用 Teleport 放到 body、照按鈕位置 fixed 定位，最下面幾列打開也不會被裁掉。
// 下面放不下就往上開；列表捲動或改變視窗大小時直接收起（位置會跑掉）。
// 鍵盤：打開後焦點在第一項，↑↓ 移動、Esc 收起並回到按鈕、Tab 收起
const props = defineProps<{
  // 讀屏用的聊天室名稱（按鈕念成「聊天室『…』的更多動作」）
  name: string
  pinned?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ pin: []; rename: []; remove: [] }>()

const open = ref(false)
const buttonEl = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const position = ref<{ top: number; left: number }>({ top: 0, left: 0 })

const MENU_WIDTH = 160 // w-40
const GAP = 4

function place() {
  const rect = buttonEl.value?.getBoundingClientRect()
  if (!rect) return
  const menuHeight = menuEl.value?.offsetHeight ?? 140
  const below = rect.bottom + GAP
  const top = below + menuHeight > window.innerHeight - 8 ? Math.max(8, rect.top - GAP - menuHeight) : below
  const left = Math.min(Math.max(8, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - 8)
  position.value = { top, left }
}

function items() {
  return Array.from(menuEl.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
}

watch(open, async (isOpen) => {
  if (isOpen) {
    place()
    await nextTick()
    // 第一次量的高度是估的，實際排出來之後再放一次
    place()
    items()[0]?.focus()
    document.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', close)
  } else {
    removeListeners()
  }
})

function removeListeners() {
  document.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('scroll', onScroll, true)
  window.removeEventListener('resize', close)
}

function close() {
  open.value = false
}

// 只有按鈕所在的捲動區（或整頁）捲了才收起；右邊對話串流時自動往下捲，不要把選單關掉
function onScroll(event: Event) {
  const target = event.target
  if (target === document || (target instanceof Node && buttonEl.value && target.contains(buttonEl.value))) close()
}

function onOutside(event: PointerEvent) {
  const target = event.target as Node
  if (menuEl.value?.contains(target) || buttonEl.value?.contains(target)) return
  close()
}

function onMenuKeydown(event: KeyboardEvent) {
  const list = items()
  const index = list.indexOf(document.activeElement as HTMLButtonElement)
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    buttonEl.value?.focus()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    list[(index + step + list.length) % list.length]?.focus()
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    ;(event.key === 'Home' ? list[0] : list[list.length - 1])?.focus()
  } else if (event.key === 'Tab') {
    close()
  }
}

function choose(action: 'pin' | 'rename' | 'remove') {
  close()
  // 改名會把焦點移到輸入框；其他動作把焦點還給按鈕
  if (action !== 'rename') buttonEl.value?.focus()
  if (action === 'pin') emit('pin')
  else if (action === 'rename') emit('rename')
  else emit('remove')
}

onBeforeUnmount(removeListeners)

const ITEM =
  'flex min-h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-body transition hover:bg-tint/10 focus-visible:bg-tint/10 focus-visible:outline-none active:bg-tint/15'
</script>

<template>
  <button
    ref="buttonEl"
    type="button"
    class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center border border-transparent text-ink-soft transition hover:border-line hover:bg-tint/10 hover:text-ink active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-60"
    :class="open ? 'border-line bg-tint/10 text-ink' : ''"
    :disabled="props.disabled"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-label="`聊天室「${props.name}」的更多動作`"
    title="更多動作"
    @click="open = !open"
  >
    <span aria-hidden="true" class="text-subtitle leading-none">⋯</span>
  </button>
  <Teleport to="body">
    <div
      v-if="open"
      ref="menuEl"
      role="menu"
      :aria-label="`聊天室「${props.name}」`"
      class="fixed z-[60] w-40 border-2 border-frame bg-surface py-1 shadow-[4px_4px_0_var(--c-shade)]"
      :style="{ top: `${position.top}px`, left: `${position.left}px` }"
      @keydown="onMenuKeydown"
    >
      <button type="button" role="menuitem" :class="[ITEM, 'text-ink']" @click="choose('pin')">
        <span aria-hidden="true" class="w-4 text-center" :class="props.pinned ? '' : 'grayscale'">📌</span>{{ props.pinned ? '取消釘選' : '釘選' }}
      </button>
      <button type="button" role="menuitem" :class="[ITEM, 'text-ink']" @click="choose('rename')">
        <span aria-hidden="true" class="w-4 text-center">✎</span>改名
      </button>
      <button type="button" role="menuitem" :class="[ITEM, 'text-danger']" @click="choose('remove')">
        <span aria-hidden="true" class="w-4 text-center">🗑</span>刪除
      </button>
    </div>
  </Teleport>
</template>
