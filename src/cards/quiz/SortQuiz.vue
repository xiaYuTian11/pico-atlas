<script setup lang="ts">
/**
 * 分类归位 —— 上方收纳篮，下方待分类物品。
 *
 * 交互双通道：
 *   1. 支持直接手指拖拽到上方篮子；
 *   2. 同时保留「先点物品 → 再点篮子」两步点选，低龄儿童同样友好。
 * 修复：大小分类题按 item.size 真正呈现大/小视觉差异；点错温和语音引导；支持水彩图。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, QuizSortPayload, SortItem, SortBucket } from '@/content/types';
import { newSession, playSfx, speak } from '@/audio/engine';
import { cardImage } from '@/content/media';
import HandGuide from '@/ui/HandGuide.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();

const payload = computed(() => props.card.quizPayload as QuizSortPayload);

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

const remaining = computed(() => payload.value.items.filter((it) => !placed.value[it.id]));
const allDone = computed(() => remaining.value.length === 0);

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

onMounted(armGuide);
onUnmounted(clearTimers);

watch(
  () => props.card.id,
  () => {
    clearTimers();
    placed.value = {};
    selected.value = null;
    dragItem.value = null;
    shaking.value = null;
    armGuide();
  },
);

function itemImage(it: SortItem): string | undefined {
  const base = it.id.replace(/^(big|small|red|yellow|blue)-/, '').replace(/-\d+$/, '');
  return cardImage(base);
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
      if (sparkleTimer) clearTimeout(sparkleTimer);
      sparkleTimer = setTimeout(() => playSfx('sparkle'), 240);
      const t = newSession();
      void speak({ url: undefined, text: '太棒啦，全部分好啦！', lang: 'zh', ticket: t, rateKey: 'number' });
    }
  } else {
    shaking.value = it.id;
    playSfx('soft');
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = setTimeout(() => (shaking.value = null), 340);
    const rightBucket = payload.value.buckets.find((b) => b.id === it.targetBucketId);
    const t = newSession();
    void speak({
      url: undefined,
      text: `${it.label}应该放进${rightBucket?.label ?? '另一个篮子'}里哦`,
      lang: 'zh',
      ticket: t,
      rateKey: 'number',
    });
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
    if (cx >= rect.left - 12 && cx <= rect.right + 12 && cy >= rect.top - 12 && cy <= rect.bottom + 12) {
      dropTo(b, it);
      return;
    }
  }
  // 没拖到篮子上则视为选中，方便接着点篮子
  selectItem(it);
}

function replay(): void {
  placed.value = {};
  selected.value = null;
  playSfx('soft');
  armGuide();
}

function itemsInBucket(bucketId: string): SortItem[] {
  return payload.value.items.filter((it) => placed.value[it.id] === bucketId);
}
</script>

<template>
  <div class="pa-quiz-sort">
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
      <template v-if="selected">已选中「{{ selected.label }}」，点或拖进篮子</template>
      <template v-else>拖一拖，或点一点放进上面的篮子</template>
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
      <HandGuide :visible="showGuide" mode="move" label="放进对应篮子" />
    </div>

    <div class="pa-quiz-sort__content">
      <button
        type="button"
        class="pa-quiz-sort__prompt pa-hit"
        :class="{ 'is-speaking': highlight === 'zh' }"
        data-part="zh"
      >
        {{ card.zh }}
      </button>
      <button v-if="allDone" type="button" class="pa-quiz-sort__replay pa-hit" @click.stop="replay">
        再玩一次
      </button>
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
  width: clamp(66px, 19vw, 88px);
  height: clamp(66px, 19vw, 88px);
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-md);
  font-size: clamp(30px, 8.5vw, 44px);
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
  width: clamp(80px, 22vw, 102px);
  height: clamp(80px, 22vw, 102px);
  font-size: clamp(44px, 12vw, 58px);
}
.pa-quiz-sort__item.is-small {
  width: clamp(56px, 15vw, 72px);
  height: clamp(56px, 15vw, 72px);
  font-size: clamp(20px, 6vw, 28px);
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

/* ① ② 步骤引导：孩子不识字，但家长读一遍就懂怎么玩 */
.pa-quiz-sort__hint {
  flex: 0 0 auto;
  text-align: center;
  font-size: var(--pa-fs-fact);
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
}

.pa-quiz-sort__replay {
  font-size: var(--pa-fs-quiz);
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 10px 24px;
  border-radius: var(--pa-r-pill);
  min-height: 52px;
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
    width: clamp(52px, 14vh, 68px);
    height: clamp(52px, 14vh, 68px);
  }
  .pa-quiz-sort__item.is-large {
    width: clamp(62px, 17vh, 80px);
    height: clamp(62px, 17vh, 80px);
  }
  .pa-quiz-sort__item.is-small {
    width: clamp(44px, 12vh, 58px);
    height: clamp(44px, 12vh, 58px);
  }
}
</style>
