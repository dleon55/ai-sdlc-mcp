// Detecta los stacks de un repositorio mirando solo nombres de archivo y el
// package.json de la raíz y de subcarpetas de primer y segundo nivel. No lee
// código ni sale a la red.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([
  "node_modules", ".git", "bin", "obj", "dist", "build", "out", "coverage",
  ".next", ".angular", "vendor", "packages-cache",
]);
const MAX_DEPTH = 2;

function listDirs(root) {
  const dirs = [];
  const walk = (dir, depth) => {
    dirs.push(dir);
    if (depth >= MAX_DEPTH) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory() && !SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) {
        walk(path.join(dir, e.name), depth + 1);
      }
    }
  };
  walk(root, 0);
  return dirs;
}

function readPackageDeps(dir) {
  try {
    const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
    return { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  } catch {
    return null;
  }
}

/** Stacks detectados, en orden estable: dotnet, node, react, angular. */
export function detectStacks(root) {
  const found = new Set();
  for (const dir of listDirs(root)) {
    let names;
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    if (names.some((n) => /\.(csproj|sln|fsproj)$/i.test(n))) found.add("dotnet");
    const deps = readPackageDeps(dir);
    if (!deps) continue;
    if (deps["@angular/core"]) found.add("angular");
    else if (deps.react) found.add("react");
    if (deps.express || deps.fastify || deps.koa || deps["@nestjs/core"]) found.add("node");
  }
  return ["dotnet", "node", "react", "angular"].filter((s) => found.has(s));
}
