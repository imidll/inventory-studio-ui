import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react';

export interface MarqueeBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface UseExplorerMarqueeSelectionOptions {
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  rowElementsRef: RefObject<Map<string, HTMLElement>>;
  rowOrder: string[];
  activeSelectionKeys: string[];
  onApplySelection: (keys: string[], anchorKey: string | null, focusedKey: string | null) => void;
}

const DRAG_THRESHOLD_PX = 4;

export function useExplorerMarqueeSelection({
  scrollContainerRef,
  rowElementsRef,
  rowOrder,
  activeSelectionKeys,
  onApplySelection,
}: UseExplorerMarqueeSelectionOptions) {
  const [marqueeBox, setMarqueeBox] = useState<MarqueeBox | null>(null);
  const suppressNextClickRef = useRef(false);

  const rowOrderRef = useRef(rowOrder);
  const activeKeysRef = useRef(activeSelectionKeys);
  const onApplyRef = useRef(onApplySelection);

  useEffect(() => {
    rowOrderRef.current = rowOrder;
  }, [rowOrder]);

  useEffect(() => {
    activeKeysRef.current = activeSelectionKeys;
  }, [activeSelectionKeys]);

  useEffect(() => {
    onApplyRef.current = onApplySelection;
  }, [onApplySelection]);

  const consumeSuppressedClick = (): boolean => {
    if (!suppressNextClickRef.current) return false;
    suppressNextClickRef.current = false;
    return true;
  };

  const handleContainerMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const targetEl = event.target instanceof Element ? event.target : null;
    if (
      targetEl &&
      (targetEl.closest('input, textarea, select, button') ||
        targetEl.closest('[data-row-drag-handle="true"]'))
    ) {
      return;
    }

    const rowEl = targetEl?.closest<HTMLElement>('[data-node-key]');
    const rowKey = rowEl?.dataset.nodeKey;
    if (
      rowKey &&
      activeKeysRef.current.length > 1 &&
      activeKeysRef.current.includes(rowKey) &&
      !event.altKey
    ) {
      // Allow dragging an existing multi-selection from anywhere on a selected row
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const startX = Math.max(0, startClientX - containerRect.left + container.scrollLeft);
    const startY = Math.max(0, startClientY - containerRect.top + container.scrollTop);
    const additive = event.ctrlKey || event.metaKey;
    const baseSelection = additive ? [...activeKeysRef.current] : [];

    let dragging = false;

    const computeHits = (box: MarqueeBox) => {
      const cRect = container.getBoundingClientRect();
      const boxRight = box.left + box.width;
      const boxBottom = box.top + box.height;
      const hits: string[] = [];

      for (const key of rowOrderRef.current) {
        const el = rowElementsRef.current.get(key);
        if (!el) continue;
        const rRect = el.getBoundingClientRect();
        const rTop = rRect.top - cRect.top + container.scrollTop;
        const rBottom = rRect.bottom - cRect.top + container.scrollTop;
        const rLeft = rRect.left - cRect.left + container.scrollLeft;
        const rRight = rRect.right - cRect.left + container.scrollLeft;
        if (rLeft < boxRight && rRight > box.left && rTop < boxBottom && rBottom > box.top) {
          hits.push(key);
        }
      }

      if (!additive) {
        return hits;
      }
      const merged = new Set(baseSelection);
      for (const key of hits) merged.add(key);
      return rowOrderRef.current.filter((key) => merged.has(key));
    };

    const handleWindowMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startClientX;
      const dy = moveEvent.clientY - startClientY;
      if (!dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
        return;
      }

      if (!dragging) {
        dragging = true;
        suppressNextClickRef.current = true;
        window.getSelection()?.removeAllRanges();
      }

      const cRect = container.getBoundingClientRect();
      const edgeThreshold = 18;
      if (moveEvent.clientY < cRect.top + edgeThreshold && container.scrollTop > 0) {
        container.scrollTop = Math.max(0, container.scrollTop - 10);
      } else if (moveEvent.clientY > cRect.bottom - edgeThreshold) {
        container.scrollTop += 10;
      }

      const maxX = Math.max(container.clientWidth, container.scrollWidth);
      const maxY = Math.max(container.clientHeight, container.scrollHeight);
      const curX = Math.max(
        0,
        Math.min(maxX, moveEvent.clientX - cRect.left + container.scrollLeft)
      );
      const curY = Math.max(
        0,
        Math.min(maxY, moveEvent.clientY - cRect.top + container.scrollTop)
      );

      const nextBox: MarqueeBox = {
        left: Math.min(startX, curX),
        top: Math.min(startY, curY),
        width: Math.max(1, Math.abs(curX - startX)),
        height: Math.max(1, Math.abs(curY - startY)),
      };
      setMarqueeBox(nextBox);

      const nextKeys = computeHits(nextBox);
      onApplyRef.current(
        nextKeys,
        nextKeys[0] ?? null,
        nextKeys[nextKeys.length - 1] ?? null
      );
    };

    const handleWindowMouseUp = () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
      if (dragging) {
        setMarqueeBox(null);
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
  };

  return {
    marqueeBox,
    handleContainerMouseDown,
    consumeSuppressedClick,
  };
}
