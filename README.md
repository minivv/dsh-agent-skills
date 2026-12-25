# dsh-agent-skills

[![npm](https://img.shields.io/npm/v/dsh-agent-skills)](https://www.npmjs.com/package/dsh-agent-skills)
[![npm downloads](https://img.shields.io/npm/dm/dsh-agent-skills)](https://www.npmjs.com/package/dsh-agent-skills)
[![license](https://img.shields.io/npm/l/dsh-agent-skills)](./LICENSE)
[![DeepSeek Harness plugin](https://img.shields.io/badge/DSH-plugin-4f46e5)](https://github.com/deepseek-ai/deepseek-harness)
[![dsh-recommend](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fzp-home%2Fdsh-recommend%2Fmain%2Fdata%2Fbadges%2Fminivv__dsh-agent-skills.certified.json)](https://github.com/zp-home/dsh-recommend)

在 DeepSeek Harness 的设置页中查看、启停和管理本地 Agent Skills。

![Agent Skills 设置页面](https://raw.githubusercontent.com/minivv/dsh-agent-skills/main/agent-skills-page.png)

## 功能

- 自动扫描 `~/.agents/skills`、`~/.claude/skills`、`~/.codex/skills`、`~/.config/opencode/skills` 和 `~/.gemini/skills`
- 支持自定义技能目录
- 按目录或单个技能启停
- 多个 preset 重复上报同一技能时按「目录 + 技能名」自动去重，列表和计数只显示一次
- 搜索、查看描述并监听技能文件变化
- 不修改原始 `SKILL.md`

## 安装

### npm（推荐）

```bash
dsh plugin --profile web add dsh-agent-skills
```

安装后打开「设置 → Agent Skills」，点击「开启接管 DSH 技能」，再点击「重启 DSH」。

> 兼容性：dsh `0.1.x`（含 0.1.7-rc）、`0.2.x`、`0.3.0-rc.1` 起的 0.3.x 与 `0.4.x`（已验证到 `0.4.0-alpha.1`）都可以用。

### DSH 插件市场

在「设置 → 插件市场」中搜索 **Agent Skills**，或查看 [DSH 插件市场](https://github.com/dsh-market/dsh-market)。

### GitHub

```bash
dsh plugin --profile web add github:minivv/dsh-agent-skills
```

Git 安装可能需要授权 pnpm 执行构建脚本。

## 使用

1. 在「设置 → Agent Skills」中检查自动发现的目录，或点击「+ 添加目录」。
2. 使用目录和技能开关控制可用技能。
3. 出现技能变更提示后，点击「刷新页面」。
4. 修改技能文件后，点击「重新扫描」或等待自动刷新。

点击「取消接管」并重启 DSH，可恢复 DSH 原来的技能来源。

设置保存在 `$DSH_HOME/agent-skills/state.json`。

## 技能格式

```text
skills/
├── my-skill/
│   └── SKILL.md
└── another-skill.md
```

`SKILL.md` 需要 YAML frontmatter，`name` 使用小写 kebab-case：

```markdown
---
name: my-skill
description: Explain when this skill should be used.
---

# Instructions
```

## 卸载

先在设置页点击「取消接管」和「重启 DSH」，再运行：

```bash
dsh plugin --profile web remove dsh-agent-skills
```

如果设置页无法打开，先恢复 DSH 技能来源：

```bash
DSH_INSTALL_ROOT="$(npm root -g)/@deepseek-ai/dsh" \
  node ~/.dsh/profiles/web/node_modules/dsh-agent-skills/scripts/uninstall-preset.mjs

dsh plugin --profile web remove dsh-agent-skills
```

## 开发

要求 Node.js 20+。

```bash
npm install
npm run typecheck
npm run build
npm test
npm pack --dry-run
```

## 兼容性

同一个版本同时支持 DSH 的多条发布线（`0.1.x`、`0.2.x`、`0.3.x` 与 `0.4.x`，含各条线的 rc / alpha 版本，当前验证到 `0.4.0-alpha.1`）：

- wire codec 同时提供旧版读取的 `schema` 和新版要求的 `create()`，客户端与宿主两面共用同一张描述表；
- 宿主提供的 `@deepseek-ai/*` 依赖按名字解析，`engines.dsh` 与 `peerDependencies` 只是兼容区间声明，不会把旧版依赖装进你的 profile；
- 客户端构建使用 React 19 类型并保持 React 18/19 运行时兼容，适配 DSH 0.3 起 Web 客户端的 React 19 运行时；
- DSH 0.4 把 Cordis 关联服务键名从 `remote.<namespace>` 改为 `remote:<namespace>`；当前仍使用旧写法以兼容 0.3.x，0.4 的官方兼容层会将其规范化，等停止支持 0.3.x 后再迁移；
- 设置页按「目录 + 技能名」聚合来自各个 preset provider 的上报，同一技能不会随挂载的 preset 数量重复显示。

「开启接管 DSH 技能」会自动识别 preset 的三种历史布局，不需要手动指定路径：

| DSH 版本 | preset 文件位置 |
| --- | --- |
| 早期（`config/agent-presets`） | `<@deepseek-ai/dsh>/config/agent-presets/<id>/agent.cordis.yml` |
| `0.1.0` ~ `0.1.6-alpha`（`dsh-agent-presets` 包） | `<@deepseek-ai/dsh-agent-presets>/presets/<id>/agent.cordis.yml` |
| `0.1.7-rc.2` 起（`dsh-web-app` 包，含 0.3.x 的 `@deepseek-ai/dsh-agent-preset` 嵌套 `config.plugins` 布局） | `<@deepseek-ai/dsh-web-app>/presets/<id>.patch.yml` |

其他行为约定：

- preset 包的解析始终优先「正在使用的那份」：升级 DSH 后常见的 `dsh-agent-presets` 残留即使与 `dsh-web-app` 同级共存，也不会被误选中改写；
- Windows 与 POSIX 同等支持，路径比较统一按平台归一化后判定；
- 接管只改写 `skill-filesystem` 行的 `name`，preset 行自带的 `config`（例如 `cordis` preset 的 `customSkillDirs`）保持原样，并且仍会被接管后的 provider 扫描；
- 0.3.0 起 preset 内的插件行嵌套在 `@deepseek-ai/dsh-agent-preset` 的 `config.plugins` 中，接管与恢复保持原有缩进、`!!js` 表达式和其他插件行不变；
- 不含 `skill-filesystem` 行的 preset（如 `minimal`）不会被改动；
- 「接管」需要改写 DSH 安装目录中的 preset 文件。若 DSH 把运行时封装在只读归档里（例如 Electron 桌面版的 `app.asar`），设置页会直接说明当前安装不支持接管，而不是在点击后报错；这类安装请改用 npm 安装的 dsh，或等待桌面版适配。

DSH 升级到新发布线后无需重新安装插件；只有 DSH 重新安装／升级覆盖 preset 文件时会丢失技能接管，重新点一次「开启接管 DSH 技能」即可。

## 注意

- 技能名必须匹配 `[a-z0-9]+(?:-[a-z0-9]+)*`
- DSH 升级后如果开关失效，重新开启接管并重启 DSH

## 链接

- [GitHub](https://github.com/minivv/dsh-agent-skills)
- [npm](https://www.npmjs.com/package/dsh-agent-skills)
- [DSH 插件市场](https://github.com/dsh-market/dsh-market)
- [WeiSpot](https://weispot.vercel.app/projects/dsh-agent-skills)

## 相关插件

- **[dsh-activity-bell](https://github.com/minivv/dsh-activity-bell)** —— 侧边栏活动铃铛：会话跑完后铃铛显示红色角标，点一下把工作区列表换成按天分组的最近活动列表，没看过的完成项带绿点。

## License

[MIT](./LICENSE)
