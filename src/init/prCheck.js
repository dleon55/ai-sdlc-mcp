// `init --pr-check`: deja el revisor de PR (carpeta revisor-pr/ de este
// repositorio) como GitHub Action, y la plantilla de PR que ese revisor lee.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { END, START } from "./render.js";
import { STACKS } from "./stacks.js";

const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

export const ACTION = "dleon55/ai-sdlc-mcp/revisor-pr";
export const WORKFLOW = path.join(".github", "workflows", "ai-sdlc-pr.yml");
const ACTION_REF = /(dleon55\/ai-sdlc-mcp\/revisor-pr@)[^\s#"']+/;

function renderWorkflow(lang) {
  return `name: AI-SDLC PR

on:
  pull_request:
    types: [opened, edited, synchronize, reopened, ready_for_review]

permissions:
  contents: read
  issues: read
  pull-requests: write

concurrency:
  group: ai-sdlc-pr-\${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  contrato:
    runs-on: ubuntu-latest
    steps:
      - uses: ${ACTION}@v${version}
        with:
          lang: ${lang}
          mode: warn
`;
}

/** Si el flujo ya existe solo cambia la versión: lo demás es del equipo. */
export function mergeWorkflow(existing, lang) {
  if (existing === null) return { action: "create", content: renderWorkflow(lang) };
  const content = existing.replace(ACTION_REF, `$1v${version}`);
  return { action: content === existing ? "unchanged" : "updateRef", content };
}

const T = {
  es: {
    issue: "## Issue\n\n<!-- Enlaza el issue que resuelve este PR: Closes #12 -->",
    risks: "## Riesgos\n\n<!-- Qué puede fallar y cómo se revierte. Si no hay: «Ninguno: motivo» -->",
    autonomy: "## Autonomía\n\n<!-- Nivel con el que trabajó la IA, uno solo: A0 solo analizó, A1 propuso, A2 aplicó en rama aislada, A3 -->",
    validation: "## Validación\n\n<!-- Marca lo que corriste. Si un comando no aplica: «no aplica: motivo» -->",
    any: "- [ ] Pruebas del cambio",
  },
  en: {
    issue: "## Issue\n\n<!-- Link the issue this PR solves: Closes #12 -->",
    risks: "## Risks\n\n<!-- What can fail and how to roll back. If there are none: \"None: reason\" -->",
    autonomy: "## Autonomy\n\n<!-- Level the AI worked at, only one: A0 analyzed only, A1 proposed, A2 applied on an isolated branch, A3 -->",
    validation: "## Validation\n\n<!-- Check what you ran. If a command does not apply: \"not applicable: reason\" -->",
    any: "- [ ] Tests for the change",
  },
};

export function renderTemplate({ lang, stacks }) {
  const t = T[lang];
  const commands = [...new Set(stacks.flatMap((id) => STACKS[id].validate))];
  const boxes = commands.length ? commands.map((c) => `- [ ] \`${c}\``).join("\n") : t.any;
  return [START, t.issue, "", t.risks, "", t.autonomy, "", t.validation, "", boxes, END, ""].join("\n");
}

/** Plantilla que GitHub ya usa en este repositorio, o la ruta por omisión. */
export function templatePath(root) {
  for (const dir of [".github", "", "docs"]) {
    let names;
    try {
      names = readdirSync(path.join(root, dir));
    } catch {
      continue;
    }
    const name = names.find((n) => n.toLowerCase() === "pull_request_template.md");
    if (name) return path.join(dir, name);
  }
  return path.join(".github", "pull_request_template.md");
}
