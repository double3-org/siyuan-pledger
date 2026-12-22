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
        <button type="button" :aria-current="activeSettingSection === 'aiImport' ? 'page' : undefined" @click="activeSettingSection = 'aiImport'">
          云导入
        </button>
        <button type="button" :aria-current="activeSettingSection === 'appearance' ? 'page' : undefined" @click="activeSettingSection = 'appearance'">
          外观
        </button>
      </nav>

      <div v-if="activeSettingSection === 'appearance'" class="pl-setting-panel">
        <div class="pl-setting-row">
          <strong>主色来源</strong>
          <div class="pl-setting-options" role="group" aria-label="主色来源">
            <label v-for="(label, mode) in modes" :key="mode">
              <input type="radio" v-model="localSetting.accentMode" :value="mode" :name="storageGroupName + '-accent'">
              <span>{{ label }}</span>
            </label>
          </div>
        </div>
        <div class="pl-setting-row">
          <label>主色<p>实时预览，取消可恢复原配色</p></label>
          <div class="pl-colors">
            <input type="color" aria-label="主色" :disabled="!custom" :value="activeColor"
              @input="hex = ($event.target as HTMLInputElement).value">
            <input type="text" aria-label="HEX" class="pl-form-input" :disabled="!custom" :value="custom ? hex : activeColor"
              :aria-invalid="custom && !validHex" @input="hex = ($event.target as HTMLInputElement).value">
            <i></i><i></i><i></i>
          </div>
        </div>
      </div>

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

      <div v-if="activeSettingSection === 'aiImport'" class="pl-setting-panel">
        <div class="pl-setting-row pl-cloud-row">
          <label :for="storageGroupName + '-cloud'">云导入<p>开启后，打开插件时检查一次可导入记录</p></label>
          <input :id="storageGroupName + '-cloud'" class="pl-cloud-toggle" type="checkbox" role="switch" v-model="localSetting.cloudImportEnabled">
        </div>
        <div class="pl-setting-row">
          <label :for="`${storageGroupName}-feishu-document`">
            飞书云文档链接
            <p>填写新版飞书云文档链接（含 /docx/）</p>
          </label>
          <input :id="`${storageGroupName}-feishu-document`" v-model.trim="localSetting.feishuDocumentUrl" type="url"
            autocapitalize="none" spellcheck="false" class="pl-form-input" />
        </div>
        <div class="pl-setting-row">
          <label :for="`${storageGroupName}-feishu-app-id`">
            App ID
            <p>使用企业自建应用，并开通读取云文档权限</p>
          </label>
          <input :id="`${storageGroupName}-feishu-app-id`" v-model.trim="localSetting.feishuAppId" type="text"
            autocapitalize="none" spellcheck="false" class="pl-form-input" />
        </div>
        <div class="pl-setting-row">
          <label :for="`${storageGroupName}-feishu-app-secret`">
            App Secret
            <p>使用「清空文档」需开通编辑权限，并允许应用编辑该文档</p>
          </label>
          <input :id="`${storageGroupName}-feishu-app-secret`" v-model.trim="localSetting.feishuAppSecret" type="password"
            autocomplete="off" class="pl-form-input" />
        </div>
        <div class="pl-setting-row">
          <div>
            <strong>siyuan-pledger-helper</strong>
            <p>复制 Skill 安装说明和当前表单配置<br />已填写的 App ID 和 App Secret 也会复制</p>
          </div>
          <div>
            <button class="pl-button" type="button" @click="copyHelperSetup">复制 Skill 配置</button>
          </div>
        </div>
        <div v-if="cleanAiImportData" class="pl-setting-row">
          <div>
            <strong>导入数据管理</strong>
            <p>默认保留30天导入记录</p>
          </div>
          <div>
            <button class="pl-button" type="button" :disabled="cleaning" @click="cleanImportData">
              {{ cleaning ? '正在检查…' : '清理本地数据' }}
            </button>
          </div>
        </div>
      </div>

    </div>

    <div class="pl-setting-footer">
      <button class="pl-button" type="button" :disabled="saving" @click="closeSetting">取消</button>
      <button class="pl-button pl-setting-primary-button" type="button" :disabled="saving" @click="saveSettingData">
        {{ saving ? '保存中…' : '保存' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { showMessage } from 'siyuan';
import { accentPreview, activeColor } from '@/utils/theme-utils';
import { computed, onBeforeUnmount, ref, useId, watchEffect } from 'vue';

const props = defineProps<{
  // 关闭设置面板
  closeSetting: () => void,
  // 保存设置
  saveSetting: (settingData: SettingConfig) => Promise<void>,
  settingConfData: SettingConfig,
  initialSection?: SettingSection,
  cleanAiImportData?: () => Promise<void>,
}>();

// 初始化本地设置数据
const localSetting = ref<SettingConfig>({
  bookkeepingDocumentId: "",
  bookkeepingStorageMode: "",
  bookkeepingMonthlyBudget: "3000",
  bookkeepingConfig: "",
  // 旧设置中的图标仍可供现有分类引用，保存时随其他设置原样带回。
  iconConfig: "[]",
  ...props.settingConfData
});
const modes = { default: '插件默认', siyuan: '跟随思源', custom: '自定义' };
const custom = computed(() => localSetting.value.accentMode === 'custom');
const hex = ref(localSetting.value.accentColor);
const validHex = computed(() => /^#[\da-f]{6}$/i.test(hex.value));
watchEffect(() => {
  if (validHex.value) localSetting.value.accentColor = hex.value;
  const { accentMode, accentColor } = localSetting.value;
  accentPreview.value = { accentMode, accentColor };
});
onBeforeUnmount(() => { accentPreview.value = undefined; });

const activeSettingSection = ref<SettingSection>(props.initialSection ?? "asset");
const storageGroupName = useId();
const saving = ref(false);
const cleaning = ref(false);

async function copyHelperSetup() {
  const { config, bookkeepingConfig, feishuDocumentUrl, feishuAppId, feishuAppSecret } = localSetting.value;
  const missing = '未配置，请向我确认';
  const credentials = [
    feishuAppId?.trim() ? `App ID：${feishuAppId.trim()}` : '',
    feishuAppSecret?.trim() ? `App Secret：${feishuAppSecret.trim()}` : '',
  ].filter(Boolean);

  const prompt = [
    '请帮我安装并配置 siyuan-pledger-helper Skill，用于配合思源 pLedger 插件的云导入功能。',
    'https://github.com/double3-org/skills/tree/main/siyuan-pledger-helper',
    `\n我的资产分类配置：\n${config?.trim() || missing}`,
    `\n我的记账标签配置：\n${bookkeepingConfig?.trim() || missing}`,
    `\n我的飞书云文档链接：${feishuDocumentUrl?.trim() || missing}`,
    ...(credentials.length ? ['\n如果你需要通过飞书 API 读写文档，请使用以下凭据：', ...credentials] : []),
  ].join('\n');

  try {
    await navigator.clipboard.writeText(prompt);
    showMessage('Skill 配置已复制', 2000, 'info');
  } catch {
    showMessage('复制失败，请检查剪贴板权限后重试', 3000, 'error');
  }
}

async function cleanImportData() {
  cleaning.value = true;
  try {
    await props.cleanAiImportData?.();
  } finally {
    cleaning.value = false;
  }
}

// 保存设置数据
const saveSettingData = async () => {
  if (saving.value) return;
  if (custom.value && !validHex.value) {
    activeSettingSection.value = 'appearance';
    showMessage('请输入六位 HEX 色值，例如 #ee744d', 3000, 'error');
    return;
  }
  saving.value = true;
  try {
    await props.saveSetting(localSetting.value);
  } finally {
    saving.value = false;
  }
};
</script>

<style scoped lang="css">
/* 让设置面板背景沿思源弹窗的主题圆角裁切。 */
:global(.b3-dialog__container:has(.pl-setting-main)) {
  overflow: hidden;
}

.pl-setting-main {
  --setting-bg: #f7f7f8;
  --setting-panel: #fff;
  --setting-soft: #f7f6f5;
  --setting-tabs: #eeedef;
  --setting-ink: #1d2026;
  --setting-muted: #626a78;
  --setting-border: #e1e2e5;
  --setting-tint: var(--pledger-tint, #fff0e9);
  --setting-accent: var(--pledger-ink, #9b3c22);
  --setting-primary-bg: var(--pledger-tone, #1d2026);
  --setting-primary-hover: var(--pledger-tone, #343a44);
  --setting-primary-ink: var(--pledger-on-tone, #fff);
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
  --setting-tint: var(--pledger-tint, #43312b);
  --setting-accent: var(--pledger-ink, #ffae91);
  --setting-primary-bg: var(--pledger-tone, #eeeeef);
  --setting-primary-hover: var(--pledger-tone, #d7dae0);
  --setting-primary-ink: var(--pledger-on-tone, #1d2026);
}

.pl-setting-body {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 12px;
  min-height: 0;
}

.pl-setting-sidebar {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  width: min(100%, 400px);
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
.pl-setting-row-top { align-items: stretch; }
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
  height: auto;
  min-height: 136px;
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

.pl-colors { display: flex; gap: 8px; align-items: center; }
.pl-colors input[type="color"] { width: 42px; height: 34px; padding: 0; border: none; }
.pl-colors .pl-form-input { max-width: 110px; }
.pl-colors i { width: 20px; height: 20px; border-radius: 50%; background: var(--setting-tint); }
.pl-colors i + i { background: var(--pledger-tone, #ee744d); }
.pl-colors i:last-child { background: var(--setting-accent); }
.pl-setting-row.pl-cloud-row { grid-template-columns: 1fr auto; }
.pl-cloud-toggle {
  box-sizing: border-box;
  border: 0;
  appearance: none;
  width: 40px;
  padding: 3px;
  border-radius: 20px;
  background: var(--setting-muted);
  cursor: pointer;
}
.pl-cloud-toggle::before { content: ""; display: block; width: 18px; height: 18px; border-radius: 50%; background: white; }
.pl-cloud-toggle:checked { background: var(--pledger-tone, #ee744d); }
.pl-cloud-toggle:checked::before { transform: translateX(16px); }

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

.pl-setting-main .pl-setting-primary-button:hover {
  filter: saturate(1.25);
  background-color: var(--setting-primary-hover);
  border-color: var(--setting-primary-hover);
}

@media (max-width: 680px) {
  .pl-setting-main { padding-inline: 12px; }
  .pl-setting-row { grid-template-columns: minmax(0, 1fr); gap: 8px; }
}
</style>
