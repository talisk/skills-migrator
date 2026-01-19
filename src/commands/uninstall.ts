import * as path from "path";
import * as fs from "fs/promises";
import type { CommandResult, SkillScope, SkillMetadata } from "../types";
import { getSkill, scanSkills } from "./scan";

export interface UninstallOptions {
  scope?: SkillScope;
  force?: boolean;
  dryRun?: boolean;
}

export interface UninstallResult {
  skillName: string;
  path: string;
  scope: SkillScope;
  fileCount: number;
}

/**
 * Count files in a directory recursively.
 */
async function countFiles(dir: string): Promise<number> {
  let count = 0;

  async function walk(currentDir: string) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        await walk(path.join(currentDir, entry.name));
      } else {
        count++;
      }
    }
  }

  await walk(dir);
  return count;
}

/**
 * Uninstall a skill by name.
 */
export async function uninstallSkill(
  skillName: string,
  options: UninstallOptions = {}
): Promise<CommandResult<UninstallResult>> {
  // Find the skill
  let targetSkill: SkillMetadata | null = null;

  if (options.scope) {
    // Look for skill in specific scope
    const result = await scanSkills({ scope: options.scope });
    targetSkill = result.skills.find((s) => s.name === skillName) || null;
  } else {
    // Use the effective skill (by precedence)
    targetSkill = await getSkill(skillName);
  }

  if (!targetSkill) {
    const scopeMsg = options.scope ? ` in scope '${options.scope}'` : "";
    return {
      success: false,
      error: `Skill '${skillName}' not found${scopeMsg}`,
    };
  }

  // Count files for the result
  let fileCount = 0;
  try {
    fileCount = await countFiles(targetSkill.path);
  } catch {
    // Ignore count errors
  }

  // Dry run - just return what would happen
  if (options.dryRun) {
    return {
      success: true,
      data: {
        skillName: targetSkill.name,
        path: targetSkill.path,
        scope: targetSkill.scope,
        fileCount,
      },
    };
  }

  // Actually remove the skill
  try {
    await fs.rm(targetSkill.path, { recursive: true });

    return {
      success: true,
      data: {
        skillName: targetSkill.name,
        path: targetSkill.path,
        scope: targetSkill.scope,
        fileCount,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to remove skill",
    };
  }
}

/**
 * Get skills that can be uninstalled.
 */
export async function getUninstallableSkills(): Promise<SkillMetadata[]> {
  const result = await scanSkills();
  return result.skills;
}
