<template>
  <div class="pl-day-details">
    <div class="pl-day-panels">
      <section class="pl-day-list" aria-label="当天收支流水">
        <h2>当天流水</h2>
        <ul v-if="dayRecords.length" ref="recordList" class="pl-day-records" aria-label="流水列表" tabindex="-1">
          <li v-for="record in dayRecords" :key="record.id">
            <button type="button" :class="record.type" :aria-pressed="record.id === selectedId"
              :disabled="busy" @click="selectRecord(record.id)">
              <span>
                {{ record.parentName }} · {{ record.childName }}
                <small v-if="record.displayTime || record.remark">{{ [record.displayTime, record.remark].filter(Boolean).join(' · ') }}</small>
              </span>
              <strong>{{ record.type === 'income' ? '+' : '−' }}{{ currency(Math.abs(record.amount), { symbol: '' }).format() }}</strong>
            </button>
          </li>
        </ul>
        <p v-else class="pl-day-empty">当天没有收支记录</p>
      </section>

      <section v-if="dayRecords.length" class="pl-day-editor" aria-label="编辑记录" :aria-busy="busy">
        <template v-if="selectedRecord">
          <h2 ref="editorHeading" tabindex="-1">编辑记录</h2>
          <fieldset class="pl-day-editor-fields" :disabled="busy" @keydown.esc.stop.prevent>
            <BookkeepingEdit :key="selectedRecord.id" :confData="confData" :initialRecord="selectedRecord" :open-block="openSourceBlock" :is-mobile="narrow"
              @update="applyRecordChange" @delete-record="applyRecordChange()" @close="!busy && clearEditor()" />
          </fieldset>
        </template>
        <p v-else class="pl-day-empty">选择一条记录进行编辑</p>
      </section>
    </div>
    <div class="pl-day-footer">
      <button ref="closeButton" type="button" class="pl-button" :disabled="busy" @click="emit('close')">关闭</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import currency from "currency.js";
import { showMessage } from "siyuan";
import { computed, nextTick, ref, type ComputedRef } from "vue";
import BookkeepingEdit from "./BookkeepingEdit.vue";

const props = defineProps<{
  records: ComputedRef<(BookkeepingRecord & { id: string; displayTime: string; blockId?: string })[]>;
  confData: SettingConfig;
  openBlock: (id: string) => void;
  updateRecord: (id: string, record: BookkeepingRecord) => Promise<boolean>;
  removeRecord: (id: string) => Promise<boolean>;
}>();
const emit = defineEmits<{ close: [] }>();

const dayRecords = computed(() => props.records.value);
const selectedId = ref("");
const selectedRecord = computed(() => dayRecords.value.find(record => record.id === selectedId.value));
const recordList = ref<HTMLUListElement | null>(null);
const closeButton = ref<HTMLButtonElement | null>(null);
const editorHeading = ref<HTMLHeadingElement | null>(null);
const busy = ref(false);
const narrow = ref(false);

function selectRecord(id: string) {
  if (busy.value) return;
  narrow.value = window.matchMedia("(max-width: 640px)").matches;
  selectedId.value = id;
  // 窄屏先显示编辑区标题，避免自动弹出金额键盘挡住表单。
  if (narrow.value) {
    void nextTick(() => editorHeading.value?.focus());
  }
}

function openSourceBlock(id: string) {
  emit("close");
  props.openBlock(id);
}

function clearEditor() {
  selectedId.value = "";
  void nextTick(() => (recordList.value ?? closeButton.value)?.focus());
}

async function applyRecordChange(record?: BookkeepingRecord) {
  if (!selectedRecord.value || busy.value) return;

  const id = selectedRecord.value.id;
  busy.value = true;
  try {
    const completed = record ? await props.updateRecord(id, record) : await props.removeRecord(id);
    // 保持当天流水弹窗打开。成功后清空编辑区，失败时保留输入供重试。
    if (completed) clearEditor();
  } catch (error) {
    console.error("修改当天流水失败", error);
    showMessage(record ? "保存记录失败" : "删除记录失败", 3000, "error");
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.pl-day-details {
  --pl-day-tint: var(--pledger-tint, #fff0e9);
  --pl-day-selected: var(--pledger-ink, #9b3c22);
  --pl-day-income: #19734f;
  --pl-day-expense: #b83f4a;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 12px;
  height: min(640px, calc(100dvh - 96px));
  box-sizing: border-box;
  padding: 8px 20px 16px;
  color: var(--pl-color-text);
  font: 14px/1.4 "Microsoft YaHei", system-ui, sans-serif;
}

:global(html[data-theme-mode="dark"] .pl-day-details) {
  --pl-day-tint: var(--pledger-tint, #43312b);
  --pl-day-selected: var(--pledger-ink, #ffae91);
  --pl-day-income: #77d2a9;
  --pl-day-expense: #ff9aa4;
}

.pl-day-panels {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  min-height: 0;
  gap: 16px;
}

.pl-day-list,
.pl-day-editor {
  min-height: 0;
  min-width: 0;
  padding: 12px;
}

.pl-day-list {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: var(--pl-color-surface-light);
  border-radius: 12px;
}
.pl-day-list:only-child { grid-column: 1 / -1; }

.pl-day-editor {
  overflow-y: auto;
  border: 1px solid var(--pl-color-border);
  border-radius: 12px;
}

.pl-day-details h2 { margin: 0 0 10px; font-size: 15px; }
.pl-day-editor h2:focus { outline: none; }
.pl-day-records { overflow-y: auto; margin: 0; padding: 0; list-style: none; }
.pl-day-records li + li { border-top: 1px solid var(--pl-color-border); }

.pl-day-records button {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.pl-day-records button:hover:not(:disabled):not([aria-pressed="true"]) { background: var(--pl-color-surface); }
.pl-day-records button[aria-pressed="true"] { background: var(--pl-day-tint); color: var(--pl-day-selected); }
.pl-day-records button:disabled { cursor: default; }
.pl-day-records button:focus-visible { outline: 2px solid var(--pl-day-selected); outline-offset: -2px; }
.pl-day-records button > span { min-width: 0; }
.pl-day-records small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 3px 0 0; color: var(--pl-color-text-secondary); font-size: 12px; }
.pl-day-records strong { white-space: nowrap; font-variant-numeric: tabular-nums; }
.pl-day-records .income strong { color: var(--pl-day-income); }
.pl-day-records .expense strong { color: var(--pl-day-expense); }
.pl-day-empty { margin: 0; padding: 12px 4px; color: var(--pl-color-text-secondary); }
.pl-day-editor-fields { margin: 0; padding: 0; min-width: 0; border: 0; }
.pl-day-editor-fields :deep(.pl-bookkeeping-edit-main) { padding: 0; gap: 12px; }
.pl-day-footer { display: flex; justify-content: flex-end; }

@media (max-width: 640px) {
  .pl-day-details { padding-inline: 12px; }
  .pl-day-panels { overflow-y: auto; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 10px; }
  .pl-day-records { max-height: 156px; }
  .pl-day-editor { overflow: visible; }
}
</style>
