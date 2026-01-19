import { useState, useEffect } from "react";
import { useKeyboard, useRenderer } from "@opentui/react";
import { TextAttributes } from "@opentui/core";
import { scanSkills } from "../commands/scan";
import {
  scanSkillsSecurity,
  type SecurityScanResult,
  type ScriptRiskFinding,
  getOverallSeverity,
  getSeverityColor,
  getSeverityBadge,
  getRiskTypeDescription,
} from "../core/securityScan";
import { Header, EmptyState, KeyHints } from "./components";

interface SecurityViewProps {
  skillName?: string;
  onExit?: () => void;
}

export function SecurityView({ skillName, onExit }: SecurityViewProps) {
  const [results, setResults] = useState<SecurityScanResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"summary" | "findings">("summary");
  const renderer = useRenderer();

  useEffect(() => {
    runScan();
  }, [skillName]);

  async function runScan() {
    setLoading(true);
    try {
      const scanResult = await scanSkills();
      let skills = scanResult.skills;

      // Filter by name if provided
      if (skillName) {
        skills = skills.filter((s) => s.name === skillName);
      }

      const securityResults = await scanSkillsSecurity(skills);
      setResults(securityResults);
    } catch (err) {
      // Handle error
    }
    setLoading(false);
  }

  useKeyboard((key) => {
    switch (key.name) {
      case "up":
      case "k":
        setSelectedIndex((i) => Math.max(0, i - 1));
        break;
      case "down":
      case "j":
        setSelectedIndex((i) => Math.min(results.length - 1, i + 1));
        break;
      case "return":
        setExpandedIndex(expandedIndex === selectedIndex ? null : selectedIndex);
        break;
      case "tab":
        setViewMode(viewMode === "summary" ? "findings" : "summary");
        break;
      case "r":
        runScan();
        break;
      case "q":
      case "escape":
        if (onExit) {
          onExit();
        } else {
          renderer.destroy();
        }
        break;
    }
  });

  if (loading) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Security Scan" subtitle="Scanning skills..." />
        <text fg="#888888">Analyzing scripts and patterns...</text>
      </box>
    );
  }

  if (results.length === 0) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Security Scan" />
        <EmptyState
          title="No skills to scan"
          message={
            skillName
              ? `Skill '${skillName}' not found`
              : "No skills found in any scope"
          }
        />
        <box style={{ marginTop: 2 }}>
          <KeyHints hints={[{ key: "q", action: "quit" }]} />
        </box>
      </box>
    );
  }

  // Calculate overall stats
  const totalHigh = results.reduce((sum, r) => sum + r.summary.high, 0);
  const totalWarn = results.reduce((sum, r) => sum + r.summary.warn, 0);
  const totalInfo = results.reduce((sum, r) => sum + r.summary.info, 0);
  const totalExecutables = results.reduce(
    (sum, r) => sum + r.executableCandidates.length,
    0
  );

  return (
    <box style={{ padding: 2, flexDirection: "column", flexGrow: 1 }}>
      <Header
        title="Security Scan"
        subtitle={`${results.length} skill(s) scanned`}
      />

      {/* Summary Bar */}
      <box style={{ flexDirection: "row", gap: 2, marginBottom: 1 }}>
        {totalHigh > 0 && <text fg="#FF0000">HIGH: {totalHigh}</text>}
        {totalWarn > 0 && <text fg="#FFA500">WARN: {totalWarn}</text>}
        <text fg="#00BFFF">INFO: {totalInfo}</text>
        <text fg="#666666">|</text>
        <text fg="#888888">Executables: {totalExecutables}</text>
      </box>

      {/* View mode tabs */}
      <box style={{ flexDirection: "row", gap: 1, marginBottom: 1 }}>
        <text
          fg={viewMode === "summary" ? "#00FF00" : "#666666"}
          attributes={viewMode === "summary" ? TextAttributes.BOLD : 0}
        >
          [Summary]
        </text>
        <text
          fg={viewMode === "findings" ? "#00FF00" : "#666666"}
          attributes={viewMode === "findings" ? TextAttributes.BOLD : 0}
        >
          [Findings]
        </text>
        <text fg="#444444">TAB to switch</text>
      </box>

      {/* Main content */}
      {viewMode === "summary" ? (
        <SummaryView
          results={results}
          selectedIndex={selectedIndex}
          expandedIndex={expandedIndex}
        />
      ) : (
        <FindingsView results={results} />
      )}

      <box style={{ marginTop: 1 }}>
        <KeyHints
          hints={[
            { key: "↑/↓", action: "navigate" },
            { key: "Enter", action: "details" },
            { key: "Tab", action: "switch view" },
            { key: "r", action: "rescan" },
            { key: "q", action: "quit" },
          ]}
        />
      </box>
    </box>
  );
}

interface SummaryViewProps {
  results: SecurityScanResult[];
  selectedIndex: number;
  expandedIndex: number | null;
}

function SummaryView({
  results,
  selectedIndex,
  expandedIndex,
}: SummaryViewProps) {
  return (
    <box style={{ flexDirection: "column", flexGrow: 1 }}>
      {results.map((result, index) => (
        <SecurityResultRow
          key={result.skillName}
          result={result}
          selected={index === selectedIndex}
          expanded={index === expandedIndex}
        />
      ))}
    </box>
  );
}

interface SecurityResultRowProps {
  result: SecurityScanResult;
  selected: boolean;
  expanded: boolean;
}

function SecurityResultRow({
  result,
  selected,
  expanded,
}: SecurityResultRowProps) {
  const severity = getOverallSeverity(result);
  const severityColor = getSeverityColor(severity);
  const prefix = selected ? "▶ " : "  ";

  // Status indicator
  let statusSymbol = "✓";
  if (result.summary.high > 0) {
    statusSymbol = "⚠";
  } else if (result.summary.warn > 0) {
    statusSymbol = "!";
  }

  return (
    <box style={{ flexDirection: "column" }}>
      <box style={{ flexDirection: "row", gap: 1 }}>
        <text
          fg={selected ? "#00FF00" : "#FFFFFF"}
          attributes={selected ? TextAttributes.BOLD : 0}
        >
          {prefix}
        </text>
        <text fg={severityColor}>{statusSymbol}</text>
        <text
          fg={selected ? "#00FF00" : "#FFFFFF"}
          attributes={selected ? TextAttributes.BOLD : 0}
        >
          {result.skillName}
        </text>
        {result.summary.high > 0 && (
          <text fg="#FF0000">({result.summary.high} high)</text>
        )}
        {result.summary.warn > 0 && (
          <text fg="#FFA500">({result.summary.warn} warn)</text>
        )}
        {result.hasScriptsDir && <text fg="#666666">[scripts/]</text>}
      </box>

      {/* Expanded details */}
      {expanded && (
        <box
          style={{
            marginLeft: 4,
            marginTop: 1,
            marginBottom: 1,
            flexDirection: "column",
          }}
        >
          {/* Executable files */}
          {result.executableCandidates.length > 0 && (
            <box style={{ flexDirection: "column" }}>
              <text fg="#00BFFF" attributes={TextAttributes.BOLD}>
                Executable files ({result.executableCandidates.length}):
              </text>
              {result.executableCandidates.slice(0, 5).map((file, i) => (
                <text key={i} fg="#888888" style={{ marginLeft: 2 }}>
                  • {file}
                </text>
              ))}
              {result.executableCandidates.length > 5 && (
                <text fg="#666666" style={{ marginLeft: 2 }}>
                  ... and {result.executableCandidates.length - 5} more
                </text>
              )}
            </box>
          )}

          {/* Findings by severity */}
          {result.summary.high > 0 && (
            <FindingsList
              title="High Risk"
              findings={result.findings.filter((f) => f.severity === "high")}
              color="#FF0000"
            />
          )}

          {result.summary.warn > 0 && (
            <FindingsList
              title="Warnings"
              findings={result.findings.filter((f) => f.severity === "warn")}
              color="#FFA500"
            />
          )}

          {result.findings.length === 0 && (
            <text fg="#00FF00">No risky patterns detected</text>
          )}

          <box style={{ marginTop: 1 }}>
            <text fg="#666666">Path: {result.skillPath}</text>
          </box>
        </box>
      )}
    </box>
  );
}

interface FindingsListProps {
  title: string;
  findings: ScriptRiskFinding[];
  color: string;
}

function FindingsList({ title, findings, color }: FindingsListProps) {
  if (findings.length === 0) return null;

  return (
    <box style={{ flexDirection: "column", marginTop: 1 }}>
      <text fg={color} attributes={TextAttributes.BOLD}>
        {title}:
      </text>
      {findings.slice(0, 5).map((finding, i) => (
        <box key={i} style={{ marginLeft: 2, flexDirection: "column" }}>
          <box style={{ flexDirection: "row", gap: 1 }}>
            <text fg={color}>•</text>
            <text fg="#FFFFFF">{getRiskTypeDescription(finding.type)}</text>
            <text fg="#666666">
              [{finding.file}
              {finding.line ? `:${finding.line}` : ""}]
            </text>
          </box>
          {finding.evidence && (
            <text fg="#888888" style={{ marginLeft: 3 }}>
              {finding.evidence}
            </text>
          )}
        </box>
      ))}
      {findings.length > 5 && (
        <text fg="#666666" style={{ marginLeft: 2 }}>
          ... and {findings.length - 5} more
        </text>
      )}
    </box>
  );
}

interface FindingsViewProps {
  results: SecurityScanResult[];
}

function FindingsView({ results }: FindingsViewProps) {
  // Collect all findings across all skills
  const allFindings: { skill: string; finding: ScriptRiskFinding }[] = [];

  for (const result of results) {
    for (const finding of result.findings) {
      // Skip EXECUTABLE_PRESENT info items for the findings view
      if (finding.type === "EXECUTABLE_PRESENT" && finding.severity === "info") {
        continue;
      }
      allFindings.push({ skill: result.skillName, finding });
    }
  }

  // Sort by severity (high first)
  const severityOrder = { high: 0, warn: 1, info: 2 };
  allFindings.sort(
    (a, b) =>
      severityOrder[a.finding.severity] - severityOrder[b.finding.severity]
  );

  if (allFindings.length === 0) {
    return (
      <box style={{ flexDirection: "column", padding: 2 }}>
        <text fg="#00FF00">No risky patterns detected in any skill</text>
        <text fg="#888888" style={{ marginTop: 1 }}>
          All executable files were scanned but no concerning patterns found.
        </text>
      </box>
    );
  }

  return (
    <box style={{ flexDirection: "column", flexGrow: 1 }}>
      {allFindings.slice(0, 15).map(({ skill, finding }, index) => (
        <box
          key={index}
          style={{ flexDirection: "column", marginBottom: 1 }}
        >
          <box style={{ flexDirection: "row", gap: 1 }}>
            <text
              fg={getSeverityColor(finding.severity)}
              attributes={TextAttributes.BOLD}
            >
              [{getSeverityBadge(finding.severity)}]
            </text>
            <text fg="#FFFFFF">{getRiskTypeDescription(finding.type)}</text>
          </box>
          <box style={{ marginLeft: 2, flexDirection: "row", gap: 1 }}>
            <text fg="#00BFFF">{skill}</text>
            <text fg="#666666">
              {finding.file}
              {finding.line ? `:${finding.line}` : ""}
            </text>
          </box>
          {finding.evidence && (
            <text fg="#888888" style={{ marginLeft: 2 }}>
              {finding.evidence}
            </text>
          )}
        </box>
      ))}
      {allFindings.length > 15 && (
        <text fg="#666666">... and {allFindings.length - 15} more findings</text>
      )}
    </box>
  );
}
