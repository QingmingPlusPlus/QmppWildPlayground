import type { PreviewLocale } from "../../../src/types/plugin";

export interface TextViewerMessages {
  findPlaceholder: string;
  findAria: string;
  prevMatch: string;
  nextMatch: string;
  wrap: string;
  copy: string;
  copied: string;
  copyFailed: string;
  linesCount: (count: number) => string;
  charsCount: (count: number) => string;
  emptyFile: string;
  loading: string;
  readFailed: (msg: string) => string;
  locateLineHex: (line: number) => string;
  locateInHex: string;
  statusAria: string;
  collapseAll: string;
  expandAll: string;
  jsonFormatGroupAria: string;
  jsonRaw: string;
  jsonPretty: string;
  jsonCompact: string;
  jsonRawTitle: string;
  jsonPrettyTitle: string;
  jsonCompactTitle: string;
  jsonFoldGroupAria: string;
  foldBlock: string;
  unfoldBlock: string;
  jsonKeys: (count: number) => string;
  jsonItems: (count: number) => string;
  langPlain: string;
  truncatedBadge: (capLabel: string) => string;
  truncatedTitle: (shownLabel: string, totalLabel: string) => string;
  showMoreLines: (remaining: number) => string;
}

export const TEXT_I18N: Record<PreviewLocale, TextViewerMessages> = {
  en: {
    findPlaceholder: "Find...",
    findAria: "Find in text",
    prevMatch: "Previous match",
    nextMatch: "Next match",
    wrap: "Word Wrap",
    copy: "Copy",
    copied: "Copied text to clipboard",
    copyFailed: "Failed to copy",
    linesCount: (count) => (count === 1 ? "1 line" : `${count.toLocaleString("en-US")} lines`),
    charsCount: (count) => (count === 1 ? "1 char" : `${count.toLocaleString("en-US")} chars`),
    emptyFile: "Empty text file",
    loading: "Loading text...",
    readFailed: (msg) => `Failed to read file: ${msg}`,
    locateLineHex: (line) => `Locate line ${line} in Hex`,
    locateInHex: "Locate in Hex",
    statusAria: "Text status bar",
    collapseAll: "Collapse All",
    expandAll: "Expand All",
    jsonFormatGroupAria: "JSON format mode",
    jsonRaw: "Raw",
    jsonPretty: "Pretty",
    jsonCompact: "Compact",
    jsonRawTitle: "Show original raw JSON",
    jsonPrettyTitle: "Format JSON into multi-line view",
    jsonCompactTitle: "Compact JSON into single line",
    jsonFoldGroupAria: "JSON Fold and Expand",
    foldBlock: "Fold block",
    unfoldBlock: "Unfold block",
    jsonKeys: (count) => (count === 1 ? "1 key" : `${count} keys`),
    jsonItems: (count) => (count === 1 ? "1 item" : `${count} items`),
    langPlain: "Plain Text",
    truncatedBadge: (capLabel) => `First ${capLabel}`,
    truncatedTitle: (shownLabel, totalLabel) =>
      `Preview capped at ${shownLabel} of ${totalLabel}`,
    showMoreLines: (remaining) =>
      `Show more lines (${remaining.toLocaleString("en-US")} remaining)`,
  },
  "zh-CN": {
    findPlaceholder: "查找...",
    findAria: "在文本中查找",
    prevMatch: "上一个匹配",
    nextMatch: "下一个匹配",
    wrap: "自动换行",
    copy: "复制",
    copied: "已复制文本内容",
    copyFailed: "复制失败",
    linesCount: (count) => `${count.toLocaleString("en-US")} 行`,
    charsCount: (count) => `${count.toLocaleString("en-US")} 字符`,
    emptyFile: "空文本文件",
    loading: "正在加载文本...",
    readFailed: (msg) => `读取文件失败: ${msg}`,
    locateLineHex: (line) => `在 Hex 中定位第 ${line} 行`,
    locateInHex: "定位到 Hex",
    statusAria: "文本状态栏",
    collapseAll: "全部折叠",
    expandAll: "全部展开",
    jsonFormatGroupAria: "JSON 格式模式",
    jsonRaw: "原始",
    jsonPretty: "格式化",
    jsonCompact: "压缩",
    jsonRawTitle: "显示原始 JSON 内容",
    jsonPrettyTitle: "格式化展开为多行 JSON",
    jsonCompactTitle: "压缩为单行 JSON",
    jsonFoldGroupAria: "JSON 折叠与展开",
    foldBlock: "折叠区块",
    unfoldBlock: "展开区块",
    jsonKeys: (count) => `${count} 项键值`,
    jsonItems: (count) => `${count} 个元素`,
    langPlain: "纯文本",
    truncatedBadge: (capLabel) => `仅前 ${capLabel}`,
    truncatedTitle: (shownLabel, totalLabel) =>
      `大文件预览已截断：显示前 ${shownLabel} / 共 ${totalLabel}`,
    showMoreLines: (remaining) =>
      `显示更多行（剩余 ${remaining.toLocaleString("en-US")} 行）`,
  },
  "zh-TW": {
    findPlaceholder: "尋找...",
    findAria: "在文字中尋找",
    prevMatch: "上一個符合項目",
    nextMatch: "下一個符合項目",
    wrap: "自動換行",
    copy: "複製",
    copied: "已複製文字內容",
    copyFailed: "複製失敗",
    linesCount: (count) => `${count.toLocaleString("en-US")} 行`,
    charsCount: (count) => `${count.toLocaleString("en-US")} 字元`,
    emptyFile: "空文字檔案",
    loading: "正在載入文字...",
    readFailed: (msg) => `讀取檔案失敗: ${msg}`,
    locateLineHex: (line) => `在 Hex 中定位第 ${line} 行`,
    locateInHex: "定位至 Hex",
    statusAria: "文字狀態列",
    collapseAll: "全部摺疊",
    expandAll: "全部展開",
    jsonFormatGroupAria: "JSON 格式模式",
    jsonRaw: "原始",
    jsonPretty: "格式化",
    jsonCompact: "壓縮",
    jsonRawTitle: "顯示原始 JSON 內容",
    jsonPrettyTitle: "格式化展開為多行 JSON",
    jsonCompactTitle: "壓縮為單行 JSON",
    jsonFoldGroupAria: "JSON 摺疊與展開",
    foldBlock: "摺疊區塊",
    unfoldBlock: "展開區塊",
    jsonKeys: (count) => `${count} 項鍵值`,
    jsonItems: (count) => `${count} 個項目`,
    langPlain: "純文字",
    truncatedBadge: (capLabel) => `僅前 ${capLabel}`,
    truncatedTitle: (shownLabel, totalLabel) =>
      `大型檔案預覽已截斷：顯示前 ${shownLabel} / 共 ${totalLabel}`,
    showMoreLines: (remaining) =>
      `顯示更多行（剩餘 ${remaining.toLocaleString("en-US")} 行）`,
  },
};

export function getMessages(locale: PreviewLocale): TextViewerMessages {
  return TEXT_I18N[locale] ?? TEXT_I18N.en;
}
