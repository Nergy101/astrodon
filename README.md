# Astrodon

Astrodon is a tiny Deno static site toolkit. Build markdown with TypeScript-powered templates, and serve the output with a minimal dev server. Keep your site simple, fast, and readable.

See my blog for example usage: https://github.com/Nergy101/blog
Or check out the look and feel on my blog https://blog.nergy.space

## Quick start

1. Install Deno 2+

2. Create `deno.json` with JSR import + tasks

```json
{
  "tasks": {
    "build": "deno run --allow-read --allow-write --allow-run build.ts",
    "serve": "deno run --allow-read --allow-net --allow-run serve.ts",
    "dev": "deno run --allow-read --allow-write --allow-run --allow-net dev.ts"
  },
  "imports": {
    "astrodon": "jsr:@nergy101/astrodon@0.3.1"
  }
}
```

3. Create `build.ts`

```ts
#!/usr/bin/env -S deno run --allow-read --allow-write --allow-run
import { build } from 'astrodon';

await build({
  contentDir: new URL('./routes', import.meta.url).pathname,
  outDir: new URL('./dist', import.meta.url).pathname,
  assetsDir: new URL('./assets', import.meta.url).pathname, // optional
  componentsDir: new URL('./components', import.meta.url).pathname, // optional
  template: new URL('./template.ts', import.meta.url).pathname, // optional
});
```

4. Create `serve.ts`

```ts
#!/usr/bin/env -S deno run --allow-read --allow-net --allow-run
import { serve } from 'astrodon';

await serve({
  root: new URL('./dist', import.meta.url).pathname,
  port: 8000,
});
```

Create `dev.ts` for rebuild-on-change and live reload:

```ts
import { watch } from "astrodon";

await watch({
  contentDir: new URL("./routes", import.meta.url).pathname,
  outDir: new URL("./dist", import.meta.url).pathname,
  assetsDir: new URL("./assets", import.meta.url).pathname,
  componentsDir: new URL("./components", import.meta.url).pathname,
  template: new URL("./template.ts", import.meta.url).pathname,
  port: 8000,
});
```

5. Run the live-reloading development workflow

```bash
deno task dev
# open http://localhost:8000
```

## Base paths and SEO metadata

`BuildOptions.basePath` defaults to `/`. Set it for subdirectory deployments;
Astrodon prefixes generated root-relative navigation links, Markdown links, and
asset URLs while leaving absolute and external URLs alone. The development
server/watch workflow also serves that prefix.

`BuildOptions.siteUrl` is an optional absolute `http://` or `https://` site
origin. When set, builds emit `sitemap.xml`, a canonical URL, and Open Graph
metadata for each page. Page frontmatter fields `title`, `description`, and
`image` supply the default Open Graph title, description, and image; `ogTitle`,
`ogDescription`, `ogImage`, `ogType`, and an absolute `canonical` can override
them.

```ts
await build({
  contentDir: "./routes",
  outDir: "./dist",
  basePath: "/docs",
  siteUrl: "https://example.com",
});
```

## Frontmatter validation and compatibility

Frontmatter is optional. Pages without a delimited metadata block continue to
build, and their `<title>` defaults to a humanized filename. When frontmatter is
present between matching `---` lines, Astrodon validates it as YAML before
writing output. Invalid YAML stops the build with the source file and line
number; no output is written. All metadata keys remain optional.

## Project layout (consumer)

```
my-site/
├─ routes/               # Markdown content
├─ components/           # HTML partials (header, footer, nav, etc.)
├─ assets/               # Static files
├─ dist/                 # Build output
├─ build.ts
├─ serve.ts
├─ template.ts           # Optional TypeScript template
└─ deno.json
```

## Markdown features

Astrodon supports standard markdown with frontmatter metadata. Frontmatter is a YAML-like block at the top of your markdown file that provides metadata about the page.

### Frontmatter metadata

Frontmatter is enclosed between `---` delimiters at the beginning of your markdown file. All fields are optional and can be accessed in your templates via the `meta` object.

**Common frontmatter fields:**

- `title` - Page title (used in HTML `<title>` tag and navigation)
- `date` - Publication date (used for sorting blog posts and content cards)
- `author` - Author name (displayed in metadata sections)
- `tags` - Array of tags (used for categorization and filtering)

**Example:**

```markdown
---
title: Welcome to Astrodon
date: 2024-01-15
author: John Doe
tags: [getting-started, tutorial, astrodon]
---

# Hello

This is a markdown file with frontmatter metadata.
```

**Custom fields:**

You can add any custom fields to frontmatter - they'll all be available in your template's `meta` object:

```markdown
---
title: Advanced Guide
custom_field: Custom value
category: advanced
draft: false
---

Content here...
```

**Array syntax:**

Tags and other arrays can be written in YAML array syntax:

```markdown
---
tags: [tag1, tag2, tag3]
# or
tags:
  - tag1
  - tag2
  - tag3
---
```

**Accessing metadata in templates:**

All frontmatter fields are available in your `template.ts` render function:

```ts
export function render(content: string, context: RenderContext): string {
  const { meta } = context;
  // Access any frontmatter field
  const title = meta.title;
  const tags = meta.tags; // Array
  const custom = meta.custom_field;

  return content;
}
```

### Supported markdown features

- Headers with anchor links
- Code blocks with syntax highlighting (Prism.js)
- Tables
- Task lists
- Footnotes
- Definition lists
- Blockquotes
- Images (with automatic WebP optimization)
- Links (external links open in new tabs)

### Table of Contents

Use `{{routes:toc}}` in an `index.md` file within a subdirectory to automatically generate a table of contents with cards for all markdown files in that directory.

**File structure example:**

```
routes/
├── index.md                    # Homepage
├── about.md                    # About page
└── blogs/                      # Blog directory
    ├── index.md                # Blog index (uses {{routes:toc}})
    ├── getting-started.md      # Blog post
    ├── advanced-guide.md       # Blog post
    └── tips-and-tricks.md      # Blog post
```

**Example `routes/blogs/index.md`:**

```markdown
---
title: Blog
---

# My Blog

Welcome to my blog! Here are all my posts:

{{routes:toc}}
```

The `{{routes:toc}}` marker will be automatically replaced with cards for all markdown files in the `blogs/` directory (excluding `index.md` itself). Each card includes:

- **Title** - From the `title` frontmatter field or filename
- **Date** - From the `date` frontmatter field (if present)
- **Author** - From the `author` frontmatter field (if present)
- **Excerpt** - First paragraph of the content (auto-generated)
- **Tags** - From the `tags` frontmatter array (if present)

**Blog post example (`routes/blogs/getting-started.md`):**

```markdown
---
title: Getting Started with Astrodon
date: 2024-01-15
author: John Doe
tags: [tutorial, getting-started]
---

# Getting Started

This is the first paragraph that will be used as the excerpt in the table of contents card.

More content here...
```

**Note:** The `{{routes:toc}}` marker only works in `index.md` files within subdirectories. It will not work in the root `index.md` file.

### Custom templates

Create a `template.ts` file to customize how your content is rendered:

```ts
export interface RenderContext {
  meta: Record<string, any>;
  path: string;
}

export function render(content: string, context: RenderContext): string {
  const { meta } = context;
  // Customize the rendered HTML
  return `<div class="custom-wrapper">${content}</div>`;
}
```

## Optional image optimization

Install `optimizt` once to convert images to WebP during build:

```bash
./install-optimizt.sh
# or: npm i -g @funboxteam/optimizt
```

## Commands

```bash
deno task build               # Build
deno task serve               # Serve locally
# pass flags to scripts: deno task serve -- --port=5000
```

Framework repo tasks:

```bash
deno task check               # Type-check all entrypoints
deno task lint                # Lint
deno task fmt                 # Format
deno task test                # Run the test suite
```

## Branding and build options

`BuildOptions` accepts `siteTitle` (default: `'Astrodon'`), `brandName` (default: `'Astrodon'`), `logo` (optional navbar image URL), and `verbose` (`--verbose=true` for per-file build logs).

Optional asset toggles (all default to `true`): `syntaxHighlighting` (Prism.js assets), `math` (KaTeX assets in the default template), and `googleFonts` (Google Fonts links in the default template). Set any of them to `false` to keep pages fully self-contained.

## Custom components

Within the `components/` folder you can create custom HTML templates for:

- `navbar.html` - Navigation bar component

## Troubleshooting

- Images not showing: check files in `assets/` and rebuild
- Custom port: `deno run -A serve.ts --port=5000`
- Build errors: ensure all required directories exist (`routes/`, `assets/`, etc.)
- Template not working: check that `template.ts` exports a `render` function with the correct signature

## License

MIT
