<script setup lang="ts">
/**
 * 颜色卡 —— 大面积纯色块 + 可点读具象代表物 + 混色/生活找色。
 * 点色块读颜色名，点代表物读对应实物名称。
 */
import { computed, ref } from 'vue';
import type { Card } from '@/content/types';
import { state } from '@/state/store';
import { audioZh } from '@/content/media';
import { newSession, playSfx, speak } from '@/audio/engine';
import CardText from './parts/CardText.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();

const band = computed(() => state.ageBand ?? 'L1');
const examples = computed(() => props.card.examples ?? []);
const mixTip = computed(() => {
  if (band.value === 'L1') return '';
  const map: Record<string, string> = {
    'color-orange': '红 + 黄 = 橙色！',
    'color-green': '黄 + 蓝 = 绿色！',
    'color-purple': '红 + 蓝 = 紫色！',
    'color-pink': '红 + 白 = 粉色！',
    'color-gray': '黑 + 白 = 灰色！',
  };
  return map[props.card.id] ?? '';
});
const activeEx = ref<string | null>(null);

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
</script>

<template>
  <div class="pa-color">
    <div class="pa-color__visual">
      <button
        type="button"
        class="pa-color__block"
        :style="{ background: card.colorHex }"
        :aria-label="`${card.zh}色块，点一下听发音`"
        @click.stop="tapBlock"
      />
      <div v-if="examples.length" class="pa-color__examples">
        <button
          v-for="ex in examples"
          :key="ex.zh"
          type="button"
          class="pa-color__example pa-hit"
          :class="{ 'is-speaking': activeEx === ex.zh }"
          @click.stop="tapExample(ex)"
        >
          <span class="pa-color__ex-emoji">{{ ex.emoji }}</span>
          <span class="pa-color__ex-zh">{{ ex.zh }}</span>
        </button>
      </div>
      <div v-if="mixTip" class="pa-color__mix">{{ mixTip }}</div>
    </div>

    <div class="pa-color__content">
      <CardText :card="card" :highlight="highlight" />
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
  gap: 14px;
  padding: 12px var(--pa-gutter);
}

.pa-color__block {
  width: min(56vw, 240px);
  height: min(56vw, 240px);
  border-radius: var(--pa-r-xl);
  box-shadow: 0 14px 34px rgba(120, 90, 60, 0.24);
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
  flex-shrink: 0;
}
.pa-color__block:active {
  transform: scale(0.93);
}

.pa-color__examples {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
}

.pa-color__example {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 18px;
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

.pa-color__mix {
  font-size: 18px;
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 4px 14px;
  border-radius: var(--pa-r-pill);
}

.pa-color__ex-emoji {
  font-size: 26px;
  line-height: 1;
}

.pa-color__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 16px;
}
</style>
