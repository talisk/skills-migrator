import * as path from "path";
import * as fs from "fs/promises";
import type {
  ExportOptions,
  ExportPlan,
  ExportResult,
  ExportManifest,
  SkillMetadata,
} from "../../../types";
import {
  type ExportTarget,
  registerExportTarget,
  getDefaultOutputDir,
  safeCopyDirectory,
  createZip,
  writeManifest,
  writeSecurityReport,
  getSecuritySummary,
} from "../index";

/**
 * Codex export target.
 *
 * Codex expects skills in .codex/skills/ directory structure.
 * Output structure:
 * - If --zip is false: <out>/.codex/skills/<skill>/...
 * - If --zip is true: <out>/codex-export.zip containing .codex/skills/...
 */
export const codexExportTarget: ExportTarget = {
  name: "codex",

  async plan(
    skills: SkillMetadata[],
    options: ExportOptions
  ): Promise<ExportPlan> {
    const outDir = options.outDir || getDefaultOutputDir("codex");
    const outputs: ExportPlan["outputs"] = [];
    const warnings: string[] = [];

    // Get security summary if enabled
    let securitySummary: ExportPlan["securitySummary"];
    if (options.includeSecurity !== false) {
      const security = await getSecuritySummary(skills);
      securitySummary = {
        skillsWithHighRisk: security.skillsWithHighRisk,
        skillsWithWarnings: security.skillsWithWarnings,
      };
      if (security.skillsWithHighRisk.length > 0) {
        warnings.push(
          `${security.skillsWithHighRisk.length} skill(s) have high-risk security findings`
        );
      }
    }

    // Plan skill copies
    for (const skill of skills) {
      const destPath = path.join(outDir, ".codex", "skills", skill.name);
      outputs.push({
        type: "directory",
        source: skill.path,
        destination: destPath,
        skillName: skill.name,
      });
    }

    // Plan manifest
    outputs.push({
      type: "file",
      destination: path.join(outDir, "manifest.json"),
    });

    // Plan security report if enabled
    if (options.includeSecurity !== false) {
      outputs.push({
        type: "file",
        destination: path.join(outDir, "security-report.json"),
      });
    }

    // Plan zip if requested
    if (options.zip) {
      outputs.push({
        type: "zip",
        destination: path.join(outDir, "codex-export.zip"),
      });
    }

    return {
      target: "codex",
      outputs,
      skills: skills.map((s) => s.name),
      warnings,
      securitySummary,
    };
  },

  async execute(
    plan: ExportPlan,
    options: ExportOptions
  ): Promise<ExportResult> {
    const outDir = options.outDir || getDefaultOutputDir("codex");
    const artifacts: string[] = [];
    const warnings: string[] = [...plan.warnings];

    try {
      // Create output directory
      await fs.mkdir(outDir, { recursive: true });

      // Check if output exists and not force
      const skillsOutDir = path.join(outDir, ".codex", "skills");
      try {
        await fs.stat(skillsOutDir);
        if (!options.force) {
          return {
            success: false,
            target: "codex",
            artifacts: [],
            warnings: [],
            error: `Output directory exists: ${skillsOutDir}. Use --force to overwrite.`,
          };
        }
        // Remove existing
        await fs.rm(skillsOutDir, { recursive: true });
      } catch {
        // Doesn't exist, good
      }

      // Get skills to export
      const skillOutputs = plan.outputs.filter((o) => o.type === "directory");
      const skills: SkillMetadata[] = [];

      // Copy each skill
      for (const output of skillOutputs) {
        if (!output.source || !output.skillName) continue;

        const { fileCount, warnings: copyWarnings } = await safeCopyDirectory(
          output.source,
          output.destination,
          { rejectSymlinks: true }
        );

        warnings.push(...copyWarnings);
        artifacts.push(output.destination);

        skills.push({
          name: output.skillName,
          scope: "repo",
          path: output.destination,
          relativePath: output.skillName,
          mtime: new Date(),
          hasSkillMd: true,
          hasScripts: false,
        });
      }

      // Write manifest
      const manifest: ExportManifest = {
        version: 1,
        target: "codex",
        generatedAt: new Date().toISOString(),
        skills: skills.map((s) => ({
          name: s.name,
          path: `.codex/skills/${s.name}`,
          hasScripts: false, // Updated below
        })),
      };

      // Check for scripts in exported skills
      for (const skill of manifest.skills) {
        const scriptsPath = path.join(outDir, skill.path, "scripts");
        try {
          await fs.stat(scriptsPath);
          skill.hasScripts = true;
        } catch {
          // No scripts directory
        }
      }

      const manifestPath = await writeManifest(outDir, manifest);
      artifacts.push(manifestPath);

      // Write security report if enabled
      let securityReportPath: string | undefined;
      if (options.includeSecurity !== false && plan.securitySummary) {
        const { results } = await getSecuritySummary(
          skillOutputs
            .filter((o) => o.skillName)
            .map((o) => ({
              name: o.skillName!,
              scope: "repo" as const,
              path: o.source!,
              relativePath: o.skillName!,
              mtime: new Date(),
              hasSkillMd: true,
              hasScripts: false,
            }))
        );
        securityReportPath = await writeSecurityReport(outDir, results);
        artifacts.push(securityReportPath);
      }

      // Create zip if requested
      if (options.zip) {
        const zipPath = path.join(outDir, "codex-export.zip");
        const codexDir = path.join(outDir, ".codex");

        // Create a temp directory structure for zipping
        const tempZipDir = path.join(outDir, "_temp_zip");
        await fs.mkdir(tempZipDir, { recursive: true });
        await fs.rename(codexDir, path.join(tempZipDir, ".codex"));

        try {
          await createZip(path.join(tempZipDir, ".codex"), zipPath, ".codex");
          artifacts.push(zipPath);
        } finally {
          // Move back
          await fs.rename(path.join(tempZipDir, ".codex"), codexDir);
          await fs.rm(tempZipDir, { recursive: true }).catch(() => {});
        }
      }

      return {
        success: true,
        target: "codex",
        artifacts,
        manifestPath,
        securityReportPath,
        warnings,
      };
    } catch (err) {
      return {
        success: false,
        target: "codex",
        artifacts,
        warnings,
        error: err instanceof Error ? err.message : "Export failed",
      };
    }
  },
};

// Register the target
registerExportTarget(codexExportTarget);
