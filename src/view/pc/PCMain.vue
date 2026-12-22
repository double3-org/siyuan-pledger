<template>
  <div class="pl-pc-main">
    <aside class="pl-pc-main-left">
      <div class="pl-pc-navigation">
        <nav class="pl-pc-tabs" aria-label="账本页面">
          <button v-for="page in pages" :key="page.id" type="button"
            :aria-current="activePage === page.id ? 'page' : undefined" @click="activePage = page.id">{{ page.title }}</button>
        </nav>
        <button v-if="enabled" :class="{ 'pl-cloud-unread': unread }" type="button" class="pl-pc-ai" :aria-label="unread ? '云导入，有可导入记录' : '云导入'" title="云导入" aria-haspopup="dialog"
          @click="openImport">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M7 18h10a4 4 0 0 0 .8-7.92 6 6 0 0 0-11.6-1.16A4.5 4.5 0 0 0 7 18Z" />
          </svg>
          <span class="pl-pc-ai-label">云导入</span>
        </button>
      </div>

      <template v-if="activePage === 'bookkeeping'">
        <BookkeepingLatest ref="bookkeepingSidebar" :open-block="openBlock" :settingConfData="settingConfData"
          @records-changed="bookkeepingRecords = $event" />
      </template>
      <template v-else-if="activePage === 'asset'">
        <AssetLatest ref="assetSidebar" :open-block="openBlock" :settingConfData="settingConfData" :latestLedgerList="latestLedgerList"
          :accountTotal="accountTotal" :accountDate="accountDate" :isMobile="false" @initData="loadAssets(undefined, $event)" />
        <section class="pl-pc-side-card pl-pc-asset-trend">
          <div class="pl-pc-card-title">资产走势 <span>{{ assetRange.custom ? '自定义范围' : '最近一年' }}</span></div>
          <PillBars v-if="assetPoints.length" :points="assetPoints" compact />
          <p v-else class="pl-pc-empty">当前范围内暂无资产登记</p>
        </section>
        <section class="pl-pc-side-card pl-pc-analysis">
          <div class="pl-pc-card-title">资产分析</div>
          <template v-if="secondDate">
            <strong>{{ signedAmount(accountDiff) }}</strong>
            <small>较{{ shortDate(secondDate) }} {{ signedPercent(rateDiff) }}</small>
          </template>
          <p v-else class="pl-pc-empty">登记两个不同日期的资产后可查看变化</p>
        </section>
        <section class="pl-pc-side-card">
          <div class="pl-pc-card-title">目标计划 <span>{{ (planRate * 100).toFixed(2) }}%</span></div>
          <div class="pl-pc-track" role="progressbar" aria-label="资产目标完成率"
            :aria-valuenow="Math.min(100, Math.max(0, planRate * 100))"><i :style="{ width: `${Math.min(100, Math.max(0, planRate * 100))}%` }"></i></div>
          <small>目标 {{ targetAmount.toLocaleString('zh-CN') }}</small>
        </section>
      </template>
      <div v-else ref="maintenanceSidebar"></div>
    </aside>

    <main class="pl-pc-main-right">
      <template v-if="activePage === 'bookkeeping'">
        <header class="pl-pc-header">
          <span>已应用 {{ billRangeLabel }}<template v-if="bookkeepingUpdatedAt"> · 更新于今天 {{ bookkeepingUpdatedAt }}</template></span>
          <div class="pl-pc-actions">
            <RangeFilter preset-label="最近一月" :preset="billPreset" :range="billRange" @apply="billRange = $event" />
            <button type="button" class="pl-pc-primary" @click="bookkeepingSidebar?.addBookkeepingItem()">＋ 记一笔</button>
          </div>
        </header>

        <div class="pl-pc-stats">
          <section v-for="item in bookkeepingSummary" :key="item.title" class="pl-pc-card pl-pc-stat">
            <div class="pl-pc-stat-title"><span class="pl-pc-stat-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path :d="item.icon" /></svg>
            </span>{{ item.title }}</div>
            <strong>{{ item.value.split('.')[0] }}<span v-if="item.value.includes('.')">.{{ item.value.split('.')[1] }}</span></strong>
            <small>{{ item.caption }} <b v-if="item.change" :class="item.tone">{{ item.change }}</b></small>
          </section>
        </div>

        <div class="pl-pc-charts">
          <section class="pl-pc-card">
            <div class="pl-pc-card-title">收支趋势
              <div class="pl-pc-period" role="group" aria-label="收支趋势统计粒度">
                <button type="button" :aria-pressed="trendMode === 'day'" @click="trendMode = 'day'">按天</button>
                <button type="button" :aria-pressed="trendMode === 'month'" @click="trendMode = 'month'">按月</button>
              </div>
            </div>
            <PillBars :points="billPoints" />
          </section>
          <section class="pl-pc-card">
            <div class="pl-pc-card-title">支出占比 <span class="pl-pc-pill">按分类</span></div>
            <div v-if="categoryStats.length" class="pl-pc-categories">
              <div v-for="item in categoryStats" :key="item.name" :title="formatAmount(item.amount)">
                <span>{{ item.name }}</span><div class="pl-pc-track"><i :style="{ width: `${item.percent}%` }"></i></div>
                <span>{{ Math.round(item.percent) }}%</span>
              </div>
            </div>
            <p v-else class="pl-pc-empty">暂无分类支出</p>
          </section>
        </div>

        <section class="pl-pc-card">
          <div class="pl-pc-card-title">收支明细</div>
          <div v-if="billRows.length" class="pl-pc-table-scroll">
            <table class="pl-pc-table">
              <thead><tr><th>日期</th><th>支出</th><th>收入</th><th v-for="name in categoryNames" :key="name">{{ name }}</th></tr></thead>
              <tbody>
                  <tr v-for="row in billRows" :key="row.date">
                    <th scope="row"><button type="button" class="pl-pc-cell-button pl-pc-asset-date"
                      aria-haspopup="dialog"
                      :aria-label="`查看 ${row.date} 的收支记录`"
                      @click="showBillDate(row.date)">{{ shortDate(row.date) }}</button></th>
                    <td>{{ formatAmount(row.expense) }}</td><td>{{ formatAmount(row.income) }}</td>
                    <td v-for="name in categoryNames" :key="name">{{ formatAmount(row.categories.get(name) ?? 0) }}</td>
                  </tr>
              </tbody>
              <tfoot><tr><th scope="row">总计</th><td>{{ formatAmount(rangeTotals.expense) }}</td><td>{{ formatAmount(rangeTotals.income) }}</td>
                <td v-for="name in categoryNames" :key="name">{{ formatAmount(categoryAmounts.get(name) ?? 0) }}</td></tr></tfoot>
            </table>
          </div>
          <p v-else class="pl-pc-empty">当前日期范围内没有记账记录</p>
        </section>
      </template>

      <template v-else-if="activePage === 'asset'">
        <header class="pl-pc-header">
          <span>已应用 {{ assetRange.start }} ~ {{ assetRange.end }}</span>
          <div class="pl-pc-actions">
            <RangeFilter preset-label="最近一年" :preset="assetPreset" :range="assetRange" @apply="loadAssets($event)" />
            <button type="button" class="pl-pc-primary" @click="assetSidebar?.addLedgerItem()">＋ 登记资产</button>
          </div>
        </header>
        <section class="pl-pc-card">
          <div class="pl-pc-card-title">资产详情</div>
          <div v-if="assetRows.length" class="pl-pc-table-scroll">
            <table class="pl-pc-table">
              <thead><tr><th>日期</th><th>总资产</th><th v-for="name in assetNames" :key="name">{{ name }}</th></tr></thead>
              <tbody><tr v-for="row in assetRows" :key="row.date">
                <th scope="row"><button type="button" class="pl-pc-cell-button pl-pc-asset-date"
                  :aria-label="`编辑 ${row.date} 的资产记录`"
                  @click="assetSidebar?.editLedgerDate(Object.values(row.accounts))">{{ assetHasMultipleYears ? row.date : shortDate(row.date) }}</button></th>
                <td>{{ assetAmount(row.total) }}</td>
                <td v-for="name in assetNames" :key="name">
                  <button v-if="row.accounts[name]" type="button" class="pl-pc-cell-button"
                    :aria-label="`编辑 ${row.date} ${name}`" @click="assetSidebar?.editLedgerItem(row.accounts[name])">{{ assetAmount(row.accounts[name].amount) }}</button>
                  <template v-else>—</template>
                </td>
              </tr></tbody>
            </table>
          </div>
          <p v-else class="pl-pc-empty">当前日期范围内没有资产记录</p>
        </section>
      </template>

      <DataMaintenance v-else :setting-conf-data="settingConfData" :open-block="openBlock" :sidebar-target="maintenanceSidebar" />
    </main>
    <AiImportDialog v-if="showAiImport && aiImportHistory" :setting="settingConfData" :history="aiImportHistory"
      :initial-kind="activePage === 'asset' ? 'asset' : 'bill'" :open-setting="openSettings"
      :on-close="() => showAiImport = false" :on-imported="applyAiImport" />
  </div>
</template>

<script setup lang="ts">
import currency from "currency.js";
import { computed, onMounted, ref, watch } from "vue";
import { showMessage } from "siyuan";
import { getCurrentDateTime } from "@/api/siyuanApi";
import BookkeepingLatest from "@/components/BookkeepingLatest.vue";
import { useCloudImport } from "../useCloudImport";
import AiImportDialog from "@/components/AiImportDialog.vue";
import DayBookkeepingDetails from "@/components/DayBookkeepingDetails.vue";
import { alert } from "@/utils/dialog-utils";
import AssetLatest from "@/components/AssetLatest.vue";
import DataMaintenance from "@/components/DataMaintenance.vue";
import RangeFilter from "@/components/custom/RangeFilter.vue";
import PillBars from "@/components/bi/PillBars.vue";
import { getAssetLedgerListByDateRange, type AssetWriteResult } from "@/services/assetLedgerService";
import type { AiImportHistory, AiImportResult } from "@/services/aiImportService";
import type { DateRange } from "@/types/date-range";

const props = defineProps<{
  settingConfData: SettingConfig;
  openBlock: (blockId: string) => void;
  openSettings?: () => void;
  aiImportHistory?: AiImportHistory;
}>();
const { enabled, unread, showAiImport, openImport } = useCloudImport(props.settingConfData, props.aiImportHistory);
const pages = [
  { id: "bookkeeping", title: "记账" },
  { id: "asset", title: "资产" },
  { id: "maintenance", title: "数据维护" },
] as const;
const activePage = ref<typeof pages[number]["id"]>("bookkeeping");
const bookkeepingSidebar = ref<InstanceType<typeof BookkeepingLatest>>();
const assetSidebar = ref<InstanceType<typeof AssetLatest>>();
const maintenanceSidebar = ref<HTMLElement | null>(null);
const today = ref(new Date());
const billPreset = computed(() => presetRange(30));
const assetPreset = computed(() => presetRange(364));
const billRange = ref<DateRange>(billPreset.value);
const assetRange = ref<DateRange>(assetPreset.value);
const bookkeepingRecords = ref<(BookkeepingRecord & { id: string; displayTime: string })[]>([]);
const bookkeepingUpdatedAt = ref("");
const trendMode = ref<"day" | "month">("day");

watch(bookkeepingRecords, () => {
  bookkeepingUpdatedAt.value = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
});

function dateKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function shiftedDate(date: Date | string, days: number) {
  const shifted = typeof date === "string" ? new Date(`${date}T12:00:00`) : new Date(date);
  shifted.setDate(shifted.getDate() + days);
  return dateKey(shifted);
}
function presetRange(days: number): DateRange {
  return { start: shiftedDate(today.value, -days), end: dateKey(today.value), custom: false };
}
function shortDate(date: string) {
  const [, month, day] = date.split("-").map(Number);
  return `${month}月${day}日`;
}
const billRangeLabel = computed(() => {
  const { start, end, custom } = billRange.value;
  return !custom && start.slice(0, 4) === end.slice(0, 4)
    ? `${shortDate(start)} ~ ${shortDate(end)}` : `${start} ~ ${end}`;
});
function formatAmount(value: number) { return currency(value, { symbol: "" }).format(); }
function assetAmount(value: number) { return value.toLocaleString("zh-CN", { maximumFractionDigits: 2 }); }
function signedAmount(value: number) { return `${value > 0 ? "+" : ""}${formatAmount(value)}`; }
function signedPercent(value: number) { return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`; }

const billRecords = computed(() => bookkeepingRecords.value.filter(({ date, type }) =>
  (type === "expense" || type === "income") && date >= billRange.value.start && date <= billRange.value.end,
));
function showBillDate(date: string) {
  const sidebar = bookkeepingSidebar.value;
  if (!sidebar) return;

  // 弹窗独立挂载，传入响应式数据以同步保存和删除后的流水。
  const records = computed(() => billRecords.value.filter(record => record.date === date)
    .sort((a, b) => b.displayTime.localeCompare(a.displayTime)));
  alert(DayBookkeepingDetails, {
    title: `${date} 收支明细`,
    width: "min(860px, 94vw)",
    height: "auto",
    props: {
      records,
      openBlock: props.openBlock,
      confData: props.settingConfData,
      updateRecord: sidebar.updateBookkeepingRecord,
      removeRecord: sidebar.deleteBookkeepingRecord,
    },
  });
}
const billRows = computed(() => {
  const rows = new Map<string, { date: string; income: number; expense: number; categories: Map<string, number> }>();
  for (const record of billRecords.value) {
    const row = rows.get(record.date) ?? { date: record.date, income: 0, expense: 0, categories: new Map<string, number>() };
    const amount = Math.abs(Number(record.amount) || 0);
    row[record.type] = currency(row[record.type]).add(amount).value;
    if (record.type === "expense") row.categories.set(record.parentName, currency(row.categories.get(record.parentName) ?? 0).add(amount).value);
    rows.set(record.date, row);
  }
  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date));
});
const categoryAmounts = computed(() => {
  const totals = new Map<string, number>();
  for (const row of billRows.value) {
    for (const [name, amount] of row.categories) totals.set(name, currency(totals.get(name) ?? 0).add(amount).value);
  }
  return totals;
});
const categoryNames = computed(() => [...categoryAmounts.value.keys()]);
const rangeTotals = computed(() => billRows.value.reduce((total, row) => ({
  income: currency(total.income).add(row.income).value,
  expense: currency(total.expense).add(row.expense).value,
}), { income: 0, expense: 0 }));
const categoryStats = computed(() => {
  const amounts = [...categoryAmounts.value].sort((a, b) => b[1] - a[1]);
  const items = amounts.slice(0, 4);
  if (amounts.length > 4) items.push(["其他分类", amounts.slice(4).reduce((sum, entry) => sum + entry[1], 0)]);
  return items.map(([name, amount]) => ({ name, amount, percent: rangeTotals.value.expense ? amount / rangeTotals.value.expense * 100 : 0 }));
});
const bookkeepingSummary = computed(() => {
  const { start, end } = billRange.value;
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  const previousStart = shiftedDate(start, -days);
  const prior = { income: 0, expense: 0 };
  let monthExpense = 0;
  const month = dateKey(today.value).slice(0, 7);
  for (const record of bookkeepingRecords.value) {
    if (record.type !== "expense" && record.type !== "income") continue;
    const amount = Math.abs(Number(record.amount) || 0);
    if (record.date >= previousStart && record.date < start) prior[record.type] += amount;
    if (record.type === "expense" && record.date.startsWith(month)) monthExpense += amount;
  }
  const calculateChange = (type: "income" | "expense") => {
    const before = prior[type];
    if (!before) return "";
    const change = (rangeTotals.value[type] - before) / before * 100;
    return `${change > 0 ? "↑ " : change < 0 ? "↓ " : ""}${Math.abs(change).toFixed(1)}%`;
  };
  const budget = Number(String(props.settingConfData.bookkeepingMonthlyBudget || 3000).replace(/,/g, "")) || 0;
  return [
    { title: "范围支出", value: formatAmount(rangeTotals.value.expense), caption: "较上期", change: calculateChange("expense") || "—", tone: "expense", icon: "M4 15v4h16v-4 M9 11l6-6 M10 5h5v5" },
    { title: "范围收入", value: formatAmount(rangeTotals.value.income), caption: "较上期", change: calculateChange("income") || "—", tone: "income", icon: "M4 15v4h16v-4 M15 5l-6 6 M14 11H9V6" },
    { title: "预算执行", value: `${budget > 0 ? Math.round(monthExpense / budget * 100) : 0}%`, caption: `月预算 ${assetAmount(budget)}`, icon: "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h3" },
    { title: "日均支出", value: formatAmount(rangeTotals.value.expense / days), caption: "按所选天数计算", icon: "M8 3v4 M16 3v4 M5 5h14v15H5z M5 10h14 M9 15h1 M14 15h1" },
  ];
});
const billPoints = computed(() => {
  const byDate = new Map<string, { income: number; expense: number }>();
  for (const row of [...billRows.value].reverse()) {
    const key = trendMode.value === "month" ? row.date.slice(0, 7) : row.date;
    const amounts = byDate.get(key) ?? { income: 0, expense: 0 };
    amounts.income = currency(amounts.income).add(row.income).value;
    amounts.expense = currency(amounts.expense).add(row.expense).value;
    byDate.set(key, amounts);
  }
  const onlyIncome = !rangeTotals.value.expense;
  return [...byDate].map(([date, { income, expense }]) => ({
    label: trendMode.value === "day" ? date.slice(5).replace("-", "/") : date,
    value: onlyIncome ? income : expense,
    amount: assetAmount(onlyIncome ? income : expense),
    detail: `${date} · 支出 ${formatAmount(expense)} · 收入 ${formatAmount(income)} · 结余 ${formatAmount(currency(income).subtract(expense).value)}`,
  }));
});

const latestLedgerList = ref<LedgerItem[]>([]);
const accountDate = ref("");
const accountTotal = ref("0.00");
const secondDate = ref("");
const accountDiff = ref(0);
const rateDiff = ref(0);
const assetRecords = ref<LedgerItem[]>([]);
const targetAmount = computed(() => Number(String(props.settingConfData.planNum || 1000000).replace(/,/g, "")) || 0);
const planRate = computed(() => targetAmount.value > 0 ? currency(accountTotal.value).value / targetAmount.value : 0);
const assetRows = computed(() => {
  const rows = new Map<string, { date: string; accounts: Record<string, LedgerItem>; total: number }>();
  for (const record of assetRecords.value) {
    if (!record.time) continue;
    const row = rows.get(record.time) ?? { date: record.time, accounts: Object.create(null) as Record<string, LedgerItem>, total: 0 };
    row.accounts[record.name] = record;
    row.total = currency(row.total).add(record.amount).value;
    rows.set(record.time, row);
  }
  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date));
});
const assetNames = computed(() => [...new Set(assetRecords.value.map(item => item.name))]);
const assetHasMultipleYears = computed(() => new Set(assetRows.value.map(({ date }) => date.slice(0, 4))).size > 1);
const assetPoints = computed(() => {
  const months = assetRows.value.map(({ date }) => date.slice(0, 7));
  const uniqueMonths = new Set(months).size === months.length;
  return [...assetRows.value].reverse().map(({ date, total }) => ({
    label: uniqueMonths && !assetHasMultipleYears.value ? `${Number(date.slice(5, 7))}月` : date.slice(5).replace("-", "/"),
    year: assetHasMultipleYears.value ? date.slice(0, 4) : undefined,
    value: total,
    amount: Math.abs(total) >= 10000 ? `${(total / 10000).toFixed(1)}万` : assetAmount(total),
    detail: `${date} · 总资产 ${formatAmount(total)}`,
  }));
});
let assetRequest = 0;
function applyAiImport(result: AiImportResult) {
  if (result.bills.length) bookkeepingSidebar.value?.applyImportedRecords(result.bills);
  if (result.assets.length) void loadAssets(undefined, result.assets);
}

async function loadAssets(requestedRange = assetRange.value, written?: AssetWriteResult | AssetWriteResult[]) {
  const request = ++assetRequest;
  try {
    const { dateObj } = await getCurrentDateTime();
    if (request !== assetRequest) return;
    today.value = dateObj;
    const latestRange = assetPreset.value;
    const range = requestedRange.custom ? requestedRange : latestRange;
    const requests = [getAssetLedgerListByDateRange(props.settingConfData, latestRange.start, latestRange.end, written)];
    if (range.custom) requests.push(getAssetLedgerListByDateRange(props.settingConfData, range.start, range.end, written));
    const [latestRecords, rangeRecords = latestRecords] = await Promise.all(requests);
    if (request !== assetRequest) return;
    const dates = [...new Set(latestRecords.map(item => item.time).filter((date): date is string => !!date))].sort().reverse();
    const [latest = "", previous = ""] = dates;
    latestLedgerList.value = latestRecords.filter(item => item.time === latest);
    const total = latestLedgerList.value.reduce((sum, item) => currency(sum).add(item.amount).value, 0);
    const previousTotal = latestRecords.filter(item => item.time === previous).reduce((sum, item) => currency(sum).add(item.amount).value, 0);
    accountDate.value = latest;
    accountTotal.value = formatAmount(total);
    secondDate.value = previous;
    accountDiff.value = currency(total).subtract(previousTotal).value;
    rateDiff.value = previousTotal ? accountDiff.value / Math.abs(previousTotal) * 100 : 0;
    assetRange.value = range;
    assetRecords.value = rangeRecords;
  } catch (error) {
    if (request !== assetRequest) return;
    console.error("读取资产数据失败", error);
    showMessage("读取资产数据失败", 3000, "error");
  }
}
onMounted(async () => {
  today.value = (await getCurrentDateTime()).dateObj;
  if (!billRange.value.custom) billRange.value = billPreset.value;
  if (!assetRange.value.custom) assetRange.value = assetPreset.value;
  if (activePage.value === "asset") void loadAssets();
});
watch(activePage, page => { if (page === "asset") void loadAssets(); });
</script>

<style scoped src="./pc-main.css"></style>
