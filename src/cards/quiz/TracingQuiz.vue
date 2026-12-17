<script setup lang="ts">
/**
 * 轨迹描绘 —— 沿虚线描出路径。
 * gestureLock: true，全屏滑动翻页被禁用，触摸由画布独占。
 *
 * 改进：
 *   1. 按年龄档放宽容差与完成阈值（L1: 0.115 / 68%，L2: 0.10 / 74%，L3: 0.09 / 78%）；
 *   2. 画布实时标出下一处未描绿点，漏一段也不迷路；
 *   3. HandGuide 精确锚定在起点 `startPt`（不再糊在空圆心）；
 *   4. 完成后颁星、撒花、语音夸奖并给出「下一关 →」。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, TracingPayload } from '@/content/types';
import { awardStar, state } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { playSfx } from '@/audio/engine';
import { playPraise } from '@/audio/praise';
import HandGuide from '@/ui/HandGuide.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const payload = computed(() => props.card.quizPayload as TracingPayload);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const done = ref(false);
const progress = ref(0);
const showGuide = ref(false);
let guideTimer: ReturnType<typeof setTimeout> | null = null;
let sparkleTimer: ReturnType<typeof setTimeout> | null = null;
let drawTimer: ReturnType<typeof setTimeout> | null = null;
let lastNoteStep = -1;

const band = computed(() => state.ageBand ?? 'L1');
const tolerance = computed(() => (band.value === 'L1' ? 0.115 : band.value === 'L2' ? 0.1 : 0.09));
const winThreshold = computed(() => (band.value === 'L1' ? 0.68 : band.value === 'L2' ? 0.74 : 0.78));

/** 路径点（0~1 归一化坐标），按形状生成 */
function pathPoints(shape: string): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const N = 120;
  switch (shape) {
    case 'vertical_line':
      for (let i = 0; i <= N; i++) pts.push({ x: 0.5, y: 0.14 + (i / N) * 0.72 });
      break;
    case 'horizontal_line':
      for (let i = 0; i <= N; i++) pts.push({ x: 0.12 + (i / N) * 0.76, y: 0.5 });
      break;
    case 'circle':
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2 - Math.PI / 2;
        pts.push({ x: 0.5 + Math.cos(a) * 0.32, y: 0.5 + Math.sin(a) * 0.32 });
      }
      break;
    case 'wave':
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        pts.push({ x: 0.1 + t * 0.8, y: 0.5 + Math.sin(t * Math.PI * 4) * 0.18 });
      }
      break;
    case 'zigzag':
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const seg = Math.floor(t * 4);
        const inSeg = t * 4 - seg;
        pts.push({ x: 0.12 + t * 0.76, y: seg % 2 === 0 ? 0.32 + inSeg * 0.36 : 0.68 - inSeg * 0.36 });
      }
      break;
    case 'spiral':
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const a = t * Math.PI * 6;
        const r = 0.06 + t * 0.32;
        pts.push({ x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r });
      }
      break;
    default:
      for (let i = 0; i <= N; i++) pts.push({ x: 0.5, y: 0.14 + (i / N) * 0.72 });
  }
  return pts;
}

const POINTS = computed(() => pathPoints(payload.value.pathShape));
const startPt = computed(() => POINTS.value[0] ?? { x: 0.5, y: 0.14 });
const endPt = computed(() => POINTS.value[POINTS.value.length - 1] ?? { x: 0.5, y: 0.86 });

const covered = new Set<number>();

function draw(): void {
  const cvs = canvasRef.value;
  if (!cvs) return;
  const rect = cvs.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const dpr = window.devicePixelRatio || 1;
  cvs.width = rect.width * dpr;
  cvs.height = rect.height * dpr;
  const ctx = cvs.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, rect.width, rect.height);

  // 虚线轨迹
  ctx.strokeStyle = 'rgba(245, 144, 74, 0.38)';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  POINTS.value.forEach((p, i) => {
    const x = p.x * rect.width;
    const y = p.y * rect.height;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // 起点高亮光环
  const sx = startPt.value.x * rect.width;
  const sy = startPt.value.y * rect.height;
  ctx.fillStyle = 'rgba(63, 155, 95, 0.22)';
  ctx.beginPath();
  ctx.arc(sx, sy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3f9b5f';
  ctx.beginPath();
  ctx.arc(sx, sy, 10, 0, Math.PI * 2);
  ctx.fill();

  // 终点目标圈
  const ex = endPt.value.x * rect.width;
  const ey = endPt.value.y * rect.height;
  ctx.strokeStyle = 'rgba(245, 144, 74, 0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(ex, ey, 16, 0, Math.PI * 2);
  ctx.stroke();

  // 已完成部分：实线覆盖
  if (covered.size > 0) {
    ctx.strokeStyle = '#F5904A';
    ctx.lineWidth = 15;
    ctx.beginPath();
    let started = false;
    POINTS.value.forEach((p, i) => {
      if (!covered.has(i)) {
        started = false;
        return;
      }
      const x = p.x * rect.width;
      const y = p.y * rect.height;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 下一处未描绿点提示（帮小朋友找漏掉的路段）
    if (!done.value) {
      const nextIdx = POINTS.value.findIndex((_, i) => !covered.has(i));
      if (nextIdx >= 0) {
        const np = POINTS.value[nextIdx]!;
        ctx.fillStyle = 'rgba(63, 155, 95, 0.28)';
        ctx.beginPath();
        ctx.arc(np.x * rect.width, np.y * rect.height, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3f9b5f';
        ctx.beginPath();
        ctx.arc(np.x * rect.width, np.y * rect.height, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

let drawing = false;

function pos(e: PointerEvent): { x: number; y: number } {
  const cvs = canvasRef.value!;
  const rect = cvs.getBoundingClientRect();
  return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
}

function markNear(p: { x: number; y: number }): void {
  const tol = tolerance.value;
  POINTS.value.forEach((pt, i) => {
    if (covered.has(i)) return;
    const d = Math.hypot(pt.x - p.x, pt.y - p.y);
    if (d < tol) covered.add(i);
  });
  progress.value = covered.size / POINTS.value.length;
  const step = Math.floor(progress.value * 5);
  if (step > lastNoteStep && !done.value) {
    lastNoteStep = step;
    playSfx('soft');
  }
  if (progress.value >= winThreshold.value && !done.value) {
    done.value = true;
    const reward = awardStar(1, props.card.id);
    emit('completeCard', props.card.id);
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text: '描得真棒！',
      emoji: payload.value.endPoint.emoji,
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
    playSfx('chime');
    if (sparkleTimer) clearTimeout(sparkleTimer);
    sparkleTimer = setTimeout(() => playSfx('sparkle'), 200);
    void playPraise({ text: '描得真棒！', silentSfx: true });
  }
  draw();
}

function onDown(e: PointerEvent): void {
  showGuide.value = false;
  if (done.value) return;
  drawing = true;
  (e.target as HTMLElement).setPointerCapture(e.pointerId);
  markNear(pos(e));
}

function onMove(e: PointerEvent): void {
  if (!drawing || done.value) return;
  markNear(pos(e));
}

function onUp(): void {
  drawing = false;
}

function reset(): void {
  covered.clear();
  progress.value = 0;
  lastNoteStep = -1;
  done.value = false;
  draw();
  playSfx('soft');
  armGuide();
}

function armGuide(): void {
  if (guideTimer) clearTimeout(guideTimer);
  showGuide.value = false;
  guideTimer = setTimeout(() => {
    if (!done.value && covered.size === 0) showGuide.value = true;
  }, 2800);
}

function clearTimers(): void {
  if (guideTimer) {
    clearTimeout(guideTimer);
    guideTimer = null;
  }
  if (sparkleTimer) {
    clearTimeout(sparkleTimer);
    sparkleTimer = null;
  }
  if (drawTimer) {
    clearTimeout(drawTimer);
    drawTimer = null;
  }
}

onMounted(() => {
  draw();
  armGuide();
  window.addEventListener('resize', draw);
});
onUnmounted(() => {
  clearTimers();
  window.removeEventListener('resize', draw);
});
watch(
  () => props.card.id,
  () => {
    clearTimers();
    covered.clear();
    progress.value = 0;
    lastNoteStep = -1;
    done.value = false;
    drawTimer = setTimeout(draw, 60);
    armGuide();
  },
);
</script>

<template>
  <div class="pa-tracing" @pointerdown.capture="showGuide = false" @touchstart.stop @touchmove.stop>
    <div class="pa-tracing__visual">
      <div class="pa-tracing__endpoints">
        <span class="pa-tracing__ep">{{ payload.startPoint.emoji }}</span>
        <span class="pa-tracing__ep-label">从{{ payload.startPoint.label }}出发 → 到 {{ payload.endPoint.emoji }} {{ payload.endPoint.label }}</span>
      </div>

      <div class="pa-tracing__board">
        <canvas
          ref="canvasRef"
          class="pa-tracing__canvas"
          @pointerdown.stop="onDown"
          @pointermove.stop="onMove"
          @pointerup.stop="onUp"
          @pointercancel.stop="onUp"
        />
        <span
          class="pa-tracing__pin pa-tracing__pin--start"
          :style="{ left: `${startPt.x * 100}%`, top: `${startPt.y * 100}%` }"
          aria-hidden="true"
        >
          {{ payload.startPoint.emoji }}
        </span>
        <span
          class="pa-tracing__pin pa-tracing__pin--end"
          :style="{ left: `${endPt.x * 100}%`, top: `${endPt.y * 100}%` }"
          aria-hidden="true"
        >
          {{ payload.endPoint.emoji }}
        </span>
        <HandGuide
          :visible="showGuide"
          mode="move"
          placement="point"
          :x="startPt.x * 100"
          :y="startPt.y * 100"
          label="从这里描"
        />
      </div>
    </div>

    <div class="pa-tracing__content">
      <button
        type="button"
        class="pa-tracing__prompt"
        :class="{ 'is-speaking': highlight === 'zh' }"
        data-part="zh"
      >
        {{ done ? '描好啦！真棒 ⭐' : card.zh }}
      </button>
      <div class="pa-tracing__actions">
        <button type="button" class="pa-tracing__reset" @click.stop="reset">重新描</button>
        <button v-if="done" type="button" class="pa-tracing__next" @click.stop="emit('nextCard')">下一关 →</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-tracing {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  touch-action: none;
}

.pa-tracing__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px var(--pa-gutter);
  position: relative;
}

.pa-tracing__endpoints {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}

.pa-tracing__ep {
  font-size: 30px;
  line-height: 1;
}

.pa-tracing__ep-label {
  font-size: var(--pa-fs-fact);
  font-weight: 700;
  color: var(--pa-ink-muted);
}

.pa-tracing__board {
  position: relative;
  width: 100%;
  max-width: 460px;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}

.pa-tracing__canvas {
  width: 100%;
  height: 100%;
  background: var(--pa-surface-btn);
  border-radius: var(--pa-r-lg);
  box-shadow: inset 0 2px 12px rgba(120, 90, 60, 0.08);
  touch-action: none;
  cursor: crosshair;
}

.pa-tracing__pin {
  position: absolute;
  transform: translate(-50%, -50%);
  font-size: 26px;
  line-height: 1;
  pointer-events: none;
  filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.16));
}

.pa-tracing__prompt.is-speaking {
  color: var(--pa-accent-deep);
}

.pa-tracing__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-tracing__prompt {
  font-size: var(--pa-fs-quiz);
  font-weight: 800;
  color: var(--pa-ink);
  text-align: center;
  min-height: 44px;
  padding: 4px 12px;
}

.pa-tracing__actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}

.pa-tracing__reset {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 10px 20px;
  border-radius: var(--pa-r-pill);
  min-height: 48px;
}

.pa-tracing__next {
  font-size: 16px;
  font-weight: 900;
  color: #fff;
  background: var(--pa-accent);
  padding: 10px 22px;
  border-radius: var(--pa-r-pill);
  box-shadow: var(--pa-shadow-accent);
  min-height: 48px;
}
</style>
