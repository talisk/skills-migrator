import { useState, useEffect } from "react";
import { useKeyboard, useRenderer } from "@opentui/react";
import { TextAttributes } from "@opentui/core";
import type { ValidationResult } from "../types";
import { validateSkills, getValidationSummary } from "../commands/validate";
import { Header, EmptyState, KeyHints } from "./components";

interface ValidateViewProps {
  skillName?: string;
  strict?: boolean;
  onExit?: () => void;
}

export function ValidateView({
  skillName,
  strict,
  onExit,
}: ValidateViewProps) {
  const [results, setResults] = useState<ValidationResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const renderer = useRenderer();

  useEffect(() => {
    runValidation();
  }, [skillName, strict]);

  async function runValidation() {
    setLoading(true);
    const validationResults = await validateSkills(skillName, { strict });
    setResults(validationResults);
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
      case "r":
        runValidation();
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
        <Header title="Validate Skills" subtitle="Running validation..." />
        <text fg="#888888">Validating skills...</text>
      </box>
    );
  }

  if (results.length === 0) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Validate Skills" />
        <EmptyState
          title="No skills to validate"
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

  const summary = getValidationSummary(results);

  return (
    <box style={{ padding: 2, flexDirection: "column", flexGrow: 1 }}>
      <Header
        title="Validate Skills"
        subtitle={`${summary.total} skill(s) checked`}
      />

      {/* Summary */}
      <box style={{ flexDirection: "row", gap: 2, marginBottom: 1 }}>
        <text fg="#00FF00">✓ {summary.valid} valid</text>
        {summary.invalid > 0 && (
          <text fg="#FF0000">✗ {summary.invalid} invalid</text>
        )}
        {summary.warnings > 0 && (
          <text fg="#FFA500">⚠ {summary.warnings} warnings</text>
        )}
      </box>

      {/* Results list */}
      <box style={{ flexDirection: "column", flexGrow: 1 }}>
        {results.map((result, index) => (
          <ValidationRow
            key={result.skill.name}
            result={result}
            selected={index === selectedIndex}
            expanded={index === expandedIndex}
          />
        ))}
      </box>

      <box style={{ marginTop: 1 }}>
        <KeyHints
          hints={[
            { key: "↑/↓", action: "navigate" },
            { key: "Enter", action: "details" },
            { key: "r", action: "revalidate" },
            { key: "q", action: "quit" },
          ]}
        />
      </box>
    </box>
  );
}

interface ValidationRowProps {
  result: ValidationResult;
  selected: boolean;
  expanded: boolean;
}

function ValidationRow({ result, selected, expanded }: ValidationRowProps) {
  const statusSymbol = result.valid ? "✓" : "✗";
  const statusColor = result.valid ? "#00FF00" : "#FF0000";
  const hasWarnings = result.warnings.length > 0;
  const prefix = selected ? "▶ " : "  ";

  return (
    <box style={{ flexDirection: "column" }}>
      <box style={{ flexDirection: "row", gap: 1 }}>
        <text
          fg={selected ? "#00FF00" : "#FFFFFF"}
          attributes={selected ? TextAttributes.BOLD : 0}
        >
          {prefix}
        </text>
        <text fg={statusColor}>{statusSymbol}</text>
        <text
          fg={selected ? "#00FF00" : "#FFFFFF"}
          attributes={selected ? TextAttributes.BOLD : 0}
        >
          {result.skill.name}
        </text>
        {hasWarnings && <text fg="#FFA500">({result.warnings.length} warnings)</text>}
        <text fg="#666666">[{result.skill.scope}]</text>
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
          {result.errors.length > 0 && (
            <box style={{ flexDirection: "column" }}>
              <text fg="#FF0000" attributes={TextAttributes.BOLD}>
                Errors:
              </text>
              {result.errors.map((err, i) => (
                <box key={i} style={{ marginLeft: 2, flexDirection: "column" }}>
                  <text fg="#FF0000">
                    • [{err.code}] {err.message}
                  </text>
                  {err.details && (
                    <text fg="#666666" style={{ marginLeft: 2 }}>
                      {err.details}
                    </text>
                  )}
                </box>
              ))}
            </box>
          )}

          {result.warnings.length > 0 && (
            <box style={{ flexDirection: "column", marginTop: 1 }}>
              <text fg="#FFA500" attributes={TextAttributes.BOLD}>
                Warnings:
              </text>
              {result.warnings.map((warn, i) => (
                <box key={i} style={{ marginLeft: 2, flexDirection: "column" }}>
                  <text fg="#FFA500">
                    • [{warn.code}] {warn.message}
                  </text>
                  {warn.details && (
                    <text fg="#666666" style={{ marginLeft: 2 }}>
                      {warn.details}
                    </text>
                  )}
                </box>
              ))}
            </box>
          )}

          {result.valid && result.warnings.length === 0 && (
            <text fg="#00FF00">All checks passed</text>
          )}

          <box style={{ marginTop: 1 }}>
            <text fg="#666666">Path: {result.skill.path}</text>
          </box>
        </box>
      )}
    </box>
  );
}
