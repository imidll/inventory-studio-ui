import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Project } from '@/entities/project/types';
import { AlertDialog } from '@/shared/ui/AlertDialog';
import { Button } from '@/shared/ui/Button';

interface DeleteProjectDialogProps {
  project: Project | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (project: Project) => void;
}

export function DeleteProjectDialog({
  project,
  onOpenChange,
  onConfirm,
}: DeleteProjectDialogProps) {
  const open = Boolean(project);
  const [renderedProject, setRenderedProject] = useState<Project | null>(project);

  if (project && project !== renderedProject) {
    setRenderedProject(project);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={<Trash2 />}
      tone="danger"
      title="Удалить проект?"
      description={
        renderedProject ? (
          renderedProject.isFavorite ? (
            <>
              Проект{' '}
              <span className="font-medium text-text-primary">«{renderedProject.name}»</span>{' '}
              отмечен как избранный и защищён от удаления. Сначала снимите отметку избранного.
            </>
          ) : (
            <>
              Проект{' '}
              <span className="font-medium text-text-primary">«{renderedProject.name}»</span> будет
              удалён без возможности восстановления. Это действие нельзя отменить.
            </>
          )
        ) : (
          ''
        )
      }
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button
            variant="danger"
            disabled={!renderedProject || renderedProject.isFavorite}
            onClick={() => {
              if (renderedProject && !renderedProject.isFavorite) {
                onConfirm(renderedProject);
              }
            }}
          >
            Удалить проект
          </Button>
        </>
      }
    />
  );
}
