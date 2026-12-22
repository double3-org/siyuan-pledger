import { fetchSyncPost } from "siyuan";

export interface FeishuDocumentSnapshot {
  documentId: string;
  sourceKey: string;
  revisionId: number;
  childCount: number;
  children: { id: string; text: string }[];
}

type FeishuDocumentAddress = { url: string; documentId: string; apiOrigin: string };
type FeishuText = { elements?: { text_run?: { content?: string } }[] };
type FeishuBlock = {
  block_id: string;
  block_type: number;
  parent_id?: string;
  children?: string[];
  text?: FeishuText;
  code?: FeishuText;
};
type FeishuBlockPage = {
  items?: FeishuBlock[];
  has_more?: boolean;
  page_token?: string;
};
type FeishuResponse<T> = { code: number; data?: T; tenant_access_token?: string };

export function parseFeishuDocumentUrl(value: string): FeishuDocumentAddress {
  const invalid = "请输入飞书或 Lark 新版文档链接（/docx/…）。";
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(invalid);
  }

  const documentId = /^\/docx\/([A-Za-z0-9]+)\/?$/.exec(url.pathname)?.[1];
  const isLark = /(^|\.)larksuite\.com$/.test(url.hostname);
  const isFeishu = /(^|\.)(?:feishu\.cn|larkoffice\.com)$/.test(url.hostname);
  if (url.protocol !== "https:" || url.username || url.password || url.port || !documentId || (!isFeishu && !isLark)) {
    throw new Error(invalid);
  }

  return {
    url: `${url.origin}/docx/${documentId}`,
    documentId,
    apiOrigin: isLark ? "https://open.larksuite.com" : "https://open.feishu.cn",
  };
}

async function requestFeishu<T>(
  url: string,
  method: "GET" | "POST" | "DELETE",
  action: string,
  token?: string,
  payload?: Record<string, string | number>,
): Promise<FeishuResponse<T>> {
  let proxy;
  try {
    proxy = await fetchSyncPost("/api/network/forwardProxy", {
      url,
      method,
      contentType: "application/json; charset=utf-8",
      headers: token ? [{ Authorization: `Bearer ${token}` }] : [],
      redirect: false,
      timeout: 15000,
      payload,
    });
  } catch {
    throw new Error(`${action}失败，请检查思源与飞书的网络连接。`);
  }

  const status = proxy?.data?.status;
  if (proxy?.code !== 0 || typeof status !== "number" || typeof proxy.data.body !== "string") {
    throw new Error(`${action}失败，思源未收到飞书响应。请检查网络或思源代理权限。`);
  }

  let response: FeishuResponse<T> | undefined;
  try {
    response = JSON.parse(proxy.data.body) as FeishuResponse<T>;
  } catch {
    // 非 JSON 错误响应仍可按 HTTP 状态提示，不把远端响应或凭证写入日志。
  }
  const code = response?.code;
  if (status >= 200 && status < 300 && response && code === 0) return response;

  if (status === 429 || code === 99991400) throw new Error("飞书请求过于频繁，请稍后重试。");
  if (status === 409 || code === 1770021) throw new Error("飞书文档版本已变化，请刷新后重试。");
  if (!token) throw new Error("飞书鉴权失败，请核对 App ID、App Secret 和应用发布状态。");
  if (status === 404 || code === 1770002) throw new Error("找不到飞书文档，请核对文档链接。");
  if (status === 401 || status === 403 || code === 1770032 || code === 99991672) {
    throw new Error(`${action}失败，请检查应用 API 权限和文档中的应用授权。`);
  }
  throw new Error(`${action}失败（${typeof code === "number" && code !== 0 ? code : status}）。`);
}

async function getTenantAccessToken(setting: SettingConfig, apiOrigin: string): Promise<string> {
  const appId = setting.feishuAppId?.trim();
  const appSecret = setting.feishuAppSecret?.trim();
  if (!appId || !appSecret) throw new Error("请在插件设置中填写飞书 App ID 和 App Secret。");

  const response = await requestFeishu<never>(
    `${apiOrigin}/open-apis/auth/v3/tenant_access_token/internal`,
    "POST", "获取飞书凭证", undefined, { app_id: appId, app_secret: appSecret },
  );
  if (typeof response.tenant_access_token !== "string" || !response.tenant_access_token) {
    throw new Error("飞书未返回应用凭证，请核对自建应用配置。");
  }
  return response.tenant_access_token;
}

async function getDocumentRevision(documentApi: string, token: string): Promise<number> {
  const response = await requestFeishu<{ document?: { revision_id?: number } }>(
    documentApi, "GET", "读取飞书文档版本", token,
  );
  const revision = response.data?.document?.revision_id;
  if (revision === undefined || !Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("飞书未返回有效的文档版本。");
  }
  return revision;
}

export async function loadFeishuDocument(setting: SettingConfig, signal?: AbortSignal): Promise<FeishuDocumentSnapshot> {
  signal?.throwIfAborted();
  if (setting.cloudImportEnabled === false) throw new Error("云导入已关闭");
  const { apiOrigin, documentId } = parseFeishuDocumentUrl(setting.feishuDocumentUrl ?? "");
  const token = await getTenantAccessToken(setting, apiOrigin);
  signal?.throwIfAborted();
  const documentApi = `${apiOrigin}/open-apis/docx/v1/documents/${documentId}`;
  const revisionId = await getDocumentRevision(documentApi, token);
  const blocks: FeishuBlock[] = [];
  const pageTokens = new Set<string>();
  let pageToken: string | undefined;

  // 每一页读取同一文档版本，导入列表与清空时确认的文档内容一致。
  do {
    signal?.throwIfAborted();
    const query = new URLSearchParams({ page_size: "500", document_revision_id: String(revisionId) });
    if (pageToken) query.set("page_token", pageToken);
    const response = await requestFeishu<FeishuBlockPage>(`${documentApi}/blocks?${query}`, "GET", "读取飞书文档内容", token);
    signal?.throwIfAborted();
    const page = response.data;
    if (!Array.isArray(page?.items)) throw new Error("飞书返回的文档块格式无效。");
    blocks.push(...page.items);
    if (!page.has_more) break;
    pageToken = page.page_token;
    if (!pageToken || pageTokens.has(pageToken)) throw new Error("读取飞书文档分页失败，请刷新后重试。");
    pageTokens.add(pageToken);
  } while (pageToken);

  // 文档根块与文档使用同一 ID，它的直接子块决定批量删除的索引范围。
  const root = blocks.find((block) => block.block_id === documentId && block.block_type === 1);
  if (!root) throw new Error("飞书未返回文档根块。");
  const childCount = root.children?.length ?? blocks.filter((block) => block.parent_id === documentId).length;
  const children = blocks.flatMap((block) => {
    const content = block.text ?? block.code;
    const text = content?.elements?.map((element) => element.text_run?.content ?? "").join("");
    return text?.trim() ? [{ id: block.block_id, text }] : [];
  });

  return { documentId, sourceKey: `${apiOrigin}/${documentId}`, revisionId, childCount, children };
}

export async function clearFeishuDocument(setting: SettingConfig, snapshot: FeishuDocumentSnapshot, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (setting.cloudImportEnabled === false) throw new Error("云导入已关闭");
  const { apiOrigin, documentId } = parseFeishuDocumentUrl(setting.feishuDocumentUrl ?? "");
  if (snapshot.sourceKey !== `${apiOrigin}/${documentId}`) {
    throw new Error("飞书文档配置已变化，请刷新后重试。");
  }
  if (!snapshot.childCount) return;

  const token = await getTenantAccessToken(setting, apiOrigin);
  signal?.throwIfAborted();
  const documentApi = `${apiOrigin}/open-apis/docx/v1/documents/${documentId}`;
  if (await getDocumentRevision(documentApi, token) !== snapshot.revisionId) {
    throw new Error("飞书文档内容已变化，请刷新后重新确认清空。");
  }

  signal?.throwIfAborted();
  await requestFeishu(
    `${documentApi}/blocks/${documentId}/children/batch_delete?document_revision_id=${snapshot.revisionId}`,
    "DELETE", "清空飞书文档", token, { start_index: 0, end_index: snapshot.childCount },
  );
  signal?.throwIfAborted();
}
