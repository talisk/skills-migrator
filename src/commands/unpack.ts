import * as path from "path";
import * as fs from "fs/promises";
import type { CommandResult, SkillScope } from "../types";
import { validateZipEntryPath, shouldIgnoreFile, isPathInside } from "../utils/security";
import { getSkillsDir, resolveScopes } from "../utils/scope";
import { validateSkills } from "./validate";

export interface UnpackOptions {
  scope?: SkillScope;
  name?: string;
  force?: boolean;
  dryRun?: boolean;
}

export interface UnpackResult {
  skillName: string;
  outputPath: string;
  fileCount: number;
  validated: boolean;
}

/**
 * Count files in a directory recursively.
 */
async function countFiles(dir: string): Promise<number> {
  let count = 0;

  async function walk(currentDir: string) {
    try {
      const entries = await fs.readdir(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        if (shouldIgnoreFile(entry.name)) continue;
        if (entry.isDirectory()) {
          await walk(path.join(currentDir, entry.name));
        } else if (entry.isFile()) {
          count++;
        }
      }
    } catch {
      // Ignore errors
    }
  }

  await walk(dir);
  return count;
}

/**
 * Get the root folder name from a zip file.
 */
async function getZipRootFolder(zipPath: string): Promise<string | null> {
  const proc = Bun.spawn(["unzip", "-l", zipPath], {
    stdout: "pipe",
    stderr: "pipe",
  });

  const output = await new Response(proc.stdout).text();
  await proc.exited;

  // Parse output to find root folder
  // Format: "  Length      Date    Time    Name"
  // Example: "        0  01-19-2026 21:44   hello-skill/"
  const lines = output.split("\n");
  for (const line of lines) {
    // Match both date formats: MM-DD-YYYY and YYYY-MM-DD
    const match = line.match(/\s+\d+\s+\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}\s+(.+)/) ||
                  line.match(/\s+\d+\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+(.+)/);
    if (match) {
      const entryPath = match[1];
      const parts = entryPath.split("/");
      if (parts.length >= 1 && parts[0]) {
        return parts[0];
      }
    }
  }
  return null;
}

/**
 * Validate zip contents for security.
 */
async function validateZipContents(
  zipPath: string,
  targetDir: string
): Promise<{ valid: boolean; error?: string }> {
  const proc = Bun.spawn(["unzip", "-l", zipPath], {
    stdout: "pipe",
    stderr: "pipe",
  });

  const output = await new Response(proc.stdout).text();
  await proc.exited;

  const lines = output.split("\n");
  for (const line of lines) {
    // Match both date formats: MM-DD-YYYY and YYYY-MM-DD
    const match = line.match(/\s+\d+\s+\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}\s+(.+)/) ||
                  line.match(/\s+\d+\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+(.+)/);
    if (match) {
      const entryPath = match[1];

      // Check for path traversal
      if (entryPath.includes("..") || path.isAbsolute(entryPath)) {
        return {
          valid: false,
          error: `Unsafe path in zip: ${entryPath}`,
        };
      }

      // Validate resolved path
      const safePath = validateZipEntryPath(targetDir, entryPath);
      if (!safePath) {
        return {
          valid: false,
          error: `Path escapes target directory: ${entryPath}`,
        };
      }
    }
  }

  return { valid: true };
}

/**
 * Unpack a skill from a zip file using system unzip command.
 */
export async function unpackSkill(
  zipPath: string,
  options: UnpackOptions = {}
): Promise<CommandResult<UnpackResult>> {
  const scope = options.scope || "repo";
  const scopeConfig = await resolveScopes();
  const skillsDir = await getSkillsDir(scope, scopeConfig);

  if (!skillsDir) {
    return {
      success: false,
      error: `Cannot resolve skills directory for scope '${scope}'`,
    };
  }

  // Resolve and verify zip path
  const resolvedZipPath = path.resolve(zipPath);
  try {
    await fs.stat(resolvedZipPath);
  } catch {
    return {
      success: false,
      error: `Zip file not found: ${zipPath}`,
    };
  }

  // Ensure skills directory exists
  await fs.mkdir(skillsDir, { recursive: true });

  try {
    // Validate zip contents for security (zip-slip prevention)
    const validation = await validateZipContents(resolvedZipPath, skillsDir);
    if (!validation.valid) {
      return {
        success: false,
        error: validation.error || "Zip validation failed",
      };
    }

    // Get root folder name from zip
    const rootFolder = await getZipRootFolder(resolvedZipPath);

    // Determine skill name
    const skillName =
      options.name || rootFolder || path.basename(zipPath, ".skill.zip");
    const outputPath = path.join(skillsDir, skillName);

    // Check if destination exists
    try {
      await fs.stat(outputPath);
      if (!options.force) {
        return {
          success: false,
          error: `Skill '${skillName}' already exists. Use --force to overwrite.`,
        };
      }
      // Remove existing if force
      await fs.rm(outputPath, { recursive: true });
    } catch {
      // Directory doesn't exist, good to proceed
    }

    // Dry run - just return what would happen
    if (options.dryRun) {
      return {
        success: true,
        data: {
          skillName,
          outputPath,
          fileCount: 0,
          validated: false,
        },
      };
    }

    // Create temp directory for extraction
    const tempDir = path.join(skillsDir, `_temp_${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });

    try {
      // Extract to temp directory
      const proc = Bun.spawn(["unzip", "-o", resolvedZipPath, "-d", tempDir], {
        stdout: "pipe",
        stderr: "pipe",
      });

      const exitCode = await proc.exited;
      if (exitCode !== 0) {
        const stderr = await new Response(proc.stderr).text();
        throw new Error(`unzip failed: ${stderr}`);
      }

      // Move extracted content to final location
      const extractedDir = rootFolder
        ? path.join(tempDir, rootFolder)
        : tempDir;

      // Verify extracted directory exists
      try {
        await fs.stat(extractedDir);
      } catch {
        throw new Error("Extraction failed: no content found");
      }

      // Move to final location
      await fs.rename(extractedDir, outputPath);

      // Count files
      const fileCount = await countFiles(outputPath);

      // Validate the extracted skill
      const validationResults = await validateSkills(skillName);
      const validated =
        validationResults.length > 0 && validationResults[0].valid;

      return {
        success: true,
        data: {
          skillName,
          outputPath,
          fileCount,
          validated,
        },
      };
    } finally {
      // Cleanup temp directory
      await fs.rm(tempDir, { recursive: true }).catch(() => {});
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to unpack skill",
    };
  }
}
