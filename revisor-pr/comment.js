// Texto del comentario que deja el revisor en el PR.

export const MARKER = "<!-- ai-sdlc:revisor-pr -->";
const SITE = "https://prompts.lionsystems.com.mx/equipos.html?utm_source=github&utm_medium=action&utm_campaign=revisor-pr";
const MAX_LIST = 5;

const T = {
  es: {
    title: (n) => (n ? `AI-SDLC: ${n === 1 ? "falta 1 punto" : `faltan ${n} puntos`} del contrato de operación` : "AI-SDLC: el PR cumple el contrato de operación"),
    head: "| | Punto | Detalle |",
    status: { pass: "✅ Cumple", fail: "❌ Falta", na: "➖ No aplica" },
    names: { tests: "Pruebas", issue: "Issue enlazado", risks: "Riesgos", autonomy: "Autonomía", validation: "Validación" },
    more: (n) => ` y ${n} más`,
    tests: {
      pass: (r, l) => `Pruebas cambiadas: ${l(r.tests)}`,
      fail: (r, l) => `Cambia código sin agregar ni ampliar pruebas: ${l(r.code)}`,
      na: () => "No cambia código",
    },
    issue: {
      pass: (r) => `${r.labels.join(", ")}. Si el alcance coincide lo decide quien revisa`,
      unverified: (r) => `${r.labels.join(", ")}, sin comprobar que exista. Si el alcance coincide lo decide quien revisa`,
      fail: (r) => (r.labels.length ? `${r.labels.join(", ")} no es un issue de este repositorio` : "Enlaza el issue en la descripción, por ejemplo «Closes #12»"),
    },
    risks: { pass: () => "Declarados en la descripción", fail: () => "Llena «## Riesgos». Si no hay, di por qué: «Ninguno: solo cambia textos»" },
    autonomy: {
      pass: (r) => `Declarada: ${r.levels[0]}`,
      fail: (r) => (r.levels.length ? `Declara un solo nivel; hay ${r.levels.join(", ")}` : "Llena «## Autonomía» con A0, A1, A2 o A3"),
    },
    validation: {
      pass: (r) => (r.commands.length ? "El autor declara que corrió todos los comandos" : "Declarada en la descripción"),
      fail: (r, l) => (r.missing.length ? `Sin marcar en «## Validación»: ${l(r.missing, Infinity)}. Marca la casilla o escribe «no aplica: motivo»` : "Llena «## Validación» con lo que se corrió y marca sus casillas"),
    },
    foot: `Reglas fijas, sin modelo de IA. Riesgos, autonomía y validación son lo que declara el autor; este revisor no corre los comandos. [AI-SDLC para equipos](${SITE})`,
  },
  en: {
    title: (n) => (n ? `AI-SDLC: ${n} operating contract ${n === 1 ? "item is" : "items are"} missing` : "AI-SDLC: this PR meets the operating contract"),
    head: "| | Item | Detail |",
    status: { pass: "✅ Met", fail: "❌ Missing", na: "➖ Not applicable" },
    names: { tests: "Tests", issue: "Linked issue", risks: "Risks", autonomy: "Autonomy", validation: "Validation" },
    more: (n) => ` and ${n} more`,
    tests: {
      pass: (r, l) => `Tests changed: ${l(r.tests)}`,
      fail: (r, l) => `Changes code without adding or extending tests: ${l(r.code)}`,
      na: () => "No code changes",
    },
    issue: {
      pass: (r) => `${r.labels.join(", ")}. Whether the scope matches is up to the reviewer`,
      unverified: (r) => `${r.labels.join(", ")}, not checked for existence. Whether the scope matches is up to the reviewer`,
      fail: (r) => (r.labels.length ? `${r.labels.join(", ")} is not an issue in this repository` : "Link the issue in the description, for example \"Closes #12\""),
    },
    risks: { pass: () => "Declared in the description", fail: () => "Fill in \"## Risks\". If there are none, say why: \"None: only changes copy\"" },
    autonomy: {
      pass: (r) => `Declared: ${r.levels[0]}`,
      fail: (r) => (r.levels.length ? `Declare a single level; found ${r.levels.join(", ")}` : "Fill in \"## Autonomy\" with A0, A1, A2 or A3"),
    },
    validation: {
      pass: (r) => (r.commands.length ? "The author declares every command was run" : "Declared in the description"),
      fail: (r, l) => (r.missing.length ? `Not checked in "## Validation": ${l(r.missing, Infinity)}. Check the box or write "not applicable: reason"` : "Fill in \"## Validation\" with what was run and check its boxes"),
    },
    foot: `Fixed rules, no AI model. Risks, autonomy and validation are what the author declares; this check does not run the commands. [AI-SDLC for teams](${SITE})`,
  },
};

// Los nombres de archivo los elige quien abre el PR: sin esto podrían cerrar
// el código, romper la tabla o mencionar a alguien.
const code = (s) => "`" + s.replace(/[`|\r\n]/g, "?") + "`";

export function renderComment(results, lang) {
  const t = T[lang];
  const list = (names, max = MAX_LIST) =>
    names.slice(0, max).map(code).join(", ") + (names.length > max ? t.more(names.length - max) : "");
  const failed = results.filter((r) => r.status === "fail").length;
  const rows = results.map((r) => {
    const text = (r.unverified && t[r.id].unverified) || t[r.id][r.status];
    return `| ${t.status[r.status]} | ${t.names[r.id]} | ${text(r, list)} |`;
  });
  return [MARKER, `### ${t.title(failed)}`, "", t.head, "|---|---|---|", ...rows, "", `<sub>${t.foot}</sub>`, ""].join("\n");
}
