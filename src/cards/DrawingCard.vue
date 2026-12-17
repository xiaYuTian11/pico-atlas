<script setup lang="ts">
/**
 * 手指画板 —— 自由画 / 简笔画虚线底稿 + 撤销 + 存进宝宝画廊（借鉴 Sugar Labs Journal）。
 * gestureLock: true，全屏滑动翻页禁用。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { playSfx } from '@/audio/engine';
import { awardStar, saveToGallery } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { playPraise } from '@/audio/praise';
import PaIcon from '@/ui/PaIcon.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const colors = ['#F5904A', '#E0433F', '#4096FF', '#3F9B5F', '#A87FD4', '#2E2A26'];
const activeColor = ref(colors[0]);
const sizes = [8, 18];
const activeSize = ref(sizes[0]);
const hasInk = ref(false);
const showStencil = ref(true);
const savedNotice = ref(false);

const stencilKind = computed(() => {
  const id = props.card.id;
  if (id.includes('sun')) return 'sun';
  if (id.includes('drop') || id.includes('water')) return 'drop';
  if (id.includes('fish')) return 'fish';
  if (id.includes('house')) return 'house';
  if (id.includes('flower')) return 'flower';
  if (id.includes('balloon')) return 'balloon';
  if (id.includes('rainbow')) return 'rainbow';
  return 'free';
});

let ctx: CanvasRenderingContext2D | null = null;
let drawing = false;
const undoStack: string[] = [];

function pushUndo(): void {
  const cvs = canvasRef.value;
  if (!cvs || cvs.width === 0) return;
  try {
    undoStack.push(cvs.toDataURL('image/png'));
    if (undoStack.length > 10) undoStack.shift();
  } catch {
    /* ignore */
  }
}

function setup(): void {
  const cvs = canvasRef.value;
  if (!cvs) return;
  const rect = cvs.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  let snapshot: HTMLCanvasElement | null = null;
  if (hasInk.value && cvs.width > 0 && cvs.height > 0) {
    snapshot = document.createElement('canvas');
    snapshot.width = cvs.width;
    snapshot.height = cvs.height;
    snapshot.getContext('2d')?.drawImage(cvs, 0, 0);
  }

  const dpr = window.devicePixelRatio || 1;
  cvs.width = rect.width * dpr;
  cvs.height = rect.height * dpr;
  const c = cvs.getContext('2d');
  if (!c) return;
  c.scale(dpr, dpr);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  ctx = c;

  if (snapshot) {
    c.drawImage(snapshot, 0, 0, rect.width, rect.height);
  }
}

function pos(e: PointerEvent): { x: number; y: number } {
  const cvs = canvasRef.value!;
  const rect = cvs.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function onDown(e: PointerEvent): void {
  if (!ctx) return;
  pushUndo();
  drawing = true;
  hasInk.value = true;
  savedNotice.value = false;
  (e.target as HTMLElement).setPointerCapture(e.pointerId);
  const p = pos(e);
  ctx.strokeStyle = activeColor.value;
  ctx.lineWidth = activeSize.value;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + 0.1, p.y + 0.1);
  ctx.stroke();
  playSfx('soft');
}

function onMove(e: PointerEvent): void {
  if (!drawing || !ctx) return;
  const p = pos(e);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

function onUp(): void {
  drawing = false;
  if (ctx) ctx.beginPath();
}

function undo(): void {
  const cvs = canvasRef.value;
  if (!cvs || !ctx || undoStack.length === 0) {
    playSfx('soft');
    return;
  }
  const prevUrl = undoStack.pop()!;
  const rect = cvs.getBoundingClientRect();
  const img = new Image();
  img.onload = () => {
    if (!ctx) return;
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.drawImage(img, 0, 0, rect.width, rect.height);
  };
  img.src = prevUrl;
  if (undoStack.length === 0) hasInk.value = false;
  playSfx('soft');
}

function clear(): void {
  const cvs = canvasRef.value;
  if (!cvs || !ctx) return;
  pushUndo();
  const rect = cvs.getBoundingClientRect();
  ctx.clearRect(0, 0, rect.width, rect.height);
  hasInk.value = false;
  savedNotice.value = false;
  playSfx('soft');
}

function saveArt(): void {
  const cvs = canvasRef.value;
  if (!cvs || !hasInk.value) {
    playSfx('soft');
    return;
  }
  const out = document.createElement('canvas');
  out.width = 240;
  out.height = 240;
  const octx = out.getContext('2d');
  if (!octx) return;
  octx.fillStyle = '#fffdf8';
  octx.fillRect(0, 0, 240, 240);
  octx.drawImage(cvs, 0, 0, 240, 240);
  saveToGallery(props.card.id, props.card.zh, out.toDataURL('image/png'));
  savedNotice.value = true;
  const reward = awardStar(1, props.card.id);
  emit('completeCard', props.card.id);
  triggerCelebration({
    kind: reward.newSticker ? 'sticker' : 'star',
    text: '小画家真棒！作品已保存',
    emoji: '🎨',
    starsAdded: reward.starsAdded,
    sticker: reward.newSticker,
  });
  void playPraise({ kind: 'draw' });
}

function pickColor(c: string): void {
  activeColor.value = c;
  playSfx('soft');
}

function pickSize(s: number): void {
  activeSize.value = s;
  playSfx('soft');
}

onMounted(() => {
  setup();
  window.addEventListener('resize', setup);
});
onUnmounted(() => window.removeEventListener('resize', setup));

watch(
  () => props.card.id,
  () => {
    hasInk.value = false;
    savedNotice.value = false;
    undoStack.length = 0;
    showStencil.value = true;
    setTimeout(setup, 60);
  },
);
</script>

<template>
  <div class="pa-draw">
    <div class="pa-draw__visual">
      <!-- 虚线简笔底稿（可一键开/关） -->
      <svg
        v-if="showStencil && stencilKind !== 'free'"
        class="pa-draw__stencil"
        viewBox="0 0 200 200"
        aria-hidden="true"
      >
        <g fill="none" stroke="rgba(160,135,110,0.34)" stroke-width="4" stroke-dasharray="7 7" stroke-linecap="round">
          <template v-if="stencilKind === 'sun'">
            <circle cx="100" cy="100" r="42" />
            <line x1="100" y1="22" x2="100" y2="44" />
            <line x1="100" y1="156" x2="100" y2="178" />
            <line x1="22" y1="100" x2="44" y2="100" />
            <line x1="156" y1="100" x2="178" y2="100" />
          </template>
          <path v-else-if="stencilKind === 'drop'" d="M100 32 C100 32 52 96 52 128 a48 48 0 0 0 96 0 C148 96 100 32 100 32 Z" />
          <template v-else-if="stencilKind === 'fish'">
            <ellipse cx="90" cy="100" rx="52" ry="34" />
            <polygon points="140,100 174,72 174,128" />
          </template>
          <template v-else-if="stencilKind === 'house'">
            <polygon points="40,95 100,40 160,95" />
            <rect x="52" y="95" width="96" height="68" />
            <rect x="86" y="122" width="28" height="41" />
          </template>
          <template v-else-if="stencilKind === 'flower'">
            <circle cx="100" cy="78" r="18" />
            <circle cx="72" cy="70" r="18" />
            <circle cx="128" cy="70" r="18" />
            <circle cx="84" cy="102" r="18" />
            <circle cx="116" cy="102" r="18" />
            <line x1="100" y1="118" x2="100" y2="172" />
          </template>
          <template v-else-if="stencilKind === 'balloon'">
            <ellipse cx="100" cy="82" rx="44" ry="52" />
            <path d="M100 134 Q92 156 106 178" />
          </template>
          <template v-else-if="stencilKind === 'rainbow'">
            <path d="M30 142 A70 70 0 0 1 170 142" />
            <path d="M50 142 A50 50 0 0 1 150 142" />
            <path d="M70 142 A30 30 0 0 1 130 142" />
          </template>
        </g>
      </svg>

      <canvas
        ref="canvasRef"
        class="pa-draw__canvas"
        @pointerdown.stop="onDown"
        @pointermove.stop="onMove"
        @pointerup.stop="onUp"
        @pointercancel.stop="onUp"
      />
      <div v-if="!hasInk" class="pa-draw__hint" aria-hidden="true">
        {{ stencilKind !== 'free' && showStencil ? '顺着虚线描一描、涂上颜色' : '用手指画一画' }}
      </div>
    </div>

    <div class="pa-draw__side">
      <div class="pa-draw__content">
        <div class="pa-draw__prompt">{{ card.zh }}</div>
      </div>

      <div class="pa-draw__toolbar">
        <div class="pa-draw__colors">
          <button
            v-for="c in colors"
            :key="c"
            type="button"
            class="pa-draw__color pa-hit"
            :class="{ 'is-active': activeColor === c }"
            :style="{ background: c }"
            :aria-label="`选择颜色 ${c}`"
            @click.stop="pickColor(c)"
          />
        </div>

        <div class="pa-draw__actions">
          <div class="pa-draw__sizes">
            <button
              v-for="s in sizes"
              :key="s"
              type="button"
              class="pa-draw__size pa-hit"
              :class="{ 'is-active': activeSize === s }"
              :aria-label="s === sizes[0] ? '细笔' : '粗笔'"
              @click.stop="pickSize(s)"
            >
              <span :style="{ width: `${s}px`, height: `${s}px` }" />
            </button>
          </div>

          <button type="button" class="pa-draw__btn pa-hit" aria-label="撤销" @click.stop="undo">
            <PaIcon name="undo" class="pa-draw__btn-icon" />
          </button>

          <button
            v-if="stencilKind !== 'free'"
            type="button"
            class="pa-draw__btn"
            :class="{ 'is-on': showStencil }"
            @click.stop="showStencil = !showStencil"
          >
            {{ showStencil ? '藏底稿' : '看底稿' }}
          </button>

          <button type="button" class="pa-draw__btn" @click.stop="clear">重画</button>

          <button
            type="button"
            class="pa-draw__btn pa-draw__btn--save"
            :disabled="!hasInk"
            @click.stop="saveArt"
          >
            {{ savedNotice ? '已存画廊 ✓' : '存画廊' }}
          </button>
          <button
            v-if="savedNotice"
            type="button"
            class="pa-draw__btn pa-draw__btn--next"
            @click.stop="emit('nextCard')"
          >
            下一幅 →
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-draw {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-draw__visual {
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
  padding: 8px var(--pa-gutter) 0;
  display: flex;
}

.pa-draw__stencil {
  position: absolute;
  inset: 10px var(--pa-gutter) 38px;
  width: calc(100% - 2 * var(--pa-gutter));
  height: calc(100% - 48px);
  pointer-events: none;
  z-index: 1;
}

.pa-draw__canvas {
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  background: #ffffff;
  border-radius: var(--pa-r-lg);
  box-shadow: inset 0 2px 12px rgba(120, 90, 60, 0.08);
  touch-action: none;
  cursor: crosshair;
}

.pa-draw__hint {
  position: absolute;
  inset: 8px var(--pa-gutter) 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 14px;
  font-size: 18px;
  font-weight: 700;
  color: rgba(120, 105, 92, 0.58);
  pointer-events: none;
  z-index: 2;
}

.pa-draw__toolbar {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 8px 10px 2px;
}

.pa-draw__colors {
  display: flex;
  gap: clamp(8px, 2.4vw, 14px);
  justify-content: center;
  flex-wrap: wrap;
}

.pa-draw__color {
  width: clamp(34px, 9.4vw, 40px);
  height: clamp(34px, 9.4vw, 40px);
  border-radius: 50%;
  box-shadow: var(--pa-shadow-sm);
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
}
.pa-draw__color.is-active {
  transform: scale(1.14);
  box-shadow:
    0 0 0 3px var(--pa-surface-btn),
    0 0 0 6px var(--pa-ink);
}
.pa-draw__colors :deep(.pa-hit::before) {
  width: 52px;
  height: 52px;
}

.pa-draw__sizes {
  display: flex;
  gap: 8px;
}

.pa-draw__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pa-draw__size {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  display: flex;
  align-items: center;
  justify-content: center;
}
.pa-draw__size span {
  display: block;
  border-radius: 50%;
  background: var(--pa-ink);
}
.pa-draw__size.is-active {
  box-shadow:
    0 0 0 3px var(--pa-accent),
    var(--pa-shadow-sm);
}

.pa-draw__btn {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-ink);
  background: var(--pa-surface-glass);
  padding: 6px 12px;
  border-radius: var(--pa-r-pill);
  box-shadow: var(--pa-shadow-sm);
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.pa-draw__btn.is-on {
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
}
.pa-draw__btn--save {
  background: var(--pa-green);
  color: #fff;
}
.pa-draw__btn--next {
  background: var(--pa-accent);
  color: #fff;
  box-shadow: var(--pa-shadow-accent);
}
.pa-draw__btn:disabled {
  opacity: 0.4;
  pointer-events: none;
}
.pa-draw__btn-icon {
  width: 20px;
  height: 20px;
}

.pa-draw__side {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column-reverse;
}

.pa-draw__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 10px;
  text-align: center;
}

.pa-draw__prompt {
  font-size: var(--pa-fs-fact);
  font-weight: 800;
  color: var(--pa-ink-muted);
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-draw__side {
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }
  .pa-draw__content {
    padding: 0 10px;
  }
}
</style>
