# Changelog

本文件记录 dsh-agent-skills 的重要变更；完整发布说明见 [GitHub Releases](https://github.com/minivv/dsh-agent-skills/releases)。

## 0.2.0 — 2026-12-25

### 兼容

- 适配 DSH 0.4.0-alpha.1：`engines.dsh` 放宽为 `>=0.1.0-rc.2 <0.5.0-0`，各 `@deepseek-ai/dsh-*` peer 追加 `^0.4.0-alpha.1`，`@deepseek-ai/cordis` peer 追加 `^4.2.2-alpha.3`；继续支持 DSH 0.1.x / 0.2.x / 0.3.x（含 0.3.0-rc.5）。
- 保留 Cordis 4.2 的 `remote.agentSkills` 旧服务键写法，同时兼容 0.3.x 与 0.4.x（0.4 兼容层会规范化旧键名）。
- 开发依赖升级到 DSH 0.4.0-alpha.1 与 cordis 4.2.2-alpha.3，重建客户端 bundle。

### 修复

- 修复手工测试 `test-preset-layer.mjs` 在 Cordis 4 下的过期用法（移除的 `app.start()` / `app.stop()`、`inject` 与 `scope` 语义）。

## 0.1.16 — 2026-12-14

- 适配 DSH 0.3.0-rc.1 / rc.2：补充 `engines.dsh` 与 peer 兼容范围，客户端按 React 19 类型构建（#8）。
- 设置页按「目录 + 技能名」聚合技能，修复同一技能重复显示（#7）。
- 预设接管兼容 0.3.0 的嵌套 `config.plugins` 布局。

## 0.1.15 — 2026-10-29

- 只读安装（如 macOS 桌面版 `app.asar`）下不再提供不可用的接管，并说明安装限制（#5 / #6）。

## 0.1.14 — 2026-10-09

- 适配 DSH 0.1.7-rc.2 起的预设布局（#4），修复 Windows 路径分隔符导致的接管失败（#3）。
