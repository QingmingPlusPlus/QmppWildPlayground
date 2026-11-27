# 卡牌游戏 Demo

项目使用 Next.js App Router、TypeScript 和 SQLite。需要 Node.js 22.13.0 或更高版本，依赖通过 pnpm 安装。

在 `CardGameDemo` 目录运行以下命令，然后打开 `http://localhost:3000`。

```bash
pnpm install
pnpm dev
```

访问 `GET /api/health` 会创建或打开 `data/card-game.sqlite`，执行一条 SQLite 查询，并在成功时返回 `{"status":"ok","database":"sqlite"}`。数据库文件由 Git 忽略。

`pnpm typecheck` 检查类型，`pnpm build` 生成生产构建，`pnpm start` 启动生产服务。
