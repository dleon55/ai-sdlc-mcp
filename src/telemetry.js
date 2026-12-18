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
//   DO_NOT_TRACK=1 (https://consoledonottrack.com) and whenever a CI
//   environment is detected (CI_VARIABLES below).
// - The very first run only prints the notice and saves the state: nothing is
//   sent until a later start, so whoever reads the notice can opt out before
//   the first ping.
// - Never blocks the server: the caller does not await it, the request has a
//   short timeout, and every error is swallowed.
// - If the state file cannot be written, nothing is sent: otherwise every run
//   would mint a new id and inflate the very number we want to measure.
// - The state file is created with the "wx" flag, so two servers started at
//   the same moment cannot each mint an id: the loser rereads the winner's.
// - stdout belongs to the MCP protocol; the one-time notice goes to stderr.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_ENDPOINT = "https://prompts.lionsystems.com.mx/api/mcp/ping";
export const DEFAULT_TIMEOUT_MS = 1500;
const STATE_FILE = "telemetry.json";
const OFF_VALUES = new Set(["0", "false", "off", "no", "disabled"]);

// CI providers that do not (always) set CI=true. Each entry is a list of
// variables that must all be non-empty; Jenkins' BUILD_ID alone is too
// generic, so it only counts together with JENKINS_HOME.
const CI_VARIABLES = [
  ["CI"],
  ["JENKINS_URL"],
  ["BUILD_ID", "JENKINS_HOME"],
  ["TF_BUILD"],
  ["CODEBUILD_BUILD_ID"],
  ["TEAMCITY_VERSION"],
  ["GITHUB_ACTIONS"],
  ["GITLAB_CI"],
  ["BUILDKITE"],
];

function isSet(env, name) {
  const value = (env[name] ?? "").trim().toLowerCase();
  return value !== "" && !OFF_VALUES.has(value);
}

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
  // Any non-empty value other than an explicit "false"/"0" counts as CI.
  for (const names of CI_VARIABLES) {
    if (names.every((name) => isSet(env, name))) return names.join("+");
  }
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

/** { state, exists }: state is null when the file is missing or corrupt. */
async function readState(file) {
  let raw;
  try {
    raw = await readFile(file, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") return { state: null, exists: false };
    throw err;
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && UUID.test(parsed.id)) return { state: parsed, exists: true };
  } catch {
    // Corrupt: replaced below with a fresh random id.
  }
  return { state: null, exists: true };
}

function serialize(state) {
  return JSON.stringify(state) + "\n";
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
    const { state: previous, exists } = await readState(file);
    const today = utcDay(now);

    if (!previous) {
      // First run (or a corrupt file): save a fresh id, show the notice and
      // send nothing. The first ping happens on a later start.
      const fresh = serialize({ id: randomUUID(), lastPing: null, noticeShown: true });
      await mkdir(folder, { recursive: true });
      if (exists) {
        await writeFile(file, fresh, { encoding: "utf8", mode: 0o600 });
      } else {
        try {
          await writeFile(file, fresh, { encoding: "utf8", mode: 0o600, flag: "wx" });
        } catch (err) {
          if (!err || err.code !== "EEXIST") throw err;
          // Another server created it a moment ago: keep its id and let it
          // show the notice. Still a first start, so nothing is sent.
          const { state: theirs } = await readState(file);
          return theirs ? "first-run" : "error";
        }
      }
      try {
        stderr.write(NOTICE);
      } catch {
        // stderr closed: not our problem.
      }
      return "first-run";
    }

    if (previous.lastPing === today) return "already-sent-today";

    const state = { id: previous.id, lastPing: today, noticeShown: true };
    // Persist BEFORE sending: if we cannot keep the id, we do not send.
    await writeFile(file, serialize(state), { encoding: "utf8", mode: 0o600 });

    if (!previous.noticeShown) {
      try {
        stderr.write(NOTICE);
      } catch {
        // stderr closed: not our problem.
      }
    }

    // Only a random UUID ever leaves the machine, whatever the file held.
    if (!UUID.test(state.id)) return "error";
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
