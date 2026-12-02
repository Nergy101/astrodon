#!/usr/bin/env -S deno test --allow-read --allow-write --allow-run --allow-net

import { join } from '@std/path';
import {
  assert,
  assertEquals,
  assertStringIncludes,
} from '@std/assert';
import { build } from '../mod.ts';
import { createHandler } from '../serve.ts';
import { cleanupDir, createTestContent } from './utils/test-helpers.ts';

Deno.test('template replacement treats $ patterns in content and titles literally', async () => {
  const root = await Deno.makeTempDir({ prefix: 'astrodon-dollar-' });
  const contentDir = join(root, 'routes');
  const outDir = join(root, 'dist');

  try {
    await createTestContent(
      contentDir,
      'dollar.md',
      `---\ntitle: Price $& and $' and $\` here\n---\n\nBody with $& and $' and $\` inside.\n`,
    );
    await build({ contentDir, outDir });

    const html = await Deno.readTextFile(join(outDir, 'dollar.html'));
    // Markers are replaced literally; HTML entities are the expected encoding.
    const decoded = html
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    assertStringIncludes(decoded, "Price $& and $' and $` here | Astrodon");
    assertStringIncludes(decoded, "Body with $& and $' and $` inside.");
    assert(!html.includes('{{title}}'), 'title marker must be fully replaced');
    assert(!html.includes('{{content}}'), 'content marker must be fully replaced');
    assert(
      html.includes("Price $&amp; and $' and $` here"),
      'dollar patterns must survive escaping instead of being expanded',
    );
  } finally {
    await cleanupDir(root);
  }
});

Deno.test('code block IDs are deterministic across fresh builds', async () => {
  const root = await Deno.makeTempDir({ prefix: 'astrodon-determinism-' });
  const contentDir = join(root, 'routes');

  try {
    await createTestContent(
      contentDir,
      'code.md',
      '# Code\n\n```ts\nconst a = 1;\n```\n\n```js\nconst b = 2;\n```\n',
    );
    const outDirA = join(root, 'dist-a');
    const outDirB = join(root, 'dist-b');
    await build({ contentDir, outDir: outDirA });
    await build({ contentDir, outDir: outDirB });

    const htmlA = await Deno.readTextFile(join(outDirA, 'code.html'));
    const htmlB = await Deno.readTextFile(join(outDirB, 'code.html'));
    const idsA = [...htmlA.matchAll(/id="(code-block-\d+)"/g)].map((m) => m[1]);
    const idsB = [...htmlB.matchAll(/id="(code-block-\d+)"/g)].map((m) => m[1]);
    assertEquals(idsA, ['code-block-1', 'code-block-2']);
    assertEquals(idsA, idsB);
  } finally {
    await cleanupDir(root);
  }
});

Deno.test('concurrent in-process builds do not share configuration', async () => {
  const root = await Deno.makeTempDir({ prefix: 'astrodon-concurrent-' });
  const firstContent = join(root, 'routes-a');
  const secondContent = join(root, 'routes-b');
  const firstOut = join(root, 'dist-a');
  const secondOut = join(root, 'dist-b');

  try {
    await createTestContent(firstContent, 'index.md', '# First site\n');
    await createTestContent(secondContent, 'index.md', '# Second site\n');

    await Promise.all([
      build({ contentDir: firstContent, outDir: firstOut, siteTitle: 'Alpha' }),
      build({ contentDir: secondContent, outDir: secondOut, siteTitle: 'Beta' }),
    ]);

    const firstHtml = await Deno.readTextFile(join(firstOut, 'index.html'));
    const secondHtml = await Deno.readTextFile(join(secondOut, 'index.html'));
    assertStringIncludes(firstHtml, 'Alpha');
    assert(!firstHtml.includes('Beta'));
    assertStringIncludes(secondHtml, 'Beta');
    assert(!secondHtml.includes('Alpha'));
    assertStringIncludes(firstHtml, 'First site');
    assertStringIncludes(secondHtml, 'Second site');
  } finally {
    await cleanupDir(root);
  }
});

Deno.test('optional CDN assets can be disabled', async () => {
  const root = await Deno.makeTempDir({ prefix: 'astrodon-cdn-off-' });
  const contentDir = join(root, 'routes');
  const outDir = join(root, 'dist');

  try {
    await createTestContent(contentDir, 'index.md', '# Plain\n\nNo assets.\n');
    await build({
      contentDir,
      outDir,
      syntaxHighlighting: false,
      math: false,
      googleFonts: false,
    });

    const html = await Deno.readTextFile(join(outDir, 'index.html'));
    assert(!html.includes('prismjs'), 'Prism assets should be omitted');
    assert(!html.includes('katex'), 'KaTeX assets should be omitted');
    assert(
      !html.includes('fonts.googleapis.com'),
      'Google Fonts links should be omitted',
    );
  } finally {
    await cleanupDir(root);
  }
});

Deno.test('dev server serves clean URLs, blocks dotfiles, and rejects traversal', async () => {
  const root = await Deno.makeTempDir({ prefix: 'astrodon-serve-sec-' });
  const dist = join(root, 'dist');

  try {
    await Deno.mkdir(dist, { recursive: true });
    await Deno.writeTextFile(join(dist, 'index.html'), '<html>home</html>');
    await Deno.writeTextFile(join(dist, 'about.html'), '<html>about</html>');
    await Deno.writeTextFile(join(dist, '.astrodon-cache.json'), '{}');
    await Deno.writeTextFile(join(root, 'secret.txt'), 'top secret');

    const handler = createHandler({ root: dist });

    const home = await handler(new Request('http://localhost/'));
    assertEquals(home.status, 200);
    assertStringIncludes(await home.text(), 'home');

    const about = await handler(new Request('http://localhost/about'));
    assertEquals(about.status, 200);
    assertStringIncludes(await about.text(), 'about');

    const dotfile = await handler(
      new Request('http://localhost/.astrodon-cache.json'),
    );
    assertEquals(dotfile.status, 404);

    const traversal = await handler(
      new Request('http://localhost/%2e%2e/secret.txt'),
    );
    const traversalBody = await traversal.text();
    assert(
      !traversalBody.includes('top secret'),
      'traversal must never expose files outside the root',
    );

    const traversalCleanUrl = await handler(
      new Request('http://localhost/%2e%2e/secret'),
    );
    assert(
      !(await traversalCleanUrl.text()).includes('top secret'),
      'clean-URL traversal must never expose files outside the root',
    );

    const missing = await handler(new Request('http://localhost/nope'));
    assertEquals(missing.status, 200);
    assertStringIncludes(await missing.text(), 'home');
  } finally {
    await cleanupDir(root);
  }
});
