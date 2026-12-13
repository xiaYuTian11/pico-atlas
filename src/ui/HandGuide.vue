<script setup lang="ts">
/**
 * 零文字动态手势示范层（3-5 岁不识字也能一眼看懂怎么操作）。
 *
 * pointer-events: none，不拦截孩子任何触碰；一旦用户开始操作即可由父组件隐藏。
 */
defineProps<{
  visible: boolean;
  mode?: 'tap' | 'move' | 'scrub';
  label?: string;
}>();
</script>

<template>
  <Transition name="pa-hand-fade">
    <div v-if="visible" class="pa-hand-guide" :class="`pa-hand-guide--${mode ?? 'tap'}`" aria-hidden="true">
      <div class="pa-hand-guide__badge">
        <span class="pa-hand-guide__finger">👆</span>
        <span class="pa-hand-guide__ring" />
        <span v-if="label" class="pa-hand-guide__text">{{ label }}</span>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.pa-hand-guide {
  position: absolute;
  inset: 0;
  z-index: 8;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pa-hand-guide__badge {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-md);
}

.pa-hand-guide__finger {
  font-size: 32px;
  line-height: 1;
  display: inline-block;
}

.pa-hand-guide--tap .pa-hand-guide__finger {
  animation: paHandTap 1.1s var(--pa-ease-in-out) infinite;
}

.pa-hand-guide--move .pa-hand-guide__finger {
  animation: paHandMove 1.5s var(--pa-ease-in-out) infinite;
}

.pa-hand-guide--scrub .pa-hand-guide__finger {
  animation: paHandScrub 0.9s var(--pa-ease-in-out) infinite;
}

.pa-hand-guide__ring {
  position: absolute;
  left: 16px;
  top: 10px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid var(--pa-accent);
  opacity: 0;
}
.pa-hand-guide--tap .pa-hand-guide__ring {
  animation: paHandRipple 1.1s ease-out infinite;
}

.pa-hand-guide__text {
  font-size: 18px;
  font-weight: 800;
  color: var(--pa-ink);
}

@keyframes paHandTap {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(6px) scale(0.88);
  }
}

@keyframes paHandMove {
  0% {
    transform: translate(-12px, 10px);
  }
  50% {
    transform: translate(14px, -12px);
  }
  100% {
    transform: translate(-12px, 10px);
  }
}

@keyframes paHandScrub {
  0%,
  100% {
    transform: translateX(-10px) rotate(-10deg);
  }
  50% {
    transform: translateX(10px) rotate(10deg);
  }
}

@keyframes paHandRipple {
  0% {
    transform: scale(0.7);
    opacity: 0.8;
  }
  100% {
    transform: scale(1.7);
    opacity: 0;
  }
}

.pa-hand-fade-enter-active,
.pa-hand-fade-leave-active {
  transition: opacity 0.25s ease;
}
.pa-hand-fade-enter-from,
.pa-hand-fade-leave-to {
  opacity: 0;
}
</style>
