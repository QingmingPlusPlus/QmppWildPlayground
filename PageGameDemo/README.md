# 网页游戏 Demo

## 文件职责

- `index.html`：首页与游戏场景的语义化结构。
- `styles.css`：自适应亮暗主题的界面样式与动效。
- `main.mjs`：首页 / 游戏场景切换、URL Hash 路由、Canvas 尺寸同步。

## 当前功能

- 首页展示游戏标题与「进入游戏」按钮。
- 进入游戏后为全屏黑色 Canvas 占位场景。
- 点击左上角返回按钮或按 `Esc` 回到首页，支持浏览器前进 / 后退。
- 页面遵循 `prefers-color-scheme`、`prefers-reduced-motion` 与 `forced-colors`。

## 运行

ES Module 需要通过 HTTP 加载，不能直接双击 `index.html`：

```sh
python -m http.server 8000
# 打开 http://localhost:8000/PageGameDemo/
```
