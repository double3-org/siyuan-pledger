<template>
  <form class="pl-ledger-edit-main" @submit.prevent="update">
    <label class="pl-ledger-edit-field">登记日期
      <!-- 新增时可选日期，编辑时固定为当前记录日期 -->
      <input type="date" v-model="selectedDate" :readonly="isEditMode" required />
    </label>

    <!-- 账户独立滚动，日期和保存操作留在视口内 -->
    <div class="pl-ledger-edit-accounts">
      <section v-for="(item, index) in ledgerForm" :key="index" class="pl-ledger-edit-group"
        :aria-label="item.name">
        <div class="pl-ledger-edit-group-name">{{ item.name }}</div>
        <div class="pl-ledger-edit-form">
          <label v-for="(child, childIndex) in item.children" :key="childIndex" class="pl-ledger-edit-field">
            {{ child.name }}
            <input type="number" inputmode="decimal" step="0.01" v-model="child.amount" />
          </label>
        </div>
      </section>
    </div>

    <div class="pl-ledger-edit-footer">
      <div v-if="canDelete || (isEditMode && openBlock)" class="pl-ledger-source-actions">
        <button v-if="canDelete" type="button" class="pl-ledger-cancel pl-ledger-delete"
          @click="emit('deleteRecord')">删除记录</button>
        <button v-if="isEditMode && openBlock" type="button" class="pl-ledger-cancel"
          :disabled="openingBlock" @click="openSourceBlock">跳转到块</button>
      </div>
      <button type="button" class="pl-ledger-cancel" @click="emit('close')">取消</button>
      <button type="submit" class="pl-ledger-save">{{ isEditMode ? '保存修改' : '保存登记' }}</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { showMessage } from "siyuan";
import { getAssetLedgerBlockId } from "@/services/assetLedgerService";
import currency from "currency.js";
import { ref } from 'vue';
import { getCurrentTime } from "@/api/siyuanApi"
import { deepClone } from "@/utils/pl-utils"

const emit = defineEmits<{
  (e: "update", value: LedgerItem[]): void
  (e: "close"): void
  (e: "deleteRecord"): void
}>()

const props = defineProps<{
  ledgerData?: LedgerItem[], // 账本数据
  confData: SettingConfig, // 配置数据
  isMobile?: boolean, // 是否为移动端
  openBlock?: (id: string) => void
  canDelete?: boolean
}>();

const ledgerForm = ref<LedgerItem[]>([])
const isEditMode = !!props.ledgerData?.length

const selectedDate = ref('')
const openingBlock = ref(false)

async function openSourceBlock() {
  if (!props.openBlock || openingBlock.value) return;
  openingBlock.value = true;
  try {
    const id = await getAssetLedgerBlockId(props.confData, selectedDate.value);
    if (!id) {
      showMessage('未找到资产记录所在的表格块', 3000, 'error');
      return;
    }
    emit('close');
    props.openBlock(id);
  } catch (error) {
    console.error('跳转资产表格块失败', error);
    showMessage('跳转到块失败', 3000, 'error');
  } finally {
    openingBlock.value = false;
  }
}

if (props.ledgerData) {
  ledgerForm.value = deepClone(props.ledgerData)
  selectedDate.value = props.ledgerData[0].time || ''
} else {
  getCurrentTime().then(res => selectedDate.value = res)
  newLedgerForm()
}

// 根据 confData.config 初始化 newLedgerItem
function newLedgerForm() {
  ledgerForm.value = JSON.parse(props.confData.config).map((conf: any) => ({
    time: selectedDate.value,
    name: conf.name,
    amount: 0,
    icon: conf.icon,
    children: conf.children.map((child: any) => ({
      name: child.name,
      amount: 0
    }))
  }))
}

const update = () => {
  ledgerForm.value.forEach(item => {
    // 统一时间
    item.time = selectedDate.value
    // 计算子项金额汇总
    const total = (item.children || []).reduce(
      (sum, citem) => {
        citem.time = selectedDate.value
        return sum.add(citem.amount || 0)
      },
      currency(0)
    )
    // 父级金额 = 子项汇总
    item.amount = total.value
  })
  emit('update', ledgerForm.value)
}

</script>

<style scoped lang="css">
.pl-ledger-edit-main {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 10px;
  max-height: min(640px, calc(100dvh - 96px));
  box-sizing: border-box;
  padding: 8px 24px 16px;
  min-width: 0;
  color: var(--pl-color-text);
  font-size: 14px;
}

.pl-ledger-edit-field {
  display: grid;
  gap: 5px;
}

.pl-ledger-edit-field input {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  padding: 9px;
  border: 1px solid var(--pl-color-border, #dddfe3);
  border-radius: 7px;
  background: var(--pl-color-background);
  color: inherit;
  font: inherit;
}

.pl-ledger-edit-accounts {
  min-height: 0;
  display: grid;
  align-content: start;
  gap: 12px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  padding: 2px 4px 2px 2px;
}

.pl-ledger-edit-group {
  display: grid;
  grid-template-columns: minmax(90px, 18%) minmax(0, 1fr);
  min-width: 0;
  border-radius: 8px;
  background: var(--pl-color-surface-light, #f7f6f5);
}

.pl-ledger-edit-group-name {
  display: flex;
  align-items: center;
  padding: 12px;
  border-inline-end: 1px solid var(--pl-color-border);
  overflow-wrap: anywhere;
  font-weight: 700;
}

.pl-ledger-edit-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
  padding: 12px;
}

.pl-ledger-edit-form input {
  padding: 6px 8px;
}

.pl-ledger-edit-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 14px;
  margin-top: 4px;
}

.pl-ledger-cancel,
.pl-ledger-save {
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: var(--pl-color-text-secondary);
  font: inherit;
  cursor: pointer;
}

.pl-ledger-source-actions {
  display: flex;
  gap: 14px;
  margin-right: auto;
}

.pl-ledger-delete {
  color: var(--pl-color-error);
}


.pl-ledger-save {
  padding: 11px 17px;
  border-radius: 8px;
  background: var(--pl-editor-action, #1d2026);
  color: var(--pl-editor-action-text, #fff);
  font-weight: 700;
}

@media (max-width: 768px) {
  .pl-ledger-edit-main {
    padding: 8px 16px 16px;
  }

  .pl-ledger-edit-field input {
    font-size: 16px;
  }
}

@media (max-width: 440px) {
  .pl-ledger-edit-group { grid-template-columns: minmax(0, 1fr); }
  .pl-ledger-edit-group-name { padding-block: 8px; border-inline-end: 0; border-bottom: 1px solid var(--pl-color-border); }
}
</style>
