import { useState } from "react";
import { useKeyboard, useRenderer } from "@opentui/react";
import { TextAttributes } from "@opentui/core";
import { ListView } from "./ListView";
import { ValidateView } from "./ValidateView";
import { DoctorView } from "./DoctorView";
import { KeyHints } from "./components";

type View = "menu" | "list" | "validate" | "doctor";

export function App() {
  const [currentView, setCurrentView] = useState<View>("menu");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const renderer = useRenderer();

  const menuItems = [
    { key: "list", label: "List Skills", description: "View all installed skills" },
    { key: "validate", label: "Validate", description: "Check skills for issues" },
    { key: "doctor", label: "Doctor", description: "Run diagnostics" },
  ];

  useKeyboard((key) => {
    if (currentView !== "menu") return;

    switch (key.name) {
      case "up":
      case "k":
        setSelectedIndex((i) => Math.max(0, i - 1));
        break;
      case "down":
      case "j":
        setSelectedIndex((i) => Math.min(menuItems.length - 1, i + 1));
        break;
      case "return":
        setCurrentView(menuItems[selectedIndex].key as View);
        break;
      case "1":
        setCurrentView("list");
        break;
      case "2":
        setCurrentView("validate");
        break;
      case "3":
        setCurrentView("doctor");
        break;
      case "q":
      case "escape":
        renderer.destroy();
        break;
    }
  });

  // Render the current view
  switch (currentView) {
    case "list":
      return <ListView onExit={() => setCurrentView("menu")} />;
    case "validate":
      return <ValidateView onExit={() => setCurrentView("menu")} />;
    case "doctor":
      return <DoctorView onExit={() => setCurrentView("menu")} />;
    default:
      return (
        <box style={{ padding: 2, flexDirection: "column", flexGrow: 1 }}>
          {/* Header */}
          <box style={{ flexDirection: "column", marginBottom: 2 }}>
            <text fg="#00FF00" attributes={TextAttributes.BOLD}>
              Skills Migrator
            </text>
            <text fg="#888888">Manage your agent skills</text>
          </box>

          {/* Menu items */}
          <box style={{ flexDirection: "column", marginBottom: 2 }}>
            {menuItems.map((item, index) => (
              <box key={item.key} style={{ flexDirection: "row", gap: 2 }}>
                <text
                  fg={index === selectedIndex ? "#00FF00" : "#FFFFFF"}
                  attributes={index === selectedIndex ? TextAttributes.BOLD : 0}
                >
                  {index === selectedIndex ? "▶ " : "  "}
                  [{index + 1}] {item.label}
                </text>
                <text fg="#666666">{item.description}</text>
              </box>
            ))}
          </box>

          {/* Footer */}
          <box style={{ marginTop: "auto" }}>
            <KeyHints
              hints={[
                { key: "↑/↓", action: "navigate" },
                { key: "1-3", action: "select" },
                { key: "Enter", action: "open" },
                { key: "q", action: "quit" },
              ]}
            />
          </box>
        </box>
      );
  }
}
