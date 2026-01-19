import { useState, useEffect } from "react";
import { useKeyboard, useRenderer } from "@opentui/react";
import { TextAttributes } from "@opentui/core";
import type { DoctorResult, DiagnosticItem } from "../types";
import {
  runDoctor,
  getSeverityColor,
  getSeveritySymbol,
} from "../commands/doctor";
import { Header, EmptyState, KeyHints } from "./components";

interface DoctorViewProps {
  onExit?: () => void;
}

export function DoctorView({ onExit }: DoctorViewProps) {
  const [result, setResult] = useState<DoctorResult | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "error" | "warning" | "info">(
    "all"
  );
  const renderer = useRenderer();

  useEffect(() => {
    runDiagnostics();
  }, []);

  async function runDiagnostics() {
    setLoading(true);
    const doctorResult = await runDoctor();
    if (doctorResult.success && doctorResult.data) {
      setResult(doctorResult.data);
    }
    setLoading(false);
  }

  const filteredItems =
    result?.items.filter(
      (item) => filter === "all" || item.severity === filter
    ) || [];

  useKeyboard((key) => {
    switch (key.name) {
      case "up":
      case "k":
        setSelectedIndex((i) => Math.max(0, i - 1));
        break;
      case "down":
      case "j":
        setSelectedIndex((i) => Math.min(filteredItems.length - 1, i + 1));
        break;
      case "1":
        setFilter("all");
        setSelectedIndex(0);
        break;
      case "2":
        setFilter("error");
        setSelectedIndex(0);
        break;
      case "3":
        setFilter("warning");
        setSelectedIndex(0);
        break;
      case "4":
        setFilter("info");
        setSelectedIndex(0);
        break;
      case "r":
        runDiagnostics();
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
        <Header title="Doctor" subtitle="Running diagnostics..." />
        <text fg="#888888">Analyzing skills environment...</text>
      </box>
    );
  }

  if (!result) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Doctor" />
        <EmptyState title="Error" message="Failed to run diagnostics" />
        <box style={{ marginTop: 2 }}>
          <KeyHints hints={[{ key: "q", action: "quit" }]} />
        </box>
      </box>
    );
  }

  const errorCount = result.items.filter((i) => i.severity === "error").length;
  const warnCount = result.items.filter((i) => i.severity === "warning").length;
  const infoCount = result.items.filter((i) => i.severity === "info").length;

  return (
    <box style={{ padding: 2, flexDirection: "column", flexGrow: 1 }}>
      <Header
        title="Doctor"
        subtitle={`${result.items.length} diagnostic(s) found`}
      />

      {/* Summary */}
      <box style={{ flexDirection: "row", gap: 2, marginBottom: 1 }}>
        {errorCount > 0 && <text fg="#FF0000">✗ {errorCount} errors</text>}
        {warnCount > 0 && <text fg="#FFA500">⚠ {warnCount} warnings</text>}
        {infoCount > 0 && <text fg="#00BFFF">ℹ {infoCount} info</text>}
        {result.items.length === 0 && (
          <text fg="#00FF00">✓ All checks passed</text>
        )}
      </box>

      {/* Filter tabs */}
      <box style={{ flexDirection: "row", gap: 1, marginBottom: 1 }}>
        <FilterTab
          label="All"
          count={result.items.length}
          active={filter === "all"}
          hotkey="1"
        />
        <FilterTab
          label="Errors"
          count={errorCount}
          active={filter === "error"}
          hotkey="2"
          color="#FF0000"
        />
        <FilterTab
          label="Warnings"
          count={warnCount}
          active={filter === "warning"}
          hotkey="3"
          color="#FFA500"
        />
        <FilterTab
          label="Info"
          count={infoCount}
          active={filter === "info"}
          hotkey="4"
          color="#00BFFF"
        />
      </box>

      {/* Diagnostics list */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title="No items"
          message={`No ${filter === "all" ? "diagnostics" : filter + "s"} found`}
        />
      ) : (
        <box style={{ flexDirection: "column", flexGrow: 1 }}>
          {filteredItems.map((item, index) => (
            <DiagnosticItemRow
              key={`${item.code}-${index}`}
              item={item}
              selected={index === selectedIndex}
            />
          ))}
        </box>
      )}

      <box style={{ marginTop: 1 }}>
        <KeyHints
          hints={[
            { key: "↑/↓", action: "navigate" },
            { key: "1-4", action: "filter" },
            { key: "r", action: "rerun" },
            { key: "q", action: "quit" },
          ]}
        />
      </box>
    </box>
  );
}

interface FilterTabProps {
  label: string;
  count: number;
  active: boolean;
  hotkey: string;
  color?: string;
}

function FilterTab({ label, count, active, hotkey, color }: FilterTabProps) {
  return (
    <box
      style={{
        paddingLeft: 1,
        paddingRight: 1,
        border: active,
        borderStyle: active ? "single" : undefined,
      }}
    >
      <text
        fg={active ? color || "#FFFFFF" : "#666666"}
        attributes={active ? TextAttributes.BOLD : 0}
      >
        [{hotkey}] {label} ({count})
      </text>
    </box>
  );
}

interface DiagnosticItemRowProps {
  item: DiagnosticItem;
  selected: boolean;
}

function DiagnosticItemRow({ item, selected }: DiagnosticItemRowProps) {
  const color = getSeverityColor(item.severity);
  const symbol = getSeveritySymbol(item.severity);
  const prefix = selected ? "▶ " : "  ";

  return (
    <box style={{ flexDirection: "column", marginBottom: 1 }}>
      <box style={{ flexDirection: "row", gap: 1 }}>
        <text
          fg={selected ? "#00FF00" : "#FFFFFF"}
          attributes={selected ? TextAttributes.BOLD : 0}
        >
          {prefix}
        </text>
        <text fg={color}>{symbol}</text>
        <text fg={color} attributes={TextAttributes.BOLD}>
          [{item.code}]
        </text>
        {item.skillName && <text fg="#888888">({item.skillName})</text>}
      </box>
      <box style={{ marginLeft: 4 }}>
        <text fg="#FFFFFF">{item.message}</text>
      </box>
      {item.details && selected && (
        <box style={{ marginLeft: 4 }}>
          <text fg="#666666">{item.details}</text>
        </box>
      )}
    </box>
  );
}
