<template>
  <dialog ref="dialog" class="pl-ai-import" :data-mobile="isMobile" :data-view="detail ? 'detail' : 'list'"
    :aria-labelledby="titleId" :aria-busy="loading || !!operation" @cancel.prevent="close">
    <div class="pl-ai-frame">
      <header class="pl-ai-header">
        <button type="button" class="pl-ai-back" :disabled="!!operation" @click="backToList">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" stroke-width="1.6"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          返回列表
        </button>
        <h2 :id="titleId" ref="heading" tabindex="-1">云导入</h2>
        <button type="button" class="pl-ai-dismiss" aria-label="关闭" :disabled="!!operation" @click="close">×</button>
      </header>

      <section v-if="loading || !configured || loadError" class="pl-ai-state" :role="loadError ? 'alert' : 'status'">
        <p v-if="loading">正在读取飞书文档…</p>
        <template v-else-if="!configured">
          <p>请在设置中填写飞书文档链接、App ID 和 App Secret。</p>
          <button v-if="openSetting" type="button" class="pl-ai-primary" @click="configure">打开设置</button>
        </template>
        <template v-else>
          <p>{{ loadError }}</p>
          <div class="pl-ai-actions">
            <button v-if="openSetting" type="button" class="pl-ai-secondary" @click="configure">打开设置</button>
            <button type="button" class="pl-ai-primary" @click="load">重新读取</button>
          </div>
        </template>
      </section>

      <div v-else class="pl-ai-workspace">
        <section class="pl-ai-sidebar" aria-label="导入记录列表">
          <div class="pl-ai-preview">
            <p v-if="feedback" class="pl-ai-feedback" :data-error="feedback.error" role="status">{{ feedback.text }}</p>
            <p v-if="invalidCount" class="pl-ai-issue" role="status">
              {{ invalidCount }} 条内容无法解析，请在飞书文档中修正格式。
            </p>
            <button v-if="refreshNeeded" type="button" class="pl-ai-text" @click="load">重新读取</button>
            <p>{{ readySummary }}</p>
            <div class="pl-ai-pills pl-ai-tabs" role="group" aria-label="导入状态">
              <button type="button" :aria-pressed="filter === 'pending'" :disabled="!!operation"
                @click="changeFilter('pending')">待导入 {{ pending.length }}</button>
              <button type="button" :aria-pressed="filter === 'imported'" :disabled="!!operation"
                @click="changeFilter('imported')">已导入 {{ imported.length }}</button>
            </div>
          </div>
          <div class="pl-ai-list">
            <section v-for="group in groups" :key="group.kind" class="pl-ai-group">
              <h3>{{ group.label }}</h3>
              <button v-for="item in group.items" :key="item.id" type="button" class="pl-ai-record"
                :data-selected="selected?.id === item.id" :aria-current="selected?.id === item.id ? 'true' : undefined"
                :disabled="!!operation" @click="select(item, $event)">
                <span class="pl-ai-record-text">
                  <strong>{{ recordTitle(item.data) }}</strong>
                  <small>{{ item.data.date || '日期未填写' }}{{ item.data.kind === 'bill' && item.data.displayTime ? ' ' + item.data.displayTime : '' }}</small>
                </span>
                <strong class="pl-ai-amount" :data-flow="item.data.kind === 'bill' ? item.data.type : undefined">
                  {{ recordAmount(item.data) }}
                </strong>
                <span v-if="rowChecks.get(item.id)?.label || importErrors.has(item.id)" class="pl-ai-status pl-ai-status-warning">
                  {{ rowChecks.get(item.id)?.label || '写入失败' }}
                </span>
              </button>
            </section>
            <p v-if="!groups.length" class="pl-ai-empty">
              {{ items.length ? (filter === 'pending' ? '暂无待导入记录' : '暂无已导入记录') : '文档中暂无可识别的记录' }}
            </p>
          </div>
        </section>

        <section class="pl-ai-editor" aria-label="记录详情">
          <form v-if="draft && selected" class="pl-ai-form" @submit.prevent>
            <div class="pl-ai-editor-scroll" :inert="!!operation">
              <div class="pl-ai-record-head">
                <h3 ref="recordHeading" tabindex="-1">{{ draft.kind === 'bill' ? '账单详情' : '资产快照' }}</h3>
                <span class="pl-ai-status" :class="{
                  'pl-ai-status-imported': selected.imported,
                  'pl-ai-status-warning': !selected.imported && draftCheck?.label,
                }">{{ selected.imported ? '已导入' : draftCheck?.label || '可导入' }}</span>
              </div>
              <p v-if="!selected.imported && draftCheck?.message" class="pl-ai-issue pl-ai-detail-issue">{{ draftCheck.message }}</p>
              <p v-if="importErrors.has(selected.id)" class="pl-ai-issue pl-ai-detail-issue">{{ importErrors.get(selected.id) }}</p>
              <button v-if="!selected.imported && draft.kind === 'asset' && assetChecks.get(draft.date) === 'error'" type="button"
                class="pl-ai-text" @click="retryDate(draft.date)">重试日期校验</button>

              <template v-if="draft.kind === 'bill'">
                <div class="pl-ai-fields">
                  <label>金额
                    <input :value="draft.amount ?? ''" type="number" min="0.01" step="0.01" inputmode="decimal"
                      :readonly="selected.imported" @input="draft.amount = inputAmount($event)" />
                  </label>
                  <label>日期<input v-model="draft.date" type="date" :readonly="selected.imported" /></label>
                  <label>时间<input v-model="draft.displayTime" type="time" :readonly="selected.imported" /></label>
                </div>
                <div v-if="selected.imported" class="pl-ai-fields pl-ai-field-row">
                  <label>收支类型<input :value="draft.type === 'income' ? '收入' : '支出'" readonly /></label>
                  <label>一级分类<input :value="draft.parentName" readonly /></label>
                  <label>二级分类<input :value="draft.childName" readonly /></label>
                </div>
                <template v-else>
                  <fieldset class="pl-ai-options">
                    <legend>收支类型</legend>
                    <div class="pl-ai-pills">
                      <button type="button" :aria-pressed="draft.type === 'expense'" @click="draft.type = 'expense'">支出</button>
                      <button type="button" :aria-pressed="draft.type === 'income'" @click="draft.type = 'income'">收入</button>
                    </div>
                  </fieldset>
                  <fieldset class="pl-ai-options">
                    <legend>一级分类</legend>
                    <div class="pl-ai-pills">
                      <button v-for="category in billCategories" :key="category.name" type="button"
                        :aria-pressed="draft.parentName === category.name" @click="pickParent(category.name)">{{ category.name }}</button>
                    </div>
                    <p v-if="billParentName && !billCategories.some((category) => category.name === billParentName)"
                      class="pl-ai-issue">原分类 {{ draft.parentName }}</p>
                  </fieldset>
                  <fieldset class="pl-ai-options">
                    <legend>二级分类</legend>
                    <div class="pl-ai-pills">
                      <button v-for="name in billChildren" :key="name" type="button"
                        :aria-pressed="draft.childName === name" @click="draft.childName = name">{{ name }}</button>
                    </div>
                    <p v-if="draft.childName && !billChildren.includes(draft.childName)" class="pl-ai-issue">原分类 {{ draft.childName }}</p>
                    <p v-else-if="!billChildren.length" class="pl-ai-subtle">请先选择一级分类</p>
                  </fieldset>
                </template>
                <div class="pl-ai-fields pl-ai-field-row"><label class="pl-ai-note">备注
                  <textarea rows="3" class="pl-remark" :value="draft.remark"
                    @input="draft.remark = singleLineRemark(($event.target as HTMLTextAreaElement).value)" :readonly="selected.imported" />
                </label></div>
              </template>

              <template v-else>
                <div class="pl-ai-fields"><label>日期<input v-model="draft.date" type="date" :readonly="selected.imported" /></label></div>
                <p v-if="!selected.imported && hasUnmatchedAsset" class="pl-ai-issue pl-ai-field-row">
                  请将保留的金额填入对应的资产项，再移除未匹配或重复的项目。
                </p>
                <section v-for="(account, accountIndex) in draft.accounts" :key="accountIndex" class="pl-ai-asset-group">
                  <div class="pl-ai-asset-head">
                    <h4>{{ account.name || '未命名账户' }}</h4>
                    <button v-if="!selected.imported && !knownAccount(draft, accountIndex)" type="button"
                      class="pl-ai-text pl-ai-danger-text" @click="draft.accounts.splice(accountIndex, 1)">移除账户</button>
                  </div>
                  <div class="pl-ai-fields">
                    <div v-for="(item, itemIndex) in account.items" :key="itemIndex" class="pl-ai-asset-field">
                      <label>{{ item.name || '未命名资产项' }}
                        <input :value="item.amount ?? ''" type="number" step="0.01" inputmode="decimal"
                          :readonly="selected.imported" @input="item.amount = inputAmount($event)" />
                      </label>
                      <button v-if="!selected.imported && knownAccount(draft, accountIndex) && !knownAssetItem(account, itemIndex)"
                        type="button" class="pl-ai-text pl-ai-danger-text"
                        @click="account.items.splice(itemIndex, 1)">移除资产项</button>
                    </div>
                  </div>
                </section>
              </template>
            </div>
            <div v-if="!selected.imported" class="pl-ai-editor-actions">
              <p v-if="editorMessage" class="pl-ai-feedback" :data-error="editorMessage.error" role="status">{{ editorMessage.text }}</p>
              <button type="button" class="pl-ai-secondary" :disabled="!!operation" @click="saveDraft">保存修改</button>
              <button type="button" class="pl-ai-primary" :disabled="!!operation || refreshNeeded || !!draftCheck?.label"
                @click="importSelected">导入这条</button>
            </div>
          </form>
          <p v-else class="pl-ai-empty">暂无可查看的记录</p>
        </section>
      </div>

      <footer class="pl-ai-footer">
        <div class="pl-ai-actions">
          <button type="button" class="pl-ai-text pl-ai-danger-text" aria-haspopup="dialog"
            :disabled="!!operation || loading || refreshNeeded || !snapshot?.childCount" @click="clearDialog?.showModal()">清空文档</button>
          <a v-if="documentUrl" class="pl-ai-text" :href="documentUrl" target="_blank" rel="noopener noreferrer">跳转文档</a>
        </div>
        <div class="pl-ai-actions">
          <button type="button" class="pl-ai-text" :disabled="!!operation" @click="close">关闭</button>
          <button type="button" class="pl-ai-primary" :disabled="!!operation || refreshNeeded || !ready.length"
            @click="runImport(ready)">{{ operation === 'import' ? '正在导入…' : '全部导入' }}</button>
        </div>
      </footer>
    </div>

    <dialog ref="clearDialog" class="pl-ai-confirm" :aria-labelledby="confirmId" @cancel.stop>
      <h2 :id="confirmId">清空文档？</h2>
      <p>将清空当前飞书文档的正文，包括尚未导入的记录。已导入 pLedger 的记录会保留。</p>
      <div class="pl-ai-actions">
        <button type="button" class="pl-ai-text" autofocus @click="clearDialog?.close()">取消</button>
        <button type="button" class="pl-ai-danger" @click="clear">确认清空</button>
      </div>
    </dialog>
  </dialog>
</template>

<script setup lang="ts">
import { singleLineRemark } from "@/utils/pl-utils";
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch, useId } from "vue";
import {
  checkAiAssetDate, importAiRecords, parseAiImportDocument, validateAiImport,
  type AiAssetData, type AiImportData, type AiImportHistory, type AiImportItem,
  type AiImportKind, type AiImportResult,
} from "@/services/aiImportService";
import {
  clearFeishuDocument, loadFeishuDocument, parseFeishuDocumentUrl, type FeishuDocumentSnapshot,
} from "@/services/feishuDocumentService";

const props = defineProps<{
  setting: SettingConfig;
  history: AiImportHistory;
  initialKind?: AiImportKind;
  isMobile?: boolean;
  onClose: () => void;
  openSetting?: () => void;
  onImported?: (result: AiImportResult) => void;
}>();

type Category = { name: string; children: string[] };
type Notice = { text: string; error?: boolean };
type Check = { label: string; message: string };

const titleId = useId();
const confirmId = useId();
const dialog = ref<HTMLDialogElement>();
const clearDialog = ref<HTMLDialogElement>();
const heading = ref<HTMLElement>();
const recordHeading = ref<HTMLElement>();
const viewport = window.visualViewport;
const snapshot = ref<FeishuDocumentSnapshot>();
const items = ref<AiImportItem[]>([]);
const invalidCount = ref(0);
const loading = ref(false);
const loadError = ref("");
const refreshNeeded = ref(false);
const feedback = ref<Notice>();
const editorMessage = ref<Notice>();
const filter = ref<"pending" | "imported">("pending");
const selectedId = ref<string>();
const draft = ref<AiImportData>();
const detail = ref(false);
const operation = ref<"save" | "import" | "clear">();
const assetChecks = reactive(new Map<string, "checking" | "available" | "exists" | "error">());
const importErrors = reactive(new Map<string, string>());
const requests = new AbortController();
let loadVersion = 0;
let lastRecordButton: HTMLButtonElement | undefined;

// 同一个弹窗只处理打开时选定的数据源和账本位置。
const setting = { ...props.setting };
const documentUrl = computed(() => {
  try { return parseFeishuDocumentUrl(setting.feishuDocumentUrl || "").url; }
  catch { return ""; }
});
const configured = computed(() => Boolean(documentUrl.value && setting.feishuAppId?.trim() && setting.feishuAppSecret?.trim()));
const pending = computed(() => items.value.filter((item) => !item.imported));
const imported = computed(() => items.value.filter((item) => item.imported));
const visibleItems = computed(() => filter.value === "pending" ? pending.value : imported.value);
const groups = computed(() => [
  { kind: "bill", label: "记账", items: visibleItems.value.filter((item) => item.data.kind === "bill") },
  { kind: "asset", label: "资产", items: visibleItems.value.filter((item) => item.data.kind === "asset") },
].filter((group) => group.items.length));
const selected = computed(() => items.value.find((item) => item.id === selectedId.value));

function readCategories(value: string): Category[] {
  try {
    const rows = JSON.parse(value || "[]") as LedgerItem[];
    if (!Array.isArray(rows)) return [];
    return rows.filter((row) => typeof row?.name === "string").map((row) => ({
      name: row.name,
      children: Array.isArray(row.children) ? row.children.flatMap((child) => typeof child?.name === "string" ? [child.name] : []) : [],
    }));
  } catch {
    return [];
  }
}

const billCategories = readCategories(setting.bookkeepingConfig);
const assetCategories = readCategories(setting.config);
const billParentName = computed(() => draft.value?.kind === "bill" ? draft.value.parentName : "");
const billChildren = computed(() => billCategories.find((category) => category.name === billParentName.value)?.children ?? []);

function knownAccount(data: AiAssetData, index: number) {
  const name = data.accounts[index].name;
  return assetCategories.some((category) => category.name === name)
    && data.accounts.findIndex((account) => account.name === name) === index;
}

function knownAssetItem(account: AiAssetData["accounts"][number], index: number) {
  const name = account.items[index].name;
  return assetCategories.find((category) => category.name === account.name)?.children.includes(name)
    && account.items.findIndex((item) => item.name === name) === index;
}

const hasUnmatchedAsset = computed(() => {
  const data = draft.value;
  return data?.kind === "asset" && data.accounts.some((account, index) => (
    !knownAccount(data, index) || account.items.some((_, itemIndex) => !knownAssetItem(account, itemIndex))
  ));
});

const checks = computed(() => new Map(
  pending.value.map((item) => [item.id, validateAiImport(item.data, setting)]),
));
const firstAssetByDate = computed(() => {
  const ids = new Map<string, string>();
  for (const item of pending.value) {
    const { data } = item;
    if (data.kind === "asset" && !checks.value.get(item.id) && !ids.has(data.date)) ids.set(data.date, item.id);
  }
  return ids;
});
const draftValidation = computed(() => draft.value ? validateAiImport(draft.value, setting) : "");

function check(data: AiImportData, id: string, validation: string): Check | undefined {
  if (validation) return { label: "需修正", message: validation };
  if (data.kind !== "asset") return;
  const status = assetChecks.get(data.date);
  if (!status || status === "checking") return { label: "正在校验", message: "" };
  if (status === "error") return { label: "校验失败", message: "无法核对这个日期的资产记录。" };
  if (status === "exists") return { label: "日期冲突", message: "这一天已有资产记录，请调整日期。" };
  const first = firstAssetByDate.value.get(data.date);
  if (first && first !== id) return { label: "日期重复", message: "待导入列表中已有同一天的资产快照。" };
}

const rowChecks = computed(() => new Map(
  pending.value.map((item) => [item.id, check(item.data, item.id, checks.value.get(item.id) || "")]),
));
const draftCheck = computed(() => draft.value && selected.value
  ? check(draft.value, selected.value.id, draftValidation.value) : undefined);
const ready = computed(() => pending.value.filter((item) => !rowChecks.value.get(item.id)));
const readySummary = computed(() => {
  const bills = ready.value.filter((item) => item.data.kind === "bill").length;
  const assets = ready.value.length - bills;
  const parts = [bills ? `账单 ${bills} 笔` : "", assets ? `资产 ${assets} 条` : ""].filter(Boolean);
  return parts.length ? `可导入 ${parts.join(" · ")}` : "暂无可导入记录";
});

// 只校验格式有效的不同日期，避免切换记录时重复请求思源。
const datesToCheck = computed(() => {
  const dates = new Set(firstAssetByDate.value.keys());
  if (draft.value?.kind === "asset" && !selected.value?.imported && !draftValidation.value) dates.add(draft.value.date);
  return dates;
});

async function checkDate(date: string) {
  if (assetChecks.has(date)) return;
  assetChecks.set(date, "checking");
  const version = loadVersion;
  try {
    const exists = await checkAiAssetDate(date, setting);
    if (version === loadVersion && assetChecks.get(date) === "checking") {
      assetChecks.set(date, exists ? "exists" : "available");
    }
  } catch {
    if (version === loadVersion && assetChecks.get(date) === "checking") assetChecks.set(date, "error");
  }
}

watch(datesToCheck, (dates) => {
  for (const date of dates) void checkDate(date);
});

function retryDate(date: string) {
  assetChecks.delete(date);
  void checkDate(date);
}

const money = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function recordAmount(data: AiImportData) {
  if (data.kind === "bill") return data.amount === null ? "—" : (data.type === "income" ? "+" : "−") + money.format(data.amount);
  const amounts = data.accounts.flatMap((account) => account.items.map((item) => item.amount));
  return !amounts.length || amounts.some((amount) => amount === null)
    ? "—" : money.format(amounts.reduce<number>((sum, amount) => sum + Math.round((amount ?? 0) * 100), 0) / 100);
}

function recordTitle(data: AiImportData) {
  return data.kind === "asset" ? "资产快照" : [data.parentName, data.childName].filter(Boolean).join(" · ") || "分类未填写";
}

function select(item?: AiImportItem, event?: MouseEvent) {
  selectedId.value = item?.id;
  editorMessage.value = undefined;
  if (!item) {
    draft.value = undefined;
    detail.value = false;
    return;
  }
  const data = item.data.kind === "bill" ? { ...item.data } : {
    ...item.data,
    accounts: item.data.accounts.map((account) => ({
      ...account,
      items: account.items.map((child) => ({ ...child })),
    })),
  };
  if (!item.imported && data.kind === "asset") {
    // 缺少的余额仅显示为空白输入项，等用户补录后才允许导入。
    for (const category of assetCategories) {
      let account = data.accounts.find((row) => row.name === category.name);
      if (!account) {
        account = { name: category.name, items: [] };
        data.accounts.push(account);
      }
      for (const name of category.children) {
        if (!account.items.some((child) => child.name === name)) account.items.push({ name, amount: null });
      }
    }
  }
  draft.value = data;
  if (event) {
    lastRecordButton = event.currentTarget as HTMLButtonElement;
    detail.value = true;
    void nextTick(() => recordHeading.value?.focus({ preventScroll: true }));
  }
}

function selectDefault() {
  select(visibleItems.value.find((item) => item.data.kind === props.initialKind) ?? visibleItems.value[0]);
}

function changeFilter(value: typeof filter.value) {
  if (filter.value === value) return;
  filter.value = value;
  detail.value = false;
  selectDefault();
}

function backToList() {
  detail.value = false;
  void nextTick(() => lastRecordButton?.focus({ preventScroll: true }));
}

function pickParent(name: string) {
  const bill = draft.value;
  if (bill?.kind !== "bill" || bill.parentName === name) return;
  bill.parentName = name;
  bill.childName = "";
}

function inputAmount(event: Event) {
  const amount = (event.target as HTMLInputElement).valueAsNumber;
  return Number.isFinite(amount) ? amount : null;
}

async function saveDraft() {
  if (!selected.value || selected.value.imported || !draft.value || operation.value) return;
  const item = selected.value;
  const data = draft.value;
  operation.value = "save";
  editorMessage.value = undefined;
  try {
    await props.history.saveDraft(item.id, data);
    item.data = data;
    importErrors.delete(item.id);
    select(item);
    editorMessage.value = { text: "修改已保存" };
  } catch {
    editorMessage.value = { text: "保存修改失败，请重试。", error: true };
  } finally {
    operation.value = undefined;
  }
}

async function load() {
  if (!configured.value) return;
  const version = ++loadVersion;
  loading.value = true;
  loadError.value = "";
  refreshNeeded.value = false;
  feedback.value = undefined;
  snapshot.value = undefined;
  items.value = [];
  assetChecks.clear();
  importErrors.clear();
  try {
    const source = await loadFeishuDocument(setting, requests.signal);
    if (version !== loadVersion) return;
    const result = parseAiImportDocument(source, props.history);
    await props.history.cleanup?.(source.sourceKey, result.invalidCount ? undefined : result.items.map(item => item.id))
      .catch(() => undefined);
    if (version !== loadVersion) return;
    snapshot.value = source;
    items.value = parseAiImportDocument(source, props.history).items;
    invalidCount.value = result.invalidCount;
    filter.value = "pending";
    detail.value = false;
    selectDefault();
  } catch (error) {
    if (version === loadVersion) loadError.value = error instanceof Error ? error.message : "读取飞书文档失败";
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}

async function runImport(records: AiImportItem[]) {
  if (!records.length || operation.value || refreshNeeded.value) return;
  operation.value = "import";
  feedback.value = undefined;
  editorMessage.value = undefined;
  for (const record of records) importErrors.delete(record.id);
  try {
    const result = await importAiRecords(records, setting, props.history);
    for (const saved of result.succeeded) {
      const item = items.value.find((row) => row.id === saved.id);
      if (item) {
        item.data = saved.data;
        item.imported = true;
      }
      if (saved.data.kind === "asset") assetChecks.set(saved.data.date, "exists");
    }
    const savedIds = new Set(result.succeeded.map((item) => item.id));
    const failures = result.failures.filter((failure) => !savedIds.has(failure.id));
    const warning = result.failures.find((failure) => savedIds.has(failure.id))?.message;
    for (const failure of failures) importErrors.set(failure.id, failure.message);
    const text = `已导入 ${result.succeeded.length} 条`
      + (failures.length ? `，${failures.length} 条失败。 ${failures[0].message}` : "")
      + (warning ? `。 ${warning}` : "");
    feedback.value = { text, error: !!(failures.length || warning) };
    if (result.succeeded.length) {
      detail.value = false;
      selectDefault();
    }
    props.onImported?.(result);
  } catch (error) {
    const text = error instanceof Error ? error.message : "导入记录失败";
    feedback.value = { text, error: true };
    editorMessage.value = feedback.value;
  } finally {
    operation.value = undefined;
  }
}

function importSelected() {
  if (!selected.value || selected.value.imported || !draft.value || draftCheck.value) return;
  void runImport([{ ...selected.value, data: draft.value }]);
}

async function clear() {
  if (operation.value || refreshNeeded.value || !snapshot.value?.childCount) return;
  clearDialog.value?.close();
  operation.value = "clear";
  feedback.value = { text: "正在清空飞书文档…" };
  try {
    await clearFeishuDocument(setting, snapshot.value, requests.signal);
    const sourceKey = snapshot.value.sourceKey;
    snapshot.value = undefined;
    invalidCount.value = 0;
    items.value = [];
    importErrors.clear();
    select(undefined);
    feedback.value = { text: "文档已清空" };
    await props.history.cleanup?.(sourceKey, [], true).catch(() => {
      feedback.value = { text: "文档已清空，本地数据清理失败", error: true };
    });
  } catch (error) {
    refreshNeeded.value = true;
    const text = error instanceof Error ? error.message : "清空飞书文档失败";
    feedback.value = { text, error: true };
  } finally {
    operation.value = undefined;
  }
}

function close() {
  if (operation.value) return;
  dialog.value?.close();
  props.onClose();
}

function configure() {
  close();
  props.openSetting?.();
}

// 移动端软键盘打开时，操作区跟随当前可视区域。
function fitViewport() {
  if (!viewport || !dialog.value) return;
  const bottom = Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height);
  dialog.value.style.setProperty("--ai-viewport-bottom", `${bottom}px`);
  dialog.value.style.setProperty("--ai-viewport-height", `${viewport.height}px`);
}

onMounted(() => {
  fitViewport();
  dialog.value?.showModal();
  heading.value?.focus({ preventScroll: true });
  viewport?.addEventListener("resize", fitViewport);
  viewport?.addEventListener("scroll", fitViewport);
  void load();
});
onBeforeUnmount(() => {
  requests.abort();
  loadVersion += 1;
  viewport?.removeEventListener("resize", fitViewport);
  viewport?.removeEventListener("scroll", fitViewport);
  clearDialog.value?.close();
  dialog.value?.close();
});
</script>

<style scoped src="./ai-import-dialog.css"></style>
