<script setup lang="ts">
/**
 * 颜色卡 —— 大面积纯色块 + 代表物 + 互动混色实验 + 「🔍 找颜色」小测。
 */
import { computed, ref, watch } from 'vue';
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
const activeEx = ref<string | null>(null);

interface MixRecipe {
  aZh: string;
  aHex: string;
  bZh: string;
  bHex: string;
  resultZh: string;
}

const MIX_RECIPES: Record<string, MixRecipe> = {
  'color-orange': { aZh: '红', aHex: '#FF4D4F', bZh: '黄', bHex: '#FFD666', resultZh: '橙色' },
  'color-green': { aZh: '黄', aHex: '#FFD666', bZh: '蓝', bHex: '#4096FF', resultZh: '绿色' },
  'color-purple': { aZh: '红', aHex: '#FF4D4F', bZh: '蓝', bHex: '#4096FF', resultZh: '紫色' },
  'color-pink': { aZh: '红', aHex: '#FF4D4F', bZh: '白', bHex: '#FFFFFF', resultZh: '粉色' },
  'color-gray': { aZh: '黑', aHex: '#2E2A26', bZh: '白', bHex: '#FFFFFF', resultZh: '灰色' },
};

const mixRecipe = computed(() => MIX_RECIPES[props.card.id]);
const mixedDone = ref(false);

interface ColorQuizItem {
  id: string;
  zh: string;
  emoji: string;
  colorId: string;
}

const COLOR_BANK: ColorQuizItem[] = [
  { id: 'strawberry', zh: '草莓', emoji: '🍓', colorId: 'color-red' },
  { id: 'fire-truck', zh: '消防车', emoji: '🚒', colorId: 'color-red' },
  { id: 'banana', zh: '香蕉', emoji: '🍌', colorId: 'color-yellow' },
  { id: 'sunflower', zh: '向日葵', emoji: '🌻', colorId: 'color-yellow' },
  { id: 'blueberry', zh: '蓝莓', emoji: '🫐', colorId: 'color-blue' },
  { id: 'whale', zh: '小鲸鱼', emoji: '🐳', colorId: 'color-blue' },
  { id: 'broccoli', zh: '西兰花', emoji: '🥦', colorId: 'color-green' },
  { id: 'frog', zh: '小青蛙', emoji: '🐸', colorId: 'color-green' },
  { id: 'orange', zh: '橙子', emoji: '🍊', colorId: 'color-orange' },
  { id: 'carrot', zh: '胡萝卜', emoji: '🥕', colorId: 'color-orange' },
  { id: 'eggplant', zh: '茄子', emoji: '🍆', colorId: 'color-purple' },
  { id: 'grapes', zh: '葡萄', emoji: '🍇', colorId: 'color-purple' },
  { id: 'peach', zh: '水蜜桃', emoji: '🍑', colorId: 'color-pink' },
  { id: 'pig', zh: '小粉猪', emoji: '🐷', colorId: 'color-pink' },
  { id: 'panda', zh: '黑耳朵熊猫', emoji: '🐼', colorId: 'color-black' },
  { id: 'milk', zh: '白牛奶', emoji: '🥛', colorId: 'color-white' },
  { id: 'sheep', zh: '小白羊', emoji: '🐑', colorId: 'color-white' },
  { id: 'bear', zh: '棕熊', emoji: '🐻', colorId: 'color-brown' },
  { id: 'bread', zh: '烤面包', emoji: '🍞', colorId: 'color-brown' },
  { id: 'elephant', zh: '灰大象', emoji: '🐘', colorId: 'color-gray' },
  { id: 'stone', zh: '灰石头', emoji: '🪨', colorId: 'color-gray' },
];

const quizMode = ref(false);
const quizSolved = ref(false);
const wrongId = ref<string | null>(null);
const quizOpts = ref<Array<ColorQuizItem & { isCorrect: boolean }>>([]);

function buildQuiz(): void {
  quizSolved.value = false;
  wrongId.value = null;
  const matches = shuffleArray(COLOR_BANK.filter((x) => x.colorId === props.card.id));
  const correct = matches[0] ?? COLOR_BANK[0]!;
  const wrongs = shuffleArray(COLOR_BANK.filter((x) => x.colorId !== props.card.id));
  const n = band.value === 'L1' ? 1 : 2;
  quizOpts.value = shuffleArray([
    { ...correct, isCorrect: true },
    ...wrongs.slice(0, n).map((w) => ({ ...w, isCorrect: false })),
  ]);
}

watch(
  () => props.card.id,
  () => {
    mixedDone.value = false;
    quizMode.value = false;
    quizSolved.value = false;
    wrongId.value = null;
  },
);

function tapBlock(): void {
  playSfx('pop');
  const ticket = newSession();
  void speak({
    url: audioZh(props.card.id),
    text: props.card.zh,
    lang: 'zh',
    ticket,
    rateKey: 'object',
  });
}

function tapExample(ex: { zh: string }): void {
  activeEx.value = ex.zh;
  playSfx('soft');
  const ticket = newSession();
  void speak({
    url: undefined,
    text: ex.zh,
    lang: 'zh',
    ticket,
    rateKey: 'object',
  }).finally(() => {
    if (activeEx.value === ex.zh) activeEx.value = null;
  });
}

function tapMix(): void {
  const r = mixRecipe.value;
  if (!r) return;
  mixedDone.value = !mixedDone.value;
  if (mixedDone.value) {
    playSfx('sparkle');
    const t = newSession();
    void speak({
      url: undefined,
      text: `${r.aZh}色加${r.bZh}色，变成${r.resultZh}啦！`,
      lang: 'zh',
      ticket: t,
      rateKey: 'object',
    });
  } else {
    playSfx('soft');
  }
}

function toggleQuiz(): void {
  quizMode.value = !quizMode.value;
  if (quizMode.value) {
    buildQuiz();
    playSfx('pop');
    const t = newSession();
    void speak({
      url: undefined,
      text: `找一找，哪个东西是${props.card.zh}的？`,
      lang: 'zh',
      ticket: t,
      rateKey: 'object',
    });
  } else {
    playSfx('soft');
  }
}

function pickQuizItem(opt: ColorQuizItem & { isCorrect: boolean }): void {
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
    void playPraise({ text: `对啦，${opt.zh}就是${props.card.zh}的！` });
  } else {
    wrongId.value = opt.id;
    setTimeout(() => {
      if (wrongId.value === opt.id) wrongId.value = null;
    }, 340);
    void playEncourageRetry(`再看看上面的${props.card.zh}色块，挑一个一样的哦`);
  }
}
</script>

<template>
  <div class="pa-color">
    <div class="pa-color__visual">
      <button
        type="button"
        class="pa-color__block"
        :class="{ 'is-compact': quizMode }"
        :style="{ background: card.colorHex }"
        :aria-label="`${card.zh}色块，点一下听发音`"
        @click.stop="tapBlock"
      />

      <!-- 互动混色实验 -->
      <button
        v-if="!quizMode && mixRecipe"
        type="button"
        class="pa-color__mix-lab"
        :class="{ 'is-mixed': mixedDone }"
        @click.stop="tapMix"
      >
        <template v-if="!mixedDone">
          <span class="pa-color__dot" :style="{ background: mixRecipe.aHex }">{{ mixRecipe.aZh }}</span>
          <span class="pa-color__plus">+</span>
          <span class="pa-color__dot" :style="{ background: mixRecipe.bHex }">{{ mixRecipe.bZh }}</span>
          <span class="pa-color__mix-tip">点我变色 ✨</span>
        </template>
        <template v-else>
          <span class="pa-color__dot pa-color__dot--res" :style="{ background: card.colorHex }">✨</span>
          <span class="pa-color__mix-tip">{{ mixRecipe.aZh }} + {{ mixRecipe.bZh }} = {{ mixRecipe.resultZh }}！</span>
        </template>
      </button>

      <!-- 生活代表物 -->
      <div v-if="!quizMode && examples.length" class="pa-color__examples">
        <button
          v-for="ex in examples"
          :key="ex.zh"
          type="button"
          class="pa-color__example"
          :class="{ 'is-speaking': activeEx === ex.zh }"
          @click.stop="tapExample(ex)"
        >
          <span class="pa-color__ex-emoji">{{ ex.emoji }}</span>
          <span class="pa-color__ex-zh">{{ ex.zh }}</span>
        </button>
      </div>

      <!-- 找颜色小考 -->
      <div v-if="quizMode" class="pa-color__quiz">
        <div class="pa-color__quiz-q">
          {{ quizSolved ? `太棒啦，找到${card.zh}啦！⭐` : `哪个东西是${card.zh}的？` }}
        </div>
        <div class="pa-color__quiz-opts">
          <button
            v-for="opt in quizOpts"
            :key="opt.id"
            type="button"
            class="pa-color__quiz-opt"
            :class="{
              'is-right': quizSolved && opt.isCorrect,
              'is-wrong': wrongId === opt.id,
            }"
            @click.stop="pickQuizItem(opt)"
          >
            <img v-if="cardImage(opt.id)" :src="cardImage(opt.id)" :alt="opt.zh" class="pa-color__quiz-img" />
            <span v-else class="pa-color__quiz-emoji">{{ opt.emoji }}</span>
            <span class="pa-color__quiz-zh">{{ opt.zh }}</span>
          </button>
        </div>
      </div>
    </div>

    <div class="pa-color__content">
      <div class="pa-color__mode-row">
        <button type="button" class="pa-color__quiz-toggle" :class="{ 'is-on': quizMode }" @click.stop="toggleQuiz">
          {{ quizMode ? '← 回到认识颜色' : '🔍 考考你：找颜色' }}
        </button>
        <button v-if="quizSolved" type="button" class="pa-color__next" @click.stop="emit('nextCard')">
          下一关 →
        </button>
      </div>
      <CardText v-if="!quizMode" :card="card" :highlight="highlight" />
    </div>
  </div>
</template>

<style scoped>
.pa-color {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-color__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 10px var(--pa-gutter);
}

.pa-color__block {
  width: min(50vw, 210px);
  height: min(50vw, 210px);
  border-radius: var(--pa-r-xl);
  box-shadow: 0 14px 34px rgba(120, 90, 60, 0.24);
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring), width 0.2s, height 0.2s;
  flex-shrink: 0;
}
.pa-color__block.is-compact {
  width: min(32vw, 130px);
  height: min(32vw, 130px);
}
.pa-color__block:active {
  transform: scale(0.93);
}

.pa-color__mix-lab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
  padding: 6px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  transition: transform 0.2s var(--pa-ease-spring);
}
.pa-color__mix-lab:active {
  transform: scale(0.95);
}
.pa-color__dot {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid rgba(0, 0, 0, 0.14);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 900;
  color: #fff;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
}
.pa-color__plus {
  font-size: 16px;
  font-weight: 900;
  color: var(--pa-ink-muted);
}
.pa-color__mix-tip {
  font-size: 15px;
  font-weight: 800;
  color: var(--pa-accent-deep);
}

.pa-color__examples {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.pa-color__example {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 17px;
  font-weight: 800;
  color: var(--pa-ink);
  background: var(--pa-surface-glass);
  padding: 6px 14px;
  border-radius: var(--pa-r-pill);
  box-shadow: var(--pa-shadow-sm);
  min-height: 44px;
  transition: transform var(--pa-dur-fast), color var(--pa-dur-fast);
}
.pa-color__example:active {
  transform: scale(0.94);
}
.pa-color__example.is-speaking {
  color: var(--pa-accent-deep);
  transform: scale(1.06);
}

.pa-color__ex-emoji {
  font-size: 24px;
  line-height: 1;
}

.pa-color__quiz {
  width: 100%;
  max-width: 380px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-color__quiz-q {
  font-size: 18px;
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-color__quiz-opts {
  display: flex;
  gap: 10px;
  justify-content: center;
  width: 100%;
}

.pa-color__quiz-opt {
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
.pa-color__quiz-opt.is-right {
  background: var(--pa-green-soft);
  box-shadow: 0 0 0 3px var(--pa-green);
}
.pa-color__quiz-opt.is-wrong {
  animation: paColorJelly 0.34s var(--pa-ease-in-out);
}
@keyframes paColorJelly {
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

.pa-color__quiz-img {
  width: 52px;
  height: 52px;
  object-fit: contain;
}
.pa-color__quiz-emoji {
  font-size: 40px;
  line-height: 1;
}
.pa-color__quiz-zh {
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-color__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.pa-color__mode-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

.pa-color__quiz-toggle {
  min-height: 44px;
  padding: 8px 16px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
  font-size: 15px;
  font-weight: 800;
}
.pa-color__quiz-toggle.is-on {
  background: var(--pa-surface-pill);
  color: var(--pa-ink);
}

.pa-color__next {
  min-height: 44px;
  padding: 8px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 15px;
  font-weight: 900;
  box-shadow: var(--pa-shadow-accent);
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-color__visual {
    gap: 6px;
    padding: 6px var(--pa-gutter);
    overflow-y: auto;
    justify-content: safe center;
  }
  .pa-color__block {
    width: min(26vh, 118px);
    height: min(26vh, 118px);
  }
  .pa-color__block.is-compact {
    width: min(22vh, 92px);
    height: min(22vh, 92px);
  }
  .pa-color__mix-lab {
    min-height: 36px;
    padding: 4px 12px;
  }
  .pa-color__example {
    min-height: 36px;
    padding: 4px 10px;
    font-size: 14px;
  }
  .pa-color__content {
    padding: 2px var(--pa-gutter) 6px;
    gap: 4px;
  }
}
</style>
