import { Save, Trash2 } from 'lucide-react';
import { AlertDialog } from '@/shared/ui/AlertDialog';
import { Button } from '@/shared/ui/Button';

export type DeleteAuditConfirmTarget =
  | {
      kind: 'folder';
      name: string;
      affectedScriptsCount: number;
    }
  | {
      kind: 'script';
      name: string;
    }
  | {
      kind: 'multi';
      foldersCount: number;
      scriptsCount: number;
    };

interface DeleteAuditConfirmDialogProps {
  target: DeleteAuditConfirmTarget | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function DeleteAuditConfirmDialog({
  target,
  onOpenChange,
  onConfirm,
}: DeleteAuditConfirmDialogProps) {
  if (!target) return null;

  let title: string;
  let description: string;

  if (target.kind === 'folder') {
    title = `Удалить папку «${target.name}»?`;
    description =
      target.affectedScriptsCount > 0
        ? `Папка и вложенные скрипты (${target.affectedScriptsCount}) будут удалены из проекта.`
        : 'Пустая папка будет удалена из проекта.';
  } else if (target.kind === 'script') {
    title = `Удалить скрипт «${target.name}»?`;
    description = 'Скрипт проверки будет удалён из текущего проекта.';
  } else {
    const parts: string[] = [];
    if (target.foldersCount > 0) parts.push(`папок: ${target.foldersCount}`);
    if (target.scriptsCount > 0) parts.push(`скриптов: ${target.scriptsCount}`);
    const total = target.foldersCount + target.scriptsCount;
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

interface UnsavedAuditTabDialogProps {
  scriptName: string | null;
  onCancel: () => void;
  onDiscard: () => void;
  onSaveAndClose: () => void;
}

export function UnsavedAuditTabDialog({
  scriptName,
  onCancel,
  onDiscard,
  onSaveAndClose,
}: UnsavedAuditTabDialogProps) {
  if (!scriptName) return null;

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      icon={<Save />}
      title={`Сохранить изменения в «${scriptName}»?`}
      description="В скрипте есть несохранённые правки. Выберите, сохранить изменения или закрыть вкладку без сохранения."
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
