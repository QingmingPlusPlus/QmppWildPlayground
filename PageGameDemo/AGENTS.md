# AGENTS.md

## 项目范围

- 遵循仓库根目录的 `AGENTS.md`。本目录是独立的原生 HTML、CSS、JavaScript 网页游戏 Demo。
- 在本目录运行 npm 命令和维护依赖。项目配置放在本目录，源码放在 `src/`，Webpack 产物位于 `dist/`。

## 页面与复用

- 首页、登录和关卡分别位于 `src/pages/index/`、`src/pages/login/` 和 `src/pages/scene/`。新增页面在 `src/pages/` 下使用独立目录，包含与目录同名的 HTML 和 MJS，并在 `webpack.config.mjs` 中登记页面入口。
- 页面 HTML 保存自身的主体结构。可复用的 HTML 模板放入 `src/common/templates/`，模板工具函数和跨页面逻辑放入 `src/common/`，公共样式放入 `src/styles/`。
- 页面导航优先使用原生链接。关卡的 Canvas 绘制和尺寸同步由 `scene.mjs` 管理。演示登录使用昵称和 `sessionStorage`。

## 验证

- 使用 `npm ci` 安装依赖，再用 `npm run build` 构建。通过 HTTP 预览 `dist/`，检查页面链接、键盘操作和关卡尺寸同步。
