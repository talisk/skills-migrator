import * as path from "path";
import * as fs from "fs/promises";
import type { Lockfile, LockfileEntry, CommandResult } from "../types";
import { resolveScopes } from "../utils/scope";
import { scanSkills } from "./scan";
import { hashDirectory } from "../utils/checksum";

const LOCKFILE_VERSION = 1;
const LOCKFILE_NAME = "skills.lock.json";

/**
 * Get the lockfile path for the current repository.
 */
export async function getLockfilePath(): Promise<string | null> {
  const scopeConfig = await resolveScopes();
  if (!scopeConfig.repoRoot) {
    return null;
  }
  return path.join(scopeConfig.repoRoot, LOCKFILE_NAME);
}

/**
 * Read the lockfile.
 */
export async function readLockfile(): Promise<CommandResult<Lockfile>> {
  const lockfilePath = await getLockfilePath();

  if (!lockfilePath) {
    return {
      success: false,
      error: "Not in a git repository",
    };
  }

  try {
    const content = await fs.readFile(lockfilePath, "utf-8");
    const lockfile = JSON.parse(content) as Lockfile;

    // Validate version
    if (lockfile.version !== LOCKFILE_VERSION) {
      return {
        success: false,
        error: `Unsupported lockfile version: ${lockfile.version}`,
      };
    }

    return {
      success: true,
      data: lockfile,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        success: false,
        error: "Lockfile not found",
      };
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to read lockfile",
    };
  }
}

/**
 * Generate a lockfile from current skills.
 */
export async function generateLockfile(): Promise<CommandResult<Lockfile>> {
  const scopeConfig = await resolveScopes();

  if (!scopeConfig.repoRoot) {
    return {
      success: false,
      error: "Not in a git repository",
    };
  }

  const scanResult = await scanSkills();
  const entries: LockfileEntry[] = [];

  for (const skill of scanResult.skills) {
    try {
      const checksum = await hashDirectory(skill.path);

      // Calculate relative path from repo root
      const relativePath = path.relative(scopeConfig.repoRoot, skill.path);

      entries.push({
        name: skill.name,
        scope: skill.scope,
        path: relativePath,
        checksum,
      });
    } catch {
      // Skip skills that can't be hashed
    }
  }

  // Sort entries for deterministic output
  entries.sort((a, b) => {
    const scopeOrder = ["repo", "user", "system"];
    const scopeDiff =
      scopeOrder.indexOf(a.scope) - scopeOrder.indexOf(b.scope);
    if (scopeDiff !== 0) return scopeDiff;
    return a.name.localeCompare(b.name);
  });

  const lockfile: Lockfile = {
    version: LOCKFILE_VERSION,
    generatedAt: new Date().toISOString(),
    skills: entries,
  };

  return {
    success: true,
    data: lockfile,
  };
}

/**
 * Write the lockfile.
 */
export async function writeLockfile(
  lockfile: Lockfile
): Promise<CommandResult<void>> {
  const lockfilePath = await getLockfilePath();

  if (!lockfilePath) {
    return {
      success: false,
      error: "Not in a git repository",
    };
  }

  try {
    const content = JSON.stringify(lockfile, null, 2) + "\n";
    await fs.writeFile(lockfilePath, content, "utf-8");

    return {
      success: true,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to write lockfile",
    };
  }
}

/**
 * Generate and write the lockfile in one operation.
 */
export async function updateLockfile(): Promise<CommandResult<Lockfile>> {
  const generateResult = await generateLockfile();
  if (!generateResult.success || !generateResult.data) {
    return generateResult;
  }

  const writeResult = await writeLockfile(generateResult.data);
  if (!writeResult.success) {
    return {
      success: false,
      error: writeResult.error,
    };
  }

  return generateResult;
}

/**
 * Compare lockfile with current state.
 */
export interface LockfileDiff {
  added: string[];
  removed: string[];
  modified: string[];
  unchanged: string[];
}

export async function compareLockfile(): Promise<CommandResult<LockfileDiff>> {
  const lockfileResult = await readLockfile();
  if (!lockfileResult.success || !lockfileResult.data) {
    return {
      success: false,
      error: lockfileResult.error || "Failed to read lockfile",
    };
  }

  const currentResult = await generateLockfile();
  if (!currentResult.success || !currentResult.data) {
    return {
      success: false,
      error: currentResult.error || "Failed to generate current state",
    };
  }

  const locked = new Map(
    lockfileResult.data.skills.map((s) => [`${s.scope}:${s.name}`, s])
  );
  const current = new Map(
    currentResult.data.skills.map((s) => [`${s.scope}:${s.name}`, s])
  );

  const diff: LockfileDiff = {
    added: [],
    removed: [],
    modified: [],
    unchanged: [],
  };

  // Find added and modified
  for (const [key, skill] of current) {
    const lockedSkill = locked.get(key);
    if (!lockedSkill) {
      diff.added.push(skill.name);
    } else if (lockedSkill.checksum !== skill.checksum) {
      diff.modified.push(skill.name);
    } else {
      diff.unchanged.push(skill.name);
    }
  }

  // Find removed
  for (const [key, skill] of locked) {
    if (!current.has(key)) {
      diff.removed.push(skill.name);
    }
  }

  return {
    success: true,
    data: diff,
  };
}
