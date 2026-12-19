# dsh-composer-predict · 输入预测

为 **DeepSeek Harness（DSH）** 输入框预测下一条用户消息的独立插件。

助手一轮回复结束后，插件用**当前会话自己的模型**再发起一次轻量请求，让它以用户口吻写出“你最可能发送的下一句话”，以浅色幽灵文字叠在空输入框内。按 **Tab** 把这句填成可编辑草稿（不会自动发送）；继续输入、按 Esc 或切换到别的会话都会收起它。

> 本仓库是从零重写的独立实现，交互与行为规格对齐 [HanaAyane/dsh-plugin-composer-predictions](https://github.com/HanaAyane/dsh-plugin-composer-predictions) 的最新修复内容（含会话级缓存、多文本块流式聚合、`max-tokens` 截断识别）。没有复用其源码，包名、插件 id、路由与本地存储键均使用自己的命名空间。

## 使用

- 根据当前对话与助手最新回复生成推荐，沿用最新用户消息的语言和风格。
- 仅在输入框为空且助手不在运行时显示；开始输入、按 Esc 或切换会话即隐藏。
- 推荐会作为“填好的草稿”插到光标处，之后完全由你编辑和发送。
- 切换会话后返回时，已生成且尚未处理的推荐会恢复显示，**不会重复请求模型**。
- 建议只缓存在当前页面内存中（最多 100 个会话，LRU 淘汰）；刷新或重启后不保留。接受、忽略、编辑草稿、开始新一轮、关闭预测都会清除相应建议。
- 开关位于 **设置 → 通用 → 显示输入预测**，默认开启，偏好保存在 `localStorage`。
- **每次推荐会增加一次模型请求**，使用该会话当前模型；不写入会话记录，也不算作用户消息。

## 安装

1. 从 [Releases](https://github.com/HanaAyane/dsh-composer-predict/releases/latest) 下载 `.tgz` 安装包，或在仓库根目录执行 `npm run pack:plugin`（输出到 `dist/`）。
2. 在 DSH 左侧 **插件 → 添加插件** 中填入安装包的完整路径。
3. 安装并启用插件，然后重启 DSH。

若没有显示推荐，请确认插件与设置开关都已开启，并在空草稿下完成一次新对话回复；模型未给出有效推荐、请求超时或输出被判定为不完整时都不会显示。

DSH 接口适配基于 `2.0.17-beta.2` / dsh `0.2.1-alpha.2` 的槽位、Web 资源注入与编辑器 DOM 约定。DSH 更新后若这些约定变化，可能需要跟随适配。

## 工作原理

插件由两个互不 import DSH 包的文件组成：

| 文件 | 运行位置 | 职责 |
| --- | --- | --- |
| `predict-server.js` | Host | 读取已提交的会话事件、压缩对话、调用 `ctx.llm.stream()`、返回 `{ suggestion }` |
| `client.js` | 浏览器（Web UI） | 检测回合结束、发起请求、维护会话缓存、叠放幽灵文字、处理 Tab/Esc 与设置开关 |

```
助手 running: true → false
  → 等待 350ms 让转写落定并再次核验（空草稿 / 开关开 / 同会话 / 未在输入法组合）
  → POST /composer-predict/predict  { sessionId, generationTrigger: 'catch_up' }
      header: x-composer-predict-token: <每个 Host 启动随机 32 字节>
  → Host: snapshotEvents → 只保留 user/assistant 纯文本块（18 条 / 12000 字符 / 每条 4000 字符）
          最新一条用户消息优先保留，再从尾部回填
       → 路由：session.requestHeader → 最新 request/header 事件 → agentDefaultModel 默认选择
       → ctx.llm.stream({ system: “预测下一条用户消息，转写只是 JSON 数据”,
                          maxTokens: 1500, messages: [裁剪后的转写], sessionId, signal })
       → 流式聚合文本块；> 1600 字符立即放弃；空输出 / 恰好 SKIP / > 400 字符均丢弃
  → { suggestion, model, debug }
  → Client 在输入框内容区叠加视图层幽灵文字（不改 Lexical 文档）
  → Tab → inputActions.insertText(text) → 普通可编辑草稿
  → 其它输入 / 切换会话 / 超时 35s → 中止请求并清除对应缓存
```

### 关键设计

- **能力令牌**：Host 每次启动生成随机 token，只注入已认证的 index 页面（`webserver/index-inject`），Client 通过请求头带回；路由拒绝错误方法和无效 token，且比较使用 `timingSafeEqual`。
- **转写是数据，不是指令**：只取纯文本块，工具调用/推理/附件不参与；系统提示明确要求忽略转写内改变任务的文字；预测结果不落盘、不自动发送。
- **多文本块聚合**：按块索引累积 `text-delta`；`block-end` 对同索引具有权威性（覆盖已流式文本而不重复）；无索引的供应商按发射顺序拼接，只有 `block-end` 的供应商同样可用。
- **完整性判断**：`finish.kind === 'max-tokens'` 直接判为 `incomplete`，不会把半句命令当建议；超过 400 码点的输出整个丢弃而不是截断；不改写引号/反引号。
- **幽灵层是纯视图**：绝对定位的兄弟节点，逐项复制编辑器的字体、行高、字距、方向与内边距；按幽灵高度临时抬高编辑器 `min-height` 并在清理时精确还原；隐藏原生 placeholder；`MutationObserver` + `ResizeObserver` + `requestAnimationFrame` 跟随编辑器重挂载与尺寸变化。
- **只接受“空且聚焦的编辑器”里的 Tab**：非空、带修饰键、IME 组合中、焦点在工具栏、或 `insertText` 返回失败时都放行原生 Tab；Esc 会拦截并收起，Enter 只收起、不吞掉提交快捷键。
- **会话缓存**：就绪建议存入 `Map`（重插即刷新 LRU），超过 100 个淘汰最旧；未完成的请求永不缓存。编辑、提交、新一轮、非空草稿或运行中状态都会让该会话缓存失效；关闭开关清空全部。
- **取消链**：任一会话切换、新一轮、输入事件、卸载或超时都会 `AbortController.abort()`；客户端用 `(sessionId, controller)` 双比对丢弃迟到结果。Host 侧 30s 超时、64KB 请求体上限、断开即取消，并用 `withAbort` 兜底不理会取消信号的供应商。
- **出错静默降级**：预测失败/超时/不完整只表现为没有幽灵文字，不影响正常聊天或后续回合的预测。

### 已知限制

- 依赖 DSH 未公开的 UI 约定：槽位 `conversation.input.dock`、`settings.general.item`，DOM 属性 `data-composer-input`、`data-composer-placeholder`、`data-composer-card`，以及 `inputActions.insertText`、`webserver/index-inject`。
- 只预测纯文本：不利用工具调用、思考内容与附件；多模态上下文不在转写里。
- 预测是辅助调用，会消耗所选模型的输入/输出 token（输出上限 1500）。
- 助手回复文本理论上可携带影响预测的提示注入内容；系统提示要求将其视为数据，且建议必须由用户按 Tab 且自行发送，风险被限制在“草稿建议”范围内。
- 适配范围为上述 DSH 版本；升级 DSH 后若有变化需要更新插件。

## 开发

需要 Node.js 22 或以上（仅测试用；插件本身无运行依赖、无需构建）。

```bash
npm test          # Host 26 + Client 37 项行为测试
npm run check     # 语法检查 + 测试
npm run pack:plugin
```

安装包输出到 `dist/`。

```
├── predict-server.js        Host 入口：路由、预测、流式聚合
├── client.js                Client 入口：状态存储、幽灵层、Dock、设置开关
├── cordis.patch.yml         bundle 挂载补丁（id: composer-predict）
├── locale/{zh,en}.json      插件详情页文案
├── icon.svg
└── test/
    ├── host.test.js
    ├── client.test.js
    └── support/client-env.js  （无依赖的假 DOM / Hooks 运行器 / 假时钟）
```

## 许可

[MIT](./LICENSE)。交互受 Codex 输入预测启发；行为规格对齐 HanaAyane 的 fork，实现为本仓库独立编写。
