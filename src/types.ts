// Core types for skills-migrator

// Legacy scope type (for backward compatibility during migration)
export type SkillScope = "repo" | "user" | "system";

/**
 * Skill identifier with optional namespace scope and version.
 * Format: [@scope/]name[@version]
 * Examples:
 *   - "my-skill" -> { name: "my-skill" }
 *   - "my-skill@1.0.0" -> { name: "my-skill", version: "1.0.0" }
 *   - "@alice/my-skill" -> { namespace: "alice", name: "my-skill" }
 *   - "@alice/my-skill@1.0.0" -> { namespace: "alice", name: "my-skill", version: "1.0.0" }
 */
export interface SkillIdentifier {
  namespace?: string;  // Author/scope (without @), undefined means default namespace
  name: string;        // Skill name
  version?: string;    // Semantic version, undefined means "latest" or unversioned
}

/**
 * Full skill reference including resolved path information.
 */
export interface SkillMetadata {
  // Identity
  id: SkillIdentifier;
  name: string;           // Short name (for backward compat)
  fullName: string;       // Full identifier string: [@scope/]name[@version]

  // Location
  path: string;           // Absolute path to skill directory
  relativePath: string;   // Relative path from skills root

  // State
  mtime: Date;
  hasSkillMd: boolean;
  hasScripts: boolean;
  checksum?: string;

  // Version info
  isActive: boolean;      // Is this the currently active version?
  availableVersions?: string[];  // Other versions of this skill

  // Legacy (for backward compatibility)
  scope: SkillScope;
}

/**
 * Group of skills with the same base name (possibly different namespaces/versions).
 */
export interface SkillGroup {
  name: string;           // Base skill name
  namespace?: string;     // Namespace (if grouped by namespace)
  skills: SkillMetadata[];
  effective: SkillMetadata; // The currently active one
  hasConflict: boolean;   // Multiple active versions?
  hasMultipleVersions: boolean;
  hasMultipleNamespaces: boolean;
}

/**
 * Active versions configuration stored in ~/.agent-skills/active.json
 */
export interface ActiveSkillsConfig {
  version: number;
  updatedAt: string;
  active: {
    [fullName: string]: string;  // "@scope/name" -> "version" or "name" -> "version"
  };
}

export interface ValidationResult {
  skill: SkillMetadata;
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  security?: SecurityScanSummary;
}

// Security scanning types
export interface SecurityScanSummary {
  hasScriptsDir: boolean;
  executableCount: number;
  findings: SecurityFinding[];
  summary: {
    high: number;
    warn: number;
    info: number;
  };
}

export interface SecurityFinding {
  type: string;
  severity: "info" | "warn" | "high";
  file: string;
  evidence?: string;
  line?: number;
}

export interface ValidationError {
  code: string;
  message: string;
  details?: string;
}

export interface ValidationWarning {
  code: string;
  message: string;
  details?: string;
}

export interface ScanOptions {
  scope?: SkillScope | "all";
  strict?: boolean;
}

export interface ScanResult {
  skills: SkillMetadata[];
  groups: SkillGroup[];
  errors: ScanError[];
}

export interface ScanError {
  path: string;
  message: string;
}

export interface LockfileEntry {
  name: string;
  scope: SkillScope;
  path: string;
  source?: string;
  checksum: string;
}

export interface Lockfile {
  version: number;
  generatedAt: string;
  skills: LockfileEntry[];
}

export interface InstallOptions {
  scope: SkillScope;
  name?: string;
  force?: boolean;
  dryRun?: boolean;
}

export interface InstallSource {
  type: "directory" | "zip" | "url" | "git";
  path: string;
}

export interface DiagnosticItem {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  details?: string;
  skillName?: string;
}

export interface DoctorResult {
  items: DiagnosticItem[];
  hasErrors: boolean;
  hasWarnings: boolean;
}

export interface CommandResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

// CLI output modes
export type OutputMode = "interactive" | "json" | "quiet";

export interface GlobalOptions {
  outputMode: OutputMode;
  verbose?: boolean;
}

// Export types
export type ExportTargetName = "codex" | "claude" | "copilot" | "cursor";
export type ExportMode = "per-skill" | "bundle";

export interface ExportOptions {
  target: ExportTargetName;
  outDir?: string;
  zip?: boolean;
  mode?: ExportMode;
  only?: string[];
  dryRun?: boolean;
  force?: boolean;
  includeSecurity?: boolean;
}

export interface ExportPlanItem {
  type: "file" | "directory" | "zip";
  source?: string;
  destination: string;
  skillName?: string;
}

export interface ExportPlan {
  target: ExportTargetName;
  outputs: ExportPlanItem[];
  skills: string[];
  warnings: string[];
  securitySummary?: {
    skillsWithHighRisk: string[];
    skillsWithWarnings: string[];
  };
}

export interface ExportResult {
  success: boolean;
  target: ExportTargetName;
  artifacts: string[];
  manifestPath?: string;
  securityReportPath?: string;
  warnings: string[];
  error?: string;
}

export interface ExportManifest {
  version: number;
  target: ExportTargetName;
  generatedAt: string;
  skills: {
    name: string;
    path: string;
    hasScripts: boolean;
  }[];
  notes?: string[];
}
