import { useState, type FormEvent } from 'react';
import { FolderPlus, Pencil } from 'lucide-react';
import {
  normalizeProjectDescription,
  type Project,
  type ProjectStatus,
} from '@/entities/project/types';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Input } from '@/shared/ui/Input';
import { Textarea } from '@/shared/ui/Textarea';

interface ProjectFormDialogProps {
  open: boolean;
  editingProject: Project | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: {
    name: string;
    description: string;
    status: ProjectStatus;
  }) => void;
}

const MAX_NAME_LENGTH = 36;
const MAX_DESCRIPTION_LENGTH = 180;

interface ProjectFormBodyProps {
  formId: string;
  editingProject: Project | null;
  onSubmit: (values: {
    name: string;
    description: string;
    status: ProjectStatus;
  }) => void;
}

function ProjectFormBody({
  formId,
  editingProject,
  onSubmit,
}: ProjectFormBodyProps) {
  const [name, setName] = useState(editingProject?.name ?? '');
  const [description, setDescription] = useState(
    editingProject ? normalizeProjectDescription(editingProject.description) : ''
  );
  const [nameError, setNameError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Укажите название проекта.');
      return;
    }
    onSubmit({
      name: trimmedName,
      description: normalizeProjectDescription(description),
      status: editingProject ? editingProject.status : 'not-started',
    });
  };

  return (
    <form id={formId} autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="project-name-input"
            className="block text-xs font-medium text-text-secondary"
          >
            Название <span className="text-[var(--status-danger-text)]">*</span>
          </label>
          <span className="font-mono text-[11px] tabular-nums text-text-muted">
            {name.length}/{MAX_NAME_LENGTH}
          </span>
        </div>
        <Input
          id="project-name-input"
          autoFocus
          maxLength={MAX_NAME_LENGTH}
          value={name}
          invalid={Boolean(nameError)}
          onValueChange={(value) => {
            const limited = value.slice(0, MAX_NAME_LENGTH);
            setName(limited);
            if (nameError && limited.trim().length > 0) {
              setNameError(null);
            }
          }}
          placeholder="Например, Склад «Восток»"
        />
        {nameError && (
          <p className="text-xs text-[var(--status-danger-text)]" role="alert">
            {nameError}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="project-description-input"
            className="block text-xs font-medium text-text-secondary"
          >
            Описание
          </label>
          <span className="font-mono text-[11px] tabular-nums text-text-muted">
            {description.length}/{MAX_DESCRIPTION_LENGTH}
          </span>
        </div>
        <Textarea
          id="project-description-input"
          rows={3}
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={description}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
            }
          }}
          onChange={(event) => {
            const sanitized = event.target.value.replace(/[\r\n]+/g, ' ');
            setDescription(sanitized.slice(0, MAX_DESCRIPTION_LENGTH));
          }}
          placeholder="Краткое назначение проекта (до 3 строк, без переносов)"
        />
      </div>
    </form>
  );
}

export function ProjectFormDialog({
  open,
  editingProject,
  onOpenChange,
  onSubmit,
}: ProjectFormDialogProps) {
  const formId = 'project-lifecycle-form';
  const [renderedProject, setRenderedProject] = useState<Project | null>(editingProject);
  const [prevOpen, setPrevOpen] = useState(open);
  const [formSession, setFormSession] = useState(0);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setRenderedProject(editingProject);
      setFormSession((prev) => prev + 1);
    }
  } else if (open && editingProject !== renderedProject) {
    setRenderedProject(editingProject);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      icon={renderedProject ? <Pencil /> : <FolderPlus />}
      title={renderedProject ? 'Редактировать проект' : 'Новый проект'}
      description={
        renderedProject
          ? 'Обновите название или описание выбранного проекта. Изменения сразу сохранятся в текущем браузере.'
          : 'Создайте пространство для хранения и проверки реестров. После сохранения проект откроется сразу.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button type="submit" form={formId} variant="primary">
            {renderedProject ? 'Сохранить' : 'Создать и открыть'}
          </Button>
        </>
      }
    >
      <ProjectFormBody
        key={`${renderedProject?.id ?? 'new'}-${formSession}`}
        formId={formId}
        editingProject={renderedProject}
        onSubmit={onSubmit}
      />
    </Dialog>
  );
}
