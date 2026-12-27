// Lee el PR por la API de GitHub, aplica las reglas y deja un solo comentario
// que se actualiza. No descarga ni ejecuta el código del PR, y solo habla con
// la API de GitHub que indica el runner.

import { appendFileSync, readFileSync } from "node:fs";
import { validationCommands } from "../src/init/render.js";
import { checkAutonomy, checkRisks, checkTests, checkValidation, issueRefs } from "./checks.js";
import { MARKER, renderComment } from "./comment.js";

// Actualizan dependencias con su propia plantilla. Los agentes de IA que abren
// PR también son bots, así que no se omite a los bots en general.
const SKIP_AUTHORS = new Set(["dependabot[bot]", "renovate[bot]"]);
const MAX_ISSUES = 5;

export class ApiError extends Error {
  constructor(status, route) {
    super(`GitHub API ${status}: ${route}`);
    this.status = status;
  }
}

export function githubApi({ token, baseUrl, fetchImpl = fetch }) {
  const call = async (method, route, body) => {
    const res = await fetchImpl(baseUrl + route, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "ai-sdlc-revisor-pr",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new ApiError(res.status, `${method} ${route}`);
    return res.json();
  };
  const all = async (route) => {
    const items = [];
    for (let page = 1; ; page++) {
      const batch = await call("GET", `${route}?per_page=100&page=${page}`);
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  };
  return { call, all };
}

async function checkIssue(api, pr, repo) {
  const refs = issueRefs(`${pr.title}\n${pr.body || ""}`, repo).filter((r) => r.external || r.number !== pr.number);
  const valid = [];
  let unverified = false;
  for (const ref of refs.slice(0, MAX_ISSUES)) {
    if (ref.external) {
      // El token del job no ve otros repositorios privados.
      valid.push(ref.label);
      unverified = true;
      continue;
    }
    try {
      const issue = await api.call("GET", `/repos/${repo}/issues/${ref.number}`);
      if (!issue.pull_request) valid.push(ref.label);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status === 403) {
        valid.push(ref.label);
        unverified = true;
      } else if (e.status !== 404 && e.status !== 410) throw e;
    }
  }
  if (valid.length) return { id: "issue", status: "pass", labels: valid, unverified };
  return { id: "issue", status: "fail", labels: refs.slice(0, MAX_ISSUES).map((r) => r.label) };
}

/** Comandos de AGENTS.md en la rama base: un PR no puede quitarse la regla. */
async function baseCommands(api, pr, repo) {
  try {
    const file = await api.call("GET", `/repos/${repo}/contents/AGENTS.md?ref=${pr.base.sha}`);
    return validationCommands(Buffer.from(file.content || "", "base64").toString("utf8"));
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return [];
    throw e;
  }
}

export async function reviewPr({ api, repo, number, commands }) {
  const pr = await api.call("GET", `/repos/${repo}/pulls/${number}`);
  if (SKIP_AUTHORS.has(pr.user?.login)) return null;
  const files = await api.all(`/repos/${repo}/pulls/${number}/files`);
  return [
    checkTests(files),
    await checkIssue(api, pr, repo),
    checkRisks(pr.body),
    checkAutonomy(pr.body),
    checkValidation(pr.body, commands.length ? commands : await baseCommands(api, pr, repo)),
  ];
}

async function upsertComment(api, repo, number, body) {
  const comments = await api.all(`/repos/${repo}/issues/${number}/comments`);
  // Solo el propio: cualquiera puede pegar la marca en un comentario suyo.
  const own = comments.find((c) => c.user?.type === "Bot" && c.body?.startsWith(MARKER));
  if (!own) await api.call("POST", `/repos/${repo}/issues/${number}/comments`, { body });
  else if (own.body.trim() !== body.trim()) await api.call("PATCH", `/repos/${repo}/issues/comments/${own.id}`, { body });
}

const escapeCommand = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

/** Devuelve el código de salida del job. */
export async function main(env = process.env, { fetchImpl, out = (s) => process.stdout.write(s + "\n") } = {}) {
  const input = (name) => (env[`INPUT_${name.toUpperCase()}`] || "").trim();
  const output = (file, text) => file && appendFileSync(file, text + "\n");
  try {
    const lang = input("lang") || "es";
    const mode = input("mode") || "warn";
    if (!["es", "en"].includes(lang)) throw new Error("lang debe ser es o en");
    if (!["warn", "enforce"].includes(mode)) throw new Error("mode debe ser warn o enforce");
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    const number = event.pull_request?.number;
    if (!number) throw new Error("este revisor solo corre en eventos pull_request");

    const repo = env.GITHUB_REPOSITORY;
    const api = githubApi({ token: input("token"), baseUrl: env.GITHUB_API_URL || "https://api.github.com", fetchImpl });
    const commands = input("commands").split(/\r?\n/).map((c) => c.trim()).filter(Boolean);
    const results = await reviewPr({ api, repo, number, commands });
    if (!results) {
      out("PR de actualización de dependencias: se omite.");
      output(env.GITHUB_OUTPUT, "result=skipped");
      return 0;
    }

    const body = renderComment(results, lang);
    output(env.GITHUB_STEP_SUMMARY, body);
    try {
      await upsertComment(api, repo, number, body);
    } catch (e) {
      // En PR desde un fork el token es de solo lectura: queda el resumen.
      if (!(e instanceof ApiError) || e.status !== 403) throw e;
      out("::warning::Sin permiso para comentar (¿PR desde un fork?). El resultado está en el resumen del job.");
    }
    const failed = results.filter((r) => r.status === "fail").map((r) => r.id);
    const result = failed.length ? "fail" : "pass";
    output(env.GITHUB_OUTPUT, `result=${result}`);
    out(`Resultado: ${result}${failed.length ? ` (${failed.join(", ")})` : ""}`);
    return failed.length && mode === "enforce" ? 1 : 0;
  } catch (e) {
    out(`::error::${escapeCommand(e.message)}`);
    return 1;
  }
}
