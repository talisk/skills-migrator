import * as path from "path";
import * as fs from "fs/promises";
import type { CommandResult, SkillScope } from "../types";
import { readLockfile, compareLockfile, type LockfileDiff } from "./lockfile";
import { installSkill } from "./install";
import { uninstallSkill } from "./uninstall";
import { resolveScopes } from "../utils/scope";

export interface SyncOptions {
  dryRun?: boolean;
  force?: boolean;
}

export interface SyncResult {
  installed: string[];
  removed: string[];
  skipped: string[];
  errors: { name: string; error: string }[];
}

/**
 * Sync skills from lockfile or source directory.
 */
export async function syncFromLockfile(
  options: SyncOptions = {}
): Promise<CommandResult<SyncResult>> {
  const lockfileResult = await readLockfile();

  if (!lockfileResult.success || !lockfileResult.data) {
    return {
      success: false,
      error: lockfileResult.error || "Failed to read lockfile",
    };
  }

  const diffResult = await compareLockfile();

  if (!diffResult.success || !diffResult.data) {
    return {
      success: false,
      error: diffResult.error || "Failed to compare with lockfile",
    };
  }

  const diff = diffResult.data;
  const scopeConfig = await resolveScopes();

  if (!scopeConfig.repoRoot) {
    return {
      success: false,
      error: "Not in a git repository",
    };
  }

  const result: SyncResult = {
    installed: [],
    removed: [],
    skipped: [],
    errors: [],
  };

  // Handle removed skills (in lockfile but not in current state)
  // These are skills that should be restored
  for (const skillName of diff.removed) {
    const lockEntry = lockfileResult.data.skills.find(
      (s) => s.name === skillName
    );
    if (!lockEntry) continue;

    const sourcePath = path.resolve(scopeConfig.repoRoot, lockEntry.path);

    // Check if source exists (for local skills)
    try {
      await fs.stat(sourcePath);

      if (options.dryRun) {
        result.installed.push(skillName);
        continue;
      }

      const installResult = await installSkill(sourcePath, {
        scope: lockEntry.scope,
        name: skillName,
        force: options.force,
      });

      if (installResult.success) {
        result.installed.push(skillName);
      } else {
        result.errors.push({
          name: skillName,
          error: installResult.error || "Unknown error",
        });
      }
    } catch {
      // Source doesn't exist, can't restore
      result.skipped.push(skillName);
    }
  }

  // Handle added skills (in current state but not in lockfile)
  // In strict sync mode, these could be removed
  if (options.force) {
    for (const skillName of diff.added) {
      if (options.dryRun) {
        result.removed.push(skillName);
        continue;
      }

      const uninstallResult = await uninstallSkill(skillName, {
        force: true,
      });

      if (uninstallResult.success) {
        result.removed.push(skillName);
      } else {
        result.errors.push({
          name: skillName,
          error: uninstallResult.error || "Unknown error",
        });
      }
    }
  } else {
    // Just note them as skipped
    result.skipped.push(...diff.added);
  }

  return {
    success: true,
    data: result,
  };
}

/**
 * Sync skills from a directory (copy strategy).
 */
export async function syncFromDirectory(
  sourceDir: string,
  options: SyncOptions = {}
): Promise<CommandResult<SyncResult>> {
  const result: SyncResult = {
    installed: [],
    removed: [],
    skipped: [],
    errors: [],
  };

  try {
    const resolvedSource = path.resolve(sourceDir);
    const entries = await fs.readdir(resolvedSource, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;

      const skillPath = path.join(resolvedSource, entry.name);

      // Check if it has SKILL.md
      try {
        await fs.stat(path.join(skillPath, "SKILL.md"));
      } catch {
        result.skipped.push(entry.name);
        continue;
      }

      if (options.dryRun) {
        result.installed.push(entry.name);
        continue;
      }

      const installResult = await installSkill(skillPath, {
        scope: "repo",
        name: entry.name,
        force: options.force,
      });

      if (installResult.success) {
        result.installed.push(entry.name);
      } else {
        result.errors.push({
          name: entry.name,
          error: installResult.error || "Unknown error",
        });
      }
    }

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to sync from directory",
    };
  }
}
