/**
 * @file buntest/updateHtmls.test.ts
 * @description Tests the local link conversion in the documentation generator.
 * @author Luca Liguori
 */

import { describe, expect, test } from 'bun:test';

import { Marked } from 'marked';

const { rewriteLocalLinks }: { rewriteLocalLinks: (html: string, source?: string) => string } = await import(new URL('../scripts/update-htmls.mjs', import.meta.url).href);

describe('rewriteLocalLinks', () => {
  test('should convert local Markdown paths and preserve labels, queries and fragments', () => {
    const markdown = '[README.md](README.md) [Guide](./README-DEV.md#intro) [Changes](CHANGELOG.md?ref=other.md#top) [Root](/README.md)';
    const html = rewriteLocalLinks(new Marked().parse(markdown, { async: false }));

    expect(html).toContain('<a href="README.html">README.md</a>');
    expect(html).toContain('<a href="./README-DEV.html#intro">Guide</a>');
    expect(html).toContain('<a href="CHANGELOG.html?ref=other.md#top">Changes</a>');
    expect(html).toContain('<a href="/README.html">Root</a>');
    expect(rewriteLocalLinks(html)).toBe(html);
  });

  test('should resolve links relative to the source and output directories', () => {
    const camera = 'packages/core/src/behaviors/Camera.md';
    expect(rewriteLocalLinks(`<a href="../${camera}">Camera</a>`, 'reflector/Reflector.md')).toBe('<a href="../Camera.html">Camera</a>');
    expect(rewriteLocalLinks('<a href="../../../../README.md">Home</a>', camera)).toBe('<a href="README.html">Home</a>');
  });

  test('should point existing unrendered files to GitHub and leave unknown files alone', () => {
    const html = '<a href="../AGENTS.md?one=1&amp;two=2#rules">Rules</a>';
    expect(rewriteLocalLinks(html, 'reflector/Reflector.md')).toBe('<a href="https://github.com/Luligu/matterbridge/blob/main/AGENTS.md?one=1&amp;two=2#rules">Rules</a>');
    const unknown = '<a href="missing.md">Missing</a><a href="%ZZ.md">Malformed</a><a href="../README.md">Outside</a>';
    expect(rewriteLocalLinks(unknown)).toBe(unknown);
  });

  test('should preserve code, filenames, images and external links', () => {
    const markdown = [
      'README.md and `AGENTS.md` and `.agents/skills/chip-tool/SKILL.md`',
      '```html\n<a href="README.md">README.md</a>\n```',
      '![image](README.md) [GitHub](https://github.com/example/project/blob/main/README.md#usage) [CDN](//example.org/README.md)',
      '[Email](mailto:contact@example.md) [Query](?file=README.md) [Section](#example.md) [Other](file.md.txt)',
    ].join('\n\n');
    const html = new Marked().parse(markdown, { async: false });

    expect(rewriteLocalLinks(html)).toBe(html);
  });

  test('should change only the href attribute of an HTML anchor', () => {
    const html = `<a data-href="AGENTS.md" title="See README.md" href='  README.MD '>README.md</a>`;
    expect(rewriteLocalLinks(html)).toBe(`<a data-href="AGENTS.md" title="See README.md" href='README.html'>README.md</a>`);
    expect(rewriteLocalLinks('<a href=README.md>Home</a>')).toBe('<a href="README.html">Home</a>');
  });

  test('should preserve anchor-like strings in comments and scripts', () => {
    const html = `<!-- <a href="README.md"> --><script>const text = '<a href="README.md">';</script>`;
    expect(rewriteLocalLinks(html)).toBe(html);
  });
});
