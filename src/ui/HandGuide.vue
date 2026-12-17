<script setup lang="ts">
/**
 * 零文字/极简动态手势示范层（3-5 岁不识字也能一眼看懂怎么操作）。
 *
 * pointer-events: none，绝不拦截孩子任何触碰；
 * 支持 'point' 模式精确锚定到目标按钮/起点坐标 (x%, y%)，不再糊在容器正中央。
 */
import { computed } from 'vue';
import { state } from '@/state/store';

const props = withDefaults(
  defineProps<{
    visible: boolean;
    mode?: 'tap' | 'move' | 'scrub';
    label?: string;
    placement?: 'center' | 'bottom' | 'top' | 'point';
    x?: number;
    y?: number;
  }>(),
  {
    mode: 'tap',
    placement: 'center',
    x: 50,
    y: 50,
  },
);

const shouldShow = computed(() => props.visible && (state.prefs.showHandGuide ?? true));

const pointStyle = computed(() => {
  if (props.placement !== 'point') return undefined;
  const cx = Math.max(8, Math.min(92, props.x));
  const cy = Math.max(10, Math.min(90, props.y));
  return {
    left: `${cx}%`,
    top: `${cy}%`,
  };
});
</script>

<template>
  <Transition name="pa-hand-fade">
    <div
      v-if="shouldShow"
      class="pa-hand-guide"
      :class="[`pa-hand-guide--${mode}`, `is-${placement}`]"
      aria-hidden="true"
    >
      <div class="pa-hand-guide__badge" :style="pointStyle">
        <span class="pa-hand-guide__ring" />
        <span class="pa-hand-guide__finger">👆</span>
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

.pa-hand-guide.is-bottom {
  align-items: flex-end;
  padding-bottom: 10px;
}

.pa-hand-guide.is-top {
  align-items: flex-start;
  padding-top: 10px;
}

.pa-hand-guide.is-point {
  display: block;
}

.pa-hand-guide.is-point .pa-hand-guide__badge {
  position: absolute;
  transform: translate(-24%, -18%);
}

.pa-hand-guide__badge {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: var(--pa-r-pill);
  background: rgba(255, 253, 249, 0.92);
  border: 2px solid rgba(245, 144, 74, 0.45);
  box-shadow: var(--pa-shadow-md);
  white-space: nowrap;
}

.pa-hand-guide__finger {
  position: relative;
  z-index: 1;
  font-size: 28px;
  line-height: 1;
  display: inline-block;
}

.pa-hand-guide--tap .pa-hand-guide__finger {
  animation: paHandTap 1.1s var(--pa-ease-in-out) infinite;
}

.pa-hand-guide--move .pa-hand-guide__finger {
  animation: paHandMove 1.4s var(--pa-ease-in-out) infinite;
}

.pa-hand-guide--scrub .pa-hand-guide__finger {
  animation: paHandScrub 0.9s var(--pa-ease-in-out) infinite;
}

.pa-hand-guide__ring {
  position: absolute;
  left: 12px;
  top: 6px;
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
  font-size: 15px;
  font-weight: 800;
  color: var(--pa-ink);
}

@keyframes paHandTap {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(5px) scale(0.88);
  }
}

@keyframes paHandMove {
  0% {
    transform: translate(-8px, 6px);
  }
  50% {
    transform: translate(10px, -8px);
  }
  100% {
    transform: translate(-8px, 6px);
  }
}

@keyframes paHandScrub {
  0%,
  100% {
    transform: translateX(-8px) rotate(-10deg);
  }
  50% {
    transform: translateX(8px) rotate(10deg);
  }
}

@keyframes paHandRipple {
  0% {
    transform: scale(0.7);
    opacity: 0.85;
  }
  100% {
    transform: scale(1.75);
    opacity: 0;
  }
}

.pa-hand-fade-enter-active,
.pa-hand-fade-leave-active {
  transition: opacity 0.22s ease;
}
.pa-hand-fade-enter-from,
.pa-hand-fade-leave-to {
  opacity: 0;
}
</style>
