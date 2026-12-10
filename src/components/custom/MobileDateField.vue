<template>
  <div class="pl-mobile-date-field">
    <label :for="fieldId">{{ label }}</label>
    <button :id="fieldId" ref="trigger" type="button" class="pl-mobile-date-trigger"
      :data-date-field="field" :disabled="disabled" :aria-label="`${label} ${modelValue || '选择日期'}`"
      aria-haspopup="dialog" :aria-expanded="open" @click="openCalendar">
      {{ modelValue ? modelValue.replace(/-/g, "/") : "选择日期" }}
      <span class="pl-mobile-date-icon" aria-hidden="true"></span>
    </button>

    <dialog v-if="open" ref="dialog" class="pl-mobile-date-dialog" :aria-labelledby="titleId"
      @cancel.stop.prevent="closeCalendar" @click.self="closeCalendar">
      <div class="pl-mobile-date-content">
        <header class="pl-mobile-date-header">
          <small>{{ label }}</small>
          <h2 :id="titleId" ref="heading" tabindex="-1">{{ formattedDate }}</h2>
        </header>
        <calendar-date :value="draft" :focused-date="focusedDate" locale="zh-CN" first-day-of-week="1"
          @change.self="selectDay" @focusday.self="syncView">
          <span slot="previous" class="pl-mobile-date-prev">上个月</span>
          <span slot="next" class="pl-mobile-date-next">下个月</span>
          <div slot="heading" class="pl-mobile-date-jump">
            <select :value="viewYear" aria-label="年份" @change="jumpDate($event, 'year')">
              <option v-for="year in years" :key="year" :value="year">{{ year }}年</option>
            </select>
            <select :value="viewMonth" aria-label="月份" @change="jumpDate($event, 'month')">
              <option v-for="month in 12" :key="month" :value="month">{{ month }}月</option>
            </select>
          </div>
          <calendar-month />
        </calendar-date>
        <div class="pl-mobile-date-actions">
          <button type="button" data-action="date-cancel" @click="closeCalendar">取消</button>
          <button type="button" class="pl-mobile-date-confirm" data-action="date-confirm" @click="confirmDate">确定</button>
        </div>
      </div>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import "@/utils/cally-registration-guard";
import "cally";
import { computed, nextTick, onBeforeUnmount, ref, useId } from "vue";

const props = defineProps<{ label: string; field: string; disabled?: boolean }>();
const modelValue = defineModel<string>({ required: true });
const fieldId = useId();
const titleId = useId();
const trigger = ref<HTMLButtonElement>();
const dialog = ref<HTMLDialogElement>();
const heading = ref<HTMLElement>();
const open = ref(false);
const draft = ref("");
const focusedDate = ref("");
const viewYear = computed(() => Number(focusedDate.value.slice(0, 4)));
const viewMonth = computed(() => Number(focusedDate.value.slice(5, 7)));
const years = computed(() => {
  const first = Math.max(1, viewYear.value - 30);
  const last = Math.min(9999, viewYear.value + 30);
  return Array.from({ length: last - first + 1 }, (_, index) => index + first);
});
const weekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "short", timeZone: "UTC" });
const formattedDate = computed(() => {
  const [year, month, day] = draft.value.split("-").map(Number);
  const weekday = weekdayFormat.format(new Date(`${draft.value}T00:00:00Z`));
  return `${year}年${month}月${day}日 ${weekday}`;
});

function dateKey(year: number, month: number, day: number) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

async function openCalendar() {
  if (props.disabled || open.value) return;
  const today = new Date();
  draft.value = modelValue.value || dateKey(today.getFullYear(), today.getMonth() + 1, today.getDate());
  focusedDate.value = draft.value;
  open.value = true;
  await nextTick();
  dialog.value?.showModal();
  heading.value?.focus({ preventScroll: true });
}

function closeCalendar() {
  dialog.value?.close();
  open.value = false;
  trigger.value?.focus({ preventScroll: true });
}

function confirmDate() {
  modelValue.value = draft.value;
  closeCalendar();
}

function selectDay(event: Event) {
  draft.value = (event.currentTarget as HTMLElement & { value: string }).value;
}

function syncView(event: Event) {
  // Cally 的日期事件以 UTC 零点表示当天。
  focusedDate.value = (event as CustomEvent<Date>).detail.toISOString().slice(0, 10);
}

function jumpDate(event: Event, field: "year" | "month") {
  const value = Number((event.target as HTMLSelectElement).value);
  const year = field === "year" ? value : viewYear.value;
  const month = field === "month" ? value : viewMonth.value;
  // 切到短月份时，把原来的日期限制在目标月份之内。
  const lastDay = new Date(0);
  lastDay.setUTCFullYear(year, month, 0);
  const day = Math.min(Number(draft.value.slice(8, 10)), lastDay.getUTCDate());
  focusedDate.value = draft.value = dateKey(year, month, day);
}

onBeforeUnmount(() => dialog.value?.close());
</script>

<style scoped>
.pl-mobile-date-field { display: grid; gap: 4px; min-width: 0; }
.pl-mobile-date-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  min-height: 44px;
  padding: 7px 9px;
  border: 1px solid var(--field-border, #d9dbe0);
  border-radius: 8px;
  background: var(--white, #fff);
  color: inherit;
  font: inherit;
  text-align: start;
}
.pl-mobile-date-trigger:disabled { opacity: .5; }
.pl-mobile-date-trigger:not(:disabled), .pl-mobile-date-jump select, .pl-mobile-date-actions button { cursor: pointer; }
.pl-mobile-date-trigger:focus-visible, .pl-mobile-date-jump select:focus-visible, .pl-mobile-date-actions button:focus-visible {
  outline: 2px solid var(--accent-text, #9b3c22);
  outline-offset: 2px;
}
.pl-mobile-date-icon {
  position: relative;
  flex: none;
  width: 13px;
  height: 12px;
  border: 1px solid currentColor;
  border-radius: 2px;
}
.pl-mobile-date-icon::after { position: absolute; inset: 3px 0 auto; border-top: 1px solid; content: ""; }
.pl-mobile-date-dialog {
  box-sizing: border-box;
  width: min(calc(100% - 24px), 320px);
  max-height: calc(100dvh - 24px);
  padding: 0;
  border: 1px solid var(--line, #e8e7e7);
  border-radius: 16px;
  overflow: auto;
  background: var(--white, #fff);
  color: var(--ink, #1d2026);
  font: inherit;
}
.pl-mobile-date-dialog::backdrop { background: #1d20265c; }
.pl-mobile-date-header { padding: 12px 16px; background: var(--warm, #fff0e9); }
.pl-mobile-date-header small { color: var(--muted, #626a78); }
.pl-mobile-date-header h2 { margin: 2px 0 0; font-size: 20px; font-weight: 700; }
.pl-mobile-date-header h2:focus { outline: none; }
calendar-date {
  width: 100%;
  padding: 8px 10px 0;
  color: inherit;
}
calendar-date::part(container) { gap: 4px; }
calendar-date::part(button) { width: 40px; height: 40px; border: 0; border-radius: 8px; background: transparent; color: inherit; }
.pl-mobile-date-prev, .pl-mobile-date-next {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  font-size: 0;
  transform: rotate(135deg);
}
.pl-mobile-date-next { transform: rotate(-45deg); }
.pl-mobile-date-jump { display: flex; justify-content: center; gap: 6px; }
.pl-mobile-date-jump select {
  min-height: 36px;
  padding: 2px 5px;
  border: 1px solid var(--line, #e8e7e7);
  border-radius: 7px;
  background: var(--soft, #f1f0ef);
  color: inherit;
  font: inherit;
  font-size: 14px;
}
calendar-month { --color-accent: var(--accent, #ee744d); margin-inline: auto; }
calendar-month::part(heading) {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
calendar-month::part(th), calendar-month::part(button) {
  inline-size: clamp(28px, calc((100vw - 48px) / 7), 36px);
  block-size: 36px;
}
calendar-month::part(button) { border-radius: 50%; }
calendar-month::part(today) { outline: 1px solid var(--accent, #ee744d); outline-offset: -2px; }
.pl-mobile-date-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 14px; }
.pl-mobile-date-actions button {
  min-height: 40px;
  padding: 4px 12px;
  border: 0;
  border-radius: 8px;
  background: var(--soft, #f1f0ef);
  color: inherit;
  font: inherit;
}
.pl-mobile-date-actions .pl-mobile-date-confirm { background: var(--primary-bg, #1d2026); color: var(--primary-fg, #fff); }
</style>
