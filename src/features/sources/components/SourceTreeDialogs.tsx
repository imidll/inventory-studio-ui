import { Trash2 } from 'lucide-react';
import { AlertDialog } from '@/shared/ui/AlertDialog';
import { Button } from '@/shared/ui/Button';

export type DeleteSourceConfirmTarget =
  | {
      kind: 'folder';
      name: string;
      affectedFilesCount: number;
      affectedDatasetsCount: number;
    }
  | {
      kind: 'file';
      name: string;
      affectedDatasetsCount: number;
    }
  | {
      kind: 'dataset';
      name: string;
      fileName: string;
    }
  | {
      kind: 'multi';
      foldersCount: number;
      filesCount: number;
      datasetsCount: number;
    };

interface DeleteSourceConfirmDialogProps {
  target: DeleteSourceConfirmTarget | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function DeleteSourceConfirmDialog({
  target,
  onOpenChange,
  onConfirm,
}: DeleteSourceConfirmDialogProps) {
  if (!target) return null;

  let title: string;
  let description: string;
  let confirmLabel = 'Удалить';

  if (target.kind === 'folder') {
    title = `Удалить папку «${target.name}»?`;
    description = `Папка будет удалена без возможности восстановления. Вместе с ней будут удалены файлы (${target.affectedFilesCount}) и листы/наборы данных (${target.affectedDatasetsCount}).`;
  } else if (target.kind === 'file') {
    title = `Удалить источник «${target.name}»?`;
    description = `Файл и связанные наборы данных (${target.affectedDatasetsCount}) будут удалены из проекта. Исходный файл на вашем устройстве не затрагивается.`;
  } else if (target.kind === 'dataset') {
    title = `Исключить лист «${target.name}» из проекта?`;
    description = `Набор данных из файла «${target.fileName}» будет удалён из проекта. Исходный файл на вашем устройстве не удаляется.`;
    confirmLabel = 'Исключить';
  } else {
    const parts: string[] = [];
    if (target.foldersCount > 0) parts.push(`папок: ${target.foldersCount}`);
    if (target.filesCount > 0) parts.push(`файлов: ${target.filesCount}`);
    if (target.datasetsCount > 0) parts.push(`листов: ${target.datasetsCount}`);
    const total = target.foldersCount + target.filesCount + target.datasetsCount;
    title = `Удалить выбранные элементы (${total})?`;
    description = `Будут удалены из проекта (${parts.join(', ')}). Исходные файлы на вашем устройстве не затрагиваются.`;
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
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
