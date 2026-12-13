import type { AuditScenarioMode, AuditSeverity } from '@/entities/audit/types';
import type { TextSpan } from '@/features/audit/language/tokens';

export type AstExpression =
  | LiteralExpression
  | FieldReferenceExpression
  | UnaryExpression
  | BinaryExpression
  | IsNullExpression
  | InExpression
  | BetweenExpression
  | FunctionCallExpression
  | StarExpression;

interface LiteralExpression {
  kind: 'Literal';
  valueType: 'number' | 'string' | 'boolean' | 'null';
  value: number | string | boolean | null;
  raw: string;
  span: TextSpan;
}

export interface FieldReferenceExpression {
  kind: 'FieldReference';
  qualifier?: string;
  qualifierSpan?: TextSpan;
  columnName: string;
  columnSpan: TextSpan;
  span: TextSpan;
}

interface UnaryExpression {
  kind: 'UnaryExpression';
  operator: 'НЕ' | '-' | '+';
  operand: AstExpression;
  span: TextSpan;
}

export type BinaryOperator =
  | '*'
  | '/'
  | '%'
  | '+'
  | '-'
  | '='
  | '!='
  | '<>'
  | '>'
  | '>='
  | '<'
  | '<='
  | 'И'
  | 'ИЛИ'
  | 'СОДЕРЖИТ';

interface BinaryExpression {
  kind: 'BinaryExpression';
  operator: BinaryOperator;
  left: AstExpression;
  right: AstExpression;
  span: TextSpan;
}

interface IsNullExpression {
  kind: 'IsNull';
  expression: AstExpression;
  negated: boolean;
  span: TextSpan;
}

interface InExpression {
  kind: 'In';
  expression: AstExpression;
  negated: boolean;
  values: AstExpression[];
  span: TextSpan;
}

interface BetweenExpression {
  kind: 'Between';
  expression: AstExpression;
  low: AstExpression;
  high: AstExpression;
  span: TextSpan;
}

interface FunctionCallExpression {
  kind: 'FunctionCall';
  name: string;
  nameUpper: string;
  nameSpan: TextSpan;
  args: AstExpression[];
  span: TextSpan;
}

interface StarExpression {
  kind: 'Star';
  span: TextSpan;
}

export interface SourceReferenceNode {
  kind: 'SourceReference';
  fileName?: string;
  fileSpan?: TextSpan;
  sheetName: string;
  sheetSpan: TextSpan;
  alias?: string;
  aliasSpan?: TextSpan;
  span: TextSpan;
}

export interface JoinClauseNode {
  kind: 'JoinClause';
  joinType: 'inner' | 'left';
  source: SourceReferenceNode;
  condition?: AstExpression;
  hasOnKeyword: boolean;
  span: TextSpan;
}

export interface ComputeItemNode {
  kind: 'ComputeItem';
  expression: AstExpression;
  alias?: string;
  aliasSpan?: TextSpan;
  span: TextSpan;
}

export interface ProjectionItemNode {
  kind: 'Projection';
  expression: AstExpression;
  alias?: string;
  aliasSpan?: TextSpan;
  span: TextSpan;
}

export interface OrderByItemNode {
  kind: 'OrderByItem';
  expression: AstExpression;
  direction: 'asc' | 'desc';
  span: TextSpan;
}

interface BaseAuditDeclaration {
  mode: AuditScenarioMode;
  title: string;
  titleSpan: TextSpan;
  from?: SourceReferenceNode;
  joins: JoinClauseNode[];
  where?: { expression: AstExpression; span: TextSpan };
  groupBy?: { expressions: AstExpression[]; span: TextSpan };
  having?: { expression: AstExpression; span: TextSpan };
  check?: { expression: AstExpression; span: TextSpan };
  computes: ComputeItemNode[];
  select: ProjectionItemNode[];
  selectSpan?: TextSpan;
  severity?: {
    raw: string;
    parsed: AuditSeverity | null;
    valueSpan: TextSpan;
    span: TextSpan;
  };
  message?: {
    template: string;
    valueSpan: TextSpan;
    span: TextSpan;
  };
  orderBy: OrderByItemNode[];
  limit?: {
    value: number;
    valueSpan: TextSpan;
    span: TextSpan;
  };
  hasSemicolon: boolean;
  span: TextSpan;
}

export interface RuleDeclaration extends BaseAuditDeclaration {
  kind: 'RuleDeclaration';
  mode: 'rule';
}

export interface ReconciliationDeclaration extends BaseAuditDeclaration {
  kind: 'ReconciliationDeclaration';
  mode: 'reconciliation';
}

export interface FormulaDeclaration extends BaseAuditDeclaration {
  kind: 'FormulaDeclaration';
  mode: 'formula';
}

export type AuditAst = RuleDeclaration | ReconciliationDeclaration | FormulaDeclaration;
