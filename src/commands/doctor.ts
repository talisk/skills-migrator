import type { DiagnosticItem, DoctorResult, CommandResult } from "../types";
import { scanSkills } from "./scan";
import { validateSkills } from "./validate";
import { readLockfile, compareLockfile } from "./lockfile";
import { resolveScopes } from "../utils/scope";

/**
 * Run all diagnostics.
 */
export async function runDoctor(): Promise<CommandResult<DoctorResult>> {
  const items: DiagnosticItem[] = [];

  // Check scope configuration
  const scopeConfig = await resolveScopes();

  if (!scopeConfig.isGitRepo) {
    items.push({
      severity: "warning",
      code: "NOT_GIT_REPO",
      message: "Not inside a git repository",
      details: "Repository-scoped skills will not be available",
    });
  }

  // Scan for skills
  const scanResult = await scanSkills();

  // Check for scan errors
  for (const error of scanResult.errors) {
    items.push({
      severity: "error",
      code: "SCAN_ERROR",
      message: error.message,
      details: `Path: ${error.path}`,
    });
  }

  // Check for duplicate names (conflicts)
  for (const group of scanResult.groups) {
    if (group.hasConflict) {
      const scopes = group.skills.map((s) => s.scope).join(", ");
      items.push({
        severity: "warning",
        code: "DUPLICATE_NAME",
        message: `Skill '${group.name}' exists in multiple scopes`,
        details: `Found in: ${scopes}. Effective: ${group.effective.scope}`,
        skillName: group.name,
      });
    }
  }

  // Validate all skills
  const validationResults = await validateSkills();

  for (const result of validationResults) {
    // Report validation errors
    for (const error of result.errors) {
      items.push({
        severity: "error",
        code: error.code,
        message: error.message,
        details: error.details,
        skillName: result.skill.name,
      });
    }

    // Report validation warnings
    for (const warning of result.warnings) {
      items.push({
        severity: "warning",
        code: warning.code,
        message: warning.message,
        details: warning.details,
        skillName: result.skill.name,
      });
    }
  }

  // Check lockfile
  const lockfileResult = await readLockfile();

  if (!lockfileResult.success) {
    if (lockfileResult.error === "Lockfile not found") {
      items.push({
        severity: "info",
        code: "NO_LOCKFILE",
        message: "No skills.lock.json found",
        details: "Run 'skills lock' to create a lockfile",
      });
    } else if (lockfileResult.error !== "Not in a git repository") {
      items.push({
        severity: "warning",
        code: "LOCKFILE_ERROR",
        message: "Error reading lockfile",
        details: lockfileResult.error,
      });
    }
  } else {
    // Compare lockfile with current state
    const diffResult = await compareLockfile();

    if (diffResult.success && diffResult.data) {
      const diff = diffResult.data;

      if (diff.added.length > 0) {
        items.push({
          severity: "warning",
          code: "UNLOCKED_SKILLS",
          message: `${diff.added.length} skill(s) not in lockfile`,
          details: `Skills: ${diff.added.join(", ")}`,
        });
      }

      if (diff.removed.length > 0) {
        items.push({
          severity: "warning",
          code: "ORPHAN_LOCKS",
          message: `${diff.removed.length} skill(s) in lockfile but not found`,
          details: `Skills: ${diff.removed.join(", ")}`,
        });
      }

      if (diff.modified.length > 0) {
        items.push({
          severity: "info",
          code: "MODIFIED_SKILLS",
          message: `${diff.modified.length} skill(s) modified since lock`,
          details: `Skills: ${diff.modified.join(", ")}`,
        });
      }
    }
  }

  // Check for empty skills directory
  if (scanResult.skills.length === 0) {
    items.push({
      severity: "info",
      code: "NO_SKILLS",
      message: "No skills found",
      details: "Run 'skills init' to create a skills directory",
    });
  }

  // Sort by severity
  const severityOrder = { error: 0, warning: 1, info: 2 };
  items.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  const hasErrors = items.some((i) => i.severity === "error");
  const hasWarnings = items.some((i) => i.severity === "warning");

  return {
    success: true,
    data: {
      items,
      hasErrors,
      hasWarnings,
    },
  };
}

/**
 * Get doctor exit code.
 */
export function getDoctorExitCode(result: DoctorResult): number {
  if (result.hasErrors) return 2;
  if (result.hasWarnings) return 1;
  return 0;
}

/**
 * Get severity color for UI.
 */
export function getSeverityColor(
  severity: DiagnosticItem["severity"]
): string {
  switch (severity) {
    case "error":
      return "#FF0000"; // Red
    case "warning":
      return "#FFA500"; // Orange
    case "info":
      return "#00BFFF"; // Blue
    default:
      return "#FFFFFF";
  }
}

/**
 * Get severity symbol for UI.
 */
export function getSeveritySymbol(
  severity: DiagnosticItem["severity"]
): string {
  switch (severity) {
    case "error":
      return "✗";
    case "warning":
      return "⚠";
    case "info":
      return "ℹ";
    default:
      return "•";
  }
}
