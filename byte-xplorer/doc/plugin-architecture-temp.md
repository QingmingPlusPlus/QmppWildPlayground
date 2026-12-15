# 预览插件化实现思路（临时草案）

> **状态**：临时技术思路文档（待后续确认细节后定稿）  
> **目标**：参考 `doc/prototype/` 原型，将不同文件类型的预览视图（界面显示与交互逻辑）抽离为独立插件；应用启动时自动扫描并加载指定文件夹下的所有插件，并在 `dev` 开发环境与 `build` 打包后保持一致的加载行为。  
> **技术栈**：Tauri v2 + Vite 8 + React 19 + TypeScript

---

## 1. 整体架构选型

由于需要在**应用启动时从磁盘文件夹动态发现并加载插件**（打包后也支持增删/更新插件），不能依赖 Vite 构建期静态展开（如 `import.meta.glob`）。

推荐采用 **Rust 扫描目录 + Tauri 自定义 URI 协议 + 前端原生 ESM 动态 `import()`** 的运行时加载方案：

```text
应用启动
  │
  ├─ Rust 后端
  │   ├─ 1. 扫描内置插件目录 + 用户插件目录
  │   ├─ 2. 解析各插件 manifest.json，建立内存注册表 (PluginId -> PathBuf)
  │   └─ 3. 注册自定义协议 bxplugin:// 伺服插件目录静态文件（JS / CSS / WASM 等）
  │
  └─ 前端 WebView (React)
      ├─ 1. invoke("list_plugins") 获取所有插件的元数据与入口 URL
      ├─ 2. 选中文件时按 extensions / magicHex / priority 匹配可用 Viewer Tabs
      └─ 3. 激活 Tab 时通过 import(/* @vite-ignore */ entryUrl) 按需加载并挂载 UI
```

**相比 `Blob URL` 的优势**：自定义协议天然支持插件内部的相对路径 `import`、代码分包、CSS、图片及 WASM 解码器，且便于在 Rust 层统一控制 MIME Type、CORS 与目录访问安全边界。

---

## 2. 插件目录结构与协议契约

### 2.1 单个插件产物结构

每个插件位于插件根目录下的独立子目录中：

```text
plugins/
  png-chunks/
    manifest.json   # 静态元数据（启动时扫描，不执行 JS）
    index.js        # 编译后的 ESM 入口文件
    style.css       # 可选样式文件
  pptx-slides/
    manifest.json
    index.js
```

### 2.2 `manifest.json` 示例

替代原型 `doc/prototype/app.js` 中硬编码的 `getViewersForFile` 路由逻辑：

```json
{
  "id": "png-chunks",
  "name": "区块结构",
  "version": "1.0.0",
  "entry": "index.js",
  "style": "style.css",
  "priority": 100,
  "match": {
    "extensions": ["png"],
    "magicHex": ["89504E470D0A1A0A"]
  }
}
```

> **兜底视图（Hex）**：可作为内置核心视图保留在宿主中，或以 `match: { fallback: true }` 作为最低优先级内置插件参与统一调度。

### 2.3 运行时 UI 挂载接口（Host ↔ Plugin Contract）

推荐采用**框架无关的标准 DOM 挂载协议**（避免多份 React 实例导致的 Hooks 冲突和版本强耦合）：

```ts
export interface PreviewPluginContext {
  file: {
    path: string;
    name: string;
    ext: string;
    size: number;
    magicLabel: string;
    /** 按需读取字节区间，避免大文件全量读入内存 */
    readSlice(offset: number, length: number): Promise<Uint8Array>;
    /** 供 <img> / <video> 等直接流式访问的协议 URL */
    fileUrl: string;
  };
  /** 宿主提供的跨视图与全局交互能力 */
  actions: {
    /** 对应原型中的 jumpToHexRange(file, start, end) */
    openViewer(viewerId: string, payload?: unknown): void;
    showToast(message: string): void;
  };
  /** 当前主题订阅（样式优先通过 CSS 变量自动继承） */
  theme: {
    mode: "light" | "dark";
    accent: string;
    onChange(cb: (theme: { mode: "light" | "dark"; accent: string }) => void): () => void;
  };
}

export interface PreviewPluginModule {
  /** 挂载插件界面与交互，返回清理函数 */
  mount(container: HTMLElement, ctx: PreviewPluginContext): () => void;
}
```

- 宿主 React 组件只负责提供挂载容器 `<div ref={containerRef} />`、管理切换文件/Tab 时的 `unmount()`，以及透传当前主题 CSS 变量。
- 插件内部实现完全自由（原生 TS/DOM、Preact、Lit、独立打包组件等皆可）。

---

## 3. Rust 后端加载与自定义协议

在 `src-tauri/src/lib.rs` 中实现：

1. **目录扫描与注册表**
   - 启动时遍历配置的插件目录，读取每个子目录的 `manifest.json`。
   - 校验 `id` 格式（如仅允许 `[a-z0-9-_]`）以及入口文件存在性，存入 `Mutex<HashMap<String, LoadedPlugin>>`。
   - 暴露 Tauri Command：`list_plugins`（返回插件清单、排序权重及拼接好的协议 URL）。

2. **自定义协议 `bxplugin`**
   - 使用 `.register_uri_scheme_protocol("bxplugin", ...)` 处理请求 `/<plugin_id>/<relative_path>`。
   - **安全校验**：确认 `<plugin_id>` 已注册，将目标路径 `canonicalize()` 后校验其必须位于该插件目录内，防止 `..` 路径穿越。
   - **响应头**：
     - 精确设置 `Content-Type`（`.js` → `text/javascript; charset=utf-8`、`.css` → `text/css; charset=utf-8`、`.wasm` → `application/wasm` 等）。
     - 设置 `Access-Control-Allow-Origin`（跨源 ESM `import()` 必需）。

3. **前端按需加载**
   - 启动仅拉取 `manifest` 列表（极快，不阻塞首屏）。
   - 首次激活某插件时再动态导入并缓存在内存中：
     ```ts
     const mod = await import(/* @vite-ignore */ plugin.entryUrl);
     const unmount = mod.default.mount(containerEl, ctx);
     ```

---

## 4. Dev 环境与打包后（Build）的统一实现

核心原则：**区分“内置随包插件目录”与“用户外部插件目录”，让开发态和生产态走完全一致的“编译产物目录 + Rust 自定义协议”链路**。

### 4.1 目录定位策略对比

| 目录类型 | 用途 | Dev 环境 (`pnpm tauri dev`) | 打包后 (`pnpm tauri build`) |
| :--- | :--- | :--- | :--- |
| **内置插件目录**（只读） | 随应用一起发布的官方预览插件 | `cfg!(debug_assertions)` 下基于 `CARGO_MANIFEST_DIR` 指向项目内 `../plugins-dist/`（支持环境变量 `BX_PLUGINS_DIR` 覆盖） | 通过 `tauri.conf.json` 的 `bundle.resources` 打包进资源目录，运行时用 `app.path().resource_dir()?.join("plugins")` 读取 |
| **用户插件目录**（可读写） | 用户后续自行放入或覆盖的外部插件 | `app.path().app_data_dir()?.join("plugins")`（Windows 下为 `%APPDATA%\com.qmpp.byte\plugins`） | 同左（启动时不存在则自动创建；后续可在设置面板支持追加自定义目录或便携模式 exe 同级 `plugins/`） |

> **合并规则**：先扫内置目录，再扫用户目录；若 `plugin.id` 相同，用户目录覆盖内置版本，便于局部升级或覆盖调试。

### 4.2 仓库目录与构建链路

```text
byte-xplorer/
  src/                  # 主应用 React 源码
  plugins/              # 内置插件源码（各插件独立子目录）
    png-chunks/
    pptx-slides/
  plugins-dist/         # 插件编译输出目录（加入 .gitignore）
  scripts/
    build-plugins.mjs   # 批量编译 plugins/* -> plugins-dist/<id>/
  src-tauri/
```

### 4.3 Dev 环境开发与热重载

1. **独立插件构建监听**：`scripts/build-plugins.mjs` 使用 `esbuild`（单插件毫秒级编译）或 Vite Library Mode，支持 `--watch` 将 `plugins/*` 实时编译输出到 `plugins-dist/<id>/` 并复制 `manifest.json` / `style.css`。
2. **并行启动**：`pnpm dev` 同时启动主应用 `vite` 与 `node scripts/build-plugins.mjs --watch`。
3. **插件热重载**：
   - Rust 侧在开发模式下使用 `notify` 监听 `plugins-dist/` 文件变更，防抖后向前端发送 Tauri 事件 `plugin:changed { id }`。
   - 前端收到事件后，使用带时间戳的新 URL 重新 `import(/* @vite-ignore */ `${entryUrl}?t=${Date.now()}`)`，卸载旧实例并重新调用 `mount()`，实现无刷新热更新。

### 4.4 Build 打包配置

1. **`package.json` 构建顺序**（`tauri.conf.json` 的 `beforeBuildCommand` 会自动执行 `pnpm build`）：
   ```json
   {
     "scripts": {
       "build:plugins": "node scripts/build-plugins.mjs",
       "build": "pnpm build:plugins && tsc && vite build"
     }
   }
   ```
2. **`src-tauri/tauri.conf.json` 打包内置插件资源**：
   ```json
   {
     "bundle": {
       "active": true,
       "targets": "all",
       "resources": {
         "../plugins-dist/**/*": "plugins/"
       }
     }
   }
   ```
   打包后 `plugins-dist/` 内容会被复制到安装包资源目录的 `plugins/` 中，应用启动后由同一套 Rust 逻辑扫描并伺服。

---

## 5. Tauri v2 + Windows 关键避坑点

1. **自定义协议 URL 平台差异**
   - Windows（WebView2）下 Tauri v2 将自定义协议 `bxplugin` 映射为 `http://bxplugin.localhost/<id>/<file>`，而 macOS / Linux 为 `bxplugin://localhost/<id>/<file>`。
   - 应由 Rust 的 `list_plugins` 按 `cfg!(target_os = "windows")` 统一拼装 `entryUrl` / `styleUrl` 下发，前端不要硬编码协议前缀。
2. **CORS 与 CSP**
   - Dev 模式下前端源为 `http://localhost:1420`，Windows 打包后为 `http://tauri.localhost`，与 `http://bxplugin.localhost` 属于跨源请求；协议响应必须返回正确的 `Access-Control-Allow-Origin`。
   - 当前 `tauri.conf.json` 中 `security.csp` 为 `null`；若后续启用 CSP，需放行 `http://bxplugin.localhost` / `bxplugin:`。
3. **Vite 动态导入告警**
   - 动态加载运行时 URL 必须写 `import(/* @vite-ignore */ url)`，避免 Vite 尝试将其作为静态模块路径解析。
4. **样式隔离与主题同步**
   - 宿主将主题变量（明暗模式、配色）定义在 `:root`，插件容器可选择挂载到 **Shadow DOM** 中：CSS 自定义属性会自动穿透 Shadow DOM 保持主题同步，同时插件内部样式不会污染宿主或其他插件。

---

## 6. 待定事项（落地前确认）

- [ ] 插件 UI 技术选型：完全框架无关的 `mount(el, ctx)`（推荐），还是需要让插件共享主应用的 React 19（通过 `importmap` / 全局桥接）？
- [ ] 用户外部插件目录策略：仅 `app_data_dir/plugins`，还是同时支持便携版 exe 同级 `plugins/` 及设置页自定义路径？
- [ ] 外部不可信插件是否需要强隔离（如改用 `iframe` + `MessageChannel` 沙箱，当前方案默认面向可信本地插件）。
- [ ] 插件加载失败时的降级与错误边界（自动回退到默认 Hex 视图并在 UI 中提示异常插件）。
