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
 * Copilot export target (STUB implementation).
 *
 * This is a practical stub export that produces:
 * - <out>/copilot/skills/<skill>/...
 * - <out>/copilot/manifest.json
 *
 * Note: Copilot's exact skills ingestion is not standardized.
 * This export provides a reasonable directory structure that may
 * require adaptation for specific Copilot configurations.
 */
export const copilotExportTarget: ExportTarget = {
  name: "copilot",

  async plan(
    skills: SkillMetadata[],
    options: ExportOptions
  ): Promise<ExportPlan> {
    const outDir = options.outDir || getDefaultOutputDir("copilot");
    const outputs: ExportPlan["outputs"] = [];
    const warnings: string[] = [
      "Copilot export is a STUB implementation - integration path may vary",
      "Review output structure before using with Copilot",
    ];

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
      const destPath = path.join(outDir, "copilot", "skills", skill.name);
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
      destination: path.join(outDir, "copilot", "manifest.json"),
    });

    // Plan security report if enabled
    if (options.includeSecurity !== false) {
      outputs.push({
        type: "file",
        destination: path.join(outDir, "copilot", "security-report.json"),
      });
    }

    // Plan zip if requested
    if (options.zip) {
      outputs.push({
        type: "zip",
        destination: path.join(outDir, "copilot-export.zip"),
      });
    }

    return {
      target: "copilot",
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
    const outDir = options.outDir || getDefaultOutputDir("copilot");
    const artifacts: string[] = [];
    const warnings: string[] = [...plan.warnings];

    try {
      // Create output directory
      const copilotDir = path.join(outDir, "copilot");
      await fs.mkdir(copilotDir, { recursive: true });

      // Check if output exists and not force
      const skillsOutDir = path.join(copilotDir, "skills");
      try {
        await fs.stat(skillsOutDir);
        if (!options.force) {
          return {
            success: false,
            target: "copilot",
            artifacts: [],
            warnings: [],
            error: `Output directory exists: ${skillsOutDir}. Use --force to overwrite.`,
          };
        }
        await fs.rm(skillsOutDir, { recursive: true });
      } catch {
        // Doesn't exist, good
      }

      const skillOutputs = plan.outputs.filter((o) => o.type === "directory");
      const copiedSkills: { name: string; hasScripts: boolean }[] = [];

      // Copy each skill
      for (const output of skillOutputs) {
        if (!output.source || !output.skillName) continue;

        const { warnings: copyWarnings } = await safeCopyDirectory(
          output.source,
          output.destination,
          { rejectSymlinks: true }
        );

        warnings.push(...copyWarnings);
        artifacts.push(output.destination);

        // Check for scripts
        let hasScripts = false;
        try {
          await fs.stat(path.join(output.destination, "scripts"));
          hasScripts = true;
        } catch {
          // No scripts
        }

        copiedSkills.push({ name: output.skillName, hasScripts });
      }

      // Write manifest
      const manifest: ExportManifest = {
        version: 1,
        target: "copilot",
        generatedAt: new Date().toISOString(),
        skills: copiedSkills.map((s) => ({
          name: s.name,
          path: `copilot/skills/${s.name}`,
          hasScripts: s.hasScripts,
        })),
        notes: [
          "STUB IMPLEMENTATION - Integration path may vary",
          "Skills are exported to copilot/skills/<skill-name>/",
          "Manual configuration may be required for Copilot integration",
          "Review Copilot documentation for specific requirements",
        ],
      };

      const manifestPath = path.join(copilotDir, "manifest.json");
      await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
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
        securityReportPath = path.join(copilotDir, "security-report.json");
        await writeSecurityReport(copilotDir, results);
        artifacts.push(securityReportPath);
      }

      // Create zip if requested
      if (options.zip) {
        const zipPath = path.join(outDir, "copilot-export.zip");
        await createZip(copilotDir, zipPath, "copilot");
        artifacts.push(zipPath);
      }

      return {
        success: true,
        target: "copilot",
        artifacts,
        manifestPath,
        securityReportPath,
        warnings,
      };
    } catch (err) {
      return {
        success: false,
        target: "copilot",
        artifacts,
        warnings,
        error: err instanceof Error ? err.message : "Export failed",
      };
    }
  },
};

// Register the target
registerExportTarget(copilotExportTarget);
