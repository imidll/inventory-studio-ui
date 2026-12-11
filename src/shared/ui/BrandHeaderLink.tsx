import { useLayoutEffect, useRef, useState } from 'react';
import { BrandMark } from '@/shared/ui/BrandMark';
import { Tooltip } from '@/shared/ui/Tooltip';

interface BrandHeaderLinkProps {
  onGoHome?: () => void;
}

export function BrandHeaderLink({ onGoHome }: BrandHeaderLinkProps) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const [lineWidth, setLineWidth] = useState(121);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!onGoHome || !el) return;

    const updateWidth = () => {
      const width = el.offsetWidth;
      const nextWidth = Math.max(24, width - 16);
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
  }, [onGoHome]);

  const content = (
    <span ref={containerRef} className="relative inline-flex h-6 items-center">
      <BrandMark size="nav" bare className="relative z-10" />
      <span className="ml-1 text-[14px] font-semibold leading-[21px] tracking-tight text-text-bright whitespace-nowrap">
        Inventory Studio
      </span>
      {onGoHome && (
        <svg
          aria-hidden="true"
          width={lineWidth}
          height="9"
          viewBox={`0 0 ${lineWidth} 9`}
          fill="none"
          className="pointer-events-none absolute top-[19px] left-[16px] overflow-visible"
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
      <div className="inline-flex h-full shrink-0 items-center pl-[17px] pr-2.5">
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
        className="group/brand inline-flex h-full shrink-0 cursor-pointer items-center pl-[17px] pr-2.5 outline-none"
      >
        {content}
      </button>
    </Tooltip>
  );
}
