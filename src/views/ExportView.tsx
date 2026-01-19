import { useState, useEffect } from "react";
import { useKeyboard, useRenderer } from "@opentui/react";
import { TextAttributes } from "@opentui/core";
import type {
  ExportTargetName,
  ExportMode,
  ExportPlan,
  ExportResult,
} from "../types";
import { scanSkills } from "../commands/scan";
import { getExportPlan, runExport, getAvailableTargets } from "../commands/export";
import { Header, EmptyState, KeyHints } from "./components";

type WizardStep = "target" | "options" | "preview" | "executing" | "complete";

interface ExportViewProps {
  initialTarget?: ExportTargetName;
  onExit?: () => void;
}

interface ExportConfig {
  target: ExportTargetName;
  zip: boolean;
  mode: ExportMode;
  includeSecurity: boolean;
  only?: string[];
}

export function ExportView({ initialTarget, onExit }: ExportViewProps) {
  const [step, setStep] = useState<WizardStep>(initialTarget ? "options" : "target");
  const [config, setConfig] = useState<ExportConfig>({
    target: initialTarget || "codex",
    zip: false,
    mode: "per-skill",
    includeSecurity: true,
  });
  const [skillNames, setSkillNames] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [plan, setPlan] = useState<ExportPlan | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const renderer = useRenderer();

  const targets = getAvailableTargets();

  useEffect(() => {
    loadSkills();
  }, []);

  async function loadSkills() {
    const scanResult = await scanSkills();
    setSkillNames(scanResult.groups.map((g) => g.name));
  }

  async function generatePlan() {
    setLoading(true);
    setError(null);
    const planResult = await getExportPlan({
      target: config.target,
      zip: config.zip,
      mode: config.mode,
      only: config.only,
      dryRun: true,
      includeSecurity: config.includeSecurity,
    });

    if (planResult.success && planResult.data) {
      setPlan(planResult.data);
      setStep("preview");
    } else {
      setError(planResult.error || "Failed to generate plan");
    }
    setLoading(false);
  }

  async function executeExport() {
    setStep("executing");
    setLoading(true);
    setError(null);

    const exportResult = await runExport({
      target: config.target,
      zip: config.zip,
      mode: config.mode,
      only: config.only,
      dryRun: false,
      force: true,
      includeSecurity: config.includeSecurity,
    });

    if (exportResult.success && exportResult.data) {
      setResult(exportResult.data);
      setStep("complete");
    } else {
      setError(exportResult.error || "Export failed");
      setStep("preview");
    }
    setLoading(false);
  }

  function handleExit() {
    if (onExit) {
      onExit();
    } else {
      renderer.destroy();
    }
  }

  useKeyboard((key) => {
    if (loading) return;

    switch (key.name) {
      case "up":
      case "k":
        setSelectedIndex((i) => Math.max(0, i - 1));
        break;
      case "down":
      case "j":
        if (step === "target") {
          setSelectedIndex((i) => Math.min(targets.length - 1, i + 1));
        } else if (step === "options") {
          setSelectedIndex((i) => Math.min(3, i + 1)); // 4 options
        }
        break;
      case "return":
        handleSelect();
        break;
      case "space":
        toggleOption();
        break;
      case "escape":
      case "q":
        if (step === "target" || step === "complete") {
          handleExit();
        } else if (step === "options") {
          setStep("target");
          setSelectedIndex(targets.indexOf(config.target));
        } else if (step === "preview") {
          setStep("options");
          setSelectedIndex(0);
        }
        break;
      case "backspace":
        if (step === "options") {
          setStep("target");
          setSelectedIndex(targets.indexOf(config.target));
        } else if (step === "preview") {
          setStep("options");
          setSelectedIndex(0);
        }
        break;
    }
  });

  function handleSelect() {
    switch (step) {
      case "target":
        const selectedTarget = targets[selectedIndex];
        if (selectedTarget) {
          setConfig({ ...config, target: selectedTarget });
          setStep("options");
          setSelectedIndex(0);
        }
        break;
      case "options":
        if (selectedIndex === 3) {
          // "Export" button
          generatePlan();
        }
        break;
      case "preview":
        executeExport();
        break;
      case "complete":
        handleExit();
        break;
    }
  }

  function toggleOption() {
    if (step !== "options") return;

    switch (selectedIndex) {
      case 0: // zip
        setConfig({ ...config, zip: !config.zip });
        break;
      case 1: // mode
        setConfig({
          ...config,
          mode: config.mode === "per-skill" ? "bundle" : "per-skill",
        });
        break;
      case 2: // security
        setConfig({ ...config, includeSecurity: !config.includeSecurity });
        break;
    }
  }

  // Render based on step
  switch (step) {
    case "target":
      return (
        <TargetSelectionStep
          targets={targets}
          selectedIndex={selectedIndex}
        />
      );
    case "options":
      return (
        <OptionsStep
          config={config}
          selectedIndex={selectedIndex}
          skillCount={skillNames.length}
        />
      );
    case "preview":
      return (
        <PreviewStep plan={plan} error={error} loading={loading} />
      );
    case "executing":
      return <ExecutingStep target={config.target} />;
    case "complete":
      return <CompleteStep result={result} />;
    default:
      return null;
  }
}

interface TargetSelectionStepProps {
  targets: ExportTargetName[];
  selectedIndex: number;
}

function TargetSelectionStep({
  targets,
  selectedIndex,
}: TargetSelectionStepProps) {
  const targetInfo: Record<ExportTargetName, { desc: string; status: string }> = {
    codex: { desc: "Export for Codex (.codex/skills/ structure)", status: "Full" },
    claude: { desc: "Export for Claude (zip files for import)", status: "Full" },
    copilot: { desc: "Export for Copilot (directory structure)", status: "Stub" },
    cursor: { desc: "Export for Cursor (directory structure)", status: "Stub" },
  };

  return (
    <box style={{ padding: 2, flexDirection: "column" }}>
      <Header title="Export Skills" subtitle="Select target platform" />

      <box style={{ flexDirection: "column", marginTop: 1 }}>
        {targets.map((target, index) => (
          <box
            key={target}
            style={{ flexDirection: "row", gap: 2, marginBottom: 1 }}
          >
            <text
              fg={index === selectedIndex ? "#00FF00" : "#FFFFFF"}
              attributes={index === selectedIndex ? TextAttributes.BOLD : 0}
            >
              {index === selectedIndex ? "▶ " : "  "}
              {target}
            </text>
            <text fg="#888888">{targetInfo[target].desc}</text>
            <text
              fg={targetInfo[target].status === "Full" ? "#00FF00" : "#FFA500"}
            >
              [{targetInfo[target].status}]
            </text>
          </box>
        ))}
      </box>

      <box style={{ marginTop: 2 }}>
        <KeyHints
          hints={[
            { key: "↑/↓", action: "navigate" },
            { key: "Enter", action: "select" },
            { key: "q", action: "quit" },
          ]}
        />
      </box>
    </box>
  );
}

interface OptionsStepProps {
  config: ExportConfig;
  selectedIndex: number;
  skillCount: number;
}

function OptionsStep({ config, selectedIndex, skillCount }: OptionsStepProps) {
  const options = [
    {
      label: "Create ZIP archive",
      value: config.zip ? "Yes" : "No",
      key: "zip",
    },
    {
      label: "Export mode",
      value: config.mode,
      key: "mode",
      note: config.target === "claude" ? "(claude only)" : "(ignored)",
    },
    {
      label: "Include security report",
      value: config.includeSecurity ? "Yes" : "No",
      key: "security",
    },
    { label: "Continue to Preview", value: "", key: "submit" },
  ];

  return (
    <box style={{ padding: 2, flexDirection: "column" }}>
      <Header
        title={`Export to ${config.target}`}
        subtitle={`${skillCount} skill(s) available`}
      />

      <box style={{ flexDirection: "column", marginTop: 1 }}>
        {options.map((opt, index) => (
          <box
            key={opt.key}
            style={{ flexDirection: "row", gap: 2, marginBottom: 1 }}
          >
            <text
              fg={index === selectedIndex ? "#00FF00" : "#FFFFFF"}
              attributes={index === selectedIndex ? TextAttributes.BOLD : 0}
            >
              {index === selectedIndex ? "▶ " : "  "}
              {opt.label}
            </text>
            {opt.value && (
              <text fg={index === selectedIndex ? "#00FF00" : "#00BFFF"}>
                [{opt.value}]
              </text>
            )}
            {opt.note && <text fg="#666666">{opt.note}</text>}
          </box>
        ))}
      </box>

      <box style={{ marginTop: 2 }}>
        <KeyHints
          hints={[
            { key: "↑/↓", action: "navigate" },
            { key: "Space", action: "toggle" },
            { key: "Enter", action: "continue" },
            { key: "Esc", action: "back" },
          ]}
        />
      </box>
    </box>
  );
}

interface PreviewStepProps {
  plan: ExportPlan | null;
  error: string | null;
  loading: boolean;
}

function PreviewStep({ plan, error, loading }: PreviewStepProps) {
  if (loading) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Export Preview" subtitle="Generating plan..." />
        <text fg="#888888">Analyzing skills and generating export plan...</text>
      </box>
    );
  }

  if (error) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Export Preview" subtitle="Error" />
        <text fg="#FF0000">{error}</text>
        <box style={{ marginTop: 2 }}>
          <KeyHints hints={[{ key: "Esc", action: "back" }]} />
        </box>
      </box>
    );
  }

  if (!plan) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Export Preview" />
        <EmptyState title="No plan" message="No export plan generated" />
      </box>
    );
  }

  return (
    <box style={{ padding: 2, flexDirection: "column" }}>
      <Header
        title={`Export to ${plan.target}`}
        subtitle={`${plan.skills.length} skill(s) to export`}
      />

      {/* Skills */}
      <box style={{ flexDirection: "column", marginBottom: 1 }}>
        <text fg="#00BFFF" attributes={TextAttributes.BOLD}>
          Skills:
        </text>
        <text fg="#FFFFFF" style={{ marginLeft: 2 }}>
          {plan.skills.join(", ")}
        </text>
      </box>

      {/* Outputs */}
      <box style={{ flexDirection: "column", marginBottom: 1 }}>
        <text fg="#00BFFF" attributes={TextAttributes.BOLD}>
          Outputs ({plan.outputs.length}):
        </text>
        {plan.outputs.slice(0, 6).map((output, i) => (
          <text key={i} fg="#888888" style={{ marginLeft: 2 }}>
            • {output.type}: {output.destination}
          </text>
        ))}
        {plan.outputs.length > 6 && (
          <text fg="#666666" style={{ marginLeft: 2 }}>
            ... and {plan.outputs.length - 6} more
          </text>
        )}
      </box>

      {/* Warnings */}
      {plan.warnings.length > 0 && (
        <box style={{ flexDirection: "column", marginBottom: 1 }}>
          <text fg="#FFA500" attributes={TextAttributes.BOLD}>
            Warnings:
          </text>
          {plan.warnings.map((warn, i) => (
            <text key={i} fg="#FFA500" style={{ marginLeft: 2 }}>
              • {warn}
            </text>
          ))}
        </box>
      )}

      {/* Security summary */}
      {plan.securitySummary && (
        <box style={{ flexDirection: "column", marginBottom: 1 }}>
          <text fg="#00BFFF" attributes={TextAttributes.BOLD}>
            Security:
          </text>
          {plan.securitySummary.skillsWithHighRisk.length > 0 && (
            <text fg="#FF0000" style={{ marginLeft: 2 }}>
              High-risk: {plan.securitySummary.skillsWithHighRisk.join(", ")}
            </text>
          )}
          {plan.securitySummary.skillsWithWarnings.length > 0 && (
            <text fg="#FFA500" style={{ marginLeft: 2 }}>
              Warnings: {plan.securitySummary.skillsWithWarnings.join(", ")}
            </text>
          )}
          {plan.securitySummary.skillsWithHighRisk.length === 0 &&
            plan.securitySummary.skillsWithWarnings.length === 0 && (
              <text fg="#00FF00" style={{ marginLeft: 2 }}>
                No security issues detected
              </text>
            )}
        </box>
      )}

      <box style={{ marginTop: 2, flexDirection: "row", gap: 2 }}>
        <text fg="#00FF00" attributes={TextAttributes.BOLD}>
          Press Enter to export
        </text>
        <text fg="#666666">or Esc to go back</text>
      </box>

      <box style={{ marginTop: 1 }}>
        <KeyHints
          hints={[
            { key: "Enter", action: "export" },
            { key: "Esc", action: "back" },
          ]}
        />
      </box>
    </box>
  );
}

interface ExecutingStepProps {
  target: ExportTargetName;
}

function ExecutingStep({ target }: ExecutingStepProps) {
  return (
    <box style={{ padding: 2, flexDirection: "column" }}>
      <Header title={`Exporting to ${target}`} subtitle="Please wait..." />
      <text fg="#888888">Copying files and generating manifests...</text>
      <box style={{ marginTop: 1 }}>
        <text fg="#00BFFF">Working...</text>
      </box>
    </box>
  );
}

interface CompleteStepProps {
  result: ExportResult | null;
}

function CompleteStep({ result }: CompleteStepProps) {
  if (!result) {
    return (
      <box style={{ padding: 2, flexDirection: "column" }}>
        <Header title="Export Complete" />
        <text fg="#FF0000">No result available</text>
      </box>
    );
  }

  return (
    <box style={{ padding: 2, flexDirection: "column" }}>
      <Header
        title="Export Complete"
        subtitle={result.success ? "Success" : "Failed"}
      />

      {result.success ? (
        <box style={{ flexDirection: "column" }}>
          <text fg="#00FF00" attributes={TextAttributes.BOLD}>
            Export successful!
          </text>

          <box style={{ marginTop: 1, flexDirection: "column" }}>
            <text fg="#00BFFF" attributes={TextAttributes.BOLD}>
              Artifacts:
            </text>
            {result.artifacts.map((artifact, i) => (
              <text key={i} fg="#FFFFFF" style={{ marginLeft: 2 }}>
                • {artifact}
              </text>
            ))}
          </box>

          {result.manifestPath && (
            <box style={{ marginTop: 1 }}>
              <text fg="#888888">Manifest: {result.manifestPath}</text>
            </box>
          )}

          {result.securityReportPath && (
            <box style={{ marginTop: 1 }}>
              <text fg="#888888">Security report: {result.securityReportPath}</text>
            </box>
          )}

          {result.warnings.length > 0 && (
            <box style={{ marginTop: 1, flexDirection: "column" }}>
              <text fg="#FFA500" attributes={TextAttributes.BOLD}>
                Warnings:
              </text>
              {result.warnings.map((warn, i) => (
                <text key={i} fg="#FFA500" style={{ marginLeft: 2 }}>
                  • {warn}
                </text>
              ))}
            </box>
          )}
        </box>
      ) : (
        <box style={{ flexDirection: "column" }}>
          <text fg="#FF0000" attributes={TextAttributes.BOLD}>
            Export failed
          </text>
          {result.error && (
            <text fg="#FF0000" style={{ marginTop: 1 }}>
              Error: {result.error}
            </text>
          )}
        </box>
      )}

      <box style={{ marginTop: 2 }}>
        <KeyHints hints={[{ key: "Enter/q", action: "exit" }]} />
      </box>
    </box>
  );
}
