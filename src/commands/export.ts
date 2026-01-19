import type {
  ExportOptions,
  ExportResult,
  ExportPlan,
  ExportTargetName,
  CommandResult,
} from "../types";
import {
  exportSkills,
  getExportTarget,
  getExportTargets,
  getSkillsToExport,
} from "../core/export";
// Import targets to register them
import "../core/export/targets";

export { exportSkills, getExportTarget, getExportTargets };

/**
 * Get export plan (dry-run).
 */
export async function getExportPlan(
  options: ExportOptions
): Promise<CommandResult<ExportPlan>> {
  const target = getExportTarget(options.target);

  if (!target) {
    return {
      success: false,
      error: `Unknown export target: ${options.target}`,
    };
  }

  try {
    const skills = await getSkillsToExport(options);
    const plan = await target.plan(skills, options);

    return {
      success: true,
      data: plan,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to create export plan",
    };
  }
}

/**
 * Execute export.
 */
export async function runExport(
  options: ExportOptions
): Promise<CommandResult<ExportResult>> {
  const result = await exportSkills(options);

  return {
    success: result.success,
    data: result,
    error: result.error,
  };
}

/**
 * Get available export targets.
 */
export function getAvailableTargets(): ExportTargetName[] {
  return getExportTargets().map((t) => t.name);
}

/**
 * Validate export target name.
 */
export function isValidTarget(name: string): name is ExportTargetName {
  return ["codex", "claude", "copilot", "cursor"].includes(name);
}

/**
 * Get help text for export command.
 */
export function getExportHelpText(): string {
  return `
Export skills to different platforms

USAGE:
  skills export <target> [options]

TARGETS:
  codex      Export for Codex (.codex/skills/ structure)
  claude     Export for Claude (zip files for import)
  copilot    Export for Copilot (stub - structure may vary)
  cursor     Export for Cursor (stub - structure may vary)

OPTIONS:
  --out <dir>          Output directory (default: dist/exports/<target>)
  --zip                Create zip archive
  --mode <mode>        Export mode for claude: per-skill|bundle (default: per-skill)
  --only <skills>      Export only specified skills (comma-separated)
  --dry-run            Show what would be exported without writing
  --force              Overwrite existing output
  --no-security        Skip security scanning
  --json               Output as JSON
  --quiet              Minimal output

EXAMPLES:
  skills export codex                     Export all skills for Codex
  skills export claude --zip              Export skills as Claude-ready zips
  skills export claude --mode bundle      Bundle all skills into one zip
  skills export codex --only skill1,skill2  Export specific skills
  skills export codex --dry-run           Preview export plan
`.trim();
}
