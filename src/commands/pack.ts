import * as path from "path";
import * as fs from "fs/promises";
import type { CommandResult, SkillMetadata } from "../types";
import { getSkill } from "./scan";
import { hashDirectory } from "../utils/checksum";
import { shouldIgnoreFile } from "../utils/security";

export interface PackResult {
  outputPath: string;
  skillName: string;
  checksum: string;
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
      if (shouldIgnoreFile(entry.name)) continue;
      if (entry.isDirectory()) {
        await walk(path.join(currentDir, entry.name));
      } else if (entry.isFile()) {
        count++;
      }
    }
  }

  await walk(dir);
  return count;
}

/**
 * Pack a skill into a zip file using system zip command.
 */
export async function packSkill(
  skillName: string,
  outputDir?: string
): Promise<CommandResult<PackResult>> {
  const skill = await getSkill(skillName);

  if (!skill) {
    return {
      success: false,
      error: `Skill '${skillName}' not found`,
    };
  }

  const targetDir = outputDir || process.cwd();
  const outputPath = path.join(targetDir, `${skillName}.skill.zip`);

  try {
    // Calculate checksum before packing
    const checksum = await hashDirectory(skill.path);

    // Count files
    const fileCount = await countFiles(skill.path);

    // Remove existing zip if present
    try {
      await fs.unlink(outputPath);
    } catch {
      // Ignore if doesn't exist
    }

    // Get the parent directory and skill directory name
    const parentDir = path.dirname(skill.path);
    const skillDirName = path.basename(skill.path);

    // Use system zip command
    const proc = Bun.spawn(
      [
        "zip",
        "-r",
        "-X",
        outputPath,
        skillDirName,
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
      return {
        success: false,
        error: `zip command failed: ${stderr}`,
      };
    }

    return {
      success: true,
      data: {
        outputPath,
        skillName: skill.name,
        checksum,
        fileCount,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to pack skill",
    };
  }
}

/**
 * Get info about what would be packed without actually packing.
 */
export async function getPackInfo(
  skillName: string
): Promise<CommandResult<{ skill: SkillMetadata; fileCount: number; checksum: string }>> {
  const skill = await getSkill(skillName);

  if (!skill) {
    return {
      success: false,
      error: `Skill '${skillName}' not found`,
    };
  }

  try {
    const checksum = await hashDirectory(skill.path);

    let fileCount = 0;
    async function countFiles(dir: string) {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (shouldIgnoreFile(entry.name)) continue;
        if (entry.isDirectory()) {
          await countFiles(path.join(dir, entry.name));
        } else if (entry.isFile()) {
          fileCount++;
        }
      }
    }

    await countFiles(skill.path);

    return {
      success: true,
      data: { skill, fileCount, checksum },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to get pack info",
    };
  }
}
