import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { detectStacks } from "../src/init/detectStack.js";
import { END, START, mergeBlock } from "../src/init/render.js";
import { capLines, lineDiff, main, mergeMcpConfig, parseArgs, runInit, MCP_SERVER_NAME } from "../src/init/cli.js";

const created = [];

function repo(files) {
  const root = mkdtempSync(path.join(tmpdir(), "ai-sdlc-init-"));
  created.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
}

const pkg = (deps) => JSON.stringify({ name: "x", dependencies: deps });
const read = (root, rel) => readFileSync(path.join(root, rel), "utf8");

async function init(root, args = [], { interactive = false, answers = [] } = {}) {
  const lines = [];
  const code = await runInit([root, "--no-mcp", ...args], {
    out: (s) => lines.push(s),
    interactive,
    ask: async () => answers.shift() ?? "n",
  });
  return { code, output: lines.join("\n") };
}

test("detecta .NET, Node + Express, React y Angular", () => {
  assert.deepEqual(detectStacks(repo({ "src/Api/Api.csproj": "<Project/>" })), ["dotnet"]);
  assert.deepEqual(detectStacks(repo({ "package.json": pkg({ express: "^4" }) })), ["node"]);
  assert.deepEqual(detectStacks(repo({ "package.json": pkg({ react: "^19" }) })), ["react"]);
  assert.deepEqual(detectStacks(repo({ "package.json": pkg({ "@angular/core": "^20", rxjs: "^7" }) })), ["angular"]);
});

test("detecta front y back juntos y omite node_modules", () => {
  const root = repo({
    "backend/Api.sln": "",
    "frontend/package.json": pkg({ "@angular/core": "^20" }),
    "node_modules/react/package.json": pkg({ react: "^19" }),
  });
  assert.deepEqual(detectStacks(root), ["dotnet", "angular"]);
});

test("sin stack conocido no falla y deja el bloque para llenarlo", async () => {
  const root = repo({ "main.py": "print(1)" });
  await init(root);
  assert.match(read(root, "AGENTS.md"), /No se detectó un stack conocido/);
});

for (const [stack, files, expected] of [
  ["dotnet", { "App.csproj": "<Project/>" }, "dotnet test"],
  ["node", { "package.json": pkg({ express: "^4" }) }, "npx tsc --noEmit"],
  ["react", { "package.json": pkg({ react: "^19" }) }, "dangerouslySetInnerHTML"],
  ["angular", { "package.json": pkg({ "@angular/core": "^20" }) }, "ng test --watch=false"],
]) {
  test(`init en un repo ${stack} escribe los 4 archivos con su perfil y la ruta`, async () => {
    const root = repo(files);
    const { code } = await init(root);
    assert.equal(code, 0);
    const agents = read(root, "AGENTS.md");
    assert.ok(agents.startsWith(START) && agents.trimEnd().endsWith(END));
    assert.ok(agents.includes(expected), `falta ${expected}`);
    for (const id of [
      "02-01-analisis-issue",
      "05-01-plan-implementacion",
      "06-01-implementacion-multiagente",
      "07-07-implementacion-pruebas-unitarias",
      "08-01-revision-completa-pr",
    ]) {
      assert.ok(agents.includes(id), `falta el paso ${id}`);
    }
    assert.match(agents, /Marco de operación/);
    assert.equal(read(root, ".github/copilot-instructions.md"), agents);
    assert.match(read(root, "CLAUDE.md"), /@AGENTS\.md/);
    const cursor = read(root, ".cursor/rules/ai-sdlc.mdc");
    assert.ok(cursor.startsWith("---\ndescription: AI-SDLC\nalwaysApply: true\n---\n"));
    assert.ok(cursor.includes(agents));
  });
}

test("--lang en escribe las reglas en inglés", async () => {
  const root = repo({ "package.json": pkg({ react: "^19" }) });
  await init(root, ["--lang", "en"]);
  const agents = read(root, "AGENTS.md");
  assert.match(agents, /5-prompt route per change/);
  assert.match(agents, /A0, analyze only/);
});

test("--stack fuerza el perfil aunque no se detecte", async () => {
  const root = repo({});
  await init(root, ["--stack", "dotnet,react"]);
  const agents = read(root, "AGENTS.md");
  assert.match(agents, /### \.NET/);
  assert.match(agents, /### React/);
});

test("no toca un AGENTS.md existente sin --yes y muestra la diferencia", async () => {
  const mine = "# Reglas del equipo\n\nNo usar any.\n";
  const root = repo({ "AGENTS.md": mine, "package.json": pkg({ express: "^4" }) });
  const { output } = await init(root);
  assert.equal(read(root, "AGENTS.md"), mine);
  assert.match(output, /AGENTS\.md: agregar bloque ai-sdlc al final/);
  assert.match(output, /\+ <!-- ai-sdlc:start -->/);
  assert.match(output, /omitido: AGENTS\.md/);
  assert.match(output, /--yes/);
  // Los archivos que no existían sí se crean.
  assert.ok(existsSync(path.join(root, "CLAUDE.md")));
});

test("en modo interactivo pregunta y respeta la respuesta", async () => {
  const mine = "# Reglas del equipo\n";
  const root = repo({ "AGENTS.md": mine, "CLAUDE.md": "Usa pnpm.\n" });
  await init(root, [], { interactive: true, answers: ["n", "s"] });
  assert.equal(read(root, "AGENTS.md"), mine);
  assert.ok(read(root, "CLAUDE.md").startsWith("Usa pnpm.\n\n" + START));
});

test("con --yes agrega el bloque al final y conserva lo del equipo", async () => {
  const mine = "# Reglas del equipo\n\nNo usar any.\n";
  const root = repo({ "AGENTS.md": mine });
  await init(root, ["--yes"]);
  const agents = read(root, "AGENTS.md");
  assert.ok(agents.startsWith(mine + "\n" + START));
});

test("correrlo dos veces no cambia nada y actualiza solo entre las marcas", async () => {
  const root = repo({ "package.json": pkg({ express: "^4" }) });
  await init(root, ["--yes"]);
  writeFileSync(path.join(root, "AGENTS.md"), "Arriba\n\n" + read(root, "AGENTS.md") + "\nAbajo\n");
  const before = read(root, "AGENTS.md");
  const { output } = await init(root, ["--yes"]);
  assert.match(output, /AGENTS\.md: sin cambios/);
  assert.equal(read(root, "AGENTS.md"), before);

  await init(root, ["--yes", "--stack", "react"]);
  const after = read(root, "AGENTS.md");
  assert.ok(after.startsWith("Arriba\n\n" + START));
  assert.ok(after.endsWith(END + "\n\nAbajo\n"));
  assert.match(after, /### React/);
  assert.doesNotMatch(after, /Node \+ Express/);
});

test("--dry-run no escribe nada", async () => {
  const root = repo({ "package.json": pkg({ express: "^4" }) });
  const { output } = await init(root, ["--dry-run"]);
  assert.match(output, /Simulación/);
  assert.ok(!existsSync(path.join(root, "AGENTS.md")));
});

test("respeta los fines de línea CRLF del archivo existente", () => {
  const { content } = mergeBlock("a\r\nb\r\n", START + "\nx\n" + END + "\n");
  assert.equal(content, "a\r\nb\r\n\r\n" + START + "\r\nx\r\n" + END + "\r\n");
});

test("--mcp agrega el servidor sin borrar los demás", async () => {
  const root = repo({ ".mcp.json": JSON.stringify({ mcpServers: { otro: { command: "x" } } }) });
  const lines = [];
  await runInit([root, "--mcp"], { out: (s) => lines.push(s), interactive: false });
  const cfg = JSON.parse(read(root, ".mcp.json"));
  assert.deepEqual(Object.keys(cfg.mcpServers).sort(), ["ai-sdlc-prompts", "otro"]);
  assert.deepEqual(cfg.mcpServers[MCP_SERVER_NAME], { command: "npx", args: ["-y", "ai-sdlc-prompts-mcp"] });
  assert.ok(JSON.parse(read(root, ".cursor/mcp.json")).mcpServers[MCP_SERVER_NAME]);
});

test("sin --mcp y sin terminal no toca la configuración MCP", async () => {
  const root = repo({});
  await runInit([root], { out: () => {}, interactive: false });
  assert.ok(!existsSync(path.join(root, ".mcp.json")));
});

test("mergeMcpConfig no toca JSON inválido ni duplica el servidor", () => {
  assert.equal(mergeMcpConfig("{no es json").error, "invalid");
  assert.equal(mergeMcpConfig("[]").error, "invalid");
  const once = mergeMcpConfig(null).content;
  assert.equal(mergeMcpConfig(once).error, "present");
});

test("parseArgs rechaza opciones y stacks desconocidos", () => {
  assert.throws(() => parseArgs(["--forzar"]), /opción desconocida/);
  assert.throws(() => parseArgs(["--stack", "cobol"]), /stack desconocido/);
  assert.throws(() => parseArgs(["--lang", "fr"]), /--lang/);
  assert.deepEqual(parseArgs(["repo", "-y", "--stack", "React"]).stacks, ["react"]);
});

test("lineDiff marca solo lo que cambia", () => {
  assert.equal(lineDiff("a\nb\nc", "a\nx\nc"), "- b\n+ x");
});

test("capLines recorta diferencias largas", () => {
  assert.equal(capLines("a\nb\nc", 2, (n) => `+${n}`), "a\nb\n+1");
  assert.equal(capLines("a", 2, () => "x"), "a");
});

for (const [args, expected] of [
  [["--forzar"], /opción desconocida: --forzar/],
  [["--lang", "fr"], /--lang debe ser es o en/],
  [["--stack", "cobol"], /stack desconocido: cobol/],
  [[path.join(tmpdir(), "no-existe-ai-sdlc-" + Date.now())], /no existe la carpeta/],
]) {
  test(`un error de uso (${args[0]}) imprime mensaje y ayuda, sin stack trace, y sale con 1`, async () => {
    const errors = [];
    const code = await main(args, { out: () => {}, err: (s) => errors.push(s), interactive: false });
    assert.equal(code, 1);
    const text = errors.join("\n");
    assert.match(text, expected);
    assert.match(text, /Uso: npx ai-sdlc-prompts-mcp init/);
    assert.doesNotMatch(text, /\bat .+:\d+:\d+/);
  });
}

test("main deja pasar los errores que no son de uso", async () => {
  await assert.rejects(
    main([repo({})], { out: () => { throw new Error("fallo interno"); }, err: () => {} }),
    /fallo interno/,
  );
});

test("--help imprime la ayuda", async () => {
  const lines = [];
  await runInit(["--help"], { out: (s) => lines.push(s) });
  assert.match(lines.join("\n"), /Uso: npx ai-sdlc-prompts-mcp init/);
});

test.after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

test("la oferta del servicio sale una vez, solo a una persona y solo si se escribió algo", async () => {
  const files = { "package.json": pkg({ express: "^4" }) };
  const offers = (r) => r.output.split("\n").filter((l) => l.includes("/equipos.html")).length;
  const root = repo(files);
  assert.equal(offers(await init(root, ["--dry-run"], { interactive: true })), 0);
  assert.equal(offers(await init(root, [], { interactive: true })), 1);
  assert.equal(offers(await init(root, [], { interactive: true })), 0, "sin cambios");
  assert.equal(offers(await init(repo(files))), 0, "sin terminal: agente o CI");
  const en = await init(repo(files), ["--lang", "en"], { interactive: true });
  assert.match(en.output, /2-week service: https:/);
  assert.doesNotMatch(read(root, "AGENTS.md"), /equipos\.html/);
});
