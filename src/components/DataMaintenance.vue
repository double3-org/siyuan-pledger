<template>
  <div class="pl-maintenance">
    <Teleport :to="sidebarTarget || 'body'" :disabled="!sidebarTarget">
      <section class="pl-maintenance-side">
        <h3>维护对象</h3>
        <div class="pl-maintenance-types" role="group" aria-label="维护对象">
          <button type="button" :aria-pressed="maintenanceKind === 'bookkeeping'" :disabled="busy"
            @click="maintenanceKind = 'bookkeeping'">记账数据</button>
          <button type="button" :aria-pressed="maintenanceKind === 'asset'" :disabled="busy"
            @click="maintenanceKind = 'asset'">资产数据</button>
        </div>
        <p class="pl-maintenance-meta" aria-live="polite">
          {{ isAsset ? "资产文档" : storageModeText }} · {{ documentLocation }}
          <template v-if="scannedAt"> · 扫描于 {{ formatDateTime(scannedAt) }}</template>
        </p>
        <h3>记录状态</h3>
        <div class="pl-status-filter" role="group" aria-label="按记录状态筛选">
          <button type="button" :aria-pressed="activeFilter === 'all'" @click="activeFilter = 'all'">
            全部 <strong>{{ isAsset ? assetScanResult?.length || 0 : scanResult?.items.length || 0 }}</strong>
          </button>
          <button v-for="status in activeStatuses" :key="status.id" type="button"
            :aria-pressed="activeFilter === status.id" @click="activeFilter = status.id">
            {{ status.label }} <strong>{{ status.count }}</strong>
          </button>
        </div>
      </section>
    </Teleport>

    <div class="pl-maintenance-header">
      <p>{{ isAsset ? "检查资产记录的金额格式、分类及所属文档。"
        : "扫描全部 custom-pledge 属性。清洗只更新属性，不修改正文或移动块。" }}</p>
      <div class="pl-maintenance-actions">
        <template v-if="!isAsset">
          <button class="pl-button" :disabled="busy || !scanResult" @click="exportData('managed')">导出当前</button>
          <button class="pl-button" :disabled="busy || !scanResult" @click="exportData('all')">导出全部</button>
          <button class="pl-button" :disabled="busy || !scanResult" @click="openImportDialog">导入</button>
        </template>
        <button class="pl-button pl-maintenance-primary" :disabled="busy" @click="runScan">
          {{ scanning ? "扫描中…" : "扫描全部数据" }}
        </button>
      </div>
    </div>

    <div v-if="!isAsset" class="pl-record-batch-actions">
        <button
          class="pl-button"
          :disabled="busy || !selectedCleanItems.length"
          @click="openBatchCleanConfirm"
        >批量清洗{{ selectedCleanItems.length ? `（${selectedCleanItems.length}）` : "" }}</button>
        <button
          class="pl-button pl-maintenance-danger"
          :disabled="busy || !selectedItems.length"
          @click="openBatchDeleteConfirm"
        >批量删除{{ selectedItems.length ? `（${selectedItems.length}）` : "" }}</button>
    </div>

    <div class="pl-record-table-wrap" :class="{ 'pl-asset-records': isAsset }" :aria-busy="scanning">
      <table class="pl-record-table">
        <thead>
          <tr>
            <th v-if="!isAsset" class="pl-select-cell">
              <input
                type="checkbox"
                aria-label="全选当前列表数据"
                :checked="allVisibleSelected"
                :indeterminate="someVisibleSelected"
                :disabled="!filteredItems.length"
                @change="toggleSelectAll"
              />
            </th>
            <th>状态</th>
            <th>Block ID</th>
            <th>文档位置</th>
            <th>正文</th>
            <th>异常原因</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody v-if="isAsset">
          <template v-for="item in filteredAssetItems" :key="item.key">
            <tr>
              <td><span :class="['pl-status-tag', item.status === 'normal' ? 'is-managed' : 'is-invalid_attribute']">
                {{ assetStatusLabels[item.status] }}
              </span></td>
              <td class="pl-ellipsis-cell" :title="item.blockId"><code>{{ item.blockId || "—" }}</code></td>
              <td class="pl-ellipsis-cell" :title="item.location">{{ item.location }}</td>
              <td class="pl-content-cell" :title="item.content">{{ item.content }}</td>
              <td class="pl-reason-cell" :title="item.reason">{{ item.reason || "—" }}</td>
              <td class="pl-operation-cell">
                <button class="pl-table-action" @click="openBlock(item.blockId || item.documentId)">跳转</button>
                <button class="pl-table-action" aria-haspopup="dialog"
                  @click="openDetails('资产记录详情', item.blockId, item.documentId, item.raw || item.reason)">
                  详情
                </button>
              </td>
            </tr>
          </template>
          <tr v-if="!filteredAssetItems.length">
            <td colspan="6" class="pl-maintenance-empty">{{ emptyMessage }}</td>
          </tr>
        </tbody>
        <tbody v-else>
          <template v-for="item in filteredItems" :key="item.blockId">
            <tr>
              <td class="pl-select-cell">
                <input
                  v-model="selectedBlockIds"
                  type="checkbox"
                  :value="item.blockId"
                  :aria-label="`选择块 ${item.blockId}`"
                />
              </td>
              <td><span :class="['pl-status-tag', `is-${item.status}`]">{{ statusLabels[item.status] }}</span></td>
              <td class="pl-ellipsis-cell" :title="item.blockId"><code>{{ item.blockId }}</code></td>
              <td class="pl-ellipsis-cell" :title="formatLocation(item)">{{ formatLocation(item) }}</td>
              <td class="pl-content-cell" :title="item.content">{{ formatContent(item) }}</td>
              <td class="pl-reason-cell" :title="item.reasons.join('；')">
                {{ item.status === "managed" ? "—" : item.reasons.join("；") || "—" }}
              </td>
              <td class="pl-operation-cell">
                <button class="pl-table-action" :disabled="!item.blockId" @click="openBlock(item.blockId)">跳转</button>
                <button class="pl-table-action" aria-haspopup="dialog"
                  @click="openDetails('块属性', item.blockId, item.documentId, formatAttribute(item.rawAttribute))">
                  属性
                </button>
                <button v-if="item.repairable" class="pl-table-action" @click="openCleanConfirm(item)">清洗</button>
              </td>
            </tr>
          </template>
          <tr v-if="!filteredItems.length">
            <td colspan="7" class="pl-maintenance-empty">{{ emptyMessage }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <dialog ref="detailDialog" class="pl-maintenance-detail" aria-label="数据维护记录详情">
      <form method="dialog">
        <h3>{{ detail.title }}</h3>
        <p v-if="detail.blockId">块 ID <code>{{ detail.blockId }}</code></p>
        <p>文档 ID <code>{{ detail.documentId || "无法读取" }}</code></p>
        <pre>{{ detail.content }}</pre>
        <button class="pl-button" autofocus>关闭</button>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { showMessage } from "siyuan";
import { getHPath, getTableBlockByDocId, getYearDocs } from "@/api/siyuanApi";
import BatchCleanConfirm from "@/components/BatchCleanConfirm.vue";
import BatchDeleteConfirm from "@/components/BatchDeleteConfirm.vue";
import CleanPledgeConfirm from "@/components/CleanPledgeConfirm.vue";
import CleanResultDialog from "@/components/CleanResultDialog.vue";
import ImportPledgeDialog from "@/components/ImportPledgeDialog.vue";
import { alert } from "@/utils/dialog-utils";
import { getRequiredSettingMessage, splitMarkdownTableRow } from "@/utils/pl-utils";
import {
  cleanPledgeData,
  deletePledgeData,
  importPledgeData,
  scanPledgeData,
  serializePledgeExport,
  type CleanResult,
  type ImportPreview,
  type ImportResult,
  type PledgeDataStatus,
  type PledgeScanItem,
  type PledgeScanResult,
} from "@/services/dataMaintenanceService";

const props = defineProps<{
  settingConfData: SettingConfig;
  openBlock: (blockId: string) => void;
  sidebarTarget?: HTMLElement | null;
}>();

const statuses: PledgeDataStatus[] = [
  "managed",
  "scattered",
  "conflict",
  "content_mismatch",
  "invalid_attribute",
  "broken_reference",
  "unresolved",
];
const statusLabels: Record<PledgeDataStatus, string> = {
  managed: "当前配置已管理",
  scattered: "散落但可识别归属",
  conflict: "属性与实际位置冲突",
  content_mismatch: "正文与属性不一致",
  invalid_attribute: "属性或格式异常",
  broken_reference: "块或文档引用失效",
  unresolved: "无法判断归属",
};
const assetStatusLabels = {
  normal: "正常",
  invalid_amount: "金额格式异常",
  category_mismatch: "资产分类不匹配",
  missing_reference: "文档引用失效",
};
type AssetStatus = keyof typeof assetStatusLabels;
type AssetScanItem = {
  key: string;
  status: AssetStatus;
  blockId: string;
  documentId: string;
  location: string;
  content: string;
  reason: string;
  raw: string;
};

const maintenanceKind = ref<"bookkeeping" | "asset">("bookkeeping");
const isAsset = computed(() => maintenanceKind.value === "asset");
const scanning = ref(false);
const cleaning = ref(false);
const deleting = ref(false);
const importing = ref(false);
const scanResult = ref<PledgeScanResult>();
const assetScanResult = ref<AssetScanItem[]>();
const assetRootPath = ref("");
const assetScanTime = ref("");
const activeFilter = ref<PledgeDataStatus | AssetStatus | "all">("all");
const detailDialog = ref<HTMLDialogElement>();
const detail = ref({ title: "", blockId: "", documentId: "", content: "" });
const selectedBlockIds = ref<string[]>([]);
const busy = computed(() => scanning.value || cleaning.value || deleting.value || importing.value);
const storageModeText = computed(() => props.settingConfData.bookkeepingStorageMode === "central" ? "集中存放" : "按日期存放");
const documentLocation = computed(() => isAsset.value
  ? assetRootPath.value || props.settingConfData.documentId || "未配置存放位置"
  : props.settingConfData.bookkeepingDocumentId || "未配置存放位置");
const scannedAt = computed(() => isAsset.value ? assetScanTime.value : scanResult.value?.scannedAt);
const activeStatuses = computed(() => {
  const counts = new Map<string, number>();
  for (const item of (isAsset.value ? assetScanResult.value : scanResult.value?.items) || []) {
    counts.set(item.status, (counts.get(item.status) || 0) + 1);
  }
  return isAsset.value
    ? (Object.keys(assetStatusLabels) as AssetStatus[]).map(id => ({
      id, label: assetStatusLabels[id], count: counts.get(id) || 0,
    }))
    : statuses.map(id => ({ id, label: statusLabels[id], count: counts.get(id) || 0 }));
});
const filteredItems = computed(() => {
  if (!scanResult.value) return [];
  if (activeFilter.value === "all") return scanResult.value.items;
  return scanResult.value.items.filter(item => item.status === activeFilter.value);
});
const filteredAssetItems = computed(() => (assetScanResult.value || [])
  .filter(item => activeFilter.value === "all" || item.status === activeFilter.value));
const emptyMessage = computed(() => {
  if (scanning.value) return "正在扫描数据…";
  if (!scannedAt.value) return "点击「扫描全部数据」查看记录状态。";
  return "当前筛选条件下没有数据。";
});
const selectedItems = computed(() => {
  const selected = new Set(selectedBlockIds.value);
  return (scanResult.value?.items || []).filter(item => selected.has(item.blockId));
});
const selectedCleanItems = computed(() => selectedItems.value.filter(item => item.repairable));
const allVisibleSelected = computed(() => filteredItems.value.length > 0
  && filteredItems.value.every(item => selectedBlockIds.value.includes(item.blockId)));
const someVisibleSelected = computed(() => !allVisibleSelected.value
  && filteredItems.value.some(item => selectedBlockIds.value.includes(item.blockId)));

watch(maintenanceKind, () => {
  activeFilter.value = "all";
  selectedBlockIds.value = [];
});

async function runScan() {
  if (isAsset.value) {
    await scanAssets();
    return;
  }
  await refreshScan(true);
}

/** 扫描原始资产表格，以便识别读取数据时可能被转为零的金额异常。 */
async function scanAssets() {
  const setting = props.settingConfData;
  const validation = getRequiredSettingMessage(setting, "asset");
  if (validation) {
    showMessage(validation, 3000, "error");
    return;
  }
  scanning.value = true;
  try {
    const rootPath = await getHPath(setting.documentId);
    if (!rootPath) throw new Error("无法读取资产存放文档");
    const categories = JSON.parse(setting.config) as LedgerItem[];
    const documents = (await getYearDocs(setting.documentId)).filter(doc => /^\d{4}(?:\.sy)?$/.test(doc.name));
    const items: AssetScanItem[] = [];
    for (const doc of documents) {
      const { id, markdown } = await getTableBlockByDocId(doc.id);
      const location = `${rootPath}/${doc.name.replace(/\.sy$/, "")}`;
      const reference = { blockId: id, documentId: doc.id, location };
      if (!id) {
        items.push({
          ...reference, key: doc.id, status: "missing_reference",
          content: "年度资产表格", reason: "无法读取年度资产表格", raw: "",
        });
        continue;
      }
      const rows = markdown.split("\n").map(line => line.trim())
        .filter(line => line.startsWith("|") && line.endsWith("|")).slice(2);
      for (const [index, raw] of rows.entries()) {
        const [date, parent, child, amount] = splitMarkdownTableRow(raw);
        const validAmount = !!amount && /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(amount) && Number.isFinite(Number(amount));
        const categoryMatches = categories.some(category => category.name.trim() === parent
          && category.children?.some(entry => entry.name.trim() === child));
        items.push({
          ...reference,
          key: `${doc.id}-${index}`, raw,
          status: !validAmount ? "invalid_amount" : !categoryMatches ? "category_mismatch" : "normal",
          content: [date, parent, child, amount].filter(Boolean).join(" · ") || "—",
          reason: !validAmount ? "余额缺失或不是有效数字"
            : !categoryMatches ? "分类未出现在当前资产配置中" : "",
        });
      }
    }
    assetRootPath.value = rootPath;
    assetScanResult.value = items;
    assetScanTime.value = new Date().toISOString();
    showMessage(`扫描完成，共发现 ${items.length} 条资产记录`, 2500, "info");
  } catch (error) {
    console.error("扫描资产数据失败", error);
    showMessage(error instanceof Error ? error.message : "资产数据扫描失败", 3000, "error");
  } finally {
    scanning.value = false;
  }
}

async function refreshScan(resetOperationState: boolean) {
  scanning.value = true;
  if (resetOperationState) {
    selectedBlockIds.value = [];
  }
  try {
    scanResult.value = await scanPledgeData(props.settingConfData);
    const scannedIds = new Set(scanResult.value.items.map(item => item.blockId));
    selectedBlockIds.value = selectedBlockIds.value.filter(blockId => scannedIds.has(blockId));
    showMessage(`扫描完成，共发现 ${scanResult.value.items.length} 条 pledge 数据`, 2500, "info");
  } catch (error) {
    console.error("扫描 pledge 数据失败", error);
    showMessage(error instanceof Error ? error.message : "数据扫描失败", 3000, "error");
  } finally {
    scanning.value = false;
  }
}

function toggleSelectAll() {
  const visibleIds = new Set(filteredItems.value.map(item => item.blockId));
  if (allVisibleSelected.value) {
    selectedBlockIds.value = selectedBlockIds.value.filter(blockId => !visibleIds.has(blockId));
    return;
  }
  selectedBlockIds.value = Array.from(new Set([...selectedBlockIds.value, ...visibleIds]));
}

function openBatchCleanConfirm() {
  const items = [...selectedCleanItems.value];
  if (!items.length) return;
  alert(BatchCleanConfirm, {
    title: "批量清洗 pledge 属性",
    width: "860px",
    height: "auto",
    props: {
      items,
      async onConfirm() {
        cleaning.value = true;
        try {
          const result = await cleanPledgeData(items);
          selectedBlockIds.value = [];
          await refreshScan(false);
          showOperationResult("清洗结果", result);
          return true;
        } finally {
          cleaning.value = false;
        }
      },
    },
  });
}

function openBatchDeleteConfirm() {
  const items = [...selectedItems.value];
  if (!items.length) return;
  alert(BatchDeleteConfirm, {
    title: "批量删除 pledge 数据",
    width: "760px",
    height: "auto",
    props: {
      items,
      async onConfirm() {
        deleting.value = true;
        try {
          const result = await deletePledgeData(items);
          selectedBlockIds.value = [];
          await refreshScan(false);
          showOperationResult("删除结果", result);
          return true;
        } finally {
          deleting.value = false;
        }
      },
    },
  });
}

function exportData(scope: "managed" | "all") {
  if (!scanResult.value) return;
  const content = serializePledgeExport(scanResult.value, scope);
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `siyuan-pledger-${scope}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function openImportDialog() {
  if (!scanResult.value) return;
  alert(ImportPledgeDialog, {
    title: "导入记账数据",
    width: "900px",
    height: "auto",
    props: {
      settingConfData: props.settingConfData,
      scanResult: scanResult.value,
      async onImport(preview: ImportPreview): Promise<ImportResult> {
        importing.value = true;
        try {
          const result = await importPledgeData(preview, props.settingConfData);
          await refreshScan(false);
          return result;
        } finally {
          importing.value = false;
        }
      },
    },
  });
}

function openBlock(blockId: string) {
  props.openBlock(blockId);
}

function openDetails(title: string, blockId: string, documentId: string, content: string) {
  detail.value = { title, blockId, documentId, content };
  detailDialog.value?.showModal();
}

function openCleanConfirm(item: PledgeScanItem) {
  if (!item.repairable || !item.proposedAttribute) return;
  alert(CleanPledgeConfirm, {
    title: "清洗 pledge 属性",
    width: "960px",
    height: "auto",
    props: {
      item,
      async onConfirm() {
        const result = await cleanPledgeData([item]);
        await refreshScan(false);
        showOperationResult("清洗结果", result);
        return true;
      },
    },
  });
}

/** 等确认弹窗关闭后再展示结果，避免两个弹窗重叠。 */
function showOperationResult(title: string, result: CleanResult) {
  window.setTimeout(() => {
    alert(CleanResultDialog, {
      title,
      width: "720px",
      height: "auto",
      props: { result },
    });
  }, 0);
}

function formatLocation(item: PledgeScanItem): string {
  const notebook = item.notebookName || item.notebookId || "未知笔记本";
  const path = item.hPath || item.path || item.documentId || "无法读取路径";
  return [notebook, ...path.split("/").filter(Boolean)].join(" / ");
}

function formatContent(item: PledgeScanItem): string {
  if (!item.record || item.status === "content_mismatch") return item.content || "无法读取";
  const { parentName, childName, amount } = item.record;
  return `${parentName} · ${childName} · ${amount.toFixed(2)}`;
}

function formatAttribute(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString();
}
</script>

<style scoped>
.pl-maintenance {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.pl-maintenance-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  min-height: 66px;
}

.pl-maintenance-header p {
  flex: 1 1 320px;
  margin: 0;
  color: var(--pl-pc-muted, var(--pl-color-text-secondary));
  font-size: 14px;
  line-height: 1.5;
}

.pl-maintenance-side { display: flow-root; }
.pl-maintenance-side h3:first-child { margin-top: 9px; }

.pl-maintenance-side h3 {
  margin: 16px 0 8px;
  color: var(--pl-pc-ink, var(--pl-color-text));
  font-size: 16px;
  line-height: 24px;
}

.pl-maintenance-meta {
  margin: 10px 0 0;
  overflow-wrap: anywhere;
  color: var(--pl-pc-muted, var(--pl-color-text-secondary));
  font-size: 12px;
  line-height: 1.5;
}

.pl-maintenance-actions,
.pl-record-batch-actions,
.pl-maintenance-types {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pl-maintenance-actions { margin-left: auto; }
.pl-record-batch-actions { justify-content: flex-end; margin-bottom: 4px; }

.pl-maintenance .pl-maintenance-actions .pl-button {
  min-height: 42px;
  padding: 0 16px;
  border: 1px solid var(--pl-pc-line, var(--pl-color-border));
  border-radius: 8px;
  color: var(--pl-pc-ink, var(--pl-color-text));
  background: var(--pl-pc-panel, var(--pl-color-background));
  font-size: 14px;
  font-weight: 400;
  white-space: nowrap;
}

.pl-maintenance .pl-maintenance-actions .pl-maintenance-primary {
  padding-inline: 12px;
  color: var(--pl-pc-primary-text, #fff);
  background: var(--pl-pc-primary-bg, #1d2026);
  border-color: transparent;
  font-weight: 600;
}

.pl-maintenance .pl-record-batch-actions .pl-button {
  min-height: 34px;
  padding: 7px 10px;
  border: 1px solid var(--pl-pc-line, var(--pl-color-border));
  border-radius: 7px;
  color: var(--pl-pc-ink, var(--pl-color-text));
  background: var(--pl-pc-panel, var(--pl-color-background));
  font-size: 14px;
  font-weight: 400;
}

.pl-maintenance .pl-record-batch-actions .pl-maintenance-danger:not(:disabled) {
  color: var(--pl-pc-expense, var(--pl-color-error));
}

.pl-maintenance button:disabled, .pl-maintenance-side button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.pl-record-table-wrap {
  max-height: 545px;
  overflow: auto;
  border: 1px solid var(--pl-pc-line, var(--pl-color-border));
  border-radius: 12px;
  background: var(--pl-pc-panel, var(--pl-color-background));
  box-shadow: 0 2px 8px #181b2107;
}

.pl-asset-records { margin-top: 12px; }

.pl-record-table {
  width: 100%;
  min-width: 700px;
  border-collapse: collapse;
  table-layout: fixed;
}

.pl-record-table th,
.pl-record-table td {
  padding: 11px 9px;
  border-bottom: 1px solid var(--pl-pc-line, var(--pl-color-border));
  text-align: left;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.pl-record-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  color: var(--pl-pc-muted, var(--pl-color-text-secondary));
  background: var(--pl-pc-soft, var(--pl-color-surface-light));
  font-weight: 600;
}

.pl-status-filter {
  display: grid;
  gap: 8px;
  margin: 8px 0 18px;
}

.pl-status-filter button,
.pl-maintenance-types button {
  padding: 7px 10px;
  border: 1px solid var(--pl-pc-line, var(--pl-color-border));
  border-radius: 7px;
  color: var(--pl-pc-ink, var(--pl-color-text));
  background: var(--pl-pc-panel, var(--pl-color-background));
  cursor: pointer;
  font: inherit;
}

.pl-status-filter button {
  display: flex;
  justify-content: space-between;
  text-align: left;
  gap: 10px;
}

.pl-status-filter button[aria-pressed="true"],
.pl-maintenance-types button[aria-pressed="true"] {
  color: var(--pl-pc-accent-ink, #9b3c22);
  background: var(--pl-pc-tint, #fff1eb);
  border-color: color-mix(in srgb, var(--pl-pc-accent, #ee744d) 42%, var(--pl-pc-panel, #fff));
}

.pl-record-table tbody tr:hover {
  background: var(--pl-pc-soft, var(--pl-color-surface-light));
}

.pl-record-table th.pl-select-cell { width: 34px; }
.pl-record-table th:nth-last-child(6) { width: 16%; }
.pl-record-table th:last-child { width: 68px; }

.pl-select-cell {
  text-align: center !important;
}

.pl-select-cell input {
  margin: 0;
  vertical-align: middle;
}

.pl-reason-cell {
  color: var(--pl-pc-muted, var(--pl-color-text-secondary));
}

.pl-operation-cell {
  white-space: normal;
}

.pl-record-table code {
  font-size: inherit;
}

.pl-table-action {
  padding: 3px;
  border: 0;
  color: var(--pl-pc-muted, var(--pl-color-text-secondary));
  background: transparent;
  cursor: pointer;
  font-size: 12px;
}

.pl-table-action:hover {
  text-decoration: underline;
}

.pl-maintenance-detail {
  width: min(520px, calc(100% - 32px));
  max-height: calc(100% - 32px);
  box-sizing: border-box;
  padding: 24px;
  border: 1px solid var(--pl-pc-line, var(--pl-color-border));
  border-radius: 14px;
  color: var(--pl-pc-ink, var(--pl-color-text));
  background: var(--pl-pc-panel, var(--pl-color-background));
}

.pl-maintenance-detail::backdrop { background: #1d202655; }
.pl-maintenance-detail h3 { margin: 0 0 18px; font-size: 19px; }
.pl-maintenance-detail p { margin: 8px 0; }
.pl-maintenance-detail pre {
  max-height: 40vh;
  margin: 12px 0 18px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.pl-maintenance .pl-maintenance-detail .pl-button {
  display: block;
  margin-left: auto;
  padding: 8px 14px;
  border: 0;
  border-radius: 7px;
  color: var(--pl-pc-primary-text, #fff);
  background: var(--pl-pc-primary-bg, #1d2026);
}

.pl-status-tag {
  display: inline-block;
  padding: 3px 6px;
  border-radius: 4px;
  color: var(--pl-pc-muted, var(--pl-color-text-secondary));
  background: var(--pl-pc-soft, var(--pl-color-surface-light));
}

.pl-status-tag.is-managed {
  color: var(--pl-pc-income, #385f4a);
  background: color-mix(in srgb, var(--pl-pc-income, #385f4a) 10%, var(--pl-pc-panel, #fff));
}

.pl-status-tag.is-conflict,
.pl-status-tag.is-content_mismatch,
.pl-status-tag.is-invalid_attribute,
.pl-status-tag.is-broken_reference {
  color: var(--pl-pc-accent-ink, #9b3c22);
  background: var(--pl-pc-tint, #fff1eb);
}

.pl-record-table .pl-maintenance-empty {
  padding: 24px;
  text-align: center;
  color: var(--pl-pc-muted, var(--pl-color-text-secondary));
}
</style>
