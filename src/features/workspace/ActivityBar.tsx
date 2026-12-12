import { FileText, Grid2x2Plus, ShieldCheck } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/IconButton';
import type { WorkspaceSection } from '@/store/workspaceStore';

interface ActivityBarProps {
  activeSection: WorkspaceSection;
  explorerVisible: boolean;
  onSelectSection: (section: WorkspaceSection) => void;
}

const SECTIONS: Array<{
  id: WorkspaceSection;
  label: string;
  icon: typeof Grid2x2Plus;
}> = [
  { id: 'sources', label: 'Источники', icon: Grid2x2Plus },
  { id: 'audit', label: 'Аудит', icon: ShieldCheck },
  { id: 'reports', label: 'Отчёты', icon: FileText },
];

export function ActivityBar({
  activeSection,
  explorerVisible,
  onSelectSection,
}: ActivityBarProps) {
  return (
    <aside
      aria-label="Разделы рабочего пространства"
      className="flex w-[3.5rem] shrink-0 flex-col items-center gap-1.5 bg-app py-2"
    >
      {SECTIONS.map((section) => {
        const Icon = section.icon;
        const isCurrentSection = activeSection === section.id;
        const isSidebarOpenForSection = isCurrentSection && explorerVisible;

        return (
          <div key={section.id} className="relative flex w-full justify-center pl-1.5 pr-1">
            {isSidebarOpenForSection && (
              <span
                aria-hidden="true"
                className="absolute top-2 bottom-2 left-1 w-[0.1875rem] rounded-full bg-accent"
              />
            )}
            <IconButton
              size="xl"
              variant="plain"
              label={
                isSidebarOpenForSection
                  ? `${section.label} — скрыть панель`
                  : `${section.label} — открыть панель`
              }
              tooltipSide="right"
              aria-current={isCurrentSection ? 'page' : undefined}
              aria-pressed={isSidebarOpenForSection}
              onClick={() => onSelectSection(section.id)}
              className={cn(
                'rounded-[var(--radius-lg)] border',
                isCurrentSection
                  ? 'border-border-default bg-surface text-text-bright hover:border-border-default hover:bg-surface/75 hover:text-text-bright'
                  : 'border-transparent bg-transparent text-text-muted hover:border-transparent hover:bg-panel hover:text-text-primary'
              )}
              icon={<Icon className="h-5 w-5" strokeWidth={1.75} />}
            />
          </div>
        );
      })}
    </aside>
  );
}
