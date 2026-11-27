# 卡牌游戏 Demo

项目使用 Next.js App Router、TypeScript 和 SQLite。需要 Node.js 22.13.0 或更高版本，依赖通过 pnpm 安装。

在 `CardGameDemo` 目录运行以下命令，然后打开 `http://localhost:3000`。

```bash
pnpm install
pnpm dev
```

从另一台设备测试时，在项目目录的 `.env.development.local` 中将 `CARD_GAME_DEV_HOST` 设为开发机的局域网 IP，例如 `CARD_GAME_DEV_HOST=192.168.1.20`。只填写主机地址，省略协议和端口。重启 `pnpm dev` 后，在两端访问该地址的 3000 端口。

未登录时，首页会跳转到 `/login`。SQLite 在首次访问数据库时添加以下 Demo 账号，密码以加盐哈希保存。

| 用户名 | 密码 |
| --- | --- |
| `test1` | `test1` |
| `test2` | `test2` |

登录后进入首页，会话有效期为 7 天。点击「退出登录」可立即结束当前会话。

## PTCG 双人开局

使用两个独立的浏览器会话分别登录 `test1`、`test2`，依次点击「进入 PTCG 对战房间」。两人入座后，由掷硬币获胜方选择先攻方，随后各洗 60 张牌并抽 7 张。每位玩家选择 1 张基础宝可梦放在战斗区，最多放 5 张到备战区。确认摆放后盖放 6 张奖赏卡。若发生重抽，按公开记录处理补牌，最后同时翻开双方战斗区和备战区。

- `test1` 使用 ID `101–160`，`test2` 使用 `201–260`。每副牌前 18 个 ID 充当基础宝可梦。
- 自己的手牌可见。对手手牌、双方牌库和奖赏卡只显示牌背和数量。重抽时公开的手牌可在记录中查看。
- 开局状态保存在 SQLite。刷新后可继续操作，开局结束后可点击「再开一局」重复测试。本 Demo 到开局准备完成为止。

[PTCG 官方规则手册](https://assets.pokemon.com/assets/cms2/pdf/trading-card-game/rulebook/pal_rulebook_en.pdf)

`GET /api/health` 查询 `data/card-game.sqlite`，成功时返回 `{"status":"ok","database":"sqlite"}`。数据库文件由 Git 忽略。

`pnpm typecheck` 检查类型，`pnpm build` 生成生产构建，`pnpm start` 启动生产服务。

`node --experimental-strip-types --test lib/battle.test.mjs` 运行开局规则和牌面可见性测试。
