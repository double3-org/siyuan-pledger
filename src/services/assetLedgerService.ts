import {
  blockDocument,
  createDoc,
  getFileTreeById,
  getLedgerListByYearDocId,
  getTableBlockByDocId,
  getYearDocs,
  insertTableBlock,
  updateBlockContent,
} from "../api/siyuanApi";
import {
  config2TableMDHeader,
  getRequiredSettingMessage,
  json2TableMDBody,
  splitMarkdownTableRow,
  tableMD2json,
} from "../utils/pl-utils";

export type AssetWriteResult = { year: string; records: LedgerItem[]; warning?: string };

/** 按日期范围读取资产数据，桌面端和移动端共用同一套年度文档查询逻辑。 */
export async function getAssetLedgerListByDateRange(
  setting: SettingConfig,
  rangeStartDate: string,
  rangeEndDate: string,
  written?: AssetWriteResult | AssetWriteResult[],
): Promise<LedgerItem[]> {
  if (getRequiredSettingMessage(setting, "asset")) return [];

  const yearDocs = await getYearDocs(setting.documentId);
  if (!yearDocs) return [];

  const data: LedgerItem[] = [];
  const writtenYears = Array.isArray(written) ? written : written ? [written] : [];
  for (let year = Number(rangeStartDate.split("-")[0]); year <= Number(rangeEndDate.split("-")[0]); year++) {
    const yearDoc = yearDocs.find(item => item.name.replace(".sy", "") === String(year));
    // 思源的 SQL 索引可能晚于写入接口更新，刚写入的年度直接使用已保存的表格。
    const savedYear = writtenYears.find(result => result.year === String(year));
    const accountList = savedYear?.records ?? (yearDoc ? await getLedgerListByYearDocId(yearDoc.id, setting) : []);
    data.push(...accountList.filter(item => {
      if (!item.time) return false;
      return item.time >= rangeStartDate && item.time <= rangeEndDate;
    }));
  }
  return data;
}

/** 新增一条资产记录，统一处理年度文档、表格块和文档锁定。 */
export async function saveAssetLedger(
  setting: SettingConfig,
  yearDate: string,
  items: LedgerItem[],
  options: { aiImport?: boolean } = {},
): Promise<AssetWriteResult> {
  const yearDocumentId = await getYearDocumentId(setting.documentId, yearDate, true, options.aiImport);
  if (!yearDocumentId) throw new Error("创建年度资产文档失败");

  let { id: tableBlockId, markdown: tableBlockMarkdown } = await getTableBlockByDocId(yearDocumentId, options.aiImport);
  if (options.aiImport && tableBlockMarkdown.split("\n").some(line => {
    const date = splitMarkdownTableRow(line.trim())[0];
    return date && items.some(item => item.time === date);
  })) {
    throw new Error("当天已有资产登记，请修改日期");
  }
  if (!tableBlockId) {
    tableBlockMarkdown = config2TableMDHeader(setting.config);
  }

  tableBlockMarkdown += "\n" + json2TableMDBody(items);
  tableBlockId = tableBlockId
    ? await updateBlockContent(tableBlockId, tableBlockMarkdown)
    : await insertTableBlock(yearDocumentId, tableBlockMarkdown);

  if (!tableBlockId) throw new Error("保存资产表格失败");
  const locked = await blockDocument(yearDocumentId);
  if (!locked && !options.aiImport) throw new Error("锁定资产文档失败");
  return {
    year: yearDate,
    records: tableMD2json(tableBlockMarkdown, setting.config),
    ...(locked ? {} : { warning: "资产记录已写入，锁定资产文档失败" }),
  };
}

/** 编辑已有资产记录，只替换匹配到的原始行，避免误写成新表格。 */
export async function replaceAssetLedger(
  setting: SettingConfig,
  year: string,
  originLedgerData: LedgerItem | LedgerItem[],
  ledgerData: LedgerItem | LedgerItem[],
): Promise<AssetWriteResult | false> {
  const original = [originLedgerData].flat();
  const replacement = [ledgerData].flat();
  const date = original[0]?.time;
  const names = new Set(original.map(item => item.name));
  if (!date || date.slice(0, 4) !== year || original.some(item => item.time !== date)
    || replacement.some(item => item.time !== date || !names.has(item.name))) return false;

  const yearDocumentId = await getYearDocumentId(setting.documentId, year, false);
  if (!yearDocumentId) throw new Error("未找到年度资产文档");

  const { id: tableBlockId, markdown: tableBlockMarkdown } = await getTableBlockByDocId(yearDocumentId);
  if (!tableBlockId) throw new Error("未找到原资产表格");

  const tableLines = tableBlockMarkdown
    .split("\n")
    .map(line => line.trimEnd())
    .filter(line => line.startsWith("|") && line.endsWith("|"));

  if (tableLines.length < 2) throw new Error("未找到原资产记录");

  const headerLines = tableLines.slice(0, 2);
  const bodyLines = tableLines.slice(2);
  const isTargetRow = (line: string) => {
    const columns = splitMarkdownTableRow(line);
    return columns[0] === date && names.has(columns[1]);
  };
  const foundNames = new Set(bodyLines.filter(isTargetRow).map(line => splitMarkdownTableRow(line)[1]));
  if (foundNames.size !== names.size) throw new Error("未找到完整的原资产记录");
  const matchedIndex = bodyLines.findIndex(isTargetRow);

  const beforeLines = bodyLines.slice(0, matchedIndex);
  const afterLines = bodyLines.slice(matchedIndex).filter(line => !isTargetRow(line));
  const depth = splitMarkdownTableRow(headerLines[0]).length - 2;
  const nextRows = json2TableMDBody(replacement, depth).split("\n").filter(Boolean);
  const nextTableMarkdown = [...headerLines, ...beforeLines, ...nextRows, ...afterLines].join("\n");

  if (!(await updateBlockContent(tableBlockId, nextTableMarkdown))) return false;
  if (!(await blockDocument(yearDocumentId))) return false;
  return { year, records: tableMD2json(nextTableMarkdown, setting.config) };
}

export async function getAssetLedgerBlockId(setting: SettingConfig, date: string): Promise<string> {
  const docId = await getYearDocumentId(setting.documentId, date.slice(0, 4), false);
  return docId ? (await getTableBlockByDocId(docId)).id : "";
}

export async function hasAssetLedgerOnDate(setting: SettingConfig, date: string): Promise<boolean> {
  const docId = await getYearDocumentId(setting.documentId, date.slice(0, 4), false, true);
  if (!docId) return false;
  const { markdown } = await getTableBlockByDocId(docId, true);
  return markdown.split("\n").some(line => splitMarkdownTableRow(line.trim())[0] === date);
}

async function getYearDocumentId(
  rootDocumentId: string,
  year: string,
  createIfMissing: boolean,
  strict = false,
): Promise<string> {
  const fileList = await getFileTreeById(rootDocumentId, strict);
  const yearFile = fileList.find(file => file.name === `${year}.sy` || file.name === year);
  if (yearFile) return yearFile.id;
  if (!createIfMissing) return "";
  return createDoc(year, rootDocumentId);
}
