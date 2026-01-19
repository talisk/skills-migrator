import { TextAttributes } from "@opentui/core";
import type { SkillScope, DiagnosticItem } from "../types";
import { getScopeColor, getScopeName } from "../utils/scope";
import { getSeverityColor, getSeveritySymbol } from "../commands/doctor";

interface StatusBadgeProps {
  label: string;
  color: string;
}

export function StatusBadge({ label, color }: StatusBadgeProps) {
  return (
    <box style={{ paddingLeft: 1, paddingRight: 1 }}>
      <text fg={color} attributes={TextAttributes.BOLD}>
        [{label}]
      </text>
    </box>
  );
}

interface ScopeBadgeProps {
  scope: SkillScope;
}

export function ScopeBadge({ scope }: ScopeBadgeProps) {
  return <StatusBadge label={getScopeName(scope)} color={getScopeColor(scope)} />;
}

interface HeaderProps {
  title: string;
  subtitle?: string;
}

export function Header({ title, subtitle }: HeaderProps) {
  return (
    <box style={{ flexDirection: "column", marginBottom: 1 }}>
      <text fg="#00FF00" attributes={TextAttributes.BOLD}>
        {title}
      </text>
      {subtitle && <text fg="#888888">{subtitle}</text>}
    </box>
  );
}

interface TableRowProps {
  columns: { content: string; width: number; color?: string }[];
  highlighted?: boolean;
}

export function TableRow({ columns, highlighted }: TableRowProps) {
  return (
    <box style={{ flexDirection: "row" }}>
      {columns.map((col, i) => (
        <box key={i} style={{ width: col.width }}>
          <text
            fg={col.color || (highlighted ? "#00FF00" : "#FFFFFF")}
            attributes={highlighted ? TextAttributes.BOLD : 0}
          >
            {col.content.padEnd(col.width)}
          </text>
        </box>
      ))}
    </box>
  );
}

interface TableHeaderProps {
  columns: { label: string; width: number }[];
}

export function TableHeader({ columns }: TableHeaderProps) {
  return (
    <box style={{ flexDirection: "column", marginBottom: 1 }}>
      <box style={{ flexDirection: "row" }}>
        {columns.map((col, i) => (
          <box key={i} style={{ width: col.width }}>
            <text fg="#AAAAAA" attributes={TextAttributes.BOLD | TextAttributes.UNDERLINE}>
              {col.label.padEnd(col.width)}
            </text>
          </box>
        ))}
      </box>
    </box>
  );
}

interface ProgressBarProps {
  progress: number; // 0-100
  width: number;
  label?: string;
}

export function ProgressBar({ progress, width, label }: ProgressBarProps) {
  const filled = Math.round((progress / 100) * width);
  const empty = width - filled;
  const bar = "█".repeat(filled) + "░".repeat(empty);

  return (
    <box style={{ flexDirection: "row", gap: 1 }}>
      <text fg="#00FF00">{bar}</text>
      <text fg="#888888">{label || `${Math.round(progress)}%`}</text>
    </box>
  );
}

interface DiagnosticRowProps {
  item: DiagnosticItem;
}

export function DiagnosticRow({ item }: DiagnosticRowProps) {
  const color = getSeverityColor(item.severity);
  const symbol = getSeveritySymbol(item.severity);

  return (
    <box style={{ flexDirection: "column", marginBottom: 1 }}>
      <box style={{ flexDirection: "row", gap: 1 }}>
        <text fg={color}>{symbol}</text>
        <text fg={color} attributes={TextAttributes.BOLD}>
          [{item.code}]
        </text>
        {item.skillName && <text fg="#888888">({item.skillName})</text>}
      </box>
      <box style={{ marginLeft: 2 }}>
        <text fg="#FFFFFF">{item.message}</text>
      </box>
      {item.details && (
        <box style={{ marginLeft: 2 }}>
          <text fg="#666666">{item.details}</text>
        </box>
      )}
    </box>
  );
}

interface ConfirmationModalProps {
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmationModal({
  title,
  message,
  onConfirm,
  onCancel,
}: ConfirmationModalProps) {
  return (
    <box
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        width: 50,
        border: true,
        borderStyle: "double",
        padding: 2,
        backgroundColor: "#1a1a1a",
        flexDirection: "column",
        gap: 1,
      }}
    >
      <text fg="#FF0000" attributes={TextAttributes.BOLD}>
        {title}
      </text>
      <text fg="#FFFFFF">{message}</text>
      <box style={{ flexDirection: "row", gap: 2, marginTop: 1 }}>
        <box
          style={{ border: true, padding: 1, backgroundColor: "#333333" }}
          onMouseDown={onConfirm}
        >
          <text fg="#00FF00">[Y] Yes</text>
        </box>
        <box
          style={{ border: true, padding: 1, backgroundColor: "#333333" }}
          onMouseDown={onCancel}
        >
          <text fg="#FF0000">[N] No</text>
        </box>
      </box>
      <text fg="#666666">Press Y to confirm, N to cancel</text>
    </box>
  );
}

interface StatusFooterProps {
  message: string;
  type?: "info" | "success" | "error" | "warning";
}

export function StatusFooter({ message, type = "info" }: StatusFooterProps) {
  const colors = {
    info: "#888888",
    success: "#00FF00",
    error: "#FF0000",
    warning: "#FFA500",
  };

  return (
    <box
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        width: "100%",
        backgroundColor: "#222222",
        padding: 1,
      }}
    >
      <text fg={colors[type]}>{message}</text>
    </box>
  );
}

interface EmptyStateProps {
  title: string;
  message: string;
}

export function EmptyState({ title, message }: EmptyStateProps) {
  return (
    <box
      style={{
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 2,
      }}
    >
      <text fg="#888888" attributes={TextAttributes.BOLD}>
        {title}
      </text>
      <text fg="#666666">{message}</text>
    </box>
  );
}

interface KeyHintProps {
  hints: { key: string; action: string }[];
}

export function KeyHints({ hints }: KeyHintProps) {
  return (
    <box style={{ flexDirection: "row", gap: 2 }}>
      {hints.map((hint, i) => (
        <box key={i} style={{ flexDirection: "row" }}>
          <text fg="#00FF00" attributes={TextAttributes.BOLD}>
            {hint.key}
          </text>
          <text fg="#666666"> {hint.action}</text>
        </box>
      ))}
    </box>
  );
}
