import currency from "currency.js";
import { getAiImportedPledge } from "@/api/siyuanApi";
import { getRequiredSettingMessage, singleLineRemark } from "@/utils/pl-utils";
import { hasAssetLedgerOnDate, saveAssetLedger, type AssetWriteResult } from "./assetLedgerService";
import { saveBookkeepingRecord, type StoredBookkeepingRecord } from "./bookkeepingService";
import type { FeishuDocumentSnapshot } from "./feishuDocumentService";

export type AiImportKind = "bill" | "asset";

export type AiBillData = {
  kind: "bill";
  type: "expense" | "income";
  date: string;
  parentName: string;
  childName: string;
  amount: number | null;
  displayTime: string;
  remark: string;
};

export type AiAssetData = {
  kind: "asset";
  date: string;
  accounts: { name: string; items: { name: string; amount: number | null }[] }[];
};

export type AiImportData = AiBillData | AiAssetData;
export type AiImportItem = { id: string; data: AiImportData; imported: boolean };
export type AiImportHistory = {
  get(id: string): AiImportData | null | undefined;
  cleanup?(sourceKey?: string, visibleIds?: string[], force?: boolean): Promise<void>;
  save(item: AiImportItem): Promise<void>;
  getDraft(id: string): AiImportData | undefined;
  saveDraft(id: string, data: AiImportData): Promise<void>;
};
export type AiImportResult = {
  succeeded: AiImportItem[];
  failures: { id: string; message: string }[];
  bills: StoredBookkeepingRecord[];
  assets: AssetWriteResult[];
};

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const asText = (value: unknown): string => typeof value === "string" ? value : "";
const asAmount = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function parseRecord(value: unknown): AiImportData | undefined {
  const record = asObject(value);
  const date = asText(record.date).trim();
  if (record.kind === "bill" && (record.type === "expense" || record.type === "income")) {
    return {
      kind: "bill",
      type: record.type,
      date,
      parentName: asText(record.parentName).trim(),
      childName: asText(record.childName).trim(),
      amount: asAmount(record.amount),
      displayTime: asText(record.displayTime).trim(),
      remark: asText(record.remark),
    };
  }
  if (record.kind !== "asset") return undefined;
  const accounts = Array.isArray(record.accounts) ? record.accounts.map(value => {
    const account = asObject(value);
    return {
      name: asText(account.name).trim(),
      items: Array.isArray(account.items) ? account.items.map(value => {
        const item = asObject(value);
        return { name: asText(item.name).trim(), amount: asAmount(item.amount) };
      }) : [],
    };
  }) : [];
  return { kind: "asset", date, accounts };
}

/** 只解析文档里的 JSON 文本和代码块，普通说明文字原样留在飞书。 */
export function parseAiImportDocument(snapshot: FeishuDocumentSnapshot, history: AiImportHistory) {
  const items: AiImportItem[] = [];
  let invalidCount = 0;
  for (const block of snapshot.children) {
    const text = block.text.trim();
    const fences = [...text.matchAll(/^[ \t]*```(?:json)?[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*\r?$/gim)];
    const payloads = fences.length
      ? fences.map(match => match[1])
      : (text.startsWith("{") || text.startsWith("[") || /^```json\b/i.test(text)) ? [text] : [];
    const occurrences = new Map<string, number>();
    payloads.forEach(payload => {
      let json: unknown;
      try {
        json = JSON.parse(payload);
      } catch {
        invalidCount++;
        return;
      }
      const entries: unknown[] = Array.isArray(json) ? json : [json];
      entries.forEach(entry => {
        const data = parseRecord(entry);
        if (!data) {
          invalidCount++;
          return;
        }
        // 块内重新排序不改变来源标识。同内容的多条记录按出现次数区分。
        const content = JSON.stringify(data);
        let hash = 0xcbf29ce484222325n;
        for (let index = 0; index < content.length; index++) {
          hash = BigInt.asUintN(64, (hash ^ BigInt(content.charCodeAt(index))) * 0x100000001b3n);
        }
        const signature = hash.toString(16);
        const occurrence = (occurrences.get(signature) ?? 0) + 1;
        occurrences.set(signature, occurrence);
        const id = `${snapshot.sourceKey}/${block.id}/${signature}/${occurrence}`;
        const previous = history.get(id);
        // 保留原始内容生成的来源标识，避免旧记录被重复导入。
        const record = previous ?? history.getDraft(id) ?? data;
        const normalized = record.kind === "bill" ? { ...record, remark: singleLineRemark(record.remark) } : record;
        items.push({ id, data: normalized, imported: previous !== undefined });
      });
    });
  }
  return { items, invalidCount };
}

function validMoney(amount: number | null): amount is number {
  if (amount === null || !Number.isFinite(amount)) return false;
  const value = currency(amount);
  return Number.isSafeInteger(value.intValue) && value.value === amount;
}

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000")) return false;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

export function validateAiImport(data: AiImportData, setting: SettingConfig): string {
  const section = data.kind === "bill" ? "bookkeeping" : "asset";
  const configurationError = getRequiredSettingMessage(setting, section);
  if (configurationError) return configurationError;
  if (!validDate(data.date)) return "请输入有效日期";

  const groups: LedgerItem[] = JSON.parse(data.kind === "bill" ? setting.bookkeepingConfig : setting.config);
  if (data.kind === "bill") {
    if (!validMoney(data.amount) || data.amount <= 0) return "请输入大于 0 且最多两位小数的金额";
    if (data.displayTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.displayTime)) return "请输入 HH:mm 格式的时间";
    const category = groups.find(group => group.name === data.parentName);
    return category?.children?.some(child => child.name === data.childName) ? "" : "分类未匹配，请选择记账分类";
  }

  if (data.accounts.length !== groups.length) return "请按资产配置填写全部账户";
  for (const group of groups) {
    const account = data.accounts.find(row => row.name === group.name);
    const children = group.children ?? [];
    if (!account || account.items.length !== children.length
      || !children.every(child => account.items.some(item => item.name === child.name))) {
      return `请核对「${group.name}」的账户分类`;
    }
    if (account.items.some(item => !validMoney(item.amount))) return `请填写「${group.name}」的有效余额，最多两位小数`;
  }
  return "";
}

export async function checkAiAssetDate(date: string, setting: SettingConfig): Promise<boolean> {
  if (!validDate(date) || getRequiredSettingMessage(setting, "asset")) return false;
  return hasAssetLedgerOnDate(setting, date);
}

// 即使桌面或移动端打开多个入口，同一次插件运行中的写入也按顺序执行。
let pendingWrite = Promise.resolve();
export function importAiRecords(items: AiImportItem[], setting: SettingConfig, history: AiImportHistory): Promise<AiImportResult> {
  const task = pendingWrite.then(() => writeImportRecords(items, setting, history));
  pendingWrite = task.then(() => undefined, () => undefined);
  return task;
}

async function writeImportRecords(items: AiImportItem[], setting: SettingConfig, history: AiImportHistory): Promise<AiImportResult> {
  const result: AiImportResult = { succeeded: [], failures: [], bills: [], assets: [] };
  const assetYears = new Map<string, (AiImportItem & { data: AiAssetData })[]>();
  const dates = new Set<string>();
  const fail = (id: string, error: unknown) => {
    result.failures.push({ id, message: error instanceof Error ? error.message : String(error) });
  };
  async function remember(item: AiImportItem) {
    const saved = { ...item, imported: true };
    result.succeeded.push(saved);
    try {
      await history.save(saved);
    } catch {
      fail(item.id, "记录已写入，保存导入历史失败");
    }
  }

  for (const item of items) {
    const previous = history.get(item.id);
    if (previous !== undefined || item.imported) {
      result.succeeded.push({ ...item, data: previous ?? item.data, imported: true });
      continue;
    }
    const { data } = item;
    const invalid = validateAiImport(data, setting);
    if (invalid) {
      fail(item.id, invalid);
      continue;
    }
    try {
      if (data.kind === "bill") {
        // 仅将已校验的业务字段传入账单新增接口，来源文档不能指定要更新的块。
        const { kind, amount, ...fields } = data;
        const previousPledge = await getAiImportedPledge(item.id);
        const bill = previousPledge
          ? JSON.parse(previousPledge) as StoredBookkeepingRecord
          : await saveBookkeepingRecord({ ...fields, amount: amount! }, setting, undefined, { silent: true, aiSourceId: item.id });
        if (!bill) throw new Error("写入记账记录失败");
        result.bills.push(bill);
        await remember({ ...item, data: {
          ...data, date: bill.date, type: bill.type, parentName: bill.parentName, childName: bill.childName,
          amount: bill.amount, displayTime: bill.displayTime ?? "", remark: bill.remark,
        } });
        continue;
      }
      if (dates.has(data.date) || await checkAiAssetDate(data.date, setting)) {
        throw new Error("当天已有资产登记或待导入记录，请修改日期");
      }
      dates.add(data.date);
      const year = data.date.slice(0, 4);
      const group = assetYears.get(year) ?? [];
      group.push({ ...item, data });
      assetYears.set(year, group);
    } catch (error) {
      fail(item.id, error);
    }
  }

  for (const [year, group] of assetYears) {
    try {
      const config: LedgerItem[] = JSON.parse(setting.config);
      const rows = group.flatMap(({ data }) => config.map(parent => {
        const account = data.accounts.find(entry => entry.name === parent.name)!;
        const children = (parent.children ?? []).map(child => ({
          name: child.name,
          amount: account.items.find(item => item.name === child.name)!.amount!,
          time: data.date,
        }));
        const amount = children.reduce((sum, child) => sum.add(child.amount), currency(0)).value;
        return { name: parent.name, icon: parent.icon, amount, time: data.date, children };
      }));
      // 同一年的快照一次写入，避免连续读取刚写入而尚未更新的年度索引。
      const saved = await saveAssetLedger(setting, year, rows, { aiImport: true });
      result.assets.push(saved);
      for (const item of group) {
        await remember(item);
        if (saved.warning) fail(item.id, saved.warning);
      }
    } catch (error) {
      group.forEach(item => fail(item.id, error));
    }
  }
  return result;
}
