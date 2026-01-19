import * as path from "path";
import * as fs from "fs/promises";
import type {
  ExportTargetName,
  ExportOptions,
  ExportPlan,
  ExportResult,
  ExportManifest,
  SkillMetadata,
} from "../../types";
import { scanSkills } from "../../commands/scan";
import { scanSkillsSecurity, type SecurityScanResult } from "../securityScan";
import { isPathInside, shouldIgnoreFile } from "../../utils/security";

// Export target interface
export interface ExportTarget {
  name: ExportTargetName;
  plan(skills: SkillMetadata[], options: ExportOptions): Promise<ExportPlan>;
  execute(plan: ExportPlan, options: ExportOptions): Promise<ExportResult>;
}

// Registry of export targets
const exportTargets = new Map<ExportTargetName, ExportTarget>();

/**
 * Register an export target.
 */
export function registerExportTarget(target: ExportTarget): void {
  exportTargets.set(target.name, target);
}

/**
 * Get an export target by name.
 */
export function getExportTarget(name: ExportTargetName): ExportTarget | undefined {
  return exportTargets.get(name);
}

/**
 * Get all registered export targets.
 */
export function getExportTargets(): ExportTarget[] {
  return Array.from(exportTargets.values());
}

/**
 * Get default output directory for a target.
 */
export function getDefaultOutputDir(target: ExportTargetName): string {
  return path.join(process.cwd(), "dist", "exports", target);
}

/**
 * Get skills to export based on options.
 */
export async function getSkillsToExport(
  options: ExportOptions
): Promise<SkillMetadata[]> {
  const scanResult = await scanSkills({ scope: "repo" });

  if (options.only && options.only.length > 0) {
    // Filter to only specified skills
    const selectedSkills: SkillMetadata[] = [];
    const missing: string[] = [];

    for (const name of options.only) {
      const skill = scanResult.skills.find((s) => s.name === name);
      if (skill) {
        selectedSkills.push(skill);
      } else {
        missing.push(name);
      }
    }

    if (missing.length > 0) {
      throw new Error(`Skills not found: ${missing.join(", ")}`);
    }

    return selectedSkills;
  }

  // Return all repo skills
  return scanResult.skills.filter((s) => s.scope === "repo");
}

/**
 * Safely copy a directory, preventing path traversal and handling symlinks.
 */
export async function safeCopyDirectory(
  srcDir: string,
  destDir: string,
  options: { rejectSymlinks?: boolean } = {}
): Promise<{ fileCount: number; warnings: string[] }> {
  const warnings: string[] = [];
  let fileCount = 0;

  async function copyRecursive(src: string, dest: string) {
    await fs.mkdir(dest, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });

    for (const entry of entries) {
      // Skip ignored files
      if (shouldIgnoreFile(entry.name)) {
        continue;
      }

      const srcPath = path.join(src, entry.name);
      const destPath = path.join(dest, entry.name);

      // Verify destination is inside destDir (prevent path traversal)
      if (!isPathInside(destDir, destPath)) {
        throw new Error(`Path traversal detected: ${destPath}`);
      }

      if (entry.isSymbolicLink()) {
        if (options.rejectSymlinks) {
          throw new Error(`Symlink found and rejected: ${srcPath}`);
        }
        // Copy symlink as metadata (safe approach)
        const linkTarget = await fs.readlink(srcPath);
        // Check if symlink would escape the source directory
        const resolvedTarget = path.resolve(path.dirname(srcPath), linkTarget);
        if (!isPathInside(srcDir, resolvedTarget)) {
          throw new Error(`Symlink escapes source directory: ${srcPath} -> ${linkTarget}`);
        }
        warnings.push(`Symlink preserved: ${entry.name} -> ${linkTarget}`);
        await fs.symlink(linkTarget, destPath);
        fileCount++;
      } else if (entry.isDirectory()) {
        await copyRecursive(srcPath, destPath);
      } else if (entry.isFile()) {
        await fs.copyFile(srcPath, destPath);
        fileCount++;
      }
    }
  }

  await copyRecursive(srcDir, destDir);
  return { fileCount, warnings };
}

/**
 * Create a zip file from a directory using system zip command.
 */
export async function createZip(
  sourceDir: string,
  outputPath: string,
  rootFolderInZip?: string
): Promise<void> {
  // Remove existing zip if present
  try {
    await fs.unlink(outputPath);
  } catch {
    // Ignore if doesn't exist
  }

  const parentDir = path.dirname(sourceDir);
  const dirName = path.basename(sourceDir);

  // Use system zip command
  const proc = Bun.spawn(
    [
      "zip",
      "-r",
      "-X",
      outputPath,
      rootFolderInZip || dirName,
      "-x",
      "*.DS_Store",
      "-x",
      "*/.git/*",
    ],
    {
      cwd: parentDir,
      stdout: "pipe",
      stderr: "pipe",
    }
  );

  const exitCode = await proc.exited;

  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    throw new Error(`zip command failed: ${stderr}`);
  }
}

/**
 * Write export manifest.
 */
export async function writeManifest(
  outputDir: string,
  manifest: ExportManifest
): Promise<string> {
  const manifestPath = path.join(outputDir, "manifest.json");
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  return manifestPath;
}

/**
 * Write security report.
 */
export async function writeSecurityReport(
  outputDir: string,
  results: SecurityScanResult[]
): Promise<string> {
  const reportPath = path.join(outputDir, "security-report.json");
  const report = {
    generatedAt: new Date().toISOString(),
    skills: results.map((r) => ({
      name: r.skillName,
      hasScriptsDir: r.hasScriptsDir,
      executableCount: r.executableCandidates.length,
      findings: r.findings,
      summary: r.summary,
    })),
  };
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  return reportPath;
}

/**
 * Get security summary for export plan.
 */
export async function getSecuritySummary(
  skills: SkillMetadata[]
): Promise<{
  results: SecurityScanResult[];
  skillsWithHighRisk: string[];
  skillsWithWarnings: string[];
}> {
  const results = await scanSkillsSecurity(skills);
  const skillsWithHighRisk = results
    .filter((r) => r.summary.high > 0)
    .map((r) => r.skillName);
  const skillsWithWarnings = results
    .filter((r) => r.summary.warn > 0)
    .map((r) => r.skillName);

  return { results, skillsWithHighRisk, skillsWithWarnings };
}

/**
 * Main export function.
 */
export async function exportSkills(
  options: ExportOptions
): Promise<ExportResult> {
  const target = getExportTarget(options.target);

  if (!target) {
    return {
      success: false,
      target: options.target,
      artifacts: [],
      warnings: [],
      error: `Unknown export target: ${options.target}`,
    };
  }

  try {
    // Get skills to export
    const skills = await getSkillsToExport(options);

    if (skills.length === 0) {
      return {
        success: false,
        target: options.target,
        artifacts: [],
        warnings: [],
        error: "No skills found to export",
      };
    }

    // Generate plan
    const plan = await target.plan(skills, options);

    // If dry-run, return the plan without executing
    if (options.dryRun) {
      return {
        success: true,
        target: options.target,
        artifacts: plan.outputs.map((o) => o.destination),
        warnings: plan.warnings,
      };
    }

    // Execute the export
    const result = await target.execute(plan, options);

    return result;
  } catch (err) {
    return {
      success: false,
      target: options.target,
      artifacts: [],
      warnings: [],
      error: err instanceof Error ? err.message : "Export failed",
    };
  }
}

// Re-export for convenience
export { type SecurityScanResult } from "../securityScan";
