// `npx ai-sdlc-prompts-mcp init`: deja un repositorio listo para trabajar con
// IA con las reglas de AI-SDLC. Sin red y sin dependencias nuevas.
//
// Garantías:
// - Nunca reemplaza ni agrega a un archivo existente sin preguntar (o sin
//   --yes). Sin terminal interactiva y sin --yes, solo crea archivos nuevos y
//   lista lo demás para que se aplique con --yes.
// - Antes de cambiar un archivo existente muestra la diferencia.
// - Solo toca lo que está entre las marcas ai-sdlc (ver render.js).
// - La configuración del servidor MCP se agrega solo con --mcp o si se
//   acepta en la pregunta; nunca borra otros servidores del archivo.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { getFramework, getPrompt } from "../dataStore.js";
import { detectStacks } from "./detectStack.js";
import { STACK_IDS } from "./stacks.js";
import { mergeWorkflow, renderTemplate, templatePath, WORKFLOW } from "./prCheck.js";
import { mergeBlock, renderBlock, renderClaudeBlock, renderCursorRule } from "./render.js";

/** Error de uso (opción, idioma, stack o carpeta): se muestra sin stack trace. */
export class UsageError extends Error {}

export const MCP_SERVER_NAME = "ai-sdlc-prompts";
export const MCP_ENTRY = { command: "npx", args: ["-y", "ai-sdlc-prompts-mcp"] };
const MCP_FILES = [".mcp.json", path.join(".cursor", "mcp.json")];

const SERVICE_URL = "https://prompts.lionsystems.com.mx/equipos.html?utm_source=npm&utm_medium=init&utm_campaign=servicio";

const MSG = {
  es: {
    stacks: (s) => `Stack: ${s.length ? s.join(", ") : "no detectado (se deja un bloque para llenarlo)"}`,
    create: "crear",
    update: "actualizar bloque ai-sdlc",
    append: "agregar bloque ai-sdlc al final",
    updateRef: "actualizar la versión del revisor de PR",
    unchanged: "sin cambios",
    ask: (f, a) => `¿${a} en ${f}? (s/N) `,
    skipped: (f) => `omitido: ${f}`,
    needYes: (n) => `${n} archivo(s) existentes no se tocaron. Revisa la diferencia y repite con --yes para aplicarla.`,
    askMcp: "¿Configurar el servidor MCP ai-sdlc-prompts en .mcp.json (Claude Code) y .cursor/mcp.json? (s/N) ",
    mcpBad: (f) => `no se tocó ${f}: no es JSON válido`,
    mcpHas: (f) => `${f} ya tiene el servidor ${MCP_SERVER_NAME}`,
    mcpAdd: (f) => `${f}: agregar el servidor ${MCP_SERVER_NAME}`,
    dry: "Simulación (--dry-run): no se escribió nada.",
    more: (n) => `… y ${n} línea(s) más (usa --dry-run y revisa el archivo para verlas todas)`,
    done: "Listo. Pídele a tu agente: «sigue la ruta de 5 prompts de AGENTS.md para el issue …».",
    service: `¿Prefieren que lo dejemos funcionando en su equipo? Servicio de 2 semanas: ${SERVICE_URL}`,
    yes: /^(s|si|sí|y|yes)$/i,
  },
  en: {
    stacks: (s) => `Stack: ${s.length ? s.join(", ") : "not detected (a block is left for you to fill in)"}`,
    create: "create",
    update: "update ai-sdlc block",
    append: "append ai-sdlc block",
    updateRef: "update the PR check version",
    unchanged: "unchanged",
    ask: (f, a) => `${a} in ${f}? (y/N) `,
    skipped: (f) => `skipped: ${f}`,
    needYes: (n) => `${n} existing file(s) were not touched. Review the diff and run again with --yes to apply it.`,
    askMcp: "Configure the ai-sdlc-prompts MCP server in .mcp.json (Claude Code) and .cursor/mcp.json? (y/N) ",
    mcpBad: (f) => `${f} was not touched: it is not valid JSON`,
    mcpHas: (f) => `${f} already has the ${MCP_SERVER_NAME} server`,
    mcpAdd: (f) => `${f}: add the ${MCP_SERVER_NAME} server`,
    dry: "Dry run (--dry-run): nothing was written.",
    more: (n) => `… and ${n} more line(s)`,
    done: "Done. Ask your agent: \"follow the 5-prompt route in AGENTS.md for issue …\".",
    service: `Want us to set it up for your team? 2-week service: ${SERVICE_URL}`,
    yes: /^(y|yes|s|si|sí)$/i,
  },
};

export const HELP = `Uso: npx ai-sdlc-prompts-mcp init [carpeta] [opciones]

Escribe las reglas de AI-SDLC para Claude Code, Copilot, Cursor y cualquier
agente que lea AGENTS.md, con el perfil del stack detectado y la ruta de 5
prompts. Sin opciones, inicia el servidor MCP como siempre.

Opciones:
  --stack <ids>   Fuerza el stack: ${STACK_IDS.join(", ")} (separados por coma)
  --lang <es|en>  Idioma de las reglas (por omisión: es)
  --yes, -y       Aplica también los cambios a archivos existentes
  --dry-run       Muestra qué haría, sin escribir
  --mcp           Agrega el servidor MCP a .mcp.json y .cursor/mcp.json
  --pr-check      Agrega el revisor de PR (GitHub Action) y su plantilla de PR
  --no-mcp        No preguntes por el servidor MCP
  --help, -h      Esta ayuda
`;

export function parseArgs(argv) {
  const opts = { dir: ".", lang: "es", yes: false, dryRun: false, mcp: null, prCheck: false, stacks: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--yes" || a === "-y") opts.yes = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--mcp") opts.mcp = true;
    else if (a === "--pr-check") opts.prCheck = true;
    else if (a === "--no-mcp") opts.mcp = false;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--lang") opts.lang = argv[++i];
    else if (a === "--stack") {
      opts.stacks = String(argv[++i] || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    } else if (a.startsWith("-")) throw new UsageError(`opción desconocida: ${a}`);
    else opts.dir = a;
  }
  if (!["es", "en"].includes(opts.lang)) throw new UsageError("--lang debe ser es o en");
  const bad = (opts.stacks || []).filter((s) => !STACK_IDS.includes(s));
  if (bad.length) throw new UsageError(`stack desconocido: ${bad.join(", ")}. Usa: ${STACK_IDS.join(", ")}`);
  return opts;
}

function readOrNull(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/** Qué cambiaría init en `root`, sin escribir nada. */
export function planInit({ root, lang, stacks, prCheck = false }) {
  // Si el revisor ya está instalado, su regla se conserva sin repetir la opción.
  const hasPrCheck = prCheck || existsSync(path.join(root, WORKFLOW));
  const block = renderBlock({ lang, stacks, framework: getFramework(), getPrompt, prCheck: hasPrCheck });
  const targets = [
    ["AGENTS.md", block],
    ["CLAUDE.md", renderClaudeBlock({ lang })],
    [path.join(".github", "copilot-instructions.md"), block],
    [path.join(".cursor", "rules", "ai-sdlc.mdc"), null],
  ];
  const plan = targets.map(([rel, text]) => {
    const file = path.join(root, rel);
    const before = readOrNull(file);
    let merged;
    if (text === null) {
      // La regla de Cursor es un archivo propio: frontmatter + bloque.
      const full = renderCursorRule(block);
      merged = before === null ? { action: "create", content: full } : mergeBlock(before, block);
    } else {
      merged = mergeBlock(before, text);
    }
    return { rel, file, before, ...merged };
  });
  if (prCheck) {
    const add = (rel, merge) => {
      const file = path.join(root, rel);
      const before = readOrNull(file);
      plan.push({ rel, file, before, ...merge(before) });
    };
    add(WORKFLOW, (before) => mergeWorkflow(before, lang));
    add(templatePath(root), (before) => mergeBlock(before, renderTemplate({ lang, stacks })));
  }
  return plan;
}

/** Diferencia línea a línea (LCS), suficiente para archivos de reglas. */
export function lineDiff(before, after) {
  const a = (before || "").split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push("- " + a[i++]);
    else out.push("+ " + b[j++]);
  }
  while (i < n) out.push("- " + a[i++]);
  while (j < m) out.push("+ " + b[j++]);
  return out.join("\n");
}

/** Agrega el servidor MCP sin tocar los demás. Devuelve el JSON nuevo o un motivo. */
export function mergeMcpConfig(existing) {
  let cfg = {};
  if (existing !== null && existing.trim() !== "") {
    try {
      cfg = JSON.parse(existing);
    } catch {
      return { error: "invalid" };
    }
    if (typeof cfg !== "object" || cfg === null || Array.isArray(cfg)) return { error: "invalid" };
  }
  const servers = cfg.mcpServers && typeof cfg.mcpServers === "object" ? cfg.mcpServers : {};
  if (servers[MCP_SERVER_NAME]) return { error: "present" };
  return { content: JSON.stringify({ ...cfg, mcpServers: { ...servers, [MCP_SERVER_NAME]: MCP_ENTRY } }, null, 2) + "\n" };
}

const MAX_DIFF_LINES = 40;

export function capLines(text, max, more) {
  const lines = text.split("\n");
  return lines.length <= max ? text : lines.slice(0, max).join("\n") + "\n" + more(lines.length - max);
}

function write(file, content) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content, "utf8");
}

export async function runInit(argv, io = {}) {
  const out = io.out || ((s) => process.stdout.write(s + "\n"));
  const interactive = io.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const ask =
    io.ask ||
    (async (q) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(q);
      } finally {
        rl.close();
      }
    });

  const opts = parseArgs(argv);
  if (opts.help) {
    out(HELP);
    return 0;
  }
  const root = path.resolve(opts.dir);
  if (!existsSync(root)) throw new UsageError(`no existe la carpeta ${root}`);
  const m = MSG[opts.lang];
  const stacks = opts.stacks ?? detectStacks(root);
  out(m.stacks(stacks));

  let pending = 0;
  let changed = false;
  for (const c of planInit({ root, lang: opts.lang, stacks, prCheck: opts.prCheck })) {
    out(`${c.rel}: ${m[c.action]}`);
    if (c.action === "unchanged") continue;
    if (c.action !== "create") out(capLines(lineDiff(c.before, c.content), MAX_DIFF_LINES, m.more));
    if (opts.dryRun) continue;
    let apply = c.action === "create" || opts.yes;
    if (!apply && interactive) apply = m.yes.test((await ask(m.ask(c.rel, m[c.action]))).trim());
    if (apply) {
      write(c.file, c.content);
      changed = true;
    } else {
      pending++;
      out(m.skipped(c.rel));
    }
  }

  let mcp = opts.mcp;
  if (mcp === null) mcp = interactive && !opts.dryRun ? m.yes.test((await ask(m.askMcp)).trim()) : false;
  if (mcp) {
    for (const rel of MCP_FILES) {
      const file = path.join(root, rel);
      const r = mergeMcpConfig(readOrNull(file));
      if (r.error === "invalid") out(m.mcpBad(rel));
      else if (r.error === "present") out(m.mcpHas(rel));
      else {
        out(m.mcpAdd(rel));
        if (!opts.dryRun) write(file, r.content);
      }
    }
  }

  if (opts.dryRun) out(m.dry);
  else if (pending) out(m.needYes(pending));
  else {
    out(m.done);
    // Solo a una persona: si lo corre un agente o CI, la salida queda sin oferta.
    if (changed && interactive) out(m.service);
  }
  return 0;
}

/**
 * Punto de entrada del binario: un error de uso imprime el mensaje y la
 * ayuda por stderr y devuelve 1; cualquier otro error sigue subiendo con su
 * stack trace, porque ese sí es un fallo nuestro.
 */
export async function main(argv, io = {}) {
  const err = io.err || ((s) => process.stderr.write(s + "\n"));
  try {
    return await runInit(argv, io);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    err(`ai-sdlc-prompts-mcp init: ${e.message}\n\n${HELP}`);
    return 1;
  }
}
