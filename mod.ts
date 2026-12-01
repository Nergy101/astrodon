// Public API for Astrodon as a library

import { runBuild } from './build.ts';
import {
  DEFAULT_BRAND_NAME,
  DEFAULT_SITE_TITLE,
} from './default-template.ts';
import { startServer } from './serve.ts';
import { runWatch } from './watch.ts';

/**
 * Options for building a static site with Astrodon.
 *
 * @example
 * ```ts
 * await build({
 *   contentDir: './routes',
 *   outDir: './dist',
 *   assetsDir: './assets',
 *   componentsDir: './components',
 * });
 * ```
 */
export interface BuildOptions {
  /** Path to the directory containing markdown content files */
  contentDir: string;
  /** Path to the output directory where HTML files will be generated */
  outDir: string;
  /** Optional path to the assets directory (images, CSS, JS, etc.) */
  assetsDir?: string;
  /** Optional path to a TypeScript template file for custom rendering */
  template?: string;
  /** Optional path to the components directory (HTML partials like navbar.html) */
  componentsDir?: string;
  /** Retained for compatibility: builds run in-process, so network access follows the caller's permissions */
  allowNet?: boolean;
  /** URL path prefix used by generated internal links and assets (default: '/') */
  basePath?: string;
  /** Absolute site origin used for sitemap and canonical/Open Graph URLs */
  siteUrl?: string;
  /** Site title suffix used in HTML <title> tags (default: 'Astrodon') */
  siteTitle?: string;
  /** Brand name shown in the default navbar (default: 'Astrodon') */
  brandName?: string;
  /** Optional logo image URL shown in the default navbar */
  logo?: string;
  /** Enable verbose build logging (default: false) */
  verbose?: boolean;
  /** Inject Prism.js syntax highlighting assets (default: true) */
  syntaxHighlighting?: boolean;
  /** Include KaTeX math rendering assets from the default template (default: true) */
  math?: boolean;
  /** Include Google Fonts links from the default template (default: true) */
  googleFonts?: boolean;
}

/**
 * Options for serving the built static site.
 *
 * @example
 * ```ts
 * await serve({
 *   root: './dist',
 *   port: 8000,
 * });
 * ```
 */
export interface ServeOptions {
  /** Path to the root directory containing the built site files */
  root: string;
  /** Optional port number for the development server (default: 8000) */
  port?: number;
  /** Optional URL path prefix for serving a subdirectory deployment (default: '/') */
  basePath?: string;
}

/** Options for the rebuild + live-reload development workflow. */
export interface WatchOptions extends BuildOptions {
  /** Optional port number (default: 8000) */
  port?: number;
  /** Optional cancellation signal for tests and programmatic shutdown */
  signal?: AbortSignal;
}

function resolveDefaultAsset(pkgBase: URL, relativePath: string): string {
  const url = new URL(relativePath, pkgBase);
  return url.protocol === 'file:' ? url.pathname : url.href;
}

function resolveBuildDefaults(options: BuildOptions) {
  const pkgBase = new URL('./', import.meta.url);
  return {
    contentDir: options.contentDir,
    outDir: options.outDir,
    assetsDir: options.assetsDir ?? resolveDefaultAsset(pkgBase, 'assets'),
    templatePath: options.template ??
      resolveDefaultAsset(pkgBase, 'template.ts'),
    componentsDir: options.componentsDir ??
      resolveDefaultAsset(pkgBase, 'components'),
    siteTitle: options.siteTitle ?? DEFAULT_SITE_TITLE,
    brandName: options.brandName ?? DEFAULT_BRAND_NAME,
    logo: options.logo ?? '',
    verbose: options.verbose ?? false,
    basePath: options.basePath,
    siteUrl: options.siteUrl,
    syntaxHighlighting: options.syntaxHighlighting,
    math: options.math,
    googleFonts: options.googleFonts,
  };
}

/**
 * Watches the content/configuration inputs, rebuilds on changes, and serves the
 * output with an SSE-backed browser reload. Runs until its signal is aborted.
 */
export async function watch(options: WatchOptions): Promise<void> {
  if (options.signal?.aborted) return;
  await runWatch({
    ...resolveBuildDefaults(options),
    port: options.port,
    signal: options.signal,
  });
}

/**
 * Builds a static site from markdown files.
 *
 * Processes all markdown files in the content directory, converts them to HTML,
 * applies templates and components, optimizes images, and outputs the final site
 * to the output directory.
 *
 * @param options - Configuration options for the build process
 * @returns A promise that resolves when the build is complete
 * @throws {Error} If the build process fails
 *
 * @example
 * ```ts
 * import { build } from 'astrodon';
 *
 * await build({
 *   contentDir: './routes',
 *   outDir: './dist',
 *   assetsDir: './assets',
 * });
 * ```
 */
export async function build(options: BuildOptions): Promise<void> {
  await runBuild(resolveBuildDefaults(options));
}

/**
 * Starts a development server to serve the built static site.
 *
 * Serves files from the specified root directory with automatic fallback to
 * index.html for clean URLs. Includes caching for API endpoints and proper
 * content-type headers.
 *
 * @param options - Configuration options for the server
 * @returns A promise that resolves when the server starts (runs indefinitely)
 * @throws {Error} If the server fails to start
 *
 * @example
 * ```ts
 * import { serve } from 'astrodon';
 *
 * await serve({
 *   root: './dist',
 *   port: 8000,
 * });
 * ```
 */
export async function serve(options: ServeOptions): Promise<void> {
  const server = await startServer({
    root: options.root,
    port: options.port,
    basePath: options.basePath,
  });
  await server.finished;
}
