# 卡牌游戏 Demo

项目使用 Next.js App Router、TypeScript 和 SQLite。需要 Node.js 22.13.0 或更高版本，依赖通过 pnpm 安装。

在 `CardGameDemo` 目录运行以下命令，然后打开 `http://localhost:3000`。

```bash
pnpm install
pnpm dev
```

未登录时，首页会跳转到 `/login`。SQLite 在首次访问数据库时添加以下 Demo 账号，密码以加盐哈希保存。

| 用户名 | 密码 |
| --- | --- |
| `test1` | `test1` |
| `test2` | `test2` |

登录后进入首页，会话有效期为 7 天。点击「退出登录」可立即结束当前会话。

`GET /api/health` 查询 `data/card-game.sqlite`，成功时返回 `{"status":"ok","database":"sqlite"}`。数据库文件由 Git 忽略。

`pnpm typecheck` 检查类型，`pnpm build` 生成生产构建，`pnpm start` 启动生产服务。
