import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { checkAiAssetDate, parseAiImportDocument, validateAiImport, type AiImportHistory } from "@/services/aiImportService";
import { loadFeishuDocument } from "@/services/feishuDocumentService";

export function useCloudImport(setting: SettingConfig, history?: AiImportHistory) {
  const enabled = computed(() => !!history && setting.cloudImportEnabled !== false);
  const unread = ref(false);
  const showAiImport = ref(false);
  const controller = new AbortController();
  const { signal } = controller;

  // 每个账本视图只检查一次，点击、配置变更或离开后不再接收结果。
  function dismiss() {
    controller.abort();
    unread.value = false;
  }
  watch(() => [
    enabled.value, setting.feishuDocumentUrl, setting.feishuAppId, setting.feishuAppSecret,
    setting.config, setting.bookkeepingConfig, setting.documentId, setting.bookkeepingDocumentId, setting.bookkeepingStorageMode,
  ], () => {
    dismiss();
    showAiImport.value = false;
  }, { flush: "sync" });
  onBeforeUnmount(dismiss);

  onMounted(async () => {
    if (!enabled.value || !history || !setting.feishuDocumentUrl || !setting.feishuAppId || !setting.feishuAppSecret) return;
    try {
      const source = await loadFeishuDocument(setting, signal);
      const dates = new Set<string>();
      for (const { data, imported } of parseAiImportDocument(source, history).items) {
        if (imported || validateAiImport(data, setting)) continue;
        if (data.kind === "bill") {
          unread.value = !signal.aborted;
          return;
        }
        dates.add(data.date);
      }
      for (const date of dates) {
        if (signal.aborted) return;
        const exists = await checkAiAssetDate(date, setting).catch(() => true);
        if (!exists) {
          unread.value = !signal.aborted;
          return;
        }
      }
    } catch {
      // 后台检查失败时保持静默，主动打开弹窗会独立重读并提供重试。
    }
  });

  function openImport() {
    dismiss();
    showAiImport.value = true;
  }
  return { enabled, unread, showAiImport, openImport };
}
