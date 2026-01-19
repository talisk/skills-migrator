import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { parseArgs, getHelpText, getVersion } from "./cli";
import { App } from "./views/App";
import { ListView } from "./views/ListView";
import { ValidateView } from "./views/ValidateView";
import { DoctorView } from "./views/DoctorView";
import { SecurityView } from "./views/SecurityView";
import { ExportView } from "./views/ExportView";

// Import commands
import { initSkills } from "./commands/init";
import { scanSkills } from "./commands/scan";
import { validateSkills, getValidationSummary, getValidationExitCode } from "./commands/validate";
import { scanSkillsSecurity, getSecurityExitCode } from "./core/securityScan";
import { packSkill } from "./commands/pack";
import { unpackSkill } from "./commands/unpack";
import { installSkill } from "./commands/install";
import { uninstallSkill } from "./commands/uninstall";
import { updateLockfile, compareLockfile } from "./commands/lockfile";
import { syncFromLockfile } from "./commands/sync";
import { runDoctor, getDoctorExitCode } from "./commands/doctor";
import {
  runExport,
  getExportPlan,
  isValidTarget,
  getExportHelpText,
} from "./commands/export";
import type { ExportTargetName } from "./types";

async function main() {
  const args = parseArgs(process.argv.slice(2));

  // Handle help
  if (args.flags.help) {
    console.log(getHelpText());
    process.exit(0);
  }

  // Handle version
  if (args.flags.version) {
    console.log(`skills-migrator v${getVersion()}`);
    process.exit(0);
  }

  // JSON output mode - run command and output JSON
  if (args.globalOptions.outputMode === "json") {
    await runJsonCommand(args);
    return;
  }

  // Quiet mode - minimal output
  if (args.globalOptions.outputMode === "quiet") {
    await runQuietCommand(args);
    return;
  }

  // Interactive mode - use OpenTUI
  await runInteractiveCommand(args);
}

async function runJsonCommand(args: ReturnType<typeof parseArgs>) {
  let result: unknown;
  let exitCode = 0;

  switch (args.command) {
    case "init": {
      const initResult = await initSkills({ noSample: args.flags.noSample });
      result = initResult;
      exitCode = initResult.success ? 0 : 1;
      break;
    }
    case "scan": {
      const scanResult = await scanSkills({
        scope: args.flags.all ? "all" : args.flags.scope,
        strict: args.flags.strict,
      });
      result = scanResult;
      break;
    }
    case "list": {
      const scanResult = await scanSkills();
      result = {
        groups: scanResult.groups.map((g) => ({
          name: g.name,
          effective: {
            scope: g.effective.scope,
            path: g.effective.path,
            hasSkillMd: g.effective.hasSkillMd,
          },
          hasConflict: g.hasConflict,
          instances: g.skills.length,
        })),
      };
      break;
    }
    case "validate": {
      const validationResults = await validateSkills(args.args[0], {
        strict: args.flags.strict,
      });
      const summary = getValidationSummary(validationResults);
      result = { results: validationResults, summary };
      exitCode = getValidationExitCode(validationResults);
      break;
    }
    case "security": {
      const scanResult = await scanSkills();
      let skills = scanResult.skills;
      if (args.args[0]) {
        skills = skills.filter((s) => s.name === args.args[0]);
      }
      const securityResults = await scanSkillsSecurity(skills);
      result = {
        results: securityResults,
        summary: {
          totalSkills: securityResults.length,
          highRisk: securityResults.filter((r) => r.summary.high > 0).length,
          warnings: securityResults.filter((r) => r.summary.warn > 0).length,
        },
      };
      exitCode = getSecurityExitCode(securityResults);
      break;
    }
    case "pack": {
      if (!args.args[0]) {
        result = { error: "Skill name required" };
        exitCode = 1;
      } else {
        const packResult = await packSkill(args.args[0]);
        result = packResult;
        exitCode = packResult.success ? 0 : 1;
      }
      break;
    }
    case "unpack": {
      if (!args.args[0]) {
        result = { error: "Zip file path required" };
        exitCode = 1;
      } else {
        const unpackResult = await unpackSkill(args.args[0], {
          scope: args.flags.scope,
          name: args.flags.name,
          force: args.flags.force,
          dryRun: args.flags.dryRun,
        });
        result = unpackResult;
        exitCode = unpackResult.success ? 0 : 1;
      }
      break;
    }
    case "install": {
      if (!args.args[0]) {
        result = { error: "Source path required" };
        exitCode = 1;
      } else {
        const installResult = await installSkill(args.args[0], {
          scope: args.flags.scope,
          name: args.flags.name,
          force: args.flags.force,
          dryRun: args.flags.dryRun,
        });
        result = installResult;
        exitCode = installResult.success ? 0 : 1;
      }
      break;
    }
    case "uninstall": {
      if (!args.args[0]) {
        result = { error: "Skill name required" };
        exitCode = 1;
      } else {
        const uninstallResult = await uninstallSkill(args.args[0], {
          scope: args.flags.scope,
          force: args.flags.force,
          dryRun: args.flags.dryRun,
        });
        result = uninstallResult;
        exitCode = uninstallResult.success ? 0 : 1;
      }
      break;
    }
    case "lock": {
      const lockResult = await updateLockfile();
      result = lockResult;
      exitCode = lockResult.success ? 0 : 1;
      break;
    }
    case "sync": {
      const syncResult = await syncFromLockfile({
        dryRun: args.flags.dryRun,
        force: args.flags.force,
      });
      result = syncResult;
      exitCode = syncResult.success ? 0 : 1;
      break;
    }
    case "doctor": {
      const doctorResult = await runDoctor();
      if (doctorResult.success && doctorResult.data) {
        result = doctorResult.data;
        exitCode = getDoctorExitCode(doctorResult.data);
      } else {
        result = { error: doctorResult.error };
        exitCode = 1;
      }
      break;
    }
    case "export": {
      const targetName = args.args[0];
      if (!targetName || !isValidTarget(targetName)) {
        result = {
          error: `Invalid export target: ${targetName || "(none)"}`,
          validTargets: ["codex", "claude", "copilot", "cursor"],
        };
        exitCode = 1;
        break;
      }

      if (args.flags.dryRun) {
        const planResult = await getExportPlan({
          target: targetName as ExportTargetName,
          outDir: args.flags.out,
          zip: args.flags.zip,
          mode: args.flags.mode,
          only: args.flags.only,
          dryRun: true,
          force: args.flags.force,
          includeSecurity: !args.flags.noSecurity,
        });
        result = planResult;
        exitCode = planResult.success ? 0 : 1;
      } else {
        const exportResult = await runExport({
          target: targetName as ExportTargetName,
          outDir: args.flags.out,
          zip: args.flags.zip,
          mode: args.flags.mode,
          only: args.flags.only,
          dryRun: false,
          force: args.flags.force,
          includeSecurity: !args.flags.noSecurity,
        });
        result = exportResult.data;
        exitCode = exportResult.success ? 0 : 1;
      }
      break;
    }
    default:
      result = { error: `Unknown command: ${args.command}`, help: getHelpText() };
      exitCode = 1;
  }

  console.log(JSON.stringify(result, null, 2));
  process.exit(exitCode);
}

async function runQuietCommand(args: ReturnType<typeof parseArgs>) {
  let exitCode = 0;

  switch (args.command) {
    case "init": {
      const result = await initSkills({ noSample: args.flags.noSample });
      if (result.success) {
        console.log(result.data?.skillsDir);
      }
      exitCode = result.success ? 0 : 1;
      break;
    }
    case "scan":
    case "list": {
      const result = await scanSkills();
      for (const group of result.groups) {
        console.log(group.name);
      }
      break;
    }
    case "validate": {
      const results = await validateSkills(args.args[0], { strict: args.flags.strict });
      exitCode = getValidationExitCode(results);
      if (exitCode !== 0) {
        for (const r of results) {
          if (!r.valid) {
            console.error(`${r.skill.name}: ${r.errors.map((e) => e.code).join(", ")}`);
          }
        }
      }
      break;
    }
    case "security": {
      const scanResult = await scanSkills();
      let skills = scanResult.skills;
      if (args.args[0]) {
        skills = skills.filter((s) => s.name === args.args[0]);
      }
      const securityResults = await scanSkillsSecurity(skills);
      exitCode = getSecurityExitCode(securityResults);
      if (exitCode !== 0) {
        for (const r of securityResults) {
          if (r.summary.high > 0 || r.summary.warn > 0) {
            console.error(`${r.skillName}: ${r.summary.high} high, ${r.summary.warn} warn`);
          }
        }
      }
      break;
    }
    case "pack": {
      const result = await packSkill(args.args[0] || "");
      if (result.success) {
        console.log(result.data?.outputPath);
      }
      exitCode = result.success ? 0 : 1;
      break;
    }
    case "unpack": {
      const result = await unpackSkill(args.args[0] || "", {
        scope: args.flags.scope,
        name: args.flags.name,
        force: args.flags.force,
        dryRun: args.flags.dryRun,
      });
      if (result.success) {
        console.log(result.data?.outputPath);
      }
      exitCode = result.success ? 0 : 1;
      break;
    }
    case "install": {
      const result = await installSkill(args.args[0] || "", {
        scope: args.flags.scope,
        name: args.flags.name,
        force: args.flags.force,
        dryRun: args.flags.dryRun,
      });
      if (result.success) {
        console.log(result.data?.outputPath);
      }
      exitCode = result.success ? 0 : 1;
      break;
    }
    case "uninstall": {
      const result = await uninstallSkill(args.args[0] || "", {
        scope: args.flags.scope,
        force: args.flags.force,
        dryRun: args.flags.dryRun,
      });
      exitCode = result.success ? 0 : 1;
      break;
    }
    case "lock": {
      const result = await updateLockfile();
      exitCode = result.success ? 0 : 1;
      break;
    }
    case "sync": {
      const result = await syncFromLockfile({
        dryRun: args.flags.dryRun,
        force: args.flags.force,
      });
      exitCode = result.success ? 0 : 1;
      break;
    }
    case "doctor": {
      const result = await runDoctor();
      if (result.success && result.data) {
        exitCode = getDoctorExitCode(result.data);
      } else {
        exitCode = 1;
      }
      break;
    }
    case "export": {
      const targetName = args.args[0];
      if (!targetName || !isValidTarget(targetName)) {
        exitCode = 1;
        break;
      }
      const result = await runExport({
        target: targetName as ExportTargetName,
        outDir: args.flags.out,
        zip: args.flags.zip,
        mode: args.flags.mode,
        only: args.flags.only,
        dryRun: args.flags.dryRun,
        force: args.flags.force,
        includeSecurity: !args.flags.noSecurity,
      });
      if (result.success && result.data) {
        for (const artifact of result.data.artifacts) {
          console.log(artifact);
        }
      }
      exitCode = result.success ? 0 : 1;
      break;
    }
    default:
      console.error(`Unknown command: ${args.command}`);
      exitCode = 1;
  }

  process.exit(exitCode);
}

async function runInteractiveCommand(args: ReturnType<typeof parseArgs>) {
  // Commands that use OpenTUI interactive views
  const interactiveCommands = ["", "list", "validate", "doctor", "security"];
  // Export without target also uses interactive view
  const isExportWizard = args.command === "export" && !args.args[0];

  if (interactiveCommands.includes(args.command) || isExportWizard) {
    const renderer = await createCliRenderer();
    const root = createRoot(renderer);

    switch (args.command) {
      case "":
        root.render(<App />);
        break;
      case "list":
        root.render(<ListView />);
        break;
      case "validate":
        root.render(
          <ValidateView skillName={args.args[0]} strict={args.flags.strict} />
        );
        break;
      case "doctor":
        root.render(<DoctorView />);
        break;
      case "security":
        root.render(<SecurityView skillName={args.args[0]} />);
        break;
      case "export":
        root.render(<ExportView />);
        break;
    }
    return; // OpenTUI handles the lifecycle
  }

  // Non-interactive commands - run and exit (no OpenTUI renderer)
  switch (args.command) {
    case "init": {
      const result = await initSkills({ noSample: args.flags.noSample });
      if (result.success) {
        console.log(`✓ Skills directory initialized at ${result.data?.skillsDir}`);
        if (result.data?.sampleCreated && result.data?.sampleFullName) {
          console.log(`  Created sample skill: ${result.data.sampleFullName}`);
          console.log(`  Path: ${result.data.samplePath}`);
        }
      } else {
        console.error(`✗ Failed to initialize: ${result.error}`);
      }
      process.exit(result.success ? 0 : 1);
      break;
    }

    case "scan": {
      const result = await scanSkills({
        strict: args.flags.strict,
      });
      console.log(`Found ${result.skills.length} skill(s) in ${result.groups.length} group(s)`);
      console.log(`Skills directory: ~/.agent-skills`);
      console.log();
      for (const group of result.groups) {
        const baseName = group.namespace ? `@${group.namespace}/${group.name}` : group.name;
        const versionCount = group.skills.length;
        const activeVersion = group.effective.id.version || "(unversioned)";
        const marker = group.hasConflict ? " [conflict]" : "";
        console.log(`  ${baseName}${marker}`);
        console.log(`    Active: ${activeVersion} (${versionCount} version${versionCount > 1 ? "s" : ""})`);
        if (versionCount > 1) {
          const versions = group.skills.map(s => s.id.version || "unversioned").join(", ");
          console.log(`    All versions: ${versions}`);
        }
      }
      if (result.errors.length > 0) {
        console.error(`\n${result.errors.length} error(s) during scan`);
      }
      process.exit(0);
      break;
    }

    case "pack": {
      if (!args.args[0]) {
        console.error("Usage: skills pack <skill-name>");
        process.exit(1);
      }
      const result = await packSkill(args.args[0]);
      if (result.success) {
        console.log(`✓ Packed ${result.data?.fileCount} files`);
        console.log(`  Output: ${result.data?.outputPath}`);
        console.log(`  Checksum: ${result.data?.checksum}`);
      } else {
        console.error(`✗ Failed to pack: ${result.error}`);
      }
      process.exit(result.success ? 0 : 1);
      break;
    }

    case "unpack": {
      if (!args.args[0]) {
        console.error("Usage: skills unpack <zip-file>");
        process.exit(1);
      }
      const result = await unpackSkill(args.args[0], {
        scope: args.flags.scope,
        name: args.flags.name,
        force: args.flags.force,
        dryRun: args.flags.dryRun,
      });
      if (result.success) {
        if (args.flags.dryRun) {
          console.log(`[dry-run] Would unpack to: ${result.data?.outputPath}`);
        } else {
          console.log(`✓ Unpacked ${result.data?.fileCount} files`);
          console.log(`  Skill: ${result.data?.skillName}`);
          console.log(`  Path: ${result.data?.outputPath}`);
        }
      } else {
        console.error(`✗ Failed to unpack: ${result.error}`);
      }
      process.exit(result.success ? 0 : 1);
      break;
    }

    case "install": {
      if (!args.args[0]) {
        console.error("Usage: skills install <source>");
        process.exit(1);
      }
      const result = await installSkill(args.args[0], {
        scope: args.flags.scope,
        name: args.flags.name,
        force: args.flags.force,
        dryRun: args.flags.dryRun,
      });
      if (result.success) {
        if (args.flags.dryRun) {
          console.log(`[dry-run] Would install to: ${result.data?.outputPath}`);
        } else {
          console.log(`✓ Installed ${result.data?.skillName}`);
          console.log(`  Files: ${result.data?.fileCount}`);
          console.log(`  Path: ${result.data?.outputPath}`);
          if (result.data?.hasScripts) {
            console.log(`  ⚠ Warning: Skill contains scripts (not auto-executed)`);
          }
        }
      } else {
        console.error(`✗ Failed to install: ${result.error}`);
      }
      process.exit(result.success ? 0 : 1);
      break;
    }

    case "uninstall": {
      if (!args.args[0]) {
        console.error("Usage: skills uninstall <skill-name>");
        process.exit(1);
      }
      const result = await uninstallSkill(args.args[0], {
        scope: args.flags.scope,
        force: args.flags.force,
        dryRun: args.flags.dryRun,
      });
      if (result.success) {
        if (args.flags.dryRun) {
          console.log(`[dry-run] Would remove: ${result.data?.path}`);
        } else {
          console.log(`✓ Removed ${result.data?.skillName}`);
          console.log(`  Files: ${result.data?.fileCount}`);
        }
      } else {
        console.error(`✗ Failed to uninstall: ${result.error}`);
      }
      process.exit(result.success ? 0 : 1);
      break;
    }

    case "lock": {
      const result = await updateLockfile();
      if (result.success) {
        console.log(`✓ Lockfile updated`);
        console.log(`  Skills: ${result.data?.skills.length}`);
      } else {
        console.error(`✗ Failed to update lockfile: ${result.error}`);
      }
      process.exit(result.success ? 0 : 1);
      break;
    }

    case "sync": {
      const result = await syncFromLockfile({
        dryRun: args.flags.dryRun,
        force: args.flags.force,
      });
      if (result.success && result.data) {
        if (args.flags.dryRun) {
          console.log(`[dry-run] Would sync:`);
        } else {
          console.log(`✓ Sync complete`);
        }
        if (result.data.installed.length > 0) {
          console.log(`  Installed: ${result.data.installed.join(", ")}`);
        }
        if (result.data.removed.length > 0) {
          console.log(`  Removed: ${result.data.removed.join(", ")}`);
        }
        if (result.data.skipped.length > 0) {
          console.log(`  Skipped: ${result.data.skipped.join(", ")}`);
        }
        if (result.data.errors.length > 0) {
          console.error(`  Errors:`);
          for (const err of result.data.errors) {
            console.error(`    ${err.name}: ${err.error}`);
          }
        }
      } else {
        console.error(`✗ Failed to sync: ${result.error}`);
      }
      process.exit(result.success ? 0 : 1);
      break;
    }

    case "export": {
      const targetName = args.args[0];
      // Note: No target case is handled in interactive block above
      if (!isValidTarget(targetName)) {
        console.error(`Invalid export target: ${targetName}`);
        console.log(`Valid targets: codex, claude, copilot, cursor`);
        process.exit(1);
        break;
      }

      const exportOptions = {
        target: targetName as ExportTargetName,
        outDir: args.flags.out,
        zip: args.flags.zip,
        mode: args.flags.mode,
        only: args.flags.only,
        dryRun: args.flags.dryRun,
        force: args.flags.force,
        includeSecurity: !args.flags.noSecurity,
      };

      if (args.flags.dryRun) {
        const planResult = await getExportPlan(exportOptions);
        if (planResult.success && planResult.data) {
          console.log(`[dry-run] Export plan for ${targetName}:`);
          console.log(`  Skills: ${planResult.data.skills.join(", ")}`);
          console.log(`  Outputs:`);
          for (const output of planResult.data.outputs) {
            console.log(`    ${output.type}: ${output.destination}`);
          }
          if (planResult.data.warnings.length > 0) {
            console.log(`  Warnings:`);
            for (const warn of planResult.data.warnings) {
              console.log(`    ⚠ ${warn}`);
            }
          }
          if (planResult.data.securitySummary) {
            const sec = planResult.data.securitySummary;
            if (sec.skillsWithHighRisk.length > 0) {
              console.log(`  ⚠ High-risk skills: ${sec.skillsWithHighRisk.join(", ")}`);
            }
          }
        } else {
          console.error(`✗ Failed to plan export: ${planResult.error}`);
          process.exit(1);
        }
      } else {
        const result = await runExport(exportOptions);
        if (result.success && result.data) {
          console.log(`✓ Export complete for ${targetName}`);
          console.log(`  Artifacts:`);
          for (const artifact of result.data.artifacts) {
            console.log(`    ${artifact}`);
          }
          if (result.data.manifestPath) {
            console.log(`  Manifest: ${result.data.manifestPath}`);
          }
          if (result.data.securityReportPath) {
            console.log(`  Security report: ${result.data.securityReportPath}`);
          }
          if (result.data.warnings.length > 0) {
            console.log(`  Warnings:`);
            for (const warn of result.data.warnings) {
              console.log(`    ⚠ ${warn}`);
            }
          }
        } else {
          console.error(`✗ Export failed: ${result.data?.error || result.error}`);
          process.exit(1);
        }
      }
      process.exit(0);
      break;
    }

    default:
      console.error(`Unknown command: ${args.command}`);
      console.log(getHelpText());
      process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
