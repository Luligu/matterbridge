/**
 * update-htmls.mjs
 * Version: 1.0.9
 *
 * Converts Markdown files to HTML using marked. Local Markdown links point to
 * the rendered page or to the source file on GitHub if it has no HTML page.
 *
 * Usage:
 *   node scripts/update-htmls.mjs
 */

import { statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { JSDOM } from 'jsdom';
import { Marked, TextRenderer } from 'marked';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const MD_DIR = join(ROOT_DIR, '..');
const DOCS_DIR = join(ROOT_DIR, '..', 'docs');
const HEADER_PATH = join(ROOT_DIR, 'markedHeader.html');
const FOOTER_PATH = join(ROOT_DIR, 'markedFooter.html');

const HEADING_FALLBACK_PREFIX = 'heading';

const slugifyHeading = (text) => {
  const normalized = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase();

  return normalized
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

const createSlugGenerator = () => {
  const counts = new Map();

  return (rawText) => {
    const base = slugifyHeading(rawText) || HEADING_FALLBACK_PREFIX;
    const usage = counts.get(base) ?? 0;
    counts.set(base, usage + 1);
    return usage > 0 ? `${base}-${usage}` : base;
  };
};

const createMarkdownParser = () => {
  const textRenderer = new TextRenderer();
  const nextSlug = createSlugGenerator();

  return new Marked({
    gfm: true,
    mangle: false,
    renderer: {
      heading(token) {
        const inlineHtml = this.parser.parseInline(token.tokens);
        textRenderer.parser = this.parser;
        const plainText = this.parser.parseInline(token.tokens, textRenderer).trim();
        const slug = nextSlug(plainText);
        return `<h${token.depth} id="${slug}">${inlineHtml}</h${token.depth}>\n`;
      },
    },
  });
};

// Replicates marked.ps1 targets for cross-platform doc generation.
const FILES_TO_RENDER = [
  { source: 'README-CONTROLLER.md', target: 'README-CONTROLLER.html' },
  { source: 'README-DEV.md', target: 'README-DEV.html' },
  { source: 'README-DOCKER.md', target: 'README-DOCKER.html' },
  { source: 'README-MACOS-PLIST.md', target: 'README-MACOS-PLIST.html' },
  { source: 'README-NGINX.md', target: 'README-NGINX.html' },
  { source: 'README-PODMAN.md', target: 'README-PODMAN.html' },
  { source: 'README-SERVICE-LOCAL.md', target: 'README-SERVICE-LOCAL.html' },
  { source: 'README-SERVICE-OPT.md', target: 'README-SERVICE-OPT.html' },
  { source: 'README-SERVICE.md', target: 'README-SERVICE.html' },
  { source: 'README-WINDOWS.md', target: 'README-WINDOWS.html' },
  { source: 'README-BUN.md', target: 'README-BUN.html' },
  { source: 'Raspi-zero-2w-matterbridge.md', target: 'Raspi-zero-2w-matterbridge.html' },
  { source: 'Raspi-4b-matterbridge.md', target: 'Raspi-4b-matterbridge.html' },
  { source: 'README.md', target: 'README.html' },
  { source: 'CHANGELOG.md', target: 'CHANGELOG.html' },
  { source: 'CONTRIBUTING.md', target: 'CONTRIBUTING.html' },
  { source: 'STYLEGUIDE.md', target: 'STYLEGUIDE.html' },
  { source: 'CODE_OF_CONDUCT.md', target: 'CODE_OF_CONDUCT.html' },
  { source: 'Matter-1.5.1.md', target: 'Matter-1.5.1.html' },
  { source: 'Matter-1.6.0.md', target: 'Matter-1.6.0.html' },
  { source: 'Matter-1.6.1.md', target: 'Matter-1.6.1.html' },
  { source: 'Matter.js-0.17.md', target: 'Matter.js-0.17.html' },
  { source: 'Matter.js-0.18.md', target: 'Matter.js-0.18.html' },
  { source: 'Matter.js-0.18.1.md', target: 'Matter.js-0.18.1.html' },
  { source: 'Matter.js-0.18.2.md', target: 'Matter.js-0.18.2.html' },
  { source: 'packages/core/src/behaviors/Camera.md', target: 'Camera.html' },
  { source: 'reflector/MatterbridgeDevContainer.md', target: 'reflector/MatterbridgeDevContainer.html' },
  { source: 'reflector/Reflector.md', target: 'reflector/Reflector.html' },
];

const renderedPages = new Map(FILES_TO_RENDER.map(({ source, target }) => [source, target]));
const githubSource = 'https://github.com/Luligu/matterbridge/blob/main/';

/**
 * Render configured markdown documents with the shared header and footer.
 *
 * @param {string} header HTML header template.
 * @param {string} footer HTML footer template.
 * @returns {Promise<void>} Resolves once all files are written.
 */
async function renderMarkdownFiles(header, footer) {
  for (const { source, target } of FILES_TO_RENDER) {
    const markdownPath = join(MD_DIR, source);
    const targetPath = join(DOCS_DIR, target);
    const markdown = await readFile(markdownPath, 'utf8');
    const parser = createMarkdownParser();
    const body = await parser.parse(markdown);
    const html = rewriteLocalLinks(header + body + footer, source).replace(/ΓåÆ/g, '->').replace(/Γ£à/g, '&#x2714;');

    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, html, 'utf8');
    console.log(`Rendered ${source} to ${target}`);
  }
}

/**
 * Resolve a local Markdown path relative to its source, then link from the output page.
 *
 * @param {string} href Trimmed anchor destination.
 * @param {string} source Repository-relative Markdown file containing the link.
 * @returns {string | undefined} New destination, or undefined to leave the link alone.
 */
function resolveMarkdownLink(href, source) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return;
  const path = href.split(/[?#]/, 1)[0];
  if (!/\.md$/i.test(path)) return;

  let decoded;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return;
  }
  if (/[\\:\0]/.test(decoded)) return;
  const rootRelative = path.startsWith('/');
  const file = posix.join(rootRelative ? '.' : posix.dirname(source), decoded).replace(/\.md$/i, '.md');
  if (file.startsWith('../')) return;

  const suffix = href.slice(path.length);
  const target = renderedPages.get(file);
  if (target) {
    if (rootRelative) return '/' + target + suffix;
    const relative = posix.relative(posix.dirname(renderedPages.get(source) ?? source), target);
    const prefix = path.startsWith('./') && !relative.startsWith('../') ? './' : '';
    return prefix + relative + suffix;
  }
  if (statSync(join(MD_DIR, file), { throwIfNoEntry: false })?.isFile()) {
    return githubSource + file.split('/').map(encodeURIComponent).join('/') + suffix;
  }
}

/**
 * Update only real anchor attributes. Source offsets preserve the original markup
 * outside those attributes, including comments, scripts, code and whitespace.
 *
 * @param {string} html Rendered HTML.
 * @param {string} [source] Repository-relative source page.
 * @returns {string} HTML with local Markdown links resolved.
 */
export function rewriteLocalLinks(html, source = 'README.md') {
  const dom = new JSDOM(html, { includeNodeLocations: true });
  const edits = [];
  try {
    for (const anchor of dom.window.document.querySelectorAll('a[href]')) {
      const link = resolveMarkdownLink(anchor.getAttribute('href').trim(), source);
      if (!link) continue;
      const location = dom.nodeLocation(anchor)?.attrs?.href;
      if (!location) continue;
      const { startOffset, endOffset } = location;
      const quote = html[endOffset - 1] === "'" ? "'" : '"';
      const escaped = link.replaceAll('&', '&amp;').replaceAll(quote, quote === '"' ? '&quot;' : '&#39;');
      edits.push({ startOffset, endOffset, value: 'href=' + quote + escaped + quote });
    }
  } finally {
    dom.window.close();
  }
  for (const { startOffset, endOffset, value } of edits.sort((a, b) => b.startOffset - a.startOffset)) {
    html = html.slice(0, startOffset) + value + html.slice(endOffset);
  }
  return html;
}

/**
 * Build HTML documentation mirroring the original PowerShell workflow.
 *
 * @returns {Promise<void>} Resolves on success.
 */
async function main() {
  console.log(`Generating marked HTML files from ${MD_DIR}`);
  console.log(`Generating marked HTML files in ${DOCS_DIR}`);
  const header = await readFile(HEADER_PATH, 'utf8');
  const footer = await readFile(FOOTER_PATH, 'utf8');

  await renderMarkdownFiles(header, footer);
}

if (import.meta.main ?? resolve(process.argv[1] ?? '') === import.meta.filename) {
  main().catch((error) => {
    const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`Failed to generate marked HTML files: ${message}\n`);
    process.exitCode = 1;
  });
}
