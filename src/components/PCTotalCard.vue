<template>
  <section class="pl-pc-total">
    <span>{{ label }}</span>
    <p v-if="emptyText" class="pl-pc-total-empty">{{ emptyText }}</p>
    <template v-else>
      <strong>{{ value }}</strong>
      <small>{{ dateText }}</small>
    </template>
    <button type="button" class="pl-pc-total-refresh" :aria-label="'刷新' + label" :title="'刷新' + label"
      @click="refresh">
      <span ref="refreshIcon" aria-hidden="true">↻</span>
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

const props = defineProps<{ label: string; value: string; date: string; emptyText?: string }>();
const emit = defineEmits<{ (event: "refresh"): void }>();
const refreshIcon = ref<HTMLElement | null>(null);
const dateText = computed(() => {
  if (!props.date) return "—";
  const date = props.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return date ? `${date[1]}年${Number(date[2])}月${Number(date[3])}日` : props.date;
});

function refresh() {
  // 点击时只让图标转一圈，尊重系统的减少动态效果设置。
  const icon = refreshIcon.value;
  if (icon && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && !icon.getAnimations().length) {
    icon.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], {
      duration: 380,
      easing: "cubic-bezier(.22,.61,.36,1)",
    });
  }
  emit("refresh");
}
</script>

<style scoped>
.pl-pc-total {
  position: relative;
  box-sizing: border-box;
  height: 104px;
  padding: 12px;
  color: var(--pl-pc-ink);
  background: var(--pl-pc-soft);
  border-radius: 12px;
  font-size: 14px;
  line-height: 20px;
}

.pl-pc-total strong {
  display: block;
  margin: 4px 0;
  font-size: 23px;
  line-height: 30px;
  font-variant-numeric: tabular-nums;
}

.pl-pc-total small {
  color: var(--pl-pc-muted);
  font-size: 12px;
}

.pl-pc-total-empty {
  margin: 12px 0 0;
  color: var(--pl-pc-muted);
  font-size: 13px;
}

.pl-pc-total-refresh {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  padding: 0;
  color: var(--pl-pc-muted);
  background: transparent;
  border: 0;
  border-radius: 7px;
  font: inherit;
  font-size: 17px;
  cursor: pointer;
}

.pl-pc-total-refresh:hover {
  color: var(--pl-pc-ink);
  background: var(--pl-pc-line);
}
</style>
