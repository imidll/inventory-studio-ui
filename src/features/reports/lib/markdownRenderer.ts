import DOMPurify from 'dompurify';
import { Marked, type Tokens } from 'marked';
import {
  resolveReportVariables,
  type ReportVariableContext,
  type VariableResolutionItem,
} from '@/features/reports/lib/variables';

interface MarkdownHeadingItem {
  id: string;
  level: 1 | 2 | 3 | 4;
  text: string;
  lineNumber: number;
}

export interface RenderedReportPreview {
  html: string;
  outline: MarkdownHeadingItem[];
  variables: VariableResolutionItem[];
  reservedAuditTokens: string[];
  unknownTokens: string[];
  unsetMetadataTokens: string[];
}

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function isSafeHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed, 'https://localhost');
    if (trimmed.indexOf(':') === -1) return true;
    return SAFE_PROTOCOLS.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripInlineMarkdownFormatting(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    .trim();
}

function extractMarkdownOutline(markdown: string): MarkdownHeadingItem[] {
  const lines = markdown.split(/\r?\n/);
  const items: MarkdownHeadingItem[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '';
      const ch = marker[0] ?? '';
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = marker.length;
      } else if (
        ch === fenceChar &&
        marker.length >= fenceLen &&
        (fenceMatch[2] ?? '').trim() === ''
      ) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }

    if (inFence) continue;

    const headingMatch = line.match(/^\s{0,3}(#{1,4})(?:\s+|$)(.+?)\s*#*\s*$/);
    if (!headingMatch) continue;

    const level = headingMatch[1]!.length as 1 | 2 | 3 | 4;
    const cleanedText = stripInlineMarkdownFormatting(headingMatch[2] ?? '');
    if (!cleanedText) continue;

    const index = items.length;
    items.push({
      id: `rep-h-${index}`,
      level,
      text: cleanedText,
      lineNumber: i + 1,
    });
  }

  return items;
}

const REPORT_ALLOWED_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'ul',
  'ol',
  'li',
  'input',
  'blockquote',
  'pre',
  'code',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'span',
];

const REPORT_ALLOWED_ATTR = [
  'id',
  'href',
  'title',
  'target',
  'rel',
  'class',
  'type',
  'checked',
  'disabled',
  'align',
];

let purifyConfigured = false;

function getConfiguredPurifier() {
  if (!purifyConfigured && typeof DOMPurify.addHook === 'function') {
    purifyConfigured = true;
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A') {
        const href = node.getAttribute('href') ?? '';
        if (!isSafeHref(href)) {
          node.removeAttribute('href');
        } else if (!href.startsWith('#')) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
      }

      if (node.tagName === 'INPUT') {
        const type = node.getAttribute('type');
        if (type !== 'checkbox') {
          node.remove();
        } else {
          node.setAttribute('disabled', '');
        }
      }

      if (node.hasAttribute('class')) {
        const cls = node.getAttribute('class') ?? '';
        const allowedClasses = cls
          .split(/\s+/)
          .filter(
            (token) =>
              token === 'report-token-pending' || token === 'report-token-pending-note'
          );
        if (allowedClasses.length > 0) {
          node.setAttribute('class', allowedClasses.join(' '));
        } else {
          node.removeAttribute('class');
        }
      }
    });
  }
  return DOMPurify;
}

function createReportMarkedInstance() {
  let headingCounter = 0;

  const instance = new Marked({
    gfm: true,
    breaks: false,
  });

  instance.use({
    renderer: {
      heading({ tokens, depth }: Tokens.Heading): string {
        const body = this.parser.parseInline(tokens);
        if (depth <= 4) {
          const id = `rep-h-${headingCounter}`;
          headingCounter += 1;
          return `<h${depth} id="${id}">${body}</h${depth}>\n`;
        }
        return `<h${depth}>${body}</h${depth}>\n`;
      },
      link({ href, title, tokens }: Tokens.Link): string {
        const text = this.parser.parseInline(tokens);
        if (!href || !isSafeHref(href)) {
          return `<span>${text}</span>`;
        }
        const safeHref = escapeHtmlAttr(href);
        const titleAttr = title ? ` title="${escapeHtmlAttr(title)}"` : '';
        if (href.startsWith('#')) {
          return `<a href="${safeHref}"${titleAttr}>${text}</a>`;
        }
        return `<a href="${safeHref}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
      },
      image({ text }: Tokens.Image): string {
        // Disallow remote arbitrary image tracking/XSS; show safe alt text fallback
        const safeText = escapeHtmlAttr(text || 'Изображение');
        return `<span>[${safeText}]</span>`;
      },
    },
  });

  return instance;
}

function sanitizeReportHtml(rawHtml: string): string {
  const purifier = getConfiguredPurifier();
  if (typeof purifier.sanitize === 'function') {
    return purifier.sanitize(rawHtml, {
      ALLOWED_TAGS: REPORT_ALLOWED_TAGS,
      ALLOWED_ATTR: REPORT_ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'svg', 'math'],
      FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover'],
    });
  }
  return rawHtml;
}

export function renderReportPreview(
  markdown: string,
  context: ReportVariableContext
): RenderedReportPreview {
  const outline = extractMarkdownOutline(markdown);
  const resolved = resolveReportVariables(markdown, context, 'preview');
  const markedInstance = createReportMarkedInstance();
  const rawHtml = markedInstance.parse(resolved.resolvedMarkdown, { async: false });
  const html = sanitizeReportHtml(typeof rawHtml === 'string' ? rawHtml : '');

  return {
    html,
    outline,
    variables: resolved.items,
    reservedAuditTokens: resolved.reservedAuditTokens,
    unknownTokens: resolved.unknownTokens,
    unsetMetadataTokens: resolved.unsetMetadataTokens,
  };
}
