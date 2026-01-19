import * as path from "path";
import * as fs from "fs/promises";
import * as crypto from "crypto";
import { shouldIgnoreFile } from "./security";

/**
 * Calculate SHA256 hash of a file.
 */
export async function hashFile(filePath: string): Promise<string> {
  const file = Bun.file(filePath);
  const buffer = await file.arrayBuffer();
  const hash = crypto.createHash("sha256");
  hash.update(Buffer.from(buffer));
  return hash.digest("hex");
}

/**
 * Entry for directory hashing.
 */
interface HashEntry {
  relativePath: string;
  hash: string;
}

/**
 * Calculate deterministic hash of a directory.
 * - Sorted traversal
 * - Ignores mtime
 * - Ignores .DS_Store and similar
 */
export async function hashDirectory(dirPath: string): Promise<string> {
  const entries: HashEntry[] = [];

  async function walk(currentDir: string, prefix: string) {
    const items = await fs.readdir(currentDir, { withFileTypes: true });

    // Sort entries for deterministic ordering
    items.sort((a, b) => a.name.localeCompare(b.name));

    for (const item of items) {
      // Skip ignored files
      if (shouldIgnoreFile(item.name)) {
        continue;
      }

      const fullPath = path.join(currentDir, item.name);
      const relativePath = prefix ? `${prefix}/${item.name}` : item.name;

      if (item.isDirectory()) {
        await walk(fullPath, relativePath);
      } else if (item.isFile()) {
        const fileHash = await hashFile(fullPath);
        entries.push({ relativePath, hash: fileHash });
      }
      // Symlinks are intentionally excluded from hash
    }
  }

  await walk(dirPath, "");

  // Create final hash from sorted entries
  const hash = crypto.createHash("sha256");
  for (const entry of entries) {
    hash.update(`${entry.relativePath}:${entry.hash}\n`);
  }

  return hash.digest("hex");
}

/**
 * Verify a directory matches an expected checksum.
 */
export async function verifyChecksum(
  dirPath: string,
  expectedChecksum: string
): Promise<boolean> {
  const actualChecksum = await hashDirectory(dirPath);
  return actualChecksum === expectedChecksum;
}
