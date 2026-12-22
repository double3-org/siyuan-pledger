import { ref, watchEffect } from "vue";

export interface PluginThemeColors {
  series: string;
  background: string;
  border: string;
  text: string;
  textSecondary: string;
}

/**
 * Canvas 图表无法直接使用 CSS 变量，因此在渲染时读取思源当前主题颜色。
 */
export function getPluginThemeColors(): PluginThemeColors {
  const styles = getComputedStyle(document.documentElement);
  const getColor = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;

  return {
    series: getColor("--pledger-tone", "#4f7df3"),
    background: getColor("--b3-theme-background", "#fff"),
    border: getColor("--b3-border-color", "#e5e7eb"),
    text: getColor("--b3-theme-on-background", "#111827"),
    textSecondary: getColor("--b3-theme-on-surface", "#64748b"),
  };
}

/**
 * 思源切换模式或主题包后重新渲染图表，并返回清理函数。
 */
export function observeThemeChange(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme-mode", "data-light-theme", "data-dark-theme"],
  });
  document.addEventListener("pledger-theme", callback);
  return () => {
    document.removeEventListener("pledger-theme", callback);
    observer.disconnect();
  };
}

export const accentPreview = ref<Pick<SettingConfig, "accentMode" | "accentColor">>();
export const activeColor = ref("#ee744d");

// 独立弹窗和账本共用插件专属变量。默认模式移除覆盖，沿用原有明暗配色。
export function installAccent(setting: SettingConfig) {
  const root = document.documentElement;
  const probe = document.createElement("span");
  probe.style.cssText = "display:none;color:var(--b3-theme-primary,#ee744d)";
  document.body.append(probe);
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  function readColor(color: string) {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  }
  function readThemeAccent() {
    // 优先跟随思源工作区按钮，缺失、透明或近灰色时回退到标准主色。
    const menu = document.getElementById("barMainMenu");
    if (menu) {
      const [r, g, b, alpha] = readColor(getComputedStyle(menu).backgroundColor);
      if (alpha >= 204 && Math.max(r, g, b) - Math.min(r, g, b) >= 32) return [r, g, b];
    }
    return readColor(getComputedStyle(probe).color).slice(0, 3);
  }
  const vars = ["tone", "on-tone", "ink", "tint", "edge"];
  function update() {
    const { accentMode, accentColor } = accentPreview.value ?? setting;
    const dark = root.dataset.themeMode === "dark";
    let values: string[] = [];
    if (accentMode !== "default") {
      // 通过浏览器解析主题包的 rgb、hsl 和嵌套变量。
      const rgb = accentMode === "siyuan" ? readThemeAccent() : readColor(accentColor).slice(0, 3);
      activeColor.value = "#" + rgb.map(v => v.toString(16).padStart(2, "0")).join("");
      // 按调整后的底色选字色，常用橙红色保留白字，较亮的底色改用深灰。
      const luminance = (channels: number[]) => {
        const [r, g, b] = channels.map(v => v <= 10 ? v / 3294.6 : ((v / 255 + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
      };
      const mix = (amount: number) => rgb.map(v => Math.round(v * (1 - amount) + (dark ? 255 : 0) * amount));
      const needsContrast = dark ? luminance(rgb) < .15 : luminance(rgb) > .7;
      const fill = needsContrast ? mix(.4) : rgb;
      const tone = needsContrast ? `rgb(${fill})` : activeColor.value;
      values = [
        tone,
        luminance(fill) > .32 ? "#1d2026" : "#fff",
        `rgb(${mix(.62)})`,
        `color-mix(in srgb, ${tone} 14%, ${dark ? "#26292e" : "white"})`,
        `rgb(${mix(.32)})`,
      ];
    } else {
      activeColor.value = "#ee744d";
    }
    let changed = false;
    vars.forEach((key, i) => {
      const name = "--pledger-" + key;
      const value = values[i] ?? "";
      if (root.style.getPropertyValue(name) === value) return;
      root.style.setProperty(name, value);
      changed = true;
    });
    if (changed) document.dispatchEvent(new Event("pledger-theme"));
  }
  const stop = watchEffect(update);
  const observer = new MutationObserver(update);
  observer.observe(root, { attributes: true });
  observer.observe(document.body, { attributes: true });
  observer.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true });
  document.head.addEventListener("load", update, true);
  return () => {
    stop();
    observer.disconnect();
    document.head.removeEventListener("load", update, true);
    probe.remove();
    vars.forEach(key => root.style.removeProperty("--pledger-" + key));
  };
}
