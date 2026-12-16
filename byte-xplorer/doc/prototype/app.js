/* ByteXplorer — Interactive Low-Fi Prototype Logic */
(function () {
  "use strict";

  const { createInitialFileSystem, parsePngChunks, detectMagicLabel, detectTextInfo, decodeTextBytes } = window.ByteXplorerMock;

  // ============================================================================
  // Inline Lucide-Style SVG Icons
  // ============================================================================
  const ICONS = {
    chevronRight: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
    folder: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
    folderOpen: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>`,
    fileBinary: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><rect x="8" y="13" width="3" height="5" rx="1"/><path d="M14 13h2v5"/></svg>`,
    fileImage: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><circle cx="10" cy="12" r="1.5"/><path d="m20 17-3.5-3.5a2 2 0 0 0-2.8 0L7 20"/></svg>`,
    fileSlides: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/></svg>`,
    fileCode: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m10 13-2 2 2 2"/><path d="m14 17 2-2-2-2"/></svg>`,
    fileText: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 13H8"/><path d="M16 17H8"/><path d="M16 13h-2"/></svg>`,
    starFilled: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    starOutline: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    xSmall: `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
    check: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
    columns: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/></svg>`,
    sortAsc: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`,
    sortDesc: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
    hex: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>`,
    layers: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
    image: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`,
    crosshair: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>`,
    chevronLeft: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
    chevronRightLg: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
    trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
    edit: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
    folderPlus: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 10v6"/><path d="M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
    lock: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    wrapText: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="6" y2="6"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><polyline points="16 16 14 18 16 20"/><line x1="3" x2="10" y1="18" y2="18"/></svg>`,
    copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
    search: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    chevronUp: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`,
    chevronDown: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
  };

  // ============================================================================
  // Internationalization (zh-CN / en)
  // ============================================================================
  const SUPPORTED_LANGUAGES = ["zh-CN", "en"];

  const I18N = {
    "zh-CN": {
      "app.title": "ByteXplorer — 原型",
      "header.settings": "设置",
      "explorer.ariaLabel": "文件浏览器",
      "nav.historyGroup": "目录导航",
      "nav.back": "后退",
      "nav.backAria": "后退 (Alt+Left)",
      "nav.forward": "前进",
      "nav.forwardAria": "前进 (Alt+Right)",
      "nav.up": "向上一级",
      "nav.upAria": "向上一级 (Backspace)",
      "nav.breadcrumb": "当前路径",
      "nav.pinCurrent": "收藏当前文件夹到快捷访问",
      "nav.unpinCurrent": "取消收藏当前文件夹",
      "nav.newFolder": "新建文件夹",
      "nav.newFolderTitle": "在当前目录新建文件夹",
      "nav.filterPlaceholder": "过滤...",
      "nav.filterAria": "过滤当前目录文件",
      "nav.filterClear": "清空过滤",
      "qa.ariaLabel": "快捷访问文件夹",
      "qa.empty": "暂无收藏文件夹",
      "qa.editAliasAria": "修改快捷访问别名",
      "qa.unpinAria": "取消收藏 {name}",
      "qa.editAlias": "修改别名",
      "tree.ariaLabel": "文件与文件夹树形列表",
      "tree.colName": "名称",
      "tree.colSize": "大小",
      "tree.colType": "类型",
      "tree.colModified": "修改日期",
      "tree.colMagic": "文件头签名",
      "tree.colMagicLong": "文件头签名 (Magic)",
      "tree.colHint": "点击排序，右键配置列",
      "tree.configColumnsAria": "配置显示列",
      "tree.configColumnsTitle": "配置显示列 (也可右键表头)",
      "tree.showColumnsLabel": "显示列",
      "tree.noMatch": "无匹配文件",
      "tree.emptyFolder": "空文件夹",
      "tree.collapseFolder": "折叠文件夹",
      "tree.expandFolder": "展开文件夹",
      "tree.renameAria": "重命名",
      "type.folder": "文件夹",
      "type.png": "PNG 图像",
      "type.pptx": "PPTX 演示文稿",
      "type.txt": "文本文档",
      "type.bin": "BIN 二进制",
      "type.wasm": "WASM 模块",
      "type.dat": "DAT 数据",
      "type.exe": "EXE 可执行文件",
      "type.json": "JSON 文件",
      "type.extFile": "{ext} 文件",
      "type.textNoExt": "文本文件",
      "type.binary": "二进制文件",
      "menu.openFolder": "打开文件夹",
      "menu.expandChildren": "展开子项",
      "menu.collapseChildren": "折叠子项",
      "menu.pin": "收藏到快捷访问",
      "menu.unpin": "取消收藏",
      "menu.editQuickAlias": "修改快捷别名",
      "menu.newSubfolder": "在此新建子文件夹",
      "menu.newFolder": "新建文件夹",
      "menu.rename": "重命名",
      "menu.delete": "删除",
      "menu.smartPreview": "智能预览",
      "menu.viewAsHex": "以 Hex 二进制查看",
      "menu.configColumns": "配置显示列",
      "status.items": "{count} 个项目",
      "status.folderItems": "{name} · {count} 项",
      "layout.splitAria": "调整左右分栏宽度",
      "preview.ariaLabel": "文件预览区",
      "preview.emptySelect": "选择左侧文件以预览",
      "preview.tabsAria": "预览视图",
      "preview.folderFiles": "文件数",
      "preview.folderSubfolders": "子文件夹",
      "preview.folderTotalBytes": "总字节",
      "viewer.chunks": "区块结构",
      "viewer.image": "图像",
      "viewer.slides": "幻灯片",
      "viewer.text": "文本",
      "viewer.hex": "Hex",
      "text.findPlaceholder": "查找...",
      "text.findAria": "在文本中查找",
      "text.prevMatch": "上一个匹配",
      "text.nextMatch": "下一个匹配",
      "text.wrap": "自动换行",
      "text.copy": "复制",
      "text.copied": "已复制文本内容",
      "text.copyFailed": "复制失败",
      "text.linesCount": "{count} 行",
      "text.charsCount": "{count} 字符",
      "text.emptyFile": "空文本文件",
      "text.locateLineHex": "在 Hex 中定位第 {line} 行",
      "text.locateInHex": "定位到 Hex",
      "text.statusAria": "文本状态栏",
      "hex.jumpAria": "跳转到十六进制或十进制偏移",
      "hex.jump": "跳转",
      "hex.offsetRangeError": "偏移超出范围 (0x0000 – {max})",
      "hex.bytesPerRowAria": "每行字节数",
      "hex.inspectorAria": "字节解析条",
      "hex.endianAria": "字节序（大小端）",
      "hex.leTitle": "小端序 (Little-Endian)",
      "hex.beTitle": "大端序 (Big-Endian)",
      "hex.emptyFile": "空文件",
      "png.barMapAria": "PNG 区块字节分布",
      "png.sigButtonAria": "定位 PNG 文件签名",
      "png.chunkTypeLabel": "区块类型",
      "png.critical": "Critical (关键)",
      "png.ancillary": "Ancillary (辅助)",
      "png.locateInHex": "在 Hex 中定位",
      "pptx.thumbsAria": "幻灯片缩略图",
      "pptx.prevSlide": "上一页",
      "pptx.nextSlide": "下一页",
      "pptx.locateZipBytes": "定位 ZIP 字节",
      "fs.newFolderDefault": "新建文件夹",
      "toast.nameExists": "名称「{name}」已存在",
      "toast.deleted": "已删除「{name}」",
      "toast.undo": "撤销",
      "toast.defaultFolderUpdated": "已更新默认启动目录",
      "toast.defaultFolderSet": "默认目录已设为「{name}」",
      "toast.settingsReset": "已恢复默认设置",
      "settings.title": "设置",
      "settings.close": "关闭设置",
      "settings.language": "语言",
      "settings.theme": "主题",
      "settings.themeSystem": "跟随系统",
      "settings.themeLight": "浅色",
      "settings.themeDark": "深色",
      "settings.accent": "配色",
      "settings.defaultFolder": "默认目录",
      "settings.setCurrent": "当前",
      "settings.setCurrentTitle": "设为当前所在目录",
      "settings.iconTheme": "图标主题",
      "settings.iconOutline": "线条",
      "settings.iconDuotone": "双色",
      "settings.iconFilled": "面性",
      "settings.iconBadge": "标签",
      "settings.plugins": "插件",
      "plugins.hex": "Hex 预览",
      "plugins.text": "文本预览",
      "plugins.png": "PNG 预览",
      "plugins.pptx": "PPTX 预览",
      "plugins.defaultBadge": "默认",
      "plugins.lockedHint": "默认插件，不可关闭",
      "plugins.toggleAria": "启用或关闭 {name}",
      "settings.reset": "恢复默认",
      "settings.done": "完成",
    },
    en: {
      "app.title": "ByteXplorer — Prototype",
      "header.settings": "Settings",
      "explorer.ariaLabel": "File Explorer",
      "nav.historyGroup": "Directory Navigation",
      "nav.back": "Back",
      "nav.backAria": "Back (Alt+Left)",
      "nav.forward": "Forward",
      "nav.forwardAria": "Forward (Alt+Right)",
      "nav.up": "Up",
      "nav.upAria": "Up One Level (Backspace)",
      "nav.breadcrumb": "Current Path",
      "nav.pinCurrent": "Pin current folder to Quick Access",
      "nav.unpinCurrent": "Unpin current folder",
      "nav.newFolder": "New Folder",
      "nav.newFolderTitle": "Create new folder here",
      "nav.filterPlaceholder": "Filter...",
      "nav.filterAria": "Filter files in current folder",
      "nav.filterClear": "Clear filter",
      "qa.ariaLabel": "Quick Access Folders",
      "qa.empty": "No pinned folders",
      "qa.editAliasAria": "Edit Quick Access alias",
      "qa.unpinAria": "Unpin {name}",
      "qa.editAlias": "Edit Alias",
      "tree.ariaLabel": "Files and Folders Tree",
      "tree.colName": "Name",
      "tree.colSize": "Size",
      "tree.colType": "Type",
      "tree.colModified": "Modified",
      "tree.colMagic": "Signature",
      "tree.colMagicLong": "File Header (Magic)",
      "tree.colHint": "Click to sort, right-click to configure columns",
      "tree.configColumnsAria": "Configure columns",
      "tree.configColumnsTitle": "Configure columns (or right-click header)",
      "tree.showColumnsLabel": "Columns",
      "tree.noMatch": "No matching files",
      "tree.emptyFolder": "Empty folder",
      "tree.collapseFolder": "Collapse folder",
      "tree.expandFolder": "Expand folder",
      "tree.renameAria": "Rename",
      "type.folder": "Folder",
      "type.png": "PNG Image",
      "type.pptx": "PPTX Deck",
      "type.txt": "Text Document",
      "type.bin": "BIN Binary",
      "type.wasm": "WASM Module",
      "type.dat": "DAT Data",
      "type.exe": "EXE Executable",
      "type.json": "JSON File",
      "type.extFile": "{ext} File",
      "type.textNoExt": "Text File",
      "type.binary": "Binary File",
      "menu.openFolder": "Open Folder",
      "menu.expandChildren": "Expand",
      "menu.collapseChildren": "Collapse",
      "menu.pin": "Pin to Quick Access",
      "menu.unpin": "Unpin",
      "menu.editQuickAlias": "Edit Alias",
      "menu.newSubfolder": "New Subfolder",
      "menu.newFolder": "New Folder",
      "menu.rename": "Rename",
      "menu.delete": "Delete",
      "menu.smartPreview": "Smart Preview",
      "menu.viewAsHex": "View as Hex",
      "menu.configColumns": "Columns",
      "status.items": "{count} items",
      "status.itemOne": "1 item",
      "status.folderItems": "{name} · {count} items",
      "status.folderItemOne": "{name} · 1 item",
      "layout.splitAria": "Resize split panes",
      "preview.ariaLabel": "File Preview",
      "preview.emptySelect": "Select a file on the left to preview",
      "preview.tabsAria": "Preview Views",
      "preview.folderFiles": "Files",
      "preview.folderSubfolders": "Subfolders",
      "preview.folderTotalBytes": "Total Size",
      "viewer.chunks": "Chunks",
      "viewer.image": "Image",
      "viewer.slides": "Slides",
      "viewer.text": "Text",
      "viewer.hex": "Hex",
      "text.findPlaceholder": "Find...",
      "text.findAria": "Find in text",
      "text.prevMatch": "Previous match",
      "text.nextMatch": "Next match",
      "text.wrap": "Word Wrap",
      "text.copy": "Copy",
      "text.copied": "Copied text to clipboard",
      "text.copyFailed": "Failed to copy",
      "text.linesCount": "{count} lines",
      "text.charsCount": "{count} chars",
      "text.emptyFile": "Empty text file",
      "text.locateLineHex": "Locate line {line} in Hex",
      "text.locateInHex": "Locate in Hex",
      "text.statusAria": "Text status bar",
      "hex.jumpAria": "Jump to hex or decimal offset",
      "hex.jump": "Jump",
      "hex.offsetRangeError": "Offset out of range (0x0000 – {max})",
      "hex.bytesPerRowAria": "Bytes per row",
      "hex.inspectorAria": "Byte Inspector",
      "hex.endianAria": "Endianness",
      "hex.leTitle": "Little-Endian",
      "hex.beTitle": "Big-Endian",
      "hex.emptyFile": "Empty file",
      "png.barMapAria": "PNG Chunk Byte Map",
      "png.sigButtonAria": "Locate PNG File Signature",
      "png.chunkTypeLabel": "Chunk Class",
      "png.critical": "Critical",
      "png.ancillary": "Ancillary",
      "png.locateInHex": "Locate in Hex",
      "pptx.thumbsAria": "Slide Thumbnails",
      "pptx.prevSlide": "Previous Slide",
      "pptx.nextSlide": "Next Slide",
      "pptx.locateZipBytes": "Locate ZIP bytes",
      "fs.newFolderDefault": "New Folder",
      "toast.nameExists": "Name \"{name}\" already exists",
      "toast.deleted": "Deleted \"{name}\"",
      "toast.undo": "Undo",
      "toast.defaultFolderUpdated": "Default startup folder updated",
      "toast.defaultFolderSet": "Default folder set to \"{name}\"",
      "toast.settingsReset": "Settings reset to defaults",
      "settings.title": "Settings",
      "settings.close": "Close settings",
      "settings.language": "Language",
      "settings.theme": "Theme",
      "settings.themeSystem": "System",
      "settings.themeLight": "Light",
      "settings.themeDark": "Dark",
      "settings.accent": "Accent",
      "settings.defaultFolder": "Default Dir",
      "settings.setCurrent": "Current",
      "settings.setCurrentTitle": "Use current folder",
      "settings.iconTheme": "Icon Theme",
      "settings.iconOutline": "Outline",
      "settings.iconDuotone": "Duotone",
      "settings.iconFilled": "Filled",
      "settings.iconBadge": "Badge",
      "settings.plugins": "Plugins",
      "plugins.hex": "Hex Preview",
      "plugins.text": "Text Preview",
      "plugins.png": "PNG Preview",
      "plugins.pptx": "PPTX Preview",
      "plugins.defaultBadge": "Default",
      "plugins.lockedHint": "Default plugin, cannot be disabled",
      "plugins.toggleAria": "Toggle {name}",
      "settings.reset": "Reset",
      "settings.done": "Done",
    },
  };

  function t(key, vars) {
    const lang = SUPPORTED_LANGUAGES.includes(state.settings.language) ? state.settings.language : "zh-CN";
    const dict = I18N[lang] || I18N["zh-CN"];
    let template = dict[key];
    if (template === undefined) template = I18N["zh-CN"][key] || key;
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));
  }

  function applyStaticI18n() {
    document.documentElement.lang = state.settings.language;
    document.title = t("app.title");

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
      el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
    });
    document.querySelectorAll("[data-i18n-title]").forEach((el) => {
      el.setAttribute("title", t(el.dataset.i18nTitle));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    });
  }

  const PREVIEW_PLUGINS = [
    { id: "hex", nameKey: "plugins.hex", extBadge: "*", icon: ICONS.hex, isDefault: true, locked: true },
    { id: "text", nameKey: "plugins.text", extBadge: "text/*", icon: ICONS.fileText, isDefault: true, locked: true },
    { id: "png", nameKey: "plugins.png", extBadge: ".png", icon: ICONS.image, isDefault: false, locked: false },
    { id: "pptx", nameKey: "plugins.pptx", extBadge: ".pptx", icon: ICONS.fileSlides, isDefault: false, locked: false },
  ];

  // ============================================================================
  // Application State
  // ============================================================================
  const state = {
    root: createInitialFileSystem(),
    currentFolderId: "root",
    history: ["root"],
    historyIndex: 0,
    favorites: [
      { id: "root", alias: "" },
      { id: "dir-assets", alias: "" },
      { id: "dir-decks", alias: "" },
      { id: "dir-firmware", alias: "" },
    ],
    editingAliasId: null,
    expandedIds: new Set(["dir-assets"]),
    selectedId: "file-icon-png",
    renamingId: null,
    filterQuery: "",

    // Column configuration (default minimal set: Name / Size / Type)
    columns: {
      size: true,
      type: true,
      modified: false,
      magic: false,
    },
    sortBy: "name",
    sortDir: "asc",

    // Right preview state
    activeViewerTab: "chunks", // auto-selected per file type
    hexBytesPerRow: 16,
    hexEndian: "LE", // "LE" | "BE"
    hexSelStart: 0,
    hexSelEnd: 0,
    hexDragging: false,
    textWordWrap: false,
    textFindQuery: "",
    textFindIndex: 0,
    textActiveLine: 0,
    expandedChunkIdx: 0,
    activeSlideIndex: 0,
    imageUrlCache: new Map(),

    // Settings (persisted to localStorage when available)
    settings: {
      language: "zh-CN", // "zh-CN" | "en"
      themeMode: "system", // "system" | "light" | "dark"
      accent: "zinc",      // "zinc" | "slate" | "blue" | "emerald" | "amber"
      defaultFolderId: "root",
      iconTheme: "outline", // "outline" | "duotone" | "filled" | "badge"
      plugins: {
        hex: true,  // default plugin: always enabled, cannot be disabled
        text: true, // default plugin: always enabled, cannot be disabled
        png: true,
        pptx: true,
      },
    },

    // Undo deleted item snapshot
    lastDeleted: null,
    toastTimer: null,
    idSeq: 100,
  };

  const DEFAULT_SETTINGS = {
    language: "zh-CN",
    themeMode: "system",
    accent: "zinc",
    defaultFolderId: "root",
    iconTheme: "outline",
    plugins: {
      hex: true,
      text: true,
      png: true,
      pptx: true,
    },
  };
  const SETTINGS_STORAGE_KEY = "bytexplorer.proto.settings.v1";

  // DOM References
  const els = {
    btnNewFolder: document.getElementById("btn-new-folder"),
    btnSettings: document.getElementById("btn-settings"),
    settingsBackdrop: document.getElementById("settings-backdrop"),
    settingsDialog: document.getElementById("settings-dialog"),
    btnSettingsClose: document.getElementById("btn-settings-close"),
    btnSettingsDone: document.getElementById("btn-settings-done"),
    btnSettingsReset: document.getElementById("btn-settings-reset"),
    settingLanguage: document.getElementById("setting-language"),
    settingThemeGroup: document.getElementById("setting-theme-group"),
    settingAccentGroup: document.getElementById("setting-accent-group"),
    settingDefaultFolder: document.getElementById("setting-default-folder"),
    btnSetCurrentDefault: document.getElementById("btn-set-current-default"),
    settingIconGroup: document.getElementById("setting-icon-group"),
    settingPluginList: document.getElementById("setting-plugin-list"),
    btnBack: document.getElementById("btn-back"),
    btnForward: document.getElementById("btn-forward"),
    btnUp: document.getElementById("btn-up"),
    breadcrumbBar: document.getElementById("breadcrumb-bar"),
    btnPinCurrent: document.getElementById("btn-pin-current"),
    filterInput: document.getElementById("filter-input"),
    filterClear: document.getElementById("filter-clear"),
    quickAccessChips: document.getElementById("quick-access-chips"),
    treeTableWrap: document.getElementById("tree-table-wrap"),
    treeTableHead: document.getElementById("tree-table-head"),
    treeTableBody: document.getElementById("tree-table-body"),
    statusLeft: document.getElementById("explorer-status-left"),
    statusRight: document.getElementById("explorer-status-right"),
    workspace: document.getElementById("workspace"),
    paneExplorer: document.getElementById("pane-explorer"),
    panePreview: document.getElementById("pane-preview"),
    splitHandle: document.getElementById("split-handle"),
    previewHeader: document.getElementById("preview-header"),
    previewBody: document.getElementById("preview-body"),
    contextMenu: document.getElementById("context-menu"),
    toastRegion: document.getElementById("toast-region"),
  };

  // ============================================================================
  // Filesystem Helpers
  // ============================================================================
  function findNodeById(id, node = state.root, parent = null) {
    if (node.id === id) return { node, parent };
    if (node.kind === "folder" && node.children) {
      for (const child of node.children) {
        const hit = findNodeById(id, child, node);
        if (hit) return hit;
      }
    }
    return null;
  }

  function getPathNodes(id, node = state.root, trail = []) {
    const next = [...trail, node];
    if (node.id === id) return next;
    if (node.kind === "folder" && node.children) {
      for (const child of node.children) {
        const res = getPathNodes(id, child, next);
        if (res) return res;
      }
    }
    return null;
  }

  function countDescendants(folder) {
    let folders = 0;
    let files = 0;
    let totalBytes = 0;
    function walk(n) {
      if (!n.children) return;
      for (const c of n.children) {
        if (c.kind === "folder") {
          folders++;
          walk(c);
        } else {
          files++;
          totalBytes += c.bytes ? c.bytes.length : 0;
        }
      }
    }
    walk(folder);
    return { folders, files, totalBytes };
  }

  function formatBytes(n) {
    if (n === null || n === undefined) return "—";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatHexOffset(offset) {
    return "0x" + offset.toString(16).padStart(4, "0").toUpperCase();
  }

  function getFileIcon(node, isExpanded) {
    if (state.settings.iconTheme === "badge") {
      if (node.kind === "folder") {
        return `<span class="ext-chip is-dir">DIR</span>`;
      }
      const fallbackTag = !node.ext && detectTextInfo(node.bytes).isText ? "TXT" : "BIN";
      const extLabel = (node.ext || fallbackTag).toUpperCase().slice(0, 4);
      return `<span class="ext-chip">${escapeHtml(extLabel)}</span>`;
    }
    if (node.kind === "folder") return isExpanded ? ICONS.folderOpen : ICONS.folder;
    const ext = (node.ext || "").toLowerCase();
    if (ext === "png" || ext === "jpg" || ext === "webp") return ICONS.fileImage;
    if (ext === "pptx" || ext === "ppt") return ICONS.fileSlides;
    if (ext === "json" || ext === "xml") return ICONS.fileCode;
    if (ext === "txt" || ext === "md") return ICONS.fileText;
    if (!ext && detectTextInfo(node.bytes).isText) return ICONS.fileText;
    return ICONS.fileBinary;
  }

  function getFileTypeLabel(node) {
    if (node.kind === "folder") return t("type.folder");
    const ext = (node.ext || "").toLowerCase();
    const knownKey = {
      png: "type.png",
      pptx: "type.pptx",
      txt: "type.txt",
      bin: "type.bin",
      wasm: "type.wasm",
      dat: "type.dat",
      exe: "type.exe",
      json: "type.json",
    }[ext];
    if (knownKey) return t(knownKey);
    if (ext) return t("type.extFile", { ext: ext.toUpperCase() });
    if (detectTextInfo(node.bytes).isText) return t("type.textNoExt");
    return node.mimeLabel || t("type.binary");
  }

  function inferExt(name) {
    const idx = name.lastIndexOf(".");
    if (idx <= 0 || idx === name.length - 1) return "";
    return name.slice(idx + 1).toLowerCase();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ============================================================================
  // Viewer Registry (Extensible by File Type, Plugin-Aware, Smart Priority)
  // ============================================================================
  function getViewersForFile(file) {
    if (!file || file.kind !== "file") return [];
    const ext = (file.ext || "").toLowerCase();
    const plugins = state.settings.plugins || DEFAULT_SETTINGS.plugins;
    const viewers = [];

    if (plugins.png && ext === "png" && parsePngChunks(file.bytes, state.settings.language)) {
      viewers.push(
        { id: "chunks", label: t("viewer.chunks"), icon: ICONS.layers },
        { id: "image", label: t("viewer.image"), icon: ICONS.image }
      );
    } else if (plugins.pptx && ext === "pptx" && Array.isArray(file.slides)) {
      viewers.push({ id: "slides", label: t("viewer.slides"), icon: ICONS.fileSlides });
    } else if (detectTextInfo(file.bytes).isText) {
      // Text is a default plugin (always enabled) matched automatically via content sniffing
      viewers.push({ id: "text", label: t("viewer.text"), icon: ICONS.fileText });
    }

    // Hex is the default fallback plugin (always enabled)
    viewers.push({ id: "hex", label: t("viewer.hex"), icon: ICONS.hex });
    return viewers;
  }

  function selectNode(id, preferredTab = null) {
    state.selectedId = id;
    const hit = findNodeById(id);
    if (hit && hit.node.kind === "file") {
      const viewers = getViewersForFile(hit.node);
      state.activeViewerTab =
        preferredTab && viewers.some((v) => v.id === preferredTab)
          ? preferredTab
          : viewers[0].id;
      state.hexSelStart = 0;
      state.hexSelEnd = 0;
      state.textFindQuery = "";
      state.textFindIndex = 0;
      state.textActiveLine = 0;
      state.expandedChunkIdx = 0;
      state.activeSlideIndex = 0;
    }
    renderTreeTableBody();
    renderStatusBar();
    renderPreview();
  }

  // ============================================================================
  // Navigation & History
  // ============================================================================
  function navigateToFolder(folderId, pushHistory = true) {
    const hit = findNodeById(folderId);
    if (!hit || hit.node.kind !== "folder") return;

    if (pushHistory && state.currentFolderId !== folderId) {
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(folderId);
      state.historyIndex = state.history.length - 1;
    }

    state.currentFolderId = folderId;
    state.filterQuery = "";
    els.filterInput.value = "";
    els.filterClear.hidden = true;

    // Select first child file if available, else first item, else folder itself
    const children = hit.node.children || [];
    const firstFile = children.find((c) => c.kind === "file");
    if (firstFile) {
      selectNode(firstFile.id);
    } else if (children.length > 0) {
      selectNode(children[0].id);
    } else {
      selectNode(folderId);
    }

    renderAll();
  }

  function goBack() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    navigateToFolder(state.history[state.historyIndex], false);
  }

  function goForward() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    navigateToFolder(state.history[state.historyIndex], false);
  }

  function goUp() {
    const hit = findNodeById(state.currentFolderId);
    if (hit && hit.parent) {
      navigateToFolder(hit.parent.id, true);
    }
  }

  function findFavorite(folderId) {
    return state.favorites.find((f) => f.id === folderId) || null;
  }

  function isFavorite(folderId) {
    return state.favorites.some((f) => f.id === folderId);
  }

  function toggleFavorite(folderId) {
    const hit = findNodeById(folderId);
    if (!hit || hit.node.kind !== "folder") return;
    const idx = state.favorites.findIndex((f) => f.id === folderId);
    if (idx >= 0) {
      state.favorites.splice(idx, 1);
      if (state.editingAliasId === folderId) state.editingAliasId = null;
    } else {
      state.favorites.push({ id: folderId, alias: "" });
    }
    renderNav();
    renderQuickAccess();
    renderTreeTableBody();
  }

  function startEditFavoriteAlias(folderId) {
    if (!isFavorite(folderId)) return;
    state.editingAliasId = folderId;
    renderQuickAccess();
    requestAnimationFrame(() => {
      const input = els.quickAccessChips.querySelector(".qa-alias-input");
      if (!input) return;
      input.focus();
      input.select();
    });
  }

  function commitFavoriteAlias(folderId, rawAlias) {
    if (state.editingAliasId !== folderId) return;
    state.editingAliasId = null;
    const fav = findFavorite(folderId);
    const hit = findNodeById(folderId);
    if (fav && hit) {
      const trimmed = rawAlias.trim();
      fav.alias = trimmed && trimmed !== hit.node.name ? trimmed : "";
    }
    renderQuickAccess();
  }

  function cancelFavoriteAlias() {
    state.editingAliasId = null;
    renderQuickAccess();
  }

  // ============================================================================
  // Sorting, Filtering & Flattened Tree Rows
  // ============================================================================
  function compareNodes(a, b) {
    // Always sort folders before files like Windows Explorer
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    const dir = state.sortDir === "asc" ? 1 : -1;

    switch (state.sortBy) {
      case "size": {
        const sa = a.kind === "file" ? (a.bytes ? a.bytes.length : 0) : -1;
        const sb = b.kind === "file" ? (b.bytes ? b.bytes.length : 0) : -1;
        return (sa - sb) * dir || a.name.localeCompare(b.name);
      }
      case "type":
        return getFileTypeLabel(a).localeCompare(getFileTypeLabel(b)) * dir || a.name.localeCompare(b.name);
      case "modified":
        return (a.modified || "").localeCompare(b.modified || "") * dir;
      case "magic": {
        const ma = a.kind === "file" ? detectMagicLabel(a.bytes) : "";
        const mb = b.kind === "file" ? detectMagicLabel(b.bytes) : "";
        return ma.localeCompare(mb) * dir;
      }
      case "name":
      default:
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * dir;
    }
  }

  function matchesFilter(node, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    if (node.name.toLowerCase().includes(q)) return true;
    if (node.kind === "folder" && node.children) {
      return node.children.some((c) => matchesFilter(c, q));
    }
    return false;
  }

  function getVisibleTreeRows() {
    const curHit = findNodeById(state.currentFolderId);
    if (!curHit || !curHit.node.children) return [];
    const rows = [];
    const q = state.filterQuery.trim();

    function collect(nodes, depth) {
      const sorted = [...nodes].sort(compareNodes);
      for (const node of sorted) {
        if (q && !matchesFilter(node, q)) continue;
        const isExpanded = node.kind === "folder" && (q ? true : state.expandedIds.has(node.id));
        rows.push({ node, depth, isExpanded });
        if (isExpanded && node.children && node.children.length > 0) {
          collect(node.children, depth + 1);
        }
      }
    }

    collect(curHit.node.children, 0);
    return rows;
  }

  // ============================================================================
  // File Operations: New Folder, Inline Rename, Delete + Undo Toast
  // ============================================================================
  function createNewFolder(parentFolderId = state.currentFolderId) {
    const hit = findNodeById(parentFolderId);
    if (!hit || hit.node.kind !== "folder") return;
    const parent = hit.node;
    if (!parent.children) parent.children = [];

    let base = t("fs.newFolderDefault");
    let name = base;
    let suffix = 2;
    while (parent.children.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      name = `${base} (${suffix++})`;
    }

    const now = new Date();
    const pad = (v) => String(v).padStart(2, "0");
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const newNode = {
      id: `dir-new-${++state.idSeq}`,
      name,
      kind: "folder",
      modified: stamp,
      children: [],
    };
    parent.children.push(newNode);
    if (parentFolderId !== state.currentFolderId) {
      state.expandedIds.add(parentFolderId);
    }

    state.selectedId = newNode.id;
    state.renamingId = newNode.id;
    renderTreeTableBody();
    renderStatusBar();
    renderPreview();
    focusRenameInput();
  }

  function startRename(nodeId) {
    const hit = findNodeById(nodeId);
    if (!hit || nodeId === "root") return;
    state.renamingId = nodeId;
    renderTreeTableBody();
    focusRenameInput();
  }

  function focusRenameInput() {
    requestAnimationFrame(() => {
      const input = els.treeTableBody.querySelector(".rename-input");
      if (!input) return;
      input.focus();
      const val = input.value;
      const dot = val.lastIndexOf(".");
      if (dot > 0) {
        input.setSelectionRange(0, dot);
      } else {
        input.select();
      }
    });
  }

  function commitRename(nodeId, rawName) {
    if (state.renamingId !== nodeId) return;
    const trimmed = rawName.trim();
    const hit = findNodeById(nodeId);
    state.renamingId = null;

    if (hit && trimmed && trimmed !== hit.node.name) {
      const siblings = (hit.parent && hit.parent.children) || [];
      const dup = siblings.some((s) => s.id !== nodeId && s.name.toLowerCase() === trimmed.toLowerCase());
      if (dup) {
        showToast(t("toast.nameExists", { name: trimmed }));
      } else {
        hit.node.name = trimmed;
        if (hit.node.kind === "file") {
          hit.node.ext = inferExt(trimmed);
        }
      }
    }

    renderNav();
    renderQuickAccess();
    renderTreeTableBody();
    renderPreview();
  }

  function cancelRename() {
    state.renamingId = null;
    renderTreeTableBody();
  }

  function deleteNode(nodeId) {
    if (nodeId === "root") return;
    const hit = findNodeById(nodeId);
    if (!hit || !hit.parent) return;

    const { node, parent } = hit;
    const index = parent.children.findIndex((c) => c.id === nodeId);
    if (index < 0) return;

    // Collect any favorites inside this subtree to restore on undo
    const removedFavs = [];
    function collectIds(n, set) {
      set.add(n.id);
      if (n.children) n.children.forEach((c) => collectIds(c, set));
    }
    const deletedIds = new Set();
    collectIds(node, deletedIds);

    state.favorites = state.favorites.filter((fav) => {
      if (deletedIds.has(fav.id)) {
        removedFavs.push({ ...fav });
        return false;
      }
      return true;
    });

    parent.children.splice(index, 1);

    state.lastDeleted = {
      node,
      parentId: parent.id,
      index,
      removedFavs,
    };

    if (deletedIds.has(state.currentFolderId)) {
      state.currentFolderId = parent.id;
    }

    const visible = getVisibleTreeRows();
    if (deletedIds.has(state.selectedId)) {
      const nextRow = visible[Math.min(index, visible.length - 1)];
      state.selectedId = nextRow ? nextRow.node.id : state.currentFolderId;
    }

    renderAll();
    showToast(t("toast.deleted", { name: node.name }), {
      actionLabel: t("toast.undo"),
      onAction: undoLastDelete,
    });
  }

  function undoLastDelete() {
    if (!state.lastDeleted) return;
    const { node, parentId, index, removedFavs } = state.lastDeleted;
    const parentHit = findNodeById(parentId);
    if (!parentHit || parentHit.node.kind !== "folder") return;

    parentHit.node.children.splice(Math.min(index, parentHit.node.children.length), 0, node);
    for (const fav of removedFavs) {
      if (!isFavorite(fav.id)) state.favorites.push(fav);
    }
    state.lastDeleted = null;
    selectNode(node.id);
    renderAll();
    clearToast();
  }

  // ============================================================================
  // Toast Notification
  // ============================================================================
  function clearToast() {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    els.toastRegion.innerHTML = "";
  }

  function showToast(message, opts = {}) {
    clearToast();
    const toast = document.createElement("div");
    toast.className = "toast";

    const text = document.createElement("span");
    text.textContent = message;
    toast.appendChild(text);

    if (opts.actionLabel && opts.onAction) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-outline";
      btn.textContent = opts.actionLabel;
      btn.addEventListener("click", opts.onAction);
      toast.appendChild(btn);
    }

    els.toastRegion.appendChild(toast);
    state.toastTimer = setTimeout(clearToast, 5000);
  }

  // ============================================================================
  // Context Menu Engine
  // ============================================================================
  function closeContextMenu() {
    els.contextMenu.classList.remove("is-open");
    els.contextMenu.setAttribute("aria-hidden", "true");
    els.contextMenu.innerHTML = "";
  }

  function openContextMenu(x, y, items) {
    els.contextMenu.innerHTML = "";

    for (const item of items) {
      if (item.type === "sep") {
        const sep = document.createElement("div");
        sep.className = "menu-sep";
        els.contextMenu.appendChild(sep);
        continue;
      }
      if (item.type === "label") {
        const lbl = document.createElement("div");
        lbl.className = "menu-label";
        lbl.textContent = item.label;
        els.contextMenu.appendChild(lbl);
        continue;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `menu-item${item.destructive ? " is-destructive" : ""}`;
      btn.setAttribute("role", item.checked !== undefined ? "menuitemcheckbox" : "menuitem");
      if (item.checked !== undefined) {
        btn.setAttribute("aria-checked", String(!!item.checked));
      }
      if (item.disabled) btn.disabled = true;

      const left = document.createElement("span");
      left.className = "menu-item-left";
      if (item.checked !== undefined) {
        left.innerHTML = `<span style="width:14px;display:inline-flex;justify-content:center">${item.checked ? ICONS.check : ""}</span><span>${escapeHtml(item.label)}</span>`;
      } else {
        left.innerHTML = `${item.icon || ""}<span>${escapeHtml(item.label)}</span>`;
      }
      btn.appendChild(left);

      if (item.shortcut) {
        const sc = document.createElement("span");
        sc.className = "menu-shortcut";
        sc.textContent = item.shortcut;
        btn.appendChild(sc);
      }

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!item.keepOpen) closeContextMenu();
        item.onClick && item.onClick();
      });

      els.contextMenu.appendChild(btn);
    }

    els.contextMenu.classList.add("is-open");
    els.contextMenu.setAttribute("aria-hidden", "false");

    const rect = els.contextMenu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - rect.width - 8);
    const top = Math.min(y, window.innerHeight - rect.height - 8);
    els.contextMenu.style.left = `${Math.max(8, left)}px`;
    els.contextMenu.style.top = `${Math.max(8, top)}px`;
  }

  function openColumnConfigMenu(x, y) {
    const colDefs = [
      { key: "size", label: t("tree.colSize") },
      { key: "type", label: t("tree.colType") },
      { key: "modified", label: t("tree.colModified") },
      { key: "magic", label: t("tree.colMagicLong") },
    ];
    openContextMenu(x, y, [
      { type: "label", label: t("tree.showColumnsLabel") },
      ...colDefs.map((col) => ({
        label: col.label,
        checked: state.columns[col.key],
        keepOpen: true,
        onClick: () => {
          state.columns[col.key] = !state.columns[col.key];
          renderTreeTableHead();
          renderTreeTableBody();
          openColumnConfigMenu(x, y);
        },
      })),
    ]);
  }

  function openRowContextMenu(x, y, node) {
    if (node.kind === "folder") {
      const isExpanded = state.expandedIds.has(node.id);
      const fav = isFavorite(node.id);
      const favMenuItems = [
        {
          label: fav ? t("menu.unpin") : t("menu.pin"),
          icon: fav ? ICONS.starFilled : ICONS.starOutline,
          onClick: () => toggleFavorite(node.id),
        },
      ];
      if (fav) {
        favMenuItems.push({
          label: t("menu.editQuickAlias"),
          icon: ICONS.edit,
          onClick: () => startEditFavoriteAlias(node.id),
        });
      }
      openContextMenu(x, y, [
        {
          label: t("menu.openFolder"),
          icon: ICONS.folderOpen,
          shortcut: "Enter",
          onClick: () => navigateToFolder(node.id, true),
        },
        {
          label: isExpanded ? t("menu.collapseChildren") : t("menu.expandChildren"),
          icon: ICONS.chevronRight,
          onClick: () => {
            if (isExpanded) state.expandedIds.delete(node.id);
            else state.expandedIds.add(node.id);
            renderTreeTableBody();
          },
        },
        { type: "sep" },
        ...favMenuItems,
        {
          label: t("menu.newSubfolder"),
          icon: ICONS.folderPlus,
          onClick: () => createNewFolder(node.id),
        },
        { type: "sep" },
        {
          label: t("menu.rename"),
          icon: ICONS.edit,
          shortcut: "F2",
          onClick: () => startRename(node.id),
        },
        {
          label: t("menu.delete"),
          icon: ICONS.trash,
          shortcut: "Del",
          destructive: true,
          onClick: () => deleteNode(node.id),
        },
      ]);
    } else {
      openContextMenu(x, y, [
        {
          label: t("menu.smartPreview"),
          icon: ICONS.layers,
          onClick: () => selectNode(node.id),
        },
        {
          label: t("menu.viewAsHex"),
          icon: ICONS.hex,
          onClick: () => selectNode(node.id, "hex"),
        },
        { type: "sep" },
        {
          label: t("menu.rename"),
          icon: ICONS.edit,
          shortcut: "F2",
          onClick: () => startRename(node.id),
        },
        {
          label: t("menu.delete"),
          icon: ICONS.trash,
          shortcut: "Del",
          destructive: true,
          onClick: () => deleteNode(node.id),
        },
      ]);
    }
  }

  // ============================================================================
  // Left Pane Renderers
  // ============================================================================
  function renderNav() {
    els.btnBack.disabled = state.historyIndex <= 0;
    els.btnForward.disabled = state.historyIndex >= state.history.length - 1;

    const curHit = findNodeById(state.currentFolderId);
    els.btnUp.disabled = !curHit || !curHit.parent;

    const isPinned = isFavorite(state.currentFolderId);
    els.btnPinCurrent.setAttribute("aria-pressed", String(isPinned));
    els.btnPinCurrent.innerHTML = isPinned ? ICONS.starFilled : ICONS.starOutline;
    const pinLabel = isPinned ? t("nav.unpinCurrent") : t("nav.pinCurrent");
    els.btnPinCurrent.title = pinLabel;
    els.btnPinCurrent.setAttribute("aria-label", pinLabel);

    const pathNodes = getPathNodes(state.currentFolderId) || [state.root];
    els.breadcrumbBar.innerHTML = "";
    pathNodes.forEach((n, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "crumb-sep";
        sep.innerHTML = ICONS.chevronRight;
        els.breadcrumbBar.appendChild(sep);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "crumb-btn";
      if (idx === pathNodes.length - 1) btn.setAttribute("aria-current", "location");
      btn.textContent = n.name;
      btn.addEventListener("click", () => navigateToFolder(n.id, true));
      els.breadcrumbBar.appendChild(btn);
    });
  }

  function renderQuickAccess() {
    els.quickAccessChips.innerHTML = "";
    if (state.favorites.length === 0) {
      const empty = document.createElement("span");
      empty.className = "qa-empty";
      empty.textContent = t("qa.empty");
      els.quickAccessChips.appendChild(empty);
      return;
    }

    for (const fav of state.favorites) {
      const favId = fav.id;
      const hit = findNodeById(favId);
      if (!hit || hit.node.kind !== "folder") continue;

      const displayName = fav.alias || hit.node.name;
      const pathNodes = getPathNodes(favId) || [hit.node];
      const fullPath = pathNodes.map((n) => n.name).join(" / ");
      const isEditing = state.editingAliasId === favId;

      const chip = document.createElement("div");
      chip.className = `qa-chip${state.currentFolderId === favId ? " is-active" : ""}${isEditing ? " is-editing" : ""}`;
      chip.setAttribute("role", "listitem");
      chip.tabIndex = 0;
      chip.title = fav.alias ? `${fav.alias} (${fullPath})` : fullPath;

      const label = document.createElement("span");
      label.style.display = "inline-flex";
      label.style.alignItems = "center";
      label.style.gap = "5px";
      const chipIcon =
        state.settings.iconTheme === "badge"
          ? `<span class="ext-chip is-dir">DIR</span>`
          : `<span class="node-icon is-folder" style="margin-right:0">${ICONS.folder}</span>`;

      if (isEditing) {
        label.innerHTML = chipIcon;
        const aliasInput = document.createElement("input");
        aliasInput.type = "text";
        aliasInput.className = "qa-alias-input";
        aliasInput.value = displayName;
        aliasInput.placeholder = hit.node.name;
        aliasInput.setAttribute("aria-label", t("qa.editAliasAria"));
        aliasInput.addEventListener("click", (e) => e.stopPropagation());
        aliasInput.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commitFavoriteAlias(favId, aliasInput.value);
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelFavoriteAlias();
          }
        });
        aliasInput.addEventListener("blur", () => commitFavoriteAlias(favId, aliasInput.value));
        label.appendChild(aliasInput);
        chip.appendChild(label);
      } else {
        label.innerHTML = `${chipIcon}<span>${escapeHtml(displayName)}</span>`;
        chip.appendChild(label);

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "qa-chip-remove";
        removeBtn.setAttribute("aria-label", t("qa.unpinAria", { name: displayName }));
        removeBtn.innerHTML = ICONS.xSmall;
        removeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleFavorite(favId);
        });
        chip.appendChild(removeBtn);

        chip.addEventListener("click", () => navigateToFolder(favId, true));
        chip.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            navigateToFolder(favId, true);
          }
        });
        chip.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openContextMenu(e.clientX, e.clientY, [
            {
              label: t("menu.openFolder"),
              icon: ICONS.folderOpen,
              onClick: () => navigateToFolder(favId, true),
            },
            {
              label: t("qa.editAlias"),
              icon: ICONS.edit,
              onClick: () => startEditFavoriteAlias(favId),
            },
            { type: "sep" },
            {
              label: t("menu.unpin"),
              icon: ICONS.xSmall,
              onClick: () => toggleFavorite(favId),
            },
          ]);
        });
      }

      els.quickAccessChips.appendChild(chip);
    }
  }

  function renderTreeTableHead() {
    const tr = document.createElement("tr");
    const cols = [
      { key: "name", label: t("tree.colName"), cls: "col-name", always: true },
      { key: "size", label: t("tree.colSize"), cls: "col-size" },
      { key: "type", label: t("tree.colType"), cls: "col-type" },
      { key: "modified", label: t("tree.colModified"), cls: "col-modified" },
      { key: "magic", label: t("tree.colMagic"), cls: "col-magic" },
    ];

    for (const col of cols) {
      if (!col.always && !state.columns[col.key]) continue;
      const th = document.createElement("th");
      th.className = col.cls;
      th.title = t("tree.colHint");
      const isSorted = state.sortBy === col.key;
      const sortIcon = isSorted ? (state.sortDir === "asc" ? ICONS.sortAsc : ICONS.sortDesc) : "";
      th.innerHTML = `<span class="th-inner"><span>${escapeHtml(col.label)}</span>${sortIcon}</span>`;
      th.addEventListener("click", () => {
        if (state.sortBy === col.key) {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        } else {
          state.sortBy = col.key;
          state.sortDir = "asc";
        }
        renderTreeTableHead();
        renderTreeTableBody();
      });
      th.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openColumnConfigMenu(e.clientX, e.clientY);
      });
      tr.appendChild(th);
    }

    // Subtle column config icon button on far right of header
    const thAction = document.createElement("th");
    thAction.className = "col-actions";
    const colBtn = document.createElement("button");
    colBtn.type = "button";
    colBtn.className = "btn btn-icon-sm";
    colBtn.setAttribute("aria-label", t("tree.configColumnsAria"));
    colBtn.title = t("tree.configColumnsTitle");
    colBtn.innerHTML = ICONS.columns;
    colBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const rect = colBtn.getBoundingClientRect();
      openColumnConfigMenu(rect.right - 170, rect.bottom + 4);
    });
    thAction.appendChild(colBtn);
    tr.appendChild(thAction);

    els.treeTableHead.innerHTML = "";
    els.treeTableHead.appendChild(tr);
  }

  function renderTreeTableBody() {
    const rows = getVisibleTreeRows();
    els.treeTableBody.innerHTML = "";

    const activeColCount =
      2 +
      (state.columns.size ? 1 : 0) +
      (state.columns.type ? 1 : 0) +
      (state.columns.modified ? 1 : 0) +
      (state.columns.magic ? 1 : 0);

    if (rows.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = activeColCount;
      td.style.textAlign = "center";
      td.style.padding = "28px 12px";
      td.style.color = "var(--muted-foreground)";
      td.textContent = state.filterQuery ? t("tree.noMatch") : t("tree.emptyFolder");
      tr.appendChild(td);
      els.treeTableBody.appendChild(tr);
      return;
    }

    for (const { node, depth, isExpanded } of rows) {
      const tr = document.createElement("tr");
      tr.dataset.nodeId = node.id;
      tr.setAttribute("role", "row");
      tr.setAttribute("aria-level", String(depth + 1));
      tr.setAttribute("aria-selected", String(state.selectedId === node.id));
      if (node.kind === "folder") {
        tr.setAttribute("aria-expanded", String(isExpanded));
      }

      // 1. Name cell (with tree indent + chevron + icon + name/rename input)
      const tdName = document.createElement("td");
      const nameWrap = document.createElement("div");
      nameWrap.className = "cell-name";

      if (depth > 0) {
        const indent = document.createElement("span");
        indent.className = "tree-indent";
        for (let i = 0; i < depth; i++) {
          const guide = document.createElement("span");
          guide.className = "tree-guide";
          indent.appendChild(guide);
        }
        nameWrap.appendChild(indent);
      }

      if (node.kind === "folder") {
        const chev = document.createElement("button");
        chev.type = "button";
        chev.className = `tree-chevron${isExpanded ? " is-expanded" : ""}`;
        chev.setAttribute("aria-label", isExpanded ? t("tree.collapseFolder") : t("tree.expandFolder"));
        chev.innerHTML = ICONS.chevronRight;
        chev.addEventListener("click", (e) => {
          e.stopPropagation();
          if (state.expandedIds.has(node.id)) state.expandedIds.delete(node.id);
          else state.expandedIds.add(node.id);
          renderTreeTableBody();
        });
        nameWrap.appendChild(chev);
      } else {
        const spacer = document.createElement("span");
        spacer.className = "tree-chevron-spacer";
        nameWrap.appendChild(spacer);
      }

      const iconSpan = document.createElement("span");
      iconSpan.className = `node-icon${node.kind === "folder" ? " is-folder" : ""}`;
      iconSpan.innerHTML = getFileIcon(node, isExpanded);
      nameWrap.appendChild(iconSpan);

      if (state.renamingId === node.id) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "input rename-input";
        input.value = node.name;
        input.setAttribute("aria-label", t("tree.renameAria"));
        input.addEventListener("click", (e) => e.stopPropagation());
        input.addEventListener("dblclick", (e) => e.stopPropagation());
        input.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commitRename(node.id, input.value);
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelRename();
          }
        });
        input.addEventListener("blur", () => commitRename(node.id, input.value));
        nameWrap.appendChild(input);
      } else {
        const textSpan = document.createElement("span");
        textSpan.className = "node-name";
        textSpan.textContent = node.name;
        nameWrap.appendChild(textSpan);
      }

      tdName.appendChild(nameWrap);
      tr.appendChild(tdName);

      // 2. Size
      if (state.columns.size) {
        const td = document.createElement("td");
        td.className = "col-size";
        td.textContent = node.kind === "file" ? formatBytes(node.bytes ? node.bytes.length : 0) : "—";
        tr.appendChild(td);
      }

      // 3. Type
      if (state.columns.type) {
        const td = document.createElement("td");
        td.className = "col-type";
        td.textContent = getFileTypeLabel(node);
        tr.appendChild(td);
      }

      // 4. Modified
      if (state.columns.modified) {
        const td = document.createElement("td");
        td.className = "col-modified";
        td.textContent = node.modified || "—";
        tr.appendChild(td);
      }

      // 5. Magic Bytes
      if (state.columns.magic) {
        const td = document.createElement("td");
        td.className = "col-magic";
        td.textContent = node.kind === "file" ? detectMagicLabel(node.bytes) : "—";
        tr.appendChild(td);
      }

      // Trailing empty action column cell for alignment
      const tdPad = document.createElement("td");
      tr.appendChild(tdPad);

      // Row Interactions
      tr.addEventListener("click", () => {
        if (state.renamingId && state.renamingId !== node.id) {
          cancelRename();
        }
        selectNode(node.id);
      });

      tr.addEventListener("dblclick", () => {
        if (node.kind === "folder") {
          navigateToFolder(node.id, true);
        }
      });

      tr.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (state.selectedId !== node.id) {
          selectNode(node.id);
        }
        openRowContextMenu(e.clientX, e.clientY, node);
      });

      els.treeTableBody.appendChild(tr);
    }
  }

  function renderStatusBar() {
    const curHit = findNodeById(state.currentFolderId);
    const curChildren = (curHit && curHit.node.children) || [];
    const totalCount = curChildren.length;
    els.statusLeft.textContent =
      state.settings.language === "en" && totalCount === 1
        ? t("status.itemOne")
        : t("status.items", { count: totalCount });

    const selHit = findNodeById(state.selectedId);
    if (selHit && selHit.node.kind === "file") {
      els.statusRight.textContent = `${selHit.node.name} · ${formatBytes(selHit.node.bytes.length)}`;
    } else if (selHit && selHit.node.kind === "folder") {
      const subCount = selHit.node.children ? selHit.node.children.length : 0;
      els.statusRight.textContent =
        state.settings.language === "en" && subCount === 1
          ? t("status.folderItemOne", { name: selHit.node.name })
          : t("status.folderItems", { name: selHit.node.name, count: subCount });
    } else {
      els.statusRight.textContent = "";
    }
  }

  // ============================================================================
  // Right Pane Renderers (Header + Hex / PNG Chunks / PNG Image / PPTX Slides)
  // ============================================================================
  function renderPreview() {
    const hit = findNodeById(state.selectedId);
    els.previewHeader.innerHTML = "";
    els.previewBody.innerHTML = "";

    if (!hit) {
      els.previewBody.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("preview.emptySelect"))}</span></div>`;
      return;
    }

    const node = hit.node;
    if (node.kind === "folder") {
      renderFolderPreview(node);
      return;
    }

    const viewers = getViewersForFile(node);
    if (!viewers.some((v) => v.id === state.activeViewerTab)) {
      state.activeViewerTab = viewers[0].id;
    }

    // Preview Header: File Meta + Dynamic shadcn Tabs
    const meta = document.createElement("div");
    meta.className = "preview-file-meta";
    meta.innerHTML = `
      <span class="node-icon">${getFileIcon(node, false)}</span>
      <span class="preview-file-name" title="${escapeHtml(node.name)}">${escapeHtml(node.name)}</span>
      <span class="badge badge-mono">${formatBytes(node.bytes.length)}</span>
      <span class="badge badge-mono badge-outline">${escapeHtml(detectMagicLabel(node.bytes))}</span>
    `;
    els.previewHeader.appendChild(meta);

    const tabList = document.createElement("div");
    tabList.className = "tabs-list";
    tabList.setAttribute("role", "tablist");
    tabList.setAttribute("aria-label", t("preview.tabsAria"));

    for (const v of viewers) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "tab-trigger";
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(state.activeViewerTab === v.id));
      tab.innerHTML = `${v.icon}<span>${v.label}</span>`;
      tab.addEventListener("click", () => {
        state.activeViewerTab = v.id;
        renderPreview();
      });
      tabList.appendChild(tab);
    }
    els.previewHeader.appendChild(tabList);

    // Route to active viewer
    if (state.activeViewerTab === "chunks") {
      renderPngChunksViewer(node);
    } else if (state.activeViewerTab === "image") {
      renderPngImageViewer(node);
    } else if (state.activeViewerTab === "slides") {
      renderPptxSlidesViewer(node);
    } else if (state.activeViewerTab === "text") {
      renderTextViewer(node);
    } else {
      renderHexViewer(node);
    }
  }

  function renderFolderPreview(folder) {
    const stats = countDescendants(folder);
    els.previewHeader.innerHTML = `
      <div class="preview-file-meta">
        <span class="node-icon is-folder">${getFileIcon(folder, false)}</span>
        <span class="preview-file-name">${escapeHtml(folder.name)}</span>
        <span class="badge">${escapeHtml(t("type.folder"))}</span>
      </div>
      <button id="btn-open-selected-folder" type="button" class="btn btn-outline">${escapeHtml(t("menu.openFolder"))}</button>
    `;
    const openBtn = els.previewHeader.querySelector("#btn-open-selected-folder");
    if (openBtn) {
      openBtn.addEventListener("click", () => navigateToFolder(folder.id, true));
    }

    els.previewBody.innerHTML = `
      <div class="preview-empty">
        <div class="preview-folder-stats">
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(t("preview.folderFiles"))}</div>
            <div class="stat-value">${stats.files}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(t("preview.folderSubfolders"))}</div>
            <div class="stat-value">${stats.folders}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(t("preview.folderTotalBytes"))}</div>
            <div class="stat-value">${formatBytes(stats.totalBytes)}</div>
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // Viewer 1: Default Binary Hex Viewer + Synchronized ASCII + Byte Inspector
  // --------------------------------------------------------------------------
  function renderHexViewer(file, jumpAndFlashOffset = null) {
    const bytes = file.bytes || new Uint8Array(0);
    const bpr = state.hexBytesPerRow;

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group";

    const jumpInput = document.createElement("input");
    jumpInput.type = "text";
    jumpInput.className = "input offset-jump-input";
    jumpInput.placeholder = "0x0000";
    jumpInput.setAttribute("aria-label", t("hex.jumpAria"));

    const jumpBtn = document.createElement("button");
    jumpBtn.type = "button";
    jumpBtn.className = "btn btn-outline";
    jumpBtn.style.height = "24px";
    jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("hex.jump"))}</span>`;

    function doJump() {
      const raw = jumpInput.value.trim();
      if (!raw) return;
      const parsed = raw.toLowerCase().startsWith("0x") ? parseInt(raw, 16) : parseInt(raw, 10);
      if (Number.isNaN(parsed) || parsed < 0 || parsed >= bytes.length) {
        showToast(t("hex.offsetRangeError", { max: formatHexOffset(Math.max(0, bytes.length - 1)) }));
        return;
      }
      state.hexSelStart = parsed;
      state.hexSelEnd = parsed;
      updateHexSelectionVisuals(scroller, bytes);
      updateByteInspector(inspectorValues, bytes);
      scrollToOffsetRow(scroller, parsed, bpr, true);
    }

    jumpBtn.addEventListener("click", doJump);
    jumpInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doJump();
    });

    leftGroup.appendChild(jumpInput);
    leftGroup.appendChild(jumpBtn);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const seg = document.createElement("div");
    seg.className = "seg-control";
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", t("hex.bytesPerRowAria"));
    for (const count of [8, 16, 32]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = `${count}B`;
      btn.setAttribute("aria-pressed", String(bpr === count));
      btn.addEventListener("click", () => {
        state.hexBytesPerRow = count;
        renderPreview();
      });
      seg.appendChild(btn);
    }

    const totalBadge = document.createElement("span");
    totalBadge.className = "badge badge-mono badge-outline";
    totalBadge.textContent = `${bytes.length} bytes`;

    rightGroup.appendChild(seg);
    rightGroup.appendChild(totalBadge);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    els.previewBody.appendChild(toolbar);

    // Hex Grid Scroller
    const scroller = document.createElement("div");
    scroller.className = "hex-scroller";

    // Column Header Row
    const headRow = document.createElement("div");
    headRow.className = "hex-header-row";
    const headOffset = document.createElement("span");
    headOffset.className = "hex-offset";
    headOffset.textContent = "OFFSET";
    headRow.appendChild(headOffset);

    const headBytes = document.createElement("span");
    headBytes.className = "hex-bytes";
    for (let c = 0; c < bpr; c++) {
      const h = document.createElement("span");
      h.className = `hex-byte${c > 0 && c % 8 === 7 && c !== bpr - 1 ? " is-mid-gap" : ""}`;
      h.textContent = c.toString(16).padStart(2, "0").toUpperCase();
      headBytes.appendChild(h);
    }
    headRow.appendChild(headBytes);

    const headAscii = document.createElement("span");
    headAscii.className = "hex-ascii";
    headAscii.textContent = "ASCII";
    headRow.appendChild(headAscii);
    scroller.appendChild(headRow);

    // Data Rows
    const frag = document.createDocumentFragment();
    for (let rowStart = 0; rowStart < bytes.length; rowStart += bpr) {
      const rowEl = document.createElement("div");
      rowEl.className = "hex-row";
      rowEl.dataset.rowStart = String(rowStart);

      const offEl = document.createElement("span");
      offEl.className = "hex-offset";
      offEl.textContent = rowStart.toString(16).padStart(8, "0").toUpperCase();
      rowEl.appendChild(offEl);

      const bytesCol = document.createElement("span");
      bytesCol.className = "hex-bytes";

      const asciiCol = document.createElement("span");
      asciiCol.className = "hex-ascii";

      for (let i = 0; i < bpr; i++) {
        const idx = rowStart + i;
        const midGap = i > 0 && i % 8 === 7 && i !== bpr - 1 ? " is-mid-gap" : "";

        if (idx < bytes.length) {
          const b = bytes[idx];
          const bEl = document.createElement("span");
          bEl.className = `hex-byte${midGap}${b === 0 ? " is-zero" : ""}`;
          bEl.dataset.idx = String(idx);
          bEl.textContent = b.toString(16).padStart(2, "0").toUpperCase();
          bytesCol.appendChild(bEl);

          const printable = b >= 0x20 && b <= 0x7e;
          const aEl = document.createElement("span");
          aEl.className = `ascii-char${printable ? "" : " is-nonprint"}`;
          aEl.dataset.idx = String(idx);
          aEl.textContent = printable ? String.fromCharCode(b) : ".";
          asciiCol.appendChild(aEl);
        } else {
          const padB = document.createElement("span");
          padB.className = `hex-byte${midGap}`;
          padB.textContent = "  ";
          bytesCol.appendChild(padB);

          const padA = document.createElement("span");
          padA.className = "ascii-char";
          padA.textContent = " ";
          asciiCol.appendChild(padA);
        }
      }

      rowEl.appendChild(bytesCol);
      rowEl.appendChild(asciiCol);
      frag.appendChild(rowEl);
    }
    scroller.appendChild(frag);
    els.previewBody.appendChild(scroller);

    // Bottom Compact Byte Inspector Bar
    const inspector = document.createElement("div");
    inspector.className = "byte-inspector";
    inspector.setAttribute("aria-label", t("hex.inspectorAria"));

    const inspectorValues = document.createElement("div");
    inspectorValues.className = "inspector-values";
    inspector.appendChild(inspectorValues);

    const endianSeg = document.createElement("div");
    endianSeg.className = "seg-control inspector-endian";
    endianSeg.setAttribute("role", "group");
    endianSeg.setAttribute("aria-label", t("hex.endianAria"));
    for (const mode of [
      { id: "LE", label: "LE", title: t("hex.leTitle") },
      { id: "BE", label: "BE", title: t("hex.beTitle") },
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = mode.label;
      btn.title = mode.title;
      btn.setAttribute("aria-pressed", String(state.hexEndian === mode.id));
      btn.addEventListener("click", () => {
        if (state.hexEndian === mode.id) return;
        state.hexEndian = mode.id;
        endianSeg.querySelectorAll(".seg-btn").forEach((b) => {
          b.setAttribute("aria-pressed", String(b.textContent === state.hexEndian));
        });
        updateByteInspector(inspectorValues, bytes);
      });
      endianSeg.appendChild(btn);
    }
    inspector.appendChild(endianSeg);
    els.previewBody.appendChild(inspector);

    // Synchronized Hover & Click/Drag Selection
    let lastHoverIdx = -1;

    function setHover(idx) {
      if (lastHoverIdx === idx) return;
      if (lastHoverIdx >= 0) {
        scroller.querySelectorAll(`[data-idx="${lastHoverIdx}"]`).forEach((el) => el.classList.remove("is-hovered"));
      }
      lastHoverIdx = idx;
      if (idx >= 0) {
        scroller.querySelectorAll(`[data-idx="${idx}"]`).forEach((el) => el.classList.add("is-hovered"));
      }
    }

    scroller.addEventListener("mousemove", (e) => {
      const target = e.target.closest("[data-idx]");
      if (!target) {
        setHover(-1);
        return;
      }
      const idx = Number(target.dataset.idx);
      setHover(idx);
      if (state.hexDragging) {
        state.hexSelEnd = idx;
        updateHexSelectionVisuals(scroller, bytes);
        updateByteInspector(inspectorValues, bytes);
      }
    });

    scroller.addEventListener("mouseleave", () => setHover(-1));

    scroller.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const target = e.target.closest("[data-idx]");
      if (!target) return;
      const idx = Number(target.dataset.idx);
      state.hexDragging = true;
      if (e.shiftKey) {
        state.hexSelEnd = idx;
      } else {
        state.hexSelStart = idx;
        state.hexSelEnd = idx;
      }
      updateHexSelectionVisuals(scroller, bytes);
      updateByteInspector(inspectorValues, bytes);
    });

    updateHexSelectionVisuals(scroller, bytes);
    updateByteInspector(inspectorValues, bytes);

    if (jumpAndFlashOffset !== null) {
      requestAnimationFrame(() => scrollToOffsetRow(scroller, jumpAndFlashOffset, bpr, true));
    }
  }

  function updateHexSelectionVisuals(scroller, bytes) {
    if (!bytes.length) return;
    const min = Math.max(0, Math.min(state.hexSelStart, state.hexSelEnd));
    const max = Math.min(bytes.length - 1, Math.max(state.hexSelStart, state.hexSelEnd));

    scroller.querySelectorAll(".is-selected, .is-in-range").forEach((el) => {
      el.classList.remove("is-selected", "is-in-range");
    });

    for (let i = min; i <= max; i++) {
      const cls = i === min ? "is-selected" : "is-in-range";
      scroller.querySelectorAll(`[data-idx="${i}"]`).forEach((el) => el.classList.add(cls));
    }
  }

  function scrollToOffsetRow(scroller, offset, bpr, flash) {
    const rowStart = Math.floor(offset / bpr) * bpr;
    const rowEl = scroller.querySelector(`.hex-row[data-row-start="${rowStart}"]`);
    if (!rowEl) return;
    rowEl.scrollIntoView({ block: "center", behavior: "smooth" });
    if (flash) {
      rowEl.classList.remove("is-flash");
      void rowEl.offsetWidth;
      rowEl.classList.add("is-flash");
    }
  }

  function updateByteInspector(inspector, bytes) {
    if (!bytes.length) {
      inspector.innerHTML = `<span class="inspector-key">${escapeHtml(t("hex.emptyFile"))}</span>`;
      return;
    }

    const min = Math.max(0, Math.min(state.hexSelStart, state.hexSelEnd));
    const max = Math.min(bytes.length - 1, Math.max(state.hexSelStart, state.hexSelEnd));
    const selLen = max - min + 1;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    const isLE = state.hexEndian === "LE";
    const u8 = bytes[min];
    const bin8 = u8.toString(2).padStart(8, "0");
    const u16 = min + 2 <= bytes.length ? view.getUint16(min, isLE) : "—";
    const u32 = min + 4 <= bytes.length ? view.getUint32(min, isLE) : "—";

    const slice = bytes.slice(min, Math.min(max + 1, min + 16));
    let utf8Str = "";
    try {
      utf8Str = new TextDecoder("utf-8", { fatal: false })
        .decode(slice)
        .replace(/[\x00-\x1f\x7f]/g, "·");
    } catch {
      utf8Str = "—";
    }

    const rangeLabel =
      selLen > 1
        ? `${formatHexOffset(min)}–${formatHexOffset(max)} (${selLen} B)`
        : `${formatHexOffset(min)} (${min})`;

    inspector.innerHTML = `
      <span class="inspector-item"><span class="inspector-key">Offset</span><span class="inspector-val">${rangeLabel}</span></span>
      <span class="inspector-item"><span class="inspector-key">Bin</span><span class="inspector-val">${bin8}</span></span>
      <span class="inspector-item"><span class="inspector-key">UInt8</span><span class="inspector-val">${u8}</span></span>
      <span class="inspector-item"><span class="inspector-key">UInt16</span><span class="inspector-val">${u16}</span></span>
      <span class="inspector-item"><span class="inspector-key">UInt32</span><span class="inspector-val">${u32}</span></span>
      <span class="inspector-item"><span class="inspector-key">UTF-8</span><span class="inspector-val">"${escapeHtml(utf8Str)}"</span></span>
    `;
  }

  function jumpToHexRange(file, start, end) {
    state.activeViewerTab = "hex";
    state.hexSelStart = start;
    state.hexSelEnd = end;
    // Re-render header tabs and hex body with auto-scroll & flash
    const hit = findNodeById(file.id);
    if (!hit) return;
    renderPreview();
    const scroller = els.previewBody.querySelector(".hex-scroller");
    if (scroller) {
      requestAnimationFrame(() => scrollToOffsetRow(scroller, start, state.hexBytesPerRow, true));
    }
  }

  // --------------------------------------------------------------------------
  // Viewer 1b: Default Text Preview Plugin (Content-Sniffed, Find, Wrap, Hex Jump)
  // --------------------------------------------------------------------------
  function splitTextLinesWithByteRanges(bytes, textInfo) {
    const text = decodeTextBytes(bytes, textInfo);
    if (!text) return { text: "", lines: [] };

    const isUtf16 = textInfo.encoding === "UTF-16 LE" || textInfo.encoding === "UTF-16 BE";
    const encoder = new TextEncoder();
    const lines = [];
    let byteCursor = textInfo.bomLength || 0;
    let i = 0;

    while (i <= text.length) {
      let lineEnd = i;
      while (lineEnd < text.length && text.charCodeAt(lineEnd) !== 10) {
        lineEnd++;
      }
      const hasCr = lineEnd > i && text.charCodeAt(lineEnd - 1) === 13;
      const content = text.slice(i, hasCr ? lineEnd - 1 : lineEnd);
      const rawLine = text.slice(i, lineEnd < text.length ? lineEnd + 1 : lineEnd);
      const rawByteLen = isUtf16 ? rawLine.length * 2 : encoder.encode(rawLine).length;
      const contentByteLen = isUtf16 ? content.length * 2 : encoder.encode(content).length;
      const startByte = byteCursor;
      const endByte = Math.min(
        Math.max(startByte, startByte + Math.max(contentByteLen, 1) - 1),
        Math.max(0, bytes.length - 1)
      );

      lines.push({
        number: lines.length + 1,
        content,
        startByte,
        endByte,
      });

      byteCursor += rawByteLen;
      if (lineEnd >= text.length) break;
      i = lineEnd + 1;
      if (i === text.length) {
        // Trailing newline creates no extra phantom line in preview
        break;
      }
    }

    return { text, lines };
  }

  function renderTextViewer(file) {
    const bytes = file.bytes || new Uint8Array(0);
    const textInfo = detectTextInfo(bytes);
    const { text, lines } = splitTextLinesWithByteRanges(bytes, textInfo);

    state.textActiveLine = Math.max(0, Math.min(state.textActiveLine, Math.max(0, lines.length - 1)));

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar text-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group text-find-group";

    const findWrap = document.createElement("div");
    findWrap.className = "text-find-wrap";
    findWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;

    const findInput = document.createElement("input");
    findInput.type = "text";
    findInput.className = "input text-find-input";
    findInput.placeholder = t("text.findPlaceholder");
    findInput.value = state.textFindQuery;
    findInput.setAttribute("aria-label", t("text.findAria"));
    findInput.autocomplete = "off";
    findWrap.appendChild(findInput);

    const matchBadge = document.createElement("span");
    matchBadge.className = "text-find-count";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-icon-sm btn-outline";
    prevBtn.setAttribute("aria-label", t("text.prevMatch"));
    prevBtn.title = t("text.prevMatch");
    prevBtn.innerHTML = ICONS.chevronUp;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-icon-sm btn-outline";
    nextBtn.setAttribute("aria-label", t("text.nextMatch"));
    nextBtn.title = t("text.nextMatch");
    nextBtn.innerHTML = ICONS.chevronDown;

    leftGroup.appendChild(findWrap);
    leftGroup.appendChild(matchBadge);
    leftGroup.appendChild(prevBtn);
    leftGroup.appendChild(nextBtn);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const wrapBtn = document.createElement("button");
    wrapBtn.type = "button";
    wrapBtn.className = "btn btn-outline text-toolbar-btn";
    wrapBtn.setAttribute("aria-pressed", String(state.textWordWrap));
    wrapBtn.title = t("text.wrap");
    wrapBtn.innerHTML = `${ICONS.wrapText}<span>${escapeHtml(t("text.wrap"))}</span>`;

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-outline text-toolbar-btn";
    copyBtn.title = t("text.copy");
    copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(t("text.copy"))}</span>`;
    copyBtn.disabled = text.length === 0;
    copyBtn.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        showToast(t("text.copied"));
      } catch {
        showToast(t("text.copyFailed"));
      }
    });

    rightGroup.appendChild(wrapBtn);
    rightGroup.appendChild(copyBtn);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    els.previewBody.appendChild(toolbar);

    // Scrollable Text Body
    const scroller = document.createElement("div");
    scroller.className = `text-scroller${state.textWordWrap ? " is-wrapped" : ""}`;
    els.previewBody.appendChild(scroller);

    // Compact Status Bar
    const statusBar = document.createElement("div");
    statusBar.className = "byte-inspector text-statusbar";
    statusBar.setAttribute("aria-label", t("text.statusAria"));

    const statusValues = document.createElement("div");
    statusValues.className = "inspector-values";
    statusBar.appendChild(statusValues);

    const locateBtn = document.createElement("button");
    locateBtn.type = "button";
    locateBtn.className = "btn btn-outline text-toolbar-btn";
    locateBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("text.locateInHex"))}</span>`;
    locateBtn.disabled = bytes.length === 0;
    locateBtn.addEventListener("click", () => {
      const active = lines[state.textActiveLine];
      if (active) {
        jumpToHexRange(file, active.startByte, active.endByte);
      } else {
        jumpToHexRange(file, 0, Math.max(0, bytes.length - 1));
      }
    });
    statusBar.appendChild(locateBtn);
    els.previewBody.appendChild(statusBar);

    let matchCount = 0;

    function updateStatusBar() {
      const active = lines[state.textActiveLine];
      const offsetText = active
        ? `${formatHexOffset(active.startByte)}–${formatHexOffset(active.endByte)}`
        : "—";
      const linePos = active ? `Ln ${active.number}` : "Ln 0";
      statusValues.innerHTML = `
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(textInfo.encoding || "UTF-8")}</span></span>
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(textInfo.lineEnding)}</span></span>
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(t("text.linesCount", { count: lines.length }))}</span></span>
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(t("text.charsCount", { count: text.length }))}</span></span>
        <span class="inspector-item"><span class="inspector-key">${linePos}</span><span class="inspector-val">${offsetText}</span></span>
      `;
    }

    function renderLines(scrollToMatch) {
      scroller.innerHTML = "";
      if (lines.length === 0) {
        scroller.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("text.emptyFile"))}</span></div>`;
        matchCount = 0;
        matchBadge.textContent = "";
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        updateStatusBar();
        return;
      }

      const query = state.textFindQuery;
      const lowerQuery = query.toLowerCase();

      // Count total matches first to clamp active index cleanly
      let totalMatches = 0;
      if (lowerQuery) {
        for (const line of lines) {
          const hay = line.content.toLowerCase();
          let pos = 0;
          while ((pos = hay.indexOf(lowerQuery, pos)) !== -1) {
            totalMatches++;
            pos += lowerQuery.length;
          }
        }
      }
      matchCount = totalMatches;
      if (totalMatches > 0) {
        state.textFindIndex = ((state.textFindIndex % totalMatches) + totalMatches) % totalMatches;
        matchBadge.textContent = `${state.textFindIndex + 1}/${totalMatches}`;
        prevBtn.disabled = false;
        nextBtn.disabled = false;
      } else {
        state.textFindIndex = 0;
        matchBadge.textContent = query ? "0/0" : "";
        prevBtn.disabled = true;
        nextBtn.disabled = true;
      }

      const frag = document.createDocumentFragment();
      let runningMatchIdx = 0;
      let currentMarkEl = null;

      lines.forEach((line, idx) => {
        const row = document.createElement("div");
        row.className = `text-line${idx === state.textActiveLine ? " is-active" : ""}`;
        row.dataset.lineIdx = String(idx);

        const numBtn = document.createElement("button");
        numBtn.type = "button";
        numBtn.className = "text-line-num";
        numBtn.textContent = String(line.number);
        numBtn.title = t("text.locateLineHex", { line: line.number });
        numBtn.setAttribute("aria-label", t("text.locateLineHex", { line: line.number }));
        numBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          jumpToHexRange(file, line.startByte, line.endByte);
        });

        const codeEl = document.createElement("span");
        codeEl.className = "text-line-code";

        if (!lowerQuery) {
          codeEl.textContent = line.content || " ";
        } else {
          const hay = line.content.toLowerCase();
          let pos = 0;
          let hit = hay.indexOf(lowerQuery, pos);
          if (hit === -1) {
            codeEl.textContent = line.content || " ";
          } else {
            while (hit !== -1) {
              if (hit > pos) {
                codeEl.appendChild(document.createTextNode(line.content.slice(pos, hit)));
              }
              const mark = document.createElement("mark");
              const isCur = runningMatchIdx === state.textFindIndex;
              mark.className = `text-match${isCur ? " is-current" : ""}`;
              mark.textContent = line.content.slice(hit, hit + query.length);
              if (isCur) currentMarkEl = mark;
              codeEl.appendChild(mark);
              runningMatchIdx++;
              pos = hit + query.length;
              hit = hay.indexOf(lowerQuery, pos);
            }
            if (pos < line.content.length) {
              codeEl.appendChild(document.createTextNode(line.content.slice(pos)));
            }
          }
        }

        row.addEventListener("click", () => {
          if (state.textActiveLine === idx) return;
          const prevActive = scroller.querySelector(".text-line.is-active");
          if (prevActive) prevActive.classList.remove("is-active");
          state.textActiveLine = idx;
          row.classList.add("is-active");
          updateStatusBar();
        });

        row.appendChild(numBtn);
        row.appendChild(codeEl);
        frag.appendChild(row);
      });

      scroller.appendChild(frag);
      updateStatusBar();

      if (scrollToMatch && currentMarkEl) {
        currentMarkEl.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }

    findInput.addEventListener("input", () => {
      state.textFindQuery = findInput.value;
      state.textFindIndex = 0;
      renderLines(true);
    });

    findInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && matchCount > 0) {
        e.preventDefault();
        state.textFindIndex += e.shiftKey ? -1 : 1;
        renderLines(true);
      } else if (e.key === "Escape" && state.textFindQuery) {
        e.stopPropagation();
        state.textFindQuery = "";
        state.textFindIndex = 0;
        findInput.value = "";
        renderLines(false);
      }
    });

    prevBtn.addEventListener("click", () => {
      if (matchCount <= 0) return;
      state.textFindIndex--;
      renderLines(true);
    });

    nextBtn.addEventListener("click", () => {
      if (matchCount <= 0) return;
      state.textFindIndex++;
      renderLines(true);
    });

    wrapBtn.addEventListener("click", () => {
      state.textWordWrap = !state.textWordWrap;
      wrapBtn.setAttribute("aria-pressed", String(state.textWordWrap));
      scroller.classList.toggle("is-wrapped", state.textWordWrap);
    });

    renderLines(false);
  }

  // --------------------------------------------------------------------------
  // Viewer 2: PNG Chunk Structure Viewer (Linked to Exact Binary Offsets)
  // --------------------------------------------------------------------------
  function renderPngChunksViewer(file) {
    const parsed = parsePngChunks(file.bytes, state.settings.language);
    if (!parsed) {
      renderHexViewer(file);
      return;
    }

    const totalLen = file.bytes.length;
    const container = document.createElement("div");
    container.className = "chunks-view";

    // Proportional Visual Byte Map Bar
    const barMap = document.createElement("div");
    barMap.className = "chunk-bar-map";
    barMap.setAttribute("aria-label", t("png.barMapAria"));

    const sigSeg = document.createElement("div");
    sigSeg.className = "chunk-bar-seg is-critical";
    sigSeg.style.flexGrow = String(Math.max(8, totalLen * 0.03));
    sigSeg.title = "PNG Signature (8 B)";
    sigSeg.addEventListener("click", () => jumpToHexRange(file, 0, 7));
    barMap.appendChild(sigSeg);

    parsed.chunks.forEach((ch, idx) => {
      const seg = document.createElement("div");
      seg.className = `chunk-bar-seg${ch.isCritical ? " is-critical" : ""}${state.expandedChunkIdx === idx ? " is-active" : ""}`;
      seg.style.flexGrow = String(Math.max(ch.totalSize, totalLen * 0.04));
      seg.title = `${ch.type} (${ch.totalSize} B)`;
      seg.addEventListener("click", () => {
        state.expandedChunkIdx = idx;
        renderPreview();
      });
      barMap.appendChild(seg);
    });
    container.appendChild(barMap);

    // Chunk List
    const list = document.createElement("div");
    list.className = "chunk-list";

    // Signature Card
    const sigCard = document.createElement("div");
    sigCard.className = "chunk-card";
    const sigHex = Array.from(parsed.signature)
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join(" ");
    sigCard.innerHTML = `
      <button type="button" class="chunk-card-header" aria-label="${escapeHtml(t("png.sigButtonAria"))}">
        <span class="chunk-header-left">
          <span class="chunk-type-tag is-critical">SIG</span>
          <span class="chunk-summary" style="font-family:var(--font-mono)">${sigHex}</span>
        </span>
        <span class="chunk-header-right">
          <span>0x0000–0x0007</span>
          <span>8 B</span>
        </span>
      </button>
    `;
    sigCard.querySelector("button").addEventListener("click", () => jumpToHexRange(file, 0, 7));
    list.appendChild(sigCard);

    // Individual Chunk Cards
    parsed.chunks.forEach((ch, idx) => {
      const isExpanded = state.expandedChunkIdx === idx;
      const card = document.createElement("div");
      card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;

      const endOffset = ch.offset + ch.totalSize - 1;
      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "chunk-card-header";
      headerBtn.setAttribute("aria-expanded", String(isExpanded));
      headerBtn.innerHTML = `
        <span class="chunk-header-left">
          <span class="chunk-type-tag${ch.isCritical ? " is-critical" : ""}">${ch.type}</span>
          <span class="chunk-summary">${escapeHtml(ch.summary)}</span>
        </span>
        <span class="chunk-header-right">
          <span>${formatHexOffset(ch.offset)}–${formatHexOffset(endOffset)}</span>
          <span>${ch.totalSize} B</span>
        </span>
      `;
      headerBtn.addEventListener("click", () => {
        state.expandedChunkIdx = isExpanded ? -1 : idx;
        renderPreview();
      });
      card.appendChild(headerBtn);

      if (isExpanded) {
        const body = document.createElement("div");
        body.className = "chunk-card-body";

        const fieldsGrid = document.createElement("div");
        fieldsGrid.className = "chunk-fields";
        const allFields = [
          ...ch.fields,
          { label: t("png.chunkTypeLabel"), value: ch.isCritical ? t("png.critical") : t("png.ancillary") },
          { label: "CRC-32", value: ch.crc },
        ];
        for (const f of allFields) {
          const fEl = document.createElement("div");
          fEl.className = "chunk-field";
          fEl.innerHTML = `<span class="chunk-field-label">${escapeHtml(f.label)}</span><span class="chunk-field-val">${escapeHtml(f.value)}</span>`;
          fieldsGrid.appendChild(fEl);
        }
        body.appendChild(fieldsGrid);

        // Raw chunk byte preview (Length | Type | Data (capped) | CRC)
        const fmt = (slice) =>
          Array.from(slice)
            .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
            .join(" ");

        const lenHex = fmt(file.bytes.slice(ch.offset, ch.offset + 4));
        const typeHex = fmt(file.bytes.slice(ch.offset + 4, ch.offset + 8));
        const maxPreviewData = 32;
        const dataSlice = file.bytes.slice(ch.dataStart, Math.min(ch.dataEnd, ch.dataStart + maxPreviewData));
        const dataHex = fmt(dataSlice) + (ch.length > maxPreviewData ? ` … (+${ch.length - maxPreviewData} B)` : "");
        const crcHex = fmt(file.bytes.slice(ch.dataEnd, ch.dataEnd + 4));

        const rawStrip = document.createElement("div");
        rawStrip.className = "chunk-raw-strip";
        rawStrip.innerHTML = `<span class="chunk-raw-part-len" title="Length (4B)">${lenHex}</span> <span class="chunk-raw-part-type" title="Type (4B)">${typeHex}</span>${dataHex ? ` <span class="chunk-raw-part-data" title="Data (${ch.length}B)">${dataHex}</span>` : ""} <span class="chunk-raw-part-crc" title="CRC-32 (4B)">${crcHex}</span>`;
        body.appendChild(rawStrip);

        const actions = document.createElement("div");
        actions.className = "chunk-card-actions";
        const jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.className = "btn btn-outline";
        jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("png.locateInHex"))}</span>`;
        jumpBtn.addEventListener("click", () => jumpToHexRange(file, ch.offset, endOffset));
        actions.appendChild(jumpBtn);
        body.appendChild(actions);

        card.appendChild(body);
      }

      list.appendChild(card);
    });

    container.appendChild(list);
    els.previewBody.appendChild(container);
  }

  // --------------------------------------------------------------------------
  // Viewer 3: PNG Actual Rendered Image Preview
  // --------------------------------------------------------------------------
  function renderPngImageViewer(file) {
    let url = state.imageUrlCache.get(file.id);
    if (!url) {
      const blob = new Blob([file.bytes], { type: "image/png" });
      url = URL.createObjectURL(blob);
      state.imageUrlCache.set(file.id, url);
    }

    const parsed = parsePngChunks(file.bytes, state.settings.language);
    const ihdr = parsed && parsed.chunks.find((c) => c.type === "IHDR");

    const wrap = document.createElement("div");
    wrap.className = "image-preview-wrap";
    wrap.innerHTML = `
      <div class="image-canvas-frame">
        <img src="${url}" alt="${escapeHtml(file.name)}" />
      </div>
      <div class="footer-group">
        ${ihdr ? `<span class="badge badge-mono">${escapeHtml(ihdr.summary)}</span>` : ""}
        <span class="badge badge-mono badge-outline">${parsed ? parsed.chunks.length : 0} Chunks</span>
      </div>
    `;
    els.previewBody.appendChild(wrap);
  }

  // --------------------------------------------------------------------------
  // Viewer 4: PPTX Interactive Slide Deck Viewer
  // --------------------------------------------------------------------------
  function renderPptxSlidesViewer(file) {
    const slides = file.slides || [];
    if (!slides.length) {
      renderHexViewer(file);
      return;
    }

    state.activeSlideIndex = Math.max(0, Math.min(state.activeSlideIndex, slides.length - 1));
    const slide = slides[state.activeSlideIndex];

    const layout = document.createElement("div");
    layout.className = "pptx-layout";

    // Left Thumbnail Strip
    const thumbs = document.createElement("div");
    thumbs.className = "pptx-thumbs";
    thumbs.setAttribute("aria-label", t("pptx.thumbsAria"));

    slides.forEach((s, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slide-thumb";
      if (idx === state.activeSlideIndex) btn.setAttribute("aria-current", "page");
      btn.innerHTML = `
        <div class="slide-thumb-preview">
          <div class="slide-thumb-title">${escapeHtml(s.title)}</div>
          <div class="slide-thumb-bars">
            <div class="slide-thumb-bar" style="width:76%"></div>
            <div class="slide-thumb-bar" style="width:52%"></div>
          </div>
        </div>
        <div class="slide-thumb-meta">
          <span>#${String(idx + 1).padStart(2, "0")}</span>
          <span>slide${idx + 1}.xml</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        state.activeSlideIndex = idx;
        renderPreview();
      });
      thumbs.appendChild(btn);
    });
    layout.appendChild(thumbs);

    // Main Slide Stage + Controls
    const stageWrap = document.createElement("div");
    stageWrap.className = "pptx-stage-wrap";

    const stage = document.createElement("div");
    stage.className = "pptx-stage";

    let bodyHtml = "";
    if (slide.layout === "cover") {
      bodyHtml = `<div class="slide-subtitle">${escapeHtml(slide.subtitle || "")}</div>`;
    } else if (slide.layout === "flow") {
      bodyHtml = `
        <div class="slide-flow">
          ${(slide.nodes || [])
            .map((n, i) => `<div class="slide-flow-node">${escapeHtml(n)}</div>${i < slide.nodes.length - 1 ? `<span class="slide-flow-arrow">→</span>` : ""}`)
            .join("")}
        </div>
      `;
    } else if (slide.layout === "metrics") {
      bodyHtml = `
        <div class="slide-grid">
          ${(slide.metrics || [])
            .map((m) => `<div class="slide-box"><div class="slide-box-num">${escapeHtml(m.num)}</div><div class="slide-box-label">${escapeHtml(m.label)}</div></div>`)
            .join("")}
        </div>
      `;
    } else if (slide.layout === "bullets") {
      bodyHtml = `
        <ul class="slide-bullets">
          ${(slide.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
        </ul>
      `;
    }

    const canvas = document.createElement("article");
    canvas.className = "slide-canvas";
    canvas.innerHTML = `
      <div>
        <div class="slide-kicker">${escapeHtml(slide.kicker)}</div>
        <div class="slide-title">${escapeHtml(slide.title)}</div>
        ${bodyHtml}
      </div>
      <div class="slide-footer">
        <span>${escapeHtml(slide.meta)}</span>
        <span>${slide.index} / ${slides.length}</span>
      </div>
    `;
    stage.appendChild(canvas);
    stageWrap.appendChild(stage);

    // Bottom Navigation & Hex Linkage Bar
    const controls = document.createElement("div");
    controls.className = "pptx-controls";

    const navGroup = document.createElement("div");
    navGroup.className = "hex-toolbar-group";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-icon-sm btn-outline";
    prevBtn.setAttribute("aria-label", t("pptx.prevSlide"));
    prevBtn.disabled = state.activeSlideIndex <= 0;
    prevBtn.innerHTML = ICONS.chevronLeft;
    prevBtn.addEventListener("click", () => {
      state.activeSlideIndex--;
      renderPreview();
    });

    const pageIndicator = document.createElement("span");
    pageIndicator.className = "badge badge-mono badge-outline";
    pageIndicator.textContent = `${state.activeSlideIndex + 1} / ${slides.length}`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-icon-sm btn-outline";
    nextBtn.setAttribute("aria-label", t("pptx.nextSlide"));
    nextBtn.disabled = state.activeSlideIndex >= slides.length - 1;
    nextBtn.innerHTML = ICONS.chevronRightLg;
    nextBtn.addEventListener("click", () => {
      state.activeSlideIndex++;
      renderPreview();
    });

    navGroup.appendChild(prevBtn);
    navGroup.appendChild(pageIndicator);
    navGroup.appendChild(nextBtn);

    const xmlGroup = document.createElement("div");
    xmlGroup.className = "hex-toolbar-group";

    const xmlBadge = document.createElement("span");
    xmlBadge.className = "badge badge-mono badge-outline";
    xmlBadge.textContent = slide.xmlPath;

    const hexJumpBtn = document.createElement("button");
    hexJumpBtn.type = "button";
    hexJumpBtn.className = "btn btn-outline";
    hexJumpBtn.style.height = "24px";
    hexJumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("pptx.locateZipBytes"))}</span>`;
    hexJumpBtn.addEventListener("click", () => {
      const start = typeof slide.offset === "number" ? slide.offset : 0;
      jumpToHexRange(file, start, Math.min(file.bytes.length - 1, start + 29));
    });

    xmlGroup.appendChild(xmlBadge);
    xmlGroup.appendChild(hexJumpBtn);

    controls.appendChild(navGroup);
    controls.appendChild(xmlGroup);
    stageWrap.appendChild(controls);

    layout.appendChild(stageWrap);
    els.previewBody.appendChild(layout);
  }

  // ============================================================================
  // Settings Dialog, Language, Plugins, Theme, Palette, Default Folder & Icons
  // ============================================================================
  function loadSettings() {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        const mergedPlugins = {
          ...DEFAULT_SETTINGS.plugins,
          ...(parsed.plugins && typeof parsed.plugins === "object" ? parsed.plugins : {}),
          hex: true,  // default plugin is always enabled
          text: true, // default plugin is always enabled
        };
        mergedPlugins.png = Boolean(mergedPlugins.png);
        mergedPlugins.pptx = Boolean(mergedPlugins.pptx);
        const language = SUPPORTED_LANGUAGES.includes(parsed.language)
          ? parsed.language
          : DEFAULT_SETTINGS.language;
        state.settings = {
          ...DEFAULT_SETTINGS,
          ...parsed,
          language,
          plugins: mergedPlugins,
        };
      }
    } catch {
      // Ignore storage restrictions on file://
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state.settings));
    } catch {
      // Ignore storage restrictions
    }
  }

  function collectAllFolders(node = state.root, prefix = "") {
    const pathLabel = prefix ? `${prefix} / ${node.name}` : node.name;
    const list = [{ id: node.id, label: pathLabel }];
    if (node.children) {
      for (const child of node.children) {
        if (child.kind === "folder") {
          list.push(...collectAllFolders(child, pathLabel));
        }
      }
    }
    return list;
  }

  function applySettingsToDocument() {
    const { themeMode, accent, iconTheme } = state.settings;
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const resolvedTheme = themeMode === "system" ? (prefersDark ? "dark" : "light") : themeMode;

    document.documentElement.setAttribute("data-theme", resolvedTheme);
    document.documentElement.setAttribute("data-accent", accent);
    document.documentElement.setAttribute("data-icon-theme", iconTheme);
  }

  function renderPluginSettings() {
    const pluginsState = state.settings.plugins || DEFAULT_SETTINGS.plugins;
    els.settingPluginList.innerHTML = "";

    for (const plugin of PREVIEW_PLUGINS) {
      const enabled = plugin.locked ? true : Boolean(pluginsState[plugin.id]);
      const name = t(plugin.nameKey);

      const item = document.createElement("div");
      item.className = `plugin-item${enabled ? "" : " is-off"}`;

      const info = document.createElement("div");
      info.className = "plugin-item-info";

      const iconEl = document.createElement("span");
      iconEl.className = "plugin-item-icon";
      iconEl.innerHTML = plugin.icon;

      const nameEl = document.createElement("span");
      nameEl.className = "plugin-item-name";
      nameEl.textContent = name;

      const tagsEl = document.createElement("span");
      tagsEl.className = "plugin-item-tags";

      const extBadge = document.createElement("span");
      extBadge.className = "badge badge-mono";
      extBadge.textContent = plugin.extBadge;
      tagsEl.appendChild(extBadge);

      if (plugin.isDefault) {
        const defaultBadge = document.createElement("span");
        defaultBadge.className = "badge badge-outline plugin-lock-badge";
        defaultBadge.innerHTML = `${ICONS.lock}<span>${escapeHtml(t("plugins.defaultBadge"))}</span>`;
        tagsEl.appendChild(defaultBadge);
      }

      info.appendChild(iconEl);
      info.appendChild(nameEl);
      info.appendChild(tagsEl);

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "switch";
      toggleBtn.setAttribute("role", "switch");
      toggleBtn.setAttribute("aria-checked", String(enabled));
      toggleBtn.setAttribute("aria-label", t("plugins.toggleAria", { name }));
      toggleBtn.dataset.pluginId = plugin.id;

      if (plugin.locked) {
        toggleBtn.disabled = true;
        toggleBtn.title = t("plugins.lockedHint");
      }

      const thumb = document.createElement("span");
      thumb.className = "switch-thumb";
      thumb.setAttribute("aria-hidden", "true");
      toggleBtn.appendChild(thumb);

      item.appendChild(info);
      item.appendChild(toggleBtn);
      els.settingPluginList.appendChild(item);
    }
  }

  function syncSettingsDialogUI() {
    const { language, themeMode, accent, defaultFolderId, iconTheme } = state.settings;

    els.settingLanguage.value = language;

    els.settingThemeGroup.querySelectorAll("[data-theme-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeMode === themeMode));
    });

    els.settingAccentGroup.querySelectorAll("[data-accent]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.accent === accent));
    });

    els.settingIconGroup.querySelectorAll("[data-icon-theme]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.iconTheme === iconTheme));
    });

    // Populate folder dropdown dynamically so new/renamed folders appear
    const folders = collectAllFolders();
    els.settingDefaultFolder.innerHTML = "";
    const validId = folders.some((f) => f.id === defaultFolderId) ? defaultFolderId : "root";
    state.settings.defaultFolderId = validId;

    for (const f of folders) {
      const opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = f.label;
      if (f.id === validId) opt.selected = true;
      els.settingDefaultFolder.appendChild(opt);
    }

    renderPluginSettings();
  }

  function openSettingsDialog() {
    closeContextMenu();
    syncSettingsDialogUI();
    els.settingsBackdrop.hidden = false;
    requestAnimationFrame(() => {
      els.settingLanguage.focus();
    });
  }

  function closeSettingsDialog() {
    if (els.settingsBackdrop.hidden) return;
    els.settingsBackdrop.hidden = true;
    els.btnSettings.focus();
  }

  function initSettings() {
    loadSettings();
    applySettingsToDocument();
    applyStaticI18n();

    // Follow OS theme changes when themeMode === "system"
    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onMqChange = () => {
        if (state.settings.themeMode === "system") applySettingsToDocument();
      };
      if (mq.addEventListener) mq.addEventListener("change", onMqChange);
    }

    els.btnSettings.addEventListener("click", openSettingsDialog);
    els.btnSettingsClose.addEventListener("click", closeSettingsDialog);
    els.btnSettingsDone.addEventListener("click", closeSettingsDialog);

    els.settingsBackdrop.addEventListener("click", (e) => {
      if (e.target === els.settingsBackdrop) closeSettingsDialog();
    });

    els.settingLanguage.addEventListener("change", () => {
      const nextLang = els.settingLanguage.value;
      if (!SUPPORTED_LANGUAGES.includes(nextLang)) return;
      state.settings.language = nextLang;
      saveSettings();
      applyStaticI18n();
      syncSettingsDialogUI();
      renderAll();
    });

    els.settingThemeGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-theme-mode]");
      if (!btn) return;
      state.settings.themeMode = btn.dataset.themeMode;
      applySettingsToDocument();
      syncSettingsDialogUI();
      saveSettings();
    });

    els.settingAccentGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-accent]");
      if (!btn) return;
      state.settings.accent = btn.dataset.accent;
      applySettingsToDocument();
      syncSettingsDialogUI();
      saveSettings();
    });

    els.settingIconGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-icon-theme]");
      if (!btn) return;
      state.settings.iconTheme = btn.dataset.iconTheme;
      applySettingsToDocument();
      syncSettingsDialogUI();
      saveSettings();
      renderQuickAccess();
      renderTreeTableBody();
      renderPreview();
    });

    els.settingDefaultFolder.addEventListener("change", () => {
      state.settings.defaultFolderId = els.settingDefaultFolder.value;
      saveSettings();
      showToast(t("toast.defaultFolderUpdated"));
    });

    els.btnSetCurrentDefault.addEventListener("click", () => {
      state.settings.defaultFolderId = state.currentFolderId;
      syncSettingsDialogUI();
      saveSettings();
      const hit = findNodeById(state.currentFolderId);
      showToast(t("toast.defaultFolderSet", { name: hit ? hit.node.name : "Workspace" }));
    });

    els.settingPluginList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-plugin-id]");
      if (!btn) return;
      const id = btn.dataset.pluginId;
      const pluginDef = PREVIEW_PLUGINS.find((p) => p.id === id);
      if (!pluginDef || pluginDef.locked) return;

      const nextEnabled = !state.settings.plugins[id];
      state.settings.plugins[id] = nextEnabled;
      saveSettings();
      renderPluginSettings();

      const selHit = findNodeById(state.selectedId);
      if (selHit && selHit.node.kind === "file" && nextEnabled && state.activeViewerTab === "hex") {
        const viewers = getViewersForFile(selHit.node);
        if (viewers.length > 0 && viewers[0].id !== "hex") {
          state.activeViewerTab = viewers[0].id;
        }
      }
      renderPreview();
    });

    els.btnSettingsReset.addEventListener("click", () => {
      state.settings = {
        ...DEFAULT_SETTINGS,
        plugins: { ...DEFAULT_SETTINGS.plugins },
      };
      applySettingsToDocument();
      applyStaticI18n();
      syncSettingsDialogUI();
      saveSettings();
      renderAll();
      showToast(t("toast.settingsReset"));
    });

    // Apply default startup folder on initial load if not root
    if (state.settings.defaultFolderId && state.settings.defaultFolderId !== "root") {
      const hit = findNodeById(state.settings.defaultFolderId);
      if (hit && hit.node.kind === "folder") {
        state.currentFolderId = hit.node.id;
        state.history = [hit.node.id];
        state.historyIndex = 0;
        const firstFile = (hit.node.children || []).find((c) => c.kind === "file");
        state.selectedId = firstFile ? firstFile.id : (hit.node.children[0] ? hit.node.children[0].id : hit.node.id);
      }
    }
  }

  function initSplitResizer() {
    let dragging = false;

    function setExplorerRatio(pct) {
      const clamped = Math.max(26, Math.min(72, pct));
      els.paneExplorer.style.flex = `0 0 ${clamped}%`;
    }

    els.splitHandle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      dragging = true;
      els.splitHandle.classList.add("is-dragging");
      document.body.style.cursor = "col-resize";
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const rect = els.workspace.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setExplorerRatio(pct);
    });

    window.addEventListener("mouseup", () => {
      if (dragging) {
        dragging = false;
        els.splitHandle.classList.remove("is-dragging");
        document.body.style.cursor = "";
      }
      state.hexDragging = false;
    });

    els.splitHandle.addEventListener("keydown", (e) => {
      const rect = els.workspace.getBoundingClientRect();
      const curPct = (els.paneExplorer.getBoundingClientRect().width / rect.width) * 100;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setExplorerRatio(curPct - 3);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setExplorerRatio(curPct + 3);
      }
    });
  }

  function initEvents() {
    els.btnBack.addEventListener("click", goBack);
    els.btnForward.addEventListener("click", goForward);
    els.btnUp.addEventListener("click", goUp);
    els.btnPinCurrent.addEventListener("click", () => toggleFavorite(state.currentFolderId));
    els.btnNewFolder.addEventListener("click", () => createNewFolder(state.currentFolderId));

    els.filterInput.addEventListener("input", () => {
      state.filterQuery = els.filterInput.value;
      els.filterClear.hidden = !state.filterQuery;
      renderTreeTableBody();
    });

    els.filterClear.addEventListener("click", () => {
      state.filterQuery = "";
      els.filterInput.value = "";
      els.filterClear.hidden = true;
      renderTreeTableBody();
      els.filterInput.focus();
    });

    // Empty area context menu on tree table
    els.treeTableWrap.addEventListener("contextmenu", (e) => {
      if (e.target.closest("tr")) return;
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY, [
        {
          label: t("menu.newFolder"),
          icon: ICONS.folderPlus,
          onClick: () => createNewFolder(state.currentFolderId),
        },
        { type: "sep" },
        {
          label: t("menu.configColumns"),
          icon: ICONS.columns,
          keepOpen: true,
          onClick: () => openColumnConfigMenu(e.clientX, e.clientY),
        },
      ]);
    });

    // Global click/escape closes context menu and settings dialog
    window.addEventListener("click", closeContextMenu);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeContextMenu();
        closeSettingsDialog();
        return;
      }
      if (!els.settingsBackdrop.hidden) return;
      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        goForward();
      }
    });

    // Keyboard navigation inside Explorer Tree-Table
    els.treeTableWrap.addEventListener("keydown", (e) => {
      if (state.renamingId) return;
      const rows = getVisibleTreeRows();
      const idx = rows.findIndex((r) => r.node.id === state.selectedId);
      const curRow = idx >= 0 ? rows[idx] : null;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = rows[Math.min(rows.length - 1, idx + 1)];
        if (next) selectNode(next.node.id);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prev = rows[Math.max(0, idx - 1)];
        if (prev) selectNode(prev.node.id);
      } else if (e.key === "ArrowRight" && curRow && curRow.node.kind === "folder") {
        e.preventDefault();
        if (!state.expandedIds.has(curRow.node.id)) {
          state.expandedIds.add(curRow.node.id);
          renderTreeTableBody();
        }
      } else if (e.key === "ArrowLeft" && curRow) {
        e.preventDefault();
        if (curRow.node.kind === "folder" && state.expandedIds.has(curRow.node.id)) {
          state.expandedIds.delete(curRow.node.id);
          renderTreeTableBody();
        } else {
          const hit = findNodeById(curRow.node.id);
          if (hit && hit.parent && hit.parent.id !== state.currentFolderId) {
            selectNode(hit.parent.id);
          }
        }
      } else if (e.key === "Enter" && curRow && curRow.node.kind === "folder") {
        e.preventDefault();
        navigateToFolder(curRow.node.id, true);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        goUp();
      } else if (e.key === "F2" && curRow) {
        e.preventDefault();
        startRename(curRow.node.id);
      } else if (e.key === "Delete" && curRow) {
        e.preventDefault();
        deleteNode(curRow.node.id);
      }
    });
  }

  function renderAll() {
    renderNav();
    renderQuickAccess();
    renderTreeTableHead();
    renderTreeTableBody();
    renderStatusBar();
    renderPreview();
  }

  // Bootstrap
  initSettings();
  initSplitResizer();
  initEvents();
  selectNode(state.selectedId);
  renderAll();
})();
