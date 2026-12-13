import {
  formatBracketIdentifier,
  type AuditProjectSchema,
} from '@/features/audit/adapters/sourceSchemaAdapter';

export function adaptAuditTemplateToProjectSchema(
  code: string,
  schema: AuditProjectSchema
): string {
  const first = schema.datasets[0];
  if (!first) return code;
  const second = schema.datasets[1] ?? first;

  const firstRef = `${formatBracketIdentifier(first.fileName)}.${formatBracketIdentifier(first.datasetName)}`;
  const secondRef = `${formatBracketIdentifier(second.fileName)}.${formatBracketIdentifier(second.datasetName)}`;

  return code
    .replaceAll('[Файл.xlsx].[Лист]', firstRef)
    .replaceAll('[Учёт.xlsx].[Лист1]', firstRef)
    .replaceAll('[Основной.xlsx].[Лист1]', firstRef)
    .replaceAll('[Факт.xlsx].[Лист2]', secondRef)
    .replaceAll('[Справочник.csv].[Лист2]', secondRef);
}
