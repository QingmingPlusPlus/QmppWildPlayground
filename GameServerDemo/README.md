# PTCG Game Server Demo

使用 Express 提供 HTTP API 和 SSE 推送。账户、登录会话、匹配队列和对局保存在本机 SQLite 中。

## 运行

在 `GameServerDemo` 目录中使用 Node.js 24 或更高版本。

```powershell
npm ci
npm start
```

默认 API 地址为 `http://127.0.0.1:3001/api`，SQLite 文件会自动创建在 `data/ptcg.sqlite`。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 监听地址。局域网测试可设为 `0.0.0.0` |
| `PORT` | `3001` | HTTP 端口 |
| `DB_PATH` | `data/ptcg.sqlite` | 数据库路径，显式传入的相对路径基于启动目录 |
| `FRONTEND_ORIGIN` | 空 | 前端单独启动时，填写浏览器页面的完整 Origin，如 `http://localhost:5173` |

```powershell
$env:FRONTEND_ORIGIN = 'http://localhost:5173'
npm start
```

## 前端接入

除健康检查、注册和登录外，请求头使用 `Authorization: Bearer <token>`。有请求体的接口使用 `Content-Type: application/json`。注册及登录接收 `{ username, password }`。用户名为 3–32 位英文字母、数字或下划线，匹配时忽略大小写，密码为 8–128 个字符。

| 方法和路径（均以 `/api` 开头） | 行为 |
| --- | --- |
| `GET /health` | 返回 `{ status: 'ok' }` |
| `POST /auth/register` | 创建账户，返回 `201` 和 `{ user }` |
| `POST /auth/login` | 返回 `{ user, token, expiresAt }`，会话有效期为 7 天 |
| `GET /auth/me` | 返回 `{ user }`，其中 `user` 包含 `id` 和 `username` |
| `POST /auth/logout` | 撤销当前 token，返回 `204` |
| `GET /lobby` | 读取自己的大厅状态和对局 ID |
| `POST /lobby/queue` | 加入或续期匹配队列，并返回大厅状态 |
| `DELETE /lobby/queue` | 取消排队，并返回大厅状态 |
| `GET /matches/:matchId` | 只向该对局的参与者返回其个人视图 |
| `PUT /matches/:matchId/deck` | 提交 `{ cardIds }`，返回提交者的对局视图 |
| `POST /matches/:matchId/leave` | 关闭对局，双方回到大厅，返回关闭后的对局视图 |
| `GET /events` | 订阅自己的大厅和当前对局状态 |

1. 登录后进入大厅，读取 `GET /lobby` 或订阅 `GET /events`，然后调用 `POST /lobby/queue` 开始匹配。大厅返回 `{ status, matchId, queueExpiresAt }`，状态依次为 `idle`、`queued`、`in_match`。队列保留 2 分钟，等待期间可以每 60 秒续期。已匹配时再次请求入队会返回原对局。所有时间戳均为 Unix 毫秒。
2. 大厅返回 `matchId` 后进入对局。对局初始状态为 `deck_selection`。双方各提交一个长度为 60 的 `cardIds` 数组，元素为 `third-party/ptcg_chs_infos.json` 中 `collections[].cards[].id` 的正整数值。同一张牌有多张就重复写入 ID。后端校验牌数和 ID 格式，前端持有牌表和图片并负责校验卡牌是否存在、同名卡上限等组牌规则。牌组提交后锁定，同一组牌可安全重试，数组顺序可变。
3. 双方牌组齐备后自动进入 `started`。服务端随机指定先手，并分别洗牌、发出 7 张起手牌、扣下 6 张奖赏牌，牌库余 47 张。本次实现到初始发牌为止，基础宝可梦检查、重抽、布阵和回合流程属于后续阶段。 [宝可梦卡牌官方规则书](https://assets.pokemon.com/assets/cms2/pdf/trading-card-game/rulebook/par_rulebook_en.pdf#page=8)

对局视图的顶层字段为 `id`、`status`、`firstPlayerId`、`closedById`、`you` 和 `opponent`。双方视图均包含 `id`、`username`、`deckSubmitted`、`handCount`、`prizeCount`、`deckCount`。`you.hand` 为自己的手牌 ID 数组，发牌前为 `null`，前端按 ID 查表渲染。奖赏牌及剩余牌库的牌号和顺序留在服务端。退出后原对局为 `closed`，仍可用原 `matchId` 查询关闭者。

`GET /events` 在连接时和状态变化时发送 `event: state`，其 `data` 为 `{ lobby, match }`。`match` 在无当前对局时为 `null`。浏览器可用带 Bearer 请求头的 `fetch` 读取事件流，断线时重新请求会收到最新快照。也可轮询大厅和对局查询接口。HTTP 错误返回 `{ error: { code, message } }`。

## 验证

```powershell
npm test
```

测试使用临时 SQLite 和随机端口，覆盖双人匹配、并发提交、手牌隔离、重启恢复、注销以及匹配取消和过期。
