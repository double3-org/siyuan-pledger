<!-- 记账页左侧展示组件，用于PC端左侧记账展示 -->
<template>
  <div class="pl-bookkeeping-latest-main">
    <PCTotalCard label="今日支出" :value="recentAmountText" :date="currentDateText" @refresh="refreshBookkeepingRecords" />

    <div class="pl-bookkeeping-section">
      <h2>最近记录</h2>
      <span>按日期</span>
    </div>

    <!-- 记账列表 -->
    <div class="pl-bookkeeping-bill-list">
      <p v-if="visibleBillGroups.length === 0" class="pl-pc-empty">暂无记账记录</p>
      <template v-else>
        <section v-for="group in visibleBillGroups" :key="group.date" class="pl-bookkeeping-date-card">
          <div class="pl-bookkeeping-date">{{ group.dateLabel }}</div>

          <button v-for="item in group.records" :key="item.id" type="button" class="pl-bookkeeping-record"
            :title="[item.parentName, item.childName, item.remark].filter(Boolean).join(' · ')" @click="editBookkeepingItem(item)">
            <div class="pl-bookkeeping-icon">
              <IconDisplay :icon="item.icon" fallback="•" />
            </div>
            <div class="pl-bookkeeping-record-body">
              <div class="pl-bookkeeping-record-title">{{ item.parentName }} · {{ item.childName }}</div>
              <div v-if="item.displayTime || item.remark" class="pl-bookkeeping-record-desc">
                {{ [item.displayTime, item.remark].filter(Boolean).join(" · ") }}
              </div>
            </div>
            <div class="pl-bookkeeping-record-amount" :class="{ income: item.type === 'income' }">
              {{ item.type === 'expense' ? '−' : '+' }}{{ formatAmount.format(item.amount) }}
            </div>
          </button>
        </section>

        <button v-if="hasMoreBills" type="button" class="pl-bookkeeping-more" @click="showMoreBills">
          查看更多记录
        </button>
        <div v-else class="pl-bookkeeping-end">
          到底了，没有更多了
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { showMessage } from 'siyuan';
import BookkeepingEdit from './BookkeepingEdit.vue';
import IconDisplay from "@/components/custom/IconDisplay.vue";
import PCTotalCard from "./PCTotalCard.vue";
import { alert } from "../utils/dialog-utils"
import { getRequiredSettingMessage } from "@/utils/pl-utils";
import {
  getCurrentDateTime,
} from '@/api/siyuanApi';
import {
  deleteBookkeepingRecord as deleteBookkeepingRecordService,
  loadBookkeepingRecords,
  saveBookkeepingRecord as saveBookkeepingRecordService,
} from '@/services/bookkeepingService';

const emit = defineEmits<{
  (e: "records-changed", records: TimelineRecord[]): void
}>();

const props = defineProps<{
  openBlock?: (id: string) => void,
  settingConfData: SettingConfig, // 配置数据
}>();

type TimelineRecord = BookkeepingRecord & {
  id: string;
  icon: string;
  displayTime: string;
  blockId?: string;
  documentId?: string;
  createdAt?: string;
}

const billPageSize = 5;
const visibleDayCount = ref(billPageSize);
const billRecords = ref<TimelineRecord[]>([]);
const currentDateText = ref("");
const formatAmount = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let refreshing = false;

onMounted(refreshBookkeepingRecords);

const billGroups = computed(() => {
  const groupMap = new Map<string, TimelineRecord[]>();
  for (const record of billRecords.value) {
    const list = groupMap.get(record.date) || [];
    list.push(record);
    groupMap.set(record.date, list);
  }

  return Array.from(groupMap.entries())
    .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
    .map(([date, records]) => ({ date, dateLabel: formatDateLabel(date), records }));
});

const visibleBillGroups = computed(() => billGroups.value.slice(0, visibleDayCount.value));
const hasMoreBills = computed(() => visibleDayCount.value < billGroups.value.length);
const recentAmountText = computed(() => {
  const total = billRecords.value.filter(record => record.date === currentDateText.value && record.type === "expense").reduce((sum, record) => {
    return sum + record.amount;
  }, 0);
  return formatAmount.format(Math.abs(total));
});
const bookkeepingIconMap = computed(() => {
  const iconMap = new Map<string, string>();
  try {
    const config = JSON.parse(props.settingConfData.bookkeepingConfig || "[]");
    if (!Array.isArray(config)) return iconMap;

    config.forEach((item: LedgerItem) => {
      if (item?.name && item?.icon) iconMap.set(item.name, item.icon);
    });
  } catch (error) {
    console.error("记账配置图标解析失败", error);
  }
  return iconMap;
});

// 刷新日期和记录，避免重复点击发出并行请求。
async function refreshBookkeepingRecords() {
  if (refreshing) return;
  refreshing = true;
  try {
    currentDateText.value = (await getCurrentDateTime()).date;
    await initBookkeepingRecords();
  } finally {
    refreshing = false;
  }
}

// 新增记账记录
const addBookkeepingItem = () => {
  const validationMessage = getRequiredSettingMessage(props.settingConfData, "bookkeeping");
  if (validationMessage) {
    showMessage(validationMessage, 3000, "error");
    return;
  }
  const bookkeepingEditDialog = alert(BookkeepingEdit, {
    title: "记一笔",
    width: "min(520px, 92vw)",
    height: "auto",
    props: {
      confData: props.settingConfData,
      onUpdate: async (record: BookkeepingRecord) => {
        const savedRecord = await saveBookkeepingRecordService(record, props.settingConfData);
        if (savedRecord) {
          upsertBillRecord(toTimelineRecord(savedRecord));
          emitRecordsChanged();
          bookkeepingEditDialog?.destroy();
        }
      },
      onSaveAgain: async (record: BookkeepingRecord, reset: () => void) => {
        const savedRecord = await saveBookkeepingRecordService(record, props.settingConfData);
        if (savedRecord) {
          upsertBillRecord(toTimelineRecord(savedRecord));
          emitRecordsChanged();
          reset();
        }
      }
    }
  });
}

defineExpose({ addBookkeepingItem, updateBookkeepingRecord, deleteBookkeepingRecord, applyImportedRecords });

// 编辑已有记录时更新原块，不新增一条记录
const editBookkeepingItem = (item: TimelineRecord) => {
  const bookkeepingEditDialog = alert(BookkeepingEdit, {
    title: "编辑记录",
    width: "min(520px, 92vw)",
    height: "auto",
    props: {
      confData: props.settingConfData,
      initialRecord: item,
      openBlock: props.openBlock && ((id: string) => {
        bookkeepingEditDialog?.destroy();
        props.openBlock?.(id);
      }),
      onUpdate: async (record: BookkeepingRecord) => {
        if (await updateBookkeepingRecord(item.id, record)) bookkeepingEditDialog?.destroy();
      },
      onDeleteRecord: async () => {
        if (await deleteBookkeepingRecord(item.id)) bookkeepingEditDialog?.destroy();
      },
    }
  });
}

// 初始化记账记录
async function initBookkeepingRecords(): Promise<void> {
  if (getRequiredSettingMessage(props.settingConfData, "bookkeeping")) {
    billRecords.value = [];
    emitRecordsChanged();
    return;
  }

  const { records, error } = await loadBookkeepingRecords(props.settingConfData);
  if (error) {
    showMessage(error, 3000, "error");
    return;
  }
  billRecords.value = records.map(toTimelineRecord).sort(sortBillRecord);
  emitRecordsChanged();
}

function toTimelineRecord(
  record: BookkeepingRecord & { blockId?: string; documentId?: string; displayTime?: string; createdAt?: string },
  index = 0,
): TimelineRecord {
  return {
    ...record,
    id: record.blockId || `${record.date}-${index}`,
    icon: getCategoryIcon(record.parentName),
    displayTime: record.displayTime || "",
    documentId: record.documentId,
    createdAt: record.createdAt,
  };
}

function upsertBillRecord(record: TimelineRecord, previousId = record.id): void {
  billRecords.value = [
    record,
    ...billRecords.value.filter(item => item.id !== previousId && item.id !== record.id),
  ].sort(sortBillRecord);
}

function emitRecordsChanged(): void {
  emit("records-changed", billRecords.value);
}

function applyImportedRecords(records: Parameters<typeof toTimelineRecord>[0][]) {
  const imported = records.map((record, index) => toTimelineRecord(record, index));
  const ids = new Set(imported.map(record => record.id));
  billRecords.value = [...billRecords.value.filter(record => !ids.has(record.id)), ...imported].sort(sortBillRecord);
  emitRecordsChanged();
}

async function updateBookkeepingRecord(id: string, record: BookkeepingRecord): Promise<boolean> {
  const previous = billRecords.value.find(item => item.id === id);
  if (!previous?.blockId) {
    showMessage("未找到记账记录块，无法修改", 2000, "error");
    return false;
  }

  const savedRecord = await saveBookkeepingRecordService({ ...previous, ...record }, props.settingConfData, previous);
  if (!savedRecord) return false;

  // 修改日期可能移动到另一份文档，保存成功后用新块替换原记录。
  upsertBillRecord(toTimelineRecord(savedRecord), previous.id);
  emitRecordsChanged();
  return true;
}

async function deleteBookkeepingRecord(id: string): Promise<boolean> {
  const record = billRecords.value.find(item => item.id === id);
  if (!record?.blockId) {
    showMessage("未找到记账记录块，无法删除", 2000, "error");
    return false;
  }

  if (!window.confirm("确定删除这条记账记录吗？")) return false;

  const isDeleted = await deleteBookkeepingRecordService(record.blockId);
  if (!isDeleted) {
    showMessage("记账删除失败", 2000, "error");
    return false;
  }

  billRecords.value = billRecords.value.filter(item => item.id !== id);
  emitRecordsChanged();
  showMessage("记账删除成功", 2000, "info");
  return true;
}

function sortBillRecord(a: TimelineRecord, b: TimelineRecord): number {
  const dateCompare = b.date.localeCompare(a.date);
  if (dateCompare !== 0) return dateCompare;
  return (b.createdAt || b.displayTime).localeCompare(a.createdAt || a.displayTime);
}

// 每次多展示 5 天
const showMoreBills = () => {
  visibleDayCount.value += billPageSize;
}

function formatDateLabel(date: string): string {
  const dateObj = new Date(`${date}T00:00:00`);
  if (!currentDateText.value) return date.slice(5);

  const today = new Date(`${currentDateText.value}T00:00:00`);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const monthDay = `${dateObj.getMonth() + 1}月${dateObj.getDate()}日`;

  if (isSameDate(dateObj, today)) return `今天 · ${monthDay}`;
  if (isSameDate(dateObj, yesterday)) return `昨天 · ${monthDay}`;
  if (dateObj.getFullYear() !== today.getFullYear()) return `${dateObj.getFullYear()} · ${monthDay}`;

  const weekText = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][dateObj.getDay()];
  return `${monthDay} ${weekText}`;
}

function isSameDate(left: Date, right: Date): boolean {
  return left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate();
}

function getCategoryIcon(parentName: string): string {
  return bookkeepingIconMap.value.get(parentName) || "•";
}

</script>

<style scoped lang="css">
.pl-bookkeeping-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 18px 0 16px;
}

.pl-bookkeeping-section h2 {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
}

.pl-bookkeeping-section > span {
  padding: 2px 10px;
  color: var(--pledger-on-tone, white);
  background: var(--pl-pc-accent);
  border-radius: 999px;
  font-size: 12px;
  line-height: 20px;
}

.pl-bookkeeping-bill-list {
  display: grid;
  gap: 10px;
}

.pl-bookkeeping-date-card {
  min-width: 0;
  padding: 12px;
  background: var(--pl-pc-soft);
  border-radius: 12px;
}

.pl-bookkeeping-date {
  color: var(--pl-pc-muted);
  font-size: 12px;
}

.pl-bookkeeping-record {
  width: 100%;
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 16px 0;
  color: var(--pl-pc-ink);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--pl-pc-line);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.pl-bookkeeping-record:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.pl-bookkeeping-record:hover .pl-bookkeeping-record-title {
  text-decoration: underline;
}

.pl-bookkeeping-icon {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  color: var(--pledger-ink, inherit);
  background: var(--pledger-tint, color-mix(in srgb, #edf1f7 86%, var(--pl-pc-soft)));
  border-radius: 11px;
}

.pl-bookkeeping-icon :deep(svg),
.pl-bookkeeping-icon :deep(.pl-icon-text) {
  width: 1rem;
  height: 1rem;
}

.pl-bookkeeping-record-body > div {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pl-bookkeeping-record-title {
  font-size: 14px;
  font-weight: 700;
}

.pl-bookkeeping-record-desc {
  margin-top: 5px;
  color: var(--pl-pc-muted);
  font-size: 12px;
}

.pl-bookkeeping-record-amount {
  color: var(--pl-pc-expense);
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.pl-bookkeeping-record-amount.income {
  color: var(--pl-pc-income);
}

.pl-bookkeeping-more,
.pl-bookkeeping-end {
  padding: 12px 0;
  color: var(--pl-pc-muted);
  font: inherit;
  text-align: center;
}

.pl-bookkeeping-more {
  color: var(--pl-pc-accent);
  background: transparent;
  border: 0;
  cursor: pointer;
}

.pl-bookkeeping-more:hover {
  text-decoration: underline;
}
</style>
