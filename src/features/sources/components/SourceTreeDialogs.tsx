import { useMemo, useState } from 'react';
import { FolderInput, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { buildFolderPathLabels, type SourceFolder } from '@/entities/source/types';
import { AlertDialog } from '@/shared/ui/AlertDialog';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Input } from '@/shared/ui/Input';
import { Select, type SelectOption } from '@/shared/ui/Select';

const ROOT_VALUE = '__root__';

interface NameInputDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  initialValue: string;
  submitLabel: string;
  mode: 'create-folder' | 'rename';
  onSubmit: (name: string) => void;
}

function SourceNameDialogForm({
  label,
  placeholder,
  initialValue,
  onClose,
  onSubmit,
}: {
  label: string;
  placeholder: string;
  initialValue: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Введите непустое название.');
      return;
    }
    if (trimmed.length > 64) {
      setError('Название не должно превышать 64 символа.');
      return;
    }
    onSubmit(trimmed);
    onClose();
  };

  return (
    <form id="source-name-dialog-form" onSubmit={handleSubmit} className="space-y-2">
      <label htmlFor="source-name-input" className="block text-xs font-medium text-text-secondary">
        {label}
      </label>
      <Input
        id="source-name-input"
        autoFocus
        value={value}
        invalid={Boolean(error)}
        placeholder={placeholder}
        onValueChange={(next) => {
          setValue(next);
          if (error) setError(null);
        }}
      />
      {error && <p className="text-xs text-[var(--status-danger-text)]">{error}</p>}
    </form>
  );
}

export function SourceNameDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  initialValue,
  submitLabel,
  mode,
  onSubmit,
}: NameInputDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon={mode === 'create-folder' ? <FolderPlus /> : <Pencil />}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button variant="primary" type="submit" form="source-name-dialog-form">
            {submitLabel}
          </Button>
        </>
      }
    >
      {open && (
        <SourceNameDialogForm
          key={initialValue}
          label={label}
          placeholder={placeholder}
          initialValue={initialValue}
          onClose={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      )}
    </Dialog>
  );
}

interface MoveTargetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemLabel: string;
  currentParentId: string | null;
  folders: SourceFolder[];
  excludedFolderIds?: Set<string>;
  onConfirm: (targetParentId: string | null) => void;
}

function MoveSourceDialogBody({
  currentParentId,
  folders,
  excludedFolderIds,
  onClose,
  onConfirm,
}: {
  currentParentId: string | null;
  folders: SourceFolder[];
  excludedFolderIds?: Set<string>;
  onClose: () => void;
  onConfirm: (targetParentId: string | null) => void;
}) {
  const [targetId, setTargetId] = useState<string>(currentParentId ?? ROOT_VALUE);

  const options: SelectOption[] = useMemo(() => {
    const validFolders = folders
      .filter((f) => !excludedFolderIds?.has(f.id))
      .map((f) => ({
        value: f.id,
        label: buildFolderPathLabels(f.id, folders).slice(1).join(' / '),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'));

    return [{ value: ROOT_VALUE, label: 'Корень проекта' }, ...validFolders];
  }, [folders, excludedFolderIds]);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-text-secondary">Целевая папка</span>
        <Select
          ariaLabel="Целевая папка"
          value={targetId}
          onValueChange={setTargetId}
          options={options}
        />
      </div>
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            onConfirm(targetId === ROOT_VALUE ? null : targetId);
            onClose();
          }}
        >
          Переместить
        </Button>
      </div>
    </div>
  );
}

export function MoveSourceDialog({
  open,
  onOpenChange,
  itemLabel,
  currentParentId,
  folders,
  excludedFolderIds,
  onConfirm,
}: MoveTargetDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon={<FolderInput />}
      title={`Переместить «${itemLabel}»`}
      description="Выберите целевую папку в пределах текущего проекта."
    >
      {open && (
        <MoveSourceDialogBody
          key={currentParentId ?? ROOT_VALUE}
          currentParentId={currentParentId}
          folders={folders}
          excludedFolderIds={excludedFolderIds}
          onClose={() => onOpenChange(false)}
          onConfirm={onConfirm}
        />
      )}
    </Dialog>
  );
}

interface DeleteSourceConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: 'folder' | 'file';
  name: string;
  affectedFilesCount: number;
  affectedDatasetsCount: number;
  onConfirm: () => void;
}

export function DeleteSourceConfirmDialog({
  open,
  onOpenChange,
  kind,
  name,
  affectedFilesCount,
  affectedDatasetsCount,
  onConfirm,
}: DeleteSourceConfirmDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={<Trash2 />}
      tone="danger"
      title={kind === 'folder' ? `Удалить папку «${name}»?` : `Удалить файл «${name}»?`}
      description={
        kind === 'folder'
          ? `Папка будет удалена без возможности восстановления. Вместе с ней будут удалены файлы (${affectedFilesCount}) и листы/наборы данных (${affectedDatasetsCount}).`
          : `Файл и все связанные импортированные листы (${affectedDatasetsCount}) будут удалены из проекта.`
      }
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
