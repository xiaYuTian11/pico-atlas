<script setup lang="ts">
/**
 * 分类归位 —— 上方收纳篮，下方待分类物品。
 *
 * 修复：
 *   1. 统一 ID 查图，恢复后 7 题全部 26 张水彩插画；
 *   2. 物品池随机洗牌，不总是规律交替；
 *   3. 交互区阻止 touchstart/touchmove 冒泡，防止拖拽误翻页；
 *   4. 全部放对颁星、撒花鼓励并展示「下一关 →」。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, QuizSortPayload, SortItem, SortBucket } from '@/content/types';
import { awardStar } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { playSfx } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import HandGuide from '@/ui/HandGuide.vue';
import { resolveQuizOptionImage, shuffleArray } from './quizUtils';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const payload = computed(() => props.card.quizPayload as QuizSortPayload);

const shuffledItems = ref<SortItem[]>([]);
const selected = ref<SortItem | null>(null);
const placed = ref<Record<string, string>>({});
const shaking = ref<string | null>(null);
const showGuide = ref(false);
let guideTimer: ReturnType<typeof setTimeout> | null = null;
let wrongTimer: ReturnType<typeof setTimeout> | null = null;
let sparkleTimer: ReturnType<typeof setTimeout> | null = null;

// 拖拽状态
const dragItem = ref<SortItem | null>(null);
const dragX = ref(0);
const dragY = ref(0);
let dragStartX = 0;
let dragStartY = 0;
let movedEnough = false;
const bucketRefs = ref<Record<string, HTMLElement>>({});

function setBucketRef(id: string, el: unknown): void {
  if (el instanceof HTMLElement) bucketRefs.value[id] = el;
}

function refreshItems(): void {
  shuffledItems.value = shuffleArray(payload.value.items);
}

const remaining = computed(() => shuffledItems.value.filter((it) => !placed.value[it.id]));
const allDone = computed(() => shuffledItems.value.length > 0 && remaining.value.length === 0);

function armGuide(): void {
  if (guideTimer) clearTimeout(guideTimer);
  showGuide.value = false;
  guideTimer = setTimeout(() => {
    if (!allDone.value && Object.keys(placed.value).length === 0) showGuide.value = true;
  }, 3000);
}

function clearTimers(): void {
  if (guideTimer) {
    clearTimeout(guideTimer);
    guideTimer = null;
  }
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  if (sparkleTimer) {
    clearTimeout(sparkleTimer);
    sparkleTimer = null;
  }
}

onMounted(() => {
  refreshItems();
  armGuide();
});
onUnmounted(clearTimers);

watch(
  () => props.card.id,
  () => {
    clearTimers();
    placed.value = {};
    selected.value = null;
    dragItem.value = null;
    shaking.value = null;
    refreshItems();
    armGuide();
  },
);

function itemImage(it: SortItem): string | undefined {
  return resolveQuizOptionImage(it.id, it.label);
}

function selectItem(it: SortItem): void {
  showGuide.value = false;
  if (placed.value[it.id]) return;
  selected.value = it;
  playSfx('soft');
}

function dropTo(bucket: SortBucket, itemOverride?: SortItem): void {
  showGuide.value = false;
  const it = itemOverride ?? selected.value;
  if (!it) {
    playSfx('soft');
    return;
  }

  if (it.targetBucketId === bucket.id) {
    placed.value[it.id] = bucket.id;
    selected.value = null;
    playSfx('chime');
    if (remaining.value.length === 0) {
      const reward = awardStar(1, props.card.id);
      emit('completeCard', props.card.id);
      triggerCelebration({
        kind: reward.newSticker ? 'sticker' : 'star',
        text: '全部分好啦！',
        emoji: bucket.emoji,
        starsAdded: reward.starsAdded,
        sticker: reward.newSticker,
      });
      if (sparkleTimer) clearTimeout(sparkleTimer);
      sparkleTimer = setTimeout(() => playSfx('sparkle'), 240);
      void playPraise({ text: '太棒啦，全部分好啦！', silentSfx: true });
    }
  } else {
    shaking.value = it.id;
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = setTimeout(() => (shaking.value = null), 340);
    const rightBucket = payload.value.buckets.find((b) => b.id === it.targetBucketId);
    void playEncourageRetry(`${it.label}应该放进${rightBucket?.label ?? '另一个篮子'}里哦`);
  }
}

function onItemPointerDown(it: SortItem, e: PointerEvent): void {
  showGuide.value = false;
  if (placed.value[it.id]) return;
  dragItem.value = it;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragX.value = 0;
  dragY.value = 0;
  movedEnough = false;
  (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
}

function onItemPointerMove(e: PointerEvent): void {
  if (!dragItem.value) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;
  if (Math.hypot(dx, dy) > 8) movedEnough = true;
  dragX.value = dx;
  dragY.value = dy;
}

function onItemPointerUp(e: PointerEvent): void {
  if (!dragItem.value) return;
  const it = dragItem.value;
  dragItem.value = null;
  if (!movedEnough) {
    dragX.value = 0;
    dragY.value = 0;
    selectItem(it);
    return;
  }
  const cx = e.clientX;
  const cy = e.clientY;
  dragX.value = 0;
  dragY.value = 0;
  for (const b of payload.value.buckets) {
    const el = bucketRefs.value[b.id];
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (cx >= rect.left - 16 && cx <= rect.right + 16 && cy >= rect.top - 16 && cy <= rect.bottom + 16) {
      dropTo(b, it);
      return;
    }
  }
  selectItem(it);
}

function replay(): void {
  placed.value = {};
  selected.value = null;
  refreshItems();
  playSfx('soft');
  armGuide();
}

function itemsInBucket(bucketId: string): SortItem[] {
  return shuffledItems.value.filter((it) => placed.value[it.id] === bucketId);
}
</script>

<template>
  <div class="pa-quiz-sort" @pointerdown.capture="showGuide = false" @touchstart.stop @touchmove.stop>
    <div class="pa-quiz-sort__buckets">
      <button
        v-for="b in payload.buckets"
        :key="b.id"
        :ref="(el) => setBucketRef(b.id, el)"
        type="button"
        class="pa-quiz-sort__bucket"
        :class="{ 'is-target': !!selected || !!dragItem }"
        :aria-label="`放进${b.label}`"
        @click.stop="dropTo(b)"
      >
        <span class="pa-quiz-sort__bucket-icon">{{ b.emoji }}</span>
        <span class="pa-quiz-sort__bucket-label">{{ b.label }}</span>
        <div class="pa-quiz-sort__bucket-items">
          <span v-for="it in itemsInBucket(b.id)" :key="it.id" class="pa-quiz-sort__placed" :class="`is-${it.size ?? 'normal'}`">
            {{ it.emoji }}
          </span>
        </div>
      </button>
    </div>

    <div v-if="!allDone" class="pa-quiz-sort__hint" :class="{ 'is-pick': !!selected }">
      <template v-if="selected">已选中「{{ selected.label }}」，点或拖进上面篮子</template>
      <template v-else>点一个物品，再点上面的篮子（也可以直接拖进去）</template>
    </div>

    <div class="pa-quiz-sort__pool">
      <button
        v-for="it in remaining"
        :key="it.id"
        type="button"
        class="pa-quiz-sort__item"
        :class="[
          `is-${it.size ?? 'normal'}`,
          {
            'is-selected': selected?.id === it.id,
            'is-shaking': shaking === it.id,
            'is-dragging': dragItem?.id === it.id,
          },
        ]"
        :style="
          dragItem?.id === it.id
            ? { transform: `translate(${dragX}px, ${dragY}px) scale(1.12)`, zIndex: 20 }
            : undefined
        "
        :aria-label="it.label"
        @pointerdown.stop="onItemPointerDown(it, $event)"
        @pointermove.stop="onItemPointerMove"
        @pointerup.stop="onItemPointerUp"
        @pointercancel.stop="onItemPointerUp"
      >
        <img v-if="itemImage(it)" :src="itemImage(it)" :alt="it.label" class="pa-quiz-sort__item-img" draggable="false" />
        <span v-else>{{ it.emoji }}</span>
      </button>

      <div v-if="allDone" class="pa-quiz-sort__done">全部分好啦！⭐</div>
      <HandGuide :visible="showGuide" mode="move" placement="center" label="点或拖进篮子" />
    </div>

    <div class="pa-quiz-sort__content">
      <button
        type="button"
        class="pa-quiz-sort__prompt"
        :class="{ 'is-speaking': highlight === 'zh' }"
        data-part="zh"
      >
        {{ card.zh }}
      </button>
      <div v-if="allDone" class="pa-quiz-sort__actions">
        <button type="button" class="pa-quiz-sort__replay" @click.stop="replay">再玩一次</button>
        <button type="button" class="pa-quiz-sort__next" @click.stop="emit('nextCard')">下一关 →</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-quiz-sort {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  gap: 8px;
  padding: 8px 0 0;
  touch-action: none;
}

/* ---------- 收纳篮 ---------- */
.pa-quiz-sort__buckets {
  display: flex;
  gap: 12px;
  justify-content: center;
  padding: 0 var(--pa-gutter);
  flex: 0 0 auto;
}

.pa-quiz-sort__bucket {
  flex: 1 1 0;
  max-width: 200px;
  min-height: 88px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  border: 3px dashed var(--pa-line-strong);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 6px;
  transition:
    border-color var(--pa-dur-base),
    background var(--pa-dur-base),
    transform var(--pa-dur-fast) var(--pa-ease-spring);
}

.pa-quiz-sort__bucket.is-target {
  border-color: var(--pa-accent);
  background: var(--pa-accent-soft);
}
.pa-quiz-sort__bucket:active {
  transform: scale(0.97);
}

.pa-quiz-sort__bucket-icon {
  font-size: 30px;
  line-height: 1;
}

.pa-quiz-sort__bucket-label {
  font-size: var(--pa-fs-fact);
  font-weight: 800;
  color: var(--pa-ink-muted);
}

.pa-quiz-sort__bucket-items {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  justify-content: center;
  margin-top: 2px;
}

.pa-quiz-sort__placed {
  font-size: 20px;
  line-height: 1;
  animation: paDropIn 0.3s var(--pa-ease-spring);
}

@keyframes paDropIn {
  0% {
    transform: scale(0.4) translateY(-14px);
    opacity: 0;
  }
  100% {
    transform: scale(1) translateY(0);
    opacity: 1;
  }
}

/* ---------- 待分类池 ---------- */
.pa-quiz-sort__pool {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-wrap: wrap;
  align-content: center;
  justify-content: center;
  gap: clamp(10px, 2.8vw, 18px);
  padding: 6px var(--pa-gutter);
}

.pa-quiz-sort__item {
  width: clamp(70px, 20vw, 92px);
  height: clamp(70px, 20vw, 92px);
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-md);
  font-size: clamp(32px, 8.8vw, 44px);
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  transition:
    transform var(--pa-dur-fast) var(--pa-ease-spring),
    box-shadow var(--pa-dur-base);
}
.pa-quiz-sort__item.is-large {
  width: clamp(84px, 23vw, 106px);
  height: clamp(84px, 23vw, 106px);
  font-size: clamp(44px, 12vw, 58px);
}
.pa-quiz-sort__item.is-small {
  width: clamp(64px, 17vw, 76px);
  height: clamp(64px, 17vw, 76px);
  font-size: clamp(22px, 6vw, 28px);
}
.pa-quiz-sort__item-img {
  width: 78%;
  height: 78%;
  object-fit: contain;
  pointer-events: none;
}
.pa-quiz-sort__item.is-dragging {
  transition: none;
  opacity: 0.92;
}
.pa-quiz-sort__placed.is-large {
  font-size: 26px;
}
.pa-quiz-sort__placed.is-small {
  font-size: 16px;
}
.pa-quiz-sort__prompt.is-speaking {
  color: var(--pa-accent-deep);
}

.pa-quiz-sort__hint {
  flex: 0 0 auto;
  text-align: center;
  font-size: 16px;
  font-weight: 700;
  color: var(--pa-ink-muted);
  padding: 0 var(--pa-gutter) 2px;
}
.pa-quiz-sort__hint.is-pick {
  color: var(--pa-accent-deep);
}

.pa-quiz-sort__done {
  width: 100%;
  text-align: center;
  font-size: var(--pa-fs-quiz);
  font-weight: 900;
  color: var(--pa-green, #4fa88b);
}

.pa-quiz-sort__item.is-selected {
  transform: scale(1.12);
  box-shadow:
    0 0 0 4px var(--pa-accent),
    var(--pa-shadow-lg);
}

.pa-quiz-sort__item.is-shaking {
  animation: paJelly3 0.34s var(--pa-ease-in-out);
}

@keyframes paJelly3 {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-7px) rotate(-2deg);
  }
  75% {
    transform: translateX(7px) rotate(2deg);
  }
}

/* ---------- 底部提示 ---------- */
.pa-quiz-sort__content {
  flex: 0 0 auto;
  padding: 0 var(--pa-gutter) 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-quiz-sort__prompt {
  font-size: var(--pa-fs-quiz);
  font-weight: 800;
  color: var(--pa-ink);
  text-align: center;
  min-height: 44px;
  padding: 4px 12px;
}

.pa-quiz-sort__actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}

.pa-quiz-sort__replay {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 10px 20px;
  border-radius: var(--pa-r-pill);
  min-height: 48px;
}

.pa-quiz-sort__next {
  font-size: 16px;
  font-weight: 900;
  color: #fff;
  background: var(--pa-accent);
  padding: 10px 22px;
  border-radius: var(--pa-r-pill);
  box-shadow: var(--pa-shadow-accent);
  min-height: 48px;
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-quiz-sort {
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    grid-template-rows: auto auto 1fr;
    align-items: center;
    padding: 6px 12px;
    gap: 6px 12px;
  }
  .pa-quiz-sort__buckets {
    grid-column: 1;
    grid-row: 1;
    padding: 0;
  }
  .pa-quiz-sort__hint {
    grid-column: 1;
    grid-row: 2;
  }
  .pa-quiz-sort__content {
    grid-column: 1;
    grid-row: 3;
    padding: 0;
  }
  .pa-quiz-sort__pool {
    grid-column: 2;
    grid-row: 1 / span 3;
    height: 100%;
    overflow-y: auto;
    gap: 8px;
    padding: 4px;
  }
  .pa-quiz-sort__item {
    width: clamp(56px, 15vh, 72px);
    height: clamp(56px, 15vh, 72px);
  }
  .pa-quiz-sort__item.is-large {
    width: clamp(64px, 18vh, 84px);
    height: clamp(64px, 18vh, 84px);
  }
  .pa-quiz-sort__item.is-small {
    width: clamp(48px, 13vh, 62px);
    height: clamp(48px, 13vh, 62px);
  }
}
</style>
