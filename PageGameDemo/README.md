# 网页游戏 Demo

使用 Node.js 20.9 或更高版本，在 `PageGameDemo` 目录安装依赖、构建并预览页面。

```sh
npm ci
npm run build
python -m http.server 8000 --directory dist
```

浏览器打开 `http://localhost:8000/`。Webpack 将三个页面和各自的脚本输出到 `dist/`，可把该目录部署到静态服务器。

| 页面 | 源码目录 | HTML / 脚本 | 功能 |
| --- | --- | --- | --- |
| 首页 | `src/pages/index/` | `index.html` / `index.mjs` | 从「进入游戏」前往登录页，兼容旧的 `#game` 链接 |
| 登录 | `src/pages/login/` | `login.html` / `login.mjs` | 输入昵称进入关卡，昵称使用当前标签页的会话存储 |
| 关卡 | `src/pages/scene/` | `scene.html` / `scene.mjs` | 保留全屏 Canvas 场景，可用返回链接或 `Esc` 回到首页 |

三个页面的 HTML 保存各自的主体内容，构建时使用 `src/common/templates/` 中的公共文档和返回链接模板。模板填充函数和会话存储模块位于 `src/common/`，公共样式位于 `src/styles/styles.css`。
