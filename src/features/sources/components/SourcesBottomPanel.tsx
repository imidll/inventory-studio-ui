import { AlertCircle, AlertTriangle, CheckCircle2, Info, Terminal, Trash2 } from 'lucide-react';
import { formatSourceTimestamp, type SourcesFeedbackLevel } from '@/entities/source/types';
import { Button } from '@/shared/ui/Button';
import { useSourcesStore } from '@/store/sourcesStore';

function renderLevelIcon(level: SourcesFeedbackLevel) {
  switch (level) {
    case 'success':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-success-text)]" />;
    case 'warning':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />;
    case 'error':
      return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger-text)]" />;
    default:
      return <Info className="h-3.5 w-3.5 shrink-0 text-accent" />;
  }
}

export function SourcesBottomPanel() {
  const feedbackEntries = useSourcesStore((state) => state.feedbackEntries);
  const activeImportProgress = useSourcesStore((state) => state.activeImportProgress);
  const clearFeedback = useSourcesStore((state) => state.clearFeedback);

  if (!activeImportProgress && feedbackEntries.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
        <div className="m-auto flex items-center justify-center gap-2.5 text-xs text-text-secondary">
          <Terminal className="h-4 w-4 shrink-0 text-text-muted" />
          <span>Здесь отображаются ход импорта источников, результаты сохранения и предупреждения.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {activeImportProgress && (
        <div className="flex h-8 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-panel-subtle px-3 text-xs">
          <span className="truncate font-medium text-text-primary">
            Импорт: {activeImportProgress.label}
          </span>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-accent">
            {activeImportProgress.processedSheets} / {activeImportProgress.totalSheets}
          </span>
        </div>
      )}

      {feedbackEntries.length > 0 && (
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-border-subtle px-3">
          <span className="text-[11px] text-text-muted tabular-nums">
            События импорта и источников ({feedbackEntries.length})
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-5 px-1.5 text-[11px]"
            onClick={clearFeedback}
          >
            <Trash2 className="h-3 w-3" />
            <span>Очистить</span>
          </Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border-subtle">
        {feedbackEntries.map((entry) => (
          <div key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-start gap-2">
              <span className="mt-0.5">{renderLevelIcon(entry.level)}</span>
              <div className="min-w-0">
                <div className="font-medium text-text-primary">{entry.title}</div>
                {entry.details && (
                  <div className="mt-0.5 text-[11px] leading-snug text-text-secondary break-words">
                    {entry.details}
                  </div>
                )}
              </div>
            </div>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-text-muted">
              {formatSourceTimestamp(entry.createdAt)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
