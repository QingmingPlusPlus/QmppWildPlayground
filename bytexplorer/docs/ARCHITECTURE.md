# ByteXplorer 架构与实现设计文档

## 1. 产品定位与核心设计原则

### 1.1 问题定义

常规文件管理器长于目录浏览与基础文件运维，却缺乏对文件内部字节与容器结构的透视能力；而传统十六进制编辑器（Hex Editor）虽能查看原始字节，却缺少现代文件浏览体验，且格式模板往往与内核耦合或仅停留在静态字段标注上，无法为 PNG 分块、PPTX/ZIP 容器、音视频帧与媒体流提供富交互的专属预览。

**ByteXplorer** 将「轻量文件管理器」与「二进制及结构化预览工作台」融为一体：左侧快速浏览、管理文件夹与虚拟容器内部路径，右侧即时查看文件默认只读十六进制（Hex）视图或格式专属结构视图。

### 1.2 最小核心 + 插件哲学（参考 `dsh` / `pi`）

借鉴 `dsh` 与 `pi` 的微内核理念：**内核只做稳定、高频、不可下沉的最小原语，所有差异化的格式解析、专属视图、交互增强乃至二进制写入编辑能力全部由可热插拔的插件承载。**

1. **极简 Rust 原语层**：仅负责文件系统读写/监听、随机分块二进制读取、魔数嗅探、本地插件包托管、自定义协议流式分发与多窗口管理，不内嵌任何具体文件格式（PNG、ZIP、MP4、PPTX 等）的解析逻辑。
2. **纯前端微内核 + 全扩展贡献点**：前端宿主维护扩展注册表、权限沙箱、命令/快捷键总线、只读虚拟滚动 Hex 引擎与局部预览 UI Kit；插件以受控同域 ESM 模块（支持内嵌 WASM 与 Web Worker）运行，按需懒激活并可通过 `Disposable` 完整卸载。
3. **默认只读兜底，写入在插件中按需实现**：核心提供的默认 Hex 视图与字节流读取通道保持严格只读，确保日常浏览 GB 级文件零风险、低开销；特定格式修改（如修改 PNG Chunk 后重算 CRC32、通用 Hex 局部编辑）交由对应插件申请 `fs:write` 权限并通过核心原子写原语落盘。

### 1.3 技术栈基线

基于仓库 [bytexplorer](file:///d:/workspace/WildPlayground/bytexplorer) 已有工程基线：

| 层次 | 选型与当前基线 | 架构用途 |
| :--- | :--- | :--- |
| 桌面宿主与原生原语 | **Tauri v2**（Rust edition 2024，`tauri-plugin-opener`） | 系统文件/二进制原语、自定义协议、多窗口、离线插件包管理 |
| 前端宿主框架 | **React 19** + **TypeScript (~6.0)** + **Vite 8** | 极简两栏工作台、插件宿主容器、只读虚拟 Hex 渲染 |
| 样式与设计系统 | **Tailwind CSS v4** + **shadcn / `@base-ui/react`** + **OKLCH 语义令牌** | 亮暗自适应、高对比度兼容、自定义主题 CSS 变量覆写 |
| 图标与字体 | **Lucide Icons (`lucide-react`)** + **Geist Variable** + 等宽字体 | 符号化极简控件表达、等宽字节对齐 |

### 1.4 UI/UX 设计原则映射（遵循 `bytexplorer/AGENTS.md`）

1. **克制文案与扁平层级**：工作台不堆砌新手引导段落、说明卡片或密集 `<h2>` 分区标题；通过图标、紧凑顶栏胶囊、分组间距与状态指示表达功能语义。
2. **极简两栏 + 纯多窗口多开**：每个窗口严格保持「左：文件浏览器 | 右：预览区」两栏结构，**不做窗口内标签页**；多目录对比或多文件并行查看通过独立 Tauri 窗口实现。
3. **视觉极简不省语义**：所有图标按钮、列头、路径面包屑、Hex 单元格与切换胶囊均保留完整 `aria-label`、`aria-pressed`、`role="status"`、键盘焦点环（`:focus-visible`），严格响应 `prefers-reduced-motion`、`color-scheme` 与 `forced-colors`。

---

## 2. 总体分层架构与核心边界

### 2.1 分层架构图

```mermaid
flowchart TB
    subgraph UI["Workbench UI Layer (React 19 + Tailwind v4)"]
        TopBar["Top Action Bar (Path Breadcrumb, Filter, Window Spawn, Plugin Manager)"]
        LeftPane["Left Pane: Lightweight File Manager + VFS Drill-down"]
        RightPane["Right Pane: Exclusive Switch (Core Read-only Hex | Active Plugin View)"]
        PluginDrawer["Offline Plugin Manager Drawer"]
    end

    subgraph Kernel["Frontend Microkernel (Plugin Host & Registry)"]
        Registry["Contribution Registry (8 Extension Points)"]
        Lifecycle["Plugin Loader & Disposable Lifecycle Manager"]
        HostAPIFactory["Scoped HostAPI Factory (Permission Guard & Write Coordinator)"]
        UIKit["Host UI Kit (mountHexSlice, VirtualList, Theme Tokens)"]
        CoreHex["Core Read-only Hex Engine (64-bit Virtual Scroll + 64KB LRU)"]
        WorkerPool["Plugin Web Worker Pool (Async Parsing & WASM)"]
    end

    subgraph Tauri["Minimal Rust Core Layer (Tauri v2)"]
        FSPrim["FS & File Manager Primitives (list, ops, trash, notify watch)"]
        BinRead["Binary Read Primitives (open, read_range via Response, search, sniff)"]
        BinWrite["Guarded Atomic Write Primitives (write_range, atomic_write_*)"]
        PkgMgr["Offline Plugin Package Manager (scan, install .bxplugin/.zip, link, uninstall)"]
        Protocols["Custom Protocols: bx-plugin:// (ESM/WASM) & bx-media:// (HTTP 206 Range)"]
        WinMgr["Multi-window Manager & Cross-window Event Bus"]
    end

    UI --> Kernel
    RightPane --> CoreHex
    RightPane --> Lifecycle
    Lifecycle --> Registry
    Lifecycle --> HostAPIFactory
    HostAPIFactory --> UIKit
    HostAPIFactory --> WorkerPool
    Kernel -->|Tauri IPC / Raw Response| Tauri
    RightPane -.->|bx-media:// Range| Protocols
    Lifecycle -.->|bx-plugin:// ESM| Protocols
```

### 2.2 Core vs Plugin 职责硬边界

| 能力域 | Core（Rust 原语 + 前端微内核） | Plugin（可热插拔 ESM / Worker / WASM） |
| :--- | :--- | :--- |
| 文件浏览与管理 | 盘符切换、目录读写、新建/重命名/复制/移动、回收站删除、`notify` 监听、历史/收藏 | 自定义扩展列、右键菜单项、搜索过滤器、容器虚拟目录展开（VFS） |
| 二进制读取 | 文件句柄会话、64-bit 分块随机读取（零 JSON 拷贝）、头部魔数嗅探、流式字节搜索 | 任意具体格式结构解析（PNG Chunk、MP4 Box、ELF、ZIP 目录等） |
| 二进制展示 | 核心只读 `Hex` 视图、只读 `Data Inspector`、可嵌入的 `mountHexSlice` 组件 | 专属交互 UI、分块字节高亮/标注（`HexAnnotator`）、媒体渲染 |
| 二进制修改 | 仅提供受 `fs:write` 权限管控与协调的 `write_range` / `atomic_write_*` 原子原语 | 通用 Hex 编辑、PNG Chunk 修改与 CRC 重算等所有编辑行为与撤销栈 |
| 插件生态 | 纯本地扫描/导入/校验/卸载、`bx-plugin://` 托管、权限拦截与错误边界 | 具体业务功能包（所有格式插件均可安装、禁用、卸载；仅 Core Hex 不可卸载） |
| 窗口与主题 | 多窗口生成、跨窗口事件广播、基础 OKLCH 亮暗主题令牌 | 通过 `themes` 贡献点覆盖语义 CSS 变量与 Hex 语法着色令牌 |

### 2.3 规划目录结构

```text
bytexplorer/
├── docs/
│   └── ARCHITECTURE.md                 # 本文档
├── src-tauri/
│   ├── capabilities/
│   │   └── default.json                # 扩展至 ["main", "win-*"] 多窗口权限
│   └── src/
│       ├── main.rs
│       ├── lib.rs                      # Builder、协议注册、状态注入、WEBVIEW2_USER_DATA_FOLDER
│       ├── state.rs                    # AppState（句柄池、写入事务池、Watcher 映射、插件索引）
│       ├── commands/
│       │   ├── fs.rs                   # 目录枚举、轻量文件管理、trash、notify
│       │   ├── binary.rs               # open/close/read_range(Response)/search/sniff
│       │   ├── write.rs                # write_range / atomic_write_* 原子写入原语
│       │   ├── plugin.rs               # 本地插件扫描、离线包安装校验、开发目录链接、卸载
│       │   └── window.rs               # 多窗口创建、聚焦、跨窗口同步广播
│       └── protocols/
│           ├── plugin_proto.rs         # bx-plugin:// 静态资产与 MIME/CSP 托管
│           └── media_proto.rs          # bx-media:// 支持 HTTP 206 Range 流式读取
├── src/
│   ├── main.tsx
│   ├── App.tsx                         # 窗口根容器与 ErrorBoundary
│   ├── core/
│   │   ├── kernel/
│   │   │   ├── registry.ts             # 八大扩展点注册表与优先级仲裁
│   │   │   ├── loader.ts               # bx-plugin:// ESM 动态加载、?v=epoch 热重载
│   │   │   ├── host-api.ts             # 受控 HostAPI 工厂与 manifest 权限断言
│   │   │   ├── write-coordinator.ts    # 写入互斥锁、二次确认桥接、外部变更冲突检测
│   │   │   ├── worker-bridge.ts        # 插件 Web Worker 通信通道与资源清理
│   │   │   └── commands.ts             # 全局命令总线与快捷键解析器
│   │   ├── vfs/
│   │   │   └── uri.ts                  # 结构化 FileUri 编解码与嵌套容器解析桥接
│   │   └── hex/
│   │       ├── hex-engine.ts           # 64KB 分页 LRU 缓存、BigInt 偏移计算、并发取消
│   │       ├── HexViewer.tsx           # 核心只读虚拟滚动 Hex 视图 + Data Inspector
│   │       └── HexSlice.tsx            # 提供给插件的局部只读迷你 Hex 切片组件
│   ├── workbench/
│   │   ├── WorkbenchLayout.tsx         # 极简两栏布局（无标签页）与拖拽分割条
│   │   ├── TopBar.tsx                  # 窗口控制、历史前进后退、面包屑、离线插件管理入口
│   │   ├── explorer/
│   │   │   ├── FileExplorer.tsx        # 左侧轻量文件管理器 + VFS 内钻 + 自定义列 + 右键菜单
│   │   │   └── FilterBar.tsx           # 实时筛选与插件过滤器集成
│   │   ├── preview/
│   │   │   ├── PreviewPane.tsx         # 互斥预览容器（Core Hex <-> 插件视图胶囊切换）
│   │   │   └── PluginMount.tsx         # 框架无关 mount() 宿主容器与故障降级边界
│   │   └── plugins/
│   │       └── PluginManagerDrawer.tsx # 本地导入、开发挂载、启停、卸载、权限展示
│   ├── sdk/
│   │   └── index.ts                    # 对外发布的插件类型定义与辅助工厂（@bytexplorer/sdk）
│   └── builtin-plugins/                # 官方随包内置但架构平权的参考插件实现
│       ├── png-inspector/
│       ├── pptx-explorer/
│       ├── media-inspector/
│       └── hex-editor/
└── package.json
```

---

## 3. 极简 Rust 原语层设计

### 3.1 文件浏览与轻量管理命令

所有路径操作均由 Rust 侧规范化校验（禁止非法空字节、遵循 OS 路径边界），支持前端 `FileExplorer` 独立运行：

| Tauri Command | 参数摘要 | 返回值 / 行为 | 说明 |
| :--- | :--- | :--- | :--- |
| `fs_list_roots` | — | `Vec<RootVolume>` | 枚举 Windows 盘符（`C:\` 等）、用户主目录、常见收藏锚点 |
| `fs_list_dir` | `path: String` | `Vec<FsEntryMeta>` | 返回名称、路径、类型、字节大小、mtime、只读/隐藏属性、可选 16B 魔数摘要 |
| `fs_stat` | `path: String` | `FsEntryMeta` | 精确获取单条目元数据（供外部变更检测比对 `mtime`/`size`） |
| `fs_mkdir` | `parent: String, name: String` | `FsEntryMeta` | 新建目录 |
| `fs_create_file` | `parent: String, name: String` | `FsEntryMeta` | 新建空白文件 |
| `fs_rename` | `path: String, new_name: String` | `FsEntryMeta` | 同目录安全重命名，禁止覆盖已有目标 |
| `fs_copy` / `fs_move` | `sources: Vec<String>, dest_dir: String, conflict: ConflictPolicy` | `OpReport` | 支持 `skip` / `rename` / `overwrite` 冲突策略，大文件带进度事件 |
| `fs_trash` | `paths: Vec<String>` | `()` | 使用 `trash` crate 移入系统回收站，不做不可逆硬删 |
| `fs_reveal_in_os` | `path: String` | `()` | 在系统资源管理器/Finder 中高亮定位文件 |
| `fs_watch_start` / `fs_watch_stop` | `window_label: String, dir: String` | `WatchId` | 基于 `notify`（带 150ms 防抖）监听当前窗口目录与已打开文件变更，推送 `fs:changed` 事件 |

### 3.2 二进制只读随机访问原语

**核心性能红线：禁止通过 JSON 数组传递大块字节**。`u8` 数组序列化为 JSON 会带来 3–4 倍体积膨胀与主线程 GC 抖动。在 Tauri v2 中，`bin_read_range` 直接返回 `tauri::ipc::Response`（底层以原始 `ArrayBuffer` / 二进制帧直传 WebView）。

```rust
#[tauri::command]
pub async fn bin_open(path: String, state: State<'_, AppState>) -> Result<BinSessionInfo, CoreError>
// 返回 { session_id: u64, size: u64, mtime_ms: u64, readonly: bool, header_magic: Vec<u8> }

#[tauri::command]
pub async fn bin_read_range(
    session_id: u64,
    offset: u64,
    length: u32, // 单次硬上限 4 MiB，防止恶意或误用一次性拉爆内存
    state: State<'_, AppState>,
) -> Result<tauri::ipc::Response, CoreError>
// 使用标准库随机位置读取（Windows: FileExt::seek_read / Unix: FileExt::read_at）
// 直接返回 tauri::ipc::Response::new(buf)
```

配套原语：

1. `bin_close(session_id)`：释放文件描述符；窗口关闭或切换文件时必须调用，同时关联窗口生命周期在窗口销毁时自动清理泄漏句柄。
2. `bin_sniff_header(path, bytes = 64)`：面向文件列表或插件路由的快速轻量魔数嗅探，无需建立完整 `BinSession`。
3. `bin_search_bytes(session_id, pattern, start_offset, max_hits, cancel_token)`：在 Rust 后台线程池中以 `1 MiB` 滑动窗口（带 `pattern.len() - 1` 重叠边界）流式检索字节序列或 UTF-8/ASCII 文本，避免将 GB 级文件搬运到前端内存搜索。

### 3.3 受 `fs:write` 管控的原子写入原语

所有写入原语**只能由宿主内核层调用**（代表已授权并经过确认的插件写入请求），前端插件无法绕过 `HostAPI` 直接发起：

1. **原地局部覆写 `bin_write_range(session_id, offset, data_base64_or_bytes, expected_mtime_ms)`**
   - 适用于等长替换（如修改局部字节值、原地更新某已知区块负载）。
   - **乐观锁保护**：写入前核对文件当前 `mtime_ms` 与 `expected_mtime_ms`；若已被外部程序修改则返回 `ERR_CONFLICT_EXTERNAL_MODIFIED`，由前端协调器交由用户决策。
2. **变长改写原子事务 `atomic_write_*`**
   - 适用于插入/删除字节、增删 PNG Chunk 并重算长度等改变文件总大小的场景：
     - `bin_atomic_begin(path, expected_mtime_ms)` -> 创建同目录隐藏临时文件 `.bytexplorer.<uuid>.tmp`，返回 `tx_id`。
     - `bin_atomic_write_chunk(tx_id, bytes)` -> 顺序流式写入新文件内容（支持从原文件按偏移切片直接拷贝未改区间：`bin_atomic_copy_from(tx_id, src_session_id, offset, length)`，避免大块未改字节往返前端 IPC）。
     - `bin_atomic_commit(tx_id, create_backup: bool)` -> `flush` + `sync_all()`；若 `create_backup` 为真则先保留 `.bak`；通过原子 `rename` 替换目标文件并触发刷新新 `mtime_ms`。
     - `bin_atomic_abort(tx_id)` -> 关闭并清理 `.tmp` 文件。

### 3.4 本地插件包管理原语与自定义协议

#### 3.4.1 离线插件存储与包管理命令

插件目录统一分为两类（纯本地离线）：
- **已安装插件目录**：`<appDataDir>/plugins/<plugin-id>/`
- **开发链接索引**：`<appDataDir>/dev-links.json`（记录用户挂载的本地开发文件夹绝对路径，实现免打包实时调试）

核心命令：
- `plugin_scan_all()`：扫描内置插件资源目录、`<appDataDir>/plugins/` 与 `dev-links.json`，读取每个插件的 `manifest.json`，校验格式版本、入口文件存在性与权限声明，返回结构化插件清单。
- `plugin_install_archive(archive_path: String)`：导入本地 `.bxplugin` 或 `.zip` 压缩包：
  1. 校验归档根目录（或唯一顶层目录）存在合法 `manifest.json`。
  2. **Zip Slip 与符号链接安全拦截**：逐条校验归档 Entry 规范化路径不得包含 `..`、不得指向目录外部、拒绝任何符号链接（Symlink）条目。
  3. 校验无同名高版本冲突（若覆盖更新需返回覆盖确认标识）后解压至临时目录并原子移动至 `<appDataDir>/plugins/<plugin-id>/`。
- `plugin_link_dev(dir_path: String)` / `plugin_unlink_dev(plugin_id: String)`：挂载或移除本地开发目录。
- `plugin_set_enabled(plugin_id: String, enabled: bool)`：持久化启停状态至 `<appDataDir>/plugins-state.json`。
- `plugin_uninstall(plugin_id: String)`：拒绝卸载内置不可移除基线组件（如有），清理磁盘插件目录或移除开发链接。

#### 3.4.2 双自定义协议设计

1. **`bx-plugin://<plugin-id>/<rel-path>`（受控静态资产协议）**
   - 仅从已注册且处于 `enabled` 状态的插件根目录解析路径，严格 `canonicalize` 后验证前缀仍在插件目录内（防路径穿越）。
   - 根据扩展名准确返回 `application/javascript; charset=utf-8`（`.js`/`.mjs`）、`application/wasm`（`.wasm`）、`text/css`（`.css`）、`application/json` 等标准 MIME，支持同域 `import()` 与 `new Worker()` 加载插件资产。
   - **安全约束**：禁止协议返回外部路径文件，配合 Tauri CSP 仅允许脚本从 `'self'` 与 `bx-plugin:` 加载，禁止插件动态注入远程 CDN 脚本。
2. **`bx-media://localhost/<encoded-session-or-token>`（HTTP Range 206 流式媒体协议）**
   - 解决音视频等大文件在 `<video>` / `<audio>` 原生播放时既不能全量读入内存、又不能使用无 Range 控制的不安全静态路径问题。
   - Rust 侧解析请求头 `Range: bytes=start-end`，通过已授权的 `session_id` 或临时签名令牌从真实文件（或后续扩展的流切片）按需读取对应区间，返回 `206 Partial Content`、`Content-Range`、`Accept-Ranges: bytes` 与正确 `Content-Type`。

### 3.5 Tauri v2 多窗口多开与 Capability 同步

1. **窗口命名与生成策略**
   - 主窗口标识固定为 `main`；用户点击「新建窗口」或右键文件/文件夹「在新窗口打开」时，Rust 命令 `win_create(initial_path?: String, initial_file?: FileUri)` 创建标签为 `win-<nanoid>` 的新 `WebviewWindow`，并通过 URL query 参数或初始状态命令注入目标目录/文件。
   - 复用 [src-tauri/src/lib.rs](file:///d:/workspace/WildPlayground/bytexplorer/src-tauri/src/lib.rs) 中现有的 Windows Debug `WEBVIEW2_USER_DATA_FOLDER` 配置逻辑，保证多窗口共享同一个 WebView2 用户数据目录及 `bx-plugin://` / `localStorage` 配置。
2. **Capabilities 权限同步**
   - 现有 [src-tauri/capabilities/default.json](file:///d:/workspace/WildPlayground/bytexplorer/src-tauri/capabilities/default.json) 仅绑定 `"windows": ["main"]`。正式落地时必须扩展为：
     ```json
     "windows": ["main", "win-*"]
     ```
     以确保通过多开新建的所有 `win-*` 窗口拥有完全一致的 Tauri 命令与基础窗口控制权限。
3. **跨窗口状态同步事件**
   - 当任一窗口执行「安装 / 启用 / 禁用 / 卸载插件」或「修改收藏夹 / 主题」时，Rust 通过 `app.emit("kernel:plugins-changed", payload)` 或 `kernel:settings-changed` 向**所有活跃窗口**广播；各窗口微内核即时热同步扩展表，无需手动刷新其他已开窗口。

---

## 4. 前端微内核与全扩展插件体系

### 4.1 `manifest.json` 规范与懒激活机制

每个插件根目录必须包含一份静态可审计的 `manifest.json`，用于未加载代码前完成匹配调度、UI 展示与权限审查：

```json
{
  "$schema": "https://bytexplorer.local/schemas/plugin-manifest.v1.json",
  "id": "com.bytexplorer.png-inspector",
  "name": "PNG Chunk Inspector",
  "version": "1.0.0",
  "apiVersion": "1.0",
  "description": "Inspect PNG signature, chunks, CRC32 and edit chunk metadata",
  "entry": "dist/index.js",
  "permissions": ["fs:read", "fs:write", "ui:preview", "ui:explorer", "worker"],
  "activationEvents": [
    "onFileFormat:png",
    "onCommand:png.repack"
  ],
  "contributes": {
    "previewers": [
      {
        "id": "png-chunks",
        "label": "PNG 结构",
        "icon": "image",
        "priority": 100,
        "match": {
          "extensions": [".png"],
          "magic": [{ "offset": 0, "hex": "89504E470D0A1A0A" }]
        }
      }
    ],
    "hexAnnotators": [
      {
        "id": "png-hex-ranges",
        "match": { "extensions": [".png"], "magic": [{ "offset": 0, "hex": "89504E470D0A1A0A" }] }
      }
    ],
    "explorerColumns": [
      { "id": "png-dimensions", "label": "尺寸", "width": 96, "align": "right" }
    ],
    "contextMenus": [
      { "command": "png.stripMetadata", "title": "清除非关键 PNG 辅助块", "when": "resourceExt == .png" }
    ],
    "commands": [
      { "id": "png.stripMetadata", "title": "清除非关键 PNG 辅助块" }
    ]
  }
}
```

**懒激活（Lazy Activation）规则**：
- 应用启动扫描全部 `manifest.json`，**只注册静态路由索引，不执行插件 JS 代码**（除声明 `onStartup` 的主题/全局列插件外）。
- 仅当用户选中匹配的文件、展开对应 VFS 容器、触发相关命令或启用对应列时，加载器才动态 `import('bx-plugin://<id>/<entry>?v=<epoch>')` 并调用 `activate(ctx)`，确保内核启动耗时极低。

### 4.2 统一结构化路径模型：`FileUri`

为了既支持真实磁盘路径，又支持在多层容器内钻（例如 `D:\demo\slides.pptx` 内部的 `ppt/media/image1.png`，甚至嵌套压缩包），并避免当真实文件名本身包含 `!` 时发生歧义，系统全程使用**结构化 `FileUri`**：

```ts
export interface FileUri {
  /** 协议根类型：本地文件或虚拟容器内条目 */
  scheme: 'file' | 'vfs';
  /** 物理文件的规范绝对路径（所有 VFS 最终都锚定到一个物理宿主文件） */
  physicalPath: string;
  /** 容器层级链：例如 [{ providerId: 'zip-vfs', innerPath: 'ppt/media/image1.png' }] */
  containerChain: Array<{
    providerId: string;
    innerPath: string;
  }>;
}
```

- 仅在面包屑展示或日志可读化时格式化为展示文本，逻辑定位、缓存 Key、权限判断全部基于序列化后的规范 `FileUri`（禁止基于裸字符串 `split('!')` 拆解路径）。

### 4.3 核心 TypeScript SDK 接口定义

```ts
export interface Disposable {
  dispose(): void;
}

export interface ByteXplorerPlugin {
  activate(ctx: PluginContext): Promise<void> | void;
  deactivate?(): Promise<void> | void;
}

export interface PluginContext {
  readonly pluginId: string;
  readonly manifest: PluginManifest;
  /** 受权限门控的宿主 API，未声明权限的方法在调用时直接拒绝并记录审计日志 */
  readonly host: HostAPI;
  /** 插件卸载或禁用时自动按逆序调用所有已注册 Disposable */
  readonly subscriptions: {
    add(d: Disposable): void;
  };
  /** 统一贡献点注册入口 */
  readonly contributes: {
    registerPreviewer(def: PreviewerContribution): Disposable;
    registerHexAnnotator(def: HexAnnotatorContribution): Disposable;
    registerVfsProvider(def: VfsProviderContribution): Disposable;
    registerExplorerColumn(def: ExplorerColumnContribution): Disposable;
    registerContextMenu(def: ContextMenuContribution): Disposable;
    registerCommand(id: string, handler: CommandHandler): Disposable;
    registerKeybinding(def: KeybindingContribution): Disposable;
    registerFilter(def: FilterContribution): Disposable;
    registerTheme(def: ThemeContribution): Disposable;
  };
}
```

### 4.4 八大扩展点详细契约

1. **`previewers`（预览视图扩展点）**
   ```ts
   export interface PreviewerContribution {
     id: string;
     label: string;        // 顶栏胶囊简短标签
     icon?: string;        // Lucide 图标名或 SVG data
     priority: number;     // 命中多个预览器时排序（核心 Hex 固定为 0 兜底）
     canPreview(target: FileProbe): boolean | Promise<boolean>;
     mount(container: HTMLElement, session: PreviewSession): Disposable | Promise<Disposable>;
   }
   ```
   - `PreviewSession` 向插件提供当前 `FileUri`、只读二进制读取句柄 `ReadableByteSource`、可选写协调入口（若具备 `fs:write`）、以及宿主 `uiKit.mountHexSlice(el, opts)`。
   - 当用户切换文件或切换回 `Hex` 胶囊时，宿主立刻调用返回的 `Disposable.dispose()`，彻底销毁插件 DOM 与临时状态。

2. **`hexAnnotators`（Hex 字节标注与解析扩展点）**
   ```ts
   export interface HexAnnotatorContribution {
     id: string;
     canAnnotate(target: FileProbe): boolean;
     /** 仅请求当前视口/邻近范围或轻量索引，返回着色区间与语义标签 */
     annotate(source: ReadableByteSource, range: ByteRange): Promise<HexAnnotation[]>;
   }
   export interface HexAnnotation {
     start: bigint;
     end: bigint;          // 半开区间 [start, end)
     label: string;        // 例："IHDR Chunk (13B)"
     colorToken: string;   // 语义色槽位（如 'accent-1'..'accent-6' 或 oklch）
     fields?: Array<{ name: string; value: string; offset: bigint; length: number }>;
   }
   ```
   - 核心只读 Hex 视图叠加渲染这些区间背景与悬停 Inspector 字段，不修改核心字节。

3. **`vfsProviders`（虚拟容器文件系统扩展点）**
   ```ts
   export interface VfsProviderContribution {
     id: string;
     canMount(target: FileProbe): boolean;
     listDirectory(uri: FileUri): Promise<VfsEntry[]>;
     /** 返回可读字节源（例如从 ZIP 中流式解压单个 Entry 到内存/临时流供预览或 Hex 查看） */
     openByteSource(uri: FileUri): Promise<ReadableByteSource>;
   }
   ```
   - 支持嵌套挂载：例如 `.pptx` 触发 `zip-vfs`，用户在左侧点击 `ppt/media/image1.png` 时，右侧预览器收到带有 `vfs` 流来源的 `ReadableByteSource`，既可用核心 `Hex` 查看解压后的原始字节，也可无缝命中 `png-inspector` 预览其 PNG 区块。

4. **`explorerColumns`（文件列表自定义列）**
   - 注册列定义及异步批量估值器 `resolveCell(entries: FileProbe[]) => Promise<Record<string, CellValue>>`，由浏览器按可视区域虚拟滚动节流请求，避免遍历大目录时阻塞。

5. **`contextMenus`（上下文菜单）**
   - 基于声明式 `when` 条件表达式（如 `isDir`, `isVfsEntry`, `resourceExt in [.png, .jpg]`, `selectionCount == 1`）控制可见性，点击后派发 `command` ID。

6. **`commands` & `keybindings`（命令与快捷键）**
   - 所有跨模块动作（打开某插件视图、新建窗口、导出区块、触发编辑保存）统一走命令 ID，支持冲突检测与上下文作用域（`explorerFocus` / `previewFocus`）。

7. **`filters`（搜索与筛选器）**
   - 插件可向左侧筛选栏贡献快捷语义过滤器（如「仅图片」「损坏的 CRC」「含音频轨」），支持输入 `ext:png` 或 `@pluginFilter` 令牌过滤当前目录视图。

8. **`themes`（外观与着色主题）**
   - 通过注入受限 OKLCH CSS 变量映射表覆写 [src/index.css](file:///d:/workspace/WildPlayground/bytexplorer/src/index.css) 定义的 `--background`、`--foreground`、`--accent`、`--border` 及 Hex 语义令牌（偏移列色、ASCII 列色、标注高亮槽位），保证 `forced-colors` 下由系统媒体查询接管覆盖。

### 4.5 受控 `HostAPI` 权限矩阵与写入协调

插件绝不允许直接访问 `window.__TAURI_INTERNALS__` 或调用裸 `invoke`。`HostAPIFactory` 根据插件 `manifest.permissions` 裁剪并生成专属 `host` 实例：

| 权限标识 | 允许的能力 | 安全/交互约束 |
| :--- | :--- | :--- |
| `fs:read` | `host.fs.openReadSession(uri)`、`host.fs.stat(uri)`、`host.fs.sniff(uri)` | 仅限当前工作台已浏览或用户明确打开的上下文；`readRange` 继承 4 MiB 单次上限 |
| `fs:write` | `host.fs.requestWriteRange(...)`、`host.fs.requestAtomicWrite(...)` | **强制经过 `WriteCoordinator`**：对同文件写入加互斥锁、校验 `expectedMtimeMs`、首次写入或高风险操作触发宿主统一确认弹层（显示写入插件名、目标路径与改动摘要） |
| `vfs:provide` | 注册 `vfsProvider` | 限制单次解压输出上限防 Zip Bomb（默认阈值可配置并流式中断） |
| `ui:preview` | 访问 `host.ui.mountHexSlice(...)`、`host.ui.showToast(...)` | 禁止插件操作宿主容器外部 DOM |
| `ui:explorer` | 注册自定义列、过滤器、读写当前选中项上下文 | 禁止直接触发无确认的文件删除/移动操作 |
| `ui:command` | 注册/执行命令、绑定快捷键 | 禁止覆盖系统级不可重映射保留快捷键（如关闭窗口、强行卸载） |
| `ui:theme` | 注册/激活主题令牌 | 仅允许白名单 CSS Custom Properties，过滤 `url()` 等不安全 CSS 值 |
| `worker` | `host.workers.create(relScriptPath)` | Worker 脚本路径强制通过 `bx-plugin://<id>/...` 校验，卸载插件时自动 `terminate()` |
| `media:stream` | `host.media.getStreamUrl(uri)` | 为插件提供带一次性签名凭证的 `bx-media://localhost/<token>` URL |

### 4.6 Host UI Kit 与框架无关挂载协议

插件完全不强绑定 React 版本，开发者可用原生 DOM、Preact、Svelte、Solid 或自带隔离 React 编写插件 UI，只需实现 `mount(container, session)` 并在返回的 `Disposable` 中清理节点与事件。

**宿主内置提供给插件的核心复用组件**：
- **`host.ui.mountHexSlice(targetEl, options)`**：在任意 DOM 容器内挂载一个轻量、只读的「局部 Hex 切片视图」（例如 PNG 插件在每个 Chunk 卡片内直接嵌入该 Chunk 头尾及载荷的字节十六进制对照，支持固定起始偏移展示、局部字段颜色标记、点击字节回调与内部独立虚拟滚动）。
- **`host.ui.tokens`**：暴露当前主题 CSS 变量名与只读观测器（`onThemeChange`），使插件界面与宿主亮暗模式完全融合。

### 4.7 Web Worker 解析通道与运行时热插拔

```mermaid
sequenceDiagram
    participant User as 用户 / 插件管理器
    participant Kernel as 前端微内核 (Loader & Registry)
    participant Rust as Rust 插件管理器
    participant Proto as bx-plugin:// 协议
    participant Worker as 插件 Web Worker

    User->>Kernel: 选择文件 / 触发热重载或安装
    alt 新安装 .bxplugin
        Kernel->>Rust: plugin_install_archive(path)
        Rust-->>Kernel: 校验并原子解压完成, 返回 Manifest
    end
    Kernel->>Kernel: 若该插件已激活: 调用旧 subscriptions.dispose() + terminate Workers
    Kernel->>Proto: import("bx-plugin://id/entry.js?v=" + epoch)
    Proto-->>Kernel: 返回 ESM 模块 (带最新 epoch 破除浏览器缓存)
    Kernel->>Kernel: 创建权限受控 HostAPI, 执行 plugin.activate(ctx)
    Kernel->>Worker: 若请求解析: host.workers.create("worker.js?v=" + epoch)
    Worker-->>Kernel: 返回解析结果 (结构树 / Chunk 索引 / HexAnnotation[])
    Note over Kernel: 若插件运行时抛出未捕获异常 -> ErrorBoundary 捕获并隔离报错, 提供禁用插件按钮, 绝不崩溃宿主或默认 Hex 视图
```

**运行时热插拔关键机制**：
1. **破除 ESM 模块缓存**：浏览器/WebView2 会按 URL 永久缓存 `import()` 过的 ESM 模块。每次热重载、更新或重新启用同一插件时，内核为该插件递增单调版本号 `epoch`，加载 URL 统一附带 `?v=<epoch>`。
2. **完全资源回收**：插件卸载或禁用时，`PluginContext` 遍历释放所有 `Disposable`（移除预览器、列、菜单、命令、快捷键、主题），销毁全部关联 `Worker`，并将相关正在展示该插件视图的窗口自动回退至核心 `Hex` 视图。
3. **故障隔离**：每个插件挂载容器外包裹独立 `PluginErrorBoundary` 并监听插件异步回调与 Worker `onerror`；单插件崩溃仅在右侧预览区显示简洁错误状态与「切换回 Hex / 禁用此插件」动作，左侧文件浏览与核心只读 Hex 保持 100% 可用。

---

## 5. 工作台 UI/UX、交互与多窗口规范

### 5.1 极简两栏布局与工作区示意

遵循 `bytexplorer/AGENTS.md`：无繁琐菜单栏、无冗余说明文字、**无窗口内标签页**。每个窗口严格保持高密度两栏结构：

```text
+------------------------------------------------------------------------------+
| [<] [>]  D:\assets \ demo.pptx > ppt > media > image1.png    [过滤...] [窗口+] [插件] |
+-------------------------------+----------------------------------------------+
| 文件浏览区 (可拖拽调宽)          | 预览区顶栏: [ Hex ] [ PNG 结构 ]   [14.2 KB]   |
| ----------------------------- | -------------------------------------------- |
| 收藏: 桌面 / 下载 / D:\        | +------------------------------------------+ |
| [新建] [返回上级]              | |  (互斥渲染区: 默认只读 Hex 或当前选中插件视图) | |
|                               | |                                          | |
| 名称          大小    [扩展列] | |  例如选择 PNG 结构时:                     | |
| > slides.pptx 2.4MB   12页    | |  [v] IHDR  0x00000008  13B   CRC: OK       | |
|   cover.png   142KB   1920x.. | |      Width: 1920  Height: 1080  RGBA     | |
|   clip.mp4    1.8GB   04:12   | |      +--------------------------------+  | |
|                               | |      | 00000008: 00 00 00 0D 49 48 44 |  | |
|                               | |      | (宿主 mountHexSlice 局部渲染)   |  | |
|                               | |      +--------------------------------+  | |
|                               | |  [>] IDAT  0x00000025  141KB CRC: OK      | |
|                               | |  [>] IEND  0x00023810  0B    CRC: OK      | |
+-------------------------------+----------------------------------------------+
```

### 5.2 左侧轻量文件管理器交互规范

1. **快捷导航**：顶栏集成历史前进/后退、可编辑/可点击混合面包屑（含 VFS 容器内钻层级高亮图标区分物理路径与容器路径）、收藏锚点快捷切换。
2. **轻量文件运维**：支持选中单/多条目进行新建文件/文件夹、`F2` 重命名、`Ctrl+C / Ctrl+X / Ctrl+V` 复制移动、`Delete` 移入回收站，以及右键上下文菜单（内置动作 + 插件扩展动作 + 「在系统管理器中定位」+「在新窗口打开」）。
3. **实时监听同步**：Rust `notify` 事件触发当前目录列表局部无闪烁更新；若当前正在预览的文件被外部修改，预览区顶栏亮起简洁的状态徽标提示「文件已变更 · 点击刷新」。
4. **虚拟滚动列表**：支持大目录万级文件流畅滚动，仅对当前可视区行向插件 `explorerColumn` 批量拉取自定义列数据。

### 5.3 右侧互斥预览区规范

1. **互斥胶囊切换**：顶栏右侧仅列出当前文件命中的所有可用视图：`[ Hex ]`（核心只读兜底，始终存在且排在可回退位置）与命中插件的视图胶囊（如 `[ PNG 结构 ]`、`[ Hex 编辑 ]`）。点击即互斥切换，默认进入最高优先级插件视图（未命中任何格式插件时自动展示核心 `Hex`），同时支持用户记忆偏好（例如设为始终默认以 Hex 打开）。
2. **原生二进制渲染边界**：核心 `Hex` 与插件视图严格互斥，不在核心中内置分屏联动；插件需要局部展示字节时，直接调用 `host.ui.mountHexSlice(...)` 嵌入按需切片。

### 5.4 纯本地离线插件管理抽屉

点击顶栏 `[插件]` 图标打开侧滑抽屉，严格克制文字密度：
- **顶部动作栏**：`导入本地包 (.bxplugin / .zip)`、`挂载开发目录`、`重新扫描`。
- **插件列表卡片**：每行仅显示「图标 + 插件名称 + 版本 + 来源标记（内置 / 本地安装 / 开发链接）+ 权限图标徽标 + 启用开关 + 重载(开发态) / 卸载(垃圾桶)」。
- 核心只读 Hex 作为内核底座不出现在可卸载列表中，确保系统在卸载所有插件后依然是一个完整可用的「文件浏览器 + Hex 查看器」。

### 5.5 无障碍与现代 Web 能力规范

- **键盘全流程**：`Tab` 在面包屑、文件列表、预览区胶囊、预览内容之间有序流转；文件列表支持上下键选行、Enter 进入文件夹/容器或聚焦预览、Backspace 返回上级；所有交互元素提供高对比 `:focus-visible` 焦点环。
- **语义与状态播报**：文件切换、插件加载失败、写入保存完成与目录更新通过 `role="status"` / `aria-live="polite"` 轻量播报；胶囊开关使用 `role="tablist"` / `aria-selected`。
- **样式自适应**：遵循 `color-scheme: light dark`，在 `@media (prefers-reduced-motion: reduce)` 下关闭抽屉与折叠过渡动画，在 `@media (forced-colors: active)` 下确保高亮边框与选中行使用系统语义色。

---

## 6. 核心只读 Hex 引擎与大文件性能策略

核心只读 Hex 引擎是整套系统的兜底基石，必须保证面对 **GB 级甚至数十 GB 文件** 时内存恒定、首屏毫秒级响应。

### 6.1 64-bit Offset 精度处理

JavaScript `number` 仅在 $2^{53} - 1$ 范围内精确，虽然 9 PB 以内通常安全，但统一架构规范规定：**所有字节偏移量与长度区间在内核和 SDK 中均使用 `bigint` 表示**（`Offset = bigint`），确保面向极端稀疏文件、磁盘镜像或底层协议与 Rust `u64` 无缝对齐。

### 6.2 分页调度与 64KB LRU 缓存

- **固定行高虚拟滚动**：每行固定展示 `16 字节`（可切换 `8 / 16 / 32` 列），行高固定（例如 `22px`）。由于 JS/DOM 滚动容器存在物理最大像素高度限制（Chromium/WebView2 约在 `16M–33M px` 之间，直接撑开数亿行会截断），当文件总行数超出安全像素上限时，采用**虚拟滚动映射比例缩放 + 自定义精细滚动条**实现任意大文件无级定位。
- **64KB 对齐页读取**：将文件逻辑切分为 `65536 B (64 KiB)` 对齐页，前端维护固定容量（例如最多 `128 页 = 8 MiB`）的 LRU 缓存池。
- **并发防抖与请求取消**：用户快速拖动滚动条时，仅对静止或最近视口窗口发起 `bin_read_range`，旧视口的未完成读取标记取消并丢弃响应，杜绝 IPC 队列阻塞。

### 6.3 只读 Data Inspector 与插件 Annotator 叠层

1. **内置只读 Data Inspector**：选中 Hex 视图中某字节起点的光标时，右下角或紧凑折叠条实时按当前光标后 `1..8 字节` 本地零成本解码 `Int8/UInt8`、`Int16/UInt16`、`Int32/UInt32`、`Int64/UInt64`、`Float32/Float64`、`UTF-8` 与二进制 bit 位（支持大端 `BE` / 小端 `LE` 一键切换）。
2. **插件 `HexAnnotator` 叠层**：当文件命中已注册 `HexAnnotator` 时，核心仅传入当前可视范围 `[viewStart, viewEnd)` 向插件异步请求标注区间，把返回的色彩令牌渲染为字节与 ASCII 列的半透明底色与下划线提示，光标悬停时显示语义标签（如 `IDAT Payload`）。

---

## 7. 四大典型插件端到端架构推演

以下通过四个代表性场景验证「极简核心 + 全扩展插件」设计的完备性与边界清晰度：

### 7.1 PNG 格式解析与可选编辑插件（`png-inspector`）

- **激活与匹配**：`manifest.json` 声明 `magic: 89504E470D0A1A0A` 与 `.png`。选中任意 PNG 文件（包括 VFS 容器内部的 PNG）时懒激活。
- **零全量读扫描**：插件在 Web Worker 中仅按 Chunk 结构头（`4B Length + 4B Type`）**跳跃式 `readRange`** 扫描完整 Chunk 索引表（通常几十次 8 字节读取即可完成几百 MB PNG 的目录建树，绝不将整张 `IDAT` 一次读入内存）。
- **结构预览 + 局部切片复用**：
  - 预览区上方展示图像缩略预览与基础参数（宽高、位深、色彩类型、总 Chunk 数）。
  - 下方以可折叠列表依次展示 `IHDR`、`tEXt`、`IDAT`、`IEND` 等每个 Chunk 的类型、偏移、长度与异步校验的 CRC32 状态（绿色校验通过 / 红色损坏告警）。
  - 展开任意 Chunk 时，调用核心 `host.ui.mountHexSlice(el, { source, offset, length, highlights })`，直接复用宿主迷你 Hex 组件标出 `[0..3] Length`（高亮色1）、`[4..7] ChunkType`（高亮色2）、`[8..end-4] Data`、`[end-4..end] CRC32`，实现「每个区块独立二进制视图」。
- **可选修改能力（验证修改能力下沉插件）**：若用户启用该插件内置的「编辑 Chunk / 剥离辅助块」功能，插件调用自身 Worker 计算新 CRC32，再申请 `host.fs.requestAtomicWrite(...)`（触发宿主确认与 `expectedMtimeMs` 校验），通过临时文件原子替换落盘。

### 7.2 PPTX / OOXML 容器插件（`pptx-explorer`）

- **多扩展点协同**：同时注册 `vfsProvider`、`previewer` 与 `explorerColumn`。
- **VFS 容器内钻**：识别 ZIP 魔数 `504B0304` 且核心目录包含 `[Content_Types].xml` 与 `ppt/presentation.xml` 时激活 `vfsProvider`。用户在左侧文件管理器双击 `deck.pptx`，左侧平滑展开虚拟目录树：
  - `deck.pptx > ppt > slides > slide1.xml`
  - `deck.pptx > ppt > media > image1.png`
- **跨插件无缝联动**：当用户在容器内点击 `image1.png` 时，`pptx-explorer` 的 `openByteSource` 返回解压后的字节流；右侧立即按该流自动匹配并激活 `png-inspector`，无需解压缩到磁盘即可直接审查 PPTX 内部某张图片的 PNG 二进制 Chunk，也可切回 `Hex` 查看原始解压字节。
- **专属预览与自定义列**：选中 `deck.pptx` 本身时，右侧 `previewer` 解析 `presentation.xml` 与关系表，展示幻灯片缩略大纲、母版/媒体资源清单与快速跳转链接；同时 `explorerColumn` 在左侧目录中为 `.pptx` 行异步回填「总页数」。

### 7.3 音视频容器分析与流式播放插件（`media-inspector`）

- **大文件跳读解析**：针对 GB 级 `.mp4` / `.mkv` / `.wav` / `.mp3`，在 Web Worker 中仅读取原子盒头（如 MP4 的 `ftyp`、`moov`、`mdat` Box 头部 `8B/16B`、`RIFF` Chunk 头、`ID3v2` 帧头），直接跳过动辄数 GB 的 `mdat` 载荷区，毫秒级构建完整容器 Box 树。
- **流式播放不爆内存**：通过 `host.media.getStreamUrl(uri)` 获取带鉴权令牌的 `bx-media://localhost/<token>` 地址，直接喂给原生 `<video>` / `<audio>` 控件播放（由 Rust `media_proto` 响应 HTTP 206 Range 切片拖动进度条）。
- **结构切片检查**：点击树中的 `ftyp`、`mvhd` 或 `avcC` 节点，同样调用 `host.ui.mountHexSlice(...)` 直观检查编码参数字节与偏移布局。

### 7.4 通用 Hex 编辑插件（`hex-editor`）

- **验证「编辑在插件，核心保只读」原则**：作为独立可安装/卸载的普通插件存在，声明 `"fs:write"`、`"ui:preview"`、`"ui:command"` 权限，以低优先级（如 `priority: 1`）通配所有物理文件，用户平时无需加载它，仅在需要手动改字节时切到顶栏 `[ Hex 编辑 ]` 胶囊激活。
- **底层 Piece Table / Patch Overlay**：在插件内部维护增量编辑区与 Undo/Redo 历史栈，读取未修改区间仍复用 `host.fs.openReadSession`；仅在显示和保存时合并 Patch。
- **智能选择写回策略**：
  - 若文件总字节长度未变化（仅就地覆写少数几处字节）：只向 `host.fs.requestWriteRange` 提交脏块偏移和字节，秒级完成 GB 级文件局部修改。
  - 若包含插入/删除字节（总长度改变）：向 `host.fs.requestAtomicWrite` 提交分段拷贝指令（未改大区间通过 `copy_from` 在 Rust 内部流式直拷，修改点写入新字节），安全原子替换目标文件。

---

## 8. 关键工程风险、边界条件与分阶段实施路线图

### 8.1 关键工程风险与缓解策略

| 风险 / 边界条件 | 潜在故障现象 | 架构级缓解对策 |
| :--- | :--- | :--- |
| **IPC 大字节序列化瓶颈** | 通过 JSON 返回 `Vec<u8>` 导致十倍传输膨胀与卡顿 | `bin_read_range` 强制使用 Tauri v2 `tauri::ipc::Response` 返回原始字节；前端按 `Uint8Array` 零拷贝视图解析 |
| **Tauri 多窗口 Capability 遗漏** | 主窗口正常，多开 `win-*` 窗口调用文件/插件命令报权限拒绝 | 更新 `src-tauri/capabilities/default.json` 为 `["main", "win-*"]`，并在新建窗口集成测试中强制覆盖 |
| **ESM 热重载浏览器缓存** | 卸载重装或开发重载插件后，旧版代码仍在生效 | 加载与 Worker URL 强制拼接单调递增查询参数 `?v=<epoch>`，保证每次重载构造独立模块图 |
| **64-bit 偏移与 DOM 高度限制** | 大文件 `number` 溢出或 CSS `height` 超限导致滚动条跳变 | 偏移量全链路强制 `bigint`；虚拟滚动超过 `10_000_000 px` 时启用比例映射虚拟滚动层 |
| **离线压缩包安全漏洞** | 恶意 `.bxplugin` 触发 Zip Slip 路径穿越或解压炸弹 | 安装器严格校验归档路径规范化、拒绝 Symlink、限制解压总配额；VFS 解压流设置字节读取上限 |
| **路径中含特殊符号与多级 VFS** | 物理路径本身含 `!` 或 `#` 导致字符串解析错乱 | 禁止裸字符串拼接路径，全链路使用结构化 `FileUri`（`scheme + physicalPath + containerChain`） |
| **外部程序并发修改或文件锁** | 文件在浏览器打开期间被外部工具改写，直接覆写会损坏数据 | 每次写回必须携带 `expectedMtimeMs` 乐观锁校验；`notify` 监听变更为用户提供明确刷新/冲突提示 |
| **Windows WebView2 多窗口锁目录** | 多开或调试启动出现权限/锁冲突 | 保持 `src-tauri/src/lib.rs` 中统一的 `WEBVIEW2_USER_DATA_FOLDER` 初始化逻辑并在多窗口下共用实例 |

### 8.2 分阶段实施路线图

| 阶段 | 目标与范围 | 关键产出 | 核心验收标准 |
| :--- | :--- | :--- | :--- |
| **M1：极简内核与两栏骨架** | 搭建 Rust FS/只读二进制原语、核心只读 Hex 引擎、两栏基础工作台与多窗口能力 | `commands/fs.rs`、`commands/binary.rs`、`commands/window.rs`；`HexViewer`、`FileExplorer`、`WorkbenchLayout`、`capabilities/default.json` 扩展 | 1) 秒开 >2GB 大文件进行只读 Hex 滚屏与跳转，内存稳定；<br>2) 左侧支持浏览/搜索/新建/重命名/回收站；<br>3) 支持新开独立 `win-*` 窗口独立工作。 |
| **M2：插件微内核与离线管理** | 完成 `bx-plugin://` 协议、离线包安装/链接/卸载、八大扩展点注册表、受控 `HostAPI`、`mountHexSlice` 与 `PluginManagerDrawer` | `protocols/plugin_proto.rs`、`commands/plugin.rs`；`kernel/*`、`sdk/index.ts`、`HexSlice.tsx` | 1) 导入本地 `.bxplugin` 免重启热生效，卸载后贡献点与 Worker 100% 清理；<br>2) 越权调用 `HostAPI` 被拦截；<br>3) 插件抛错由 ErrorBoundary 兜底不崩宿主。 |
| **M3：结构化与容器插件落地** | 交付首批标杆插件：`png-inspector`（含 `mountHexSlice`）与 `pptx-explorer`（含 `vfsProvider` 与跨插件预览） | `builtin-plugins/png-inspector`、`builtin-plugins/pptx-explorer` | 1) 选中 PNG 展示独立 Chunk 列表与各自字节切片，大 PNG 秒级完成扫描；<br>2) 左侧内钻 `.pptx` 后点击内部图片直接命中 PNG 插件；<br>3) 卸载任一插件后自动平滑退回核心 `Hex`。 |
| **M4：流式媒体与插件级写入** | 落地 `bx-media://` HTTP 206 协议、`fs:write` 写入协调器与原子写原语，交付 `media-inspector` 与 `hex-editor` 插件 | `protocols/media_proto.rs`、`commands/write.rs`、`write-coordinator.ts`；`media-inspector`、`hex-editor` | 1) 数 GB 视频通过 `bx-media://` 秒开拖动；<br>2) 通过 `hex-editor` 或 `png-inspector` 修改字节触发安全确认与原子落盘，外部修改冲突可正确拦截。 |
| **M5：主题扩展、无障碍与打磨** | 完善 `themes` 扩展点、快捷键冲突管理、完整 ARIA/键盘导航、`forced-colors` 与 `prefers-reduced-motion` 自适应验证 | 主题示例插件、键盘焦点闭环、各端打包与安全审计 | 1) 全键盘可操作文件浏览与预览切换；<br>2) 插件自定义 OKLCH 主题可跨窗口同步；<br>3) 完成 Zip Slip、路径穿越与大文件压力回归测试。 |
