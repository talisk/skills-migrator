import * as path from "path";
import * as fs from "fs/promises";
import type { SkillMetadata } from "../types";

// Risk types for security scanning
export type RiskType =
  | "EXECUTABLE_PRESENT"
  | "NETWORK_ACCESS"
  | "DELETE_FILES"
  | "SSH_KEY_ACCESS"
  | "ENV_EXFIL"
  | "PRIV_ESC"
  | "GIT_CREDENTIALS";

export type Severity = "info" | "warn" | "high";

export interface ScriptRiskFinding {
  type: RiskType;
  severity: Severity;
  file: string; // skill-relative path
  evidence?: string; // short snippet (<= 120 chars), sanitized
  line?: number;
}

export interface SecurityScanResult {
  skillName: string;
  skillPath: string;
  hasScriptsDir: boolean;
  executableCandidates: string[];
  findings: ScriptRiskFinding[];
  summary: {
    high: number;
    warn: number;
    info: number;
  };
}

// File extensions considered potentially executable
const EXECUTABLE_EXTENSIONS = new Set([
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".bat",
  ".cmd",
]);

// Extensions that are executable only in scripts/ or with shebang
const CONDITIONAL_EXECUTABLE_EXTENSIONS = new Set([
  ".py",
  ".rb",
  ".js",
  ".ts",
]);

// Shebang patterns
const SHEBANG_REGEX = /^#!\s*\/(?:usr\/bin\/env\s+)?(?:bash|sh|zsh|python\d?|ruby|node|perl)/i;

// Max file size for content scanning (1MB)
const MAX_SCAN_SIZE = 1024 * 1024;

// Risk patterns with their types and severities
const RISK_PATTERNS: {
  type: RiskType;
  severity: Severity;
  patterns: RegExp[];
}[] = [
  {
    type: "NETWORK_ACCESS",
    severity: "warn",
    patterns: [
      /\bcurl\b/i,
      /\bwget\b/i,
      /\bInvoke-WebRequest\b/i,
      /\bInvoke-RestMethod\b/i,
      /\bnc\b(?:\s|$)/i,
      /\bnetcat\b/i,
      /\bssh\b(?:\s|$)/i,
      /\bscp\b/i,
      /\bsftp\b/i,
      /\bftp\b(?:\s|$)/i,
    ],
  },
  {
    type: "DELETE_FILES",
    severity: "high",
    patterns: [
      /\brm\s+-rf\b/i,
      /\brm\s+-r\b/i,
      /\bdel\s+\/s\b/i,
      /\brmdir\s+\/s\b/i,
      /\bRemove-Item\s+.*-Recurse.*-Force\b/i,
      /\bRemove-Item\s+.*-Force.*-Recurse\b/i,
    ],
  },
  {
    type: "SSH_KEY_ACCESS",
    severity: "high",
    patterns: [
      /~\/\.ssh\b/,
      /\$HOME\/\.ssh\b/,
      /\bid_rsa\b/,
      /\bid_ed25519\b/,
      /\bknown_hosts\b/,
      /\bauthorized_keys\b/,
    ],
  },
  {
    type: "ENV_EXFIL",
    severity: "warn",
    patterns: [
      /\bprintenv\b/i,
      /\$GITHUB_TOKEN\b/,
      /\$SSH_AUTH_SOCK\b/,
      /\$AWS_SECRET_ACCESS_KEY\b/,
      /\$NPM_TOKEN\b/,
      /\bprocess\.env\b/,
    ],
  },
  {
    type: "PRIV_ESC",
    severity: "high",
    patterns: [
      /\bsudo\b/i,
      /\bchmod\s+777\b/,
      /\bchown\s+root\b/i,
      /\brunas\b/i,
    ],
  },
  {
    type: "GIT_CREDENTIALS",
    severity: "warn",
    patterns: [
      /\.git-credentials\b/,
      /\bcredential\.helper\b/,
      /\bgh\s+auth\b/i,
      /\bgit\s+config\s+.*credential\b/i,
    ],
  },
];

/**
 * Check if a file has an executable extension.
 */
function hasExecutableExtension(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return EXECUTABLE_EXTENSIONS.has(ext);
}

/**
 * Check if a file has a conditionally executable extension.
 */
function hasConditionalExecutableExtension(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return CONDITIONAL_EXECUTABLE_EXTENSIONS.has(ext);
}

/**
 * Check if a file has a shebang.
 */
async function hasShebang(filePath: string): Promise<boolean> {
  try {
    const file = Bun.file(filePath);
    const buffer = await file.slice(0, 256).arrayBuffer();
    const text = new TextDecoder().decode(buffer);
    const firstLine = text.split("\n")[0];
    return SHEBANG_REGEX.test(firstLine);
  } catch {
    return false;
  }
}

/**
 * Check if a file has executable permissions (Unix only).
 */
async function hasExecutableBit(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    // Check if any execute bit is set (owner, group, or other)
    return (stat.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

/**
 * Sanitize evidence string by redacting potential secrets and truncating.
 */
function sanitizeEvidence(text: string, maxLen: number = 120): string {
  // Remove potential secrets (base64-ish strings over 20 chars)
  let sanitized = text.replace(/[A-Za-z0-9+/=]{20,}/g, "[REDACTED]");

  // Remove newlines and extra whitespace
  sanitized = sanitized.replace(/\s+/g, " ").trim();

  // Truncate
  if (sanitized.length > maxLen) {
    return sanitized.slice(0, maxLen - 3) + "...";
  }
  return sanitized;
}

/**
 * Scan a file's content for risk patterns.
 */
async function scanFileContent(
  filePath: string,
  relativePath: string
): Promise<ScriptRiskFinding[]> {
  const findings: ScriptRiskFinding[] = [];

  try {
    const stat = await fs.stat(filePath);

    // Skip files larger than max scan size
    if (stat.size > MAX_SCAN_SIZE) {
      findings.push({
        type: "EXECUTABLE_PRESENT",
        severity: "info",
        file: relativePath,
        evidence: `File too large to scan (${Math.round(stat.size / 1024)}KB > 1MB limit)`,
      });
      return findings;
    }

    const content = await fs.readFile(filePath, "utf-8");
    const lines = content.split("\n");

    for (const riskDef of RISK_PATTERNS) {
      for (const pattern of riskDef.patterns) {
        for (let lineNum = 0; lineNum < lines.length; lineNum++) {
          const line = lines[lineNum];
          const match = pattern.exec(line);
          if (match) {
            findings.push({
              type: riskDef.type,
              severity: riskDef.severity,
              file: relativePath,
              evidence: sanitizeEvidence(line),
              line: lineNum + 1,
            });
            // Only report first match per pattern per file
            break;
          }
        }
      }
    }
  } catch {
    // Ignore read errors
  }

  return findings;
}

/**
 * Scan a skill directory for security risks.
 */
export async function scanSkillSecurity(
  skill: SkillMetadata
): Promise<SecurityScanResult> {
  const findings: ScriptRiskFinding[] = [];
  const executableCandidates: string[] = [];
  let hasScriptsDir = false;

  async function walk(dir: string, prefix: string) {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        // Check for scripts/ directory
        if (entry.name.toLowerCase() === "scripts") {
          hasScriptsDir = true;
          findings.push({
            type: "EXECUTABLE_PRESENT",
            severity: "info",
            file: relativePath,
            evidence: "scripts/ directory found",
          });
        }
        await walk(fullPath, relativePath);
      } else if (entry.isFile()) {
        let isExecutable = false;
        let reason = "";

        // Check extension
        if (hasExecutableExtension(entry.name)) {
          isExecutable = true;
          reason = `executable extension: ${path.extname(entry.name)}`;
        } else if (hasConditionalExecutableExtension(entry.name)) {
          // Check if in scripts/ or has shebang
          const inScripts = relativePath
            .toLowerCase()
            .startsWith("scripts/");
          const shebang = await hasShebang(fullPath);
          if (inScripts || shebang) {
            isExecutable = true;
            reason = inScripts
              ? "in scripts/ directory"
              : "has shebang";
          }
        } else if (!path.extname(entry.name)) {
          // No extension - check for shebang
          if (await hasShebang(fullPath)) {
            isExecutable = true;
            reason = "has shebang";
          }
        }

        // Check executable bit
        if (!isExecutable && (await hasExecutableBit(fullPath))) {
          isExecutable = true;
          reason = "executable bit set";
        }

        if (isExecutable) {
          executableCandidates.push(relativePath);
          findings.push({
            type: "EXECUTABLE_PRESENT",
            severity: "info",
            file: relativePath,
            evidence: reason,
          });

          // Scan content for risk patterns
          const contentFindings = await scanFileContent(
            fullPath,
            relativePath
          );
          findings.push(...contentFindings);
        }
      }
    }
  }

  try {
    await walk(skill.path, "");
  } catch {
    // Ignore walk errors
  }

  // Calculate summary
  const summary = {
    high: findings.filter((f) => f.severity === "high").length,
    warn: findings.filter((f) => f.severity === "warn").length,
    info: findings.filter((f) => f.severity === "info").length,
  };

  return {
    skillName: skill.name,
    skillPath: skill.path,
    hasScriptsDir,
    executableCandidates,
    findings,
    summary,
  };
}

/**
 * Scan multiple skills for security risks.
 */
export async function scanSkillsSecurity(
  skills: SkillMetadata[]
): Promise<SecurityScanResult[]> {
  const results: SecurityScanResult[] = [];
  for (const skill of skills) {
    results.push(await scanSkillSecurity(skill));
  }
  return results;
}

/**
 * Get the overall severity for a scan result.
 */
export function getOverallSeverity(result: SecurityScanResult): Severity {
  if (result.summary.high > 0) return "high";
  if (result.summary.warn > 0) return "warn";
  if (result.summary.info > 0) return "info";
  return "info";
}

/**
 * Get security scan exit code.
 */
export function getSecurityExitCode(results: SecurityScanResult[]): number {
  const hasHigh = results.some((r) => r.summary.high > 0);
  const hasWarn = results.some((r) => r.summary.warn > 0);
  if (hasHigh) return 2;
  if (hasWarn) return 1;
  return 0;
}

/**
 * Get severity color for UI.
 */
export function getSeverityColor(severity: Severity): string {
  switch (severity) {
    case "high":
      return "#FF0000"; // Red
    case "warn":
      return "#FFA500"; // Orange
    case "info":
      return "#00BFFF"; // Blue
    default:
      return "#FFFFFF";
  }
}

/**
 * Get severity badge for UI.
 */
export function getSeverityBadge(severity: Severity): string {
  switch (severity) {
    case "high":
      return "HIGH";
    case "warn":
      return "WARN";
    case "info":
      return "INFO";
    default:
      return "";
  }
}

/**
 * Get risk type description.
 */
export function getRiskTypeDescription(type: RiskType): string {
  switch (type) {
    case "EXECUTABLE_PRESENT":
      return "Executable file detected";
    case "NETWORK_ACCESS":
      return "Potential network access";
    case "DELETE_FILES":
      return "Potential destructive delete";
    case "SSH_KEY_ACCESS":
      return "Potential SSH key access";
    case "ENV_EXFIL":
      return "Potential environment variable exfiltration";
    case "PRIV_ESC":
      return "Potential privilege escalation";
    case "GIT_CREDENTIALS":
      return "Potential git credential access";
    default:
      return type;
  }
}
