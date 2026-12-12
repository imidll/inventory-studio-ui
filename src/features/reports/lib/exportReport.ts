import {
  resolveReportVariables,
  type ReportVariableContext,
} from '@/features/reports/lib/variables';

export type MarkdownExportMode = 'resolved' | 'source';

export function buildExportMarkdownContent(
  rawMarkdown: string,
  context: ReportVariableContext,
  mode: MarkdownExportMode
): string {
  if (mode === 'source') {
    return rawMarkdown;
  }
  return resolveReportVariables(rawMarkdown, context, 'export').resolvedMarkdown;
}

export function downloadReportMarkdown(filename: string, content: string): void {
  const normalizedName = filename.toLowerCase().endsWith('.md')
    ? filename
    : `${filename}.md`;
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = normalizedName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyReportHtmlToClipboard(sanitizedHtml: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(sanitizedHtml);
    return true;
  } catch {
    return false;
  }
}
