<template>
  <div ref="root" class="pl-range-filter" @keydown.esc.stop="close(true)">
    <button ref="trigger" type="button" class="pl-pc-secondary" :aria-expanded="visible"
      :class="{ 'is-custom': range.custom }" @click="visible ? close() : open()">
      <svg aria-hidden="true"><use href="#iconCalendar" /></svg>
      {{ range.custom ? '自定义范围' : presetLabel }}
      <i class="pl-range-chevron" aria-hidden="true"></i>
    </button>
    <div v-if="visible" class="pl-range-popover">
      <button type="button" class="pl-range-option" :aria-pressed="!editingCustom" @click="selectPreset">
        {{ presetLabel }} <small>{{ formatPreset }}</small>
      </button>
      <section :class="{ 'pl-range-selected': editingCustom }">
        <button type="button" class="pl-range-option" :aria-pressed="editingCustom" @click="editCustom">
          自定义范围 <small v-if="editingCustom">查询后应用</small>
        </button>
        <form v-if="editingCustom" class="pl-range-form" @submit.prevent="apply">
          <label>起始日期<input ref="firstInput" v-model="start" type="date" required></label>
          <label>结束日期<input v-model="end" type="date" :min="start" required></label>
          <div class="pl-range-actions">
            <button type="button" class="pl-pc-secondary" @click="close(true)">取消</button>
            <button type="submit" class="pl-pc-primary">查询</button>
          </div>
        </form>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps<{
  presetLabel: string;
  preset: { start: string; end: string };
  range: { start: string; end: string; custom: boolean };
}>();
const emit = defineEmits<{ apply: [range: { start: string; end: string; custom: boolean }] }>();
const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const firstInput = ref<HTMLInputElement>();
const visible = ref(false);
const editingCustom = ref(false);
const start = ref("");
const end = ref("");
const formatPreset = computed(() => {
  const { start, end } = props.preset;
  return start.slice(0, 4) === end.slice(0, 4) && props.presetLabel !== "最近一年"
    ? `${start.slice(5)} ~ ${end.slice(5)}` : `${start} ~ ${end}`;
});

function open() {
  start.value = props.range.start;
  end.value = props.range.end;
  editingCustom.value = props.range.custom;
  visible.value = true;
}
function close(restoreFocus = false) {
  visible.value = false;
  if (restoreFocus) trigger.value?.focus();
}
async function editCustom() {
  editingCustom.value = true;
  await nextTick();
  firstInput.value?.focus();
}
function selectPreset() {
  emit("apply", { ...props.preset, custom: false });
  close(true);
}
function apply() {
  if (!start.value || !end.value || start.value > end.value) return;
  emit("apply", { start: start.value, end: end.value, custom: true });
  close(true);
}
function dismissOutside(event: PointerEvent) {
  if (visible.value && !event.composedPath().includes(root.value!)) close();
}
onMounted(() => document.addEventListener("pointerdown", dismissOutside));
onBeforeUnmount(() => document.removeEventListener("pointerdown", dismissOutside));
</script>

<style scoped>
.pl-range-filter { position: relative; }
.pl-range-filter svg { width: 14px; height: 14px; fill: currentColor; }
.pl-range-filter .pl-pc-secondary.is-custom { border-color: var(--pl-pc-accent); }
.pl-range-chevron { width: 7px; height: 7px; margin: -3px 2px 0; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
.pl-range-popover { position: absolute; inset: calc(100% + 8px) 0 auto auto; z-index: 3; width: 280px; max-width: 85vw; padding: 8px; border: 1px solid var(--pl-pc-line); border-radius: 11px; background: var(--pl-pc-panel); box-shadow: 0 16px 42px #14182024; }
.pl-range-popover section { margin-top: 6px; border-radius: 7px; }
.pl-range-selected, .pl-range-option[aria-pressed="true"] { background: var(--pl-pc-tint); }
.pl-range-option { display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; border: 0; padding: 12px; border-radius: 7px; background: transparent; color: var(--pl-pc-ink); text-align: left; font: inherit; cursor: pointer; }
.pl-range-option:hover:not([aria-pressed="true"]) { background: var(--pl-pc-soft); }
.pl-range-option small { color: var(--pl-pc-muted); font-size: 11px; white-space: nowrap; }
.pl-range-form { display: grid; gap: 8px; padding: 0 10px 10px; }
.pl-range-form label { display: grid; gap: 4px; color: var(--pl-pc-muted); font-size: 12px; }
.pl-range-form input { box-sizing: border-box; width: 100%; min-width: 0; padding: 9px; border: 1px solid var(--pl-pc-line); border-radius: 7px; background: var(--pl-pc-panel); color: var(--pl-pc-ink); font: inherit; }
.pl-range-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.pl-range-actions button { height: 34px; }
</style>
