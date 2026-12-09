<template>
  <form class="pl-bookkeeping-edit-main" @keydown="onKeydown" @submit.prevent="confirm">
    <fieldset class="pl-bookkeeping-type-tabs">
      <legend>收支类型</legend>
      <label>
        <input type="radio" name="pl-bookkeeping-type" value="expense" v-model="bookkeepingType" />
        <span>支出</span>
      </label>
      <label>
        <input type="radio" name="pl-bookkeeping-type" value="income" v-model="bookkeepingType" />
        <span>收入</span>
      </label>
    </fieldset>

    <div class="pl-bookkeeping-amount-field">
      <label :for="amountId">金额（元）</label>
      <div class="pl-bookkeeping-amount-tools">
        <button v-if="calculatorOpen" type="button" class="pl-bookkeeping-secondary"
          @click="deleteAmount">退格</button>
        <button type="button" class="pl-bookkeeping-secondary pl-bookkeeping-calculator-toggle"
          :aria-expanded="calculatorOpen" @click="calculatorOpen = !calculatorOpen">计算器</button>
      </div>
      <input :id="amountId" class="pl-bookkeeping-amount" type="text" inputmode="decimal"
        autocomplete="off" placeholder="0.00" :autofocus="!isMobile" :value="amountText" @input="updateAmount"
        @keydown="onAmountKeydown" />
    </div>

    <div v-if="calculatorOpen" class="pl-bookkeeping-keypad">
      <button v-for="key in keypadKeys" :key="key.value" type="button" :class="key.className"
        @click="handleKey(key.value)">
        {{ key.label }}
      </button>
    </div>

    <fieldset class="pl-bookkeeping-category">
      <legend>一级分类</legend>
      <div>
        <button v-for="(item, index) in bookkeepingConfigList" :key="index" type="button"
          :aria-pressed="selectedParentIndex === index" @click="selectParent(index)">{{ item.name }}</button>
      </div>
    </fieldset>

    <fieldset class="pl-bookkeeping-category">
      <legend>二级分类</legend>
      <div>
        <button v-for="(item, index) in childConfigList" :key="index" type="button"
          :aria-pressed="selectedChildIndex === index" @click="selectedChildIndex = index">{{ item.name }}</button>
      </div>
    </fieldset>

    <label class="pl-bookkeeping-field">日期
      <input type="date" v-model="selectedDate" required />
    </label>
    <label class="pl-bookkeeping-field">备注
      <input type="text" v-model="remark" placeholder="选填" />
    </label>

    <div class="pl-bookkeeping-actions">
      <div v-if="isEditMode" class="pl-bookkeeping-source-actions">
        <button type="button" class="pl-bookkeeping-secondary pl-bookkeeping-delete"
          @click="emit('deleteRecord')">删除</button>
        <button v-if="initialRecord?.blockId && openBlock" type="button" class="pl-bookkeeping-secondary"
          @click="openBlock(initialRecord.blockId)">跳转到块</button>
      </div>
      <button v-else type="button" class="pl-bookkeeping-secondary pl-bookkeeping-repeat"
        :disabled="!canSave" @click="saveAgain">保存并再记</button>
      <button type="button" class="pl-bookkeeping-secondary" @click="emit('close')">取消</button>
      <button type="submit" class="pl-bookkeeping-confirm" :disabled="!canSave">
        保存记录
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import currency from "currency.js";
import { computed, onMounted, ref, useId } from 'vue';
import { showMessage } from 'siyuan';
import { getCurrentTime } from "@/api/siyuanApi"

const emit = defineEmits<{
  (e: "update", value: BookkeepingRecord): void
  (e: "saveAgain", value: BookkeepingRecord, reset: () => void): void
  (e: "deleteRecord"): void
  (e: "close"): void
}>();

const props = defineProps<{
  confData: SettingConfig // 配置数据
  openBlock?: (id: string) => void
  initialRecord?: BookkeepingRecord & { blockId?: string } // 编辑时传入的原记录
  isMobile?: boolean // 兼容桌面与移动端弹窗传参
}>();

const bookkeepingType = ref<"expense" | "income">("expense");
const selectedParentIndex = ref(0);
const selectedChildIndex = ref(0);
const amountExpression = ref("0");
const selectedDate = ref("");
const remark = ref("");
const amountId = useId();
const calculatorOpen = ref(false);
const isEditMode = computed(() => !!props.initialRecord);

const keypadKeys = [
  { value: "7", label: "7" },
  { value: "8", label: "8" },
  { value: "9", label: "9" },
  { value: "/", label: "÷", className: "operator" },
  { value: "4", label: "4" },
  { value: "5", label: "5" },
  { value: "6", label: "6" },
  { value: "*", label: "×", className: "operator" },
  { value: "1", label: "1" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "-", label: "−", className: "operator" },
  { value: "0", label: "0" },
  { value: ".", label: "." },
  { value: "=", label: "=", className: "equal" },
  { value: "+", label: "+", className: "operator" },
];

// 记账配置分类
const bookkeepingConfigList = computed<LedgerItem[]>(() => {
  let categories: LedgerItem[] = [];
  try {
    const config = JSON.parse(props.confData.bookkeepingConfig || "[]");
    if (Array.isArray(config)) categories = config;
  } catch {
    // 配置无法读取时，仍保留历史记录所用的分类。
  }

  const record = props.initialRecord;
  if (!record) return categories;

  // 已停用的分类只补到当前表单，避免修改金额时连带改掉分类。
  const parent = categories.find(item => item.name === record.parentName);
  const child = { name: record.childName, amount: 0 };
  if (!parent) return [...categories, { name: record.parentName, amount: 0, children: [child] }];
  const children = parent.children ?? [];
  if (children.some(item => item.name === record.childName)) return categories;
  return categories.map(item => item === parent ? { ...item, children: [...children, child] } : item);
});

const childConfigList = computed<LedgerItem[]>(() => {
  return bookkeepingConfigList.value[selectedParentIndex.value]?.children || [];
});

// 计算表达式求值函数
function calculateExpression(expression: string): number {
  const normalizedExpression = expression.replace(/[+\-*/.]$/, "");
  const tokens = normalizedExpression.match(/\d+(?:\.\d+)?|[+\-*/]/g) || [];
  if (tokens.length === 0) return 0;
  if (tokens.join("") !== normalizedExpression || tokens.length % 2 === 0) {
    throw new Error("invalid expression");
  }

  type Operator = "+" | "-" | "*" | "/";
  const values: number[] = [];
  const operators: Operator[] = [];
  const priority: Record<Operator, number> = { "+": 1, "-": 1, "*": 2, "/": 2 };

  // 每次从栈中取出左右操作数，确保连续乘除也会按从左到右完整计算。
  const applyOperator = () => {
    const operator = operators.pop();
    const right = values.pop();
    const left = values.pop();
    if (!operator || left === undefined || right === undefined) throw new Error("invalid expression");
    if (operator === "/" && right === 0) throw new Error("divide by zero");

    const leftValue = currency(left, { precision: 8 });
    const result = operator === "+"
      ? leftValue.add(right).value
      : operator === "-"
        ? leftValue.subtract(right).value
        : operator === "*"
          ? leftValue.multiply(right).value
          : leftValue.divide(right).value;
    values.push(result);
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (index % 2 === 0) {
      const value = Number(token);
      if (!Number.isFinite(value)) throw new Error("invalid number");
      values.push(value);
      continue;
    }

    const operator = token as Operator;
    if (!(operator in priority)) throw new Error("invalid operator");
    while (operators.length && priority[operators[operators.length - 1]] >= priority[operator]) {
      applyOperator();
    }
    operators.push(operator);
  }

  while (operators.length) applyOperator();
  if (values.length !== 1) throw new Error("invalid expression");

  return Number(values[0].toFixed(2));
}

const currentAmount = computed(() => {
  try {
    return calculateExpression(amountExpression.value);
  } catch {
    return 0;
  }
});

const amountText = computed(() => amountExpression.value === "0" ? "" : amountExpression.value.replace(/\*/g, "×").replace(/\//g, "÷"));
const canSave = computed(() => currentAmount.value > 0 && !!selectedDate.value && !!childConfigList.value[selectedChildIndex.value]);

function updateAmount(event: Event) {
  const input = event.target as HTMLInputElement;
  amountExpression.value = input.value.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/[\s,]/g, "") || "0";
}

function onAmountKeydown(event: KeyboardEvent) {
  if (event.key !== "=") return;
  event.preventDefault();
  calculate();
}

const selectParent = (index: number) => {
  selectedParentIndex.value = index;
  selectedChildIndex.value = 0;
}

function initFormByRecord(record: BookkeepingRecord): void {
  bookkeepingType.value = record.type;
  selectedDate.value = record.date;
  amountExpression.value = formatAmount(record.amount);
  remark.value = record.remark || "";

  const parentIndex = bookkeepingConfigList.value.findIndex(item => item.name === record.parentName);
  if (parentIndex >= 0) {
    selectedParentIndex.value = parentIndex;
    const childIndex = (bookkeepingConfigList.value[parentIndex].children || []).findIndex(item => item.name === record.childName);
    selectedChildIndex.value = childIndex >= 0 ? childIndex : 0;
  }
}

const handleKey = (key: string) => {
  if (/^\d$/.test(key)) {
    inputNumber(key);
    return;
  }

  if (key === ".") {
    inputDecimal();
    return;
  }

  if (["+", "-", "*", "/"].includes(key)) {
    inputOperator(key);
    return;
  }

  if (key === "=") {
    calculate();
    return;
  }

}

const inputNumber = (value: string) => {
  amountExpression.value = amountExpression.value === "0" ? value : amountExpression.value + value;
}

const inputDecimal = () => {
  const currentNumber = amountExpression.value.split(/[+\-*/]/).pop() || "";
  if (currentNumber.includes(".")) return;
  amountExpression.value += currentNumber ? "." : "0.";
}

const inputOperator = (value: string) => {
  if (/[+\-*/.]$/.test(amountExpression.value)) {
    amountExpression.value = amountExpression.value.slice(0, -1) + value;
    return;
  }
  amountExpression.value += value;
}

const calculate = () => {
  try {
    amountExpression.value = formatAmount(calculateExpression(amountExpression.value));
  } catch (error) {
    showMessage("金额计算错误", 2000, "error");
  }
}

const deleteAmount = () => {
  amountExpression.value = amountExpression.value.length > 1 ? amountExpression.value.slice(0, -1) : "0";
}

const confirm = () => {
  const data = getBookkeepingRecord();
  if (!data) return;

  emit("update", data);
}

const saveAgain = () => {
  const data = getBookkeepingRecord();
  if (!data) return;

  emit("saveAgain", data, resetForm);
}

function getBookkeepingRecord(): BookkeepingRecord | undefined {
  const amount = currentAmount.value;
  const parent = bookkeepingConfigList.value[selectedParentIndex.value];
  const child = childConfigList.value[selectedChildIndex.value];

  if (!parent || !child) {
    showMessage("请选择记账标签", 2000, "info");
    return;
  }

  if (amount <= 0) {
    showMessage("金额必须大于 0", 2000, "info");
    return;
  }

  if (!selectedDate.value) {
    showMessage("请选择日期", 2000, "info");
    return;
  }

  return {
    type: bookkeepingType.value,
    date: selectedDate.value,
    parentName: parent.name,
    childName: child.name,
    amount,
    remark: remark.value,
  };
}

function resetForm() {
  amountExpression.value = "0";
  remark.value = "";
}

const onKeydown = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement | null;
  if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") {
    if (event.key === "Escape") emit("close");
    return;
  }

  if (/^\d$/.test(event.key)) {
    event.preventDefault();
    handleKey(event.key);
    return;
  }

  if (["+", "-", "*", "/", "."].includes(event.key)) {
    event.preventDefault();
    handleKey(event.key);
    return;
  }

  if (event.key === "Enter" && target?.tagName !== "BUTTON") {
    event.preventDefault();
    confirm();
    return;
  }

  if (event.key === "Backspace") {
    event.preventDefault();
    deleteAmount();
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  }
}

onMounted(() => {
  if (props.initialRecord) {
    initFormByRecord(props.initialRecord);
  } else {
    getCurrentTime().then(res => selectedDate.value = res);
  }
});

function formatAmount(value: number): string {
  const fixed = value.toFixed(2);
  return fixed.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}
</script>

<style scoped lang="css">
.pl-bookkeeping-edit-main {
  display: grid;
  align-content: start;
  gap: 14px;
  box-sizing: border-box;
  padding: 8px 24px 24px;
  min-width: 0;
  color: var(--pl-color-text);
  font-size: 14px;
}

.pl-bookkeeping-type-tabs,
.pl-bookkeeping-category {
  margin: 0;
  padding: 0;
  min-width: 0;
  border: 0;
}

.pl-bookkeeping-type-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 2px;
}

.pl-bookkeeping-type-tabs legend,
.pl-bookkeeping-category legend {
  margin-bottom: 6px;
  padding: 0;
}

.pl-bookkeeping-type-tabs label {
  position: relative;
  flex: 1;
}

.pl-bookkeeping-type-tabs input {
  position: absolute;
  opacity: 0;
}

.pl-bookkeeping-type-tabs span {
  display: block;
  padding: 8px;
  border-radius: 8px;
  background: var(--pl-color-surface, #f0efef);
  text-align: center;
  cursor: pointer;
}

.pl-bookkeeping-type-tabs input:checked + span,
.pl-bookkeeping-category button[aria-pressed="true"] {
  color: var(--pl-editor-accent-text, #9b3c22);
  background: var(--pl-editor-accent-surface, #fff0e9);
}

.pl-bookkeeping-type-tabs input:checked + span {
  font-weight: 600;
  box-shadow: inset 0 0 0 1px var(--pl-editor-accent-border, #f3c6b7);
}

.pl-bookkeeping-type-tabs input:focus-visible + span {
  outline: 2px solid var(--pl-color-text);
}

.pl-bookkeeping-amount-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 5px;
}

.pl-bookkeeping-amount-field input {
  grid-column: 1 / -1;
}

.pl-bookkeeping-field {
  display: grid;
  gap: 5px;
}

.pl-bookkeeping-field input,
.pl-bookkeeping-amount {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 9px;
  border: 1px solid var(--pl-color-border, #dddfe3);
  border-radius: 7px;
  background: var(--pl-color-background);
  color: inherit;
  font: inherit;
}

.pl-bookkeeping-amount {
  background: var(--pl-color-surface-light, #f7f6f5);
  font-size: 26px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.pl-bookkeeping-field input::placeholder,
.pl-bookkeeping-amount::placeholder {
  color: var(--pl-color-text-secondary, #626a78);
  opacity: 1;
}

.pl-bookkeeping-category > div {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pl-bookkeeping-category button,
.pl-bookkeeping-keypad button {
  padding: 6px 10px;
  border: 1px solid var(--pl-color-border, #e1e2e5);
  border-radius: 8px;
  background: var(--pl-color-surface-light, #f7f6f5);
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.pl-bookkeeping-category button[aria-pressed="true"] {
  border-color: var(--pl-editor-accent-border, #f3c6b7);
}

.pl-bookkeeping-keypad {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.pl-bookkeeping-keypad button.operator {
  background: var(--pl-color-surface);
}

.pl-bookkeeping-keypad button.equal {
  color: var(--pl-editor-accent-text, #9b3c22);
  background: var(--pl-editor-accent-surface, #fff0e9);
  border-color: var(--pl-editor-accent-border, #f3c6b7);
}

.pl-bookkeeping-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 4px;
}

.pl-bookkeeping-secondary,
.pl-bookkeeping-confirm {
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: var(--pl-color-text-secondary);
  font: inherit;
  cursor: pointer;
}

.pl-bookkeeping-amount-tools {
  display: flex;
  gap: 12px;
}

.pl-bookkeeping-amount-tools button {
  padding: 0;
  font-size: 12px;
}

.pl-bookkeeping-source-actions {
  display: flex;
  gap: 14px;
  margin-right: auto;
}

.pl-bookkeeping-repeat {
  margin-right: auto;
}

.pl-bookkeeping-delete {
  color: var(--pl-color-error);
}

.pl-bookkeeping-confirm {
  padding: 11px 17px;
  border-radius: 8px;
  background: var(--pl-editor-action, #1d2026);
  color: var(--pl-editor-action-text, #fff);
  font-weight: 700;
}

.pl-bookkeeping-confirm:disabled,
.pl-bookkeeping-repeat:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (max-width: 768px) {
  .pl-bookkeeping-edit-main {
    max-height: 100%;
    overflow: auto;
    padding: 8px 16px 16px;
  }

  .pl-bookkeeping-field input {
    font-size: 16px;
  }
}
</style>
