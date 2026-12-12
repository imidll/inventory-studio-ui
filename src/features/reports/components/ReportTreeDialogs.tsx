import { useState, type FormEvent } from 'react';
import { BookmarkPlus, FileText, LayoutTemplate, Save, Trash2 } from 'lucide-react';
import {
  normalizeReportMetadataText,
  validateAndNormalizeReportFileName,
  type ReportFolder,
  type ReportTemplate,
} from '@/entities/report/types';
import { cn } from '@/shared/lib/cn';
import { AlertDialog } from '@/shared/ui/AlertDialog';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { IconButton } from '@/shared/ui/IconButton';
import { Input } from '@/shared/ui/Input';
import { Select } from '@/shared/ui/Select';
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

interface CreateFromTemplateDialogProps {
  open: boolean;
  templates: ReportTemplate[];
  folders: ReportFolder[];
  defaultFolderId: string | null;
  onOpenChange: (open: boolean) => void;
  onCreate: (values: {
    name: string;
    folderId: string | null;
    template: ReportTemplate;
  }) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
}

const ROOT_FOLDER_VALUE = '__root__';

function CreateFromTemplateBody({
  formId,
  templates,
  folders,
  defaultFolderId,
  onCreate,
  onDeleteCustomTemplate,
}: Omit<CreateFromTemplateDialogProps, 'open' | 'onOpenChange'> & { formId: string }) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    templates[1]?.id ?? templates[0]?.id ?? ''
  );
  const selectedTemplate =
    templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null;

  const [docName, setDocName] = useState(
    selectedTemplate ? `${selectedTemplate.name.replace(/\s+/g, '_')}.md` : 'Новый_отчёт.md'
  );
  const [nameTouched, setNameTouched] = useState(false);
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? ROOT_FOLDER_VALUE);
  const [error, setError] = useState<string | null>(null);

  const folderOptions = [
    { value: ROOT_FOLDER_VALUE, label: 'Корневой каталог отчётов' },
    ...folders.map((f) => ({ value: f.id, label: f.name })),
  ];

  const handleSelectTemplate = (tpl: ReportTemplate) => {
    setSelectedTemplateId(tpl.id);
    if (!nameTouched) {
      setDocName(`${tpl.name.replace(/\s+/g, '_')}.md`);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedTemplate) return;
    const res = validateAndNormalizeReportFileName(docName);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onCreate({
      name: res.value,
      folderId: folderId === ROOT_FOLDER_VALUE ? null : folderId,
      template: selectedTemplate,
    });
  };

  return (
    <form id={formId} autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <span className="block text-xs text-text-secondary">Выберите шаблон</span>
        <div className="max-h-48 space-y-1 overflow-y-auto rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-1.5">
          {templates.map((tpl) => {
            const isSelected = selectedTemplate?.id === tpl.id;
            return (
              <div
                key={tpl.id}
                className={cn(
                  'flex items-start justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2',
                  isSelected
                    ? 'bg-surface text-text-primary'
                    : 'text-text-secondary hover:bg-surface/50 hover:text-text-primary'
                )}
              >
                <button
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  className="focus-ring flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left outline-none"
                >
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate text-xs text-text-primary">{tpl.name}</span>
                      <span className="shrink-0 rounded-[var(--radius-xs)] border border-border-subtle bg-panel px-1.5 py-px text-[0.625rem] text-text-muted">
                        {tpl.isBuiltIn ? 'Встроенный' : 'Пользовательский'}
                      </span>
                    </div>
                    {tpl.description && (
                      <div className="line-clamp-2 text-[0.6875rem] leading-snug text-text-muted">
                        {tpl.description}
                      </div>
                    )}
                  </div>
                </button>

                {!tpl.isBuiltIn && (
                  <IconButton
                    size="xs"
                    variant="ghost"
                    label={`Удалить пользовательский шаблон «${tpl.name}»`}
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => onDeleteCustomTemplate(tpl.id)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="report-template-doc-name" className="block text-xs text-text-secondary">
            Имя документа <span className="text-[var(--status-danger-text)]">*</span>
          </label>
          <Input
            id="report-template-doc-name"
            autoFocus
            value={docName}
            invalid={Boolean(error)}
            onValueChange={(next) => {
              setNameTouched(true);
              setDocName(next);
              if (error) setError(null);
            }}
            placeholder="Отчёт_инвентаризации.md"
          />
          {error && (
            <p className="text-xs text-[var(--status-danger-text)]" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="report-template-folder" className="block text-xs text-text-secondary">
            Папка размещения
          </label>
          <Select
            value={folderId}
            options={folderOptions}
            aria-label="Папка размещения документа"
            onValueChange={setFolderId}
            className="w-full"
          />
        </div>
      </div>
    </form>
  );
}

export function CreateFromTemplateDialog(props: CreateFromTemplateDialogProps) {
  const formId = 'create-report-from-template-form';
  const [session, setSession] = useState(0);
  const [prevOpen, setPrevOpen] = useState(props.open);

  if (props.open !== prevOpen) {
    setPrevOpen(props.open);
    if (props.open) {
      setSession((prev) => prev + 1);
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      size="lg"
      icon={<LayoutTemplate />}
      title="Новый документ из шаблона"
      description="Создаёт независимую копию шаблона с расширением .md в выбранной папке проекта."
      footer={
        <>
          <Button variant="ghost" onClick={() => props.onOpenChange(false)}>
            Отмена
          </Button>
          <Button type="submit" form={formId} variant="primary">
            Создать документ
          </Button>
        </>
      }
    >
      {props.open && (
        <CreateFromTemplateBody
          key={session}
          formId={formId}
          templates={props.templates}
          folders={props.folders}
          defaultFolderId={props.defaultFolderId}
          onCreate={(values) => {
            props.onCreate(values);
            props.onOpenChange(false);
          }}
          onDeleteCustomTemplate={props.onDeleteCustomTemplate}
        />
      )}
    </Dialog>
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
