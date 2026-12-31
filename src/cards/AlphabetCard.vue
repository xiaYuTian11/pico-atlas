<script setup lang="ts">
/**
 * ABC 乐园字母卡 —— 优先自然拼读音（避免 3–5 岁与汉语拼音字母名混淆），复用代表词主图。
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { getCard } from '@/content';
import { audioAlphabet, audioAlphabetPhonics, audioEn } from '@/content/media';
import { alive, newSession, playSfx, speak } from '@/audio/engine';
import CardImage from './parts/CardImage.vue';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ completeCard: [cardId: string] }>();

const letter = computed(() => (props.card.letter ?? 'A').toUpperCase());
const lower = computed(() => letter.value.toLowerCase());
const refCard = computed(() => (props.card.refCardId ? getCard(props.card.refCardId) : undefined));
const refImageId = computed(() => props.card.refCardId ?? props.card.id);
const caseMode = ref<'both' | 'upper' | 'lower'>('both');
const bouncing = ref(false);
let bounceTimer: ReturnType<typeof setTimeout> | null = null;

const displayLetter = computed(() => {
  if (caseMode.value === 'upper') return letter.value;
  if (caseMode.value === 'lower') return lower.value;
  return `${letter.value}${lower.value}`;
});

function pulseBounce(): void {
  bouncing.value = false;
  requestAnimationFrame(() => {
    bouncing.value = true;
  });
  if (bounceTimer) clearTimeout(bounceTimer);
  bounceTimer = setTimeout(() => {
    bouncing.value = false;
  }, 560);
}

function cycleCase(): void {
  playSfx('soft');
  caseMode.value = caseMode.value === 'both' ? 'upper' : caseMode.value === 'upper' ? 'lower' : 'both';
}

async function playPhonics(): Promise<void> {
  pulseBounce();
  playSfx('pop');
  const t = newSession();
  const ok = await speak({
    url: audioAlphabetPhonics(letter.value),
    text: props.card.phonicsText ?? `${letter.value}, ${props.card.en ?? ''}`,
    lang: 'en',
    ticket: t,
    rateKey: 'object',
    timeoutMs: 5000,
  });
  if (!ok || !alive(t)) return;
  emit('completeCard', props.card.id);
}

async function playLetterName(): Promise<void> {
  pulseBounce();
  playSfx('chime');
  const t = newSession();
  const ok = await speak({
    url: audioAlphabet(letter.value),
    text: letter.value,
    lang: 'en',
    ticket: t,
    rateKey: 'object',
    timeoutMs: 3200,
  });
  if (!ok || !alive(t)) return;
  emit('completeCard', props.card.id);
}

async function playRefWord(): Promise<void> {
  pulseBounce();
  playSfx(refCard.value?.sound ?? 'pop');
  const t = newSession();
  const ok = await speak({
    url: audioEn(refImageId.value),
    text: props.card.en ?? '',
    lang: 'en',
    ticket: t,
    rateKey: 'object',
    timeoutMs: 3600,
  });
  if (!ok || !alive(t)) return;
  emit('completeCard', props.card.id);
}

watch(
  () => props.card.id,
  () => {
    caseMode.value = 'both';
    bouncing.value = false;
    if (bounceTimer) {
      clearTimeout(bounceTimer);
      bounceTimer = null;
    }
  },
);

onUnmounted(() => {
  if (bounceTimer) clearTimeout(bounceTimer);
});
</script>

<template>
  <div class="pa-alpha">
    <div class="pa-alpha__top">
      <button type="button" class="pa-alpha__chip" @click.stop="cycleCase">
        {{ caseMode === 'both' ? 'Aa' : caseMode === 'upper' ? 'AA' : 'aa' }}
      </button>
      <button type="button" class="pa-alpha__chip pa-alpha__chip--name" @click.stop="playLetterName">
        🔊 字母名 {{ letter }}
      </button>
    </div>

    <button
      type="button"
      class="pa-alpha__letter-box"
      :class="{ 'is-bounce': bouncing }"
      :aria-label="`${letter}，点一下听发音`"
      @click.stop="playPhonics"
    >
      <span class="pa-alpha__glyph">{{ displayLetter }}</span>
      <span v-if="card.phonics" class="pa-alpha__phonics">🎵 {{ card.phonics }}</span>
    </button>

    <button
      type="button"
      class="pa-alpha__word-visual"
      :aria-label="`${card.en}，点一下听代表词`"
      @click.stop="playRefWord"
    >
      <CardImage :card-id="refImageId" :emoji="card.emoji" :alt="card.zh" size="small" />
    </button>

    <div class="pa-alpha__text">
      <CardText :card="card" :highlight="highlight" hide-zh />
    </div>
  </div>
</template>

<style scoped>
.pa-alpha {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 6px var(--pa-gutter) 14px;
  gap: clamp(6px, 1.4vh, 12px);
}

.pa-alpha__top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.pa-alpha__chip {
  min-height: 44px;
  padding: 6px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-paper);
  border: 2px solid var(--pa-line-strong);
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-ink);
  box-shadow: var(--pa-shadow-sm);
}

.pa-alpha__chip--name {
  background: var(--pa-pal-sky);
  border-color: var(--pa-blue);
  color: var(--pa-blue);
}

.pa-alpha__letter-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: min(72vw, 280px);
  min-height: clamp(120px, 23vh, 180px);
  padding: 12px 20px 14px;
  border-radius: var(--pa-r-xl);
  background: var(--pa-paper);
  box-shadow: 0 10px 26px rgba(100, 80, 50, 0.14);
}

.pa-alpha__letter-box.is-bounce {
  animation: paAlphaPop 0.52s var(--pa-ease-spring);
}

@keyframes paAlphaPop {
  0% {
    transform: scale(1);
  }
  35% {
    transform: scale(1.08) rotate(-2deg);
  }
  70% {
    transform: scale(0.96) rotate(2deg);
  }
  100% {
    transform: scale(1);
  }
}

.pa-alpha__glyph {
  font-size: clamp(68px, 16vw, 118px);
  font-weight: 900;
  line-height: 1.18;
  padding-bottom: 2px;
  color: var(--pa-accent);
  letter-spacing: 2px;
}

.pa-alpha__phonics {
  font-size: 18px;
  font-weight: 800;
  color: var(--pa-blue);
  background: var(--pa-pal-sky);
  padding: 3px 12px;
  border-radius: var(--pa-r-pill);
}

.pa-alpha__word-visual {
  flex: 1 1 auto;
  min-height: 88px;
  max-height: 180px;
  width: min(52vw, 190px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
}

.pa-alpha__text {
  flex: 0 0 auto;
  width: 100%;
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-alpha {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto 1fr auto;
    align-items: center;
    justify-items: center;
    gap: 6px 16px;
    padding: 4px var(--pa-gutter) 8px;
  }
  .pa-alpha__top {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  .pa-alpha__letter-box {
    grid-column: 1;
    grid-row: 2 / 4;
    width: 100%;
    max-width: 280px;
    min-height: 120px;
  }
  .pa-alpha__word-visual {
    grid-column: 2;
    grid-row: 2;
    width: 100%;
    max-height: 140px;
  }
  .pa-alpha__text {
    grid-column: 2;
    grid-row: 3;
  }
}
</style>
