#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./src/server.js";
import { reportUsage } from "./src/telemetry.js";

function packageVersion() {
  try {
    return JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
  } catch {
    return "unknown";
  }
}

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Fire-and-forget: the anonymous daily counter must never delay or break
  // the server. reportUsage never rejects; see src/telemetry.js.
  void reportUsage({ version: packageVersion() });
}

main().catch((err) => {
  console.error("ai-sdlc-prompts-mcp: fatal error:", err);
  process.exit(1);
});
