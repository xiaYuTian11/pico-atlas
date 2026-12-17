<script setup lang="ts">
/**
 * 图形卡 —— 内联 SVG 几何图形 + 点击描边听特点 + 「🔍 找形状」真实生活配对小测。
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { awardStar, state } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { audioZh, cardImage } from '@/content/media';
import { newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import { shuffleArray } from '@/cards/quiz/quizUtils';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const band = computed(() => state.ageBand ?? 'L1');
const examples = computed(() => props.card.examples ?? []);
const tracing = ref(false);
const quizMode = ref(false);
const quizSolved = ref(false);
const wrongId = ref<string | null>(null);
let traceTimer: ReturnType<typeof setTimeout> | null = null;

interface ShapeQuizItem {
  id: string;
  zh: string;
  emoji: string;
  shape: string;
}

const SHAPE_BANK: ShapeQuizItem[] = [
  { id: 'clock', zh: '钟表', emoji: '🕒', shape: 'round' },
  { id: 'sun', zh: '太阳', emoji: '☀️', shape: 'round' },
  { id: 'ball', zh: '皮球', emoji: '⚽', shape: 'round' },
  { id: 'window', zh: '小方窗', emoji: '🪟', shape: 'square' },
  { id: 'blocks', zh: '方积木', emoji: '🟨', shape: 'square' },
  { id: 'pizza', zh: '披萨角', emoji: '🍕', shape: 'triangle' },
  { id: 'watermelon', zh: '西瓜块', emoji: '🍉', shape: 'triangle' },
  { id: 'door', zh: '大门', emoji: '🚪', shape: 'rectangle' },
  { id: 'television', zh: '电视机', emoji: '📺', shape: 'rectangle' },
  { id: 'kite', zh: '风筝', emoji: '🪁', shape: 'diamond' },
  { id: 'egg', zh: '鸡蛋', emoji: '🥚', shape: 'oval' },
  { id: 'lemon', zh: '柠檬', emoji: '🍋', shape: 'oval' },
  { id: 'flower-pot', zh: '花盆', emoji: '🪴', shape: 'trapezoid' },
  { id: 'star-five', zh: '五角徽章', emoji: '🛡️', shape: 'pentagon' },
];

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

const shape = computed(() => props.card.shape ?? 'round');
const shapeInfo = computed(() => SHAPES[shape.value] ?? SHAPES.round);

const quizOpts = ref<Array<ShapeQuizItem & { isCorrect: boolean }>>([]);

function buildQuiz(): void {
  quizSolved.value = false;
  wrongId.value = null;
  const matches = shuffleArray(SHAPE_BANK.filter((x) => x.shape === shape.value));
  const correct = matches[0] ?? { id: 'clock', zh: '钟表', emoji: '🕒', shape: shape.value };
  const wrongPool = shuffleArray(SHAPE_BANK.filter((x) => x.shape !== shape.value));
  const count = band.value === 'L1' ? 1 : 2;
  quizOpts.value = shuffleArray([
    { ...correct, isCorrect: true },
    ...wrongPool.slice(0, count).map((w) => ({ ...w, isCorrect: false })),
  ]);
}

onUnmounted(() => {
  if (traceTimer) clearTimeout(traceTimer);
});

watch(
  () => props.card.id,
  () => {
    if (traceTimer) clearTimeout(traceTimer);
    tracing.value = false;
    quizMode.value = false;
    quizSolved.value = false;
    wrongId.value = null;
  },
);

function toggleQuiz(): void {
  quizMode.value = !quizMode.value;
  if (quizMode.value) {
    buildQuiz();
    playSfx('pop');
    const t = newSession();
    void speak({
      url: undefined,
      text: `找一找，哪个东西像${props.card.zh}？`,
      lang: 'zh',
      ticket: t,
      rateKey: 'object',
    });
  } else {
    playSfx('soft');
  }
}

function pickQuizItem(opt: ShapeQuizItem & { isCorrect: boolean }): void {
  if (quizSolved.value) return;
  if (opt.isCorrect) {
    quizSolved.value = true;
    const reward = awardStar(1, props.card.id);
    emit('completeCard', props.card.id);
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text: `找对啦，${opt.zh}是${props.card.zh}！`,
      emoji: opt.emoji,
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
    void playPraise({ text: `对啦，${opt.zh}就是${props.card.zh}！` });
  } else {
    wrongId.value = opt.id;
    setTimeout(() => {
      if (wrongId.value === opt.id) wrongId.value = null;
    }, 340);
    void playEncourageRetry(`再仔细看看上面的${props.card.zh}哦`);
  }
}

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
        :class="{ 'is-tracing': tracing, 'is-compact': quizMode }"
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

      <div v-if="band !== 'L1' && !quizMode" class="pa-shape__sides">{{ shapeInfo.sides }}</div>

      <!-- 找形状小考区 -->
      <div v-if="quizMode" class="pa-shape__quiz">
        <div class="pa-shape__quiz-q">
          {{ quizSolved ? `太棒啦，是${card.zh}！⭐` : `哪个东西像${card.zh}？` }}
        </div>
        <div class="pa-shape__quiz-opts">
          <button
            v-for="opt in quizOpts"
            :key="opt.id"
            type="button"
            class="pa-shape__quiz-opt"
            :class="{
              'is-right': quizSolved && opt.isCorrect,
              'is-wrong': wrongId === opt.id,
            }"
            @click.stop="pickQuizItem(opt)"
          >
            <img v-if="cardImage(opt.id)" :src="cardImage(opt.id)" :alt="opt.zh" class="pa-shape__quiz-img" />
            <span v-else class="pa-shape__quiz-emoji">{{ opt.emoji }}</span>
            <span class="pa-shape__quiz-zh">{{ opt.zh }}</span>
          </button>
        </div>
      </div>
    </div>

    <div class="pa-shape__content">
      <div class="pa-shape__mode-row">
        <button type="button" class="pa-shape__quiz-toggle" :class="{ 'is-on': quizMode }" @click.stop="toggleQuiz">
          {{ quizMode ? '← 回到认识图形' : '🔍 考考你：找形状' }}
        </button>
        <button v-if="quizSolved" type="button" class="pa-shape__next" @click.stop="emit('nextCard')">
          下一关 →
        </button>
      </div>

      <CardText v-if="!quizMode" :card="card" :highlight="highlight" />
      <div v-if="!quizMode && examples.length" class="pa-shape__examples">
        <button
          v-for="e in examples"
          :key="e.zh"
          type="button"
          class="pa-shape__ex-btn"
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
  padding: 10px var(--pa-gutter);
}

.pa-shape__svg-wrap {
  width: min(48vw, 196px);
  height: min(48vw, 196px);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--pa-r-lg);
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring), width 0.2s, height 0.2s;
  filter: drop-shadow(0 10px 24px rgba(120, 90, 60, 0.2));
}
.pa-shape__svg-wrap.is-compact {
  width: min(32vw, 130px);
  height: min(32vw, 130px);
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
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  text-align: center;
}

.pa-shape__svg {
  width: 100%;
  height: 100%;
}

.pa-shape__quiz {
  width: 100%;
  max-width: 380px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-shape__quiz-q {
  font-size: 18px;
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-shape__quiz-opts {
  display: flex;
  gap: 10px;
  justify-content: center;
  width: 100%;
}

.pa-shape__quiz-opt {
  flex: 1 1 0;
  max-width: 112px;
  min-height: 92px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-md);
  padding: 6px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.pa-shape__quiz-opt.is-right {
  background: var(--pa-green-soft);
  box-shadow: 0 0 0 3px var(--pa-green);
}
.pa-shape__quiz-opt.is-wrong {
  animation: paShapeJelly 0.34s var(--pa-ease-in-out);
}
@keyframes paShapeJelly {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-6px);
  }
  75% {
    transform: translateX(6px);
  }
}

.pa-shape__quiz-img {
  width: 52px;
  height: 52px;
  object-fit: contain;
}
.pa-shape__quiz-emoji {
  font-size: 40px;
  line-height: 1;
}
.pa-shape__quiz-zh {
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-shape__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.pa-shape__mode-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

.pa-shape__quiz-toggle {
  min-height: 44px;
  padding: 8px 16px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
  font-size: 15px;
  font-weight: 800;
}
.pa-shape__quiz-toggle.is-on {
  background: var(--pa-surface-pill);
  color: var(--pa-ink);
}

.pa-shape__next {
  min-height: 44px;
  padding: 8px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 15px;
  font-weight: 900;
  box-shadow: var(--pa-shadow-accent);
}

.pa-shape__examples {
  display: flex;
  gap: 8px;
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
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-ink);
  min-height: 44px;
}
</style>
