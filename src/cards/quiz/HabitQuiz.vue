<script setup lang="ts">
/**
 * 生活因果（帮帮忙） —— 根据具体任务分化为 3 种真实物理互动：
 *   1. scrub（默认：刷牙/洗澡/洗手/梳头）：工具实时跟手移动，产生泡泡清理脏污；
 *   2. pour（浇水/喂食）：点击或长按工具倾倒水滴/食物，目标成长/欢呼；
 *   3. drop（收玩具/穿鞋）：把散落物件点或拖放回目标小家/鞋子。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, CauseHabitPayload } from '@/content/types';
import { newSession, playSfx, speak } from '@/audio/engine';
import HandGuide from '@/ui/HandGuide.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();

const payload = computed(() => props.card.quizPayload as CauseHabitPayload);
const interaction = computed<'scrub' | 'pour' | 'drop'>(() => {
  if (payload.value.interaction) return payload.value.interaction;
  const tool = payload.value.tool ?? '';
  if (['water', 'food', 'watering-can', 'fish-food', 'bird-seed'].includes(tool)) return 'pour';
  if (['box', 'basket', 'shoes', 'tidy'].includes(tool)) return 'drop';
  return 'scrub';
});

const passes = ref(0);
const required = computed(() => payload.value.requiredPasses ?? (interaction.value === 'pour' ? 4 : 5));
const progress = computed(() => Math.min(1, passes.value / required.value));
const done = computed(() => passes.value >= required.value);
const dirty = computed(() => !done.value);
const showGuide = ref(false);
let guideTimer: ReturnType<typeof setTimeout> | null = null;
let pourTimer: ReturnType<typeof setTimeout> | null = null;
let completeTimer1: ReturnType<typeof setTimeout> | null = null;
let completeTimer2: ReturnType<typeof setTimeout> | null = null;
let scrubbing = false;

// 跟手工具坐标（scrub 模式）
const toolPos = ref<{ x: number; y: number } | null>(null);
const targetRef = ref<HTMLElement | null>(null);

// 浇水/喂食粒子动效
const pouring = ref(false);

// 收拾归位散落数量（drop 模式）
const droppedItems = ref<number[]>([]);
const dropSlots = computed(() => Array.from({ length: required.value }, (_, i) => i));
const dropIcons = ['🧸', '🧱', '🚗', '⚽', '🎨', '📕'];

let dragDist = 0;
let lastX = 0;
let lastY = 0;
const STROKE_UNIT = 54;

function armGuide(): void {
  if (guideTimer) clearTimeout(guideTimer);
  showGuide.value = false;
  guideTimer = setTimeout(() => {
    if (!done.value && passes.value === 0) showGuide.value = true;
  }, 3000);
}

function clearTimers(): void {
  if (guideTimer) {
    clearTimeout(guideTimer);
    guideTimer = null;
  }
  if (pourTimer) {
    clearTimeout(pourTimer);
    pourTimer = null;
  }
  if (completeTimer1) {
    clearTimeout(completeTimer1);
    completeTimer1 = null;
  }
  if (completeTimer2) {
    clearTimeout(completeTimer2);
    completeTimer2 = null;
  }
}

onMounted(armGuide);
onUnmounted(clearTimers);

watch(
  () => props.card.id,
  () => {
    clearTimers();
    scrubbing = false;
    passes.value = 0;
    droppedItems.value = [];
    toolPos.value = null;
    pouring.value = false;
    armGuide();
  },
);

function onComplete(): void {
  if (completeTimer1) clearTimeout(completeTimer1);
  if (completeTimer2) clearTimeout(completeTimer2);
  completeTimer1 = setTimeout(() => playSfx(payload.value.afterState.sound ?? 'chime'), 60);
  completeTimer2 = setTimeout(() => playSfx('sparkle'), 260);
  const t = newSession();
  const tip = payload.value.afterState.text || '好习惯真棒！';
  void speak({ url: undefined, text: tip, lang: 'zh', ticket: t, rateKey: 'number' });
}

function updateToolPos(e: PointerEvent): void {
  const el = targetRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  toolPos.value = {
    x: Math.max(16, Math.min(rect.width - 16, e.clientX - rect.left)),
    y: Math.max(16, Math.min(rect.height - 16, e.clientY - rect.top)),
  };
}

function down(e: PointerEvent): void {
  showGuide.value = false;
  if (done.value) return;
  scrubbing = true;
  (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
  lastX = e.clientX;
  lastY = e.clientY;
  dragDist = 0;
  updateToolPos(e);
  playSfx('soft');
}

function stopScrub(): void {
  scrubbing = false;
}

function scrub(e: PointerEvent): void {
  if (!scrubbing || done.value) return;
  updateToolPos(e);
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  dragDist += Math.hypot(dx, dy);
  if (dragDist < STROKE_UNIT) return;
  dragDist = 0;
  passes.value++;
  playSfx(payload.value.toolEmoji === '💧' ? 'water' : 'soft');
  if (passes.value >= required.value) {
    scrubbing = false;
    onComplete();
  }
}

function pourOnce(): void {
  showGuide.value = false;
  if (done.value) return;
  pouring.value = true;
  if (pourTimer) clearTimeout(pourTimer);
  pourTimer = setTimeout(() => (pouring.value = false), 420);
  passes.value++;
  playSfx(payload.value.toolEmoji === '💧' || payload.value.toolEmoji === '🚿' ? 'water' : 'pop');
  if (passes.value >= required.value) onComplete();
}

function pickDropItem(i: number): void {
  showGuide.value = false;
  if (done.value || droppedItems.value.includes(i)) return;
  droppedItems.value = [...droppedItems.value, i];
  passes.value = droppedItems.value.length;
  playSfx('pop');
  if (passes.value >= required.value) onComplete();
}

function reset(): void {
  passes.value = 0;
  droppedItems.value = [];
  toolPos.value = null;
  playSfx('soft');
  armGuide();
}
</script>

<template>
  <div class="pa-habit">
    <div class="pa-habit__visual">
      <!-- 玩法 1：刷/擦（工具跟随手指） -->
      <template v-if="interaction === 'scrub'">
        <div ref="targetRef" class="pa-habit__target" :class="{ 'is-clean': done }">
          <span class="pa-habit__face">{{ done ? payload.afterState.emoji : payload.beforeState.emoji }}</span>
          <div
            v-if="dirty"
            class="pa-habit__dirt"
            :style="{ opacity: String(0.85 * (1 - progress)) }"
            aria-hidden="true"
          />
          <span
            class="pa-habit__tool"
            :class="{ 'is-tracked': !!toolPos }"
            :style="toolPos ? { left: `${toolPos.x}px`, top: `${toolPos.y}px`, right: 'auto', bottom: 'auto' } : undefined"
            aria-hidden="true"
          >
            {{ payload.toolEmoji }}
          </span>
          <div
            class="pa-habit__touch"
            @pointerdown.stop.prevent="down"
            @pointermove.stop.prevent="scrub"
            @pointerup.stop="stopScrub"
            @pointercancel.stop="stopScrub"
          />
          <HandGuide :visible="showGuide" mode="scrub" :label="`用${payload.toolLabel}擦一擦`" />
        </div>
      </template>

      <!-- 玩法 2：浇水 / 喂食（点击工具倾倒） -->
      <template v-else-if="interaction === 'pour'">
        <div class="pa-habit__pour-stage">
          <button
            type="button"
            class="pa-habit__pour-tool pa-hit"
            :class="{ 'is-pouring': pouring }"
            :disabled="done"
            :aria-label="`点一下用${payload.toolLabel}`"
            @click.stop="pourOnce"
          >
            <span>{{ payload.toolEmoji }}</span>
            <i>{{ done ? '完成啦' : `点我${payload.toolLabel}` }}</i>
          </button>

          <div class="pa-habit__target pa-habit__target--small" :class="{ 'is-clean': done }">
            <span
              class="pa-habit__face"
              :style="{ transform: `scale(${0.86 + progress * 0.24})` }"
            >
              {{ done ? payload.afterState.emoji : payload.beforeState.emoji }}
            </span>
          </div>
          <HandGuide :visible="showGuide" mode="tap" :label="`点一点${payload.toolLabel}`" />
        </div>
      </template>

      <!-- 玩法 3：收玩具 / 归位（把散落物品放回目标框） -->
      <template v-else>
        <div class="pa-habit__drop-stage">
          <div class="pa-habit__drop-box" :class="{ 'is-clean': done }">
            <span class="pa-habit__drop-icon">{{ done ? payload.afterState.emoji : payload.toolEmoji }}</span>
            <span class="pa-habit__drop-label">{{ done ? '整理好啦！' : `送回${payload.toolLabel} (${passes}/${required})` }}</span>
          </div>

          <div class="pa-habit__drop-items">
            <button
              v-for="i in dropSlots"
              :key="i"
              type="button"
              class="pa-habit__drop-item pa-hit"
              :class="{ 'is-gone': droppedItems.includes(i) }"
              :disabled="droppedItems.includes(i) || done"
              @click.stop="pickDropItem(i)"
            >
              {{ dropIcons[i % dropIcons.length] }}
            </button>
          </div>
          <HandGuide :visible="showGuide" mode="tap" label="点一点收起来" />
        </div>
      </template>

      <div class="pa-habit__progress">
        <div class="pa-habit__progress-fill" :style="{ width: `${progress * 100}%` }" />
      </div>
    </div>

    <div class="pa-habit__content">
      <button
        type="button"
        class="pa-habit__prompt pa-hit"
        :class="{ 'is-speaking': highlight === 'zh' }"
        data-part="zh"
      >
        {{ done ? payload.afterState.text : payload.beforeState.text }}
      </button>
      <div v-if="!done" class="pa-habit__hint">
        {{
          interaction === 'scrub'
            ? `用${payload.toolLabel}擦一擦`
            : interaction === 'pour'
              ? `点一点${payload.toolLabel}`
              : `点下面的东西收进${payload.toolLabel}`
        }}
      </div>
      <button v-if="done" type="button" class="pa-habit__reset pa-hit" @click.stop="reset">再玩一次</button>
    </div>
  </div>
</template>

<style scoped>
.pa-habit {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-habit__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 10px var(--pa-gutter);
}

.pa-habit__target {
  position: relative;
  width: min(58vw, 240px);
  height: min(58vw, 240px);
  border-radius: 50%;
  background: var(--pa-paper);
  box-shadow: var(--pa-shadow-lg);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  transition:
    transform var(--pa-dur-slow) var(--pa-ease-spring),
    box-shadow var(--pa-dur-slow);
  touch-action: none;
}

.pa-habit__target--small {
  width: min(44vw, 180px);
  height: min(44vw, 180px);
}

.pa-habit__target.is-clean {
  transform: scale(1.04);
  box-shadow:
    0 0 0 6px var(--pa-green-soft),
    0 0 32px rgba(63, 155, 95, 0.35),
    var(--pa-shadow-lg);
}

.pa-habit__face {
  font-size: clamp(64px, 20vw, 116px);
  line-height: 1;
  filter: drop-shadow(0 8px 18px rgba(120, 90, 60, 0.18));
  transition: transform var(--pa-dur-slow) var(--pa-ease-spring);
}

.pa-habit__dirt {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 30% 35%, rgba(120, 90, 60, 0.55) 0 12px, transparent 13px),
    radial-gradient(circle at 68% 55%, rgba(120, 90, 60, 0.5) 0 16px, transparent 17px),
    radial-gradient(circle at 45% 72%, rgba(120, 90, 60, 0.45) 0 10px, transparent 11px),
    radial-gradient(circle at 60% 25%, rgba(120, 90, 60, 0.4) 0 8px, transparent 9px);
  transition: opacity 0.25s linear;
  pointer-events: none;
}

.pa-habit__tool {
  position: absolute;
  right: 12%;
  bottom: 12%;
  font-size: 38px;
  line-height: 1;
  animation: paToolBob 1.6s var(--pa-ease-in-out) infinite;
  pointer-events: none;
}
.pa-habit__tool.is-tracked {
  animation: none;
  transform: translate(-50%, -50%) scale(1.15);
}

@keyframes paToolBob {
  0%,
  100% {
    transform: translateY(0) rotate(-8deg);
  }
  50% {
    transform: translateY(-8px) rotate(8deg);
  }
}

.pa-habit__touch {
  position: absolute;
  inset: 0;
  cursor: grab;
  touch-action: none;
}

/* ---------- 浇水/喂食 ---------- */
.pa-habit__pour-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.pa-habit__pour-tool {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  box-shadow: var(--pa-shadow-accent);
  font-size: 18px;
  font-weight: 800;
  min-height: 52px;
  transition: transform 0.2s var(--pa-ease-spring);
}
.pa-habit__pour-tool span {
  font-size: 28px;
}
.pa-habit__pour-tool i {
  font-style: normal;
}
.pa-habit__pour-tool.is-pouring {
  transform: rotate(-20deg) scale(1.06);
}

/* ---------- 收拾归位 ---------- */
.pa-habit__drop-stage {
  position: relative;
  width: min(88vw, 360px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}

.pa-habit__drop-box {
  width: 100%;
  padding: 14px 16px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-surface-glass);
  border: 3px dashed var(--pa-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.pa-habit__drop-box.is-clean {
  border-style: solid;
  border-color: var(--pa-green);
  background: var(--pa-green-soft);
}
.pa-habit__drop-icon {
  font-size: 40px;
}
.pa-habit__drop-label {
  font-size: 18px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-habit__drop-items {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
}
.pa-habit__drop-item {
  width: 62px;
  height: 62px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-md);
  font-size: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.25s, transform 0.25s;
}
.pa-habit__drop-item.is-gone {
  opacity: 0.18;
  transform: scale(0.75);
}

.pa-habit__progress {
  width: min(58vw, 240px);
  height: 10px;
  border-radius: 999px;
  background: var(--pa-line);
  overflow: hidden;
}

.pa-habit__progress-fill {
  height: 100%;
  background: var(--pa-green);
  border-radius: 999px;
  transition: width 0.2s linear;
}

.pa-habit__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.pa-habit__prompt {
  font-size: var(--pa-fs-quiz);
  font-weight: 800;
  color: var(--pa-ink);
  text-align: center;
}
.pa-habit__prompt.is-speaking {
  color: var(--pa-accent-deep);
}

.pa-habit__hint {
  font-size: var(--pa-fs-fact);
  font-weight: 700;
  color: var(--pa-ink-muted);
}

.pa-habit__reset {
  font-size: var(--pa-fs-fact);
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 10px 22px;
  border-radius: var(--pa-r-pill);
  min-height: 52px;
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-habit__target {
    width: min(36vw, 40vh);
    height: min(36vw, 40vh);
  }
  .pa-habit__target--small {
    width: min(30vw, 32vh);
    height: min(30vw, 32vh);
  }
  .pa-habit__drop-item {
    width: 52px;
    height: 52px;
    font-size: 28px;
  }
}
</style>
