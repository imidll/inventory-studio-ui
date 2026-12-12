import { useLayoutEffect, useRef, useState } from 'react';
import { BrandMark } from '@/shared/ui/BrandMark';
import { Tooltip } from '@/shared/ui/Tooltip';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface BrandHeaderLinkProps {
  onGoHome?: () => void;
}

export function BrandHeaderLink({ onGoHome }: BrandHeaderLinkProps) {
  const uiScale = useWorkspaceStore((state) => state.uiScale);
  const containerRef = useRef<HTMLSpanElement>(null);
  const [lineWidth, setLineWidth] = useState(121);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!onGoHome || !el) return;

    const updateWidth = () => {
      const baseWidth = el.offsetWidth / (uiScale || 1);
      const nextWidth = Math.max(24, Math.round(baseWidth - 16));
      setLineWidth((prev) => (prev !== nextWidth ? nextWidth : prev));
    };

    updateWidth();

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateWidth);
      observer.observe(el);
    }

    window.addEventListener('resize', updateWidth);
    void document.fonts?.ready?.then(updateWidth);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, [onGoHome, uiScale]);

  const content = (
    <span ref={containerRef} className="relative inline-flex h-6 items-center">
      <BrandMark size="nav" bare className="relative z-10" />
      <span className="ml-1 text-[0.875rem] leading-[1.3125rem] tracking-tight text-text-primary whitespace-nowrap">
        Inventory Studio
      </span>
      {onGoHome && (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${lineWidth} 9`}
          fill="none"
          style={{ width: `${lineWidth / 16}rem` }}
          className="pointer-events-none absolute top-[1.1875rem] left-[1rem] h-[0.5625rem] overflow-visible"
        >
          <path
            d={`M 1 1 L 1 5 Q 1 7 3 7 L ${lineWidth - 1} 7`}
            pathLength={1000}
            stroke="var(--accent-default)"
            strokeWidth="2"
            strokeLinecap="round"
            className="brand-underline-path"
          />
        </svg>
      )}
    </span>
  );

  if (!onGoHome) {
    return (
      <div className="inline-flex h-full shrink-0 items-center pl-[1.0625rem] pr-2.5">
        {content}
      </div>
    );
  }

  return (
    <Tooltip content="Вернуться к списку проектов" side="bottom">
      <button
        type="button"
        onClick={onGoHome}
        aria-label="Inventory Studio — вернуться к списку проектов"
        className="group/brand inline-flex h-full shrink-0 cursor-pointer items-center pl-[1.0625rem] pr-2.5 outline-none"
      >
        {content}
      </button>
    </Tooltip>
  );
}
