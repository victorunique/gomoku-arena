# Gomoku Arena · 技术设计文档

**Technical Design Document　|　GA 1.0　|　2026-12-18**

| 项目 | 基线 |
|---|---|
| 需求来源 | `Gomoku-Arena-GA-1.0-PRD.md`，2026-12-18，§01–16 |
| 文档用途 | 工程设计、代码评审、测试设计、正式发布签核 |
| 目标环境 | 静态 HTTPS 站点。浏览器内单机对战，同设备支持 1 或 2 名玩家 |
| 语言 | 文档为简体中文，界面、辅助技术文案和错误消息为英式英语 `en-GB` |
| 状态 | GA 1.0 技术设计基线。性能、棋力、兼容性与可用性均须在候选构建上验证 |

**架构结论**　浏览器主线程是棋局的唯一提交者。它用同一套纯函数处理真人落子、电脑建议和存档重放。一个专用 Worker 负责搜索，其结果必须通过局面版本和棋规检查。页面与计算资源首次加载完成后即可断网对弈。站点不部署业务后端，不调用 LLM，不向外传输棋谱或身份数据。

**阅读路径**　实现棋局先读 §03–06，开发电脑对手读 §07–08，前端联调读 §09–11，测试与发布读 §12–15。文内 R01、F03 等沿用 PRD 需求编号，R-01、F-03 等沿用验收编号。代码块是局部契约和参考实现，目录与脚本是待建工程的约定。

<a id="sec01"></a>

## 01　范围与设计决定

首发提供 Play vs Computer（Easy、Medium、Hard）和 Two Players。棋规固定为 15×15 交叉点、Swap2 和恰好五连。两种模式都有 Undo、Hint、认输、协议和棋、帮助、终局复玩、双主题、声音控制及本地续局。所有屏幕共享同一套行为。排除账号、云同步、远程联机、排名、广告、比赛时钟、禁手变体及首次离线访问。

| 决定 | 实现选择 | 理由与代价 |
|---|---|---|
| ADR-01 · 应用 | TypeScript 严格模式、Vite、原生 DOM、CSS、SVG。一个 HTML 入口，不加客户端路由 | 页面状态少，225 个点可直接复用。减少首载依赖。焦点管理、差量更新与解绑由组件契约和测试保证 |
| ADR-02 · 棋局 | 串行命令、纯规则函数、有界事件数组、派生快照 | 单局最多 225 次落子。重放可同时服务续局和悔棋，避免独立维护棋盘、回合和历史三套可写数据 |
| ADR-03 · 棋力 | 单个 Dedicated Worker，搜索使用局部可撤回棋盘，主线程接收提案 | 跨设备 CPU 差异通过时间预算控制。避免多线程搜索增加内存、同步和复现成本 |
| ADR-04 · 离线 | 将无外部依赖的 Worker 随首屏脚本打包，重建时使用内存中的同源 Blob | 不引入 Service Worker 和跨版本离线缓存。代价是首载包含算法，以及生产 CSP 必须允许受控 Blob Worker |
| ADR-05 · 存储 | 每个站点一份未完成棋局和一份偏好。localStorage 分键保存，Web Locks 串行化协作写入 | 同步小记录适合短棋谱。不可用时明确进入内存模式，禁止无锁覆盖共享棋局 |
| ADR-06 · 测试 | Vitest、属性测试、Playwright 三引擎、品牌浏览器和真机验收 | 单测判棋，端到端测手势和异步时序，真机确认浏览器差异、性能及辅助技术 |

### 1.1　工程解释与边界

- “两人都已行动”包括开局摆子或选色。S5 开始后可提出和棋。同机一台设备无法验证真实操作者，界面显式标出请求人和需要作答的一方。
- 第一次选择后不额外弹出确认框。定色、追加和落子分别提交。电脑连续摆子时每次只确认一颗，保证中途关闭仍能重放。
- 主题属于视觉偏好。手动切换不清预览。实际几何变化、滚动取消、手势中断或换手才清除指针预览。改变棋力只在新局设置生效。
- 2 秒是单个前台计算任务的端到端上限，包含调度、重试、观察时间及降级。页面隐藏或模态框取消任务，恢复后重新计时。超时不得提交迟到的结果。
- 所有新增数值，如线程预留时间、评分附加值和手势阈值，均为工程初值。可根据测试调优，不能放宽 PRD §13–15 的通过标准。

### 1.2　文档导航

| 棋局与应用 | 计算与界面 | 质量与交付 |
|---|---|---|
| [02 · 模块与运行时](#sec02) | [07 · 三档棋力](#sec07) | [12 · 验收追踪](#sec12) |
| [03 · 数据模型](#sec03) | [08 · 线程协议](#sec08) | [13 · 兼容性与指标](#sec13) |
| [04 · Swap2 与裁定](#sec04) | [09 · 存档和冲突](#sec09) | [14 · 构建和回滚](#sec14) |
| [05 · 命令和悔棋](#sec05) | [10 · 屏幕与输入](#sec10) | [15 · 工程交接](#sec15) |
| [06 · 存档样例](#sec06) | [11 · 交互和无障碍](#sec11) | [01 · 设计决定](#sec01) |

<a id="sec02"></a>

## 02　模块边界与运行时

```mermaid
flowchart TD
    UI["界面与输入"] --> CMD["命令调度器"]
    CMD --> RULE["规则与事件重放"]
    RULE --> NEXT["候选状态"]
    NEXT --> SAVE["版本检查与本地写入"]
    SAVE --> STATE["已提交快照"]
    STATE --> UI
    STATE --> TASK["任务协调器"]
    TASK --> WORK["本地计算线程"]
    WORK --> CHECK["消息与局面校验"]
    CHECK --> CMD
```

图中回路由独立的用户或系统事件驱动。同步渲染不会再次派发棋局命令。Hint 的返回值只更新视图。保存冲突会阻断候选状态提交，存储不可用则执行 §09 明确的内存路径。

| 建议目录 | 主要职责和接口 | 不允许的依赖 |
|---|---|---|
| `src/domain/` | `types.ts`、`board.ts`、`opening.ts`、`rules.ts`、`replay.ts`、`undo.ts`。坐标、合法性、结算、回放 | DOM、存储、当前时间、随机源、UI 框架 |
| `src/app/` | `dispatch`、`commit`、`deriveControls`、`reconcileTasks`、生命周期与模态对话框 | 直接改棋盘或决定搜索评分 |
| `src/engine/` | `patterns`、`moves`、`evaluate`、`search`、`vcf`、`book`、`swap2`、`rng` | DOM、持久化、网络。仅依赖领域层与注入的时钟 |
| `src/worker/` | `protocol.ts`、`engine.worker.ts`、`client.ts`。任务封包、重建、取消和截止时间 | 全局应用状态、用户偏好 |
| `src/platform/` | `repository`、`locks`、`visibility`、`sound`、`preferences`。浏览器能力适配 | 棋规、AI 选点 |
| `src/ui/` | `Setup`、`Arena`、`BoardSvg`、`BoardGrid`、`TurnPanel`、`Actions`、`Result`、`Dialogs`、`en-GB.ts` | 直接调 Worker、存档或自行推进回合 |
| `tests/` | `unit/`、`property/`、`integration/`、`e2e/`、`positions/`、`bench/`、`a11y/` | 对真实玩家数据、网络对局或云端模型的依赖 |

**入口装配**　`main.ts` 创建时钟、ID 源、存储、声音及线程适配器，再注入应用控制器。依赖方向由导入限制检查。浏览器端和 Worker 端分开类型检查，领域层只依赖 ECMAScript。开发环境允许替换时钟、种子和消息通道，生产构建不得暴露调试入口。

**启动顺序**

1. HTML 设置 `lang="en-GB"` 和允许用户缩放的 viewport。预置可见的启动说明、无脚本提示和基础系统配色。入口异常时保留英文恢复说明。
2. 挂载前读取并验证偏好。并行初始化存档读取、Worker 握手和输入能力。临时不可用的功能单独降级，不能把空白页面当作加载状态。
3. 有有效存档则展示 Resume Game 与 New Game，不自动替玩家走棋。无存档时默认人机 Easy、玩家先摆、静音。双人模式隐藏难度但保留最近电脑难度。
4. 将可操作时间记为当前入口动作已绑定、存档分支已确定、计算路径就绪后的首次实际绘制。只有资源与 Worker 预热完成才满足断网验收前提。测试报告单独记录降级启动。
5. 退出视图用 `AbortController` 或显式清理解除监听，撤销等待中的手势、计时器和线程请求。返回页面缓存时按 §09 重新核对存档。

<a id="sec03"></a>

## 03　数据模型与不变量

### 3.1　坐标和内存所有权

使用逻辑原点 A1（左下角）。`x=0..14` 从左向右，`y=0..14` 从下向上，`index=15*y+x`。A1=0、O1=14、H8=112、A15=210、O15=224。显示行号为 `y+1`。禁止直接在一维数组上以 ±1 跨行搜索。所有外部数字先验证为范围内整数，再转换为类型化数组索引。

```ts
type Seat = 'P1' | 'P2'
type Stone = 1 | 2                 // 1 黑，2 白，0 只表示空点
type Level = 'easy' | 'medium' | 'hard'
type OpeningRule = 'basic' | 'swap2' // basic = Classic（默认），swap2 = Pro (Swap2)
type Mode =
  | { mode: 'cpu', difficulty: Level }
  | { mode: 'local', difficulty: null }
type LivePhase = 'S1' | 'S2' | 'S3' | 'S4' | 'S5'
type MoveEvent = { actor: Seat } & (
  | { type: 'PLACE', phase: 'S1' | 'S3' | 'S5', at: number, stone: Stone }
  | { type: 'ADD_TWO', phase: 'S2' }
  | { type: 'CHOOSE_COLOUR', phase: 'S2' | 'S4', stone: Stone }
)
type Outcome =
  | { kind: 'five', winner: Seat, lines: number[][] }
  | { kind: 'resign', winner: Seat }
  | { kind: 'full' | 'agreement' }
type Turn =
  | { phase: 'S1' | 'S3', actor: Seat, stone: Stone, step: number }
  | { phase: 'S2' | 'S4', actor: Seat }
  | { phase: 'S5', actor: Seat, stone: Stone }
  | { phase: 'END', outcome: Outcome }
type RecordV1 = Mode & {
  schemaVersion: 1
  gameId: string
  revision: number
  openingRule: OpeningRule         // 缺失该字段的旧版 v1 存档兼容视为 'swap2'
  opener: Seat
  seed: number
  events: MoveEvent[]
  offeredAt: number[]
}
type Position = {
  board: Uint8Array
  count: number
  last: number | null
  black: Seat | null
  white: Seat | null
  turn: Turn
}
```

- P1 恒为真人，P2 在人机模式为 CPU。A 是 `opener`，B 是另一席。执色关系只在选色后出现。胜者从棋色映射回座位，绝不依据“先摆者就是黑方”判定。
- `events` 是已确认棋谱。最多 225 个 PLACE、1 个 ADD_TWO 和 1 个 CHOOSE_COLOUR，共 227 项。`offeredAt` 是已用和棋请求的回合元数据，以 S5 行动前的事件前缀长度为键。它不占棋手数。
- `revision` 为当前局单调递增安全整数，创建时为 0。一次有效棋谱变更、悔棋或记录和棋请求各加 1，批量撤两颗也只加 1。它不等于棋子数或事件数。新局必须换 `gameId`。
- `Position` 是重放结果。只有领域模块可构造快照，UI 只读。新快照复制 225 字节盘面，Worker 接收结构化克隆，搜索只在自己的棋盘上原地落子、撤销。不能转移主线程仍在使用的 ArrayBuffer。
- 视图层另存 `screen`、`dialog`、`focusIndex`、`preview`、`hint`、`zoom`、`pan`、`geometryEpoch`。任务层另存 `activeJob`、`epoch`、`timer`、`workerGeneration`。这些字段不进入棋谱。

### 3.2　每次提交与重放后必须成立

| 检查 | 约束 |
|---|---|
| 数量 | 占用点数 = PLACE 数 = `count`。黑数为 `ceil(count/2)`，白数为 `floor(count/2)`。棋子不移动、不替换 |
| 开局 | S1 为 0–2 子，S2 为 3 子，S3 为 3–4 子且有 ADD_TWO，S4 为 5 子且未定色。S1–S4 的执色映射为空 |
| 已定色 | 只能有一次 CHOOSE_COLOUR。黑白归属互斥且覆盖双方。S5 行动者拥有当前要下的颜色 |
| 历史 | 每个事件的 phase、actor、颜色和目标坐标均按当时的前缀重新验证。最后一手只取最后一个 PLACE |
| 终局 | END 无可行动者，保留盘面和结果，不再调度 AI。终局仅在当前页面展示，未完成存档中出现终局视为异常 |
| 纯函数 | 相同配置与相同事件前缀必得相同局面。重放绝不重新计算电脑走法、发声或写盘 |

<a id="sec04"></a>

## 04　Swap2 与对局裁定

### 4.1　状态转换

进入 `SETUP → PLAY` 时创建 S1。有效存档经 `RESUME → PLAY` 回到原阶段。`END` 在 PLAY 视图中以结果面板展示。模态框、后台暂停及存档冲突都是执行条件，不能代替棋局阶段。

| 当前状态 | 唯一合法棋谱操作 | 下一状态与行动者 |
|---|---|---|
| S1 · A | 依次 PLACE 黑、白、黑。三手位置任选，必须为空 | 前两手留 S1，第三手交 B 进入 S2 |
| S2 · B | CHOOSE_COLOUR 黑或白 | 设定双方棋色，S5 白方下第 4 手 |
| S2 · B | ADD_TWO | S3 由 B 摆白，棋子数不变 |
| S3 · B | PLACE 白，再 PLACE 黑 | 第 4 手仍由 B 继续布子，第 5 手后由 A 进入 S4 |
| S4 · A | CHOOSE_COLOUR 黑或白 | S5 白方下第 6 手，无追加选项 |
| S5 · 当前执子方 | PLACE 指定颜色 | 先判胜，再满盘，否则换色并查表找下一行动者 |
| END | Play Again 或 Game Setup | 复玩交换 opener，保留模式和难度并清空旧局。回设置另开系列从 P1 摆子 |

```ts
function assignColours(chooser: Seat, choice: Stone) {
  const other: Seat = chooser === 'P1' ? 'P2' : 'P1'
  const black = choice === 1 ? chooser : other
  const white = choice === 2 ? chooser : other
  const turn: Turn = { phase: 'S5', actor: white, stone: 2 }
  return { black, white, turn }
}
```

**验算表**　以 A=P1 为例，B 选黑、B 选白、追加后 A 选黑、追加后 A 选白，下一手依次是 P1 白 4、P2 白 4、P2 白 6、P1 白 6。A=P2 时交换座位。选色人可能马上继续行动。每个新动作都需要新的输入或线程任务。

### 4.2　恰好五连的共享实现

下列函数只读取已经放好最后一子的棋盘。调用者已验证下标、空位和棋色。返回所有恰五方向及是否另有长连。棋型引擎模拟补点也调用同一函数，避免 UI 和搜索对六连得出不同结论。

```ts
function inspectLast(board: Uint8Array, at: number) {
  const x = at % 15, y = Math.floor(at / 15), c = board[at]
  if (board.length !== 225 || !Number.isInteger(at) || (c !== 1 && c !== 2))
    throw new RangeError('Invalid last move')
  const lines: number[][] = []
  let overline = false
  for (const [dx, dy] of [[1,0],[0,1],[1,1],[1,-1]] as const) {
    const run = [at]
    for (const sign of [-1, 1]) {
      let u = x + sign * dx, v = y + sign * dy
      while (u >= 0 && u < 15 && v >= 0 && v < 15 && board[v*15+u] === c) {
        if (sign < 0) run.unshift(v*15+u)
        else run.push(v*15+u)
        u += sign * dx
        v += sign * dy
      }
    }
    if (run.length === 5) lines.push(run)
    if (run.length > 5) overline = true
  }
  return { lines, overline }
}
```

一条直线最多 15 点。命中五子仍要数到边界或异色，不能提前返回。两端被堵不影响胜利。若 `lines.length > 0`，只画这些胜线。否则若 `count === 225`，判满盘和棋。否则第一次长连提示 `Six in a row or more? Keep playing.`，继续行棋。没有禁手分支。

<a id="sec05"></a>

## 05　命令、悔棋与结束对局

### 5.1　唯一提交路径

所有会改变棋局的入口都提交 `Command`。每条携带 `gameId`、`expectedRevision`、`source`、`actor` 和该动作所需的载荷。开新局使用入口观察到的存档令牌。对话框响应绑定打开时的标识。控件可用性来自 `deriveControls(position, session)`，命令处理时再校验一次。

1. **接收**　应用调度器同步检查当前屏幕、模态、可见性、操作权与版本。同一时间最多一个提交进入临界区。期间显示按下反馈，重复输入不排队到下一回合。
2. **准备**　按命令类型调用 `reduce`。校验顺序为阶段、行动者、动作、棋色、坐标、占位。构造不可见的候选记录和快照。失败返回 `STALE / NOT_YOUR_TURN / BAD_PHASE / OUT_OF_RANGE / OCCUPIED`，保留原状态。重放模式下任何失败中止整个恢复。
3. **提交**　按 §09 获取写锁并重读当前存档。进锁后再次验证命令版本与会话代号。失效则丢弃。写入或移除成功后同步发布候选快照。存储故障走显式降级，版本冲突必须停止。临界区内禁止等待动画、网络或 Worker。
4. **派生副作用**　清除失效任务、预览及旧提示，更新变化的 SVG 与语义单元格，必要时播报、播放音效。最后只调用一次 `reconcileTasks`，按最新局面决定是否派发下一任务。搜索不等待落子动画。
5. **失败恢复**　释放提交标记。弹窗或隐藏发生在锁等待期时，使待提交的任务失效。若写入已完成则新快照生效，回到页面重新读盘。渲染异常可从已确认状态重建视图，禁止重发刚才的命令。

### 5.2　回退算法

设 `k` 为要保留的事件数，`prefix = events.slice(0,k)`。用原始配置从头重放前缀，`revision += 1`。保留 `offeredAt` 中小于或等于 k 且属于有效 S5 前缀的值，防止悔棋绕过同回合提和限制。每次截断刷新请求代号，永不递减 revision。

| 条件 | 如何得到 k | 禁止条件 |
|---|---|---|
| S1 真人摆了 1 或 2 颗 | `events.length - 1` | 未摆子、电脑正在摆子、已进入 S2 |
| S3 真人尚未摆白 | 移除最后的 ADD_TWO，回到 S2 | 无权移除 S1 的三颗棋 |
| S3 真人已摆白 | 移除最后的白子，保留 ADD_TWO | S4 已交接后禁止撤 |
| S5 人机 | 逆序找最后一条 `phase=S5, type=PLACE, actor=P1`，其数组下标就是 k。连同后续电脑回应一起移除 | 找不到这条记录就禁用。不能单独撤掉电脑定色后的第一颗白棋 |
| S5 同机 | 显示上一手姓名与请求人，由另一方在 Allow Undo / Keep Move 中选择。同意才令 `k=events.length-1` | 最后一条必须是 S5 的 PLACE，拒绝无变化 |
| S2、S4、END | 无合法 k | 按钮禁用，命令同样拒绝 |

人机 Undo 允许发生在电脑搜索或最短观察期。先使任务和延迟计时器失效，再执行回退。若等待期间另一标签已经改局，冻结旧局并进入冲突恢复。Undo 不重播历史音效。

### 5.3　和棋、认输、退出与帮助

| 操作 | 条件与状态变化 |
|---|---|
| Offer Draw | S5 当前人类、双方已行动、当前前缀未提过和。先提交 `offeredAt` 元数据，再发起询问。刷新时未回答请求视作拒绝，仍记作已提议 |
| 接受或拒绝 | 同机由另一方作答。电脑只有在空点 ≤10 且黑白双方精确一步胜点集合皆空时接受。拒绝不换手。接受将结局设为 agreement，不画胜线 |
| Resign | S5 当前人类二次确认，另一席胜，结果为 resign。取消保留原局。S1–S4 仅能选择离开 |
| New Game | 未完局先显示 Leave this game?。Keep Playing 恢复原局并重算必要任务。Leave Game 才删除存档并进入设置。Resume 页面同样保护存档 |
| Help / More | 模态打开时锁棋盘、取消活动任务、记录返回焦点。关闭后按当前状态调度。主题和声音直切不打开阻塞性弹窗 |
| 终局 | 取消全部任务和等待，清除未完成记录，保留当前结果视图。仅五连画线，读屏先报结果再提示可复玩。终局不得 Hint 或 Undo |

<a id="sec06"></a>

## 06　可重放的完整示例

下面是有效的未完成存档。A 为 P1，B 为电脑。H8、I8、H9 后，电脑选择追加 G7、J9，再由 P1 选白。序列化坐标全部使用 §03 的零基索引。

```json
{
  "schemaVersion": 1,
  "gameId": "4e704838-a0bd-483b-81bd-73ca80382aab",
  "revision": 7,
  "mode": "cpu",
  "difficulty": "hard",
  "opener": "P1",
  "seed": 20261218,
  "events": [
    {"type":"PLACE","phase":"S1","actor":"P1","at":112,"stone":1},
    {"type":"PLACE","phase":"S1","actor":"P1","at":113,"stone":2},
    {"type":"PLACE","phase":"S1","actor":"P1","at":127,"stone":1},
    {"type":"ADD_TWO","phase":"S2","actor":"P2"},
    {"type":"PLACE","phase":"S3","actor":"P2","at":96,"stone":2},
    {"type":"PLACE","phase":"S3","actor":"P2","at":129,"stone":1},
    {"type":"CHOOSE_COLOUR","phase":"S4","actor":"P1","stone":2}
  ],
  "offeredAt": []
}
```

| 恢复的前缀 | 棋子数 | 正确的界面和任务 |
|---|---:|---|
| 第 3 个事件后 | 3 | S2 · P2 选色或追加，仅派发一次开局决策 |
| 第 4 个事件后 | 3 | S3 · P2 摆白。必须从已决定追加的分支继续 |
| 第 5 个事件后 | 4 | S3 · P2 重算剩余黑点，G7 已经固定，不能重摆白棋 |
| 第 6 个事件后 | 5 | S4 · P1 选色，棋盘只读，不显示追加按钮 |
| 第 7 个事件后 | 5 | S5 · P1 下第 6 手白棋。Hint 可用，Undo 不可用，无电脑任务 |

在此基础上 P1 再下 F8（110），revision 到 8。若电脑已回应则到 9。此时 Undo 保留 7 项事件，revision 到 10。若电脑尚未回应即 Undo，则到 9。两条路径的盘面相同，但旧消息都没有资格提交。

<a id="sec07"></a>

## 07　局部搜索与三档棋力

### 7.1　搜索数据结构和候选生成

- Worker 接收已验证的棋局副本，以 `Uint8Array(225)` 存棋子。预计算每点的四条全线、八条射线和半径 2 邻域。15 横、15 竖、29+29 条斜线共 88 条，其中 72 条长度至少 5。短线不参与五连评分。
- 每次搜索通过 `make / unmake` 成对更新棋子、占用数、候选邻接计数和穿过该点的四条线分。深度搜索用 `try/finally` 确保截止时间中断也恢复。调试构建逐层断言恢复前后的棋盘和分数一致。
- 在根和所有实际展开的搜索节点先查双方所有空点的精确胜点集合。允许增量维护，但结果必须和全盘枚举一致。获胜、唯一必防和多胜点防御先于普通候选截断。叶节点至少先处理已成五与当前一步可胜。
- 没有强制动作时取与任何棋子切比雪夫距离 ≤2 的空点。若为空则使用全部空点。空盘先用中心 H8，作为测试和布局失效时的确定性选择。无合法点时返回终局，不生成伪坐标。

**优先级**　先取己方精确胜点。若没有，对方只有一个胜点时 Medium、Hard、Hint 强制封堵。Easy 按设定概率决定是否防守。若对方胜点多于一个，模拟防守并按剩余对方胜点数递增排序，等价时再比较自身威胁。模拟补成六连的点在该方向没有成五分。

### 7.2　棋型识别与评分约定

对每条含己方棋子的长度 5 窗口，排除内部有对手的窗口。用“方向、参与的己方点集”组成组键，合并重叠窗口的完成点。对同一直线的所有补点检查窗口两端，扩展成六连的方向剔除。只沿当前分析方向判该组，不能把另一方向获胜算进来。

| 类型 | 定义与去重 | 分值 |
|---|---|---:|
| 活四 | 同一组四子有至少两个不同的合法恰五补点 | 100,000 |
| 冲四 | 同一组四子仅一个恰五补点，包括跳四 | 10,000 |
| 活三 | 有一步非终局扩展可形成活四，连续或跳空均可 | 1,000 |
| 眠三 | 无活四扩展，至少一处扩展可成冲四 | 100 |
| 活二 | 存在可形成活三的两子组合 | 10 |

同组只保留最高类别，不累加其子集。不同方向的两个立即威胁若不存在一个共同封堵点，增加 20,000 分，每个落点最多一次。此项是初始启发值。候选排序使用 `10 × attack + 11 × defence`，叶点评估使用当前行动色的威胁总分减对方总分，不把排序放大系数带入选色容差。静态分截断在 ±10,000,000，已证胜为 `100,000,000 - ply`，已证负取反，和棋为 0。优先快胜、延迟必败。

实现时预先按线型生成候选掩码，在线只复核有关组和边界。禁止对子树每个空点再递归枚举整盘三次。根节点全扫与低开销静态保底优先完成，随后才扩展昂贵棋型。

### 7.3　难度和预算

| 档位 | 常规搜索策略 | 单任务计算预算 | 含观察时间的 P95 目标 |
|---|---|---:|---:|
| Easy | 取一步胜。唯一必堵点按 80% 封堵。漏防时排除该点，从非堵点前 5 按 5、4、3、2、1 抽样。没有替代点则防守 | 80 ms | 500 ms |
| Medium | 两层 Negamax，含电脑本手与对手最佳回应。每层普通候选上限 12，强制点单列 | 300 ms | 700 ms |
| Hard | 连续冲四搜索加迭代加深 Alpha-Beta。普通候选至多 14，目标 4–6 层，强制线至多 10 个半回合 | 1,000 ms | 1,500 ms |
| Hint | 固定采用 Medium 策略，视角为当前人类。不限次数，不调用 Easy 漏防 | 300 ms | 不加人工观察延时，受 2 秒总上限约束 |

```text
chooseMove(position, limits):
    build legal fallback and both exact-win sets
    resolve own win and mandatory blocks for this level
    rank remaining candidates and preserve the best static move
    if Easy: draw from the eligible weighted prefix
    if Hard: try a bounded forcing proof for a winning root move
    for depth in 1..targetDepth:
        search every eligible root move with the remaining budget
        on interruption: discard this incomplete depth and stop
        keep the completed best move, score and principal variation
        stop on a proved win
    return the deepest completed result or the preserved static move
```

**Hard 的证明边界**　连续冲四搜索优先试会产生下一手精确胜点的进攻。每次检查防守方有没有立即反胜、合法封堵及强制反击。两个互异胜点且对方无反胜时才可判定无法一手同时封住。防守分支必须完整验证，未搜索完、被普通候选截断或超预算只能返回 UNKNOWN。强制线最多用总预算的 25%，余额用于普通搜索。启发式高分不作为必胜证明。

**置换表**　每次 Hard 任务单独初始化最多 16,384 个条目。保存盘面指纹、可复核的压缩棋盘、行动色、搜索类别、剩余深度、分值、EXACT / LOWER / UPPER 与最佳走法。可按每点 2 bit 打包，225 点需 57 字节。使用定长数组，表预算上限 2 MiB。碰撞或搜索类型不同视为未命中。深度不足只用于排序，写入时按原始搜索窗口定界。胜负距离按节点归一化。中断节点不写完整值。

**可重复性**　每局存一个 32 位无符号 seed。用稳定的字节序编码种子、算法版本、行动阶段、事件前缀及用途标记，为开局、同分和 Easy 抽样派生独立随机序列。测试固定 PRNG（如 Mulberry32）和遍历次序，按坐标稳定破同分。抽样候选不足 5 个时取权重前缀再归一化。重放不依赖随机数。限时搜索跨设备可能完成不同深度，算法回归用固定节点数与已完成深度复现，发布测试使用真实时钟。

### 7.4　电脑的 Swap2

1. **A 摆三子**　内置至少八种不同的黑白黑三元组。以 H8 为中心做旋转或镜像，排除越界、重复及对称重复，黑子交换位置按同一布局去重。测试要确认至少八个布局等价类。按 seed 选布局，每次只提交下一颗。无可用布局时使用 H8、I8、H9。中途恢复先匹配已有前缀，不能覆盖已落棋子。
2. **B 作决定**　按“白方下一手、分数从黑方看”的统一视角计算 V。若调用返回白方视角的 Negamax，必须取负。直接选黑价值 V，直接选白价值 −V，最优为 |V|。相等按种子决策。
3. **B 评估追加**　根据白点与随后黑点的启发分生成有序对，排除重复。按 Easy / Medium / Hard 至多评估 4 / 12 / 24 对，分别取静态、1 层、最多 2 层。追加局面 j 的保守价值为 `min(Vj,−Vj)=−|Vj|`。直接选择和追加必须采用相同已完成评估深度，并共享一次预算。先完成静态基线，逐层比较已完整评估的组合。
4. **平衡局面的变化**　最优直接价值减最佳追加价值 ≤100 分时，两类行动按 seed 等概率抽取。Easy 阈值 500 分。当 V=60、最佳 Vj=−30 时差为 90，可追加。V=90、Vj=−30 时差为 120，Medium 和 Hard 直接选黑。无完整追加候选则直接选色。
5. **执行追加**　ADD_TWO 提案可带白黑两点计划，计划只在任务层暂存。提交 ADD_TWO 后按新版本逐颗检查并提交，每一步都是独立请求。若重载后没有计划，S3 只能继续追加，已落白子固定，只需重算未落的黑点。不得回退到 S2 代玩家重选。
6. **A 最终选色**　S4 仅比较 V 与 −V。无论谁选色，选色任务只提交 CHOOSE_COLOUR。若电脑随后执白，下白棋必须另发任务。

**首发开局库候选**　供工程建立固定数据和回归测试。依次为黑、白、黑。下面八组已按八种正方形对称变换及黑子交换去重。棋力平衡仍须通过配对对弈验证，不要求人类玩家使用这些布局。

| 编号 | 位置 | 编号 | 位置 |
|---|---|---|---|
| B01 | H8、I8、H9 | B05 | H8、I8、J8 |
| B02 | H8、I8、I9 | B06 | H8、I8、J9 |
| B03 | H8、I8、G9 | B07 | H8、I8、J10 |
| B04 | H8、I8、G8 | B08 | H8、I8、G10 |

候选生成时将坐标平移至中心，以整数矩阵实现 4 次旋转及各自的镜像。去重键为所有变换下最小的 `(whiteIndex, minBlackIndex, maxBlackIndex)` 三元组。对称等价只影响布局抽样，重放须保留实际先后次序。

### 7.5　提示

Hint 只在 S5 真人回合可见且可用。按盘面、行动色和引擎版本缓存最近一次合法建议。稳定顺序优先于随机同分。`WIN` 对应己方精确胜点，`BLOCK` 对应封堵胜点，其他用 `BUILD`。界面分别生成 `Win at H8.`、`Block White at H8.`、`Build a line at H8.` 等文案。显示菱形虚线，按钮变成 Hide Hint。收起再打开复用同局面结果。提示不移动焦点或预览，不写档，不替用户落子。局面变化清空，计算失败返回静态合法建议。

<a id="sec08"></a>

## 08　计算线程与时间控制

### 8.1　双向消息协议

协调器在主线程持有一个专用 Worker。初始化时要求 `READY` 携带匹配的 protocol、构建号和引擎版本。任何时刻只允许一个活动任务。真人提交优先于提示，开局和普通电脑请求互斥。

```ts
type Stamp = {
  protocol: 1
  gameId: string
  revision: number
  requestId: string
  epoch: number
  phase: LivePhase
  actor: Seat
  kind: 'OPENING' | 'MOVE' | 'HINT'
}
type EngineRequest = Stamp & {
  record: RecordV1
  level: Level
  budgetMs: number
  plan?: number[]
}
type Proposal =
  | { type: 'PLACE', at: number, stone: Stone }
  | { type: 'CHOOSE_COLOUR', stone: Stone }
  | { type: 'ADD_TWO', plan: [number, number] }
  | { type: 'HINT', at: number, reason: 'WIN' | 'BLOCK' | 'BUILD' }
type EngineReply = Stamp & (
  | { status: 'ok', proposal: Proposal, depth: number, elapsedMs: number }
  | { status: 'failed', error: 'BAD_INPUT' | 'NO_MOVE' | 'ENGINE_ERROR' }
)
```

- 每个请求传递只含当前局的已验证记录副本，不含偏好或 DOM。Worker 以同一规则重放并校验请求阶段，用局部棋盘搜索。`budgetMs` 包含重放和初始化成本。消息不接收脚本、URL 或任意 HTML。
- `OPENING` 仅对应 S1–S4，允许的提案由当前棋局决定。`MOVE` 仅 S5 电脑 PLACE。`HINT` 仅 S5 真人、level=medium、返回 HINT。Hint 不得经由 PLACE 提交。
- 结果到达时校验结构、协议、Worker 实例代数、活动请求全部 Stamp 字段、当前局面、可见性、模态、未超时和合法性。旧任务静默丢弃。当前任务返回非法动作按线程故障处理，不能调整坐标后直接下棋。
- 在最短观察时间结束时和持锁提交前各检查一次。同一个请求只采纳第一条通过校验的结果。重复包、终局后包和已过期计时器均不得改变局面。每次新任务和重试都产生新 requestId。

**调用方的拒绝策略**　系统先对消息分类。识别为旧实例或旧请求的包直接忽略，不能触发当前任务的故障回退。若请求匹配却返回错误棋色、越界点、重复落点或非法计划，拒绝整份提案，重新计算。开局计划的两点必须互异且为空。主线程运行的同一规则校验是最终裁定者。

### 8.2　取消与旧消息

```mermaid
sequenceDiagram
    participant P as 玩家
    participant M as 主线程
    participant W as 计算线程
    participant S as 本地存档
    P->>M: 确认第六手
    M->>S: 写入版本 8
    M->>W: 请求 A，版本 8
    P->>M: Undo
    M->>M: 作废 A 并取消计时器
    M->>W: 终止旧计算
    M->>S: 截断历史并写入版本 9
    W-->>M: 队列中残留的 A 结果
    M->>M: 丢弃旧结果
    M-->>P: 保持玩家回合
```

`invalidate(reason)` 先递增 epoch，清除活动任务和已排定的提交，再按需 `terminate()`。计算密集的同步循环无法及时处理新消息，不能只发 CANCEL 然后等待应答。Worker 终止后可按需重建。主题切换和普通重排不取消电脑任务。复玩、悔棋、覆盖存档、模态、隐藏、离开、冲突或销毁视图均作废相关任务。

### 8.3　预算和故障路径

| 时点 | 处理 |
|---|---|
| T0 | 进入可执行的电脑回合或收到 Hint。记录单调时钟，设绝对截止 T0+2,000 ms。立即显示行动者或思考状态 |
| 开始搜索 | 以档位预算、该任务尚余计算额度和总期限扣除保底时间三者最小值下发。Worker 用本地单调时钟计时，不能直接比较两端的相对时间戳 |
| 工作中 | 每批候选、递归入口和昂贵模式扩展前检查截止。根节点先生成合法保底。任务提前完成时，电脑动作最早在 T0+250 ms 展示。Hint 立即展示 |
| 异常 | error、messageerror、协议异常、无响应或非法结果先作废旧请求。重建并重试一次，扣除已耗时间。无预算时只做恢复探测，不重启深搜 |
| 最迟 T0+1,600 ms | 仍无合格结果则终止等待，在主线程分片执行保底。每片目标 ≤4 ms，用新事件循环任务让出主线程。优先扫描一步胜和必须封堵点，再作静态排序 |
| T0+2,000 ms | 正常前台必须已有合法动作或明确回退。为保底预先取得至少一项合法动作。超限计作发布失败。浏览器调度停顿也计入测试，不能用前台卡顿掩盖超时 |

主线程保底复用领域层和低开销评分函数，不导入完整树搜索。开局故障时 S1 取合法布局前缀，S2 或 S4 直接静态选色，S3 只能完成剩余布置。持续故障显示 `Computer strength reduced.` 和 Retry。Retry 恢复成功只作用于后续任务，不能替换已落棋。支持平台出现可重复降级时阻止发布。

### 8.4　静态文件和断网

Vite 生产构建采用 `import EngineWorker from './engine.worker.ts?worker&inline'`，由包装层统一 `new EngineWorker()`。Worker 入口构建为自包含脚本。禁止运行时动态导入、额外开局文件、远程音频或字体。生产包检查 Worker 可从内存重建，不能依赖 HTTP 缓存碰巧命中。内联内容随父 JS 的内容哈希一并失效。若手动创建 Blob URL，必须管理其生命周期，终止后释放。

断网测试从 **生产包已握手** 开始，先禁用网络，再终止 Worker，执行 Hard 落子、Undo、Hint、换主题和 Play Again。确认重建成功、无网络依赖、未退化。刷新页面时若离线没有缓存，恢复入口不在本版保证范围。

<a id="sec09"></a>

## 09　本地存档、冲突与恢复

### 9.1　存储协议

| 键或资源 | 内容 | 生命周期 |
|---|---|---|
| `gomoku-arena:game` | §06 的 RecordV1 JSON，最多一局。限制 64 KiB UTF-8 作为异常数据保护 | 开局写空历史，每次棋局确认后更新。胜、和、认输、确认离开时删除 |
| `gomoku-arena:preferences` | `schemaVersion:1`、`theme:system/light/dark`、`sound:boolean`、`lastMode:cpu/local`、`lastLevel:easy/medium/hard`、`lastOpening:basic/swap2`、`lastFirstPlayer:P1/P2` | 首次使用系统主题，默认 `basic`（Classic）与 `P1` 先手。仅更新变化字段，保留上一次电脑难度 |
| `gomoku-arena:write` | Web Locks 的同源独占锁名，不是数据键 | 所有协作的页面版本使用同名短锁，不跨用户思考、动画或线程计算持锁 |

键名不随版本变化，版本在对象内部。发布新版本时旧标签仍能察觉记录变化。不得调用 `localStorage.clear()` 删除整个站点内容。读取、序列化和写入均需捕获异常，区分权限、容量、格式、未来版本及并发冲突。

### 9.2　多标签页写入协议

单次 `setItem` 不提供“读版本后再写”的互斥保证。使用 `navigator.locks.request` 的独占区覆盖整个读、比较和写入操作。`storage` 事件用于通知，不能替代锁。适用范围是同源、同存储分区、遵循本协议的页面。

```text
commitToStorage(expected, next, guard):
    request exclusive lock "gomoku-arena:write"
    inside lock, without awaiting any more work:
        if guard has expired: return CANCELLED
        current = read game key and validate
        if current is corrupt or too new: return PROTECTED
        if token(current) != expected: return CONFLICT
        if next ends the game: remove only the game key
        else: write the full next record with a single setItem
        update this tab's confirmed token and snapshot
        return SAVED
```

- 令牌采用 `(gameId, revision)`，空盘存档缺失用 ABSENT。新建时预期 ABSENT，续局时携带已读令牌。旧页看到删除或不同 gameId 也必须冲突。一次失败不可自动应用到新盘。
- 对原局有写权限的两页若同时看到版本 8，先进入锁者写到 9，后者重读后放弃。收到 `storage`、`pageshow` 或重新可见时重读真实值，事件可能滞后。发现变化立即停止线程和待写任务，显示 Reload Game。用户确认后重放最新局，若已删除则返回设置。
- 偏好也在同一短锁内读最新值并合并变化字段，禁止用旧偏好整包覆盖。一次操作涉及两个键时以棋局为优先，偏好失败单独提示。清除操作二次确认，锁内复核版本后分别删除两键。部分失败要逐键报告，不能声称已全部清除。
- 无 Web Locks、存储权限被拒或锁请求异常时，禁止无锁覆盖共享记录。明确显示 `Saving is unavailable. You can still play.`，允许本页在内存继续。已有可读档可只读加载为内存副本。权限恢复后也须重新核对基线，不自动上传内存分支。标准支持环境须通过正常持久化路径。
- 若删除因权限或配额问题失败，显示旧记录可能仍存在并提供重试。本页不恢复刚结束的旧盘。不能保证在持久化完全不可用时跨刷新记住删除意图。

### 9.3　验证、版本和生命周期

1. 解码前先检查长度。解析后白名单校验 schema、枚举、模式和难度匹配、ID、非负安全整数、32 位种子、事件数量及 `offeredAt` 去重与范围。按字段构造新对象，不把外部记录直接合并进运行对象。
2. 从原始配置开始逐事件验证与重放。检查行动者、重复点、颜色、所有阶段转移、定色次数及终局。逐一校验提和前缀属于 S5 人类回合。拒绝棋谱末尾已终局、重复选色以及任何终局后的事件。
3. 已知旧版由显式迁移函数在内存中转换，验证前后棋局一致后，持锁复查旧记录再写。1.0 仅定义 v1，不猜测旧格式。损坏或更新版本时保留原始值，显示 `Can't restore this game. Start a new game.`。可另开内存新局，明确确认清除后方可覆盖受保护记录。
4. Resume 只恢复已确认棋局与偏好。清除提示、视口临时状态和模态。若轮到电脑则调度一次。隐藏时终止任务，后退缓存或重新可见时复核令牌。用 `activeJob` 去重多个恢复事件，禁止依赖 unload 才保存。
5. 终局或明确离开移除存档后，界面只保留内存结果或入口。复玩由当前内存 opener 计算下一局起始席位。刷新没有终局历史，直接回设置。

<a id="sec10"></a>

## 10　响应式棋盘、触控与键盘

### 10.1　布局决策

测量容器实际 CSS 宽高，扣除安全区，使用 `ResizeObserver` 合并尺寸事件，每帧最多一次布局提交。高度基于可见视口和动态视口单位，必要时回退至普通视口。系统显示比例和 DPR 不参与棋规坐标。

| 条件（按顺序判断） | 版式与尺寸 |
|---|---|
| 宽 ≥960 且高 ≥600 | 内容上限 1,200，左右内边距至少 24，栏距 24，侧栏 `clamp(280px,26vw,320px)`。棋盘边长取 760、扣去侧栏和留白后的宽、可用高三者最小值 |
| 宽 600–959 且高 ≥600 | 内容宽 ≥716 时双栏，420 棋盘 + 240 侧栏 + 56 总留白。否则单栏。竖屏平板棋盘上限 680 |
| 短横屏且宽 ≥484 | 可容纳 260 棋盘、192 操作区、32 留白时采用紧凑双栏。过矮允许纵向滚动，不能裁掉选色和退出入口 |
| 其他 | 手机或窄分屏单栏，工具栏、回合和棋色、棋盘、主要操作依次排列。以 320 CSS px 为下限，页面不横向滚动 |

紧凑双栏须同时满足宽大于高、宽度至少 484，且宽度或高度中至少一项小于 600。容器不足时优先让操作区换行并允许纵向滚动。主题切换、提示出现和电脑状态改变不能改变棋盘外框。对实际几何变化递增 geometryEpoch，清触屏预览和活动手势，保留对局、焦点坐标和当前缩放等级。

### 10.2　同一套几何用于绘制和命中

SVG 基准为 `viewBox="0 0 15 15"`。交叉点中心是 `(x+0.5, 14.5-y)`。最外一排与外框相距半格。底层 SVG 绘棋盘和棋子，上层同尺寸 HTML grid 提供语义与键盘。两层共享同一缩放和平移参数，装饰层 `aria-hidden="true"`。不能为每次移动重新挂载整盘。

将 `clientX/clientY` 通过棋盘内容组 `getScreenCTM().inverse()` 转回 SVG 内部坐标，包含布局、缩放和平移。矩阵为空、不可逆或值非有限时拒绝操作。使用下面的函数取得逻辑索引，平局按较小索引。先选中交叉点再检查占位。

```ts
function hitIndex(u: number, v: number): number | null {
  if (!Number.isFinite(u) || !Number.isFinite(v) ||
      u < 0 || u > 15 || v < 0 || v > 15) return null
  const closest = (q: number) => Math.max(0, Math.min(14, Math.ceil(q) - 1))
  return closest(15 - v) * 15 + closest(u)
}
```

例如 `(0.5,14.5) → A1`，`(7.5,7.5) → H8`，`(14.5,0.5) → O15`。精确交界 `(1,14)` 的四个候选为 A1、A2、B1、B2，应选 A1。半格之外返回空。命中已占位只显示 `That spot is taken.`。

### 10.3　手势状态机

- **开始**　用容器级 Pointer Events 记录 pointerId、pointerType、起点、开始索引、会话和几何版本。仅主指针、鼠标左键和真实棋盘区域可启动。按钮与弹窗事件不能冒泡成棋盘输入。
- **移动**　记录是否曾跨格、出现第二指、滚动、系统取消、失去捕获或移动超过 8 CSS px。任意一个成立即锁定为非落子手势，即使移回原点也不可提交。放大时可转为拖动平移。抬手前不改棋局。
- **结束**　仅在按下和抬起同点、同回合、同几何、无取消时接收。鼠标悬停预览，单击提交。触屏或笔第一次点空点只设预览，另点替换，再点同一点确认，无超时。切换输入类型先清预览。原生兼容 click 不得再次派发棋步。
- **防穿透**　提交后作废已按下的其他指针。对鼠标重复点击结合 `detail`、上次位置和短时换手保护去重，同一次点击序列不能为下一位落子。触屏第二次确认与鼠标去重分开。语义按钮激活进入独立的可访问命令路径，与已有指针提交去重。
- **视野**　普通状态允许页面纵向滚动和浏览器双指缩放。精确模式中保留 pinch-zoom，单指拖动用于平移。按手势开始前的模式配置 touch-action。格距 `外框宽 / 15 < 24` 时强调 Zoom in，精确模式倍率至少 `max(1, 32 × 15 / 外框宽)`。边缘限制在棋盘范围，提供四向平移和 Show full board。电脑落点与键盘焦点移出视野时只做必要平移。
- **键盘**　grid 仅一个 Tab 入口，内部 roving tabindex。方向键移动一格，到边缘停止，初次 H8，之后记忆焦点。Enter 或 Space 提交合法点，忽略重复 keydown 和随后的合成点击。Esc 优先退出最上层模态，其次取消预览。禁止全局劫持 Tab 或缩放键。

<a id="sec11"></a>

## 11　界面状态、可访问性和声音

| 阶段 | 组件与英文反馈 | 焦点和保护 |
|---|---|---|
| 初始 / 恢复 | Gomoku Arena、How to Play、Start Game 或 Resume Game，列出模式、难度、下一步 | 双人隐藏难度。帮助说明恰五及换色，关闭不改变棋谱 |
| S1 / S3 | Opening · 1 of 3 或追加步骤，姓名与 Place a black stone. 等逐步文案 | 未定色不显示玩家执黑。提供 Why am I placing both colours? |
| S2 / S4 | Choose your colour、Play Black、Play White。仅 S2 有 Add Two Stones | 焦点转向选择标题，包含行动者。棋盘可阅读不能落子。CPU 选择时不展示可点击选项 |
| S5 | You / Computer 或 Player 1 / Player 2、当前棋色、上一手、Undo、Hint、New Game、More | 同机换手显示 Pass to Player 2 等，无额外确认。电脑思考锁落子，符合条件的 Undo 仍有效 |
| 终局 | You win!、Computer wins、Player 2 wins! 或 It's a draw.，Play Again 与 Game Setup | 结果面板替换操作区，不覆盖棋盘。胜线与最后一手可复查 |

所有可见文字、错误和读屏模板集中在 `en-GB.ts`，用坐标、姓名和棋色参数生成，不在组件拼接不同语言。HTML 通过文本节点写入。将 `grid → row → gridcell` 行列顺序按屏幕从上到下排列，每点有 `H8, empty` 或 `G7, white, last move` 等标签。使用单个礼貌播报区合并同一次提交产生的定色、电脑坐标和下一回合，不能一次重读 225 格。弹窗限制焦点并在关闭时返回触发控件，原控件消失时转到新阶段标题。

### 11.1　设计令牌与验收

| CSS 变量 | Light | Dark | 用途 |
|---|---|---|---|
| `--page` | `#F5F6FF` | `#0D102B` | 背景 |
| `--ink` | `#171B42` | `#F5F6FF` | 文字 |
| `--board` | `#D7E1FC` | `#252D57` | 棋盘 |
| `--line` | `#126278` | `#8F9CD8` | 棋线 |
| `--action` | `#4526B9` | `#37F4ED` | 主操作 |
| `--on-action` | `#FFFFFF` | `#0D102B` | 按钮文字 |

黑白棋固定 `#050716` 与 `#FFFFFF`。黑子深盘描边 `#AAB5F6`，白子浅盘描边 `#334584`。棋子直径取格距的 85%。最后一手反色环、提示虚线菱形、焦点四角框、胜线描边和贯穿线互相区分。文字基准 16 px，常用按钮至少 44×44 CSS px。WCAG 2.2 AA 验收覆盖文字 4.5:1、必要图形 3:1、焦点、键盘、读屏、200% 缩放和小目标等效放大路径。

首访用系统配色，用户手选优先。系统偏好变化仅在 system 模式响应。落子 120 ms、胜线 360 ms，减少动态效果时改为静态。音效默认关闭，经用户操作后创建或恢复 AudioContext，以短振荡器和增益包络合成落子与终局音，结束后释放节点。设备拒绝声音时继续游戏，不能靠声音单独传递结果。

<a id="sec12"></a>

## 12　验证策略、固定局面与验收追踪

### 12.1　分层测试

| 层级 | 方法 | 通过条件 |
|---|---|---|
| 领域单测 | 固定棋谱和纯函数表驱动。独立判定器扫描全盘每一条极大连续段，不复用最后一手算法 | 全部合法状态转移、拒绝分支、胜负优先级及 Undo 边界通过 |
| 属性测试 | 固定并保存随机种子，生成合法对局和非法扰动，失败时缩小为最短棋谱 | 前缀重放等价，镜像旋转不改变输赢，Undo 后状态等于目标前缀，拒绝命令前后逐字节相同 |
| 引擎验证 | 将增量棋型与全量扫描对照。注入截止时间以及中断，比较开启和关闭缓存的浅层结果 | 不越界、不改输入盘面、不返回已占点。被中断的搜索不会污染下一请求 |
| 应用集成 | 替身时钟和消息通道注入乱序、重复、晚到、错误格式、线程崩溃及写入失败 | 一次输入最多一条合法棋谱事件，旧消息无副作用，降级和重试有上限 |
| 浏览器端到端 | Playwright 对生产构建执行点击、触屏、键盘、切后台、双标签、断网、页面恢复 | 结果与棋谱一致，无隐藏输入、外部请求、重复落子或未处理异常 |
| 人工验收 | 实际品牌浏览器、真机、读屏和目标用户完成任务 | 满足 §13，保存逐项证据。自动化结果不能代替真机和用户测试 |

### 12.2　可复现满盘用例

用以下构造复核 R-07，避免随机棋谱中途提前结束。x、y 和坐标均按 §03。

1. 盘面 D 的黑点满足 `(x + 2*y) % 4 < 2`，其余白。得到 113 黑、112 白。拿掉 A1 黑子，保留为最后一手。
2. 盘面 W 从完整 D 开始，将 A1、A3 改白，C1、D1 改黑。拿掉 C1 黑子，保留为最后一手。
3. 对两个盘面分别把剩余黑点与白点按索引升序排序。从 112 个黑点和 112 个白点中轮流取点。前三颗由 A 摆，B 选白。其后按 S5 正常落子。每一步都必须尚未终局。
4. 第 225 手由黑方补回预留点。D 中 A1 不成五，结果 full。W 中 C1 补成 B1–F1 的恰好五连，结果 five。两者都没有剩余空点，不能先判和。

### 12.3　PRD 需求与验收映射

| 需求 | 技术设计 | PRD 用例 | 关键断言 |
|---|---|---|---|
| R04、R05 | §04、§06、§07.4 | R-01、R-02 | B 直接选两色、B 追加后 A 选两色。双人和两种人机布子顺序各跑四分支，白方第 4 或第 6 手 |
| R01、R02 | §03–04 | R-03、R-04 | A1 首手合法。越界、重复、选色时落子均拒绝。A1–E1、O11–O15、A1–E5、A15–E11 黑白各跑 |
| R02 | §04.2 | R-05、R-06 | D8、E8、F8、H8、I8 补 G8 仅成长连。额外 G4–G7 时只画竖线。再移除 I8 构造双五，画两线。三三、四四合法 |
| R03 | §05.3、§12.2 | R-07 | 两组满盘、双方同意和拒绝、电脑提和阈值 10 与 11、存在立即胜点、认输确认与取消 |
| F01、F02 | §02、§05、§09 | E-01、E-02 | 起始默认值、继续原局、离开前确认、终局再战交换 opener、回设置重置 opener |
| F03 | §05.2 | F-01、F-02 | S1、S3 可撤边界，选色不可回退。人机思考前后、双人同意与拒绝、终局禁止撤回 |
| F04、A05 | §07.5、§08 | F-03 | 一步胜、唯一防点、普通局面提示。连续显示和收起无棋谱变化，改投别处后清除 |
| F05、D03 | §08、§10 | F-04、E-02 | 支持同点二次确认，跨格和滚动不提交。Undo → New Game → Keep Playing 后等两秒并注入迟到响应 |
| D01、D02、D04、D05、C01 | §10–11 | D-01 | 横竖屏、分屏、双主题、语义顺序、读屏和焦点恢复、减少动效、声音禁用、英文文案 |
| A01、A02、A03、A04 | §07–08 | Q04 棋力专项 | 固定棋谱、加权抽样、开局三选择、配对自对弈、超时中断与恢复 |
| E01、E02 | §08–09 | E-01、E-02 | S2、S3 白子后、S4、电脑回合重载，拒绝存储、损坏、跨版本、双页竞争与线程重建 |
| Q01、Q02、Q03、Q04、Q05 | §12–14 | 全量回归 | 所有正式环境和度量都具有可查证记录，不能跳过任一必要环境或用例 |

### 12.4　额外故障注入

- 让同源两个页面在相同 revision 同时落不同点，断言恰一页提交、另一页冻结。重复测试一方刚退出或刚重开的情形，旧页不得复活已删除记录。
- 次序覆盖 `worker reply → 等待展示 → Undo`、`Hint → 真人提交 → Hint 返回`、`取锁等待 → 隐藏 → 重新可见`、`打开帮助 → 同页取消 → 旧回复到达`。核对事件、声音、计时器和当前指令。
- 人工注入不支持的 schema、重复点、错误 actor、超大记录、未来版本与写入异常。比较原始数据前后内容，确认受保护记录没有被旧包覆盖。
- 开局策略边界用正负 V、差值 100/101 和 500/501、空候选、预算耗尽与反射布局分别验证。使用真实引擎证明三类 B 决策均可到达，不能只依赖模拟选择。
- 用可控随机源遍历 100 个等距概率点，验证 Easy 在唯一必防且有替代点时恰有 80 个命中。另测候选不足 5 个、只有 1 个空点、同时有己方胜点时的优先级。

<a id="sec13"></a>

## 13　兼容性与正式发布门槛

### 13.1　环境矩阵

N、N−1 指冻结候选构建当天的稳定主版本和上一主版本，记录实际补丁、系统、硬件和构建号。优先使用可安装的真实组合，不虚构不可安装的系统与浏览器配对。矩阵变动纳入发布评审。

| 平台 | 浏览器版本范围 | 必测 CSS 视口和输入 |
|---|---|---|
| Windows 11 | Chrome、Edge、Firefox 各 N / N−1 | 1280×720、1366×768、1920×1080，键鼠、125% 系统显示、200% 页面缩放 |
| macOS 当前和上一代 | Safari、Chrome、Firefox 各 N / N−1 | 1280×800、1440×900、2560×1440，键盘、触控板和 Retina |
| iPhone | 当前及上一代 iOS Safari，当前 iOS 的 Chrome 稳定版 | 模拟 320×568，真机 375×667 或相近小屏、390×844 及大屏，横竖互换 |
| Android 手机 | 当前及前两代 Android，Chrome N / N−1，当前系统 Samsung Internet 与 Firefox 稳定版 | 360×640、360×800、412×915，至少一台 4 GB 手机，工具栏伸缩和手势导航 |
| iPad | 当前及上一代 iPadOS Safari，当前系统 Chrome 稳定版 | 768×1024、820×1180、1024×1366，分屏约 375 宽、触摸、键鼠、旋转 |
| Android 平板 | 当前及上一代 Android Chrome N / N−1，当前系统 Samsung Internet 稳定版 | 600×960、800×1280、1280×800，多窗口、触控笔和旋转 |

每个列出的浏览器版本在至少一个兼容系统跑双模式、四分支、三难度、双主题、悔棋、提示、续局与终局。每个系统代际至少测主浏览器。每个列出尺寸均跑对应平台主浏览器布局回归。iOS、iPadOS、Android 手机和平板每类至少一台真机双向完整验收。CI 三引擎不能代替 Safari 或其他品牌浏览器。

附加宽度 483/484、599/600、715/716、959/960，高度 599/600，DPR 1/2/3 分别回归。验证焦点位置、四角命中、安全区和页面横向溢出。读屏组合至少覆盖 Windows NVDA 与 Firefox、Safari 与 VoiceOver、Android Chrome 与 TalkBack。测试覆盖系统主题、减少动态效果、纯键盘及浏览器 200% 缩放。

### 13.2　性能、棋力与可用性

以 4 GB Android 基准机和正式压缩构建为门槛环境。固定硬件型号、系统、电源模式、浏览器、网络条件、候选包 ID、棋谱集和种子。百分位使用升序第 `ceil(p × n)` 项，失败和超时不得从分母剔除。

| 指标 | 采样与通过标准 | 必须保存的证据 |
|---|---|---|
| 冷启动 | 20 次独立清缓存，10 Mbps 下行、100 ms RTT。到 §02 可操作绘制的 P75 ≤2.5 s。初始静态压缩响应体合计 ≤500 KiB，含内联线程 | 网络瀑布、传输字节、就绪标记及绘制记录 |
| 输入响应 | 至少 100 次合法输入，包含预览、落子、选色、悔棋和搜索中的操作。从实际输入到首个可见反馈 P95 ≤100 ms | 性能轨迹与录屏，不能用事件处理函数返回时间代替绘制 |
| 电脑响应 | 每档至少 100 个中盘，计至实际显示落子，含观察等待。P95 ≤500/700/1,500 ms，任一任务 2 秒内完成或回退 | 计算、调度、观察、渲染、完整深度、重试及降级分项 |
| 稳定性 | 连续 50 局，交替覆盖两种模式、重开、提示和悔棋。无崩溃、非法落子、遗留任务或重复监听 | 每局任务与计时器计数、堆快照趋势及失败复现记录 |
| 战术 | 一步胜、唯一防点、长连伪胜、三步强制胜各 20 局面。前三类除 Easy 有意漏防外全部正确。Hard 三步强胜至少 18/20 | 独立解答和全防守分支验证。三步按进攻、防守、进攻共 3 个半回合 |
| 难度 | 每组 100 个定色后独立局面，固定棋色下一手，同局双方互换引擎，合计每组 200 局。两组分别为 Medium 对 Easy、Hard 对 Medium，强档得分率均 ≥60% | 使用 `(胜+0.5×和)/200`。每组至少 120 分。留存版本、种子、胜和负及失败局面 |
| 易用性 | 至少 10 名未接触 Swap2 的参与者，覆盖儿童与青少年。至少 8 人无需口头帮助，90 秒内完成定色并进入 S5。记录误触和主题辨识反馈 | 获监护人许可后组织未成年人测试。匿名记录完成情况，不将测试采集代码植入产品 |
| 隐私和恢复 | 静态资源外无请求，无个人标识或敏感信息。断网、存储异常、后台、多标签、脚本异常及跨版本恢复全部通过 | 请求清单、故障注入结果及回滚演练 |

测试版可以输出本地结构化诊断字段 `build, engine, caseId, seed, depth, nodes, elapsedMs, fallback, outcome`。正式包无远程上报，无棋谱日志，不写控制台调试轨迹。性能门槛以正式包外部测量为准，测试构建用于解释偏差。

<a id="sec14"></a>

## 14　构建、部署与回滚

### 14.1　工程与流水线

采用一个 npm 项目，无常驻 Node.js 服务。仓库固定受支持的 Node.js LTS 和 npm 版本、提交锁文件，CI 通过 `npm ci` 重建。具体依赖版本在建库时锁定，必须同时满足 TypeScript、Vite、Vitest 和 Playwright 的兼容要求。应用和 Worker 均启用 strict、noUncheckedIndexedAccess、exactOptionalPropertyTypes。Vite 构建不替代独立的 TypeScript 类型检查。

| 阶段 | 约定命令 | 阻断条件 |
|---|---|---|
| 安装与静态检查 | `npm ci`、`npm run lint`、`npm run typecheck` | 锁文件不一致、越层导入、未处理异步错误、类型检查失败 |
| 规则与引擎 | `npm run test:unit`、`npm run test:property`、`npm run test:integration` | 核心用例失败、非法回放、随机失败无复现种子 |
| 生成正式包 | `npm run build`、`npm run verify:dist` | 首载超预算、额外 Worker 网络依赖、外部资源、调试入口或缺失构建标识 |
| 浏览器回归 | `npm run test:e2e`、`npm run test:a11y` | 任一必测引擎失败，错误页面、断网失败或可访问性阻断 |
| 发布候选 | `npm run bench:engine`、`npm run bench:matches`，真机和人工签核 | §12–13 任一必要项缺失、性能棋力不达标或存在发布阻断缺陷 |

上述是工程脚本接口约定，实际实现时写入 package.json。开发服务器、测试浏览器、依赖下载和报告工具仅用于开发和 CI。交付目录仅需 index.html、带内容哈希的 JS/CSS、同源图标和必要站点资源。可配置 Vite base 以支持子路径。测试报告按 `releaseId / environment / caseId` 保存输入、预期、实际、证据和负责人。候选包经验证后原样晋级，不再重新打包。

**初始传输预算分配**　以实际压缩响应体统计。建议 HTML 与 CSS 共 40 KiB，应用、规则及低开销保底共 175 KiB，Worker 在最终 JS 中的增量不超过 170 KiB，图标及静态资源 35 KiB，预留 80 KiB。分项为诊断基线，总计上限 500 KiB。内联 Worker 不重复计费，以成品网络传输为准。

### 14.2　隐私与托管策略

站点使用 HTTPS，建议分配独立源隔离其他应用的存储。所有按钮图标、样式、音效和布局随静态资源发布或本地生成。禁用远程字体、分析 SDK、第三方 iframe、远端落子和网络错误上报。所有存档与 Worker 数据按不可信输入校验。禁止 eval 和以字符串注入页面标记。

生产站点建议响应头如下。CSP 仅给 Worker 放行 blob，样式采用同源样式表、类名和 SVG 属性。开发服务器的热更新例外不得进入正式配置。

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self' blob:; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

确保 CSS、JavaScript、HTML 的 MIME 正确，生产环境实测无 CSP 违规。入口 HTML 使用 `Cache-Control: no-cache` 重新验证。哈希资源使用 `public, max-age=31536000, immutable`。先部署完整资源，验证 URL 与缓存策略，再原子切换入口。保留上一稳定包和被旧页面引用的哈希资源。

### 14.3　发布操作

1. **冻结**　记录源代码提交、锁文件、资源清单、协议、存档和算法版本。核对本次浏览器 N/N−1 清单，验证旧标签页和新包间不会覆盖不兼容记录。
2. **签核**　工程、产品、QA 审核所有证据。棋规、关键流程、存档完整性、无障碍和正式支持平台的阻断缺陷全部归零。轻微缺陷记录影响、负责人及处理方案。
3. **上线**　用正式地址在桌面和移动各完成一局。检查 Swap2、声音、刷新续局、断网重建和再战。通过本地记录和人工报告追踪，保持无产品遥测。
4. **回滚**　错误判胜、核心流程中断、非预期外传或批量丢档时立即暂停分发并切回上一稳定入口。首次发布无旧包时使用静态维护页。老包识别到新 schema 只读保护，不迁移、不覆盖。已经离线的页面无法远程替换，重新联网且刷新后才获得修复。
5. **复验**　核对入口和哈希资源一致，使用旧档、新档及无存档运行恢复测试，重放故障用例，确认兼容性后再开放。

<a id="sec15"></a>

## 15　工程交接及参考资料

### 15.1　实现先后与完成条件

| 顺序 | 交付物 | 进入下一步的条件 |
|---|---|---|
| 1 | 坐标、规则、Swap2、事件协议、重放和独立判定器 | R-01 至 R-07、两组 225 手棋谱、非法记录和回退边界通过 |
| 2 | 调度器、存档、冲突和生命周期 | 双标签竞争、版本保护、恢复、撤销、丢弃旧结果通过 |
| 3 | SVG 与语义网格、主题、声音、触控、键盘与文案 | 关键断点可操作，同机全局可完成，读屏与键盘路径可复验 |
| 4 | 搜索、开局库、提示、线程封装与故障回退 | 全模式真人和电脑路径、战术题、崩溃与断网重建通过 |
| 5 | 候选包、真机报告、棋力报告、性能记录和回滚手册 | §13 全量门槛通过，满足 §14 共同签核后发布 GA 1.0 |

这些步骤为同一个正式版本的工程依赖顺序。单步通过不能替代整体发布签核。

### 15.2　文档示例验证范围

编写本版设计时，将 §04 和 §10 中的 TypeScript 函数提取到 Node.js 做运行时断言。覆盖两种布子顺序下的四条选色路径、§06 样例的行动者与坐标、225 个中心、256 个整数边界点、四方向胜利、长连、双五，以及 §12.2 两组完整落子序列。此检查未执行项目级 TypeScript 类型检查、引擎自对弈、浏览器或真机验收。

### 15.3　核对依据

需求冻结文件的 SHA-256 为 `517c7e4587e96ce08420af0b49a0b9b8d1304fa893cd732daaf2bc64a390f671`。以下链接用于工程评审，应用运行时不需要访问。

| 设计主题 | 核对资料 | 用于判断 |
|---|---|---|
| 棋规与搜索 | [RIF 国际 Gomoku 规则](https://gomoku.renju.net/gomokurules/) · [Allis 等人的五子棋搜索论文](https://cdn.aaai.org/Symposia/Fall/1993/FS-93-02/FS93-02-001.pdf) | Swap2、精确五连与威胁搜索思想。难度权重、时间及容差按本项目 PRD 和工程设计 |
| 线程与构建 | [Vite 的 Worker 打包](https://vite.dev/guide/features#web-workers) · [Worker 构造](https://developer.mozilla.org/en-US/docs/Web/API/Worker/Worker) · [终止线程](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate) | 内联构建、Blob 同源语义、取消方式 |
| 存储并发 | [HTML Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html) · [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) · [storage 事件](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event) | 存储并发限制、排他写入与跨页通知 |
| 交互与生命周期 | [SVG 坐标矩阵](https://developer.mozilla.org/en-US/docs/Web/API/SVGGraphicsElement/getScreenCTM) · [touch-action](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action) · [页面可见性](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event) | 逆变换、缩放手势和挂起恢复 |
| 可访问性 | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [WAI-ARIA Grid Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) | 非颜色标识、目标尺寸和键盘导航 |
| 安全及测试 | [CSP worker-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/worker-src) · [Playwright 浏览器差异](https://playwright.dev/docs/browsers) | 生产 Worker 策略与真机验收边界 |

