<script setup lang="ts">
/**
 * 对比卡 —— 左右双格，直观视觉差 + 点读 + 真正交替考察 A/B 的对比小检验。
 */
import type { Card } from '@/content/types';
import { computed, ref, watch } from 'vue';
import { awardStar } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const sideVisual = computed(() => {
  const id = props.card.id;
  if (id.includes('big-small')) return { aClass: 'is-big', bClass: 'is-small', extraA: '', extraB: '' };
  if (id.includes('long-short')) return { aClass: 'is-long', bClass: 'is-short', extraA: '', extraB: '' };
  if (id.includes('up-down')) return { aClass: 'is-up', bClass: 'is-down', extraA: '⬆️', extraB: '⬇️' };
  if (id.includes('hot-cold')) return { aClass: 'is-hot', bClass: 'is-cold', extraA: '♨️', extraB: '❄️' };
  if (id.includes('fast-slow')) return { aClass: 'is-fast', bClass: 'is-slow', extraA: '💨', extraB: '🐌' };
  if (id.includes('day-night')) return { aClass: 'is-day', bClass: 'is-night', extraA: '', extraB: '' };
  if (id.includes('open-close')) return { aClass: 'is-open', bClass: 'is-close', extraA: '📖', extraB: '📕' };
  if (id.includes('many-few')) return { aClass: 'is-many', bClass: 'is-few', extraA: '⭐⭐⭐⭐⭐', extraB: '⭐' };
  return { aClass: 'is-happy', bClass: 'is-sad', extraA: '', extraB: '' };
});

const words = computed(() => {
  const parts = props.card.zh.split('与').map((s) => s.trim());
  return {
    a: parts[0] || props.card.pairA?.zh || '左',
    b: parts[1] || props.card.pairB?.zh || '右',
  };
});

const quizTarget = ref<'A' | 'B' | null>(null);
const quizWin = ref(false);
const wrongSide = ref<'A' | 'B' | null>(null);
const quizActive = computed(() => quizTarget.value !== null && !quizWin.value);

watch(
  () => props.card.id,
  () => {
    quizTarget.value = null;
    quizWin.value = false;
    wrongSide.value = null;
  },
);

function startQuiz(): void {
  quizWin.value = false;
  wrongSide.value = null;
  if (quizTarget.value === 'A') quizTarget.value = 'B';
  else if (quizTarget.value === 'B') quizTarget.value = 'A';
  else quizTarget.value = Math.random() < 0.5 ? 'A' : 'B';
  const targetWord = quizTarget.value === 'A' ? words.value.a : words.value.b;
  playSfx('pop');
  const t = newSession();
  void speak({ url: undefined, text: `点一点，哪边是${targetWord}？`, lang: 'zh', ticket: t, rateKey: 'object' });
}

function tapSide(side: 'A' | 'B'): void {
  const item = side === 'A' ? props.card.pairA : props.card.pairB;
  const word = side === 'A' ? words.value.a : words.value.b;
  if (quizTarget.value && !quizWin.value) {
    if (side === quizTarget.value) {
      quizWin.value = true;
      const reward = awardStar(1, props.card.id);
      emit('completeCard', props.card.id);
      triggerCelebration({
        kind: reward.newSticker ? 'sticker' : 'star',
        text: `答对啦，这就是${word}！`,
        emoji: item?.emoji,
        starsAdded: reward.starsAdded,
        sticker: reward.newSticker,
      });
      void playPraise({ text: `对啦，这就是${word}！` });
    } else {
      wrongSide.value = side;
      setTimeout(() => {
        if (wrongSide.value === side) wrongSide.value = null;
      }, 360);
      const targetWord = quizTarget.value === 'A' ? words.value.a : words.value.b;
      void playEncourageRetry(`再看看两边的图案，哪个才是${targetWord}呀？`);
    }
    return;
  }
  playSfx('pop');
  const t = newSession();
  void speak({
    url: undefined,
    text: `${item?.zh ?? ''}，${word}`,
    lang: 'zh',
    ticket: t,
    rateKey: 'object',
  });
}
</script>

<template>
  <div class="pa-opp">
    <div class="pa-opp__visual">
      <button
        type="button"
        class="pa-opp__side"
        :class="[
          sideVisual.aClass,
          { 'is-win': quizWin && quizTarget === 'A', 'is-wrong': wrongSide === 'A' },
        ]"
        :aria-label="card.pairA?.zh"
        @click.stop="tapSide('A')"
      >
        <span v-if="sideVisual.extraA && sideVisual.aClass === 'is-many'" class="pa-opp__many">{{ sideVisual.extraA }}</span>
        <span v-else class="pa-opp__emoji">{{ card.pairA?.emoji }}<sup v-if="sideVisual.extraA">{{ sideVisual.extraA }}</sup></span>
        <span class="pa-opp__label">{{ quizActive ? '？' : card.pairA?.zh }}</span>
        <span v-if="!quizActive" class="pa-opp__tag">{{ words.a }}</span>
      </button>

      <div class="pa-opp__vs" aria-hidden="true">·</div>

      <button
        type="button"
        class="pa-opp__side"
        :class="[
          sideVisual.bClass,
          { 'is-win': quizWin && quizTarget === 'B', 'is-wrong': wrongSide === 'B' },
        ]"
        :aria-label="card.pairB?.zh"
        @click.stop="tapSide('B')"
      >
        <span v-if="sideVisual.extraB && sideVisual.bClass === 'is-few'" class="pa-opp__many">{{ sideVisual.extraB }}</span>
        <span v-else class="pa-opp__emoji">{{ card.pairB?.emoji }}<sup v-if="sideVisual.extraB">{{ sideVisual.extraB }}</sup></span>
        <span class="pa-opp__label">{{ quizActive ? '？' : card.pairB?.zh }}</span>
        <span v-if="!quizActive" class="pa-opp__tag">{{ words.b }}</span>
      </button>
    </div>

    <div class="pa-opp__side-panel">
      <div class="pa-opp__quiz-bar">
        <button type="button" class="pa-opp__quiz-btn" @click.stop="startQuiz">
          {{
            quizWin
              ? `答对啦，是${quizTarget === 'A' ? words.a : words.b}！换一边再考`
              : quizTarget
                ? `请点出：${quizTarget === 'A' ? words.a : words.b}`
                : '🎯 考考你：点一点'
          }}
        </button>
        <button v-if="quizWin" type="button" class="pa-opp__next-btn" @click.stop="emit('nextCard')">
          下一关 →
        </button>
      </div>

      <div class="pa-opp__content">
        <CardText :card="card" :highlight="highlight" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-opp {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-opp__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  padding: 12px var(--pa-gutter);
}

.pa-opp__side {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 10px;
  border-radius: var(--pa-r-lg);
  min-width: 42%;
  min-height: 110px;
  justify-content: center;
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
}
.pa-opp__side:active {
  transform: scale(0.93);
}
.pa-opp__side.is-win {
  background: var(--pa-green-soft);
  box-shadow: 0 0 0 3px var(--pa-green);
}
.pa-opp__side.is-wrong {
  animation: paOppJelly 0.34s var(--pa-ease-in-out);
}
@keyframes paOppJelly {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-7px);
  }
  75% {
    transform: translateX(7px);
  }
}

.pa-opp__side.is-big .pa-opp__emoji {
  font-size: clamp(58px, 17vw, 96px);
}
.pa-opp__side.is-small .pa-opp__emoji {
  font-size: clamp(28px, 8vw, 42px);
}
.pa-opp__side.is-long .pa-opp__emoji {
  transform: scaleX(1.45);
}
.pa-opp__side.is-short .pa-opp__emoji {
  transform: scaleX(0.7);
}
.pa-opp__side.is-up .pa-opp__emoji {
  transform: translateY(-18px);
}
.pa-opp__side.is-down .pa-opp__emoji {
  transform: translateY(18px);
}
.pa-opp__side.is-hot {
  background: rgba(255, 130, 80, 0.14);
}
.pa-opp__side.is-cold {
  background: rgba(90, 170, 245, 0.16);
}
.pa-opp__side.is-fast .pa-opp__emoji {
  animation: paFastShake 0.7s ease-in-out infinite;
}
.pa-opp__side.is-slow .pa-opp__emoji {
  animation: paSlowSway 3.2s ease-in-out infinite;
}
.pa-opp__side.is-day {
  background: rgba(255, 224, 130, 0.28);
}
.pa-opp__side.is-night {
  background: rgba(35, 45, 78, 0.2);
}

.pa-opp__many {
  font-size: 24px;
  line-height: 1.3;
  letter-spacing: 2px;
  text-align: center;
}

.pa-opp__emoji sup {
  font-size: 20px;
  margin-left: 2px;
}

@keyframes paFastShake {
  0%,
  100% {
    transform: translateX(0);
  }
  50% {
    transform: translateX(8px);
  }
}

@keyframes paSlowSway {
  0%,
  100% {
    transform: translateX(-3px);
  }
  50% {
    transform: translateX(3px);
  }
}

.pa-opp__quiz-bar {
  flex: 0 0 auto;
  display: flex;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 2px var(--pa-gutter);
}

.pa-opp__quiz-btn {
  min-height: 46px;
  padding: 8px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
  font-size: 16px;
  font-weight: 800;
}

.pa-opp__next-btn {
  min-height: 46px;
  padding: 8px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 16px;
  font-weight: 900;
  box-shadow: var(--pa-shadow-accent);
}

.pa-opp__emoji {
  font-size: clamp(48px, 15vw, 88px);
  line-height: 1;
  filter: drop-shadow(0 6px 16px rgba(120, 90, 60, 0.2));
  transition: transform var(--pa-dur-base) var(--pa-ease-spring);
}

.pa-opp__label {
  font-size: clamp(18px, 5vw, 24px);
  font-weight: 800;
  color: var(--pa-ink);
  letter-spacing: 1px;
}

.pa-opp__tag {
  font-size: clamp(20px, 6vw, 28px);
  font-weight: 900;
  color: var(--pa-accent-deep);
  letter-spacing: 2px;
  line-height: 1.1;
}

.pa-opp__vs {
  font-size: 28px;
  font-weight: 900;
  color: var(--pa-ink-faint);
  flex-shrink: 0;
}

.pa-opp__side-panel {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.pa-opp__content {
  flex: 0 0 auto;
  width: 100%;
  padding: 2px var(--pa-gutter) 14px;
}
</style>
