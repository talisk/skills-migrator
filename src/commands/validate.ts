import * as path from "path";
import * as fs from "fs/promises";
import type {
  SkillMetadata,
  ValidationResult,
  ValidationError,
  ValidationWarning,
  SecurityScanSummary,
} from "../types";
import { scanSkills, getSkill } from "./scan";
import { isPathInside, checkSymlinksInDirectory } from "../utils/security";
import { scanSkillSecurity } from "../core/securityScan";

export interface ValidateOptions {
  strict?: boolean;
  security?: boolean; // Enable security scanning (default: true)
}

/**
 * Validate a single skill.
 */
async function validateSkill(
  skill: SkillMetadata,
  options: ValidateOptions = {}
): Promise<ValidationResult> {
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  // Check SKILL.md exists
  if (!skill.hasSkillMd) {
    errors.push({
      code: "MISSING_SKILL_MD",
      message: "Missing required SKILL.md file",
      details: `Expected at: ${path.join(skill.path, "SKILL.md")}`,
    });
  } else if (options.strict) {
    // In strict mode, check SKILL.md is non-empty and has valid structure
    try {
      const skillMdPath = path.join(skill.path, "SKILL.md");
      const content = await fs.readFile(skillMdPath, "utf-8");

      if (content.trim().length === 0) {
        errors.push({
          code: "EMPTY_SKILL_MD",
          message: "SKILL.md file is empty",
          details: "SKILL.md must contain a description of the skill",
        });
      } else {
        // Check for basic markdown structure (heading)
        if (!content.match(/^#\s+.+/m)) {
          warnings.push({
            code: "NO_HEADING",
            message: "SKILL.md lacks a markdown heading",
            details: "Consider adding a # Heading to describe the skill",
          });
        }
      }
    } catch (err) {
      errors.push({
        code: "SKILL_MD_READ_ERROR",
        message: "Failed to read SKILL.md",
        details: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }

  // Warn if scripts directory exists
  if (skill.hasScripts) {
    warnings.push({
      code: "SCRIPTS_PRESENT",
      message: "Skill contains scripts/ directory",
      details:
        "Scripts are never automatically executed but require manual review",
    });
  }

  // Check for path traversal in file names
  try {
    const entries = await fs.readdir(skill.path, {
      withFileTypes: true,
      recursive: true,
    });

    for (const entry of entries) {
      // Check for suspicious filenames
      if (entry.name.includes("..")) {
        errors.push({
          code: "PATH_TRAVERSAL",
          message: `Suspicious filename detected: ${entry.name}`,
          details: "Filenames containing '..' are not allowed",
        });
      }
    }
  } catch {
    // Ignore read errors during traversal check
  }

  // Check for unsafe symlinks
  const unsafeSymlinks = await checkSymlinksInDirectory(skill.path, skill.path);
  for (const symlink of unsafeSymlinks) {
    errors.push({
      code: "UNSAFE_SYMLINK",
      message: `Unsafe symlink escapes skill directory`,
      details: `${symlink.path} -> ${symlink.target}`,
    });
  }

  // In strict mode, warn about empty skills
  if (options.strict) {
    try {
      const entries = await fs.readdir(skill.path);
      // Filter out SKILL.md and hidden files
      const contentFiles = entries.filter(
        (e) => e !== "SKILL.md" && !e.startsWith(".")
      );
      if (contentFiles.length === 0) {
        warnings.push({
          code: "EMPTY_SKILL",
          message: "Skill contains only SKILL.md",
          details: "Consider adding prompts, workflows, or other assets",
        });
      }
    } catch {
      // Ignore
    }
  }

  // Security scanning (enabled by default)
  let security: SecurityScanSummary | undefined;
  if (options.security !== false) {
    const securityResult = await scanSkillSecurity(skill);
    security = {
      hasScriptsDir: securityResult.hasScriptsDir,
      executableCount: securityResult.executableCandidates.length,
      findings: securityResult.findings.map((f) => ({
        type: f.type,
        severity: f.severity,
        file: f.file,
        evidence: f.evidence,
        line: f.line,
      })),
      summary: securityResult.summary,
    };

    // Add security warnings/errors to validation
    if (securityResult.summary.high > 0) {
      warnings.push({
        code: "SECURITY_HIGH_RISK",
        message: `${securityResult.summary.high} high-severity security finding(s)`,
        details: "Review security scan results for details",
      });
    }
    if (securityResult.summary.warn > 0) {
      warnings.push({
        code: "SECURITY_WARNINGS",
        message: `${securityResult.summary.warn} security warning(s)`,
        details: "Review security scan results for details",
      });
    }
  }

  return {
    skill,
    valid: errors.length === 0,
    errors,
    warnings,
    security,
  };
}

/**
 * Validate all skills or a specific skill by name.
 */
export async function validateSkills(
  skillName?: string,
  options: ValidateOptions = {}
): Promise<ValidationResult[]> {
  if (skillName) {
    // Validate specific skill
    const skill = await getSkill(skillName);
    if (!skill) {
      return [
        {
          skill: {
            name: skillName,
            scope: "repo",
            path: "",
            relativePath: "",
            mtime: new Date(),
            hasSkillMd: false,
            hasScripts: false,
          },
          valid: false,
          errors: [
            {
              code: "SKILL_NOT_FOUND",
              message: `Skill '${skillName}' not found`,
            },
          ],
          warnings: [],
        },
      ];
    }
    return [await validateSkill(skill, options)];
  }

  // Validate all skills
  const scanResult = await scanSkills();
  const results: ValidationResult[] = [];

  for (const skill of scanResult.skills) {
    results.push(await validateSkill(skill, options));
  }

  return results;
}

/**
 * Get validation summary.
 */
export function getValidationSummary(results: ValidationResult[]): {
  total: number;
  valid: number;
  invalid: number;
  warnings: number;
} {
  return {
    total: results.length,
    valid: results.filter((r) => r.valid).length,
    invalid: results.filter((r) => !r.valid).length,
    warnings: results.reduce((sum, r) => sum + r.warnings.length, 0),
  };
}

/**
 * Get exit code based on validation results.
 */
export function getValidationExitCode(results: ValidationResult[]): number {
  const hasErrors = results.some((r) => !r.valid);
  return hasErrors ? 2 : 0;
}
