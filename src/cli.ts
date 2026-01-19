import type { SkillScope, OutputMode, GlobalOptions, ExportMode } from "./types";

export interface ParsedArgs {
  command: string;
  subcommand?: string;
  args: string[];
  flags: {
    help: boolean;
    version: boolean;
    json: boolean;
    quiet: boolean;
    verbose: boolean;
    scope?: SkillScope;
    force: boolean;
    dryRun: boolean;
    strict: boolean;
    noSample: boolean;
    name?: string;
    all: boolean;
    // Export-related flags
    out?: string;
    zip: boolean;
    mode?: ExportMode;
    only?: string[];
    noSecurity: boolean;
    // Security-related flags
    security: boolean;
  };
  globalOptions: GlobalOptions;
}

/**
 * Parse command line arguments.
 */
export function parseArgs(argv: string[]): ParsedArgs {
  const args: string[] = [];
  const flags: ParsedArgs["flags"] = {
    help: false,
    version: false,
    json: false,
    quiet: false,
    verbose: false,
    force: false,
    dryRun: false,
    strict: false,
    noSample: false,
    all: false,
    zip: false,
    noSecurity: false,
    security: true, // Security scanning enabled by default
  };

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i];

    if (arg.startsWith("--")) {
      const flag = arg.slice(2);
      switch (flag) {
        case "help":
          flags.help = true;
          break;
        case "version":
          flags.version = true;
          break;
        case "json":
          flags.json = true;
          break;
        case "quiet":
          flags.quiet = true;
          break;
        case "verbose":
          flags.verbose = true;
          break;
        case "force":
          flags.force = true;
          break;
        case "dry-run":
          flags.dryRun = true;
          break;
        case "strict":
          flags.strict = true;
          break;
        case "no-sample":
          flags.noSample = true;
          break;
        case "all":
          flags.all = true;
          break;
        case "scope":
          i++;
          if (argv[i] && ["repo", "user", "system"].includes(argv[i])) {
            flags.scope = argv[i] as SkillScope;
          }
          break;
        case "name":
          i++;
          if (argv[i]) {
            flags.name = argv[i];
          }
          break;
        // Export-related flags
        case "out":
          i++;
          if (argv[i]) {
            flags.out = argv[i];
          }
          break;
        case "zip":
          flags.zip = true;
          break;
        case "mode":
          i++;
          if (argv[i] && ["per-skill", "bundle"].includes(argv[i])) {
            flags.mode = argv[i] as ExportMode;
          }
          break;
        case "only":
          i++;
          if (argv[i]) {
            flags.only = argv[i].split(",").map((s) => s.trim());
          }
          break;
        case "no-security":
          flags.noSecurity = true;
          flags.security = false;
          break;
        case "security":
          flags.security = true;
          break;
        default:
          // Unknown flag, treat as arg
          args.push(arg);
      }
    } else if (arg.startsWith("-")) {
      // Short flags
      for (const char of arg.slice(1)) {
        switch (char) {
          case "h":
            flags.help = true;
            break;
          case "v":
            flags.version = true;
            break;
          case "j":
            flags.json = true;
            break;
          case "q":
            flags.quiet = true;
            break;
          case "f":
            flags.force = true;
            break;
          case "n":
            flags.dryRun = true;
            break;
          case "s":
            flags.strict = true;
            break;
          case "a":
            flags.all = true;
            break;
        }
      }
    } else {
      args.push(arg);
    }
    i++;
  }

  // Determine output mode
  let outputMode: OutputMode = "interactive";
  if (flags.json) {
    outputMode = "json";
  } else if (flags.quiet) {
    outputMode = "quiet";
  }

  return {
    command: args[0] || "",
    subcommand: args[1],
    args: args.slice(1),
    flags,
    globalOptions: {
      outputMode,
      verbose: flags.verbose,
    },
  };
}

/**
 * Get help text for the CLI.
 */
export function getHelpText(): string {
  return `
Skills Migrator - Manage agent skills

SKILLS DIRECTORY: ~/.agent-skills

SKILL IDENTIFIER FORMAT:
  [@namespace/]name[@version]

  Examples:
    my-skill              Default namespace, latest version
    my-skill@1.0.0        Default namespace, specific version
    @alice/my-skill       Namespaced skill, latest version
    @alice/my-skill@2.0   Namespaced skill, specific version

USAGE:
  skills <command> [options]

COMMANDS:
  init              Initialize ~/.agent-skills directory
  scan              Scan for all skills and versions
  list              List skills with version info (interactive)
  validate [id]     Validate skills (includes security scanning)
  security [id]     Run security scan on skills (interactive)
  install <source>  Install skill from directory, zip, or URL
  uninstall <id>    Remove an installed skill
  pack <id>         Package skill as a zip file
  unpack <file>     Extract skill from zip file
  lock              Generate/update skills.lock.json
  sync              Sync skills from lockfile
  doctor            Run diagnostics
  export [target]   Export skills for other platforms (interactive wizard)

EXPORT TARGETS:
  codex             Export for Codex (.codex/skills/ structure)
  claude            Export for Claude (zip files for import)
  copilot           Export for Copilot (stub implementation)
  cursor            Export for Cursor (stub implementation)

OPTIONS:
  -h, --help        Show help
  -v, --version     Show version
  -j, --json        Output as JSON
  -q, --quiet       Minimal output
  --verbose         Verbose output
  -f, --force       Force operation (overwrite existing)
  -n, --dry-run     Preview without making changes
  -s, --strict      Enable strict validation
  --scope <scope>   Target scope (repo, user, system)
  --name <name>     Specify skill name
  --no-sample       Don't create sample skill (init)
  -a, --all         Include all scopes

EXPORT OPTIONS:
  --out <dir>       Output directory
  --zip             Create zip archive
  --mode <mode>     Export mode: per-skill|bundle (claude only)
  --only <skills>   Export only specified skills (comma-separated)
  --no-security     Skip security scanning

EXAMPLES:
  skills init                         Initialize skills directory
  skills list                         List all skills
  skills validate --strict            Validate with strict checks
  skills validate --no-security       Validate without security scan
  skills install ./my-skill           Install from local directory
  skills pack my-skill                Create my-skill.skill.zip
  skills doctor                       Run diagnostics
  skills export codex                 Export all skills for Codex
  skills export claude --zip          Export for Claude as zip
  skills export codex --dry-run       Preview export plan

For more information, visit: https://github.com/example/skills-migrator
`.trim();
}

/**
 * Get version string.
 */
export function getVersion(): string {
  return "1.0.0";
}
