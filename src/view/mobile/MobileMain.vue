<template>
  <div class="pl-mobile-workspace">
    <main ref="screen" class="mobile-screen">
      <div class="pl-mobile-toolbar">
        <button type="button" class="control" :class="{ 'is-custom': currentRange.custom }" data-action="range" @click="openRange">
          <span class="calendar" aria-hidden="true"></span>{{ currentRange.custom ? "自定义范围" : presetTitle }}
          <i class="caret" aria-hidden="true"></i>
        </button>
        <button type="button" class="primary" :data-action="page === 'bill' ? 'new-bill' : 'new-asset'" @click="openNewRecord">
          {{ page === "bill" ? "＋ 记一笔" : "＋ 登记资产" }}
        </button>
      </div>
      <small aria-label="已应用日期范围">{{ currentRange.start }} ~ {{ currentRange.end }}</small>

      <template v-if="page === 'bill'">
        <section class="summary" aria-label="今日支出与区间汇总">
          <div class="section-head">
            <span>今日支出</span>
            <button type="button" class="icon-button" aria-label="刷新记账数据" data-action="refresh"
              :class="{ 'is-refreshing': refreshingBill }" @click="refreshBookkeeping">↻</button>
          </div>
          <strong class="hero-number">{{ money(todayExpense) }}</strong><small>{{ fullDate(todayKey) }}</small>
          <dl class="period">
            <div><dt class="muted">范围支出</dt><dd><strong>{{ money(rangeTotals.expense) }}</strong></dd></div>
            <div><dt class="muted">范围收入</dt><dd><strong>{{ money(rangeTotals.income) }}</strong></dd></div>
          </dl>
        </section>

        <section class="card">
          <div class="section-head"><h2>最近记录</h2><span class="card-badge">按日期</span></div>
          <section v-for="[date, records] in visibleBillDays" :key="date" class="day-group">
            <button type="button" class="date-link" data-action="day" :data-date="date" @click="showDay(date)">
              <span>{{ dayLabel(date) }} · {{ billDays.get(date)?.length }} 笔</span><span class="arrow" aria-hidden="true">›</span>
            </button>
            <button v-for="record in records" :key="record.id" type="button" class="entry" data-action="edit-bill"
              :data-id="record.id" @click="editBill(record)">
              <span class="mark" aria-hidden="true"><IconDisplay :icon="categoryIcons.get(record.parentName)" :fallback="fallbackIcons[record.parentName] ?? '⋯'" /></span>
              <span class="info"><span>{{ record.parentName }} · {{ record.childName }}</span><small v-if="record.displayTime || record.remark">{{ [record.displayTime, record.remark].filter(Boolean).join(" · ") }}</small></span>
              <strong :class="record.type">{{ record.type === "income" ? "+" : "−" }}{{ money(Math.abs(record.amount)) }}</strong>
            </button>
          </section>
          <p v-if="!filteredBills.length" class="empty">此范围暂无收支记录</p>
          <button v-else-if="hasMore" type="button" class="text-button" data-action="more-records" @click="showMore($event)">查看更多记录</button>
          <p v-else class="list-end">已到底</p>
        </section>

        <section id="statistics" class="card" aria-label="支出趋势">
          <div class="section-head">
            <div class="trend-heading"><h2>支出趋势</h2><small v-if="billPoints.length">橙色标记最近一期</small></div>
            <div class="seg" role="group" aria-label="支出趋势统计粒度">
              <button type="button" class="pill" data-action="period-day" :aria-pressed="period === 'day'" @click="period = 'day'">按天</button>
              <button type="button" class="pill" data-action="period-month" :aria-pressed="period === 'month'" @click="period = 'month'">按月</button>
            </div>
          </div>
          <PillBars :points="billPoints" mobile />
        </section>

        <section id="expense-shares" class="card" aria-label="支出占比">
          <div class="section-head"><h2>支出占比</h2><small id="share-period" class="card-badge">按分类</small></div>
          <small id="share-bounds" class="share-bounds">{{ ranges.bill.start }} ~ {{ ranges.bill.end }}</small>
          <div v-for="{ name, percent } in categoryStats" :key="name" class="category">
            <span>{{ name }}</span><div class="progress"><i :style="{ width: percent + '%' }"></i></div><span>{{ percent }}%</span>
          </div>
          <p v-if="!categoryStats.length" class="empty">暂无分类支出</p>
        </section>
      </template>

      <template v-else>
        <section class="summary" aria-label="总资产">
          <div class="section-head">
            <span>总资产</span>
            <button type="button" class="icon-button" aria-label="刷新资产数据" data-action="refresh"
              :class="{ 'is-refreshing': loadingAssets }" @click="refreshAssets">↻</button>
          </div>
          <template v-if="latestAsset">
            <strong class="hero-number">{{ money(latestAsset.total) }}</strong><small>{{ fullDate(latestAsset.date) }}</small>
          </template>
          <p v-else class="empty">{{ loadingAssets ? "正在读取资产登记" : "暂无资产登记" }}</p>
          <dl v-if="previousAsset" class="period" aria-label="资产分析">
            <div><dt class="muted">较 {{ previousAsset.date.slice(0, 4) === latestAsset?.date.slice(0, 4) ? shortDate(previousAsset.date) : fullDate(previousAsset.date) }}</dt><dd><strong :class="assetChangeTone">{{ signedMoney(assetChange) }}</strong></dd></div>
            <div v-if="previousAsset.total"><dt class="muted">变动比例</dt><dd><strong :class="assetChangeTone">{{ assetChange >= 0 ? "+" : "−" }}{{ Math.abs(assetChange / previousAsset.total * 100).toFixed(2) }}%</strong></dd></div>
          </dl>
        </section>
        <section id="asset-trend" class="card">
          <div class="section-head"><h2>资产走势</h2><small>{{ ranges.assets.custom ? "自定义范围" : "最近一年" }}</small></div>
          <PillBars :points="assetPoints" mobile />
        </section>
        <section id="asset-goal" class="card">
          <div class="section-head"><h2>目标计划</h2><small>{{ goalPercent.toFixed(2) }}%</small></div>
          <div class="progress" role="progressbar" aria-label="资产目标完成率" :aria-valuenow="Math.min(100, goalPercent)"><i :style="{ width: Math.min(100, goalPercent) + '%' }"></i></div>
          <small>目标 {{ amountLabel(assetGoal) }}</small>
        </section>
        <section class="card">
          <div class="section-head"><h2>资产详情</h2><span class="card-badge">按日期</span></div>
          <button v-for="row in visibleAssetRows" :key="row.date" type="button" class="snapshot" data-action="edit-asset"
            :data-date="row.date" @click="editAsset(row)">
            <span class="date">{{ fullDate(row.date) }}</span><strong>{{ money(row.total) }}</strong><span class="arrow" aria-hidden="true">›</span>
          </button>
          <p v-if="!assetRows.length" class="empty">此范围暂无资产记录</p>
          <button v-else-if="hasMore" type="button" class="text-button" data-action="more-records" @click="showMore($event)">查看更多记录</button>
          <p v-else class="list-end">已到底</p>
        </section>
      </template>
    </main>

    <nav class="tabbar" :class="{ 'tabbar-with-ai': enabled }" aria-label="功能导航">
      <button type="button" data-page="bill" :aria-current="page === 'bill' ? 'page' : undefined" @click="switchPage('bill')">记账</button>
      <button type="button" data-page="assets" :aria-current="page === 'assets' ? 'page' : undefined" @click="switchPage('assets')">资产</button>
      <button v-if="enabled" :class="{ 'pl-cloud-unread': unread }" type="button" class="tabbar-ai" :aria-label="unread ? '云导入，有可导入记录' : '云导入'" aria-haspopup="dialog"
        @click="openImport">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M7 18h10a4 4 0 0 0 .8-7.92 6 6 0 0 0-11.6-1.16A4.5 4.5 0 0 0 7 18Z" />
        </svg>
        云导入
      </button>
    </nav>

    <AiImportDialog v-if="showAiImport && aiImportHistory" :setting="settingConfData" :history="aiImportHistory" is-mobile
      :initial-kind="page === 'assets' ? 'asset' : 'bill'" :open-setting="openSettings"
      :on-close="() => showAiImport = false" :on-imported="applyAiImport" />

    <MobileSheet v-if="sheet" :title="sheetTitle" :busy="busy" @close="closeSheet">
      <form v-if="sheet === 'range'" class="pl-mobile-sheet-form" @submit.prevent="applyRange(rangeDraft)">
        <div class="pl-mobile-sheet-body mobile-sheet-body">
          <button type="button" class="control range-choice" data-action="range-preset" :aria-pressed="!rangeDraft.custom"
            :disabled="busy" @click="applyRange(preset)">
            {{ presetTitle }} <small>{{ presetLabel }}</small>
          </button>
          <button type="button" class="control range-choice" data-action="range-custom" :aria-pressed="rangeDraft.custom"
            :disabled="busy" @click="rangeDraft.custom = true">自定义范围 <small v-if="rangeDraft.custom">查询后应用</small></button>
          <div v-if="rangeDraft.custom" class="inline-fields">
            <MobileDateField v-model="rangeDraft.start" label="起始日期" field="start" :disabled="busy" />
            <MobileDateField v-model="rangeDraft.end" label="结束日期" field="end" :disabled="busy" />
          </div>
          <p v-if="rangeError" class="form-error" role="alert">{{ rangeError }}</p>
        </div>
        <div v-if="rangeDraft.custom" class="pl-mobile-sheet-footer mobile-sheet-footer">
          <button type="submit" class="primary" :disabled="busy">查询</button>
        </div>
      </form>

      <div v-else-if="sheet === 'day'" class="pl-mobile-sheet-body mobile-sheet-body">
        <div class="record-meta"><span>支出 <strong>{{ money(dayTotals.expense) }}</strong></span><span>收入 <strong>{{ money(dayTotals.income) }}</strong></span></div>
        <div v-if="dayRecords.length">
          <button v-for="record in dayRecords" :key="record.id" type="button" class="entry" data-action="edit-bill" :data-id="record.id" @click="editBill(record)">
            <span class="mark" aria-hidden="true"><IconDisplay :icon="categoryIcons.get(record.parentName)" :fallback="fallbackIcons[record.parentName] ?? '⋯'" /></span>
            <span class="info"><span>{{ record.parentName }} · {{ record.childName }}</span><small v-if="record.displayTime || record.remark">{{ [record.displayTime, record.remark].filter(Boolean).join(" · ") }}</small></span>
            <strong :class="record.type">{{ record.type === "income" ? "+" : "−" }}{{ money(Math.abs(record.amount)) }}</strong>
          </button>
        </div>
        <p v-else class="empty">当天暂无收支记录</p>
      </div>

      <BookkeepingEdit v-if="sheet === 'bill' || sheet === 'delete-bill'" v-show="sheet === 'bill'" :key="editingBill?.id"
        :conf-data="settingConfData" :initial-record="editingBill" :open-block="openBlock && jumpToBlock"
        :back-to-day="!!detailDate" :busy="busy" :error="billError" is-mobile sheet
        @update="persistBill" @close="finishBillEdit" @delete-record="startDelete('bill')" />
      <LedgerEdit v-if="sheet === 'asset' || sheet === 'delete-asset'" v-show="sheet === 'asset'" :key="editingAsset?.date"
        :conf-data="settingConfData" :ledger-data="editingAsset?.items" :can-delete="!!editingAsset"
        :open-block="openBlock && jumpToBlock" :busy="busy" :error="assetError" is-mobile sheet
        @update="persistAsset" @close="closeSheet" @delete-record="startDelete('asset')" />

      <template v-if="sheet === 'delete-bill' || sheet === 'delete-asset'">
        <div class="pl-mobile-sheet-body mobile-sheet-body">
          <p>删除后将移除此条记录。</p><p v-if="deleteError" class="form-error" role="alert">{{ deleteError }}</p>
        </div>
        <div class="pl-mobile-sheet-footer mobile-sheet-footer">
          <button type="button" class="text-button" :disabled="busy" @click="cancelDelete">取消</button>
          <button type="button" class="primary" data-action="confirm-delete" :disabled="busy" @click="confirmDelete">确认删除</button>
        </div>
      </template>
    </MobileSheet>
  </div>
</template>

<script setup lang="ts">
import currency from "currency.js";
import { computed, nextTick, onMounted, reactive, ref } from "vue";
import { showMessage } from "siyuan";
import { getCurrentDateTime } from "@/api/siyuanApi";
import BookkeepingEdit from "@/components/BookkeepingEdit.vue";
import { useCloudImport } from "../useCloudImport";
import AiImportDialog from "@/components/AiImportDialog.vue";
import LedgerEdit from "@/components/LedgerEdit.vue";
import PillBars from "@/components/bi/PillBars.vue";
import IconDisplay from "@/components/custom/IconDisplay.vue";
import MobileDateField from "@/components/custom/MobileDateField.vue";
import { getAssetLedgerListByDateRange, replaceAssetLedger, saveAssetLedger, type AssetWriteResult } from "@/services/assetLedgerService";
import { deleteBookkeepingRecord, loadBookkeepingRecords, saveBookkeepingRecord, type StoredBookkeepingRecord } from "@/services/bookkeepingService";
import { getRequiredSettingMessage } from "@/utils/pl-utils";
import type { DateRange } from "@/types/date-range";
import MobileSheet from "./MobileSheet.vue";

import type { AiImportHistory, AiImportResult } from "@/services/aiImportService";

const props = defineProps<{
  settingConfData: SettingConfig;
  openBlock?: (id: string) => void;
  openSettings?: () => void;
  aiImportHistory?: AiImportHistory;
}>();
const { enabled, unread, showAiImport, openImport } = useCloudImport(props.settingConfData, props.aiImportHistory);
type Page = "bill" | "assets";
type TimelineRecord = StoredBookkeepingRecord & { id: string };
type AssetRow = { date: string; items: LedgerItem[]; total: number };
type Sheet = "range" | "day" | "bill" | "asset" | "delete-bill" | "delete-asset";

const fallbackIcons: Record<string, string> = { 餐饮: "🍜", 交通: "🚕", 购物: "🛍️", 收入: "💼" };
const pageSizes = { bill: 5, assets: 3 };
const visibleCounts = reactive({ ...pageSizes });
const page = ref<Page>("bill");
const period = ref<"day" | "month">("day");
const screen = ref<HTMLElement>();
const today = ref(new Date());
const todayKey = computed(() => dateKey(today.value));
const yesterdayKey = computed(() => dateKey(shiftDays(today.value, -1)));
const billPreset = computed<DateRange>(() => ({ start: dateKey(shiftDays(today.value, -29)), end: todayKey.value, custom: false }));
const assetPreset = computed<DateRange>(() => {
  const start = new Date(today.value);
  start.setFullYear(start.getFullYear() - 1);
  if (start.getMonth() !== today.value.getMonth()) start.setDate(0);
  return { start: dateKey(start), end: todayKey.value, custom: false };
});
const ranges = reactive({ bill: billPreset.value, assets: assetPreset.value });
const currentRange = computed(() => ranges[page.value]);
const preset = computed(() => page.value === "bill" ? billPreset.value : assetPreset.value);
const presetTitle = computed(() => page.value === "bill" ? "最近一月" : "最近一年");
const presetLabel = computed(() => {
  const { start, end } = preset.value;
  return start.slice(0, 4) === end.slice(0, 4) ? `${start.slice(5)} ~ ${end.slice(5)}` : `${start} ~ ${end}`;
});
const bookkeeping = ref<TimelineRecord[]>([]);
const allLatestAssets = ref<LedgerItem[]>([]);
const filteredAssets = ref<LedgerItem[]>([]);
const refreshingBill = ref(false);
const loadingAssets = ref(false);
let bookkeepingRevision = 0;
let assetRevision = 0;
let assetsLoaded = false;
const sheet = ref<Sheet | null>(null);
const rangeDraft = ref<DateRange>({ ...billPreset.value });
const rangeError = ref("");
const billError = ref("");
const assetError = ref("");
const deleteError = ref("");
const detailDate = ref("");
const editingBill = ref<TimelineRecord>();
const editingAsset = ref<AssetRow>();
const busy = ref(false);
const sheetTitle = computed(() => {
  switch (sheet.value) {
    case "range": return "日期范围";
    case "day": return `${fullDate(detailDate.value)} 收支明细`;
    case "bill": return editingBill.value ? "编辑记录" : "记一笔";
    case "asset": return editingAsset.value ? "修改资产记录" : "登记资产";
    case "delete-bill": return "删除记账记录？";
    case "delete-asset": return "删除资产记录？";
    default: return "";
  }
});

function dateKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, "0")).join("-");
}
function shiftDays(date: Date, days: number) {
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + days);
  return shifted;
}
function shortDate(date: string) {
  return date.slice(5).split("-").map(Number).join("/");
}
function fullDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${year}年${month}月${day}日`;
}
function dayLabel(date: string) {
  if (date === todayKey.value) return `今天 · ${shortDate(date)}`;
  if (date === yesterdayKey.value) return `昨天 · ${shortDate(date)}`;
  return date.slice(0, 4) === todayKey.value.slice(0, 4) ? shortDate(date) : fullDate(date);
}
function money(value: number) {
  return currency(value, { symbol: "" }).format();
}
function amountLabel(value: number) {
  return value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
}
function signedMoney(value: number) {
  return `${value >= 0 ? "+" : "−"}${money(Math.abs(value))}`;
}
function inRange(date: string | undefined, range: DateRange) {
  return !!date && date >= range.start && date <= range.end;
}
function group<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const name = key(row);
    const values = groups.get(name);
    if (values) values.push(row);
    else groups.set(name, [row]);
  }
  return groups;
}
function sumBills(records: TimelineRecord[]) {
  const totals = { income: 0, expense: 0 };
  for (const record of records) {
    if (record.type === "expense" || record.type === "income") {
      totals[record.type] = currency(totals[record.type]).add(Math.abs(record.amount)).value;
    }
  }
  return totals;
}
function toTimeline(record: StoredBookkeepingRecord, index = 0): TimelineRecord {
  return { ...record, id: record.blockId || `${record.date}-${index}` };
}
function sortBills(records: TimelineRecord[]) {
  return records.sort((a, b) => b.date.localeCompare(a.date)
    || (b.displayTime || "").localeCompare(a.displayTime || "")
    || (b.createdAt || "").localeCompare(a.createdAt || ""));
}
function assetRowsByDate(records: LedgerItem[]): AssetRow[] {
  return [...group(records.filter(item => !!item.time), item => item.time!)]
    .map(([date, items]) => ({ date, items, total: items.reduce((total, item) => currency(total).add(item.amount).value, 0) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

const categoryIcons = computed(() => {
  try {
    const config: LedgerItem[] = JSON.parse(props.settingConfData.bookkeepingConfig || "[]");
    return new Map(config.map(item => [item.name, item.icon]));
  } catch {
    return new Map<string, string>();
  }
});
const filteredBills = computed(() => bookkeeping.value.filter(record => inRange(record.date, ranges.bill)));
const billDays = computed(() => group(filteredBills.value, record => record.date));
const visibleBillDays = computed(() => group(filteredBills.value.slice(0, visibleCounts.bill), record => record.date));
const dayRecords = computed(() => billDays.value.get(detailDate.value) ?? []);
const dayTotals = computed(() => sumBills(dayRecords.value));
const rangeTotals = computed(() => sumBills(filteredBills.value));
const todayExpense = computed(() => sumBills(bookkeeping.value.filter(record => record.date === todayKey.value)).expense);
const outgoing = computed(() => filteredBills.value.filter(record => record.type === "expense"));
const billPoints = computed(() => {
  const buckets = group(outgoing.value, record => period.value === "day" ? record.date : record.date.slice(0, 7));
  const rows = [...buckets].sort(([a], [b]) => a.localeCompare(b));
  const multipleYears = rows[0]?.[0].slice(0, 4) !== rows.at(-1)?.[0].slice(0, 4);
  return rows.map(([date, records]) => {
    const value = sumBills(records).expense;
    return {
      label: period.value === "day" ? shortDate(date) : `${Number(date.slice(5))}月`,
      year: multipleYears ? date.slice(0, 4) : undefined,
      value,
      amount: amountLabel(value),
      detail: `${date} · 支出 ${money(value)}`,
    };
  });
});
const categoryStats = computed(() => {
  const total = rangeTotals.value.expense;
  if (!total) return [];
  return [...group(outgoing.value, record => record.parentName)]
    .map(([name, records]) => ({ name, amount: sumBills(records).expense }))
    .sort((a, b) => b.amount - a.amount)
    .map(({ name, amount }) => ({ name, percent: Math.round(amount / total * 100) }));
});
const assetRows = computed(() => assetRowsByDate(filteredAssets.value));
const visibleAssetRows = computed(() => assetRows.value.slice(0, visibleCounts.assets));
const latestAssetRows = computed(() => assetRowsByDate(allLatestAssets.value));
const latestAsset = computed(() => latestAssetRows.value[0]);
const previousAsset = computed(() => latestAssetRows.value[1]);
const assetChange = computed(() => currency(latestAsset.value?.total ?? 0).subtract(previousAsset.value?.total ?? 0).value);
const assetChangeTone = computed(() => assetChange.value >= 0 ? "income" : "expense");
const assetGoal = computed(() => currency(props.settingConfData.planNum || "1000000").value);
const goalPercent = computed(() => assetGoal.value > 0 ? Math.max(0, (latestAsset.value?.total ?? 0) / assetGoal.value * 100) : 0);
const assetPoints = computed(() => {
  const rows = assetRows.value.slice(0, 6).reverse();
  const multipleYears = rows[0]?.date.slice(0, 4) !== rows.at(-1)?.date.slice(0, 4);
  return rows.map(({ date, total }) => ({
    label: shortDate(date), year: multipleYears ? date.slice(0, 4) : undefined,
    value: total, amount: Math.abs(total) >= 10000 ? `${(total / 10000).toFixed(1)}万` : amountLabel(total),
    detail: `${date} · 总资产 ${money(total)}`,
  }));
});
const hasMore = computed(() => page.value === "bill" ? filteredBills.value.length > visibleCounts.bill : assetRows.value.length > visibleCounts.assets);

async function readClock() {
  const { dateObj } = await getCurrentDateTime();
  if (dateKey(dateObj) !== todayKey.value) assetsLoaded = false;
  today.value = dateObj;
  if (!ranges.bill.custom) ranges.bill = billPreset.value;
  if (!ranges.assets.custom) ranges.assets = assetPreset.value;
}

async function refreshBookkeeping() {
  if (refreshingBill.value) return;
  const revision = bookkeepingRevision;
  refreshingBill.value = true;
  try {
    await readClock();
    if (getRequiredSettingMessage(props.settingConfData, "bookkeeping")) return;
    const { records, error } = await loadBookkeepingRecords(props.settingConfData);
    if (revision !== bookkeepingRevision) return;
    if (error) showMessage(error, 3000, "error");
    else bookkeeping.value = sortBills(records.map(toTimeline));
  } catch (error) {
    console.error("读取记账数据失败", error);
    showMessage("读取记账数据失败", 3000, "error");
  } finally {
    refreshingBill.value = false;
  }
}

async function loadAssets(range: DateRange): Promise<boolean> {
  const revision = ++assetRevision;
  loadingAssets.value = true;
  try {
    const { start, end } = assetPreset.value;
    const latest = getAssetLedgerListByDateRange(props.settingConfData, start, end);
    const filtered = range.custom ? getAssetLedgerListByDateRange(props.settingConfData, range.start, range.end) : latest;
    const [latestRows, rangeRows] = await Promise.all([latest, filtered]);
    if (revision !== assetRevision) return false;
    allLatestAssets.value = latestRows;
    filteredAssets.value = rangeRows;
    ranges.assets = { ...range };
    assetsLoaded = true;
    return true;
  } catch (error) {
    if (revision === assetRevision) {
      console.error("读取资产数据失败", error);
      showMessage("读取资产数据失败", 3000, "error");
    }
    return false;
  } finally {
    if (revision === assetRevision) loadingAssets.value = false;
  }
}
async function refreshAssets() {
  if (loadingAssets.value) return;
  try {
    await readClock();
    if (!busy.value && !loadingAssets.value) await loadAssets(ranges.assets);
  } catch (error) {
    console.error("读取资产日期失败", error);
    showMessage("读取资产数据失败", 3000, "error");
  }
}
function switchPage(next: Page) {
  if (page.value === next) return;
  page.value = next;
  if (screen.value) screen.value.scrollTop = 0;
  if (next === "assets" && !assetsLoaded) void refreshAssets();
}
async function showMore(event: MouseEvent) {
  const previousCount = visibleCounts[page.value];
  visibleCounts[page.value] += pageSizes[page.value];
  if (event.detail !== 0) return;
  await nextTick();
  screen.value?.querySelectorAll<HTMLButtonElement>(page.value === "bill" ? ".entry" : ".snapshot")[previousCount]?.focus();
}
function openRange() {
  rangeDraft.value = { ...currentRange.value };
  rangeError.value = "";
  sheet.value = "range";
}
async function applyRange(range: DateRange) {
  if (busy.value) return;
  if (!range.start || !range.end || range.start > range.end) {
    rangeError.value = "结束日期需晚于或等于起始日期";
    return;
  }
  if (page.value === "assets") {
    busy.value = true;
    try {
      if (!await loadAssets(range)) {
        rangeError.value = "未能应用日期范围，请重试。";
        return;
      }
    } finally {
      busy.value = false;
    }
  } else ranges.bill = { ...range };
  visibleCounts[page.value] = pageSizes[page.value];
  closeSheet();
}
function closeSheet() {
  if (busy.value) return;
  sheet.value = null;
  detailDate.value = "";
  editingBill.value = undefined;
  editingAsset.value = undefined;
}
function showDay(date: string) {
  detailDate.value = date;
  sheet.value = "day";
}
function editBill(record: TimelineRecord) {
  billError.value = "";
  editingBill.value = record;
  sheet.value = "bill";
}
function editAsset(row: AssetRow) {
  assetError.value = "";
  editingAsset.value = row;
  sheet.value = "asset";
}
function openNewRecord() {
  const message = getRequiredSettingMessage(props.settingConfData, page.value === "bill" ? "bookkeeping" : "asset");
  if (message) {
    showMessage(message, 3000, "error");
    return;
  }
  if (page.value === "bill") {
    billError.value = "";
    editingBill.value = undefined;
    sheet.value = "bill";
  } else {
    editingAsset.value = undefined;
    assetError.value = "";
    sheet.value = "asset";
  }
}
function finishBillEdit() {
  if (busy.value) return;
  if (detailDate.value) {
    editingBill.value = undefined;
    sheet.value = "day";
  } else closeSheet();
}
function jumpToBlock(id: string) {
  if (busy.value) return;
  closeSheet();
  props.openBlock?.(id);
}
function cancelDelete() {
  sheet.value = sheet.value === "delete-bill" ? "bill" : "asset";
}
function startDelete(type: "bill" | "asset") {
  deleteError.value = "";
  sheet.value = type === "bill" ? "delete-bill" : "delete-asset";
}
async function persistBill(record: BookkeepingRecord) {
  if (busy.value) return;
  const previous = editingBill.value;
  if (previous && !previous.blockId) {
    billError.value = "未找到记账记录块，无法修改。";
    return;
  }
  billError.value = "";
  busy.value = true;
  const result = await saveBookkeepingRecord({ ...previous, ...record }, props.settingConfData, previous).finally(() => { busy.value = false; });
  if (!result) {
    billError.value = "未能保存记录，请重试。";
    return;
  }

  // 跨月修改可能创建新的块 ID，列表中用新块替换原块。
  bookkeepingRevision++;
  const saved = toTimeline(result);
  bookkeeping.value = sortBills([saved, ...bookkeeping.value.filter(item => item.id !== previous?.id && item.id !== saved.id)]);
  finishBillEdit();
}
function applyAssetWrite(result: AssetWriteResult) {
  // 使用写入接口返回的整年记录，避免 SQL 索引尚未刷新时读回旧值。
  assetRevision++;
  loadingAssets.value = false;
  allLatestAssets.value = allLatestAssets.value.filter(item => !item.time?.startsWith(result.year))
    .concat(result.records.filter(item => inRange(item.time, assetPreset.value)));
  filteredAssets.value = filteredAssets.value.filter(item => !item.time?.startsWith(result.year))
    .concat(result.records.filter(item => inRange(item.time, ranges.assets)));
}

function applyAiImport(result: AiImportResult) {
  if (result.bills.length) {
    bookkeepingRevision++;
    const imported = result.bills.map((record, index) => toTimeline(record, index));
    const ids = new Set(imported.map(record => record.id));
    bookkeeping.value = sortBills([...bookkeeping.value.filter(record => !ids.has(record.id)), ...imported]);
  }
  result.assets.forEach(applyAssetWrite);
}
async function persistAsset(items: LedgerItem[], deleting = false) {
  if (busy.value) return;
  const original = editingAsset.value;
  const date = original?.date ?? items[0]?.time;
  if (!date) return;
  const year = date.slice(0, 4);
  busy.value = true;
  assetError.value = "";
  try {
    if (!original && (assetRows.value.some(row => row.date === date)
      || latestAssetRows.value.some(row => row.date === date)
      || (await getAssetLedgerListByDateRange(props.settingConfData, date, date)).length)) {
      assetError.value = "当天已有登记，请选择其他日期或编辑已有记录。";
      return;
    }
    const saved = original
      ? await replaceAssetLedger(props.settingConfData, year, original.items, items)
      : await saveAssetLedger(props.settingConfData, year, items);
    if (!saved) throw new Error("资产表格未能更新");
    applyAssetWrite(saved);
    showMessage(deleting ? "删除成功" : "保存成功", 2000, "info");
    busy.value = false;
    closeSheet();
  } catch (error) {
    console.error("更新资产记录失败", error);
    if (deleting) deleteError.value = "资产记录更新未完成，请刷新确认。";
    else assetError.value = "资产记录更新未完成，请刷新确认。";
  } finally {
    busy.value = false;
  }
}
async function confirmDelete() {
  if (busy.value) return;
  if (sheet.value === "delete-asset") {
    await persistAsset([], true);
    return;
  }
  const record = editingBill.value;
  if (!record?.blockId) {
    deleteError.value = "未找到记账记录块，无法删除。";
    return;
  }
  busy.value = true;
  const deleted = await deleteBookkeepingRecord(record.blockId).finally(() => { busy.value = false; });
  if (!deleted) {
    deleteError.value = "记账删除失败，请重试。";
    return;
  }
  bookkeepingRevision++;
  bookkeeping.value = bookkeeping.value.filter(item => item.id !== record.id);
  showMessage("记账删除成功", 2000, "info");
  finishBillEdit();
}

onMounted(refreshBookkeeping);
</script>

<style scoped src="./mobile-main.css"></style>
