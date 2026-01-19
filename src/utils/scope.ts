import * as path from "path";
import * as fs from "fs/promises";
import * as os from "os";
import type { SkillScope, SkillIdentifier, ActiveSkillsConfig } from "../types";

/**
 * Default skills directory: ~/.agent-skills
 */
export const DEFAULT_SKILLS_DIR = path.join(os.homedir(), ".agent-skills");

/**
 * Active skills config file path.
 */
export const ACTIVE_CONFIG_PATH = path.join(DEFAULT_SKILLS_DIR, "active.json");

export interface ScopeConfig {
  skillsDir: string;
  activeConfigPath: string;
}

/**
 * Get the skills directory configuration.
 */
export async function getConfig(): Promise<ScopeConfig> {
  return {
    skillsDir: DEFAULT_SKILLS_DIR,
    activeConfigPath: ACTIVE_CONFIG_PATH,
  };
}

/**
 * Ensure the skills directory exists.
 */
export async function ensureSkillsDir(): Promise<string> {
  await fs.mkdir(DEFAULT_SKILLS_DIR, { recursive: true });
  return DEFAULT_SKILLS_DIR;
}

/**
 * Parse a skill identifier string.
 * Format: [@namespace/]name[@version]
 *
 * Examples:
 *   - "my-skill" -> { name: "my-skill" }
 *   - "my-skill@1.0.0" -> { name: "my-skill", version: "1.0.0" }
 *   - "@alice/my-skill" -> { namespace: "alice", name: "my-skill" }
 *   - "@alice/my-skill@1.0.0" -> { namespace: "alice", name: "my-skill", version: "1.0.0" }
 */
export function parseSkillIdentifier(input: string): SkillIdentifier {
  let namespace: string | undefined;
  let name: string;
  let version: string | undefined;

  let remaining = input.trim();

  // Check for @namespace/ prefix
  if (remaining.startsWith("@")) {
    const slashIndex = remaining.indexOf("/");
    if (slashIndex > 1) {
      namespace = remaining.slice(1, slashIndex);
      remaining = remaining.slice(slashIndex + 1);
    }
  }

  // Check for @version suffix (but not if it's the namespace @)
  const atIndex = remaining.lastIndexOf("@");
  if (atIndex > 0) {
    version = remaining.slice(atIndex + 1);
    name = remaining.slice(0, atIndex);
  } else {
    name = remaining;
  }

  return { namespace, name, version };
}

/**
 * Format a skill identifier to string.
 *
 * @param id - The skill identifier
 * @param includeVersion - Whether to include version in output
 */
export function formatSkillIdentifier(id: SkillIdentifier, includeVersion = true): string {
  let result = "";

  if (id.namespace) {
    result = `@${id.namespace}/`;
  }

  result += id.name;

  if (includeVersion && id.version) {
    result += `@${id.version}`;
  }

  return result;
}

/**
 * Get the base name (without namespace) for grouping.
 */
export function getSkillBaseName(id: SkillIdentifier): string {
  return id.namespace ? `@${id.namespace}/${id.name}` : id.name;
}

/**
 * Get the directory path for a skill.
 * Structure: ~/.agent-skills/[namespace/]name/version/
 *
 * For unversioned skills: ~/.agent-skills/[namespace/]name/
 */
export function getSkillPath(id: SkillIdentifier, baseDir?: string): string {
  const base = baseDir || DEFAULT_SKILLS_DIR;
  const parts: string[] = [];

  if (id.namespace) {
    parts.push(`@${id.namespace}`);
  }

  parts.push(id.name);

  if (id.version) {
    parts.push(id.version);
  }

  return path.join(base, ...parts);
}

/**
 * Parse a skill path back to an identifier.
 * Path format: [base/][@namespace/]name/[version/]
 */
export function parseSkillPath(skillPath: string, baseDir?: string): SkillIdentifier | null {
  const base = baseDir || DEFAULT_SKILLS_DIR;

  // Get relative path from base
  let relativePath = skillPath;
  if (skillPath.startsWith(base)) {
    relativePath = skillPath.slice(base.length);
    if (relativePath.startsWith("/")) {
      relativePath = relativePath.slice(1);
    }
  }

  const parts = relativePath.split("/").filter(Boolean);
  if (parts.length === 0) {
    return null;
  }

  let namespace: string | undefined;
  let name: string;
  let version: string | undefined;

  let idx = 0;

  // Check for @namespace
  if (parts[idx]?.startsWith("@")) {
    namespace = parts[idx].slice(1);
    idx++;
  }

  // Get name
  if (idx >= parts.length) {
    return null;
  }
  name = parts[idx];
  idx++;

  // Get version (if present)
  if (idx < parts.length) {
    version = parts[idx];
  }

  return { namespace, name, version };
}

/**
 * Load the active skills configuration.
 */
export async function loadActiveConfig(): Promise<ActiveSkillsConfig> {
  try {
    const content = await fs.readFile(ACTIVE_CONFIG_PATH, "utf-8");
    return JSON.parse(content) as ActiveSkillsConfig;
  } catch {
    // Return default config if file doesn't exist
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      active: {},
    };
  }
}

/**
 * Save the active skills configuration.
 */
export async function saveActiveConfig(config: ActiveSkillsConfig): Promise<void> {
  await ensureSkillsDir();
  config.updatedAt = new Date().toISOString();
  await fs.writeFile(ACTIVE_CONFIG_PATH, JSON.stringify(config, null, 2) + "\n");
}

/**
 * Get the active version for a skill.
 */
export async function getActiveVersion(id: SkillIdentifier): Promise<string | null> {
  const config = await loadActiveConfig();
  const baseName = getSkillBaseName(id);
  return config.active[baseName] || null;
}

/**
 * Set the active version for a skill.
 */
export async function setActiveVersion(id: SkillIdentifier, version: string): Promise<void> {
  const config = await loadActiveConfig();
  const baseName = getSkillBaseName(id);
  config.active[baseName] = version;
  await saveActiveConfig(config);
}

/**
 * Check if a specific version is active.
 */
export async function isVersionActive(id: SkillIdentifier): Promise<boolean> {
  if (!id.version) {
    return true; // Unversioned skills are always "active"
  }
  const activeVersion = await getActiveVersion(id);
  return activeVersion === id.version;
}

/**
 * List all available versions for a skill.
 */
export async function listSkillVersions(
  namespace: string | undefined,
  name: string,
  baseDir?: string
): Promise<string[]> {
  const base = baseDir || DEFAULT_SKILLS_DIR;
  const skillDir = namespace
    ? path.join(base, `@${namespace}`, name)
    : path.join(base, name);

  try {
    const entries = await fs.readdir(skillDir, { withFileTypes: true });
    const versions: string[] = [];

    for (const entry of entries) {
      if (entry.isDirectory()) {
        // Check if it looks like a version (has SKILL.md inside)
        const skillMdPath = path.join(skillDir, entry.name, "SKILL.md");
        try {
          await fs.stat(skillMdPath);
          versions.push(entry.name);
        } catch {
          // Not a valid skill version directory
        }
      }
    }

    // Sort versions (semver-like sorting)
    return versions.sort((a, b) => {
      const aParts = a.split(".").map(Number);
      const bParts = b.split(".").map(Number);
      for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
        const aVal = aParts[i] || 0;
        const bVal = bParts[i] || 0;
        if (aVal !== bVal) {
          return bVal - aVal; // Descending (newest first)
        }
      }
      return 0;
    });
  } catch {
    return [];
  }
}

// ============== Legacy compatibility functions ==============

/**
 * @deprecated Use getConfig() instead
 */
export async function resolveScopes(): Promise<{
  repoRoot: string | null;
  repoSkillsDir: string | null;
  userSkillsDir: string;
  isGitRepo: boolean;
}> {
  return {
    repoRoot: null,
    repoSkillsDir: null,
    userSkillsDir: DEFAULT_SKILLS_DIR,
    isGitRepo: false,
  };
}

/**
 * @deprecated Use getConfig().skillsDir instead
 */
export async function getSkillsDir(
  scope: SkillScope
): Promise<string | null> {
  if (scope === "user") {
    return DEFAULT_SKILLS_DIR;
  }
  return null;
}

/**
 * @deprecated Use ensureSkillsDir() instead
 */
export async function ensureSkillsDirLegacy(
  scope: SkillScope
): Promise<string | null> {
  if (scope === "user") {
    return ensureSkillsDir();
  }
  return null;
}

/**
 * Get human-readable scope name.
 */
export function getScopeName(scope: SkillScope): string {
  switch (scope) {
    case "repo":
      return "Repository";
    case "user":
      return "User";
    case "system":
      return "System";
    default:
      return "Unknown";
  }
}

/**
 * Get scope color for UI display.
 */
export function getScopeColor(scope: SkillScope): string {
  switch (scope) {
    case "repo":
      return "#00FF00"; // Green
    case "user":
      return "#00BFFF"; // Deep sky blue
    case "system":
      return "#FFD700"; // Gold
    default:
      return "#FFFFFF";
  }
}

/**
 * Get namespace color for UI display.
 */
export function getNamespaceColor(namespace: string | undefined): string {
  if (!namespace) {
    return "#888888"; // Gray for default namespace
  }
  // Generate a consistent color based on namespace hash
  const hash = namespace.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const hue = hash % 360;
  return `hsl(${hue}, 70%, 60%)`;
}
