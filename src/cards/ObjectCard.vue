<script setup lang="ts">
/**
 * 识物卡 —— 大图 + 文本槽 + 点图趣味微动效粒子 + 动作卡专属动效 + 英文二击彩蛋气泡。
 * 音频统一由 StageShell 协调，本组件只管视觉惊喜，杜绝双通道抢音。
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { state } from '@/state/store';
import CardImage from './parts/CardImage.vue';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();

const hopping = ref(false);
const tapCount = ref(0);
let lastTapAt = 0;
const showBubble = ref(false);
let hopTimer: ReturnType<typeof setTimeout> | null = null;
let bubbleTimer: ReturnType<typeof setTimeout> | null = null;

const burstGlyph = computed(() => {
  if (props.card.section === 'animals') return '🎵';
  if (props.card.section === 'vehicle') return '💨';
  if (props.card.section === 'actions') return '⚡';
  if (props.card.section === 'phrases') return '💬';
  if (props.card.section === 'fruits' || props.card.section === 'food') return '✨';
  return '🌟';
});

const motionClass = computed(() => {
  if (!hopping.value) return '';
  const k = props.card.actionKind;
  if (k === 'jump') return 'is-hopping is-jump';
  if (k === 'spin') return 'is-hopping is-spin';
  if (k === 'wave' || k === 'clap') return 'is-hopping is-wave';
  if (k === 'sleep') return 'is-hopping is-sleep';
  return 'is-hopping';
});

const bubbleText = computed(() => {
  if (state.ageBand === 'L3' && props.card.levels?.L3?.sentence_en) {
    return props.card.levels.L3.sentence_en;
  }
  return props.card.levels?.L2?.sentence_en || props.card.en || '';
});

function onVisualTap(): void {
  const now = Date.now();
  const isSecondTap = now - lastTapAt < 5500 && tapCount.value % 2 === 1;
  lastTapAt = now;
  tapCount.value = isSecondTap ? tapCount.value + 1 : 1;

  hopping.value = false;
  requestAnimationFrame(() => {
    hopping.value = true;
  });
  if (hopTimer) clearTimeout(hopTimer);
  hopTimer = setTimeout(() => {
    hopping.value = false;
  }, 650);

  // 有声模式由 StageShell 的 highlight 单源驱动气泡，避免第 3 次点击播中文却弹英文；
  // 静音模式下按相同时间窗与偶次规则自驱显示英文彩蛋气泡。
  if (state.prefs.playMode === 'quiet_mute' && isSecondTap && bubbleText.value) {
    showBubble.value = true;
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      showBubble.value = false;
    }, 2400);
  }
}

watch(
  () => props.highlight,
  (hl) => {
    if ((hl === 'en' || hl === 'sentenceEn') && bubbleText.value) {
      showBubble.value = true;
      if (bubbleTimer) clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => {
        showBubble.value = false;
      }, 2400);
    }
  },
);

watch(
  () => props.card.id,
  () => {
    hopping.value = false;
    tapCount.value = 0;
    lastTapAt = 0;
    showBubble.value = false;
    if (hopTimer) {
      clearTimeout(hopTimer);
      hopTimer = null;
    }
    if (bubbleTimer) {
      clearTimeout(bubbleTimer);
      bubbleTimer = null;
    }
  },
);

onUnmounted(() => {
  if (hopTimer) clearTimeout(hopTimer);
  if (bubbleTimer) clearTimeout(bubbleTimer);
});
</script>

<template>
  <div class="pa-object">
    <div class="pa-object__visual" :class="motionClass" @click="onVisualTap">
      <div v-if="showBubble" class="pa-object__bubble" aria-hidden="true">
        <span>✨ {{ bubbleText }}</span>
      </div>
      <CardImage :card-id="card.id" :emoji="card.emoji" :alt="card.zh" />
      <div v-if="hopping" class="pa-object__burst" aria-hidden="true">
        <span class="pa-object__p pa-object__p--1">{{ burstGlyph }}</span>
        <span class="pa-object__p pa-object__p--2">{{ burstGlyph }}</span>
        <span class="pa-object__p pa-object__p--3">{{ burstGlyph }}</span>
      </div>
    </div>
    <div class="pa-object__content">
      <CardText :card="card" :highlight="highlight" />
    </div>
  </div>
</template>

<style scoped>
.pa-object {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.pa-object__visual {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px var(--pa-gutter);
}
.pa-object__visual.is-hopping :deep(.pa-hero) {
  animation: paObjBounce 0.56s var(--pa-ease-spring);
}
.pa-object__visual.is-jump :deep(.pa-hero) {
  animation: paObjJump 0.58s var(--pa-ease-spring);
}
.pa-object__visual.is-spin :deep(.pa-hero) {
  animation: paObjSpin 0.6s ease-in-out;
}
.pa-object__visual.is-wave :deep(.pa-hero) {
  animation: paObjWave 0.58s ease-in-out;
}
.pa-object__visual.is-sleep :deep(.pa-hero) {
  animation: paObjSleep 0.64s ease-in-out;
}

.pa-object__bubble {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 4;
  max-width: 90%;
  padding: 6px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-blue);
  color: #fff;
  font-size: 16px;
  font-weight: 800;
  box-shadow: 0 6px 16px rgba(40, 80, 140, 0.25);
  pointer-events: none;
  animation: paBubbleIn 0.28s var(--pa-ease-spring);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

@keyframes paBubbleIn {
  0% {
    opacity: 0;
    transform: translate(-50%, 8px) scale(0.85);
  }
  100% {
    opacity: 1;
    transform: translate(-50%, 0) scale(1);
  }
}

@keyframes paObjJump {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  35% {
    transform: translateY(-22px) scale(1.06);
  }
  65% {
    transform: translateY(4px) scale(0.96);
  }
}
@keyframes paObjSpin {
  0% {
    transform: rotate(0deg) scale(1);
  }
  50% {
    transform: rotate(18deg) scale(1.06);
  }
  100% {
    transform: rotate(0deg) scale(1);
  }
}
@keyframes paObjWave {
  0%,
  100% {
    transform: rotate(0deg);
  }
  25% {
    transform: rotate(-10deg);
  }
  55% {
    transform: rotate(10deg);
  }
  80% {
    transform: rotate(-5deg);
  }
}
@keyframes paObjSleep {
  0%,
  100% {
    transform: scale(1) rotate(0deg);
    opacity: 1;
  }
  50% {
    transform: scale(0.94) rotate(-4deg);
    opacity: 0.88;
  }
}
@keyframes paObjBounce {
  0% {
    transform: scale(1) rotate(0deg);
  }
  30% {
    transform: scale(1.07) rotate(-2deg);
  }
  65% {
    transform: scale(0.97) rotate(2deg);
  }
  100% {
    transform: scale(1) rotate(0deg);
  }
}

.pa-object__burst {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.pa-object__p {
  position: absolute;
  font-size: 24px;
  animation: paBurstFly 0.62s ease-out forwards;
}
.pa-object__p--1 {
  left: 22%;
  top: 24%;
}
.pa-object__p--2 {
  right: 20%;
  top: 20%;
  animation-delay: 60ms;
}
.pa-object__p--3 {
  left: 52%;
  top: 12%;
  animation-delay: 110ms;
}

@keyframes paBurstFly {
  0% {
    opacity: 0;
    transform: translateY(10px) scale(0.6);
  }
  40% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translateY(-22px) scale(1.25);
  }
}

.pa-object__content {
  flex: 0 0 auto;
  padding: 4px var(--pa-gutter) 18px;
}
</style>
