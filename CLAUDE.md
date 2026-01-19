# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with this repository.

## Project Overview

**skills-migrator** is a terminal application built with OpenTUI framework for managing Agent Skills. It supports namespace-based organization and multi-version management of skills.

## Tech Stack

- **Runtime**: Bun
- **Language**: TypeScript
- **UI Framework**: OpenTUI (@opentui/core, @opentui/react)
- **Architecture**: Command-based CLI with interactive TUI views

## Skills Directory Structure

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
  active.json                     # Tracks active versions
```

## Skill Identifier Format

```
[@namespace/]name[@version]
```

Examples:
- `my-skill` - Default namespace, latest/active version
- `my-skill@1.0.0` - Default namespace, specific version
- `@alice/my-skill` - Namespaced skill, latest/active version
- `@alice/my-skill@2.0.0` - Namespaced skill, specific version

## Project Structure

```
src/
├── index.tsx          # Main entry point, CLI routing
├── cli.ts             # Argument parsing, help text
├── types.ts           # Core type definitions (SkillIdentifier, etc.)
├── commands/          # Command implementations
│   ├── init.ts        # Initialize ~/.agent-skills
│   ├── scan.ts        # Scan for skills across namespaces/versions
│   ├── validate.ts    # Validate skills (includes security)
│   ├── pack.ts        # Package skill as zip
│   ├── unpack.ts      # Extract skill from zip
│   ├── install.ts     # Install skill from source
│   ├── uninstall.ts   # Remove installed skill
│   ├── lockfile.ts    # Generate/update lockfile
│   ├── sync.ts        # Sync from lockfile
│   ├── doctor.ts      # Run diagnostics
│   └── export.ts      # Export command wrapper
├── core/
│   ├── securityScan.ts    # Security scanner (risk detection)
│   └── export/
│       ├── index.ts       # Export core architecture
│       └── targets/       # Export target implementations
│           ├── codex.ts   # Codex export (full)
│           ├── claude.ts  # Claude export (full)
│           ├── copilot.ts # Copilot export (stub)
│           └── cursor.ts  # Cursor export (stub)
├── views/             # OpenTUI React components
│   ├── App.tsx        # Main menu
│   ├── ListView.tsx   # Skills list view
│   ├── ValidateView.tsx   # Validation results
│   ├── DoctorView.tsx     # Diagnostics view
│   ├── SecurityView.tsx   # Security scan view
│   ├── ExportView.tsx     # Export wizard
│   └── components.tsx     # Shared UI components
└── utils/
    ├── scope.ts       # Skill identifier parsing, active.json management
    └── security.ts    # Path security utilities
```

## Key Types

```typescript
interface SkillIdentifier {
  namespace?: string;  // Author/scope (without @)
  name: string;        // Skill name
  version?: string;    // Semantic version
}

interface SkillMetadata {
  id: SkillIdentifier;
  name: string;
  fullName: string;    // "@scope/name@version"
  path: string;
  isActive: boolean;
  availableVersions?: string[];
  // ...
}

interface ActiveSkillsConfig {
  version: number;
  updatedAt: string;
  active: {
    [baseName: string]: string;  // "name" -> "version" or "@scope/name" -> "version"
  };
}
```

## Key Concepts

### Skills
A **Skill** is a versioned directory containing:
- `SKILL.md` (required): Markdown file with skill description
- `prompts/` (optional): Directory with prompt templates
- `scripts/` (optional): Executable scripts (security-sensitive)

### Namespaces
Skills can be namespaced by author to avoid conflicts:
- `my-skill` - Default namespace
- `@alice/my-skill` - Alice's version
- `@bob/my-skill` - Bob's version (different from Alice's)

### Versions
Each skill can have multiple versions:
- `~/.agent-skills/my-skill/1.0.0/`
- `~/.agent-skills/my-skill/1.1.0/`
- `active.json` tracks which version is currently active

### Security Scanner
Detects risky patterns in skill scripts:
- `NETWORK_ACCESS`: curl, wget, ssh commands
- `DELETE_FILES`: rm -rf, destructive deletes
- `SSH_KEY_ACCESS`: ~/.ssh access patterns
- `ENV_EXFIL`: Environment variable exfiltration
- `PRIV_ESC`: sudo, privilege escalation
- `GIT_CREDENTIALS`: Git credential access

## Common Commands

```bash
# Run in development
bun dev

# Run CLI directly
bun run src/index.tsx <command>

# Examples
bun run src/index.tsx init
bun run src/index.tsx scan
bun run src/index.tsx scan --json

# Type check
bun tsc --noEmit
```

## Output Modes

The CLI supports three output modes:
1. **Interactive** (default): OpenTUI views with keyboard navigation
2. **JSON** (`--json`): Machine-readable JSON output
3. **Quiet** (`--quiet`): Minimal output for scripting

## Safety Guarantees

- **No auto-execution**: Scripts in skills are NEVER executed automatically
- **Path traversal protection**: All paths validated to prevent directory escape
- **Zip-slip prevention**: Archive extraction validates all paths
- **Symlink safety**: Symlinks are rejected during copy operations
