import DOMPurify from 'isomorphic-dompurify';
import { Marked, Renderer } from 'marked';
import { slugify } from '../catalog/slug.ts';

export interface TocHeading {
  readonly id: string;
  readonly text: string;
  readonly level: 2 | 3;
}

export interface RenderedMarkdown {
  readonly html: string;
  readonly toc: readonly TocHeading[];
}

const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'br', 'hr',
  'ul', 'ol', 'li',
  'blockquote', 'pre', 'code',
  'strong', 'em', 'del', 'sup', 'sub',
  'a', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
];

const ALLOWED_ATTR = [
  'href', 'title', 'rel', 'target', 'id',
  'src', 'alt', 'width', 'height', 'loading',
  'colspan', 'rowspan',
];

const SAFE_URL_RE = /^(?:https?:\/\/|mailto:|\/(?!\/)|#)/i;

function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Strip ASCII control chars / whitespace that browsers ignore inside schemes (e.g. `java\tscript:`)
  const stripped = trimmed.replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!stripped) return false;
  if (stripped.startsWith('//') || stripped.includes('\\')) return false;
  return SAFE_URL_RE.test(stripped);
}

/**
 * Strips basic markdown tokens to derive a plain-text heading label for TOC entries.
 */
function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]+/g, '')
    .replace(/<[^>]*>/g, '')
    .trim();
}

export function estimateReadingMinutes(markdown: string | null | undefined): number {
  const text = (markdown ?? '').trim();
  if (!text) return 1;
  const words = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.min(120, Math.ceil(words / 200)));
}

/**
 * Converts untrusted Markdown to sanitized HTML on the server using `marked` + `DOMPurify`
 * with a strict allow-list (`PRD §11.1`):
 * - Rejects `<script>`, `<iframe>`, `<svg>`, `<style>`, `<form>`, `on*`, and `javascript:`/`data:` URLs.
 * - Generates unique slugified `id` attributes on `<h2>`/`<h3>` for automatic Table of Contents.
 */
export function renderSafeMarkdown(markdown: string | null | undefined): RenderedMarkdown {
  const source = typeof markdown === 'string' ? markdown : '';
  if (!source.trim()) {
    return { html: '', toc: [] };
  }

  const toc: TocHeading[] = [];
  const usedIds = new Map<string, number>();

  const allocateId = (rawText: string): string => {
    const base = slugify(rawText, 64) || 'section';
    const seen = usedIds.get(base) ?? 0;
    usedIds.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };

  const renderer = new Renderer();
  renderer.html = () => ''; // Never pass raw HTML blocks through Markdown parser
  renderer.heading = function (token) {
    const depth = token.depth;
    const innerHtml = this.parser.parseInline(token.tokens);
    const plain = stripInlineMarkdown(token.text);
    const id = allocateId(plain);
    if (depth === 2 || depth === 3) {
      toc.push({ id, text: plain, level: depth });
    }
    return `<h${depth} id="${id}">${innerHtml}</h${depth}>\n`;
  };
  renderer.link = function (token) {
    const innerHtml = this.parser.parseInline(token.tokens);
    const href = token.href ?? '';
    if (!isSafeUrl(href)) {
      return innerHtml;
    }
    const isExternal = /^https?:\/\//i.test(href.trim());
    const escapedHref = href.replace(/"/g, '&quot;');
    const titleAttr = token.title ? ` title="${token.title.replace(/"/g, '&quot;')}"` : '';
    const extAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer nofollow"' : '';
    return `<a href="${escapedHref}"${titleAttr}${extAttrs}>${innerHtml}</a>`;
  };
  renderer.image = function (token) {
    const src = token.href ?? '';
    if (!isSafeUrl(src) || /^mailto:/i.test(src.trim()) || src.trim().startsWith('#')) {
      return '';
    }
    const escapedSrc = src.replace(/"/g, '&quot;');
    const escapedAlt = (token.text ?? '').replace(/"/g, '&quot;');
    const titleAttr = token.title ? ` title="${token.title.replace(/"/g, '&quot;')}"` : '';
    return `<img src="${escapedSrc}" alt="${escapedAlt}" loading="lazy"${titleAttr} />`;
  };

  const parser = new Marked({
    gfm: true,
    breaks: false,
    renderer,
  });

  const rawHtml = parser.parse(source, { async: false }) as string;

  // Enforce strict URL allow-list post-parse inside DOMPurify as defense-in-depth.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.hasAttribute('href')) {
      const href = node.getAttribute('href') ?? '';
      if (!isSafeUrl(href)) {
        node.removeAttribute('href');
      } else if (/^https?:\/\//i.test(href.trim())) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer nofollow');
      }
    }
    if (node.hasAttribute('src')) {
      const src = node.getAttribute('src') ?? '';
      if (!isSafeUrl(src) || /^mailto:/i.test(src.trim()) || src.trim().startsWith('#')) {
        node.removeAttribute('src');
      }
    }
  });

  let cleanHtml: string;
  try {
    cleanHtml = DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      ALLOW_UNKNOWN_PROTOCOLS: false,
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select'],
      FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'srcdoc'],
    });
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes');
  }

  return { html: cleanHtml, toc };
}
