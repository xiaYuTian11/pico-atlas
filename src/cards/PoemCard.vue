<script setup lang="ts">
/**
 * 古诗卡 —— 全诗 4 句完整呈现，逐句点读 + 卡拉OK高亮。
 *
 * 所有年龄档都把整首读完（旧版 L1 只读前两句，孩子听到一半就停）。
 * 年龄分层只影响“是否显示拼音”。
 */
import { computed } from 'vue';
import type { Card } from '@/content/types';
import { state, type PoemReadMode } from '@/state/store';
import { playSfx } from '@/audio/engine';
import CardImage from './parts/CardImage.vue';

const props = defineProps<{
  card: Card;
  highlight: string | null;
  poemLineIndex?: number | null;
}>();

const emit = defineEmits<{ replayPoem: [] }>();

const band = computed(() => state.ageBand ?? 'L1');
const lines = computed(() => props.card.lines ?? []);
const pinyinLines = computed(() => (band.value === 'L1' ? [] : (props.card.pinyinLines ?? [])));
const poemMode = computed(() => state.prefs.poemReadMode ?? 'full');

const modes = computed<Array<{ id: PoemReadMode; label: string }>>(() => {
  const list: Array<{ id: PoemReadMode; label: string }> = [
    { id: 'full', label: '整首吟诵' },
    { id: 'follow', label: '逐句跟读' },
  ];
  if (props.card.parentGuide?.explain) {
    list.push({ id: 'explain', label: '白话讲诗' });
  }
  return list;
});

function setMode(m: PoemReadMode): void {
  playSfx('soft');
  state.prefs.poemReadMode = m;
  emit('replayPoem');
}

function lineState(i: number): string {
  if (props.highlight === 'poemLine' && props.poemLineIndex === i) return 'is-speaking';
  if (props.highlight === 'poemLine') return 'is-dimmed';
  return '';
}
</script>

<template>
  <div class="pa-poem">
    <div class="pa-poem__modes" role="tablist" aria-label="诵读方式">
      <button
        v-for="m in modes"
        :key="m.id"
        type="button"
        role="tab"
        class="pa-poem__mode-btn"
        :class="{ 'is-active': poemMode === m.id }"
        :aria-selected="poemMode === m.id"
        @click.stop="setMode(m.id)"
      >
        {{ m.label }}
      </button>
    </div>

    <div class="pa-poem__visual">
      <CardImage :card-id="card.id" :emoji="card.emoji" :alt="card.zh" />
    </div>

    <div class="pa-poem__content">
      <button
        type="button"
        class="pa-poem__meta pa-hit"
        :class="{ 'is-speaking': highlight === 'poemTitle' }"
        data-part="poemTitle"
      >
        {{ card.dynasty && card.author ? `${card.dynasty} · ${card.author}` : '童谣' }}《{{ card.zh }}》
      </button>

      <div v-if="poemMode === 'explain' && card.parentGuide?.explain" class="pa-poem__explain" :class="{ 'is-speaking': highlight === 'poemExplain' }">
        {{ card.parentGuide.explain }}
      </div>

      <div v-else class="pa-poem__lines">
        <button
          v-for="(line, i) in lines"
          :key="i"
          type="button"
          class="pa-poem__line pa-hit"
          :class="[lineState(i), { 'is-seven': line.length > 6 }]"
          :data-part="`poemLine:${i}`"
          :aria-label="`第 ${i + 1} 句：${line}`"
        >
          <span class="pa-poem__text">{{ line }}</span>
          <span v-if="pinyinLines[i]" class="pa-poem__py">{{ pinyinLines[i] }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-poem {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}

.pa-poem__modes {
  position: absolute;
  top: 10px;
  right: 12px;
  z-index: 4;
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
}

.pa-poem__mode-btn {
  padding: 5px 10px;
  border-radius: var(--pa-r-pill);
  font-size: 12px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  min-height: 32px;
  transition: background var(--pa-dur-fast), color var(--pa-dur-fast);
}
.pa-poem__mode-btn.is-active {
  background: var(--pa-accent);
  color: #fff;
}

.pa-poem__explain {
  font-size: var(--pa-fs-sent);
  font-weight: 700;
  line-height: 1.55;
  color: var(--pa-ink);
  text-align: center;
  padding: 8px 14px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-glass);
  max-width: 94%;
  transition: transform var(--pa-dur-base), color var(--pa-dur-base);
}
.pa-poem__explain.is-speaking {
  color: var(--pa-accent-deep);
  transform: scale(1.02);
}

.pa-poem__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px var(--pa-gutter);
}

.pa-poem__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.pa-poem__lines {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  align-items: center;
}

.pa-poem__line {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  width: 100%;
  /* 每句 ≥44px 触控条 */
  min-height: 48px;
  padding: 3px 8px;
  border-radius: var(--pa-r-sm);
  transition:
    color var(--pa-dur-base) var(--pa-ease-out),
    transform var(--pa-dur-base) var(--pa-ease-out),
    opacity var(--pa-dur-base) var(--pa-ease-out);
}

.pa-poem__text {
  font-size: var(--pa-fs-poem);
  font-weight: 800;
  letter-spacing: 3px;
  line-height: 1.25;
  color: var(--pa-ink);
  max-width: 100%;
  text-align: center;
}

.pa-poem__line.is-seven .pa-poem__text {
  font-size: clamp(20px, 5.4vw, 28px);
  letter-spacing: 1px;
}

.pa-poem__py {
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.2px;
  color: var(--pa-ink-muted);
  line-height: 1.15;
}

/* 朗读中的那一句 */
.pa-poem__line.is-speaking .pa-poem__text {
  color: var(--pa-accent-deep);
  text-shadow: 0 0 20px rgba(245, 144, 74, 0.55);
  transform: scale(1.06);
}

/* 其余句弱化 */
.pa-poem__line.is-dimmed {
  opacity: 0.42;
}

/* L1 超出重点的句子：淡但可点 */
.pa-poem__line.is-outside-focus {
  opacity: 0.55;
}
.pa-poem__line.is-outside-focus.is-speaking {
  opacity: 1;
}

.pa-poem__meta {
  font-size: var(--pa-fs-fact);
  font-weight: 700;
  color: var(--pa-ink-muted);
  letter-spacing: 1px;
  margin-bottom: 2px;
  padding: 2px 10px;
  border-radius: var(--pa-r-pill);
  transition: color var(--pa-dur-base), transform var(--pa-dur-base);
}
.pa-poem__meta.is-speaking {
  color: var(--pa-accent-deep);
  transform: scale(1.05);
}

/* 横屏时诗句可以更大更宽 */
@media (orientation: landscape) and (min-width: 640px) {
  .pa-poem__text {
    font-size: clamp(26px, 3.4vw, 34px);
    letter-spacing: 5px;
  }
}
</style>
