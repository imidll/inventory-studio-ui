import {
  getReportVariableByKey,
  REPORT_VARIABLES,
  type ReportVariableDefinition,
} from '@/features/reports/lib/variables';

type ReportDiagnosticSeverity = 'error' | 'warning' | 'info';

interface ReportDiagnosticQuickFix {
  label: string;
  replacement: string;
}

export interface ReportDiagnostic {
  from: number;
  to: number;
  severity: ReportDiagnosticSeverity;
  message: string;
  quickFix?: ReportDiagnosticQuickFix;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);

  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j]!;
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j]!, dp[j - 1]!);
      }
      prev = temp;
    }
  }
  return dp[n]!;
}

function findClosestVariable(rawKey: string): ReportVariableDefinition | null {
  const normalized = rawKey.trim().toLowerCase();
  if (!normalized) return null;

  let best: ReportVariableDefinition | null = null;
  let bestScore = Infinity;

  for (const candidate of REPORT_VARIABLES) {
    const score = levenshtein(normalized, candidate.key.toLowerCase());
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best && bestScore <= 4 ? best : null;
}

function getInlineCodeRanges(line: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let tickCount = 0;
      while (i + tickCount < line.length && line[i + tickCount] === '`') {
        tickCount += 1;
      }
      const fence = '`'.repeat(tickCount);
      const closeIdx = line.indexOf(fence, i + tickCount);
      if (closeIdx !== -1) {
        ranges.push({ start: i, end: closeIdx + tickCount });
        i = closeIdx + tickCount;
        continue;
      }
      i += tickCount;
      continue;
    }
    i += 1;
  }
  return ranges;
}

function isOffsetInRanges(
  offset: number,
  ranges: Array<{ start: number; end: number }>
): boolean {
  return ranges.some((r) => offset >= r.start && offset < r.end);
}

function countTableColumns(line: string): number {
  let trimmed = line.trim();
  if (!trimmed.includes('|')) return 0;
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
    trimmed = trimmed.slice(0, -1);
  }
  let count = 1;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '|' && trimmed[i - 1] !== '\\') {
      count += 1;
    }
  }
  return count;
}

function isTableDelimiterRow(line: string): boolean {
  return /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*(?:\s*:?-{3,}:?\s*)?\|?\s*$/.test(line);
}

export function analyzeReportMarkdownDiagnostics(text: string): ReportDiagnostic[] {
  const diagnostics: ReportDiagnostic[] = [];
  const rawLines = text.split('\n');

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let fenceStartOffset = 0;
  let fenceEndOffset = 0;

  let lineOffset = 0;
  const lineEntries: Array<{
    line: string;
    cleanLine: string;
    from: number;
    to: number;
    inFence: boolean;
  }> = [];

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const rawLine = rawLines[idx] ?? '';
    const cleanLine = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    const from = lineOffset;
    const to = lineOffset + cleanLine.length;

    const fenceMatch = cleanLine.match(/^\s*(`{3,}|~{3,})(.*)$/);
    let lineIsInsideFence = inFence;

    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '';
      const ch = marker[0] ?? '';
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = marker.length;
        fenceStartOffset = from;
        fenceEndOffset = to;
        lineIsInsideFence = true;
      } else if (
        ch === fenceChar &&
        marker.length >= fenceLen &&
        (fenceMatch[2] ?? '').trim() === ''
      ) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
        lineIsInsideFence = true;
      }
    }

    lineEntries.push({
      line: rawLine,
      cleanLine,
      from,
      to,
      inFence: lineIsInsideFence,
    });

    lineOffset += rawLine.length + 1;
  }

  if (inFence) {
    diagnostics.push({
      from: fenceStartOffset,
      to: Math.max(fenceStartOffset + 1, fenceEndOffset),
      severity: 'warning',
      message: 'Незакрытый блок кода: добавьте закрывающий маркер ``` (или ~~~).',
    });
  }

  // Variable & incomplete link diagnostics per line outside fenced code blocks
  for (const entry of lineEntries) {
    if (entry.inFence) continue;
    const { cleanLine, from } = entry;
    const codeRanges = getInlineCodeRanges(cleanLine);

    let cursor = 0;
    while (cursor < cleanLine.length) {
      const openIdx = cleanLine.indexOf('{{', cursor);
      if (openIdx === -1) break;

      if (isOffsetInRanges(openIdx, codeRanges)) {
        cursor = openIdx + 2;
        continue;
      }

      const closeIdx = cleanLine.indexOf('}}', openIdx + 2);
      const nextOpenIdx = cleanLine.indexOf('{{', openIdx + 2);

      if (closeIdx === -1 || (nextOpenIdx !== -1 && nextOpenIdx < closeIdx)) {
        const tail = cleanLine.slice(openIdx + 2);
        // Avoid noisy squiggle immediately when user just typed '{{'
        if (tail.length > 0) {
          const endPos =
            nextOpenIdx !== -1 && nextOpenIdx < (closeIdx === -1 ? Infinity : closeIdx)
              ? nextOpenIdx
              : cleanLine.length;
          diagnostics.push({
            from: from + openIdx,
            to: from + Math.max(openIdx + 2, endPos),
            severity: 'warning',
            message: 'Незакрытый маркер переменной: добавьте закрывающие скобки «}}».',
          });
        }
        cursor = openIdx + 2;
        continue;
      }

      const key = cleanLine.slice(openIdx + 2, closeIdx).trim();
      const absFrom = from + openIdx;
      const absTo = from + closeIdx + 2;

      if (!key) {
        diagnostics.push({
          from: absFrom,
          to: absTo,
          severity: 'warning',
          message: 'Пустой маркер переменной «{{}}». Укажите имя переменной.',
        });
      } else {
        const known = getReportVariableByKey(key);
        if (!known) {
          const closest = findClosestVariable(key);
          diagnostics.push({
            from: absFrom,
            to: absTo,
            severity: 'warning',
            message: `Неизвестная переменная «{{${key}}}».`,
            quickFix: closest
              ? {
                  label: `Заменить на ${closest.token}`,
                  replacement: closest.token,
                }
              : undefined,
          });
        } else if (known.availability === 'stage4') {
          diagnostics.push({
            from: absFrom,
            to: absTo,
            severity: 'info',
            message: `Переменная «{{${key}}}» зарезервирована: данные станут доступны после реализации панели «Аудит» (Этап 4).`,
          });
        }
      }

      cursor = closeIdx + 2;
    }

    // Incomplete link: [text](url without ')'
    const incompleteLinkRegex = /\[[^\]]+\]\([^)\s]*$/g;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = incompleteLinkRegex.exec(cleanLine)) !== null) {
      if (isOffsetInRanges(linkMatch.index, codeRanges)) continue;
      diagnostics.push({
        from: from + linkMatch.index,
        to: from + linkMatch.index + linkMatch[0].length,
        severity: 'warning',
        message: 'Незавершённая ссылка Markdown: не хватает закрывающей скобки «)».',
      });
    }
  }

  // Markdown GFM table column consistency checks
  for (let i = 0; i < lineEntries.length - 1; i += 1) {
    const header = lineEntries[i]!;
    const separator = lineEntries[i + 1]!;
    if (header.inFence || separator.inFence) continue;
    if (!header.cleanLine.includes('|') || !isTableDelimiterRow(separator.cleanLine)) {
      continue;
    }

    const headerCols = countTableColumns(header.cleanLine);
    const sepCols = countTableColumns(separator.cleanLine);

    if (headerCols > 0 && sepCols > 0 && headerCols !== sepCols) {
      diagnostics.push({
        from: separator.from,
        to: Math.max(separator.from + 1, separator.to),
        severity: 'warning',
        message: `Количество столбцов разделителя таблицы (${sepCols}) не совпадает с заголовком (${headerCols}).`,
      });
    }

    let rowIdx = i + 2;
    while (rowIdx < lineEntries.length) {
      const rowEntry = lineEntries[rowIdx]!;
      if (rowEntry.inFence || rowEntry.cleanLine.trim() === '' || !rowEntry.cleanLine.includes('|')) {
        break;
      }
      const rowCols = countTableColumns(rowEntry.cleanLine);
      if (rowCols !== headerCols) {
        diagnostics.push({
          from: rowEntry.from,
          to: Math.max(rowEntry.from + 1, rowEntry.to),
          severity: 'warning',
          message: `Количество столбцов в строке таблицы (${rowCols}) не совпадает с заголовком (${headerCols}).`,
        });
      }
      rowIdx += 1;
    }

    i = rowIdx - 1;
  }

  return diagnostics;
}
