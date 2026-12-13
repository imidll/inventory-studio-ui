import type { DragEvent } from 'react';

const WORKSPACE_DRAG_MIME = 'application/x-inventory-studio-drag';

export type DropPlacement = 'left' | 'center' | 'right';

export type WorkspaceDragPayload =
  | { section: 'reports'; kind: 'documents'; docIds: string[] }
  | { section: 'reports'; kind: 'tab'; docId: string; sourceGroupId: string }
  | { section: 'sources'; kind: 'datasets'; datasetIds: string[] }
  | { section: 'sources'; kind: 'tab'; datasetId: string; sourceGroupId: string }
  | { section: 'audit'; kind: 'scripts'; scriptIds: string[] }
  | { section: 'audit'; kind: 'tab'; scriptId: string; sourceGroupId: string };

let activeWorkspaceDrag: WorkspaceDragPayload | null = null;

function setActiveWorkspaceDrag(payload: WorkspaceDragPayload | null): void {
  activeWorkspaceDrag = payload;
}

export function getActiveWorkspaceDrag(): WorkspaceDragPayload | null {
  return activeWorkspaceDrag;
}

export function writeWorkspaceDragData(
  event: DragEvent<HTMLElement>,
  payload: WorkspaceDragPayload
): void {
  setActiveWorkspaceDrag(payload);
  try {
    event.dataTransfer.setData(WORKSPACE_DRAG_MIME, JSON.stringify(payload));
  } catch {
    // Some browsers disallow custom MIME writes in synthetic drag events
  }
}

export function readWorkspaceDragData(
  event: DragEvent<HTMLElement>
): WorkspaceDragPayload | null {
  try {
    const raw = event.dataTransfer.getData(WORKSPACE_DRAG_MIME);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceDragPayload;
      if (parsed && typeof parsed === 'object' && 'section' in parsed && 'kind' in parsed) {
        return parsed;
      }
    }
  } catch {
    // Fallback to active module drag payload below
  }
  return activeWorkspaceDrag;
}

export function clearWorkspaceDragData(): void {
  activeWorkspaceDrag = null;
}

export function computeDropPlacement(
  clientX: number,
  rect: DOMRect,
  allowSideSplit = true
): DropPlacement {
  if (!allowSideSplit || rect.width <= 0) return 'center';
  const ratio = (clientX - rect.left) / rect.width;
  if (ratio < 0.24) return 'left';
  if (ratio > 0.76) return 'right';
  return 'center';
}
