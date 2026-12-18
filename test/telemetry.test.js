import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_ENDPOINT,
  NOTICE,
  buildPayload,
  disabledReason,
  reportUsage,
  stateDir,
} from "../src/telemetry.js";

const DAY1 = Date.parse("2026-12-01T10:00:00Z");
const DAY2 = Date.parse("2026-12-02T10:00:00Z");

async function tempDir() {
  return mkdtemp(join(tmpdir(), "ai-sdlc-mcp-telemetry-"));
}

function recorder({ ok = true } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok };
  };
  return { calls, fetchImpl };
}

function sink() {
  const chunks = [];
  return { chunks, write: (s) => chunks.push(String(s)) };
}

test("disabledReason honours the opt-out variable, DO_NOT_TRACK and CI", () => {
  assert.equal(disabledReason({}), null);
  for (const v of ["0", "false", "OFF", "no"]) {
    assert.equal(disabledReason({ AI_SDLC_MCP_TELEMETRY: v }), "AI_SDLC_MCP_TELEMETRY");
  }
  assert.equal(disabledReason({ DO_NOT_TRACK: "1" }), "DO_NOT_TRACK");
  assert.equal(disabledReason({ DO_NOT_TRACK: "0" }), null);
  assert.equal(disabledReason({ CI: "true" }), "CI");
  assert.equal(disabledReason({ CI: "1" }), "CI");
  assert.equal(disabledReason({ CI: "false" }), null);
});

for (const [name, env] of [
  ["AI_SDLC_MCP_TELEMETRY=0", { AI_SDLC_MCP_TELEMETRY: "0" }],
  ["DO_NOT_TRACK=1", { DO_NOT_TRACK: "1" }],
  ["CI=true", { CI: "true" }],
]) {
  test(`sends nothing, writes nothing and prints nothing with ${name}`, async () => {
    const dir = await tempDir();
    const { calls, fetchImpl } = recorder();
    const err = sink();
    const status = await reportUsage({ version: "9.9.9", env, fetchImpl, dir, stderr: err, now: DAY1 });
    assert.equal(status, "disabled");
    assert.equal(calls.length, 0);
    assert.deepEqual(err.chunks, []);
    await assert.rejects(readFile(join(dir, "telemetry.json")));
    await rm(dir, { recursive: true, force: true });
  });
}

test("payload carries only version, platform and a random id — no personal data", async () => {
  const dir = await tempDir();
  const { calls, fetchImpl } = recorder();
  const status = await reportUsage({
    version: "1.2.3",
    env: {},
    platform: "linux",
    fetchImpl,
    dir,
    stderr: sink(),
    now: DAY1,
  });
  assert.equal(status, "sent");
  assert.equal(calls.length, 1);
  const { url, init, body } = calls[0];
  assert.equal(url, DEFAULT_ENDPOINT);
  assert.equal(init.method, "POST");
  assert.deepEqual(Object.keys(body).sort(), ["id", "os", "v"]);
  assert.equal(body.v, "1.2.3");
  assert.equal(body.os, "linux");
  assert.match(body.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  const raw = init.body;
  for (const secret of [hostname(), userInfo().username, process.cwd(), dir, tmpdir()]) {
    if (secret && secret.length > 2) assert.ok(!raw.includes(secret), `payload leaks ${secret}`);
  }
  assert.deepEqual(Object.keys(buildPayload({ version: 1, platform: "x", id: "y", extra: "z" })).sort(), [
    "id",
    "os",
    "v",
  ]);
  await rm(dir, { recursive: true, force: true });
});

test("the id is random per installation, kept across runs, and the ping is once per day", async () => {
  const dirA = await tempDir();
  const dirB = await tempDir();
  const { calls, fetchImpl } = recorder();
  const base = { version: "1", env: {}, fetchImpl, stderr: sink() };

  assert.equal(await reportUsage({ ...base, dir: dirA, now: DAY1 }), "sent");
  assert.equal(await reportUsage({ ...base, dir: dirA, now: DAY1 + 3600_000 }), "already-sent-today");
  assert.equal(await reportUsage({ ...base, dir: dirA, now: DAY2 }), "sent");
  assert.equal(await reportUsage({ ...base, dir: dirB, now: DAY1 }), "sent");

  assert.equal(calls.length, 3);
  assert.equal(calls[0].body.id, calls[1].body.id, "same installation keeps its id");
  assert.notEqual(calls[0].body.id, calls[2].body.id, "another installation gets an unrelated id");
  await rm(dirA, { recursive: true, force: true });
  await rm(dirB, { recursive: true, force: true });
});

test("first-run notice goes to stderr exactly once and mentions how to opt out", async () => {
  const dir = await tempDir();
  const err = sink();
  const { fetchImpl } = recorder();
  await reportUsage({ version: "1", env: {}, fetchImpl, dir, stderr: err, now: DAY1 });
  await reportUsage({ version: "1", env: {}, fetchImpl, dir, stderr: err, now: DAY2 });
  assert.deepEqual(err.chunks, [NOTICE]);
  assert.match(NOTICE, /AI_SDLC_MCP_TELEMETRY=0/);
  assert.match(NOTICE, /DO_NOT_TRACK=1/);
  await rm(dir, { recursive: true, force: true });
});

test("a hanging endpoint is cut off by the timeout and never throws", async () => {
  const dir = await tempDir();
  const hanging = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason));
    });
  // AbortSignal.timeout uses an unref'd timer (good: it never keeps the
  // server process alive); hold the loop open so the test can observe it.
  const keepAlive = setInterval(() => {}, 1000);
  const started = Date.now();
  const status = await reportUsage({ version: "1", env: {}, fetchImpl: hanging, dir, stderr: sink(), now: DAY1, timeoutMs: 50 });
  clearInterval(keepAlive);
  assert.equal(status, "error");
  assert.ok(Date.now() - started < 1000, "timeout must be short");
  await rm(dir, { recursive: true, force: true });
});

test("network errors, rejections and an unwritable state dir are silent; no state means no ping", async () => {
  const dir = await tempDir();
  const boom = async () => {
    throw new Error("ECONNREFUSED");
  };
  assert.equal(await reportUsage({ version: "1", env: {}, fetchImpl: boom, dir, stderr: sink(), now: DAY1 }), "error");
  assert.equal(
    await reportUsage({ version: "1", env: {}, fetchImpl: recorder({ ok: false }).fetchImpl, dir, stderr: sink(), now: DAY2 }),
    "rejected",
  );

  // A file where the directory should be: mkdir/writeFile fail.
  const blocker = join(dir, "not-a-dir");
  await writeFile(blocker, "x");
  const { calls, fetchImpl } = recorder();
  const status = await reportUsage({ version: "1", env: {}, fetchImpl, dir: join(blocker, "sub"), stderr: sink(), now: DAY1 });
  assert.equal(status, "error");
  assert.equal(calls.length, 0, "without a persisted id we must not send (it would inflate the count)");
  await rm(dir, { recursive: true, force: true });
});

test("a corrupt state file is replaced with a fresh random id", async () => {
  const dir = await tempDir();
  await writeFile(join(dir, "telemetry.json"), "{not json");
  const { calls, fetchImpl } = recorder();
  assert.equal(await reportUsage({ version: "1", env: {}, fetchImpl, dir, stderr: sink(), now: DAY1 }), "sent");
  const saved = JSON.parse(await readFile(join(dir, "telemetry.json"), "utf8"));
  assert.equal(saved.id, calls[0].body.id);
  await rm(dir, { recursive: true, force: true });
});

test("endpoint is configurable with AI_SDLC_MCP_TELEMETRY_URL", async () => {
  const dir = await tempDir();
  const { calls, fetchImpl } = recorder();
  await reportUsage({
    version: "1",
    env: { AI_SDLC_MCP_TELEMETRY_URL: "http://127.0.0.1:9/ping" },
    fetchImpl,
    dir,
    stderr: sink(),
    now: DAY1,
  });
  assert.equal(calls[0].url, "http://127.0.0.1:9/ping");
  await rm(dir, { recursive: true, force: true });
});

test("stateDir follows XDG on Unix and APPDATA on Windows", () => {
  assert.equal(stateDir({ XDG_CONFIG_HOME: "/x" }, "linux", "/home/u"), join("/x", "ai-sdlc-prompts-mcp"));
  assert.equal(stateDir({}, "darwin", "/home/u"), join("/home/u", ".config", "ai-sdlc-prompts-mcp"));
  assert.equal(stateDir({ APPDATA: "C:\\A" }, "win32", "C:\\U"), join("C:\\A", "ai-sdlc-prompts-mcp"));
  assert.equal(stateDir({ AI_SDLC_MCP_STATE_DIR: "/s" }, "linux", "/h"), "/s");
});

// End-to-end: the real binary answers MCP over stdio while the telemetry
// endpoint never responds. The server must not wait for it.
test("the real server answers initialize while the telemetry endpoint hangs", async () => {
  const sockets = new Set();
  let pinged = false;
  const hangingReceiver = createHttpServer(() => {
    pinged = true; // never respond
  });
  hangingReceiver.on("connection", (s) => sockets.add(s));
  await new Promise((r) => hangingReceiver.listen(0, "127.0.0.1", r));
  const { port } = hangingReceiver.address();
  const dir = await tempDir();

  const env = { ...process.env, AI_SDLC_MCP_STATE_DIR: dir, AI_SDLC_MCP_TELEMETRY_URL: `http://127.0.0.1:${port}/ping` };
  delete env.CI;
  delete env.DO_NOT_TRACK;
  delete env.AI_SDLC_MCP_TELEMETRY;
  const child = spawn(process.execPath, [fileURLToPath(new URL("../index.js", import.meta.url))], {
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));

  const started = Date.now();
  const reply = new Promise((resolve, reject) => {
    let buf = "";
    child.stdout.on("data", (d) => {
      buf += d;
      const line = buf.split("\n").find((l) => l.includes('"id":1'));
      if (line) resolve(JSON.parse(line));
    });
    child.on("error", reject);
  });
  child.stdin.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } },
    }) + "\n",
  );
  const msg = await reply;
  const elapsed = Date.now() - started;
  assert.equal(msg.result.serverInfo.name, "ai-sdlc-prompts");
  assert.ok(elapsed < 1500, `initialize took ${elapsed} ms`);

  // Give the fire-and-forget ping a moment to reach the hanging receiver.
  for (let i = 0; i < 40 && !pinged; i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(pinged, "the ping was attempted");
  assert.match(stderr, /DO_NOT_TRACK=1/, "first-run notice on stderr");

  child.kill();
  for (const s of sockets) s.destroy();
  await new Promise((r) => hangingReceiver.close(r));
  await rm(dir, { recursive: true, force: true });
});
