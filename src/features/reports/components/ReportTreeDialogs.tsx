import { useState, type FormEvent } from 'react';
import { BookmarkPlus, Save, Trash2 } from 'lucide-react';
import { normalizeReportMetadataText } from '@/entities/report/types';
import { AlertDialog } from '@/shared/ui/AlertDialog';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Input } from '@/shared/ui/Input';
import { Textarea } from '@/shared/ui/Textarea';

export type DeleteReportConfirmTarget =
  | {
      kind: 'folder';
      name: string;
      affectedDocsCount: number;
    }
  | {
      kind: 'document';
      name: string;
    }
  | {
      kind: 'multi';
      foldersCount: number;
      docsCount: number;
    }
  | {
      kind: 'templates';
      count: number;
    };

interface DeleteReportConfirmDialogProps {
  target: DeleteReportConfirmTarget | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function DeleteReportConfirmDialog({
  target,
  onOpenChange,
  onConfirm,
}: DeleteReportConfirmDialogProps) {
  if (!target) return null;

  let title: string;
  let description: string;

  if (target.kind === 'folder') {
    title = `Удалить папку «${target.name}»?`;
    description =
      target.affectedDocsCount > 0
        ? `Папка и все вложенные документы (${target.affectedDocsCount}) будут удалены без возможности восстановления.`
        : 'Пустая папка будет удалена без возможности восстановления.';
  } else if (target.kind === 'document') {
    title = `Удалить документ «${target.name}»?`;
    description = 'Документ будет полностью удалён из текущего проекта.';
  } else if (target.kind === 'templates') {
    title = `Удалить выбранные шаблоны (${target.count})?`;
    description = `Выбранные шаблоны (${target.count}) будут удалены из списка шаблонов проекта.`;
  } else {
    const parts: string[] = [];
    if (target.foldersCount > 0) parts.push(`папок: ${target.foldersCount}`);
    if (target.docsCount > 0) parts.push(`документов: ${target.docsCount}`);
    const total = target.foldersCount + target.docsCount;
    title = `Удалить выбранные элементы (${total})?`;
    description = `Из проекта будут удалены: ${parts.join(', ')}.`;
  }

  return (
    <AlertDialog
      open
      onOpenChange={onOpenChange}
      icon={<Trash2 />}
      tone="danger"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            Удалить
          </Button>
        </>
      }
    />
  );
}

interface UnsavedReportTabDialogProps {
  docName: string | null;
  onCancel: () => void;
  onDiscard: () => void;
  onSaveAndClose: () => void;
}

export function UnsavedReportTabDialog({
  docName,
  onCancel,
  onDiscard,
  onSaveAndClose,
}: UnsavedReportTabDialogProps) {
  if (!docName) return null;

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      icon={<Save />}
      title={`Сохранить изменения в «${docName}»?`}
      description="В документе есть несохранённые изменения. Выберите, сохранить их или закрыть вкладку без сохранения правок."
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Отмена
          </Button>
          <Button variant="secondary" onClick={onDiscard}>
            Не сохранять
          </Button>
          <Button variant="primary" onClick={onSaveAndClose}>
            Сохранить и закрыть
          </Button>
        </>
      }
    />
  );
}

interface SaveAsTemplateDialogProps {
  open: boolean;
  defaultName: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: { name: string; description: string }) => void;
}

function SaveAsTemplateBody({
  formId,
  defaultName,
  onSubmit,
}: {
  formId: string;
  defaultName: string;
  onSubmit: (values: { name: string; description: string }) => void;
}) {
  const [name, setName] = useState(defaultName.replace(/\.md$/i, ''));
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Укажите название шаблона.');
      return;
    }
    onSubmit({
      name: trimmed.slice(0, 64),
      description: normalizeReportMetadataText(description, 160),
    });
  };

  return (
    <form id={formId} autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="save-template-name" className="block text-xs text-text-secondary">
            Название шаблона <span className="text-[var(--status-danger-text)]">*</span>
          </label>
          <span className="font-mono text-[0.6875rem] tabular-nums text-text-muted">
            {name.length}/64
          </span>
        </div>
        <Input
          id="save-template-name"
          autoFocus
          maxLength={64}
          value={name}
          invalid={Boolean(error)}
          onValueChange={(next) => {
            setName(next.slice(0, 64));
            if (error && next.trim()) setError(null);
          }}
          placeholder="Например, Шаблон справки по складу"
        />
        {error && (
          <p className="text-xs text-[var(--status-danger-text)]" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="save-template-desc" className="block text-xs text-text-secondary">
            Описание
          </label>
          <span className="font-mono text-[0.6875rem] tabular-nums text-text-muted">
            {description.length}/160
          </span>
        </div>
        <Textarea
          id="save-template-desc"
          rows={3}
          maxLength={160}
          value={description}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
            }
          }}
          onChange={(event) => {
            const sanitized = event.target.value.replace(/[\r\n]+/g, ' ');
            setDescription(sanitized.slice(0, 160));
          }}
          placeholder="Краткое описание структуры шаблона (без переносов строки)"
        />
      </div>
    </form>
  );
}

export function SaveAsTemplateDialog({
  open,
  defaultName,
  onOpenChange,
  onSubmit,
}: SaveAsTemplateDialogProps) {
  const formId = 'save-report-as-template-form';
  const [session, setSession] = useState(0);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setSession((prev) => prev + 1);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      icon={<BookmarkPlus />}
      title="Сохранить как шаблон"
      description="Создаёт шаблон в текущем проекте с копией исходного Markdown-текста и токенов переменных."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button type="submit" form={formId} variant="primary">
            Сохранить шаблон
          </Button>
        </>
      }
    >
      {open && (
        <SaveAsTemplateBody
          key={session}
          formId={formId}
          defaultName={defaultName}
          onSubmit={(values) => {
            onSubmit(values);
            onOpenChange(false);
          }}
        />
      )}
    </Dialog>
  );
}
