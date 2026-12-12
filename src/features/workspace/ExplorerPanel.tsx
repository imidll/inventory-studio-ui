import type { ReactNode } from 'react';
import { FileText, Grid2x2Plus, ShieldCheck } from 'lucide-react';
import type { WorkspaceSection } from '@/store/workspaceStore';

interface ExplorerPanelProps {
  activeSection: WorkspaceSection;
  width: number;
  headerActions?: ReactNode;
  children?: ReactNode;
}

const EXPLORER_META: Record<
  WorkspaceSection,
  { title: string; emptyText: string; icon: typeof Grid2x2Plus }
> = {
  sources: {
    title: 'Источники',
    emptyText: 'Здесь будут располагаться файлы, реестры и подключённые источники.',
    icon: Grid2x2Plus,
  },
  audit: {
    title: 'Аудит',
    emptyText: 'Здесь будут правила, проверки и объекты аудита.',
    icon: ShieldCheck,
  },
  reports: {
    title: 'Отчёты',
    emptyText: 'Здесь будут документы и подготовленные отчёты.',
    icon: FileText,
  },
};

export function ExplorerPanel({
  activeSection,
  width,
  headerActions,
  children,
}: ExplorerPanelProps) {
  const meta = EXPLORER_META[activeSection];
  const Icon = meta.icon;

  return (
    <aside
      aria-label={`Проводник: ${meta.title}`}
      style={{ width: `${width / 16}rem` }}
      className="flex shrink-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-border-subtle bg-panel shadow-[var(--shadow-sm)]"
    >
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-3">
        <span className="truncate text-[0.6875rem] tracking-wide text-text-secondary uppercase">
          {meta.title}
        </span>
        {headerActions}
      </div>

      {children ?? (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-4 py-5 text-center">
          <div className="m-auto flex flex-col items-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
              <Icon className="h-[1.125rem] w-[1.125rem]" />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-text-secondary">{meta.emptyText}</p>
          </div>
        </div>
      )}
    </aside>
  );
}
