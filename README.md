# Skills Migrator

[English](#english) | [中文](#中文)

---

## English

A terminal application for managing Agent Skills with namespace and version support. Built with [OpenTUI](https://git.new/create-tui) framework.

### Skills Directory Structure

All skills are stored in `~/.agent-skills/`:

```
~/.agent-skills/
  my-skill/                       # Unnamespaced skill
    1.0.0/                        # Version 1.0.0
      SKILL.md
      prompts/
    1.1.0/                        # Version 1.1.0
      SKILL.md
  @alice/                         # Namespace for author "alice"
    my-skill/                     # Alice's "my-skill"
      1.0.0/
        SKILL.md
      2.0.0/
        SKILL.md
  @bob/                           # Namespace for author "bob"
    my-skill/                     # Bob's "my-skill" (different from Alice's)
      1.0.0/
        SKILL.md
  active.json                     # Tracks active versions
```

### Skill Identifier Format

```
[@namespace/]name[@version]
```

Examples:
- `my-skill` - Default namespace, latest/active version
- `my-skill@1.0.0` - Default namespace, specific version
- `@alice/my-skill` - Namespaced skill, latest/active version
- `@alice/my-skill@2.0.0` - Namespaced skill, specific version

### Features

- **Namespace Support**: Different authors can have same-named skills (`@alice/my-skill`, `@bob/my-skill`)
- **Version Management**: Multiple versions per skill with active version tracking
- **Security Scanning**: Detect risky patterns in skill scripts
- **Cross-Platform Export**: Export skills for Codex, Claude, Copilot, and Cursor
- **Interactive UI**: Beautiful terminal UI with keyboard navigation

### Installation

```bash
bun install
```

### Usage

```bash
# Run interactive mode
bun dev

# Initialize skills directory
bun run src/index.tsx init

# Scan all skills
bun run src/index.tsx scan

# JSON output
bun run src/index.tsx scan --json
```

### Commands

| Command | Description |
| ------- | ----------- |
| `init` | Initialize ~/.agent-skills directory |
| `scan` | Scan for all skills and versions |
| `list` | List skills with version info (interactive) |
| `validate [id]` | Validate skills (includes security scanning) |
| `security [id]` | Run security scan on skills |
| `install <source>` | Install skill from directory, zip, or URL |
| `uninstall <id>` | Remove an installed skill |
| `pack <id>` | Package skill as a zip file |
| `unpack <file>` | Extract skill from zip file |
| `export [target]` | Export skills for other platforms |

### Export Targets

| Target | Status | Description |
| ------ | ------ | ----------- |
| `codex` | Full | Exports to `.codex/skills/` structure |
| `claude` | Full | Creates zip files for Claude import |
| `copilot` | Stub | Placeholder implementation |
| `cursor` | Stub | Placeholder implementation |

---

## 中文

一个支持命名空间和版本管理的 Agent Skills 终端应用程序。基于 [OpenTUI](https://git.new/create-tui) 框架构建。

### 技能目录结构

所有技能存储在 `~/.agent-skills/`：

```
~/.agent-skills/
  my-skill/                       # 无命名空间的技能
    1.0.0/                        # 版本 1.0.0
      SKILL.md
      prompts/
    1.1.0/                        # 版本 1.1.0
      SKILL.md
  @alice/                         # 作者 "alice" 的命名空间
    my-skill/                     # Alice 的 "my-skill"
      1.0.0/
        SKILL.md
      2.0.0/
        SKILL.md
  @bob/                           # 作者 "bob" 的命名空间
    my-skill/                     # Bob 的 "my-skill"（与 Alice 的不同）
      1.0.0/
        SKILL.md
  active.json                     # 追踪激活的版本
```

### 技能标识符格式

```
[@命名空间/]名称[@版本]
```

示例：
- `my-skill` - 默认命名空间，最新/激活版本
- `my-skill@1.0.0` - 默认命名空间，指定版本
- `@alice/my-skill` - 带命名空间的技能，最新/激活版本
- `@alice/my-skill@2.0.0` - 带命名空间的技能，指定版本

### 功能特性

- **命名空间支持**：不同作者可以拥有同名技能（`@alice/my-skill`，`@bob/my-skill`）
- **版本管理**：每个技能支持多版本，带激活版本追踪
- **安全扫描**：检测技能脚本中的风险模式
- **跨平台导出**：将技能导出到 Codex、Claude、Copilot 和 Cursor
- **交互式界面**：优美的终端界面，支持键盘导航

### 安装

```bash
bun install
```

### 使用方法

```bash
# 运行交互模式
bun dev

# 初始化技能目录
bun run src/index.tsx init

# 扫描所有技能
bun run src/index.tsx scan

# JSON 输出
bun run src/index.tsx scan --json
```

### 命令列表

| 命令 | 描述 |
| ---- | ---- |
| `init` | 初始化 ~/.agent-skills 目录 |
| `scan` | 扫描所有技能和版本 |
| `list` | 列出技能及版本信息（交互式） |
| `validate [id]` | 验证技能（包含安全扫描） |
| `security [id]` | 对技能运行安全扫描 |
| `install <source>` | 从目录、zip 或 URL 安装技能 |
| `uninstall <id>` | 移除已安装的技能 |
| `pack <id>` | 将技能打包为 zip 文件 |
| `unpack <file>` | 从 zip 文件解压技能 |
| `export [target]` | 将技能导出到其他平台 |

### 导出目标

| 目标 | 状态 | 描述 |
| ---- | ---- | ---- |
| `codex` | 完整实现 | 导出到 `.codex/skills/` 结构 |
| `claude` | 完整实现 | 创建用于 Claude 导入的 zip 文件 |
| `copilot` | 占位实现 | 占位符实现 |
| `cursor` | 占位实现 | 占位符实现 |

---

## License

MIT
