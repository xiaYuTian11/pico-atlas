<script setup lang="ts">
/**
 * 故事卡 —— 连续叙事，单页一图一句。
 *
 * 终章页（page === pageCount）额外展开「四格缩略连环画」胶囊，
 * 点击任意格可跳回该页重看。
 *
 * 正文按年龄档取 text（L1 短、L2 中、L3 长），
 * 校验已保证三档都有 text，不会再回退成名词。
 */
import { computed } from 'vue';
import type { Card } from '@/content/types';
import { state } from '@/state/store';
import { storyGroup } from '@/content';
import CardImage from './parts/CardImage.vue';

const props = defineProps<{
  card: Card;
  highlight: string | null;
}>();

const emit = defineEmits<{ jumpToStoryPage: [page: number]; nextStory: [] }>();

const band = computed(() => state.ageBand ?? 'L1');
const text = computed(() => props.card.levels?.[band.value]?.text ?? props.card.zh);
const isFinal = computed(() => props.card.page === props.card.pageCount);
const group = computed(() => (props.card.storyId ? storyGroup(props.card.storyId) : []));
</script>

<template>
  <div class="pa-story">
    <div class="pa-story__badge" :class="{ 'is-speaking': highlight === 'poemTitle' }">
      {{ card.title }} · {{ card.page }} / {{ card.pageCount }}
    </div>

    <div class="pa-story__main">
      <div class="pa-story__visual">
        <CardImage :card-id="card.id" :emoji="card.emoji" :alt="card.zh" />
      </div>

      <div class="pa-story__content">
        <button
          type="button"
          class="pa-story__text pa-hit"
          :class="{ 'is-speaking': highlight === 'storyText' }"
          data-part="storyText"
        >
          {{ text }}
        </button>

        <!-- 终章：四格缩略连环画 + 再听一遍 / 下一本 -->
        <div v-if="isFinal && group.length" class="pa-story__final">
          <div class="pa-story__recap">
            <button
              v-for="p in group"
              :key="p.id"
              type="button"
              class="pa-story__recap-item pa-hit"
              :aria-label="`回到第 ${p.page} 页`"
              @click.stop="emit('jumpToStoryPage', p.page ?? 1)"
            >
              <CardImage :card-id="p.id" :emoji="p.emoji" :alt="p.zh" size="small" />
              <span class="pa-story__recap-num">{{ p.page }}</span>
            </button>
          </div>

          <div class="pa-story__actions">
            <button
              type="button"
              class="pa-story__action-btn"
              @click.stop="emit('jumpToStoryPage', 1)"
            >
              从头再听
            </button>
            <button
              type="button"
              class="pa-story__action-btn pa-story__action-btn--primary"
              @click.stop="emit('nextStory')"
            >
              下一本故事 →
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-story {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}

.pa-story__badge {
  flex: 0 0 auto;
  align-self: center;
  margin: 8px 12px 0;
  font-size: var(--pa-fs-badge);
  font-weight: 700;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-glass);
  padding: 4px 12px;
  border-radius: var(--pa-r-pill);
  white-space: nowrap;
  max-width: 92%;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color var(--pa-dur-base), transform var(--pa-dur-base);
}
.pa-story__badge.is-speaking {
  color: var(--pa-accent-deep);
}

.pa-story__main {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.pa-story__final {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.pa-story__actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}

.pa-story__action-btn {
  min-height: 44px;
  padding: 8px 16px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-btn);
  color: var(--pa-ink);
  font-size: 16px;
  font-weight: 800;
  box-shadow: var(--pa-shadow-sm);
}
.pa-story__action-btn--primary {
  background: var(--pa-accent);
  color: #fff;
  box-shadow: var(--pa-shadow-accent);
}

.pa-story__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px var(--pa-gutter) 4px;
}

.pa-story__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-story__text {
  font-size: var(--pa-fs-story);
  font-weight: 800;
  line-height: 1.45;
  letter-spacing: 0.6px;
  text-align: center;
  color: var(--pa-ink);
  max-width: 94%;
  min-height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    color var(--pa-dur-base) var(--pa-ease-out),
    transform var(--pa-dur-base) var(--pa-ease-out);
}

.pa-story__text.is-speaking {
  color: var(--pa-accent-deep);
  text-shadow: 0 0 18px rgba(245, 144, 74, 0.45);
  transform: scale(1.03);
}

/* ---------- 终章四格画卷 ---------- */
.pa-story__recap {
  display: flex;
  gap: 8px;
  justify-content: center;
  width: 100%;
}

.pa-story__recap-item {
  position: relative;
  width: 64px;
  height: 64px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  overflow: hidden;
  flex: 0 0 64px;
}

.pa-story__recap-num {
  position: absolute;
  right: 3px;
  bottom: 2px;
  font-size: 12px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-glass);
  border-radius: 4px;
  padding: 0 3px;
  line-height: 1.4;
}

@media (max-height: 760px) and (orientation: portrait) {
  .pa-story__recap-item {
    width: 54px;
    height: 54px;
    flex-basis: 54px;
  }
  .pa-story__text {
    font-size: clamp(19px, 5.2vw, 24px);
    min-height: 44px;
  }
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-story__badge {
    margin: 4px 12px 0;
  }
  .pa-story__main {
    flex-direction: row;
    align-items: center;
  }
  .pa-story__visual {
    flex: 0 0 48%;
    min-width: 0;
    height: 100%;
    padding: 8px 10px;
    overflow: hidden;
  }
  .pa-story__content {
    flex: 1 1 52%;
    max-height: 100%;
    overflow-y: auto;
    justify-content: safe center;
    padding: 8px 16px;
  }
}
</style>
