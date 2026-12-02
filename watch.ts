#!/usr/bin/env -S deno run --allow-read --allow-write --allow-run --allow-net

import { basename, dirname, join, resolve } from "@std/path";
import { buildParamsFromArgs, runBuild, type BuildParams } from "./build.ts";
import { getArg } from "./cli.ts";
import { startServer } from "./serve.ts";

export interface WatchParams extends BuildParams {
  port?: number;
  signal?: AbortSignal;
  exitProcess?: boolean;
}

export function watchParamsFromArgs(args: string[] = Deno.args): WatchParams {
  return {
    ...buildParamsFromArgs(args),
    port: Number(getArg("port", "8000", args)),
  };
}

let contentDir: string;
let outDir: string;
let assetsDir: string;
let templatePath: string;
let componentsDir: string;
let basePath: string;
let port = 8000;

function canonicalPath(path: string): string {
  const resolved = resolve(path);
  const missing: string[] = [];
  let current = resolved;
  while (true) {
    try {
      const real = Deno.realPathSync(current);
      return missing.length === 0 ? real : join(real, ...missing.reverse());
    } catch {
      const parent = dirname(current);
      if (parent === current) return resolved;
      missing.push(basename(current));
      current = parent;
    }
  }
}

const isRemoteTemplate = () =>
  templatePath.startsWith("http://") ||
  templatePath.startsWith("https://") ||
  templatePath.startsWith("file://");

function watcherRoots(): string[] {
  const paths = [contentDir, assetsDir, componentsDir];
  if (!isRemoteTemplate()) paths.push(templatePath);
  return [
    ...new Set(
      paths.map((path) => {
        const absolutePath = canonicalPath(path);
        try {
          return Deno.statSync(absolutePath).isDirectory
            ? absolutePath
            : dirname(absolutePath);
        } catch {
          return dirname(absolutePath);
        }
      }),
    ),
  ];
}

function isSameOrChild(root: string, candidate: string): boolean {
  const separator = Deno.build.os === "windows" ? String.fromCharCode(92) : "/";
  const normalizedRoot = Deno.build.os === "windows"
    ? root.toLowerCase()
    : root;
  const normalizedCandidate = Deno.build.os === "windows"
    ? candidate.toLowerCase()
    : candidate;
  return normalizedCandidate === normalizedRoot ||
    normalizedCandidate.startsWith(`${normalizedRoot}${separator}`);
}

function isOutputPath(path: string): boolean {
  return isSameOrChild(canonicalPath(outDir), canonicalPath(path));
}

function isRelevantInput(path: string): boolean {
  const changedPath = canonicalPath(path);
  if (
    [contentDir, assetsDir, componentsDir].some((directory) =>
      isSameOrChild(canonicalPath(directory), changedPath)
    )
  ) return true;

  if (isRemoteTemplate()) return false;
  const templateAbsolutePath = canonicalPath(templatePath);
  try {
    if (Deno.statSync(templateAbsolutePath).isDirectory) {
      return isSameOrChild(templateAbsolutePath, changedPath);
    }
  } catch {
    // Also watch for a missing template being created at this path.
  }
  return changedPath === templateAbsolutePath;
}

export async function runWatch(options: WatchParams): Promise<void> {
  contentDir = options.contentDir;
  outDir = options.outDir;
  assetsDir = options.assetsDir;
  templatePath = options.templatePath;
  componentsDir = options.componentsDir;
  basePath = options.basePath ?? "/";
  port = options.port ?? 8000;
  const exitProcess = options.exitProcess ?? false;

  const watcher = Deno.watchFs(watcherRoots());
  let server: Deno.HttpServer | undefined;
  let serverFailed = false;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let stopping = false;

  const shutdownServer = async () => {
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
    if (server) {
      try {
        await server.shutdown();
      } catch {
        // It may have exited already.
      }
      server = undefined;
    }
  };
  const closeWatcher = () => {
    if (stopping) return;
    stopping = true;
    try {
      watcher.close();
    } catch {
      // Ignore if already closed.
    }
    void shutdownServer().finally(() => {
      if (exitProcess) Deno.exit(0);
    });
  };
  const onAbort = () => closeWatcher();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  if (exitProcess) {
    Deno.addSignalListener("SIGINT", closeWatcher);
    Deno.addSignalListener("SIGTERM", closeWatcher);
  }

  try {
    const buildOnce = async (): Promise<boolean> => {
      try {
        await runBuild(options);
        return true;
      } catch (error) {
        console.error(
          `❌ Build failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return false;
      }
    };

    const initialBuildSucceeded = await buildOnce();
    if (!initialBuildSucceeded) {
      console.error("⚠️  Initial build failed; watching for a fix.");
    }
    if (stopping) return;

    server = await startServer({
      root: outDir,
      port,
      basePath,
      liveReload: true,
    });
    void server.finished.then(() => {
      if (!stopping) {
        serverFailed = true;
        console.error("❌ Development server exited unexpectedly");
        closeWatcher();
      }
    });

    console.log(
      `👀 Watching ${contentDir}, ${assetsDir}, ${componentsDir}, and ${templatePath}`,
    );
    let buildRunning = false;
    let rebuildAgain = false;

    const rebuild = async () => {
      if (buildRunning) {
        rebuildAgain = true;
        return;
      }
      buildRunning = true;
      do {
        rebuildAgain = false;
        console.log("🔄 Change detected; rebuilding...");
        const succeeded = await buildOnce();
        if (succeeded) {
          const endpoint = `${
            basePath === "/" ? "" : basePath
          }/__astrodon/reload`;
          try {
            await fetch(`http://127.0.0.1:${port}${endpoint}`, {
              method: "POST",
            });
          } catch (error) {
            console.error("❌ Could not notify live-reload clients:", error);
          }
        }
      } while (rebuildAgain && !stopping);
      buildRunning = false;
    };

    for await (const event of watcher) {
      if (stopping) break;
      if (
        event.kind === "access" ||
        !event.paths.some((path) =>
          !isOutputPath(path) && isRelevantInput(path)
        )
      ) continue;
      if (debounceTimer !== undefined) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = undefined;
        void rebuild();
      }, 120);
    }

    if (debounceTimer !== undefined) clearTimeout(debounceTimer);
    if (serverFailed) {
      throw new Error("Development server exited unexpectedly");
    }
  } finally {
    stopping = true;
    try {
      watcher.close();
    } catch {
      // Ignore if already closed.
    }
    options.signal?.removeEventListener("abort", onAbort);
    if (exitProcess) {
      Deno.removeSignalListener("SIGINT", closeWatcher);
      Deno.removeSignalListener("SIGTERM", closeWatcher);
    }
    await shutdownServer();
  }
}

if (import.meta.main) {
  try {
    await runWatch({ ...watchParamsFromArgs(), exitProcess: true });
  } catch (error) {
    console.error(
      `❌ Astrodon watch failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    Deno.exitCode = 1;
  }
}
