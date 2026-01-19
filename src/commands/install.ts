import * as path from "path";
import * as fs from "fs/promises";
import type { CommandResult, SkillScope, InstallSource } from "../types";
import { getSkillsDir, resolveScopes } from "../utils/scope";
import {
  isPathInside,
  shouldIgnoreFile,
  checkSymlinksInDirectory,
} from "../utils/security";
import { validateSkills } from "./validate";
import { unpackSkill } from "./unpack";

export interface InstallOptions {
  scope?: SkillScope;
  name?: string;
  force?: boolean;
  dryRun?: boolean;
}

export interface InstallResult {
  skillName: string;
  outputPath: string;
  source: InstallSource;
  fileCount: number;
  validated: boolean;
  hasScripts: boolean;
}

/**
 * Determine the source type from a path.
 */
function determineSourceType(sourcePath: string): InstallSource {
  if (sourcePath.startsWith("http://") || sourcePath.startsWith("https://")) {
    return { type: "url", path: sourcePath };
  }
  if (sourcePath.endsWith(".zip") || sourcePath.endsWith(".skill.zip")) {
    return { type: "zip", path: sourcePath };
  }
  if (sourcePath.endsWith(".git") || sourcePath.includes("github.com")) {
    return { type: "git", path: sourcePath };
  }
  return { type: "directory", path: sourcePath };
}

/**
 * Copy a directory recursively with security checks.
 */
async function copyDirectory(
  src: string,
  dest: string,
  basePath: string
): Promise<{ fileCount: number; hasScripts: boolean }> {
  let fileCount = 0;
  let hasScripts = false;

  async function copyRecursive(srcDir: string, destDir: string) {
    await fs.mkdir(destDir, { recursive: true });
    const entries = await fs.readdir(srcDir, { withFileTypes: true });

    for (const entry of entries) {
      if (shouldIgnoreFile(entry.name)) {
        continue;
      }

      const srcPath = path.join(srcDir, entry.name);
      const destPath = path.join(destDir, entry.name);

      // Security check: ensure destination is inside base path
      if (!isPathInside(basePath, destPath)) {
        throw new Error(`Path traversal detected: ${destPath}`);
      }

      if (entry.isDirectory()) {
        if (entry.name === "scripts") {
          hasScripts = true;
        }
        await copyRecursive(srcPath, destPath);
      } else if (entry.isFile()) {
        await fs.copyFile(srcPath, destPath);
        fileCount++;
      } else if (entry.isSymbolicLink()) {
        // Copy symlinks as-is but warn later during validation
        const linkTarget = await fs.readlink(srcPath);
        await fs.symlink(linkTarget, destPath);
        fileCount++;
      }
    }
  }

  await copyRecursive(src, dest);
  return { fileCount, hasScripts };
}

/**
 * Install a skill from various sources.
 */
export async function installSkill(
  sourcePath: string,
  options: InstallOptions = {}
): Promise<CommandResult<InstallResult>> {
  const source = determineSourceType(sourcePath);
  const scope = options.scope || "repo";
  const scopeConfig = await resolveScopes();
  const skillsDir = await getSkillsDir(scope, scopeConfig);

  if (!skillsDir) {
    return {
      success: false,
      error: `Cannot resolve skills directory for scope '${scope}'`,
    };
  }

  // Ensure skills directory exists
  await fs.mkdir(skillsDir, { recursive: true });

  // Handle different source types
  switch (source.type) {
    case "zip":
      return unpackSkill(source.path, {
        scope,
        name: options.name,
        force: options.force,
        dryRun: options.dryRun,
      }).then((result) => {
        if (result.success && result.data) {
          return {
            success: true,
            data: {
              skillName: result.data.skillName,
              outputPath: result.data.outputPath,
              source,
              fileCount: result.data.fileCount,
              validated: result.data.validated,
              hasScripts: false, // Will be checked during validation
            },
          };
        }
        return result as CommandResult<InstallResult>;
      });

    case "url":
      return installFromUrl(source.path, skillsDir, options);

    case "directory":
      return installFromDirectory(source.path, skillsDir, options);

    case "git":
      return {
        success: false,
        error: "Git installation is not yet implemented (Phase 2)",
      };

    default:
      return {
        success: false,
        error: `Unknown source type: ${(source as InstallSource).type}`,
      };
  }
}

/**
 * Install from a local directory.
 */
async function installFromDirectory(
  sourcePath: string,
  skillsDir: string,
  options: InstallOptions
): Promise<CommandResult<InstallResult>> {
  const resolvedSource = path.resolve(sourcePath);

  // Verify source exists and is a directory
  try {
    const stat = await fs.stat(resolvedSource);
    if (!stat.isDirectory()) {
      return {
        success: false,
        error: `Source is not a directory: ${sourcePath}`,
      };
    }
  } catch {
    return {
      success: false,
      error: `Source directory not found: ${sourcePath}`,
    };
  }

  // Check for SKILL.md in source
  const hasSkillMd = await fs
    .stat(path.join(resolvedSource, "SKILL.md"))
    .then((s) => s.isFile())
    .catch(() => false);

  if (!hasSkillMd) {
    return {
      success: false,
      error: `Source directory does not contain SKILL.md: ${sourcePath}`,
    };
  }

  // Check for unsafe symlinks in source
  const unsafeSymlinks = await checkSymlinksInDirectory(
    resolvedSource,
    resolvedSource
  );
  if (unsafeSymlinks.length > 0) {
    return {
      success: false,
      error: `Source contains unsafe symlinks: ${unsafeSymlinks.map((s) => s.path).join(", ")}`,
    };
  }

  // Determine skill name
  const skillName = options.name || path.basename(resolvedSource);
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
    if (!options.dryRun) {
      await fs.rm(outputPath, { recursive: true });
    }
  } catch {
    // Good, doesn't exist
  }

  // Dry run
  if (options.dryRun) {
    return {
      success: true,
      data: {
        skillName,
        outputPath,
        source: { type: "directory", path: sourcePath },
        fileCount: 0,
        validated: false,
        hasScripts: false,
      },
    };
  }

  // Copy the directory
  try {
    const { fileCount, hasScripts } = await copyDirectory(
      resolvedSource,
      outputPath,
      skillsDir
    );

    // Validate the installed skill
    const validationResults = await validateSkills(skillName);
    const validated =
      validationResults.length > 0 && validationResults[0].valid;

    return {
      success: true,
      data: {
        skillName,
        outputPath,
        source: { type: "directory", path: sourcePath },
        fileCount,
        validated,
        hasScripts,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to copy skill",
    };
  }
}

/**
 * Install from a URL (download zip and unpack).
 */
async function installFromUrl(
  url: string,
  skillsDir: string,
  options: InstallOptions
): Promise<CommandResult<InstallResult>> {
  try {
    // Download the zip file
    const response = await fetch(url);
    if (!response.ok) {
      return {
        success: false,
        error: `Failed to download: ${response.status} ${response.statusText}`,
      };
    }

    // Write to temp file
    const tempZipPath = path.join(skillsDir, `_temp_${Date.now()}.zip`);
    const arrayBuffer = await response.arrayBuffer();
    await Bun.write(tempZipPath, arrayBuffer);

    try {
      // Unpack the downloaded zip
      const result = await unpackSkill(tempZipPath, {
        scope: options.scope,
        name: options.name,
        force: options.force,
        dryRun: options.dryRun,
      });

      if (result.success && result.data) {
        return {
          success: true,
          data: {
            skillName: result.data.skillName,
            outputPath: result.data.outputPath,
            source: { type: "url", path: url },
            fileCount: result.data.fileCount,
            validated: result.data.validated,
            hasScripts: false,
          },
        };
      }
      return result as CommandResult<InstallResult>;
    } finally {
      // Clean up temp file
      await fs.unlink(tempZipPath).catch(() => {});
    }
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to download skill",
    };
  }
}
