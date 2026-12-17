<script setup lang="ts">
/**
 * 宝宝贴纸屋 —— 纯正向鼓励与小成就收藏墙（无惩罚、无排名）。
 */
import { computed, ref } from 'vue';
import { STARS_PER_STICKER, STICKER_CATALOG, state } from '@/state/store';
import { newSession, playSfx, speak } from '@/audio/engine';
import type { StickerInfo } from '@/state/runtime';
import PaIcon from './PaIcon.vue';

defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const activeSticker = ref<string | null>(null);

const unlockedSet = computed(() => new Set(state.rewards.stickers));
const unlockedCount = computed(() => state.rewards.stickers.length);
const totalStars = computed(() => state.rewards.stars);
const allUnlocked = computed(() => unlockedCount.value >= STICKER_CATALOG.length);
const progressToNext = computed(() => (allUnlocked.value ? STARS_PER_STICKER : totalStars.value % STARS_PER_STICKER));
const starsNeeded = computed(() => (allUnlocked.value ? 0 : STARS_PER_STICKER - progressToNext.value));

function tapSticker(st: StickerInfo, unlocked: boolean): void {
  if (!unlocked) {
    playSfx('soft');
    return;
  }
  activeSticker.value = st.id;
  setTimeout(() => {
    if (activeSticker.value === st.id) activeSticker.value = null;
  }, 600);
  playSfx('chime');
  const t = newSession();
  void speak({ url: undefined, text: st.zh, lang: 'zh', ticket: t, rateKey: 'object' });
}
</script>

<template>
  <div v-if="open" class="pa-stickers" role="dialog" aria-modal="true" aria-label="宝宝贴纸屋" @click.self="emit('close')">
    <div class="pa-stickers__sheet">
      <div class="pa-stickers__head">
        <div class="pa-stickers__title">🏅 宝宝贴纸屋</div>
        <button type="button" class="pa-stickers__close pa-hit" aria-label="关闭" @click="emit('close')">
          <PaIcon name="close" />
        </button>
      </div>

      <div class="pa-stickers__summary">
        <div class="pa-stickers__stars-row">
          <span class="pa-stickers__stars-big">⭐ {{ totalStars }}</span>
          <span class="pa-stickers__stars-sub">
            已集齐 {{ unlockedCount }} / {{ STICKER_CATALOG.length }} 枚贴纸
            <template v-if="!allUnlocked">· 再攒 {{ starsNeeded }} 颗星解锁下一枚</template>
            <template v-else>· 全部集齐太棒啦！</template>
          </span>
        </div>
        <div class="pa-stickers__bar">
          <div
            class="pa-stickers__bar-fill"
            :style="{ width: `${(progressToNext / STARS_PER_STICKER) * 100}%` }"
          />
        </div>
      </div>

      <div class="pa-stickers__grid">
        <button
          v-for="(st, idx) in STICKER_CATALOG"
          :key="st.id"
          type="button"
          class="pa-stickers__cell"
          :class="{
            'is-unlocked': unlockedSet.has(st.id),
            'is-pop': activeSticker === st.id,
          }"
          :aria-label="unlockedSet.has(st.id) ? st.zh : `未解锁贴纸，需要 ${(idx + 1) * STARS_PER_STICKER} 颗星`"
          @click="tapSticker(st, unlockedSet.has(st.id))"
        >
          <span class="pa-stickers__emoji" :class="{ 'is-locked': !unlockedSet.has(st.id) }">
            {{ st.emoji }}
          </span>
          <span class="pa-stickers__name">
            {{ unlockedSet.has(st.id) ? st.zh : `${(idx + 1) * STARS_PER_STICKER} ⭐` }}
          </span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-stickers {
  position: fixed;
  inset: 0;
  z-index: 1150;
  background: rgba(30, 26, 22, 0.56);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.pa-stickers__sheet {
  width: 100%;
  max-width: var(--pa-content-max);
  max-height: 86vh;
  background: var(--pa-bg-elevated);
  border-radius: var(--pa-r-xl) var(--pa-r-xl) 0 0;
  display: flex;
  flex-direction: column;
  padding-bottom: env(safe-area-inset-bottom);
  box-shadow: 0 -10px 40px rgba(0, 0, 0, 0.25);
}

.pa-stickers__head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px 10px;
}

.pa-stickers__title {
  font-size: 20px;
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-stickers__close {
  width: 44px;
  height: 44px;
  padding: 10px;
  color: var(--pa-ink-muted);
}

.pa-stickers__summary {
  flex: 0 0 auto;
  margin: 0 20px 12px;
  padding: 12px 14px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-accent-soft);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pa-stickers__stars-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.pa-stickers__stars-big {
  font-size: 22px;
  font-weight: 900;
  color: var(--pa-accent-deep);
}

.pa-stickers__stars-sub {
  font-size: 13px;
  font-weight: 700;
  color: var(--pa-ink-muted);
}

.pa-stickers__bar {
  height: 8px;
  border-radius: 999px;
  background: rgba(245, 144, 74, 0.2);
  overflow: hidden;
}

.pa-stickers__bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--pa-accent);
  transition: width 0.3s var(--pa-ease-out);
}

.pa-stickers__grid {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 4px 20px 24px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.pa-stickers__cell {
  min-height: 92px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-surface-muted);
  border: 2px dashed var(--pa-line-strong);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 8px 4px;
  transition: transform 0.2s var(--pa-ease-spring);
}

.pa-stickers__cell.is-unlocked {
  background: var(--pa-card);
  border-style: solid;
  border-color: var(--pa-accent);
  box-shadow: var(--pa-shadow-sm);
}

.pa-stickers__cell.is-pop {
  transform: scale(1.08);
}

.pa-stickers__emoji {
  font-size: 38px;
  line-height: 1;
}

.pa-stickers__emoji.is-locked {
  filter: grayscale(1) opacity(0.26);
}

.pa-stickers__name {
  font-size: 12px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  text-align: center;
}

.pa-stickers__cell.is-unlocked .pa-stickers__name {
  color: var(--pa-ink);
}
</style>
