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
 * Claude export target.
 *
 * Claude export generates zip files suitable for upload/import.
 * Modes:
 * - per-skill (default): <out>/<skill>.zip (one zip per skill)
 * - bundle: <out>/claude-skills-bundle.zip (all skills in one zip)
 */
export const claudeExportTarget: ExportTarget = {
  name: "claude",

  async plan(
    skills: SkillMetadata[],
    options: ExportOptions
  ): Promise<ExportPlan> {
    const outDir = options.outDir || getDefaultOutputDir("claude");
    const mode = options.mode || "per-skill";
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

    if (mode === "per-skill") {
      // Plan individual zips for each skill
      for (const skill of skills) {
        const tempDir = path.join(outDir, "_temp", skill.name);
        outputs.push({
          type: "directory",
          source: skill.path,
          destination: tempDir,
          skillName: skill.name,
        });
        outputs.push({
          type: "zip",
          destination: path.join(outDir, `${skill.name}.zip`),
          skillName: skill.name,
        });
      }
    } else {
      // Bundle mode - all skills in one zip
      for (const skill of skills) {
        const tempDir = path.join(outDir, "_temp", skill.name);
        outputs.push({
          type: "directory",
          source: skill.path,
          destination: tempDir,
          skillName: skill.name,
        });
      }
      outputs.push({
        type: "zip",
        destination: path.join(outDir, "claude-skills-bundle.zip"),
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

    return {
      target: "claude",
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
    const outDir = options.outDir || getDefaultOutputDir("claude");
    const mode = options.mode || "per-skill";
    const artifacts: string[] = [];
    const warnings: string[] = [...plan.warnings];

    try {
      // Create output directory
      await fs.mkdir(outDir, { recursive: true });

      // Check if output exists and not force
      try {
        const existingFiles = await fs.readdir(outDir);
        const hasZips = existingFiles.some((f) => f.endsWith(".zip"));
        if (hasZips && !options.force) {
          return {
            success: false,
            target: "claude",
            artifacts: [],
            warnings: [],
            error: `Output directory contains zip files: ${outDir}. Use --force to overwrite.`,
          };
        }
      } catch {
        // Directory doesn't exist, good
      }

      // Create temp directory for skill copies
      const tempDir = path.join(outDir, "_temp");
      await fs.mkdir(tempDir, { recursive: true });

      const skillOutputs = plan.outputs.filter((o) => o.type === "directory");
      const copiedSkills: { name: string; tempPath: string; hasScripts: boolean }[] = [];

      try {
        // Copy each skill to temp directory
        for (const output of skillOutputs) {
          if (!output.source || !output.skillName) continue;

          const { warnings: copyWarnings } = await safeCopyDirectory(
            output.source,
            output.destination,
            { rejectSymlinks: true }
          );

          warnings.push(...copyWarnings);

          // Check for scripts
          let hasScripts = false;
          try {
            await fs.stat(path.join(output.destination, "scripts"));
            hasScripts = true;
          } catch {
            // No scripts
          }

          copiedSkills.push({
            name: output.skillName,
            tempPath: output.destination,
            hasScripts,
          });
        }

        if (mode === "per-skill") {
          // Create individual zips
          for (const skill of copiedSkills) {
            const zipPath = path.join(outDir, `${skill.name}.zip`);

            // Remove existing zip
            try {
              await fs.unlink(zipPath);
            } catch {
              // Ignore
            }

            // Create zip with skill name as root folder
            await createZip(skill.tempPath, zipPath, skill.name);
            artifacts.push(zipPath);
          }
        } else {
          // Bundle mode - create single zip with all skills
          const bundleZipPath = path.join(outDir, "claude-skills-bundle.zip");

          // Remove existing zip
          try {
            await fs.unlink(bundleZipPath);
          } catch {
            // Ignore
          }

          // Create zip containing all skill directories
          const proc = Bun.spawn(
            [
              "zip",
              "-r",
              "-X",
              bundleZipPath,
              ...copiedSkills.map((s) => s.name),
              "-x",
              "*.DS_Store",
              "-x",
              "*/.git/*",
            ],
            {
              cwd: tempDir,
              stdout: "pipe",
              stderr: "pipe",
            }
          );

          const exitCode = await proc.exited;
          if (exitCode !== 0) {
            const stderr = await new Response(proc.stderr).text();
            throw new Error(`zip command failed: ${stderr}`);
          }

          artifacts.push(bundleZipPath);
        }

        // Write manifest
        const manifest: ExportManifest = {
          version: 1,
          target: "claude",
          generatedAt: new Date().toISOString(),
          skills: copiedSkills.map((s) => ({
            name: s.name,
            path:
              mode === "per-skill"
                ? `${s.name}.zip`
                : `claude-skills-bundle.zip/${s.name}`,
            hasScripts: s.hasScripts,
          })),
          notes: [
            mode === "per-skill"
              ? "Each skill is packaged as an individual zip file"
              : "All skills are bundled into a single zip file",
            "Zip files can be uploaded to Claude for import",
          ],
        };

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

        return {
          success: true,
          target: "claude",
          artifacts,
          manifestPath,
          securityReportPath,
          warnings,
        };
      } finally {
        // Cleanup temp directory
        await fs.rm(tempDir, { recursive: true }).catch(() => {});
      }
    } catch (err) {
      return {
        success: false,
        target: "claude",
        artifacts,
        warnings,
        error: err instanceof Error ? err.message : "Export failed",
      };
    }
  },
};

// Register the target
registerExportTarget(claudeExportTarget);
