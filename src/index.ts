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
import { createApp, ref } from "vue";

import { alert } from "./utils/dialog-utils";

import SettingView from "./view/Setting.vue";
import MainView from "./view/pc/PCMain.vue";
import MobileView from "./view/mobile/MobileMain.vue";
import { defaultIconSymbols } from "./config/defaultIcons";
import { getSettingValidationMessage, sanitizeSvgSymbol } from "./utils/pl-utils";
import "./index.css";

const settingConfFile = "setting.json"; // 插件的数据，会被保存在 data/storage/petal/<name>/​ 下
const defaultSettingConfData: SettingConfig = {
  documentId: "",
  config: "",
  planNum: "",
  bookkeepingDocumentId: "",
  bookkeepingStorageMode: "",
  bookkeepingMonthlyBudget: "3000",
  bookkeepingConfig: "",
  iconConfig: "[]",
};
const settingConfData = ref<SettingConfig>({ ...defaultSettingConfData });

export default class PersonalLedgerPlug extends Plugin {
  private isMobile = getFrontend().endsWith("mobile");
  private mobileDockView: ReturnType<typeof createApp> | null = null;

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
          settingConfData: settingConfData.value,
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
  openSetting(): void {
    if (this.isMobile) {
      showMessage("请使用桌面端进行配置", 3000, "info");
      return;
    }

    const settingPanelId = `pledger-setting-panel-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let settingView: ReturnType<typeof createApp> | null = null;
    const dialog = new Dialog({
      title: "pLedger 插件设置",
      content: `<div id="${settingPanelId}" class="pl-pledger-root" style="height: 100%;"></div>`,
      width: "960px",
      destroyCallback: () => {
        settingView?.unmount();
      },
    });

    const self = this;

    function closeSetting() {
      dialog.destroy();
    }

    function saveSetting(settingData: SettingConfig) {
      const validationMessage = getSettingValidationMessage(settingData);
      if (validationMessage) {
        showMessage(validationMessage, 3000, "error");
        return;
      }

      const nextSettingData = normalizeSettingConf(settingData);
      self.saveData(settingConfFile, nextSettingData);
      settingConfData.value = nextSettingData;
      registerSettingIcons(self, nextSettingData);
      showMessage("设置已保存", 2000, "info");
      closeSetting();
    }

    const settingPanel = document.getElementById(settingPanelId);
    if (!settingPanel) {
      dialog.destroy();
      return;
    }

    settingView = createApp(SettingView, {
      closeSetting,
      saveSetting,
      settingConfData: settingConfData.value,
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
          settingConfData: settingConfData.value,
          openBlock: (id: string) => {
            mobileDialog?.destroy();
            openMobileFileById(this.app, id);
          },
        },
      });
    } else {
      const id = "pLedgerPluginTab";
      const plugin = this;
      this.addTab({
        type: id,
        init() {
          this.element.classList.add("pl-pledger-root");
          const mainView = createApp(MainView, {
            settingConfData: settingConfData.value,
            openBlock(blockId: string) {
              void openTab({
                app: plugin.app,
                doc: { id: blockId },
                openNewTab: true,
              });
            },
          });
          mainView.mount(this.element);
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

    if (this.isMobile) {
      this.registerMobileDock();
    }

    // 读取插件设置
    settingConfData.value = normalizeSettingConf(await this.loadData(settingConfFile));
    registerSettingIcons(this, settingConfData.value);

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
    this.unmountMobileDockView();
  }

  async uninstall() {
    // 卸载插件时删除插件数据
    this.removeData(settingConfFile);
  }
}

function normalizeSettingConf(data: Partial<SettingConfig> | undefined): SettingConfig {
  return {
    ...defaultSettingConfData,
    ...(data || {}),
    bookkeepingMonthlyBudget: data?.bookkeepingMonthlyBudget || "3000",
    iconConfig: data?.iconConfig || "[]",
  };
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
