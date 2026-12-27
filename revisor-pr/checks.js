// Reglas del revisor de PR. Son funciones puras: reciben el cuerpo del PR y la
// lista de archivos, y devuelven un estado por regla. No llaman a la red.
//
// Estados: pass, fail o na (la regla no aplica a este PR).

const CODE = /\.(cs|fs|vb|razor|cshtml|js|jsx|mjs|cjs|ts|tsx|mts|cts|vue|svelte|py|rb|php|go|rs|java|kt|kts|scala|swift|dart|c|cc|cpp|h|hpp|sql|sh|ps1)$/i;
const NOT_CODE = /(\.d\.ts|\.min\.js|\.config\.[cm]?[jt]s|\.designer\.cs|\.g\.cs)$/i;
const TEST_DIR = /(^|\/)(tests?|__tests__|specs?|e2e|cypress|[^/]+[._-]tests?|[^/]+Tests)\//;
const TEST_FILE = /(\.(test|spec|cy)\.[^/]+|(^|\/)test_[^/]+\.py|_test\.(go|py|rb|dart)|_spec\.rb|[a-z0-9]Tests?\.(cs|fs|vb|java|kt|php|swift))$/;

export const isTestFile = (name) => TEST_DIR.test(name) || TEST_FILE.test(name);
export const isCodeFile = (name) => CODE.test(name) && !NOT_CODE.test(name) && !isTestFile(name);

/**
 * Código cambiado sin pruebas. Solo cuentan archivos con líneas agregadas:
 * borrar una prueba no es probar, y mover un archivo no cambia comportamiento.
 */
export function checkTests(files) {
  const touched = files.filter((f) => f.status !== "removed" && f.additions > 0);
  const code = touched.filter((f) => isCodeFile(f.filename)).map((f) => f.filename);
  const tests = touched.filter((f) => CODE.test(f.filename) && isTestFile(f.filename)).map((f) => f.filename);
  if (code.length === 0) return { id: "tests", status: "na", code, tests };
  return { id: "tests", status: tests.length ? "pass" : "fail", code, tests };
}

const stripComments = (s) => s.replace(/<!--[\s\S]*?(-->|$)/g, "");
const stripCode = (s) => s.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Issues mencionados en el PR, sin repetir. `repo` es owner/nombre. */
export function issueRefs(text, repo) {
  const clean = stripCode(stripComments(text || ""));
  const refs = new Map();
  const add = (r, n) => {
    const own = !r || r.toLowerCase() === repo.toLowerCase();
    const key = `${own ? "" : r}#${n}`;
    refs.set(key, { repo: own ? repo : r, number: Number(n), external: !own, label: key });
  };
  for (const m of clean.matchAll(/https:\/\/[^\s/]+\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)/g)) add(m[1], m[2]);
  for (const m of clean.matchAll(/(?<![\w/#&.-])([\w.-]+\/[\w.-]+)?#(\d+)\b/g)) add(m[1], m[2]);
  return [...refs.values()];
}

/** Contenido de una sección («## Riesgos») o de una línea («**Riesgos:** …»). */
export function field(body, name) {
  const lines = stripComments(body || "").split(/\r?\n/);
  const found = [];
  let level = 0;
  let seen = false;
  for (const line of lines) {
    const h = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      if (level && h[1].length > level) continue;
      level = name.test(fold(h[2])) ? h[1].length : 0;
      if (level) seen = true;
      continue;
    }
    if (level) {
      found.push(line);
      continue;
    }
    const inline = /^[\s>*_-]*([^:\n]{1,60}):[*_]*\s*(.*)$/.exec(line);
    if (inline && name.test(fold(inline[1]))) {
      seen = true;
      found.push(inline[2]);
    }
  }
  return seen ? found.join("\n").trim() : null;
}

const RISKS = /^[^a-z]*(riesgo|risk)/;
const AUTONOMY = /^[^a-z]*(nivel de autonomia|autonomia|autonomy|level of autonomy)/;
const VALIDATION = /^[^a-z]*(validacion|validation)/;
const EMPTY = /^(tbd|todo|pendiente|pending|por definir|n\/?a|no aplica|not applicable|ningun[oa]?|sin riesgos?|no risks?|none|no)?$/;

const isBlank = (s) => s === null || EMPTY.test(fold(s).replace(/[^a-z0-9/ ]/g, " ").replace(/\s+/g, " ").trim());

export function checkRisks(body) {
  return { id: "risks", status: isBlank(field(body, RISKS)) ? "fail" : "pass" };
}

export function checkAutonomy(body) {
  const levels = [...new Set((field(body, AUTONOMY) || "").match(/\bA[0-3]\b/g) || [])];
  return { id: "autonomy", status: levels.length === 1 ? "pass" : "fail", levels };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOT_APPLICABLE = /\b(no aplica|n\/a|not applicable)\b\W*[a-z0-9]{2,}/;

/**
 * Cada comando debe estar en una casilla marcada, o con «no aplica: motivo».
 * Es lo que declara el autor: el revisor no corre los comandos.
 */
export function checkValidation(body, commands) {
  const text = field(body, VALIDATION);
  const lines = (text || "").split("\n").map((l) => l.replace(/\s+/g, " "));
  const checked = (l) => /^\s*[-*+] \[x\]/i.test(l);
  if (commands.length === 0) {
    const items = lines.filter((l) => /^\s*[-*+] \[[ x]\]/i.test(l));
    const ok = items.length ? items.every(checked) : !isBlank(text);
    return { id: "validation", status: ok ? "pass" : "fail", missing: [], commands };
  }
  const missing = commands.filter((c) => {
    const re = new RegExp(`(?<![\\w:./-])${escapeRe(c.replace(/\s+/g, " "))}(?![\\w:./-])`);
    return !lines.some((l) => re.test(l) && (checked(l) || NOT_APPLICABLE.test(fold(l.replace(re, "")))));
  });
  return { id: "validation", status: missing.length ? "fail" : "pass", missing, commands };
}
