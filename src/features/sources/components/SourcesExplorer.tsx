import { useMemo, useState, type DragEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SourceDataset, SourceFile, SourceFolder } from '@/entities/source/types';
import {
  DeleteSourceConfirmDialog,
  MoveSourceDialog,
  SourceNameDialog,
} from '@/features/sources/components/SourceTreeDialogs';
import {
  matchesDatasetInExplorer,
  matchesFileInExplorer,
  parseSourceSearchQuery,
} from '@/features/sources/lib/searchParser';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';
import { useSourcesStore } from '@/store/sourcesStore';

type DragPayload =
  | { kind: 'file'; id: string }
  | { kind: 'folder'; id: string };

type TreeModalState =
  | { type: 'none' }
  | { type: 'create-folder'; parentId: string | null }
  | { type: 'rename-folder'; folder: SourceFolder }
  | { type: 'rename-file'; file: SourceFile }
  | { type: 'move-folder'; folder: SourceFolder }
  | { type: 'move-file'; file: SourceFile }
  | {
      type: 'delete-folder';
      folder: SourceFolder;
      filesCount: number;
      datasetsCount: number;
    }
  | {
      type: 'delete-file';
      file: SourceFile;
      datasetsCount: number;
    };

function collectFolderDescendantIds(folderId: string, folders: SourceFolder[]): Set<string> {
  const result = new Set<string>([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

export function SourcesExplorerHeaderActions() {
  const selection = useSourcesStore((state) => state.selection);
  const folders = useSourcesStore((state) => state.folders);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const openImportDialog = useSourcesStore((state) => state.openImportDialog);
  const createFolder = useSourcesStore((state) => state.createFolder);

  const [createOpen, setCreateOpen] = useState(false);

  const targetFolderId = useMemo(() => {
    if (selection.type === 'folder' && folders.some((f) => f.id === selection.folderId)) {
      return selection.folderId;
    }
    if (selection.type === 'file') {
      return files.find((f) => f.id === selection.fileId)?.folderId ?? null;
    }
    if (selection.type === 'dataset') {
      const ds = datasets.find((d) => d.id === selection.datasetId);
      if (ds) {
        return files.find((f) => f.id === ds.fileId)?.folderId ?? null;
      }
    }
    return null;
  }, [selection, folders, files, datasets]);

  return (
    <>
      <div className="flex items-center gap-0.5 shrink-0">
        <IconButton
          size="xs"
          variant="ghost"
          label="Создать папку"
          icon={<FolderPlus className="h-3.5 w-3.5" />}
          onClick={() => setCreateOpen(true)}
        />
        <IconButton
          size="xs"
          variant="ghost"
          label="Импортировать источники"
          icon={<Upload className="h-3.5 w-3.5" />}
          onClick={() => openImportDialog(targetFolderId)}
        />
      </div>

      <SourceNameDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="create-folder"
        title="Новая папка"
        description={
          targetFolderId
            ? 'Папка будет создана внутри выбранного каталога.'
            : 'Папка будет создана в корне проекта.'
        }
        label="Название папки"
        placeholder="Например: Основные ведомости"
        initialValue=""
        submitLabel="Создать"
        onSubmit={(name) => void createFolder(name, targetFolderId)}
      />
    </>
  );
}

export function SourcesExplorer() {
  const loading = useSourcesStore((state) => state.loading);
  const loadError = useSourcesStore((state) => state.loadError);
  const folders = useSourcesStore((state) => state.folders);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const expandedFolderIds = useSourcesStore((state) => state.expandedFolderIds);
  const expandedFileIds = useSourcesStore((state) => state.expandedFileIds);
  const selection = useSourcesStore((state) => state.selection);
  const activeTabId = useSourcesStore((state) => state.activeTabId);
  const searchQuery = useSourcesStore((state) => state.searchQuery);

  const toggleFolderExpanded = useSourcesStore((state) => state.toggleFolderExpanded);
  const toggleFileExpanded = useSourcesStore((state) => state.toggleFileExpanded);
  const setSelection = useSourcesStore((state) => state.setSelection);
  const openDatasetTab = useSourcesStore((state) => state.openDatasetTab);
  const createFolder = useSourcesStore((state) => state.createFolder);
  const renameFolder = useSourcesStore((state) => state.renameFolder);
  const moveFolder = useSourcesStore((state) => state.moveFolder);
  const deleteFolder = useSourcesStore((state) => state.deleteFolder);
  const renameFile = useSourcesStore((state) => state.renameFile);
  const moveFile = useSourcesStore((state) => state.moveFile);
  const deleteFile = useSourcesStore((state) => state.deleteFile);
  const openImportDialog = useSourcesStore((state) => state.openImportDialog);

  const [modal, setModal] = useState<TreeModalState>({ type: 'none' });
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | '__root__' | null>(null);

  const parsedSearch = useMemo(() => parseSourceSearchQuery(searchQuery), [searchQuery]);

  const datasetsByFileId = useMemo(() => {
    const map = new Map<string, SourceDataset[]>();
    for (const ds of datasets) {
      const list = map.get(ds.fileId) ?? [];
      list.push(ds);
      map.set(ds.fileId, list);
    }
    return map;
  }, [datasets]);

  const visibleMaps = useMemo(() => {
    if (!parsedSearch.hasActiveConditions) {
      return {
        folderIds: new Set(folders.map((f) => f.id)),
        fileIds: new Set(files.map((f) => f.id)),
        datasetIds: new Set(datasets.map((d) => d.id)),
      };
    }

    const visibleFileIds = new Set<string>();
    const visibleDatasetIds = new Set<string>();
    const visibleFolderIds = new Set<string>();
    const folderParentMap = new Map(folders.map((f) => [f.id, f.parentId]));

    const markAncestors = (folderId: string | null) => {
      let cursor = folderId;
      while (cursor) {
        visibleFolderIds.add(cursor);
        cursor = folderParentMap.get(cursor) ?? null;
      }
    };

    for (const file of files) {
      const fileDatasets = datasetsByFileId.get(file.id) ?? [];
      if (matchesFileInExplorer(file, fileDatasets, parsedSearch)) {
        visibleFileIds.add(file.id);
        markAncestors(file.folderId);
        for (const ds of fileDatasets) {
          if (matchesDatasetInExplorer(ds, file, parsedSearch)) {
            visibleDatasetIds.add(ds.id);
          }
        }
      }
    }

    // If user typed plain text without file/sheet/column qualifiers, also match folder names
    if (
      parsedSearch.fileFilters.length === 0 &&
      parsedSearch.sheetFilters.length === 0 &&
      parsedSearch.columnFilters.length === 0 &&
      !parsedSearch.isEmpty &&
      !parsedSearch.isNotEmpty
    ) {
      for (const folder of folders) {
        const nameLower = folder.name.toLowerCase();
        const matchesPlain =
          parsedSearch.textTerms.every((t) => nameLower.includes(t)) &&
          parsedSearch.phrases.every((p) => nameLower.includes(p));
        if (matchesPlain) {
          markAncestors(folder.id);
        }
      }
    }

    return {
      folderIds: visibleFolderIds,
      fileIds: visibleFileIds,
      datasetIds: visibleDatasetIds,
    };
  }, [parsedSearch, folders, files, datasets, datasetsByFileId]);

  const handleDropToTarget = (
    event: DragEvent<HTMLElement>,
    targetFolderId: string | null
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDropTargetId(null);

    const droppedExternalFiles = Array.from(event.dataTransfer.files ?? []);
    if (droppedExternalFiles.length > 0) {
      setDragPayload(null);
      openImportDialog(targetFolderId, droppedExternalFiles);
      return;
    }

    if (!dragPayload) return;
    if (dragPayload.kind === 'file') {
      void moveFile(dragPayload.id, targetFolderId);
    } else if (dragPayload.kind === 'folder' && dragPayload.id !== targetFolderId) {
      void moveFolder(dragPayload.id, targetFolderId);
    }
    setDragPayload(null);
  };

  if (loading) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-xs text-text-muted">
        Загрузка источников…
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-center text-xs text-[var(--status-danger-text)]">
        {loadError}
      </div>
    );
  }

  const hasAnySources = folders.length > 0 || files.length > 0;
  const hasVisibleMatch = visibleMaps.folderIds.size > 0 || visibleMaps.fileIds.size > 0;

  const renderFileRow = (file: SourceFile, depth: number) => {
    if (!visibleMaps.fileIds.has(file.id)) return null;
    const fileDatasets = (datasetsByFileId.get(file.id) ?? []).filter((d) =>
      visibleMaps.datasetIds.has(d.id)
    );
    const isCsv = file.extension === 'csv';
    const isExpanded =
      !isCsv && (parsedSearch.hasActiveConditions || Boolean(expandedFileIds[file.id]));
    const isSelected = selection.type === 'file' && selection.fileId === file.id;
    const totalRows = fileDatasets.reduce((sum, d) => sum + d.rowCount, 0);

    return (
      <div key={file.id}>
        <div
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            setDragPayload({ kind: 'file', id: file.id });
          }}
          onDragEnd={() => {
            setDragPayload(null);
            setDropTargetId(null);
          }}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={cn(
            'group flex h-8 items-center gap-1 pr-1.5 rounded-[var(--radius-sm)] transition-colors',
            isSelected
              ? 'bg-accent-subtle text-text-bright'
              : 'hover:bg-surface/65 text-text-primary'
          )}
        >
          {isCsv ? (
            <span className="h-5 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-label={`${isExpanded ? 'Свернуть' : 'Раскрыть'} листы файла ${file.name}`}
              onClick={(event) => {
                event.stopPropagation();
                toggleFileExpanded(file.id);
              }}
              className="focus-ring flex h-5 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-text-muted hover:text-text-primary"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isCsv && fileDatasets[0]) {
                openDatasetTab(fileDatasets[0].id);
              } else {
                setSelection({ type: 'file', fileId: file.id });
              }
            }}
            title={`${file.name} · ${file.extension.toUpperCase()} · ${totalRows.toLocaleString('ru-RU')} строк`}
            className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
          >
            {isCsv ? (
              <FileText className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-accent" />
            )}
            <span className="truncate text-xs font-medium">{file.name}</span>
          </button>

          <span className="shrink-0 font-mono text-[10px] tabular-nums text-text-muted group-hover:hidden">
            {isCsv ? `${totalRows}` : `${fileDatasets.length}л`}
          </span>

          <div className="hidden shrink-0 items-center group-hover:flex group-focus-within:flex">
            <Menu
              align="end"
              trigger={
                <IconButton
                  size="xs"
                  variant="ghost"
                  label={`Действия с файлом ${file.name}`}
                  icon={<MoreHorizontal className="h-3.5 w-3.5" />}
                />
              }
            >
              {isCsv && fileDatasets[0] && (
                <MenuItem
                  icon={<Table2 className="h-4 w-4" />}
                  onClick={() => openDatasetTab(fileDatasets[0]!.id)}
                >
                  Открыть таблицу
                </MenuItem>
              )}
              <MenuItem
                icon={<Pencil className="h-4 w-4" />}
                onClick={() => setModal({ type: 'rename-file', file })}
              >
                Переименовать
              </MenuItem>
              <MenuItem
                icon={<FolderInput className="h-4 w-4" />}
                onClick={() => setModal({ type: 'move-file', file })}
              >
                Переместить…
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                destructive
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() =>
                  setModal({
                    type: 'delete-file',
                    file,
                    datasetsCount: (datasetsByFileId.get(file.id) ?? []).length,
                  })
                }
              >
                Удалить
              </MenuItem>
            </Menu>
          </div>
        </div>

        {!isCsv && isExpanded && (
          <div className="space-y-0.5">
            {fileDatasets.map((ds) => {
              const isDatasetSelected =
                activeTabId === ds.id ||
                (selection.type === 'dataset' && selection.datasetId === ds.id);

              return (
                <button
                  key={ds.id}
                  type="button"
                  style={{ paddingLeft: `${28 + depth * 14}px` }}
                  title={`${ds.name} · ${ds.rowCount.toLocaleString('ru-RU')} строк`}
                  onClick={() => openDatasetTab(ds.id)}
                  className={cn(
                    'focus-ring flex h-8 w-full cursor-pointer items-center justify-between gap-2 pr-2 rounded-[var(--radius-sm)] text-left transition-colors',
                    isDatasetSelected
                      ? 'bg-accent-subtle text-text-bright font-medium'
                      : 'text-text-secondary hover:bg-surface/65 hover:text-text-primary'
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <Table2 className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                    <span className="truncate text-xs">{ds.name}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-text-muted">
                    {ds.rowCount.toLocaleString('ru-RU')}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderFolderBranch = (parentId: string | null, depth: number) => {
    const childFolders = folders.filter(
      (f) => f.parentId === parentId && visibleMaps.folderIds.has(f.id)
    );
    const childFiles = files.filter((f) => f.folderId === parentId);

    return (
      <>
        {childFolders.map((folder) => {
          const isExpanded =
            parsedSearch.hasActiveConditions || Boolean(expandedFolderIds[folder.id]);
          const isSelected = selection.type === 'folder' && selection.folderId === folder.id;
          const isDropTarget = dropTargetId === folder.id;

          const subFoldersCount = folders.filter((f) => f.parentId === folder.id).length;
          const subFilesCount = files.filter((f) => f.folderId === folder.id).length;
          const isFolderEmpty = subFoldersCount === 0 && subFilesCount === 0;

          return (
            <div key={folder.id} className="space-y-0.5">
              <div
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  setDragPayload({ kind: 'folder', id: folder.id });
                }}
                onDragEnd={() => {
                  setDragPayload(null);
                  setDropTargetId(null);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setDropTargetId(folder.id);
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget === event.target) {
                    setDropTargetId(null);
                  }
                }}
                onDrop={(event) => handleDropToTarget(event, folder.id)}
                style={{ paddingLeft: `${8 + depth * 14}px` }}
                className={cn(
                  'group flex h-8 items-center gap-1 pr-1.5 rounded-[var(--radius-sm)] transition-colors',
                  isDropTarget && 'ring-1 ring-accent bg-accent-subtle/40',
                  !isDropTarget &&
                    (isSelected
                      ? 'bg-accent-subtle text-text-bright'
                      : 'hover:bg-surface/65 text-text-primary')
                )}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-label={`${isExpanded ? 'Свернуть' : 'Раскрыть'} папку ${folder.name}`}
                  onClick={() => toggleFolderExpanded(folder.id)}
                  className="focus-ring flex h-5 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-text-muted hover:text-text-primary"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelection({ type: 'folder', folderId: folder.id });
                    if (!isExpanded) toggleFolderExpanded(folder.id);
                  }}
                  title={folder.name}
                  className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                >
                  {isExpanded ? (
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                  ) : (
                    <Folder className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                  )}
                  <span className="truncate text-xs font-medium">{folder.name}</span>
                </button>

                <div className="hidden shrink-0 items-center group-hover:flex group-focus-within:flex">
                  <Menu
                    align="end"
                    trigger={
                      <IconButton
                        size="xs"
                        variant="ghost"
                        label={`Действия с папкой ${folder.name}`}
                        icon={<MoreHorizontal className="h-3.5 w-3.5" />}
                      />
                    }
                  >
                    <MenuItem
                      icon={<Upload className="h-4 w-4" />}
                      onClick={() => openImportDialog(folder.id)}
                    >
                      Импортировать сюда
                    </MenuItem>
                    <MenuItem
                      icon={<FolderPlus className="h-4 w-4" />}
                      onClick={() => setModal({ type: 'create-folder', parentId: folder.id })}
                    >
                      Создать подпапку
                    </MenuItem>
                    <MenuItem
                      icon={<Pencil className="h-4 w-4" />}
                      onClick={() => setModal({ type: 'rename-folder', folder })}
                    >
                      Переименовать
                    </MenuItem>
                    <MenuItem
                      icon={<FolderInput className="h-4 w-4" />}
                      onClick={() => setModal({ type: 'move-folder', folder })}
                    >
                      Переместить…
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem
                      destructive
                      icon={<Trash2 className="h-4 w-4" />}
                      onClick={() => {
                        const subtreeIds = collectFolderDescendantIds(folder.id, folders);
                        const affectedFiles = files.filter(
                          (f) => f.folderId && subtreeIds.has(f.folderId)
                        );
                        const affectedDatasets = affectedFiles.reduce(
                          (sum, f) => sum + (datasetsByFileId.get(f.id)?.length ?? 0),
                          0
                        );
                        setModal({
                          type: 'delete-folder',
                          folder,
                          filesCount: affectedFiles.length,
                          datasetsCount: affectedDatasets,
                        });
                      }}
                    >
                      Удалить папку
                    </MenuItem>
                  </Menu>
                </div>
              </div>

              {isExpanded && (
                <div className="space-y-0.5">
                  {renderFolderBranch(folder.id, depth + 1)}
                  {isFolderEmpty && !parsedSearch.hasActiveConditions && (
                    <div
                      style={{ paddingLeft: `${26 + depth * 14}px` }}
                      className="flex h-7 items-center pr-2 text-[11px] text-text-muted truncate"
                    >
                      Папка пуста — перетащите файлы сюда
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {childFiles.map((file) => renderFileRow(file, depth))}
      </>
    );
  };

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-hidden',
        dropTargetId === '__root__' && 'bg-accent-subtle/20 ring-1 ring-inset ring-accent'
      )}
      onDragOver={(event) => {
        event.preventDefault();
        setDropTargetId('__root__');
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) {
          setDropTargetId(null);
        }
      }}
      onDrop={(event) => handleDropToTarget(event, null)}
    >
      {!hasAnySources ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
            <Upload className="h-[18px] w-[18px]" />
          </div>
          <div className="mt-3 text-xs font-medium text-text-primary">
            Источники ещё не добавлены
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
            Перетащите файлы .xlsx, .xls, .csv сюда или запустите импорт.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <Button variant="primary" size="sm" onClick={() => openImportDialog(null)}>
              Импортировать
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setModal({ type: 'create-folder', parentId: null })}
            >
              Создать папку
            </Button>
          </div>
        </div>
      ) : !hasVisibleMatch ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6 text-center">
          <p className="text-xs text-text-secondary">
            По текущему фильтру источники не найдены.
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {renderFolderBranch(null, 0)}
        </div>
      )}

      {modal.type === 'create-folder' && (
        <SourceNameDialog
          open
          onOpenChange={(open) => {
            if (!open) setModal({ type: 'none' });
          }}
          mode="create-folder"
          title="Новая папка"
          description={
            modal.parentId
              ? 'Подпапка будет создана внутри выбранной папки.'
              : 'Папка будет создана в корне проекта.'
          }
          label="Название папки"
          placeholder="Например: Архив за прошлый месяц"
          initialValue=""
          submitLabel="Создать"
          onSubmit={(name) => void createFolder(name, modal.parentId)}
        />
      )}

      {modal.type === 'rename-folder' && (
        <SourceNameDialog
          open
          onOpenChange={(open) => {
            if (!open) setModal({ type: 'none' });
          }}
          mode="rename"
          title="Переименовать папку"
          description="Изменится только отображаемое имя папки."
          label="Название папки"
          placeholder="Название папки"
          initialValue={modal.folder.name}
          submitLabel="Сохранить"
          onSubmit={(name) => void renameFolder(modal.folder.id, name)}
        />
      )}

      {modal.type === 'rename-file' && (
        <SourceNameDialog
          open
          onOpenChange={(open) => {
            if (!open) setModal({ type: 'none' });
          }}
          mode="rename"
          title="Переименовать источник"
          description="Имя обновится в проводнике и открытых вкладках."
          label="Название файла"
          placeholder="Название файла"
          initialValue={modal.file.name}
          submitLabel="Сохранить"
          onSubmit={(name) => void renameFile(modal.file.id, name)}
        />
      )}

      {modal.type === 'move-folder' && (
        <MoveSourceDialog
          open
          onOpenChange={(open) => {
            if (!open) setModal({ type: 'none' });
          }}
          itemLabel={modal.folder.name}
          currentParentId={modal.folder.parentId}
          folders={folders}
          excludedFolderIds={collectFolderDescendantIds(modal.folder.id, folders)}
          onConfirm={(targetParentId) => void moveFolder(modal.folder.id, targetParentId)}
        />
      )}

      {modal.type === 'move-file' && (
        <MoveSourceDialog
          open
          onOpenChange={(open) => {
            if (!open) setModal({ type: 'none' });
          }}
          itemLabel={modal.file.name}
          currentParentId={modal.file.folderId}
          folders={folders}
          onConfirm={(targetFolderId) => void moveFile(modal.file.id, targetFolderId)}
        />
      )}

      {modal.type === 'delete-folder' && (
        <DeleteSourceConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setModal({ type: 'none' });
          }}
          kind="folder"
          name={modal.folder.name}
          affectedFilesCount={modal.filesCount}
          affectedDatasetsCount={modal.datasetsCount}
          onConfirm={() => void deleteFolder(modal.folder.id)}
        />
      )}

      {modal.type === 'delete-file' && (
        <DeleteSourceConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setModal({ type: 'none' });
          }}
          kind="file"
          name={modal.file.name}
          affectedFilesCount={1}
          affectedDatasetsCount={modal.datasetsCount}
          onConfirm={() => void deleteFile(modal.file.id)}
        />
      )}
    </div>
  );
}
