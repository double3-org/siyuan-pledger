<template>
  <div class="pl-setting-main">
    <div class="pl-setting-body">
      <nav class="pl-setting-sidebar" aria-label="设置分类">
        <button type="button" :aria-current="activeSettingSection === 'asset' ? 'page' : undefined" @click="activeSettingSection = 'asset'">
          资产配置
        </button>
        <button type="button" :aria-current="activeSettingSection === 'bookkeeping' ? 'page' : undefined" @click="activeSettingSection = 'bookkeeping'">
          记账配置
        </button>
        <button type="button" :aria-current="activeSettingSection === 'icon' ? 'page' : undefined" @click="activeSettingSection = 'icon'">
          图标配置
        </button>
      </nav>

      <div v-if="activeSettingSection === 'asset'" class="pl-setting-panel">
        <div class="pl-setting-row">
          <label>
            数据存放位置
            <p>请复制文档id到此处, 请不要频繁调整该配置</p>
          </label>
          <input type="text" v-model="localSetting.documentId" aria-label="资产数据存放位置" placeholder="文档 ID" class="pl-form-input" />
        </div>

        <div class="pl-setting-row">
          <label>
            目标金额
            <p>请填写目标金额，默认100W</p>
          </label>
          <input type="text" inputmode="decimal" v-model="localSetting.planNum" aria-label="目标金额" placeholder="目标金额" class="pl-form-input" />
        </div>

        <div class="pl-setting-row pl-setting-row-top">
          <label>
            配置
            <p>请按照如下格式填入配置</p>
            <pre class="overflow-x-auto">
<code>[{
  "name": "支付宝",
  "icon": "iconAlipayIcon",
  "children": [
    { "name": "余额宝" },
    { "name": "定期" }
  ]
}]</code></pre>
          </label>
          <textarea v-model="localSetting.config" aria-label="资产分类配置" placeholder="请填入配置" class="pl-form-textarea" />
        </div>
      </div>

      <div v-if="activeSettingSection === 'bookkeeping'" class="pl-setting-panel">
        <div class="pl-setting-row">
          <label>
            数据存放位置
            <p>集中存放请填写文档 ID；按日期存放请填写笔记本 ID</p>
          </label>
          <input type="text" v-model="localSetting.bookkeepingDocumentId" aria-label="记账数据存放位置" placeholder="文档或笔记本 ID" class="pl-form-input" />
        </div>

        <div class="pl-setting-row">
          <label>
            存放方式
            <p>请选择记账数据的存放方式
              <br />
              <span class="pl-setting-help">- 集中存放: 记账数据将按 yyyy-MM 格式存放于指定文档中</span>
              <br />
              <span class="pl-setting-help">- 按日期存放: 会按日记配置按天存放记账数据</span>
            </p>
          </label>
          <div class="pl-setting-options" role="group" aria-label="存放方式">
            <label><input type="radio" v-model="localSetting.bookkeepingStorageMode" value="central" :name="storageGroupName"><span>集中存放</span></label>
            <label><input type="radio" v-model="localSetting.bookkeepingStorageMode" value="date" :name="storageGroupName"><span>按日期存放</span></label>
          </div>
        </div>

        <div class="pl-setting-row">
          <label>
            每月预算
            <p>用于后续记账统计，默认 3000 每月</p>
          </label>
          <input type="text" inputmode="decimal" v-model="localSetting.bookkeepingMonthlyBudget" aria-label="每月预算" placeholder="每月预算" class="pl-form-input" />
        </div>

        <div class="pl-setting-row pl-setting-row-top">
          <label>
            标签配置
            <pre class="overflow-x-auto"><code>[{
  "name": "餐饮",
  "icon": "🍔",
  "children": [
    { "name": "早餐" },
    { "name": "午餐" },
    { "name": "晚餐" },
    { "name": "零食" },
    { "name": "其他" }
  ]
}]</code></pre>
          </label>
          <textarea v-model="localSetting.bookkeepingConfig" aria-label="记账标签配置" placeholder="请填入记账配置" class="pl-form-textarea" />
        </div>
      </div>

      <div v-if="activeSettingSection === 'icon'" class="pl-setting-panel">
        <div class="pl-setting-row pl-setting-row-top">
          <label>
            新增图标
            <p>粘贴完整的 symbol 标签，系统会自动解析图标名称和预览</p>
          </label>
          <div class="pl-icon-editor">
            <textarea v-model="newIconSymbol" aria-label="图标 SVG 代码" placeholder="<symbol id=&quot;iconExample&quot; viewBox=&quot;0 0 1024 1024&quot;>...</symbol>" class="pl-form-textarea" />
            <div class="pl-icon-editor-footer">
              <div v-if="parsedIcon" class="pl-icon-preview-card">
                <span class="pl-icon-preview" v-html="getIconPreview(parsedIcon.symbol)"></span>
                <code>{{ parsedIcon.name }}</code>
              </div>
              <span v-else-if="newIconSymbol" class="pl-icon-error">{{ iconError }}</span>
              <button class="pl-button" :disabled="!parsedIcon" @click="addIcon">添加图标</button>
            </div>
          </div>
        </div>

        <div class="pl-setting-row pl-setting-row-top">
          <label>
            已有图标
            <p>用户维护的图标</p>
          </label>
          <div class="pl-icon-list">
            <div v-if="!iconList.length" class="pl-icon-empty">暂无自定义图标</div>
            <div v-for="item in iconList" :key="item.name" class="pl-icon-item">
              <span class="pl-icon-preview" v-html="getIconPreview(item.symbol)"></span>
              <div class="pl-icon-info">
                <strong>{{ item.name }}</strong>
                <p>{{ getSymbolViewBox(item.symbol) }}</p>
              </div>
              <button class="pl-button" @click="removeIcon(item.name)">删除</button>
            </div>
          </div>
        </div>
      </div>

    </div>

    <div class="pl-setting-footer">
      <button class="pl-button" @click="closeSetting">取消</button>
      <button class="pl-button pl-setting-primary-button" @click="saveSettingData">保存</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { defaultIconSymbols } from '@/config/defaultIcons';
import { sanitizeSvgSymbol } from '@/utils/pl-utils';

const props = defineProps<{
  // 关闭设置面板
  closeSetting: () => void,
  // 保存设置
  saveSetting: (settingData: SettingConfig) => void,
  settingConfData: SettingConfig
}>();

const defaultIconNames = new Set(defaultIconSymbols.map(getSymbolName).filter(Boolean));

// 初始化本地设置数据
const localSetting = ref<SettingConfig>({
  bookkeepingDocumentId: "",
  bookkeepingStorageMode: "",
  bookkeepingMonthlyBudget: "3000",
  bookkeepingConfig: "",
  iconConfig: "[]",
  ...props.settingConfData
});
const activeSettingSection = ref<"asset" | "bookkeeping" | "icon">("asset");
const storageGroupName = useId();
const iconList = ref<IconConfigItem[]>(parseIconConfig(localSetting.value.iconConfig));
const newIconSymbol = ref("");
const parsedIcon = computed(() => parseIconSymbol(newIconSymbol.value));
const iconError = computed(() => {
  if (!newIconSymbol.value.trim()) return "";
  if (!newIconSymbol.value.includes("<symbol")) return "请粘贴完整的 symbol 标签";
  if (!getSymbolName(newIconSymbol.value)) return "没有解析到 symbol 的 id";
  if (!getSymbolName(newIconSymbol.value).startsWith("icon")) return "图标 id 需要以 icon 开头";
  if (defaultIconNames.has(getSymbolName(newIconSymbol.value))) return "该图标是内置默认图标，不需要重复维护";
  return "图标内容无法解析";
});

// 保存设置数据
const saveSettingData = () => {
  syncIconConfig();
  props.saveSetting(localSetting.value);
};

function addIcon() {
  if (!parsedIcon.value) return;

  const icon = parsedIcon.value;
  const index = iconList.value.findIndex(item => item.name === icon.name);
  if (index >= 0) {
    iconList.value[index] = icon;
  } else {
    iconList.value.push(icon);
  }
  syncIconConfig();
  newIconSymbol.value = "";
}

function removeIcon(name: string) {
  iconList.value = iconList.value.filter(item => item.name !== name);
  syncIconConfig();
}

function syncIconConfig() {
  localSetting.value.iconConfig = JSON.stringify(iconList.value, null, 2);
}

function parseIconConfig(iconConfig: string): IconConfigItem[] {
  try {
    const data = JSON.parse(iconConfig || "[]");
    if (!Array.isArray(data)) return [];

    return data
      .map((item: IconConfigItem) => parseIconSymbol(item?.symbol || ""))
      .filter((item: IconConfigItem | undefined): item is IconConfigItem => !!item);
  } catch (error) {
    console.error("图标配置解析失败，用户自定义图标将显示为空", error);
    return [];
  }
}

function parseIconSymbol(symbol: string): IconConfigItem | undefined {
  const symbolText = sanitizeSvgSymbol(symbol);
  const name = getSymbolName(symbolText);
  if (!symbolText || !name || !name.startsWith("icon") || defaultIconNames.has(name)) return undefined;

  return {
    name,
    symbol: symbolText,
  };
}

function getSymbolName(symbol: string): string {
  return symbol.match(/\bid=["']([^"']+)["']/)?.[1] || "";
}

function getSymbolViewBox(symbol: string): string {
  return symbol.match(/\bviewBox=["']([^"']+)["']/)?.[1] || "未设置 viewBox";
}

function getIconPreview(symbol: string): string {
  const safeSymbol = sanitizeSvgSymbol(symbol);
  const viewBox = safeSymbol.match(/\bviewBox=["']([^"']+)["']/)?.[1] || "0 0 1024 1024";
  const content = safeSymbol
    .replace(/<symbol[^>]*>/, "")
    .replace(/<\/symbol>/, "")
    .trim();

  return `<svg viewBox="${viewBox}" aria-hidden="true">${content}</svg>`;
}
</script>

<style scoped lang="css">
.pl-setting-main {
  --setting-bg: #f7f7f8;
  --setting-panel: #fff;
  --setting-soft: #f7f6f5;
  --setting-tabs: #eeedef;
  --setting-ink: #1d2026;
  --setting-muted: #626a78;
  --setting-border: #e1e2e5;
  --setting-tint: #fff0e9;
  --setting-accent: #9b3c22;
  --setting-primary-bg: #1d2026;
  --setting-primary-ink: #fff;
  box-sizing: border-box;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 16px;
  max-height: calc(100dvh - 100px);
  padding: 16px 24px;
  color: var(--setting-ink);
  background: var(--setting-bg);
  font: 14px/1.4 "Microsoft YaHei", system-ui, sans-serif;
}

:global(html[data-theme-mode="dark"] .pl-setting-main) {
  --setting-bg: #1b1d21;
  --setting-panel: #26292e;
  --setting-soft: #2b2d31;
  --setting-tabs: #303237;
  --setting-ink: #f0f1f3;
  --setting-muted: #b3bac4;
  --setting-border: #3d4148;
  --setting-tint: #43312b;
  --setting-accent: #ffae91;
  --setting-primary-bg: #eeeeef;
  --setting-primary-ink: #1d2026;
}

.pl-setting-body {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 12px;
  min-height: 0;
}

.pl-setting-sidebar {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  width: min(100%, 330px);
  box-sizing: border-box;
  padding: 4px;
  border-radius: 10px;
  background: var(--setting-tabs);
}

.pl-setting-sidebar button {
  padding: 7px 2px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--setting-muted);
  font: inherit;
  cursor: pointer;
}

.pl-setting-sidebar button[aria-current="page"] {
  background: var(--setting-panel);
  color: var(--setting-ink);
  font-weight: 600;
}

.pl-setting-panel {
  overflow: auto;
  min-width: 0;
  padding: 0 16px;
  border-radius: 12px;
  background: var(--setting-panel);
}

.pl-setting-row {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: 16px;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid var(--setting-border);
}

.pl-setting-row:last-child { border-bottom: 0; }
.pl-setting-row-top { align-items: start; }
.pl-setting-row > label { font-weight: 600; }

.pl-setting-row p,
.pl-setting-row pre {
  margin: 4px 0 0;
  color: var(--setting-muted);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
}

.pl-setting-row pre {
  overflow-x: auto;
  padding: 8px;
  border-radius: 7px;
  background: var(--setting-soft);
}

.pl-setting-main .pl-form-input,
.pl-setting-main .pl-form-textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 40px;
  padding: 8px 10px;
  border: 1px solid var(--setting-border);
  border-radius: 8px;
  color: var(--setting-ink);
  background: var(--setting-panel);
}

.pl-setting-main :is(.pl-form-input, .pl-form-textarea):focus-visible {
  outline: 2px solid var(--setting-accent);
  outline-offset: 1px;
}

.pl-setting-main :is(.pl-form-input, .pl-form-textarea)::placeholder {
  color: var(--setting-muted);
  opacity: 1;
}

.pl-setting-main .pl-form-textarea {
  height: 136px;
  resize: vertical;
}

.pl-setting-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pl-setting-options label { position: relative; }
.pl-setting-options input { position: absolute; opacity: 0; }
.pl-setting-options span {
  display: block;
  padding: 7px 10px;
  border: 1px solid var(--setting-border);
  border-radius: 8px;
  background: var(--setting-soft);
  cursor: pointer;
}

.pl-setting-options input:checked + span {
  border-color: var(--setting-accent);
  color: var(--setting-accent);
  background: var(--setting-tint);
}

.pl-setting-options input:focus-visible + span {
  outline: 2px solid var(--setting-accent);
  outline-offset: 2px;
}

.pl-icon-editor,
.pl-icon-list {
  display: grid;
  align-content: start;
  gap: 8px;
  min-width: 0;
}

.pl-icon-editor-footer,
.pl-icon-item,
.pl-icon-preview-card {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pl-icon-editor-footer button { margin-left: auto; }
.pl-icon-editor-footer button:disabled { cursor: not-allowed; opacity: .5; }
.pl-icon-list { max-height: 280px; overflow: auto; }

.pl-icon-item {
  padding: 8px;
  border-radius: 8px;
  background: var(--setting-soft);
}

.pl-icon-info { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.pl-icon-preview-card { min-width: 0; overflow-wrap: anywhere; }

.pl-icon-preview {
  display: grid;
  width: 32px;
  height: 32px;
  flex: none;
  place-items: center;
  border-radius: 7px;
  background: var(--setting-tabs);
}

.pl-icon-preview :deep(svg) {
  width: 18px;
  height: 18px;
  fill: currentColor;
}

.pl-icon-empty { color: var(--setting-muted); }
.pl-icon-error { color: var(--pl-color-error); font-size: 12px; }

.pl-setting-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.pl-setting-main .pl-button {
  flex: none;
  min-height: 36px;
  color: var(--setting-ink);
  border: 1px solid var(--setting-border);
  border-radius: 8px;
  background: var(--setting-panel);
  font: inherit;
}

.pl-setting-main .pl-setting-primary-button {
  color: var(--setting-primary-ink);
  background: var(--setting-primary-bg);
  border-color: var(--setting-primary-bg);
  font-weight: 600;
}

@media (max-width: 680px) {
  .pl-setting-main { padding-inline: 12px; }
  .pl-setting-row { grid-template-columns: minmax(0, 1fr); gap: 8px; }
}
</style>
