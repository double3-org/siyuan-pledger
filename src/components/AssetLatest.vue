<!-- PC 资产页左侧总览 -->
<template>
  <PCTotalCard label="总资产" :value="accountTotal" :date="accountDate"
    :empty-text="latestLedgerList.length ? undefined : '暂无资产登记'"
    @refresh="emit('initData')" />
</template>

<script setup lang="ts">
import { showMessage } from 'siyuan'
import { deepClone, getRequiredSettingMessage } from '../utils/pl-utils';
import { replaceAssetLedger, saveAssetLedger, type AssetWriteResult } from '@/services/assetLedgerService';
const emit = defineEmits<{
  (e: "initData", written?: AssetWriteResult): void,
}>()

import LedgerEdit from './LedgerEdit.vue';
import { alert } from "../utils/dialog-utils"
import PCTotalCard from "./PCTotalCard.vue";

const props = defineProps<{
  openBlock?: (id: string) => void,
  settingConfData: SettingConfig, // 配置数据
  accountDate: string, // 账户日期
  latestLedgerList: LedgerItem[], // 最新资产列表
  accountTotal: string, // 资产总额
  isMobile?: boolean, // 是否为移动端
}>();

// 新增资产记录
const addLedgerItem = () => {
  const validationMessage = getRequiredSettingMessage(props.settingConfData, "asset");
  if (validationMessage) {
    showMessage(validationMessage, 3000, "error");
    return;
  }
  openLedgerEditDialog("登记资产");
}

// 编辑资产记录
const editLedgerItem = (acc: LedgerItem) => {
  openLedgerEditDialog("修改资产记录", [acc]);
}

function editLedgerDate(items: LedgerItem[]) {
  if (items.length) openLedgerEditDialog("修改资产记录", items, true);
}

defineExpose({ addLedgerItem, editLedgerItem, editLedgerDate });

// 打开编辑弹窗
const openLedgerEditDialog = (title: string, ledgerData?: LedgerItem[], canDelete = false) => {
  const originalLedgerData = ledgerData ? deepClone(ledgerData) : undefined;
  let busy = false;
  async function persist(items: LedgerItem[], deleting = false) {
    if (busy) return;
    busy = true;
    try {
      const date = (originalLedgerData ?? items)[0]?.time;
      if (!date) throw new Error("资产登记日期为空");
      const year = date.slice(0, 4);
      const written = originalLedgerData
        ? await replaceAssetLedger(props.settingConfData, year, originalLedgerData, items)
        : await saveAssetLedger(props.settingConfData, year, items);
      if (!written) throw new Error("资产表格未能更新");
      emit("initData", written);
      ledgerEditDialog?.destroy();
      showMessage(deleting ? "删除成功" : "保存成功", 3000, "info");
    } catch (error) {
      console.error("更新资产记录失败", error);
      showMessage("资产记录更新未完成，请刷新确认", 3000, "error");
    } finally {
      busy = false;
    }
  }
  const ledgerEditDialog = alert(LedgerEdit, {
    title,
    width: "min(640px, 92vw)",
    height: "auto",
    isMobile: props.isMobile,
    props: {
      confData: props.settingConfData,
      isMobile: props.isMobile,
      ledgerData,
      openBlock: props.openBlock,
      canDelete,
      onUpdate: (items: LedgerItem[]) => persist(items),
      onDeleteRecord: () => {
        if (canDelete && !busy && window.confirm(`确定删除 ${originalLedgerData?.[0]?.time} 的全部资产登记吗？`)) {
          void persist([], true);
        }
      }
    }
  });
}

</script>
