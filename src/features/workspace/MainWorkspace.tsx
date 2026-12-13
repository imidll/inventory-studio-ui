import type { ReactNode } from 'react';
import { FileText, Grid2x2Plus, ShieldCheck } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { TabMenu } from '@/features/workspace/TabMenu';
import type { WorkspaceSection } from '@/store/workspaceStore';

interface MainWorkspaceProps {
  activeSection: WorkspaceSection;
  workspaceSlot?: ReactNode;
}

const SECTION_DESCRIPTIONS: Record<
  WorkspaceSection,
  {
    title: string;
    purpose: string;
    nextStep: string;
    icon: typeof Grid2x2Plus;
  }
> = {
  sources: {
    title: 'Область «Источники»',
    purpose:
      'Предназначена для подключения реестров, табличных файлов и сопоставления структуры входных данных проекта.',
    nextStep: 'Инструменты работы с источниками будут добавлены на следующем этапе.',
    icon: Grid2x2Plus,
  },
  audit: {
    title: 'Область «Аудит»',
    purpose:
      'Предназначена для настройки правил проверки, выявления расхождений между реестрами и разбора замечаний.',
    nextStep: 'Инструменты проверок и правил аудита появятся на соответствующем этапе.',
    icon: ShieldCheck,
  },
  reports: {
    title: 'Область «Отчёты»',
    purpose:
      'Предназначена для подготовки итоговых документов, сводных представлений и выгрузки результатов сверки.',
    nextStep: 'Конструктор и формирование отчётов будут добавлены на этапе отчётности.',
    icon: FileText,
  },
};

export function MainWorkspace({
  activeSection,
  workspaceSlot,
}: MainWorkspaceProps) {
  const meta = SECTION_DESCRIPTIONS[activeSection];
  const Icon = meta.icon;

  return (
    <main
      aria-label={meta.title}
      className={cn(
        'flex min-h-0 min-w-[20rem] flex-1 flex-col overflow-hidden',
        !workspaceSlot &&
          'rounded-[var(--radius-lg)] border border-border-subtle bg-panel shadow-[var(--shadow-sm)]'
      )}
    >
      {workspaceSlot ?? (
        <>
          <TabMenu
            ariaLabel={`Открытые вкладки раздела «${meta.title}»`}
            items={[]}
            onSelect={() => {}}
            onClose={() => {}}
          />
          <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div className="m-auto w-full max-w-md text-center">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-secondary">
                <Icon className="h-[1.125rem] w-[1.125rem]" />
              </div>

              <div className="mt-3 space-y-1">
                <h1 className="text-sm text-text-primary">{meta.title}</h1>
                <p className="text-xs leading-relaxed text-text-secondary">{meta.purpose}</p>
              </div>

              <div className="mt-3 border-t border-border-subtle pt-2.5 text-[0.6875rem] leading-relaxed text-text-muted">
                {meta.nextStep}
              </div>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
