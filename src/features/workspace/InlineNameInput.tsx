import { useEffect, useRef, useState } from 'react';
import { cn } from '@/shared/lib/cn';

interface InlineNameInputProps {
  initialValue: string;
  placeholder: string;
  selectStemOnly?: boolean;
  ariaLabel: string;
  validate: (raw: string) => { ok: true; value: string } | { ok: false; error: string };
  onCommit: (value: string) => void;
  onCancel: () => void;
}

export function InlineNameInput({
  initialValue,
  placeholder,
  selectStemOnly = false,
  ariaLabel,
  validate,
  onCommit,
  onCancel,
}: InlineNameInputProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (selectStemOnly) {
      const dot = initialValue.lastIndexOf('.');
      el.setSelectionRange(0, dot > 0 ? dot : initialValue.length);
    } else {
      el.select();
    }
  }, [initialValue, selectStemOnly]);

  const tryCommit = (cancelIfEmpty: boolean) => {
    if (finishedRef.current) return;
    if (cancelIfEmpty && value.trim().length === 0) {
      finishedRef.current = true;
      onCancel();
      return;
    }
    const res = validate(value);
    if (!res.ok) {
      if (cancelIfEmpty) {
        finishedRef.current = true;
        onCancel();
        return;
      }
      setError(res.error);
      inputRef.current?.focus();
      return;
    }
    finishedRef.current = true;
    onCommit(res.value);
  };

  const handleCancel = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onCancel();
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      aria-invalid={Boolean(error)}
      title={error ?? undefined}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        setValue(e.target.value);
        if (error) setError(null);
      }}
      onBlur={() => tryCommit(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          tryCommit(false);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          handleCancel();
        }
      }}
      className={cn(
        'h-5 min-w-0 flex-1 border-0 bg-transparent p-0 text-xs outline-none placeholder:text-text-muted',
        error
          ? 'text-[var(--status-danger-text)] underline decoration-[var(--status-danger-text)] underline-offset-2'
          : 'text-text-primary'
      )}
    />
  );
}
