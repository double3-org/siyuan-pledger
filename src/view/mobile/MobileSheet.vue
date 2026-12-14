<template>
  <dialog ref="dialog" class="pl-mobile-sheet" :aria-labelledby="titleId" :aria-busy="busy"
    @cancel.prevent="requestClose" @click.self="requestClose">
    <div class="pl-mobile-sheet-layout">
      <header class="pl-mobile-sheet-header">
        <h2 :id="titleId" ref="heading" tabindex="-1">{{ title }}</h2>
        <button type="button" class="pl-mobile-sheet-dismiss" :disabled="busy" aria-label="关闭"
          @click="requestClose">×</button>
      </header>
      <div class="pl-mobile-sheet-content">
        <slot />
      </div>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from "vue";

const props = defineProps<{ title: string; busy?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const titleId = useId();
const dialog = ref<HTMLDialogElement>();
const heading = ref<HTMLElement>();
const viewport = window.visualViewport;

function requestClose() {
  if (!props.busy) emit("close");
}

// 软键盘只压缩可视视口时，把底部操作栏一起移到键盘上方。
function fitViewport() {
  if (!viewport || !dialog.value) return;
  const bottom = Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height);
  dialog.value.style.setProperty("--pl-sheet-bottom", `${bottom}px`);
  dialog.value.style.setProperty("--pl-sheet-height", `${viewport.height}px`);
}

onMounted(() => {
  fitViewport();
  dialog.value?.showModal();
  heading.value?.focus({ preventScroll: true });
  viewport?.addEventListener("resize", fitViewport);
  viewport?.addEventListener("scroll", fitViewport);
});

// 从当天明细切换到编辑时保留弹层，只把焦点移到新标题。
watch(() => props.title, () => heading.value?.focus({ preventScroll: true }), { flush: "post" });
onBeforeUnmount(() => {
  viewport?.removeEventListener("resize", fitViewport);
  viewport?.removeEventListener("scroll", fitViewport);
  dialog.value?.close();
});
</script>

<style scoped>
.pl-mobile-sheet {
  position: fixed;
  inset: auto 0 var(--pl-sheet-bottom, 0px);
  box-sizing: border-box;
  width: min(100%, 440px);
  max-width: 100%;
  max-height: calc(var(--pl-sheet-height, 100dvh) - 16px);
  margin: 0 auto;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 18px 18px 0 0;
  background: var(--white, #fff);
  color: var(--ink, #1d2026);
  font: inherit;
}

.pl-mobile-sheet::backdrop { background: #1d20265c; }

.pl-mobile-sheet-layout {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  max-height: calc(var(--pl-sheet-height, 100dvh) - 16px);
}

.pl-mobile-sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 14px 7px 18px;
  border-bottom: 1px solid var(--line, #e8e7e7);
}

.pl-mobile-sheet-header h2 { margin: 0; font-size: 16px; line-height: 1.4; }
.pl-mobile-sheet-header h2:focus { outline: none; }

.pl-mobile-sheet-dismiss {
  display: inline-grid;
  place-items: center;
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--muted, #626a78);
  font: inherit;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.pl-mobile-sheet-content { display: grid; min-width: 0; min-height: 0; }

.pl-mobile-sheet :deep(.pl-mobile-sheet-form) {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  align-content: stretch;
  gap: 0;
  min-width: 0;
  min-height: 0;
  max-height: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
  color: inherit;
}

.pl-mobile-sheet :deep(.pl-mobile-sheet-body) {
  display: grid;
  align-content: start;
  gap: 12px;
  min-height: 0;
  padding: 14px 18px;
  overflow: auto;
  overscroll-behavior: contain;
}

.pl-mobile-sheet :deep(.pl-mobile-sheet-footer) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin: 0;
  padding: 10px 14px calc(10px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line, #e8e7e7);
}

.pl-mobile-sheet :deep(.pl-mobile-sheet-text-button) {
  min-height: 44px;
  padding: 5px 3px;
  border: 0;
  background: transparent;
  color: var(--muted, #626a78);
  font: inherit;
  cursor: pointer;
}

.pl-mobile-sheet :deep(.pl-mobile-sheet-danger) { color: var(--expense, #ad3341); }

.pl-mobile-sheet :deep(.pl-mobile-sheet-primary) {
  min-height: 44px;
  margin-inline-start: auto;
  padding: 7px 13px;
  border: 1px solid var(--primary-bg, #1d2026);
  border-radius: 9px;
  background: var(--primary-bg, #1d2026);
  color: var(--primary-fg, #fff);
  font: inherit;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.pl-mobile-sheet button:disabled,
.pl-mobile-sheet :deep(button:disabled) { opacity: .5; cursor: default; }

.pl-mobile-sheet :deep(.pl-mobile-sheet-error) {
  margin: 0;
  color: var(--expense, #ad3341);
  font-size: 12px;
}

@media (max-width: 350px) {
  .pl-mobile-sheet :deep(.pl-mobile-sheet-body) { padding-inline: 13px; }
}
</style>
