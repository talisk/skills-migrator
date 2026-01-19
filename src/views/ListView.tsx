import { useState, useEffect } from "react";
import { useKeyboard, useRenderer } from "@opentui/react";
import { TextAttributes } from "@opentui/core";
import type { SkillGroup, ScanResult } from "../types";
import { scanSkills } from "../commands/scan";
import { getScopeColor, getScopeName } from "../utils/scope";
import {
  Header,
  TableHeader,
  EmptyState,
  KeyHints,
  StatusFooter,
} from "./components";

interface ListViewProps {
  onExit?: () => void;
  initialData?: ScanResult;
}

export function ListView({ onExit, initialData }: ListViewProps) {
  const [scanResult, setScanResult] = useState<ScanResult | null>(
    initialData || null
  );
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(!initialData);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const renderer = useRenderer();

  useEffect(() => {
    if (!initialData) {
      loadSkills();
    }
  }, [initialData]);

  async function loadSkills() {
    setLoading(true);
    const result = await scanSkills();
    setScanResult(result);
    setLoading(false);
  }

  useKeyboard((key) => {
    if (!scanResult) return;

    const groups = scanResult.groups;

    switch (key.name) {
      case "up":
      case "k":
        setSelectedIndex((i) => Math.max(0, i - 1));
        break;
      case "down":
      case "j":
        setSelectedIndex((i) => Math.min(groups.length - 1, i + 1));
        break;
      case "return":
        // Toggle expanded state
        const group = groups[selectedIndex];
        if (group && group.hasConflict) {
          setExpandedGroup(expandedGroup === group.name ? null : group.name);
        }
        break;
      case "r":
        loadSkills();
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
        <Header title="Skills" subtitle="Scanning..." />
        <text fg="#888888">Loading skills...</text>
      </box>
    );
  }

  if (!scanResult || scanResult.groups.length === 0) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Skills" />
        <EmptyState
          title="No skills found"
          message="Run 'skills init' to create a skills directory"
        />
        <box style={{ marginTop: 2 }}>
          <KeyHints hints={[{ key: "q", action: "quit" }]} />
        </box>
      </box>
    );
  }

  const columns = [
    { label: "Name", width: 25 },
    { label: "Scope", width: 12 },
    { label: "Status", width: 15 },
    { label: "Path", width: 40 },
  ];

  return (
    <box style={{ padding: 2, flexDirection: "column", flexGrow: 1 }}>
      <Header
        title="Skills"
        subtitle={`${scanResult.groups.length} skill(s) found`}
      />

      <TableHeader columns={columns} />

      <box style={{ flexDirection: "column", flexGrow: 1 }}>
        {scanResult.groups.map((group, index) => (
          <SkillRow
            key={group.name}
            group={group}
            selected={index === selectedIndex}
            expanded={expandedGroup === group.name}
            columns={columns}
          />
        ))}
      </box>

      {scanResult.errors.length > 0 && (
        <box style={{ marginTop: 1 }}>
          <text fg="#FF0000">
            {scanResult.errors.length} error(s) during scan
          </text>
        </box>
      )}

      <box style={{ marginTop: 1 }}>
        <KeyHints
          hints={[
            { key: "↑/↓", action: "navigate" },
            { key: "Enter", action: "expand" },
            { key: "r", action: "refresh" },
            { key: "q", action: "quit" },
          ]}
        />
      </box>
    </box>
  );
}

interface SkillRowProps {
  group: SkillGroup;
  selected: boolean;
  expanded: boolean;
  columns: { label: string; width: number }[];
}

function SkillRow({ group, selected, expanded, columns }: SkillRowProps) {
  const skill = group.effective;
  const scopeColor = getScopeColor(skill.scope);

  const statusText = !skill.hasSkillMd
    ? "⚠ No SKILL.md"
    : skill.hasScripts
      ? "⚠ Has scripts"
      : "✓ Valid";

  const statusColor = !skill.hasSkillMd
    ? "#FF0000"
    : skill.hasScripts
      ? "#FFA500"
      : "#00FF00";

  const prefix = selected ? "▶ " : "  ";
  const conflictMarker = group.hasConflict ? " *" : "";

  return (
    <box style={{ flexDirection: "column" }}>
      <box style={{ flexDirection: "row" }}>
        <box style={{ width: columns[0].width }}>
          <text
            fg={selected ? "#00FF00" : "#FFFFFF"}
            attributes={selected ? TextAttributes.BOLD : 0}
          >
            {prefix}
            {group.name}
            {conflictMarker}
          </text>
        </box>
        <box style={{ width: columns[1].width }}>
          <text fg={scopeColor}>{getScopeName(skill.scope)}</text>
        </box>
        <box style={{ width: columns[2].width }}>
          <text fg={statusColor}>{statusText}</text>
        </box>
        <box style={{ width: columns[3].width }}>
          <text fg="#666666">{truncatePath(skill.path, columns[3].width)}</text>
        </box>
      </box>

      {/* Expanded view showing all instances */}
      {expanded && group.hasConflict && (
        <box style={{ marginLeft: 4, marginTop: 1, marginBottom: 1 }}>
          <text fg="#888888">All instances:</text>
          {group.skills.map((s, i) => (
            <box key={i} style={{ flexDirection: "row", marginLeft: 2 }}>
              <text fg={s === skill ? "#00FF00" : "#666666"}>
                {s === skill ? "→ " : "  "}
              </text>
              <text fg={getScopeColor(s.scope)}>
                [{getScopeName(s.scope)}]
              </text>
              <text fg="#666666"> {s.path}</text>
            </box>
          ))}
        </box>
      )}
    </box>
  );
}

function truncatePath(p: string, maxLen: number): string {
  if (p.length <= maxLen) return p;
  return "..." + p.slice(-(maxLen - 3));
}
