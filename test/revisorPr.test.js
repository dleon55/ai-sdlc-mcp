import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkAutonomy, checkRisks, checkTests, checkValidation, isCodeFile, isTestFile, issueRefs } from "../revisor-pr/checks.js";
import { MARKER, renderComment } from "../revisor-pr/comment.js";
import { main } from "../revisor-pr/run.js";
import { ACTION, renderTemplate, templatePath, WORKFLOW } from "../src/init/prCheck.js";
import { runInit } from "../src/init/cli.js";
import { validationCommands } from "../src/init/render.js";

const REPO = "acme/app";
const file = (filename, additions = 5, status = "modified") => ({ filename, additions, status });
const folder = (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "ai-sdlc-pr-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test("distingue pruebas y código en los cuatro stacks", () => {
  for (const f of ["test/a.test.js", "src/x.spec.ts", "src/__tests__/a.tsx", "Api.Tests/UserTests.cs", "src/UserServiceTest.java", "e2e/login.ts", "tests/test_a.py", "a_test.go"]) {
    assert.ok(isTestFile(f) && !isCodeFile(f), f);
  }
  for (const f of ["src/a.js", "Api/UserController.cs", "src/App.tsx", "src/latest.js", "src/contest/a.ts", "src/Attest.cs"]) {
    assert.ok(isCodeFile(f) && !isTestFile(f), f);
  }
  for (const f of ["README.md", "eslint.config.js", "src/a.d.ts", "package.json"]) assert.ok(!isCodeFile(f), f);
});

test("pruebas: falta, cumple o no aplica", () => {
  assert.equal(checkTests([file("src/a.js")]).status, "fail");
  assert.equal(checkTests([file("src/a.js"), file("test/a.test.js")]).status, "pass");
  assert.equal(checkTests([file("README.md")]).status, "na");
  assert.equal(checkTests([file("src/a.js"), file("test/a.test.js", 0, "removed")]).status, "fail");
  assert.equal(checkTests([file("src/a.js"), file("test/a.test.js", 0)]).status, "fail", "solo quita líneas de la prueba");
  assert.equal(checkTests([file("src/b.js", 0, "renamed")]).status, "na");
  assert.equal(checkTests([file("src/a.js"), file("test/datos.json")]).status, "fail", "un dato de prueba no es una prueba");
});

test("issues: formas válidas, sin comentarios ni código", () => {
  const labels = (s) => issueRefs(s, REPO).map((r) => r.label);
  assert.deepEqual(labels("Closes #12 y #12"), ["#12"]);
  assert.deepEqual(labels("https://github.com/acme/app/issues/7"), ["#7"]);
  assert.deepEqual(labels("otra/cosa#3"), ["otra/cosa#3"]);
  assert.deepEqual(labels("<!-- Closes #12 -->\n`#4`\n```\n#5\n```\ncolor &#39; a#6"), []);
});

test("riesgos: exige contenido, no un relleno", () => {
  assert.equal(checkRisks("## Riesgos\nPuede fallar el login; se revierte con el PR.").status, "pass");
  assert.equal(checkRisks("**Riesgos:** cambia la sesión").status, "pass");
  assert.equal(checkRisks("## Riesgos\nNinguno: solo cambia textos").status, "pass");
  for (const b of [null, "", "## Riesgos\n<!-- Qué puede fallar -->\n## Otra\ntexto", "## Riesgos\nN/A", "## Risks\nNone.", "## Riesgos\nTBD"]) {
    assert.equal(checkRisks(b).status, "fail", String(b));
  }
});

test("autonomía: un solo nivel", () => {
  assert.equal(checkAutonomy("## Autonomía\nA2, en rama aislada").status, "pass");
  assert.equal(checkAutonomy("- **Autonomía máxima:** A1").status, "pass");
  assert.equal(checkAutonomy("## Autonomía\nA0 a A3").status, "fail");
  assert.equal(checkAutonomy("Se usó A2").status, "fail");
});

test("validación: casilla marcada o motivo, sin confundir comandos parecidos", () => {
  const v = (body) => checkValidation("## Validación\n" + body, ["npm test", "npm run build"]).missing;
  assert.deepEqual(v("- [x] `npm test`\n- [X] `npm run build`"), []);
  assert.deepEqual(v("- [x] `npm test`\n- [ ] `npm run build` no aplica: no hay build"), []);
  assert.deepEqual(v("- [x] `npm test`\n- [ ] `npm run build` no aplica"), ["npm run build"]);
  assert.deepEqual(v("- [x] `npm test:unit`\n- [x] `npm run build:prod`"), ["npm test", "npm run build"]);
  assert.deepEqual(v("- [ ] `npm test`\nnpm run build"), ["npm test", "npm run build"]);
  assert.equal(checkValidation("## Validación\n- [ ] Pruebas", []).status, "fail");
  assert.equal(checkValidation("## Validación\n- [x] Pruebas", []).status, "pass");
  assert.equal(checkValidation("", []).status, "fail");
});

test("el comentario neutraliza nombres de archivo hostiles", () => {
  const md = renderComment([checkTests([file("src/`@todos`|x\n.js")])], "es");
  assert.match(md, /`src\/\?@todos\?\?x\?\.js`/);
});

for (const lang of ["es", "en"]) {
  test(`init --pr-check (${lang}): la plantilla sin llenar falla y llena cumple`, async (t) => {
    const root = folder(t);
    writeFileSync(path.join(root, "package.json"), JSON.stringify({ dependencies: { express: "4", react: "19" } }));
    const run = (...a) => runInit([root, "--no-mcp", "--lang", lang, ...a], { out: () => {}, interactive: false });
    await run("--pr-check");
    const workflow = readFileSync(path.join(root, WORKFLOW), "utf8");
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    assert.ok(workflow.includes(`uses: ${ACTION}@v${version}\n`));
    assert.ok(workflow.includes("group: ai-sdlc-pr-${{ github.event.pull_request.number }}"));

    const agents = readFileSync(path.join(root, "AGENTS.md"), "utf8");
    const commands = validationCommands(agents);
    assert.deepEqual(commands, ["npm run lint", "npm test", "npx tsc --noEmit", "npm run build"]);
    const body = readFileSync(path.join(root, templatePath(root)), "utf8");
    const statuses = (b) => [checkRisks(b), checkAutonomy(b), checkValidation(b, commands)].map((r) => r.status);
    assert.deepEqual(statuses(body), ["fail", "fail", "fail"]);
    assert.deepEqual(issueRefs(body, REPO), []);
    const filled = body
      .replaceAll("- [ ]", "- [x]")
      .replace(/(## (Riesgos|Risks)\n)/, "$1Cambia la sesión\n")
      .replace(/(## (Autonomía|Autonomy)\n)/, "$1A2\n");
    assert.deepEqual(statuses(filled), ["pass", "pass", "pass"]);

    await run("--yes");
    assert.equal(readFileSync(path.join(root, "AGENTS.md"), "utf8"), agents, "sin la opción conserva la regla de PR");
  });
}

test("init --pr-check respeta el flujo y la plantilla del equipo", async (t) => {
  const root = folder(t);
  mkdirSync(path.join(root, ".github", "workflows"), { recursive: true });
  writeFileSync(path.join(root, WORKFLOW), `# nuestro\n      - uses: ${ACTION}@v1.0.0 # fijo\n          mode: enforce\n`);
  writeFileSync(path.join(root, ".github", "PULL_REQUEST_TEMPLATE.md"), "## Nuestro\n");
  await runInit([root, "--no-mcp", "--pr-check", "--yes"], { out: () => {}, interactive: false });
  const workflow = readFileSync(path.join(root, WORKFLOW), "utf8");
  assert.match(workflow, /^# nuestro/);
  assert.match(workflow, /mode: enforce/);
  assert.doesNotMatch(workflow, /v1\.0\.0/);
  const template = readFileSync(path.join(root, ".github", "PULL_REQUEST_TEMPLATE.md"), "utf8");
  assert.ok(template.startsWith("## Nuestro\n") && template.includes("## Riesgos"));
});

test("sin stack, la plantilla deja una casilla genérica", () => {
  assert.match(renderTemplate({ lang: "es", stacks: [] }), /- \[ \] Pruebas del cambio/);
});

// --- Contra un servidor que imita la API de GitHub ---

const AGENTS = "<!-- ai-sdlc:start -->\n- Antes de declarar éxito, corre: `npm test`.\n<!-- ai-sdlc:end -->";
const GOOD = "Closes #12\n\n## Riesgos\nCambia la sesión\n\n## Autonomía\nA2\n\n## Validación\n- [x] `npm test`\n";

async function github(t, state) {
  const writes = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const url = new URL(req.url, "http://x");
    const send = (status, data) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const page = (items) => {
      const p = Number(url.searchParams.get("page"));
      send(200, items.slice((p - 1) * 100, p * 100));
    };
    const route = url.pathname.replace(`/repos/${REPO}`, "");
    if (req.method !== "GET") {
      if (state.readOnly) return send(403, {});
      const { body } = JSON.parse(raw);
      writes.push({ method: req.method, route, body });
      if (req.method === "POST") state.comments.push({ id: 99, user: { type: "Bot" }, body });
      else state.comments.find((c) => route.endsWith(`/${c.id}`)).body = body;
      return send(200, {});
    }
    if (route === "/pulls/5") return send(200, { number: 5, title: "Cambio", body: state.body, user: { login: state.author || "ana" }, base: { sha: "base1" } });
    if (route === "/pulls/5/files") return page(state.files);
    if (route === "/issues/5/comments") return page(state.comments);
    if (route === "/issues/12") return send(200, { number: 12 });
    if (route === "/issues/13") return send(200, { number: 13, pull_request: {} });
    if (route === "/contents/AGENTS.md" && url.searchParams.get("ref") === "base1" && state.agents) {
      return send(200, { content: Buffer.from(state.agents).toString("base64") });
    }
    return send(state.failWith || 404, {});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const dir = folder(t);
  writeFileSync(path.join(dir, "event.json"), JSON.stringify(state.event || { pull_request: { number: 5 } }));
  const run = async (inputs = {}) => {
    const lines = [];
    const code = await main(
      {
        INPUT_TOKEN: "prueba",
        GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
        GITHUB_REPOSITORY: REPO,
        GITHUB_EVENT_PATH: path.join(dir, "event.json"),
        GITHUB_STEP_SUMMARY: path.join(dir, "summary.md"),
        GITHUB_OUTPUT: path.join(dir, "output"),
        ...inputs,
      },
      { out: (s) => lines.push(s) },
    );
    return { code, log: lines.join("\n") };
  };
  return { run, writes, dir };
}

const base = (over = {}) => ({ body: GOOD, agents: AGENTS, comments: [], files: [file("src/a.js"), file("test/a.test.js")], ...over });

test("PR completo: comenta que cumple y no repite el comentario", async (t) => {
  const gh = await github(t, base());
  assert.equal((await gh.run({ INPUT_MODE: "enforce" })).code, 0);
  await gh.run();
  assert.equal(gh.writes.length, 1);
  assert.match(gh.writes[0].body, /el PR cumple el contrato/);
  assert.match(readFileSync(path.join(gh.dir, "output"), "utf8"), /^result=pass$/m);
});

test("PR sin pruebas: comenta lo que falta; warn sale 0 y enforce sale 1", async (t) => {
  const state = base({ files: [file("src/a.js")] });
  const gh = await github(t, state);
  assert.equal((await gh.run()).code, 0);
  assert.equal((await gh.run({ INPUT_MODE: "enforce" })).code, 1);
  assert.match(gh.writes[0].body, /falta 1 punto[\s\S]*❌ Falta \| Pruebas \| .*`src\/a\.js`/);
  state.files.push(file("test/a.test.js"));
  await gh.run();
  assert.deepEqual(gh.writes.map((w) => w.method), ["POST", "PATCH"]);
  assert.match(gh.writes[1].body, /cumple el contrato/);
});

test("no edita un comentario ajeno que copió la marca", async (t) => {
  const gh = await github(t, base({ comments: [{ id: 1, user: { type: "User" }, body: MARKER }] }));
  await gh.run();
  assert.equal(gh.writes[0].method, "POST");
});

test("lee todas las páginas de archivos", async (t) => {
  const files = [...Array.from({ length: 100 }, (_, i) => file(`src/a${i}.js`)), file("test/a.test.js")];
  const gh = await github(t, base({ files }));
  await gh.run();
  assert.match(gh.writes[0].body, /✅ Cumple \| Pruebas/);
});

test("un PR o un número inexistente no cuentan como issue", async (t) => {
  for (const n of [13, 404]) {
    const gh = await github(t, base({ body: GOOD.replace("#12", `#${n}`) }));
    await gh.run();
    assert.match(gh.writes[0].body, new RegExp(`❌ Falta \\| Issue enlazado \\| #${n} no es un issue`));
  }
});

test("un issue de otro repositorio se acepta sin comprobar", async (t) => {
  const gh = await github(t, base({ body: GOOD.replace("#12", "otra/cosa#3") }));
  await gh.run();
  assert.match(gh.writes[0].body, /✅ Cumple \| Issue enlazado \| otra\/cosa#3, sin comprobar/);
});

test("commands sustituye a AGENTS.md, que puede no existir", async (t) => {
  const gh = await github(t, base({ agents: null }));
  await gh.run({ INPUT_COMMANDS: "npm test\nmake e2e" });
  assert.match(gh.writes[0].body, /Sin marcar en «## Validación»: `make e2e`/);
  await gh.run();
  assert.match(gh.writes[1].body, /✅ Cumple \| Validación/);
});

test("sin permiso para comentar deja el resumen y no falla", async (t) => {
  const gh = await github(t, base({ readOnly: true }));
  const { code, log } = await gh.run();
  assert.equal(code, 0);
  assert.match(log, /::warning::/);
  assert.match(readFileSync(path.join(gh.dir, "summary.md"), "utf8"), /cumple el contrato/);
});

test("omite dependabot pero no a los agentes de IA", async (t) => {
  const skipped = await github(t, base({ author: "dependabot[bot]" }));
  assert.equal((await skipped.run()).code, 0);
  assert.equal(skipped.writes.length, 0);
  const agent = await github(t, base({ author: "copilot-swe-agent[bot]" }));
  await agent.run();
  assert.equal(agent.writes.length, 1);
});

test("un error de la API o de configuración falla con mensaje, no aprueba", async (t) => {
  const down = await github(t, base({ agents: null, failWith: 500 }));
  const r = await down.run();
  assert.equal(r.code, 1);
  assert.match(r.log, /::error::GitHub API 500/);
  assert.equal(down.writes.length, 0);
  assert.match((await down.run({ INPUT_MODE: "otro" })).log, /::error::mode debe ser/);
  const push = await github(t, base({ event: {} }));
  assert.equal((await push.run()).code, 1);
});
