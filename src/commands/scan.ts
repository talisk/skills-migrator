import * as path from "path";
import * as fs from "fs/promises";
import type {
  SkillMetadata,
  SkillGroup,
  ScanOptions,
  ScanResult,
  ScanError,
  SkillIdentifier,
} from "../types";
import {
  DEFAULT_SKILLS_DIR,
  ensureSkillsDir,
  formatSkillIdentifier,
  getSkillBaseName,
  loadActiveConfig,
  listSkillVersions,
} from "../utils/scope";
import { shouldIgnoreFile } from "../utils/security";

/**
 * Check if a directory contains a SKILL.md file.
 */
async function hasSkillMd(dirPath: string): Promise<boolean> {
  try {
    const skillMdPath = path.join(dirPath, "SKILL.md");
    const stat = await fs.stat(skillMdPath);
    return stat.isFile();
  } catch {
    return false;
  }
}

/**
 * Check if a directory contains a scripts/ subdirectory.
 */
async function hasScriptsDir(dirPath: string): Promise<boolean> {
  try {
    const scriptsPath = path.join(dirPath, "scripts");
    const stat = await fs.stat(scriptsPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

/**
 * Get the mtime of a directory (latest file modification).
 */
async function getDirMtime(dirPath: string): Promise<Date> {
  try {
    const stat = await fs.stat(dirPath);
    return stat.mtime;
  } catch {
    return new Date(0);
  }
}

/**
 * Scan a skill directory (either versioned or unversioned).
 * Returns all versions found for this skill.
 */
async function scanSkillDir(
  skillDirPath: string,
  skillName: string,
  namespace: string | undefined,
  activeConfig: { active: Record<string, string> }
): Promise<{ skills: SkillMetadata[]; errors: ScanError[] }> {
  const skills: SkillMetadata[] = [];
  const errors: ScanError[] = [];

  try {
    // First check if this is an unversioned skill (SKILL.md directly in dir)
    const hasDirectSkillMd = await hasSkillMd(skillDirPath);

    if (hasDirectSkillMd) {
      // Unversioned skill - treat as single version
      const [hasScripts, mtime] = await Promise.all([
        hasScriptsDir(skillDirPath),
        getDirMtime(skillDirPath),
      ]);

      const id: SkillIdentifier = { namespace, name: skillName };
      const fullName = formatSkillIdentifier(id, false);
      const relativePath = namespace
        ? `@${namespace}/${skillName}`
        : skillName;

      skills.push({
        id,
        name: skillName,
        fullName,
        path: skillDirPath,
        relativePath,
        mtime,
        hasSkillMd: true,
        hasScripts,
        isActive: true, // Unversioned is always active
        scope: "user",
      });
    } else {
      // Check for versioned subdirectories
      const entries = await fs.readdir(skillDirPath, { withFileTypes: true });
      const baseName = namespace ? `@${namespace}/${skillName}` : skillName;
      const activeVersion = activeConfig.active[baseName];

      for (const entry of entries) {
        if (!entry.isDirectory() || shouldIgnoreFile(entry.name)) {
          continue;
        }

        const versionPath = path.join(skillDirPath, entry.name);
        const version = entry.name;

        if (await hasSkillMd(versionPath)) {
          const [hasScripts, mtime] = await Promise.all([
            hasScriptsDir(versionPath),
            getDirMtime(versionPath),
          ]);

          const id: SkillIdentifier = { namespace, name: skillName, version };
          const fullName = formatSkillIdentifier(id, true);
          const relativePath = namespace
            ? `@${namespace}/${skillName}/${version}`
            : `${skillName}/${version}`;

          // Determine if this version is active
          const isActive = activeVersion
            ? activeVersion === version
            : false; // No active version set, none is active

          skills.push({
            id,
            name: skillName,
            fullName,
            path: versionPath,
            relativePath,
            mtime,
            hasSkillMd: true,
            hasScripts,
            isActive,
            scope: "user",
          });
        }
      }

      // If no active version is set but we have versions, make the first one active
      if (skills.length > 0 && !skills.some(s => s.isActive)) {
        // Sort by version (newest first) and make that one active
        skills.sort((a, b) => {
          const aVer = a.id.version || "";
          const bVer = b.id.version || "";
          return bVer.localeCompare(aVer, undefined, { numeric: true });
        });
        skills[0].isActive = true;
      }
    }
  } catch (err) {
    errors.push({
      path: skillDirPath,
      message: err instanceof Error ? err.message : "Unknown error",
    });
  }

  // Add available versions info to each skill
  const versions = skills.map(s => s.id.version).filter(Boolean) as string[];
  for (const skill of skills) {
    skill.availableVersions = versions;
  }

  return { skills, errors };
}

/**
 * Scan a namespace directory for skills.
 */
async function scanNamespaceDir(
  namespaceDirPath: string,
  namespace: string,
  activeConfig: { active: Record<string, string> }
): Promise<{ skills: SkillMetadata[]; errors: ScanError[] }> {
  const skills: SkillMetadata[] = [];
  const errors: ScanError[] = [];

  try {
    const entries = await fs.readdir(namespaceDirPath, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory() || shouldIgnoreFile(entry.name)) {
        continue;
      }

      const skillPath = path.join(namespaceDirPath, entry.name);
      const result = await scanSkillDir(skillPath, entry.name, namespace, activeConfig);
      skills.push(...result.skills);
      errors.push(...result.errors);
    }
  } catch (err) {
    errors.push({
      path: namespaceDirPath,
      message: err instanceof Error ? err.message : "Failed to read namespace directory",
    });
  }

  return { skills, errors };
}

/**
 * Scan all skills in ~/.agent-skills.
 */
async function scanAllSkills(
  activeConfig: { active: Record<string, string> }
): Promise<{ skills: SkillMetadata[]; errors: ScanError[] }> {
  const skills: SkillMetadata[] = [];
  const errors: ScanError[] = [];

  try {
    await fs.stat(DEFAULT_SKILLS_DIR);
  } catch {
    // Directory doesn't exist yet
    return { skills, errors };
  }

  try {
    const entries = await fs.readdir(DEFAULT_SKILLS_DIR, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory() || shouldIgnoreFile(entry.name)) {
        continue;
      }

      const entryPath = path.join(DEFAULT_SKILLS_DIR, entry.name);

      if (entry.name.startsWith("@")) {
        // This is a namespace directory
        const namespace = entry.name.slice(1);
        const result = await scanNamespaceDir(entryPath, namespace, activeConfig);
        skills.push(...result.skills);
        errors.push(...result.errors);
      } else {
        // This is a skill directory (unnamespaced)
        const result = await scanSkillDir(entryPath, entry.name, undefined, activeConfig);
        skills.push(...result.skills);
        errors.push(...result.errors);
      }
    }
  } catch (err) {
    errors.push({
      path: DEFAULT_SKILLS_DIR,
      message: err instanceof Error ? err.message : "Failed to read skills directory",
    });
  }

  return { skills, errors };
}

/**
 * Group skills by base name (namespace + name, ignoring version).
 */
function groupSkills(skills: SkillMetadata[]): SkillGroup[] {
  const groups = new Map<string, SkillMetadata[]>();

  // Group by base name (namespace + name)
  for (const skill of skills) {
    const baseName = getSkillBaseName(skill.id);
    const existing = groups.get(baseName) || [];
    existing.push(skill);
    groups.set(baseName, existing);
  }

  // Convert to SkillGroup
  const result: SkillGroup[] = [];

  for (const [baseName, skillList] of groups) {
    // Sort by version (newest first)
    skillList.sort((a, b) => {
      const aVer = a.id.version || "";
      const bVer = b.id.version || "";
      return bVer.localeCompare(aVer, undefined, { numeric: true });
    });

    // Find the active one (or use first)
    const effective = skillList.find(s => s.isActive) || skillList[0];

    // Check for multiple versions/namespaces
    const namespaces = new Set(skillList.map(s => s.id.namespace || ""));
    const versions = new Set(skillList.map(s => s.id.version || "").filter(Boolean));

    result.push({
      name: skillList[0].name,
      namespace: skillList[0].id.namespace,
      skills: skillList,
      effective,
      hasConflict: skillList.filter(s => s.isActive).length > 1,
      hasMultipleVersions: versions.size > 1,
      hasMultipleNamespaces: namespaces.size > 1,
    });
  }

  // Sort groups by name
  result.sort((a, b) => {
    const aFull = a.namespace ? `@${a.namespace}/${a.name}` : a.name;
    const bFull = b.namespace ? `@${b.namespace}/${b.name}` : b.name;
    return aFull.localeCompare(bFull);
  });

  return result;
}

/**
 * Scan for skills in ~/.agent-skills.
 */
export async function scanSkills(options: ScanOptions = {}): Promise<ScanResult> {
  const activeConfig = await loadActiveConfig();
  const { skills, errors } = await scanAllSkills(activeConfig);

  // In strict mode, skills without SKILL.md are errors
  // (This shouldn't happen with new structure, but keep for safety)
  if (options.strict) {
    for (const skill of skills) {
      if (!skill.hasSkillMd) {
        errors.push({
          path: skill.path,
          message: `Missing SKILL.md file (strict mode)`,
        });
      }
    }
  }

  // Group skills
  const groups = groupSkills(skills);

  return {
    skills,
    groups,
    errors,
  };
}

/**
 * Get a specific skill by identifier string.
 * Format: [@namespace/]name[@version]
 */
export async function getSkill(identifier: string): Promise<SkillMetadata | null> {
  const result = await scanSkills();

  // Parse the identifier
  const { parseSkillIdentifier } = await import("../utils/scope");
  const id = parseSkillIdentifier(identifier);
  const baseName = getSkillBaseName(id);

  // Find the group
  const group = result.groups.find(g => {
    const groupBaseName = g.namespace ? `@${g.namespace}/${g.name}` : g.name;
    return groupBaseName === baseName;
  });

  if (!group) {
    return null;
  }

  // If version specified, find exact match
  if (id.version) {
    return group.skills.find(s => s.id.version === id.version) ?? null;
  }

  // Otherwise return the effective (active) one
  return group.effective;
}

/**
 * Get all versions of a skill.
 */
export async function getSkillVersions(
  namespace: string | undefined,
  name: string
): Promise<SkillMetadata[]> {
  const result = await scanSkills();
  const baseName = namespace ? `@${namespace}/${name}` : name;

  const group = result.groups.find(g => {
    const groupBaseName = g.namespace ? `@${g.namespace}/${g.name}` : g.name;
    return groupBaseName === baseName;
  });

  return group?.skills ?? [];
}

/**
 * Get only active skills (one per base name).
 */
export async function getActiveSkills(): Promise<SkillMetadata[]> {
  const result = await scanSkills();
  return result.groups.map(g => g.effective);
}
