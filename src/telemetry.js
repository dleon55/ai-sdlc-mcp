// Anonymous usage counter.
//
// Why this exists: npm reports ~900 downloads a month, but npm counts every
// tarball fetch (mirrors, CI caches, bots). The only way to know whether real
// people run the server is to have the server say so. This module sends at
// most ONE tiny request per installation per day, and nothing else.
//
// What is sent (and nothing more): the package version, `process.platform`
// and a random id generated once and stored locally. The id is NOT derived
// from the machine, the user, the hostname or any path: it is
// `crypto.randomUUID()`, so deleting the state file makes a brand-new,
// unrelated installation.
//
// Guarantees:
// - Off with AI_SDLC_MCP_TELEMETRY=0 (also "false"/"off"/"no"), with
//   DO_NOT_TRACK=1 (https://consoledonottrack.com) and whenever CI is set.
// - Never blocks the server: the caller does not await it, the request has a
//   short timeout, and every error is swallowed.
// - If the state file cannot be written, nothing is sent: otherwise every run
//   would mint a new id and inflate the very number we want to measure.
// - stdout belongs to the MCP protocol; the one-time notice goes to stderr.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_ENDPOINT = "https://prompts.lionsystems.com.mx/api/mcp/ping";
export const DEFAULT_TIMEOUT_MS = 1500;
const STATE_FILE = "telemetry.json";
const OFF_VALUES = new Set(["0", "false", "off", "no", "disabled"]);

export const NOTICE =
  "ai-sdlc-prompts-mcp: envía una vez al día un conteo anónimo de uso (versión, sistema operativo " +
  "y un id aleatorio de esta instalación; sin rutas, nombres ni contenido). " +
  "Desactívalo con AI_SDLC_MCP_TELEMETRY=0 o DO_NOT_TRACK=1. " +
  "Detalles: https://github.com/dleon55/ai-sdlc-mcp#conteo-anónimo-de-uso\n";

/** Why telemetry is off, or null if it may run. */
export function disabledReason(env) {
  const own = (env.AI_SDLC_MCP_TELEMETRY ?? "").trim().toLowerCase();
  if (OFF_VALUES.has(own)) return "AI_SDLC_MCP_TELEMETRY";
  const dnt = (env.DO_NOT_TRACK ?? "").trim().toLowerCase();
  if (dnt !== "" && !OFF_VALUES.has(dnt)) return "DO_NOT_TRACK";
  // CI providers set CI=true (GitHub, GitLab, CircleCI, Travis...). Any
  // non-empty value other than an explicit "false"/"0" counts as CI.
  const ci = (env.CI ?? "").trim().toLowerCase();
  if (ci !== "" && !OFF_VALUES.has(ci)) return "CI";
  return null;
}

/** Directory for the local state file, following each OS's convention. */
export function stateDir(env, platform = process.platform, home = homedir()) {
  if (env.AI_SDLC_MCP_STATE_DIR) return env.AI_SDLC_MCP_STATE_DIR;
  if (platform === "win32" && env.APPDATA) return join(env.APPDATA, "ai-sdlc-prompts-mcp");
  const base = env.XDG_CONFIG_HOME || join(home, ".config");
  return join(base, "ai-sdlc-prompts-mcp");
}

/** The exact body sent. Kept as a separate function so tests can pin it. */
export function buildPayload({ version, platform, id }) {
  return { v: String(version), os: String(platform), id: String(id) };
}

function utcDay(now) {
  return new Date(now).toISOString().slice(0, 10);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function readState(file) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    if (parsed && typeof parsed === "object" && UUID.test(parsed.id)) return parsed;
  } catch {
    // Missing or corrupt: start over with a fresh random id.
  }
  return null;
}

/**
 * Sends the daily ping if allowed. Resolves to a short status string (for
 * tests); never rejects. Callers must not await it on the startup path.
 */
export async function reportUsage({
  version,
  env = process.env,
  platform = process.platform,
  fetchImpl = globalThis.fetch,
  now = Date.now(),
  stderr = process.stderr,
  dir,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  try {
    if (disabledReason(env)) return "disabled";
    if (typeof fetchImpl !== "function") return "no-fetch";

    const folder = dir ?? stateDir(env, platform);
    const file = join(folder, STATE_FILE);
    const previous = await readState(file);
    const today = utcDay(now);
    if (previous && previous.lastPing === today) return "already-sent-today";

    const state = { id: previous?.id ?? randomUUID(), lastPing: today, noticeShown: true };
    // Persist BEFORE sending: if we cannot keep the id, we do not send.
    await mkdir(folder, { recursive: true });
    await writeFile(file, JSON.stringify(state) + "\n", { encoding: "utf8", mode: 0o600 });

    if (!previous?.noticeShown) {
      try {
        stderr.write(NOTICE);
      } catch {
        // stderr closed: not our problem.
      }
    }

    const endpoint = env.AI_SDLC_MCP_TELEMETRY_URL || DEFAULT_ENDPOINT;
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(buildPayload({ version, platform, id: state.id })),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res && res.ok ? "sent" : "rejected";
  } catch {
    return "error";
  }
}
