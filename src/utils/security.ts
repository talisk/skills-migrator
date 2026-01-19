import * as path from "path";
import * as fs from "fs/promises";

/**
 * Check if a target path is inside a base directory.
 * Prevents path traversal attacks.
 */
export function isPathInside(base: string, target: string): boolean {
  const resolvedBase = path.resolve(base);
  const resolvedTarget = path.resolve(target);

  // Ensure base ends with separator for accurate prefix check
  const baseWithSep = resolvedBase.endsWith(path.sep)
    ? resolvedBase
    : resolvedBase + path.sep;

  return (
    resolvedTarget === resolvedBase ||
    resolvedTarget.startsWith(baseWithSep)
  );
}

/**
 * Validate a zip entry path to prevent zip-slip attacks.
 * Returns the safe resolved path or null if unsafe.
 */
export function validateZipEntryPath(
  extractDir: string,
  entryPath: string
): string | null {
  // Normalize the entry path
  const normalizedEntry = path.normalize(entryPath);

  // Reject absolute paths
  if (path.isAbsolute(normalizedEntry)) {
    return null;
  }

  // Reject paths that traverse upward
  if (normalizedEntry.startsWith("..")) {
    return null;
  }

  const resolvedPath = path.resolve(extractDir, normalizedEntry);

  // Final check: ensure resolved path is inside extract directory
  if (!isPathInside(extractDir, resolvedPath)) {
    return null;
  }

  return resolvedPath;
}

/**
 * Check if a symlink target escapes the base directory.
 */
export async function isSymlinkSafe(
  base: string,
  symlinkPath: string
): Promise<{ safe: boolean; target?: string }> {
  try {
    const target = await fs.readlink(symlinkPath);
    const resolvedTarget = path.resolve(path.dirname(symlinkPath), target);

    return {
      safe: isPathInside(base, resolvedTarget),
      target: resolvedTarget,
    };
  } catch {
    return { safe: false };
  }
}

/**
 * Recursively check all symlinks in a directory.
 */
export async function checkSymlinksInDirectory(
  base: string,
  dir: string
): Promise<{ path: string; target: string }[]> {
  const unsafeSymlinks: { path: string; target: string }[] = [];

  async function walk(currentDir: string) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);

      if (entry.isSymbolicLink()) {
        const result = await isSymlinkSafe(base, fullPath);
        if (!result.safe && result.target) {
          unsafeSymlinks.push({ path: fullPath, target: result.target });
        }
      } else if (entry.isDirectory()) {
        await walk(fullPath);
      }
    }
  }

  await walk(dir);
  return unsafeSymlinks;
}

/**
 * List of files to ignore when calculating checksums.
 */
export const IGNORED_FILES = new Set([
  ".DS_Store",
  "Thumbs.db",
  ".git",
  ".gitignore",
  ".gitkeep",
]);

/**
 * Check if a file should be ignored in operations.
 */
export function shouldIgnoreFile(filename: string): boolean {
  return IGNORED_FILES.has(filename);
}
