<script setup lang="ts">
/**
 * 对比卡 —— 左右双格，直观视觉差 + 点读 + 对比小检验。
 * 全部 9 组反义词都有直观视觉差异（尺寸/长度/位置/冷热/快慢/明暗/表情/数量）。
 */
import type { Card } from '@/content/types';
import { computed, ref, watch } from 'vue';
import { newSession, playSfx, speak } from '@/audio/engine';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();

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

/** 考考你：随机一侧的标签（例如点一点哪个「大」/「快」） */
const words = computed(() => {
  const parts = props.card.zh.split('与').map((s) => s.trim());
  return {
    a: parts[0] || props.card.pairA?.zh || '左',
    b: parts[1] || props.card.pairB?.zh || '右',
  };
});

const quizTarget = ref<'A' | 'B' | null>(null);
const quizWin = ref(false);

watch(
  () => props.card.id,
  () => {
    quizTarget.value = null;
    quizWin.value = false;
  },
);

function startQuiz(): void {
  quizWin.value = false;
  quizTarget.value = props.card.id.length % 2 === 0 ? 'A' : 'B';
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
      playSfx('chime');
      const t = newSession();
      void speak({ url: undefined, text: `对啦，这就是${word}！`, lang: 'zh', ticket: t, rateKey: 'object' });
    } else {
      playSfx('soft');
      const t = newSession();
      const targetWord = quizTarget.value === 'A' ? words.value.a : words.value.b;
      void speak({ url: undefined, text: `再看看，哪个才是${targetWord}呀？`, lang: 'zh', ticket: t, rateKey: 'object' });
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
        class="pa-opp__side pa-hit"
        :class="[sideVisual.aClass, { 'is-win': quizWin && quizTarget === 'A' }]"
        :aria-label="card.pairA?.zh"
        @click.stop="tapSide('A')"
      >
        <span v-if="sideVisual.extraA && sideVisual.aClass === 'is-many'" class="pa-opp__many">{{ sideVisual.extraA }}</span>
        <span v-else class="pa-opp__emoji">{{ card.pairA?.emoji }}<sup v-if="sideVisual.extraA">{{ sideVisual.extraA }}</sup></span>
        <span class="pa-opp__label">{{ card.pairA?.zh }}</span>
        <span class="pa-opp__tag">{{ words.a }}</span>
      </button>

      <div class="pa-opp__vs" aria-hidden="true">·</div>

      <button
        type="button"
        class="pa-opp__side pa-hit"
        :class="[sideVisual.bClass, { 'is-win': quizWin && quizTarget === 'B' }]"
        :aria-label="card.pairB?.zh"
        @click.stop="tapSide('B')"
      >
        <span v-if="sideVisual.extraB && sideVisual.bClass === 'is-few'" class="pa-opp__many">{{ sideVisual.extraB }}</span>
        <span v-else class="pa-opp__emoji">{{ card.pairB?.emoji }}<sup v-if="sideVisual.extraB">{{ sideVisual.extraB }}</sup></span>
        <span class="pa-opp__label">{{ card.pairB?.zh }}</span>
        <span class="pa-opp__tag">{{ words.b }}</span>
      </button>
    </div>

    <div class="pa-opp__side-panel">
      <div class="pa-opp__quiz-bar">
        <button type="button" class="pa-opp__quiz-btn" @click.stop="startQuiz">
          {{
            quizWin
              ? `答对啦，是${quizTarget === 'A' ? words.a : words.b}！再考一次`
              : quizTarget
                ? `请点出：${quizTarget === 'A' ? words.a : words.b}`
                : '考考你：点一点'
          }}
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
  padding: 10px 8px;
  border-radius: var(--pa-r-lg);
  min-width: 40%;
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
}
.pa-opp__side:active {
  transform: scale(0.93);
}
.pa-opp__side.is-win {
  background: var(--pa-green-soft);
  box-shadow: 0 0 0 3px var(--pa-green);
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
  padding: 2px var(--pa-gutter);
}

.pa-opp__quiz-btn {
  min-height: 44px;
  padding: 6px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
  font-size: 18px;
  font-weight: 800;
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

.pa-opp__en {
  font-size: var(--pa-fs-fact);
  font-weight: 600;
  color: var(--pa-blue);
}

/* 大 / 小 这类单字对比标签 */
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
