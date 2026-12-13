import { formatBracketIdentifier } from '@/features/audit/adapters/sourceSchemaAdapter';
import type {
  AstExpression,
  AuditAst,
  SourceReferenceNode,
} from '@/features/audit/language/ast';
import { parseAuditDsl } from '@/features/audit/language/parser';

function escapeSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

function escapeDoubleQuoted(value: string): string {
  return value.replace(/"/g, '""');
}

function formatSourceRef(node: SourceReferenceNode): string {
  const sheet = formatBracketIdentifier(node.sheetName);
  const srcPart = node.fileName ? `${formatBracketIdentifier(node.fileName)}.${sheet}` : sheet;
  return node.alias ? `${srcPart} КАК ${node.alias}` : srcPart;
}

function needsParens(parent: AstExpression, child: AstExpression, isRight: boolean): boolean {
  if (parent.kind !== 'BinaryExpression' || child.kind !== 'BinaryExpression') {
    return false;
  }
  const prec = (op: string) => {
    if (op === 'ИЛИ') return 1;
    if (op === 'И') return 2;
    if (
      op === '=' ||
      op === '!=' ||
      op === '<>' ||
      op === '>' ||
      op === '>=' ||
      op === '<' ||
      op === '<=' ||
      op === 'СОДЕРЖИТ'
    ) {
      return 3;
    }
    if (op === '+' || op === '-') return 4;
    if (op === '*' || op === '/' || op === '%') return 5;
    return 6;
  };
  const pParent = prec(parent.operator);
  const pChild = prec(child.operator);
  if (pChild < pParent) return true;
  if (pChild === pParent && isRight && (parent.operator === '-' || parent.operator === '/' || parent.operator === '%')) {
    return true;
  }
  return false;
}

function formatExpression(expr: AstExpression): string {
  switch (expr.kind) {
    case 'Literal':
      if (expr.valueType === 'string') return `'${escapeSingleQuoted(String(expr.value))}'`;
      if (expr.valueType === 'number') return expr.raw || String(expr.value);
      if (expr.valueType === 'boolean') return expr.value ? 'ИСТИНА' : 'ЛОЖЬ';
      return 'NULL';

    case 'Star':
      return '*';

    case 'FieldReference': {
      const colPart = formatBracketIdentifier(expr.columnName);
      return expr.qualifier ? `${expr.qualifier}.${colPart}` : colPart;
    }

    case 'UnaryExpression': {
      const inner = formatExpression(expr.operand);
      if (expr.operator === 'НЕ') {
        const wrapped =
          expr.operand.kind === 'BinaryExpression' ? `(${inner})` : inner;
        return `НЕ ${wrapped}`;
      }
      const wrapped =
        expr.operand.kind === 'BinaryExpression' ? `(${inner})` : inner;
      return `${expr.operator}${wrapped}`;
    }

    case 'BinaryExpression': {
      const leftStr = formatExpression(expr.left);
      const rightStr = formatExpression(expr.right);
      const left = needsParens(expr, expr.left, false) ? `(${leftStr})` : leftStr;
      const right = needsParens(expr, expr.right, true) ? `(${rightStr})` : rightStr;
      return `${left} ${expr.operator} ${right}`;
    }

    case 'IsNull':
      return `${formatExpression(expr.expression)} ${expr.negated ? 'ЕСТЬ НЕ NULL' : 'ЕСТЬ NULL'}`;

    case 'In': {
      const list = expr.values.map(formatExpression).join(', ');
      return `${formatExpression(expr.expression)} ${expr.negated ? 'НЕ В' : 'В'} (${list})`;
    }

    case 'Between':
      return `${formatExpression(expr.expression)} МЕЖДУ ${formatExpression(expr.low)} И ${formatExpression(expr.high)}`;

    case 'FunctionCall': {
      const args = expr.args.map(formatExpression).join(', ');
      return `${expr.nameUpper}(${args})`;
    }
  }
}

function formatAuditAst(ast: AuditAst): string {
  const lines: string[] = [];
  const keyword =
    ast.mode === 'reconciliation'
      ? 'СВЕРКА'
      : ast.mode === 'formula'
        ? 'ФОРМУЛА'
        : 'ПРАВИЛО';

  lines.push(`${keyword} "${escapeDoubleQuoted(ast.title)}"`);

  if (ast.from) {
    lines.push(`ИЗ ${formatSourceRef(ast.from)}`);
  }

  for (const join of ast.joins) {
    const joinKw = join.joinType === 'left' ? 'ЛЕВОЕ СОЕДИНЕНИЕ' : 'СОЕДИНИТЬ';
    lines.push(`${joinKw} ${formatSourceRef(join.source)}`);
    if (join.condition) {
      lines.push(`    ПО ${formatExpression(join.condition)}`);
    }
  }

  if (ast.where) {
    lines.push(`ГДЕ ${formatExpression(ast.where.expression)}`);
  }

  if (ast.groupBy && ast.groupBy.expressions.length > 0) {
    lines.push(
      `СГРУППИРОВАТЬ ПО ${ast.groupBy.expressions.map(formatExpression).join(', ')}`
    );
  }

  if (ast.having) {
    lines.push(`ИМЕЮЩИЕ ${formatExpression(ast.having.expression)}`);
  }

  if (ast.computes.length > 0) {
    lines.push('ВЫЧИСЛИТЬ');
    ast.computes.forEach((item, idx) => {
      const comma = idx < ast.computes.length - 1 ? ',' : '';
      const aliasPart = item.alias ? ` КАК ${formatBracketIdentifier(item.alias)}` : '';
      lines.push(`    ${formatExpression(item.expression)}${aliasPart}${comma}`);
    });
  }

  if (ast.check) {
    lines.push(`ПРОВЕРИТЬ ${formatExpression(ast.check.expression)}`);
  }

  if (ast.select.length > 0) {
    lines.push('ВЫБРАТЬ');
    ast.select.forEach((item, idx) => {
      const comma = idx < ast.select.length - 1 ? ',' : '';
      const aliasPart = item.alias ? ` КАК ${formatBracketIdentifier(item.alias)}` : '';
      lines.push(`    ${formatExpression(item.expression)}${aliasPart}${comma}`);
    });
  }

  if (ast.severity) {
    lines.push(`ВАЖНОСТЬ '${escapeSingleQuoted(ast.severity.raw)}'`);
  }

  if (ast.message) {
    lines.push(`СООБЩЕНИЕ '${escapeSingleQuoted(ast.message.template)}'`);
  }

  if (ast.orderBy.length > 0) {
    const orderItems = ast.orderBy.map((item) => {
      const dir = item.direction === 'desc' ? 'ПО УБЫВАНИЮ' : 'ПО ВОЗРАСТАНИЮ';
      return `${formatExpression(item.expression)} ${dir}`;
    });
    lines.push(`СОРТИРОВАТЬ ПО ${orderItems.join(', ')}`);
  }

  if (ast.limit) {
    lines.push(`ОГРАНИЧИТЬ ${ast.limit.value}`);
  }

  const body = lines.join('\n');
  return `${body};`;
}

export function formatAuditDsl(
  sourceText: string
): { ok: true; formatted: string } | { ok: false; reason: string } {
  const parsed = parseAuditDsl(sourceText);
  if (!parsed.ast) {
    return {
      ok: false,
      reason: 'Исправьте критические синтаксические ошибки перед форматированием.',
    };
  }
  const hasLexOrFatalSyntaxError = parsed.diagnostics.some(
    (d) => d.code === 'LEX_ERROR' || d.code === 'SYNTAX_UNEXPECTED_TOKEN'
  );
  if (hasLexOrFatalSyntaxError) {
    return {
      ok: false,
      reason: 'Невозможно отформатировать код с незакрытыми кавычками, скобками или неизвестными символами.',
    };
  }

  const leadingComments = parsed.comments
    .filter((c) => c.span.from < parsed.ast!.span.from)
    .map((c) => c.lexeme);
  const trailingComments = parsed.comments
    .filter((c) => c.span.from >= parsed.ast!.span.from)
    .map((c) => c.lexeme);

  const formattedBody = formatAuditAst(parsed.ast);
  const parts: string[] = [];
  if (leadingComments.length > 0) {
    parts.push(leadingComments.join('\n'));
  }
  parts.push(formattedBody);
  if (trailingComments.length > 0) {
    parts.push(trailingComments.join('\n'));
  }

  return { ok: true, formatted: `${parts.join('\n')}\n` };
}
