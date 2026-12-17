<script setup lang="ts">
/**
 * 识物卡 —— 大图 + 文本槽 + 点图趣味微动效粒子（动物冒音符、水果/物品冒星光、交通轻晃冲刺）。
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import CardImage from './parts/CardImage.vue';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();

const hopping = ref(false);
let hopTimer: ReturnType<typeof setTimeout> | null = null;

const burstGlyph = computed(() => {
  if (props.card.section === 'animals') return '🎵';
  if (props.card.section === 'vehicle') return '💨';
  if (props.card.section === 'fruits' || props.card.section === 'food') return '✨';
  return '🌟';
});

function onVisualTap(): void {
  hopping.value = false;
  requestAnimationFrame(() => {
    hopping.value = true;
  });
  if (hopTimer) clearTimeout(hopTimer);
  hopTimer = setTimeout(() => {
    hopping.value = false;
  }, 650);
}

watch(
  () => props.card.id,
  () => {
    hopping.value = false;
    if (hopTimer) {
      clearTimeout(hopTimer);
      hopTimer = null;
    }
  },
);

onUnmounted(() => {
  if (hopTimer) clearTimeout(hopTimer);
});
</script>

<template>
  <div class="pa-object">
    <div class="pa-object__visual" :class="{ 'is-hopping': hopping }" @click="onVisualTap">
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
