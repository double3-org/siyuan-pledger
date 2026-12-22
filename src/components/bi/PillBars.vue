<template>
  <div v-if="points.length" ref="plot" class="pl-pill-scroll" :class="{ 'is-compact': compact, 'is-mobile': mobile }"
    :tabindex="!mobile || mobileScrollable ? 0 : undefined" :role="mobileScrollable ? 'region' : undefined"
    :aria-label="mobileScrollable ? '趋势图，可横向滑动' : '趋势图'">
    <div class="pl-pill-grid" :style="gridStyle">
      <div v-for="(point, index) in points" :key="index" class="pl-pill-point" :class="{ 'is-last': index === points.length - 1 }">
        <div class="pl-pill-track">
          <div class="pl-pill-bar" :style="barPosition(point.value)"
            :title="point.detail || `${point.label} · ${point.amount}`" :aria-label="point.detail || `${point.label} · ${point.amount}`" role="img">
            <span class="pl-pill-value">{{ point.amount }}</span>
          </div>
        </div>
        <span class="pl-pill-date" :title="point.year ? `${point.year}/${point.label}` : point.label">
          {{ point.label }}<span v-if="point.year" class="pl-pill-year">{{ point.year }}</span>
        </span>
      </div>
    </div>
  </div>
  <p v-else :class="mobile ? 'empty' : 'pl-pc-empty'">{{ mobile ? '暂无趋势数据' : '暂无数据' }}</p>
</template>

<script setup lang="ts">
import { computed, ref, watch, watchPostEffect } from "vue";

const props = defineProps<{
  points: { label: string; year?: string; value: number; amount: string; detail?: string }[];
  compact?: boolean;
  mobile?: boolean;
}>();
const plot = ref<HTMLElement>();
const plotWidth = ref(0);
const mobileScrollable = computed(() => props.mobile && props.points.length > 6);
watch(plot, (element, _, onCleanup) => {
  if (!element || !props.compact) return;
  const observer = new ResizeObserver(() => { plotWidth.value = element.clientWidth; });
  observer.observe(element);
  onCleanup(() => observer.disconnect());
});
const gridStyle = computed(() => {
  const count = props.points.length;
  // 手机每屏放六列，更多数据沿水平方向排布。
  if (props.mobile) return { gridTemplateColumns: `repeat(${count}, minmax(calc((100% - 30px) / 6), 1fr))` };
  if (!props.compact || !plotWidth.value) {
    return { gridTemplateColumns: `repeat(${count}, minmax(48px, 1fr))` };
  }
  // 用整列填满侧栏可视区，避免默认滚动到末尾时露出半根柱子。
  const gap = 4;
  const padding = 6;
  const available = plotWidth.value - padding;
  const visibleCount = Math.max(1, Math.floor((available + gap) / (44 + gap)));
  const columnWidth = Math.floor((available + gap) / visibleCount) - gap;
  return {
    gridTemplateColumns: `repeat(${count}, minmax(${Math.max(44, columnWidth)}px, 1fr))`,
    minWidth: `${Math.max(44, columnWidth) * count + gap * (count - 1) + padding}px`,
  };
});
const bounds = computed(() => props.points.reduce((range, point) => ({
  min: Math.min(range.min, point.value),
  max: Math.max(range.max, point.value),
}), { min: 0, max: 0 }));
function barPosition(value: number) {
  const { min, max } = bounds.value;
  const span = max - min || 1;
  return {
    height: `${value ? Math.max(2, Math.abs(value) / span * 100) : 0}%`,
    ...(value < 0 ? { top: `${max / span * 100}%` } : { bottom: `${-min / span * 100}%` }),
  };
}
watchPostEffect(() => {
  // 数据多时先显示最近的柱子，向左滚动可查看更早的记录。
  if (props.points.length && plot.value) {
    plot.value.scrollLeft = plotWidth.value > 0 || !props.compact ? plot.value.scrollWidth : 0;
  }
});
</script>

<style scoped>
.pl-pill-scroll { width: 100%; overflow-x: auto; }
.pl-pill-grid { display: grid; gap: 8px; padding: 25px 3px 0; }
.pl-pill-point { min-width: 0; display: grid; gap: 8px; text-align: center; }
.is-compact .pl-pill-grid { gap: 4px; }
.is-compact { scroll-snap-type: x proximity; }
.is-compact .pl-pill-point { scroll-snap-align: end; }
.pl-pill-track { height: var(--pl-pill-height, 130px); position: relative; display: flex; justify-content: center; }
.pl-pill-bar { width: var(--pl-pill-width, 42px); max-width: 100%; position: absolute; border-radius: 999px; background: repeating-linear-gradient(135deg, transparent 0 9px, #ffffff78 9px 11px), color-mix(in srgb, var(--pledger-tone, var(--pl-pc-bar)) 30%, var(--pl-pc-bar)); }
.is-last .pl-pill-bar { background-color: var(--pledger-tone, #f28b68); }
.pl-pill-value { position: absolute; bottom: calc(100% + 5px); left: 50%; transform: translateX(-50%); color: var(--pl-pc-muted); font-size: var(--pl-pill-font, 12px); line-height: 16px; white-space: nowrap; }
.is-compact .pl-pill-value { max-width: 44px; overflow: hidden; text-overflow: ellipsis; }
.is-last .pl-pill-value { color: var(--pl-pc-accent-ink); font-weight: 700; }
.pl-pill-date { min-height: 16px; color: var(--pl-pc-muted); font-size: 11px; white-space: nowrap; }
.pl-pill-year { display: block; }
.is-mobile { margin-top: 10px; overscroll-behavior-x: contain; scrollbar-width: thin; scroll-snap-type: x proximity; }
.is-mobile .pl-pill-grid { gap: 6px; padding: 24px 0 0; }
.is-mobile .pl-pill-point { gap: 5px; scroll-snap-align: end; }
.is-mobile .pl-pill-track { height: 70px; }
.is-mobile .pl-pill-bar {
  width: min(23px, 80%);
  min-height: 3px;
  background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--pledger-tone, var(--mobile-bar)) 30%, var(--mobile-bar)) 0 6px, var(--mobile-bar-stripe, #ebedef) 6px 8px);
}
.is-mobile .is-last .pl-pill-bar { background: repeating-linear-gradient(135deg, var(--pledger-tone, #f88e6d) 0 6px, var(--pledger-edge, #ffb29b) 6px 8px); }
.is-mobile .pl-pill-value { bottom: calc(100% + 3px); color: var(--ink, #1d2026); font-size: 11px; font-weight: 700; }
.is-mobile .is-last .pl-pill-value { color: var(--accent-text, #9b3c22); }
.is-mobile .pl-pill-date { color: var(--muted, #626a78); min-height: 0; }
@media (max-width: 350px) {
  .is-mobile .pl-pill-value, .is-mobile .pl-pill-date { font-size: 10px; }
}
</style>
