<script setup lang="ts">
/**
 * 坐姿与屏幕距离轻提醒 —— 非模态顶部浮层，2.6 秒自动隐去，不打断操作。
 */
import PaIcon from './PaIcon.vue';

defineProps<{ visible: boolean }>();
</script>

<template>
  <Transition name="pa-posture">
    <div v-if="visible" class="pa-posture" role="status" aria-live="polite">
      <PaIcon name="eye" class="pa-posture__icon" />
      <span>坐端正，眼睛离屏幕远一点哦</span>
    </div>
  </Transition>
</template>

<style scoped>
.pa-posture {
  position: fixed;
  top: calc(64px + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  z-index: 8500;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: var(--pa-r-pill);
  background: rgba(45, 90, 62, 0.94);
  color: #fff;
  font-size: 16px;
  font-weight: 800;
  white-space: nowrap;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
  pointer-events: none;
  max-width: 92vw;
}

.pa-posture__icon {
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
}

.pa-posture-enter-active,
.pa-posture-leave-active {
  transition: opacity 0.25s ease, transform 0.25s var(--pa-ease-spring);
}
.pa-posture-enter-from,
.pa-posture-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-14px);
}
</style>
