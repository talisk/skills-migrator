import * as path from "path";
import * as fs from "fs/promises";
import type { CommandResult } from "../types";
import {
  DEFAULT_SKILLS_DIR,
  ensureSkillsDir,
  getSkillPath,
  setActiveVersion,
} from "../utils/scope";

export interface InitOptions {
  noSample?: boolean;
  namespace?: string;  // Optional namespace for the sample skill
  version?: string;    // Optional version for the sample skill
}

export interface InitResult {
  skillsDir: string;
  sampleCreated: boolean;
  samplePath?: string;
  sampleFullName?: string;
}

const SAMPLE_SKILL_MD = `# Hello Skill

This is an example skill created by \`skills init\`.

## Description

Add a description of what this skill does here.

## Usage

Explain how to use this skill.

## Notes

- Skills are directories containing a \`SKILL.md\` file
- You can add \`prompts/\`, \`workflows/\`, and other assets
- Scripts in \`scripts/\` are never auto-executed
- Skills can be versioned: \`~/.agent-skills/skill-name/1.0.0/\`
- Skills can be namespaced: \`~/.agent-skills/@author/skill-name/\`
`;

const SAMPLE_PROMPT = `This is an example prompt file.

You can use this to store reusable prompts for the skill.

Feel free to customize or delete this file.
`;

/**
 * Initialize skills directory at ~/.agent-skills.
 */
export async function initSkills(
  options: InitOptions = {}
): Promise<CommandResult<InitResult>> {
  try {
    // Ensure the skills directory exists
    const skillsDir = await ensureSkillsDir();

    let sampleCreated = false;
    let samplePath: string | undefined;
    let sampleFullName: string | undefined;

    // Create sample skill unless --no-sample
    if (!options.noSample) {
      const skillName = "hello-skill";
      const version = options.version || "1.0.0";
      const namespace = options.namespace;

      // Get the skill path
      const skillBasePath = getSkillPath(
        { namespace, name: skillName },
        skillsDir
      );
      const versionPath = path.join(skillBasePath, version);
      const promptsDir = path.join(versionPath, "prompts");

      // Create directories
      await fs.mkdir(promptsDir, { recursive: true });

      // Create SKILL.md
      await fs.writeFile(
        path.join(versionPath, "SKILL.md"),
        SAMPLE_SKILL_MD,
        "utf-8"
      );

      // Create example prompt
      await fs.writeFile(
        path.join(promptsDir, "example.txt"),
        SAMPLE_PROMPT,
        "utf-8"
      );

      // Set this version as active
      await setActiveVersion({ namespace, name: skillName }, version);

      sampleCreated = true;
      samplePath = versionPath;
      sampleFullName = namespace
        ? `@${namespace}/${skillName}@${version}`
        : `${skillName}@${version}`;
    }

    return {
      success: true,
      data: {
        skillsDir,
        sampleCreated,
        samplePath,
        sampleFullName,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to initialize skills directory",
    };
  }
}

/**
 * Check if skills directory already exists and has content.
 */
export async function skillsInitialized(): Promise<boolean> {
  try {
    const stat = await fs.stat(DEFAULT_SKILLS_DIR);
    if (!stat.isDirectory()) {
      return false;
    }

    // Check if there's any content
    const entries = await fs.readdir(DEFAULT_SKILLS_DIR);
    return entries.length > 0;
  } catch {
    return false;
  }
}
