import "./utils/cally-registration-guard";
import "cally";
import {
  Plugin,
  Menu,
  Dialog,
  getFrontend,
  openTab,
  openMobileFileById,
  showMessage,
} from "siyuan";
import { createApp, reactive } from "vue";

import { alert } from "./utils/dialog-utils";

import SettingView from "./view/Setting.vue";
import MainView from "./view/pc/PCMain.vue";
import MobileView from "./view/mobile/MobileMain.vue";
import { defaultIconSymbols } from "./config/defaultIcons";
import type { AiImportData, AiImportHistory } from "./services/aiImportService";
import { parseFeishuDocumentUrl } from "./services/feishuDocumentService";
import { getSettingValidationMessage, sanitizeSvgSymbol } from "./utils/pl-utils";
import { installAccent } from "./utils/theme-utils";
import "./index.css";

const settingConfFile = "setting.json"; // 插件的数据，会被保存在 data/storage/petal/<name>/​ 下
const aiImportHistoryFile = "ai-import-history.json";
const draftRetention = 30 * 24 * 60 * 60 * 1000;
type ImportDraft = { data: AiImportData; updatedAt: number };
const defaultSettingConfData: SettingConfig = {
  documentId: "",
  config: "",
  planNum: "",
  bookkeepingDocumentId: "",
  bookkeepingStorageMode: "",
  bookkeepingMonthlyBudget: "3000",
  bookkeepingConfig: "",
  iconConfig: "[]",
  cloudImportEnabled: true,
  accentMode: "default",
  accentColor: "#ee744d",
  feishuDocumentUrl: "",
  feishuAppId: "",
  feishuAppSecret: "",
};
const settingConfData = reactive<SettingConfig>({ ...defaultSettingConfData });

export default class PersonalLedgerPlug extends Plugin {
  private isMobile = getFrontend().endsWith("mobile");
  private mobileDockView: ReturnType<typeof createApp> | null = null;
  private stopAccent?: () => void;
  private readonly importedRecords = new Map<string, AiImportData | null>();
  private readonly importDrafts = new Map<string, ImportDraft>();
  private readonly lastCleanup = new Map<string, string>();
  private importHistoryWrite = Promise.resolve();
  private readonly aiImportHistory: AiImportHistory = {
    get: (id) => this.importedRecords.get(id),
    getDraft: (id) => this.importDrafts.get(id)?.data,
    cleanup: async (sourceKey, visibleIds, force) => {
      const day = new Date().toDateString();
      if (!force && sourceKey && this.lastCleanup.get(sourceKey) === day) return;
      await this.cleanAiImportData(sourceKey, visibleIds, sourceKey ? [sourceKey, day] : undefined);
    },
    save: async (item) => {
      // 写入账本后先记住记录，避免一次历史保存失败导致本次会话中重复导入。
      this.importedRecords.set(item.id, item.data);
      this.importDrafts.delete(item.id);
      await this.persistAiImportHistory();
    },
    saveDraft: async (id, data) => {
      if (this.importedRecords.has(id)) throw new Error("记录已导入");
      const previous = this.importDrafts.get(id);
      const draft = { data, updatedAt: Date.now() };
      this.importDrafts.set(id, draft);
      try {
        await this.persistAiImportHistory();
      } catch (error) {
        if (this.importDrafts.get(id) === draft) {
          if (previous) this.importDrafts.set(id, previous);
          else this.importDrafts.delete(id);
        }
        throw error;
      }
    },
  };

  private persistAiImportHistory(
    cleanup?: { drafts: Map<string, ImportDraft>; details: Map<string, AiImportData | null>; stamp?: [string, string] },
  ): Promise<void> {
    const task = this.importHistoryWrite.then(async () => {
      const imported = new Map(this.importedRecords);
      const drafts = new Map(this.importDrafts);
      const lastCleanup = new Map(this.lastCleanup);
      if (cleanup?.stamp) lastCleanup.set(...cleanup.stamp);
      for (const [id, draft] of cleanup?.drafts ?? []) {
        if (drafts.get(id) === draft) drafts.delete(id);
      }
      for (const [id, detail] of cleanup?.details ?? []) {
        if (imported.get(id) === detail) imported.set(id, null);
      }
      const response = await this.saveData(aiImportHistoryFile, {
        imported: Object.fromEntries(imported),
        drafts: Object.fromEntries(drafts),
        lastCleanup: Object.fromEntries(lastCleanup),
      }) as unknown as { code: number } | undefined;
      if (response && response.code !== 0) throw new Error("云导入历史保存失败");
      if (cleanup?.stamp) this.lastCleanup.set(...cleanup.stamp);
      for (const [id, draft] of cleanup?.drafts ?? []) {
        if (this.importDrafts.get(id) === draft) this.importDrafts.delete(id);
      }
      for (const [id, detail] of cleanup?.details ?? []) {
        if (this.importedRecords.get(id) === detail) this.importedRecords.set(id, null);
      }
    });
    this.importHistoryWrite = task.catch(() => undefined);
    return task;
  }

  private async cleanAiImportData(sourceKey?: string, visibleIds?: string[], stamp?: [string, string]) {
    const cutoff = Date.now() - draftRetention;
    const drafts = new Map([...this.importDrafts].filter(([, draft]) => draft.updatedAt <= cutoff));
    const visible = new Set(visibleIds);
    const details = new Map([...this.importedRecords].filter(([id, detail]) =>
      detail && sourceKey && visibleIds && id.startsWith(sourceKey + "/") && !visible.has(id)));
    if (!drafts.size && !details.size && !stamp) return;
    await this.persistAiImportHistory({ drafts, details, stamp });
  }

  private async manualAiCleanup() {
    if (!window.confirm("清空本地云导入数据？导入标记和保存的修改将被清除，账本记录会保留。")) return;
    const task = this.importHistoryWrite.then(async () => {
      const imported = new Map(this.importedRecords);
      const drafts = new Map(this.importDrafts);
      const response = await this.saveData(aiImportHistoryFile, {}) as unknown as { code: number } | undefined;
      if (response && response.code !== 0) throw new Error("清理 云导入数据失败");
      // 清空期间新保存的记录由后续写入保留。
      for (const [id, data] of imported) {
        if (this.importedRecords.get(id) === data) this.importedRecords.delete(id);
      }
      for (const [id, draft] of drafts) {
        if (this.importDrafts.get(id) === draft) this.importDrafts.delete(id);
      }
      this.lastCleanup.clear();
    });
    this.importHistoryWrite = task.catch(() => undefined);
    try {
      await task;
      showMessage("云导入本地数据已清空", 2000, "info");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "清理 云导入数据失败", 3000, "error");
    }
  }

  private unmountMobileDockView(): void {
    this.mobileDockView?.unmount();
    this.mobileDockView = null;
  }

  // 注册思源移动端侧栏中的插件 Dock 入口
  private registerMobileDock(): void {
    const plugin = this;

    this.addDock({
      config: {
        position: "LeftTop",
        size: { width: 320, height: null },
        icon: "iconD3PlIcon",
        title: "pLedger",
        index: 0,
        show: true,
      },
      data: null,
      type: "pLedgerMobileDock",
      init() {
        const element = this.element as HTMLElement;
        element.classList.add("pl-mobile-dock", "pl-pledger-root");
        plugin.unmountMobileDockView();
        plugin.mobileDockView = createApp(MobileView, {
          settingConfData,
          openSettings: () => plugin.openSetting("aiImport"),
          aiImportHistory: plugin.aiImportHistory,
          openBlock: (id: string) => openMobileFileById(plugin.app, id),
        });
        plugin.mobileDockView.mount(element);
      },
      destroy() {
        plugin.unmountMobileDockView();
      },
    });
  }

  // 初始化顶栏的菜单
  initTopBarMenu = (rect: any) => {
    const menu = new Menu("pledgerTopbarMenu");

    menu.addItem({
      icon: "iconD3PlIcon",
      label: "打开账本",
      click: () => {
        this.openTab();
      },
    });

    menu.addItem({
      icon: "iconSettings",
      label: "设置",
      click: () => {
        this.openSetting();
      },
    });

    if (this.isMobile) {
      menu.fullscreen();
    } else {
      var rectDom =
        document.querySelector("#barPlugins") ||
        document.querySelector("#barMore");
      if (rect.width === 0 && rectDom) {
        rect = rectDom.getBoundingClientRect();
      }
      menu.open({
        x: rect.right,
        y: rect.bottom,
        isLeft: true,
      });
    }
  };

  // 加载设置面板
  openSetting(initialSection: SettingSection = "asset"): void {
    const settingPanelId = `pledger-setting-panel-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let settingView: ReturnType<typeof createApp> | null = null;
    const dialog = new Dialog({
      title: "pLedger 插件设置",
      content: `<div id="${settingPanelId}" class="pl-pledger-root" style="height: 100%;"></div>`,
      width: this.isMobile ? "100%" : "min(960px, calc(100vw - 24px))",
      destroyCallback: () => {
        settingView?.unmount();
        settingView = null;
      },
    });

    const self = this;

    function closeSetting() {
      dialog.destroy();
    }

    async function saveSetting(settingData: SettingConfig) {
      const nextSettingData = normalizeSettingConf(settingData);
      const validationMessage = getSettingValidationMessage(nextSettingData) || getFeishuSettingValidationMessage(nextSettingData);
      if (validationMessage) {
        showMessage(validationMessage, 3000, "error");
        return;
      }

      try {
        const response = await self.saveData(settingConfFile, nextSettingData) as unknown as { code: number } | undefined;
        if (response && response.code !== 0) throw new Error("设置保存失败");
      } catch {
        showMessage("设置保存失败，请重试", 3000, "error");
        return;
      }

      // 保留对象引用，让已经打开的账本收到最新设置。
      Object.assign(settingConfData, nextSettingData);
      registerSettingIcons(self, nextSettingData);
      showMessage("设置已保存", 2000, "info");
      if (settingView) closeSetting();
    }

    const settingPanel = document.getElementById(settingPanelId);
    if (!settingPanel) {
      dialog.destroy();
      return;
    }

    settingView = createApp(SettingView, {
      closeSetting,
      saveSetting,
      settingConfData,
      initialSection,
      cleanAiImportData: () => this.manualAiCleanup(),
    });

    settingView.mount(settingPanel);
  }

  // 打开 tab
  openTab(): void {
    if (this.isMobile) {
      // 移动端弹窗打开
      const mobileDialog = alert(MobileView, {
        title: "pLedger",
        isMobile: true,
        props: {
          settingConfData,
          openSettings: () => this.openSetting("aiImport"),
          aiImportHistory: this.aiImportHistory,
          openBlock: (id: string) => {
            mobileDialog?.destroy();
            openMobileFileById(this.app, id);
          },
        },
      });
    } else {
      const id = "pLedgerPluginTab";
      const plugin = this;
      const views = new WeakMap<Element, ReturnType<typeof createApp>>();
      this.addTab({
        type: id,
        init() {
          this.element.classList.add("pl-pledger-root");
          const mainView = createApp(MainView, {
            settingConfData,
            openSettings: () => plugin.openSetting("aiImport"),
            aiImportHistory: plugin.aiImportHistory,
            openBlock(blockId: string) {
              void openTab({
                app: plugin.app,
                doc: { id: blockId },
                openNewTab: true,
              });
            },
          });
          mainView.mount(this.element);
          views.set(this.element, mainView);
        },
        destroy() {
          views.get(this.element)?.unmount();
          views.delete(this.element);
        },
      });
      // 桌面端新标签页打开
      openTab({
        app: this.app,
        custom: {
          title: "pLedger",
          icon: "iconD3PlIcon",
          id: this.name + id,
        },
      });
    }
  }

  // 初始化插件
  async onload() {
    const frontEnd = getFrontend();
    this.isMobile = frontEnd === "mobile" || frontEnd === "browser-mobile";

    // 设置和导入记录先加载，再挂载可能立即创建的移动端账本。
    Object.assign(settingConfData, normalizeSettingConf(await this.loadData(settingConfFile)));
    this.stopAccent = installAccent(settingConfData);
    const importHistory = await this.loadData(aiImportHistoryFile) as {
      imported?: Record<string, AiImportData | null>;
      drafts?: Record<string, AiImportData | ImportDraft>;
      lastCleanup?: Record<string, string>;
    } | null;
    Object.entries(importHistory?.imported ?? {}).forEach(([id, data]) => this.importedRecords.set(id, data));
    Object.entries(importHistory?.lastCleanup ?? {}).forEach(([key, day]) => this.lastCleanup.set(key, day));
    const loadedAt = Date.now();
    for (const [id, draft] of Object.entries(importHistory?.drafts ?? {})) {
      this.importDrafts.set(id, "updatedAt" in draft ? draft : { data: draft, updatedAt: loadedAt });
    }
    if (Object.values(importHistory?.drafts ?? {}).some(draft => !("updatedAt" in draft))) {
      await this.persistAiImportHistory().catch(() => undefined);
    }
    registerSettingIcons(this, settingConfData);

    if (this.isMobile) {
      this.registerMobileDock();
    }

    // 注册顶栏
    const topBarElement = this.addTopBar({
      icon: "iconD3PlIcon", // 图标
      title: "pledger 账本", // 鼠标悬停时显示的标题
      position: "right",
      callback: () => {
        let rect = topBarElement.getBoundingClientRect();
        this.initTopBarMenu(rect);
      },
    });
  }

  async onLayoutReady() {
    //布局加载完成的时候，会自动调用这个函数
  }

  async onunload() {
    this.stopAccent?.();
    this.unmountMobileDockView();
  }

  async uninstall() {
    // 卸载插件时删除插件数据
    await Promise.all([this.removeData(settingConfFile), this.removeData(aiImportHistoryFile)]);
  }
}

function normalizeSettingConf(data: Partial<SettingConfig> | undefined): SettingConfig {
  return {
    ...defaultSettingConfData,
    ...(data || {}),
    bookkeepingMonthlyBudget: data?.bookkeepingMonthlyBudget || "3000",
    iconConfig: data?.iconConfig || "[]",
    cloudImportEnabled: data?.cloudImportEnabled !== false,
    accentMode: data?.accentMode === "custom" || data?.accentMode === "siyuan" ? data.accentMode : "default",
    accentColor: data?.accentColor && /^#[\da-f]{6}$/i.test(data.accentColor) ? data.accentColor : defaultSettingConfData.accentColor,
    feishuDocumentUrl: typeof data?.feishuDocumentUrl === "string" ? data.feishuDocumentUrl.trim() : "",
    feishuAppId: typeof data?.feishuAppId === "string" ? data.feishuAppId.trim() : "",
    feishuAppSecret: typeof data?.feishuAppSecret === "string" ? data.feishuAppSecret.trim() : "",
  };
}

function getFeishuSettingValidationMessage(setting: SettingConfig): string {
  if (!setting.cloudImportEnabled) return "";
  const { feishuDocumentUrl, feishuAppId, feishuAppSecret } = setting;
  if (!feishuDocumentUrl && !feishuAppId && !feishuAppSecret) return "";
  if (!feishuDocumentUrl || !feishuAppId || !feishuAppSecret) {
    return "请填写完整的飞书云文档链接、App ID 和 App Secret";
  }
  try {
    parseFeishuDocumentUrl(feishuDocumentUrl);
    return "";
  } catch {
    return "请填写有效的飞书或 Lark 新版云文档链接";
  }
}

function getIconSymbols(iconConfig: string): string[] {
  try {
    const iconList = JSON.parse(iconConfig || "[]");
    if (!Array.isArray(iconList)) return [];

    return iconList
      .map((item: IconConfigItem) => sanitizeSvgSymbol(item?.symbol || ""))
      .filter(Boolean);
  } catch (error) {
    console.error("图标配置解析失败，仅使用内置默认图标", error);
    return [];
  }
}

function registerSettingIcons(plugin: Plugin, settingData: SettingConfig) {
  // 内置图标不进入设置页，但始终注册，避免旧资产配置引用失效。
  [...defaultIconSymbols, ...getIconSymbols(settingData.iconConfig)].forEach((icon) => {
    plugin.addIcons(icon);
  });
}
