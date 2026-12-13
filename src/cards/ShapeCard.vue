<script setup lang="ts">
/**
 * 图形卡 —— 内联 SVG 几何图形（矢量，任意分辨率清晰）。
 * 图形本身可点击，点一下会放大回弹 + pop 音。
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { state } from '@/state/store';
import { audioZh } from '@/content/media';
import { newSession, playSfx, speak } from '@/audio/engine';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();

const band = computed(() => state.ageBand ?? 'L1');
const examples = computed(() => props.card.examples ?? []);
const tracing = ref(false);
let traceTimer: ReturnType<typeof setTimeout> | null = null;

onUnmounted(() => {
  if (traceTimer) clearTimeout(traceTimer);
});

watch(
  () => props.card.id,
  () => {
    if (traceTimer) clearTimeout(traceTimer);
    tracing.value = false;
  },
);

/** 形状 → SVG 路径参数 + 边数提示 */
const SHAPES: Record<string, { fill: string; sides: string }> = {
  round: { fill: '#F5904A', sides: '圆圆滑滑没有角' },
  square: { fill: '#4FA88B', sides: '4 条一样长的边，4 个角' },
  triangle: { fill: '#5B8FD6', sides: '3 条边，3 个尖尖的角' },
  rectangle: { fill: '#8B7BC7', sides: '两条长边，两条短边，4 个角' },
  trapezoid: { fill: '#E8A33D', sides: '上窄下宽，4 条边' },
  diamond: { fill: '#A87FD4', sides: '4 条一样长的边，斜斜的' },
  pentagon: { fill: '#4FA88B', sides: '5 条边，5 个角' },
  oval: { fill: '#E87D7A', sides: '拉长了的圆，没有角' },
};

const shapeInfo = computed(() => SHAPES[props.card.shape ?? 'round'] ?? SHAPES.round);
const shape = computed(() => props.card.shape ?? 'round');

function tapShape(): void {
  playSfx('pop');
  tracing.value = true;
  if (traceTimer) clearTimeout(traceTimer);
  traceTimer = setTimeout(() => (tracing.value = false), 1100);
  const ticket = newSession();
  void (async () => {
    await speak({
      url: audioZh(props.card.id),
      text: props.card.zh,
      lang: 'zh',
      ticket,
      rateKey: 'object',
    });
    if (band.value !== 'L1') {
      await speak({
        url: undefined,
        text: shapeInfo.value.sides,
        lang: 'zh',
        ticket,
        rateKey: 'object',
      });
    }
  })();
}

function tapExample(ex: { zh: string }): void {
  playSfx('soft');
  const ticket = newSession();
  void speak({ url: undefined, text: `生活里的${props.card.zh}，比如${ex.zh}`, lang: 'zh', ticket, rateKey: 'object' });
}
</script>

<template>
  <div class="pa-shape">
    <div class="pa-shape__visual">
      <button
        type="button"
        class="pa-shape__svg-wrap"
        :class="{ 'is-tracing': tracing }"
        :aria-label="`${card.zh}，点一下看描边听特点`"
        @click.stop="tapShape"
      >
        <svg viewBox="0 0 100 100" class="pa-shape__svg" aria-hidden="true">
          <circle v-if="shape === 'round'" cx="50" cy="50" r="40" :fill="shapeInfo.fill" class="pa-shape__geom" />
          <rect
            v-else-if="shape === 'square'"
            x="12"
            y="12"
            width="76"
            height="76"
            rx="10"
            :fill="shapeInfo.fill"
            class="pa-shape__geom"
          />
          <rect
            v-else-if="shape === 'rectangle'"
            x="8"
            y="24"
            width="84"
            height="52"
            rx="10"
            :fill="shapeInfo.fill"
            class="pa-shape__geom"
          />
          <polygon v-else-if="shape === 'triangle'" points="50,12 88,86 12,86" :fill="shapeInfo.fill" class="pa-shape__geom" />
          <polygon v-else-if="shape === 'trapezoid'" points="26,22 74,22 90,82 10,82" :fill="shapeInfo.fill" class="pa-shape__geom" />
          <polygon v-else-if="shape === 'diamond'" points="50,10 88,50 50,90 12,50" :fill="shapeInfo.fill" class="pa-shape__geom" />
          <polygon
            v-else-if="shape === 'pentagon'"
            points="50,10 88,36 74,86 26,86 12,36"
            :fill="shapeInfo.fill"
            class="pa-shape__geom"
          />
          <ellipse v-else-if="shape === 'oval'" cx="50" cy="50" rx="44" ry="30" :fill="shapeInfo.fill" class="pa-shape__geom" />
        </svg>
      </button>
      <div v-if="band !== 'L1'" class="pa-shape__sides">{{ shapeInfo.sides }}</div>
    </div>

    <div class="pa-shape__content">
      <CardText :card="card" :highlight="highlight" />
      <div v-if="examples.length" class="pa-shape__examples">
        <button
          v-for="e in examples"
          :key="e.zh"
          type="button"
          class="pa-shape__ex-btn pa-hit"
          @click.stop="tapExample(e)"
        >
          <span>{{ e.emoji }}</span>
          <span>{{ e.zh }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-shape {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-shape__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px var(--pa-gutter);
}

.pa-shape__svg-wrap {
  width: min(50vw, 210px);
  height: min(50vw, 210px);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--pa-r-lg);
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
  filter: drop-shadow(0 10px 24px rgba(120, 90, 60, 0.2));
}
.pa-shape__svg-wrap:active {
  transform: scale(0.92);
}

.pa-shape__geom {
  stroke: transparent;
  stroke-width: 4;
  stroke-dasharray: 280;
}
.pa-shape__svg-wrap.is-tracing .pa-shape__geom {
  stroke: #ffffff;
  animation: paShapeTrace 1s var(--pa-ease-out);
}
@keyframes paShapeTrace {
  from {
    stroke-dashoffset: 280;
  }
  to {
    stroke-dashoffset: 0;
  }
}

.pa-shape__sides {
  font-size: 18px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  text-align: center;
}

.pa-shape__svg {
  width: 100%;
  height: 100%;
}

.pa-shape__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.pa-shape__examples {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.pa-shape__ex-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  font-size: 18px;
  font-weight: 800;
  color: var(--pa-ink);
  min-height: 44px;
}
</style>
