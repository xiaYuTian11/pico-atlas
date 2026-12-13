<script setup lang="ts">
/**
 * 20-20-20 幼儿护眼微休息弹窗。
 *
 * 到间隔时间温柔淡入：绿草远山 + 眨眼小动物 + 20 秒远眺倒计时，
 * 引导孩子把视线移到窗外远方，保护睫状肌。
 * 倒计时结束后可点「眼睛休息好啦」恢复，家长也可长按右上角 2 秒跳过。
 */
import { onUnmounted, ref, watch } from 'vue';
import { audioEyeUi } from '@/content/media';
import { newSession, playSfx, speak, stopAll } from '@/audio/engine';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ done: [] }>();

const REST_SECONDS = 20;
const leftSec = ref(REST_SECONDS);
let timer: ReturnType<typeof setInterval> | null = null;
let skipHoldTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  if (skipHoldTimer) {
    clearTimeout(skipHoldTimer);
    skipHoldTimer = null;
  }
}

watch(
  () => props.open,
  (isOpen) => {
    clearTimers();
    if (!isOpen) return;
    leftSec.value = REST_SECONDS;
    stopAll();
    const ticket = newSession();
    void speak({
      url: audioEyeUi('eye_rest_start'),
      text: '小眼睛累啦，我们看看窗外最远的地方，一起眨眨眼吧。',
      lang: 'zh',
      ticket,
      rateKey: 'story',
      timeoutMs: 8000,
    });
    timer = setInterval(() => {
      if (leftSec.value > 0) {
        leftSec.value--;
        if (leftSec.value === 0) {
          playSfx('chime');
          const t2 = newSession();
          void speak({
            url: audioEyeUi('eye_rest_done'),
            text: '休息好啦，记得坐端正哦。',
            lang: 'zh',
            ticket: t2,
            rateKey: 'story',
          });
        }
      }
    }, 1000);
  },
  { immediate: true },
);

onUnmounted(clearTimers);

function finish(): void {
  if (leftSec.value > 0) return;
  playSfx('pop');
  emit('done');
}

function startParentSkip(): void {
  if (skipHoldTimer) clearTimeout(skipHoldTimer);
  skipHoldTimer = setTimeout(() => {
    playSfx('soft');
    emit('done');
  }, 1800);
}

function cancelParentSkip(): void {
  if (skipHoldTimer) {
    clearTimeout(skipHoldTimer);
    skipHoldTimer = null;
  }
}
</script>

<template>
  <div v-if="open" class="pa-eye-rest" role="dialog" aria-modal="true" aria-label="护眼远眺休息">
    <button
      type="button"
      class="pa-eye-rest__skip"
      @pointerdown="startParentSkip"
      @pointerup="cancelParentSkip"
      @pointerleave="cancelParentSkip"
      @pointercancel="cancelParentSkip"
    >
      家长长按跳过
    </button>

    <div class="pa-eye-rest__scene" aria-hidden="true">
      <div class="pa-eye-rest__hill" />
      <div class="pa-eye-rest__animal">🐼</div>
      <div class="pa-eye-rest__trees">🌲 🌳 🌲</div>
    </div>

    <h2 class="pa-eye-rest__title">小眼睛歇一歇</h2>
    <p class="pa-eye-rest__desc">
      看看窗外最远的大树或蓝天，<br />
      和爸爸妈妈一起轻轻眨眨眼吧
    </p>

    <button
      type="button"
      class="pa-eye-rest__btn pa-hit"
      :class="{ 'is-ready': leftSec === 0 }"
      :disabled="leftSec > 0"
      @click="finish"
    >
      {{ leftSec > 0 ? `远眺休息中 (${leftSec}s)` : '眼睛休息好啦 · 继续看' }}
    </button>
  </div>
</template>

<style scoped>
.pa-eye-rest {
  position: fixed;
  inset: 0;
  z-index: 1950;
  background: linear-gradient(180deg, #dff3e6 0%, #c8ebd6 60%, #a5ddb8 100%);
  color: #1f3b2c;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  text-align: center;
  gap: 14px;
}

.pa-eye-rest__skip {
  position: absolute;
  top: calc(14px + env(safe-area-inset-top));
  right: 16px;
  font-size: 12px;
  font-weight: 700;
  color: rgba(31, 59, 44, 0.58);
  padding: 8px 12px;
  border-radius: var(--pa-r-pill);
  background: rgba(255, 255, 255, 0.45);
  touch-action: none;
}

.pa-eye-rest__scene {
  position: relative;
  width: min(76vw, 260px);
  height: 160px;
  border-radius: var(--pa-r-xl);
  background: rgba(255, 255, 255, 0.55);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  box-shadow: 0 12px 30px rgba(45, 110, 75, 0.14);
}

.pa-eye-rest__animal {
  font-size: 64px;
  line-height: 1;
  animation: paEyeBlink 2.4s ease-in-out infinite;
}

.pa-eye-rest__trees {
  font-size: 28px;
  margin-top: 4px;
  letter-spacing: 6px;
}

@keyframes paEyeBlink {
  0%,
  84%,
  100% {
    transform: scaleY(1);
  }
  90% {
    transform: scaleY(0.15);
  }
}

.pa-eye-rest__title {
  font-size: 28px;
  font-weight: 900;
}

.pa-eye-rest__desc {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.55;
  max-width: 340px;
  color: #2b4d3b;
}

.pa-eye-rest__btn {
  margin-top: 8px;
  min-height: 58px;
  padding: 12px 28px;
  border-radius: var(--pa-r-pill);
  background: rgba(255, 255, 255, 0.72);
  color: #2b4d3b;
  font-size: 18px;
  font-weight: 900;
  transition: transform 0.2s, background 0.2s;
}
.pa-eye-rest__btn.is-ready {
  background: #3f9b5f;
  color: #fff;
  box-shadow: 0 8px 24px rgba(63, 155, 95, 0.35);
}
.pa-eye-rest__btn.is-ready:active {
  transform: scale(0.95);
}
</style>
