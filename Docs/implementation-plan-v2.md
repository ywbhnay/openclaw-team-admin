# OpenClaw Admin 多节点 Sidecar 改造计划 v2

## 项目概览

将 `OpenClaw-Admin`（Vue 3 + Express 单节点管理面板）改造为**生产级多节点通讯边车 (Sidecar)**，借鉴 `openclaw-mission-control` 的 `GatewayResolver` 和多节点管理架构思想。

### 目标架构

```
主 Agent (战略大脑)
       │ HTTP API (带 HMAC 鉴权 + 幂等保护)
       ▼
┌─────────────────────────────────────────────────────┐
│              OpenClaw Admin Sidecar                  │
│                                                     │
│  ┌─────────────────┐    ┌────────────────────────┐  │
│  │  Vue 3 SPA UI   │    │   Express Backend      │  │
│  │  (监控/管理面板) │    │                        │  │
│  │  - 多节点状态    │◄──►│  ConnectionManager     │  │
│  │  - SSE 日志流    │    │  (多路 WS 连接池)      │  │
│  │  - 节点配置管理  │    │                        │  │
│  └─────────────────┘    │  ┌──────────────────┐  │  │
│                         │  │ SQLite (WAL 模式)│  │  │
│                         │  │ - nodes 表       │  │  │
│                         │  │ - 加密 auth_token│  │  │
│                         │  └──────────────────┘  │  │
│                         │                        │  │
│                         │  Internal API Router   │  │
│                         │  - HMAC 鉴权中间件     │  │
│                         │  - 幂等保护 (LRU)      │  │
│                         │  - Dispatch 端点       │  │
│                         └────────────────────────┘  │
└─────────────────────────────────────────────────────┘
       │        │        │
       │ WS RPC │ WS RPC │ WS RPC
       ▼        ▼        ▼
   ┌──────┐ ┌──────┐ ┌──────┐
   │Node-1│ │Node-2│ │Node-N│
   │quant │ │quant │ │quant │
   └──────┘ └──────┘ └──────┘
```

---

## 1. 当前代码分析总结

### OpenClaw-Admin (目标改造库)

**后端 (`server/`):**
- `server/index.js` — Express 服务入口，所有 API 路由内联，单 gateway 实例初始化
- `server/gateway.js` — `OpenClawGateway` 类，已实现：
  - 持久 WS 连接 + JSON-RPC 2.0 协议
  - Ed25519 设备签名生成与签名
  - `call(method, params, timeout)` RPC 方法 + pending request 追踪
  - 3 秒延迟自动重连
  - 30 秒心跳 (`health` 调用)
  - Challenge-response 认证流程
- `server/database.js` — better-sqlite3，WAL 模式，已有 `scenarios`/`tasks`/`backup_records` 表

**前端 (`src/`):**
- `src/stores/websocket.ts` — 单连接 Pinia store，管理 WS 状态和 RPC 客户端
- `src/stores/node.ts` — 节点 store（fetchNodes, invokeNode, 配对请求）
- `src/api/rpc-client.ts` — RPCClient 类，大量 gateway 方法包装

### Mission Control (架构借鉴库)

- `GatewayResolver` 模式：DB 查找 → 连接参数解析
- `openclaw_call` 函数：带 scope 校验的 JSON-RPC 调用
- `CONTROL_UI_CLIENT_ID` vs `DEFAULT_GATEWAY_CLIENT_ID` 区分
- `_build_connect_params` 根据 `disable_device_pairing` 切换认证方式
- `allow_insecure_tls` / `disable_device_pairing` 等连接配置字段
- `gateway_client_config` 映射：DB Gateway → 客户端连接参数

---

## 2. 融合关系对照表

| 维度 | OpenClaw-Admin (保留) | Mission Control (借鉴) | 融合方案 |
|------|----------------------|----------------------|----------|
| **技术栈** | Vue 3 + Express + better-sqlite3 | Next.js + FastAPI + PostgreSQL | 保留 Vue+Express+SQLite |
| **连接模式** | 单例持久 WS (`gateway.js`) | 按需连接 (per-call) | 改为持久连接池 (ConnectionManager) |
| **节点发现** | 硬编码单 URL | DB 存储 Gateway 配置 + Resolver | SQLite nodes 表 + 内存 Map |
| **RPC 协议** | JSON-RPC 2.0 (OpenClaw 格式) | JSON-RPC 2.0 | 保持协议，增加 `_meta` 上下文 |
| **前端状态** | Pinia 单连接 store | React Query + SWR | 改造为多节点 Pinia stores |
| **实时推送** | SSE 广播 (单连接) | WebSocket 订阅 | 按节点分流的 SSE |
| **API 鉴权** | 无 | 无 | 新增 HMAC-SHA256 + 时间戳校验 |
| **幂等保护** | 无 | 无 | 新增 LRU Cache (1000条/5分钟) |
| **连接参数** | 无 | GatewayConfig (token, scopes, etc.) | NodeConfig (ws_url, auth_token, disable_device_pairing, allow_insecure_tls) |
| **Token 存储** | 无 | DB 加密存储 | AES-256-GCM 加密存储到 SQLite |

---

## 3. 五阶段实施路线

### Phase 0：仓库复制与环境验证（0.5 天）

**目标：** 基于 `openclaw-admin-source` 创建新项目，验证构建和开发服务器。

**操作：**
1. 复制 `/home/quant/openclaw-admin-source/` 到目标项目目录
2. 安装依赖 `pnpm install` 或 `npm install`
3. 验证 `npm run dev` 前端启动
4. 验证 `npm run server` 后端启动
5. 确认 `gateway.js` 的 WS 连接功能正常工作

**验收：** 前后端均可正常运行，现有功能完整。

---

### Phase 1：底座加固 — 加密、nodes 表、NodeResolver（2 天）

**目标：** 建立安全的节点画像存储，实现节点配置解析。

**新建文件：**

| 文件 | 说明 |
|------|------|
| `server/db/crypto.js` | AES-256-GCM 加解密，`ENCRYPTION_KEY_HEX` 缺失时 throw，无静默回退 |
| `server/db/schema.js` | SQLite WAL 模式 + `nodes` 表 DDL |
| `server/node-resolver.js` | 从 SQLite 读取节点配置，解析为连接参数（借鉴 GatewayResolver） |

**`nodes` 表 DDL：**
```sql
CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  ws_url TEXT NOT NULL UNIQUE,
  auth_token TEXT,              -- AES-256-GCM 加密存储
  auth_password TEXT,           -- AES-256-GCM 加密存储（密码模式）
  disable_device_pairing INTEGER DEFAULT 0,
  allow_insecure_tls INTEGER DEFAULT 0,
  tags TEXT DEFAULT '[]',       -- JSON 数组
  status TEXT DEFAULT 'offline',
  last_error TEXT,
  last_seen INTEGER,
  created_at INTEGER DEFAULT (strftime('%s','now')*1000),
  updated_at INTEGER DEFAULT (strftime('%s','now')*1000)
);
```

**`node-resolver.js` API：**
```js
class NodeResolver {
  constructor(db)                       // 接收 better-sqlite3 实例
  resolve(nodeId)                 // 解析单个节点连接参数
  resolveAll()                    // 解析所有节点
  save(nodeConfig)                // 保存节点配置（加密 token）
  update(nodeId, updates)         // 更新节点配置
  delete(nodeId)                  // 删除节点
}
```

**借鉴 Mission Control 的 `gateway_client_config` 映射逻辑：**
- `gateway.url` → `config.url`（trim）
- `gateway.token` → `config.token`（trim，空则 null）
- `gateway.disable_device_pairing` → `config.disable_device_pairing`
- `gateway.allow_insecure_tls` → `config.allow_insecure_tls`

**修改文件：**
| 文件 | 变更 |
|------|------|
| `server/index.js` | 引入 crypto + schema + node-resolver，添加 `ENCRYPTION_KEY_HEX` 启动校验 |

---

### Phase 2：通讯心脏 — ConnectionManager 连接池（3 天）

**目标：** 将 `OpenClawGateway` 改造为 per-node 实例，由 ConnectionManager 统一管理。

**核心架构：**
```
ConnectionManager (EventEmitter)
  ├── NodeResolver (配置来源)
  ├── connections: Map<nodeId, NodeConnection>
  │     └── NodeConnection (基于 OpenClawGateway 改造)
  │           ├── ws: WebSocket
  │           ├── pendingRequests: Map<id, {resolve, reject, timer}>
  │           └── reconnect logic
  └── status: Map<nodeId, {status, lastError, lastSeen}>
```

**新建文件：**

| 文件 | 说明 |
|------|------|
| `server/node-connection.js` | 单节点连接封装（从 gateway.js 提取改造） |
| `server/connection-manager.js` | 多节点连接管理器 |

**ConnectionManager 核心 API：**
```js
class ConnectionManager extends EventEmitter {
  constructor({ resolver })

  async initialize()              // 加载所有 nodes，逐个连接
  async addNode(nodeConfig)       // 添加节点（写 DB + 建立连接）
  async removeNode(nodeId)        // 移除节点（断开连接 + 删除 DB）
  async updateNode(nodeId, updates) // 更新配置（重连）
  async callRPC(nodeId, method, params, options)  // 按节点调用
  getNodeStatus(nodeId)           // 获取单节点状态
  getAllStatus()                  // 获取所有节点状态
  async shutdown()                // 优雅关闭所有连接
}
```

**从 gateway.js 提取的关键逻辑：**
- Ed25519 签名生成与验证
- JSON-RPC 2.0 请求/响应匹配
- Challenge-response 认证流程
- 自动重连（指数退避）
- 心跳机制（30 秒 `health` 调用）
- `maxPayload: 2MB` 防御

**协议格式（保持兼容）：**
```json
{
  "jsonrpc": "2.0",
  "id": "uuid",
  "method": "sessions.list",
  "params": { "limit": 10 },
  "_meta": {
    "user": "quant",
    "memory_enabled": true
  }
}
```

**借鉴 Mission Control 的连接参数构建逻辑：**
- `disable_device_pairing=true` → 使用 `CONTROL_UI_CLIENT_ID` + token 认证
- `disable_device_pairing=false` → 使用 `DEFAULT_GATEWAY_CLIENT_ID` + Ed25519 设备签名
- `allow_insecure_tls=true` → WSS 连接使用 `ssl: new tls.SecureContext({ rejectUnauthorized: false })`

---

### Phase 3：边车网关 — Internal API（带 HMAC 鉴权 + 幂等保护）（2 天）

**目标：** 提供主 Agent 调用的无状态 HTTP 调度接口。

**新建文件：**

| 文件 | 说明 |
|------|------|
| `server/middleware/auth.js` | HMAC-SHA256 鉴权中间件 |
| `server/idempotency-cache.js` | LRU Cache（1000 条 / 5 分钟 TTL） |

**鉴权流程：**
```
请求头：
  x-internal-signature: HMAC-SHA256(timestamp + body, INTERNAL_API_SECRET)
  x-internal-timestamp: 1713945600000
  x-idempotency-key: optional-uuid

校验：
  1. 时间戳 ±300 秒窗口
  2. HMAC 签名验证
  3. 幂等键检查 → 命中则直接返回缓存响应
```

**API 端点：**
| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/internal/dispatch` | RPC 调用分发 |
| POST | `/api/internal/nodes` | 添加节点 |
| GET | `/api/internal/nodes` | 列出所有节点 |
| PUT | `/api/internal/nodes/:id` | 更新节点 |
| DELETE | `/api/internal/nodes/:id` | 删除节点 |
| GET | `/api/internal/nodes/:id/status` | 节点状态 |

**dispatch 端点请求体：**
```json
{
  "nodeId": "node-uuid",
  "method": "sessions.list",
  "params": { "limit": 10 },
  "options": { "timeout": 30000 }
}
```

---

### Phase 4：前端多节点改造（2.5 天）

**目标：** 前端从单节点改为多节点管理。

**新建/修改文件：**

| 文件 | 操作 | 说明 |
|------|------|------|
| `src/stores/nodes.ts` | 新建 | 多节点列表/状态 Pinia store |
| `src/stores/websocket.ts` | 修改 | 支持多连接选择 |
| `src/stores/node.ts` | 修改 | 适配多节点上下文 |
| `src/api/internal-api.ts` | 新建 | Internal API HTTP 客户端 |
| `src/components/nodes/NodeSelector.vue` | 新建 | 节点选择器组件 |
| `src/components/nodes/NodeStatusCard.vue` | 新建 | 节点状态卡片 |
| `src/components/nodes/NodeForm.vue` | 新建 | 节点添加/编辑表单 |
| `src/views/NodesPage.vue` | 新建 | 节点管理页面 |
| `src/views/DashboardPage.vue` | 修改 | 增加节点选择器 |
| `src/router/index.ts` | 修改 | 添加节点管理路由 |

**前端状态管理改造：**
```
websocket store:
  - connections: Map<nodeId, {ws, rpc, state}>
  - activeNodeId: string | null
  - connect(nodeId), disconnect(nodeId), setActive(nodeId)

nodes store:
  - nodes: Node[]
  - loading, error
  - fetchNodes(), addNode(), updateNode(), deleteNode()
  - subscribeToNodeStatus(nodeId) → SSE
```

**SSE 日志流：**
```
event: node:log
data: {"nodeId": "node-1", "data": "..."}

: heartbeat
```

---

### Phase 5：清理与集成测试（2 天）

**目标：** 移除旧单例 gateway 代码，编写集成测试。

**操作：**
1. 删除 `server/gateway.js`（功能已迁移到 node-connection.js）
2. 删除 `server/database.js` 中与 nodes 无关的逻辑（或拆分为独立模块）
3. 编写集成测试：
   - 多节点连接/断开
   - HMAC 鉴权正确性
   - 幂等重复请求
   - SSE 日志流
   - 节点 CRUD 全链路
4. 端到端验证：主 Agent → Internal API → ConnectionManager → OpenClaw 节点

---

## 4. 最终文件结构

```
openclaw-team-admin/
├── Docs/
│   └── implementation-plan-v2.md           # 本计划文件
├── server/
│   ├── index.js                            # 主入口 (修改)
│   ├── connection-manager.js               # 连接池管理器 (新建)
│   ├── node-connection.js                  # 单节点连接封装 (新建，从 gateway.js 提取)
│   ├── node-resolver.js                    # 节点配置解析 (新建)
│   ├── middleware/
│   │   └── auth.js                         # HMAC 鉴权中间件 (新建)
│   ├── idempotency-cache.js                # 幂等 LRU 缓存 (新建)
│   └── db/
│       ├── crypto.js                       # AES-256-GCM 加解密 (新建)
│       └── schema.js                       # SQLite DDL 初始化 (新建)
├── src/
│   ├── stores/
│   │   ├── websocket.ts                    # WS 连接 (修改为多节点)
│   │   ├── node.ts                         # 节点操作 (修改)
│   │   └── nodes.ts                        # 节点列表/状态 (新建)
│   ├── api/
│   │   ├── rpc-client.ts                   # RPC 客户端 (修改)
│   │   └── internal-api.ts                 # Internal API HTTP 客户端 (新建)
│   ├── components/
│   │   └── nodes/
│   │       ├── NodeSelector.vue            # 节点选择器 (新建)
│   │       ├── NodeStatusCard.vue          # 节点状态卡片 (新建)
│   │       └── NodeForm.vue                # 节点表单 (新建)
│   ├── views/
│   │   ├── NodesPage.vue                   # 节点管理页 (新建)
│   │   └── DashboardPage.vue               # 仪表盘 (修改)
│   └── router/
│       └── index.ts                        # 路由 (修改)
├── tests/
│   ├── test-connection-manager.js          # 连接管理器测试
│   ├── test-auth.js                        # 鉴权中间件测试
│   └── test-integration.js                 # 集成测试
├── data/
│   └── nodes.db                            # SQLite 数据库 (运行时生成)
├── .env.example                            # 环境变量模板 (修改)
├── package.json                            # 依赖配置 (修改)
└── ... (保留原有前端文件)
```

---

## 5. 环境变量清单

| 变量 | 必填 | 说明 | 示例 |
|------|------|------|------|
| `ENCRYPTION_KEY_HEX` | ✅ | AES-256-GCM 密钥 (64字符Hex) | `a1b2c3d4...` |
| `INTERNAL_API_SECRET` | ✅ | HMAC 签名密钥 | `your-secret` |
| `PORT` | ❌ | HTTP 端口 (默认 3000) | `3000` |
| `NODES_DB_PATH` | ❌ | SQLite 路径 (默认 `./data/nodes.db`) | `./data/nodes.db` |

---

## 6. 依赖变更

### 已有依赖（无需新增）
| 包名 | 用途 | 阶段 |
|------|------|------|
| `better-sqlite3` | SQLite 数据库 | Phase 1 |
| `ws` | WebSocket 客户端/服务端 | Phase 2 |
| `uuid` | UUID 生成 | Phase 1 |
| `express` | HTTP 框架 | Phase 3 |
| `crypto` | Node.js 内置 (AES/HMAC) | Phase 1 |

### 可能需要的额外依赖
| 包名 | 用途 | 阶段 |
|------|------|------|
| `lru-cache` | LRU 缓存实现 | Phase 3 |

---

## 7. 开发顺序（严格按此顺序）

1. **Phase 0** — 复制仓库，确认开发环境
2. **Phase 1** — crypto.js → schema.js → node-resolver.js → 启动验证
3. **Phase 2** — node-connection.js → connection-manager.js → 集成到 index.js
4. **Phase 3** — auth.js → idempotency-cache.js → dispatch 端点 → 节点 CRUD 端点
5. **Phase 4** — nodes store → 组件 → 页面 → SSE
6. **Phase 5** — 清理旧代码 → 集成测试

---

## 8. 风险与缓解

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| SQLite WAL 模式在多进程下锁表 | 写入阻塞 | `busy_timeout=5000` + 单写进程 |
| 大 payload 阻塞 Event Loop | 全节点延迟 | `maxPayload: 2MB` 硬限制 |
| 内存泄漏 (pendingRequests 堆积) | OOM | 超时定时器 + 关闭时精准回收 |
| HMAC 时钟偏移导致鉴权失败 | 主 Agent 无法调用 | ±300 秒宽容窗口 |
| `gateway.js` 提取困难 | Phase 2 阻塞 | 先包装后迁移，保持向后兼容 |
| 前端多连接状态管理复杂 | UI 不一致 | 单一 activeNodeId，其余后台维护 |

---

## 9. 时间估算

| 阶段 | 预估 | 复杂度 |
|------|------|--------|
| Phase 0: 环境验证 | 0.5 天 | 低 |
| Phase 1: 底座加固 | 2 天 | 中 |
| Phase 2: ConnectionManager | 3 天 | 高 |
| Phase 3: Internal API | 2 天 | 中 |
| Phase 4: 前端多节点 | 2.5 天 | 中高 |
| Phase 5: 清理与测试 | 2 天 | 中 |
| **总计** | **~12 天** | |

---

## 10. 验收标准

- [ ] Phase 1：加密工具无静默回退，WAL 模式验证通过，nodes 表 CRUD 正常
- [ ] Phase 2：多节点并行连接，大包被丢弃，内存回收 O(1)，重连正常
- [ ] Phase 3：HMAC 鉴权通过测试，幂等重复请求返回缓存，节点 CRUD 全链路通
- [ ] Phase 4：SSE 心跳 15s，切换节点时旧 EventSource 正确关闭，多节点状态实时显示
- [ ] Phase 5：旧 gateway.js 已删除，所有测试通过，无 console.log 遗留
