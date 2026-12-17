<script setup lang="ts">
/**
 * 全局庆祝浮层 —— 轻量彩色撒花 + 夸奖胶囊 + 新贴纸欢呼卡。
 *
 * star / big 类型全透明 pointer-events: none，不拦截孩子继续翻页或点击；
 * 解锁新贴纸时展示可点击收起（且 3.4 秒自动隐去）的新贴纸卡片。
 */
import { onUnmounted, ref, watch } from 'vue';
import { celebrationEvent, clearCelebration } from '@/state/runtime';
import { playPraise } from '@/audio/praise';

const visible = ref(false);
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let stickerVoiceTimer: ReturnType<typeof setTimeout> | null = null;

const CONFETTI = [
  { left: '10%', color: '#f5904a', delay: '0ms', rot: '18deg' },
  { left: '18%', color: '#3f9b5f', delay: '60ms', rot: '-25deg' },
  { left: '26%', color: '#2f6fc4', delay: '120ms', rot: '35deg' },
  { left: '34%', color: '#ffd666', delay: '40ms', rot: '-15deg' },
  { left: '42%', color: '#e0433f', delay: '90ms', rot: '28deg' },
  { left: '50%', color: '#a87fd4', delay: '20ms', rot: '-32deg' },
  { left: '58%', color: '#f5904a', delay: '110ms', rot: '22deg' },
  { left: '66%', color: '#3f9b5f', delay: '50ms', rot: '-18deg' },
  { left: '74%', color: '#2f6fc4', delay: '140ms', rot: '40deg' },
  { left: '82%', color: '#ffd666', delay: '70ms', rot: '-28deg' },
  { left: '90%', color: '#e0433f', delay: '100ms', rot: '16deg' },
  { left: '22%', color: '#a87fd4', delay: '160ms', rot: '-40deg' },
];

function clearTimers(): void {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (stickerVoiceTimer) {
    clearTimeout(stickerVoiceTimer);
    stickerVoiceTimer = null;
  }
}

watch(celebrationEvent, (ev) => {
  clearTimers();
  if (!ev) {
    visible.value = false;
    return;
  }
  visible.value = true;
  const dur = ev.sticker ? 3600 : 1900;
  if (ev.sticker) {
    stickerVoiceTimer = setTimeout(() => {
      void playPraise({ kind: 'sticker' });
    }, 1100);
  }
  hideTimer = setTimeout(() => {
    visible.value = false;
    clearCelebration(ev.id);
  }, dur);
});

function dismiss(): void {
  clearTimers();
  visible.value = false;
  clearCelebration();
}

onUnmounted(clearTimers);
</script>

<template>
  <Transition name="pa-cel-fade">
    <div
      v-if="visible && celebrationEvent"
      class="pa-cel"
      :class="{ 'has-sticker': !!celebrationEvent.sticker }"
      aria-live="polite"
    >
      <!-- 五彩纸屑（纯视觉，不挡点击） -->
      <div class="pa-cel__confetti" aria-hidden="true">
        <span
          v-for="(p, i) in CONFETTI"
          :key="i"
          class="pa-cel__piece"
          :style="{
            left: p.left,
            background: p.color,
            animationDelay: p.delay,
            '--rot': p.rot,
          }"
        />
      </div>

      <!-- 解锁新贴纸专属欢呼卡 -->
      <button
        v-if="celebrationEvent.sticker"
        type="button"
        class="pa-cel__sticker-card"
        @click.stop="dismiss"
      >
        <div class="pa-cel__sticker-tag">🎉 解锁新贴纸啦！</div>
        <div class="pa-cel__sticker-emoji">{{ celebrationEvent.sticker.emoji }}</div>
        <div class="pa-cel__sticker-name">{{ celebrationEvent.sticker.zh }}</div>
        <div class="pa-cel__sticker-sub">已收进首页「贴纸屋」（点一下收起）</div>
      </button>

      <!-- 常规星星夸奖条 -->
      <div v-else class="pa-cel__pill">
        <span class="pa-cel__emoji">{{ celebrationEvent.emoji || '🌟' }}</span>
        <span class="pa-cel__text">{{ celebrationEvent.text }}</span>
        <span v-if="celebrationEvent.starsAdded" class="pa-cel__star">+{{ celebrationEvent.starsAdded }} ⭐</span>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.pa-cel {
  position: fixed;
  inset: 0;
  z-index: 8600;
  pointer-events: none;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: calc(74px + env(safe-area-inset-top));
}

.pa-cel.has-sticker {
  align-items: center;
  padding-top: 0;
}

.pa-cel__confetti {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.pa-cel__piece {
  position: absolute;
  top: -12px;
  width: 11px;
  height: 16px;
  border-radius: 3px;
  animation: paConfettiFall 1.6s cubic-bezier(0.2, 0.8, 0.3, 1) forwards;
}

@keyframes paConfettiFall {
  0% {
    transform: translateY(0) rotate(0deg) scale(1);
    opacity: 1;
  }
  80% {
    opacity: 1;
  }
  100% {
    transform: translateY(72vh) rotate(calc(var(--rot, 20deg) * 10)) scale(0.7);
    opacity: 0;
  }
}

.pa-cel__pill {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-bg-elevated);
  border: 2px solid var(--pa-accent);
  box-shadow: 0 10px 28px rgba(245, 144, 74, 0.32);
  max-width: 88vw;
  animation: paCelPop 0.36s var(--pa-ease-spring);
}

.pa-cel__emoji {
  font-size: 24px;
  line-height: 1;
}

.pa-cel__text {
  font-size: 16px;
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-cel__star {
  font-size: 15px;
  font-weight: 900;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 2px 8px;
  border-radius: var(--pa-r-pill);
}

.pa-cel__sticker-card {
  position: relative;
  z-index: 2;
  pointer-events: auto;
  background: var(--pa-bg-elevated);
  border: 3px solid var(--pa-accent);
  border-radius: var(--pa-r-xl);
  padding: 22px 26px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.28);
  animation: paCelPop 0.42s var(--pa-ease-spring);
  max-width: 84vw;
}

.pa-cel__sticker-tag {
  font-size: 15px;
  font-weight: 900;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 4px 12px;
  border-radius: var(--pa-r-pill);
}

.pa-cel__sticker-emoji {
  font-size: 72px;
  line-height: 1.1;
}

.pa-cel__sticker-name {
  font-size: 22px;
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-cel__sticker-sub {
  font-size: 13px;
  font-weight: 700;
  color: var(--pa-ink-muted);
}

@keyframes paCelPop {
  0% {
    opacity: 0;
    transform: translateY(-10px) scale(0.84);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.pa-cel-fade-enter-active,
.pa-cel-fade-leave-active {
  transition: opacity 0.25s ease;
}
.pa-cel-fade-enter-from,
.pa-cel-fade-leave-to {
  opacity: 0;
}
</style>
