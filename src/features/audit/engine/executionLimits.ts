export interface AuditExecutionLimits {
  maxInputRowsPerSource: number;
  maxJoinedRows: number;
  maxResultRows: number;
  maxExecutionTimeMs: number;
  yieldIntervalRows: number;
}

export const DEFAULT_AUDIT_EXECUTION_LIMITS: AuditExecutionLimits = {
  maxInputRowsPerSource: 100_000,
  maxJoinedRows: 50_000,
  maxResultRows: 10_000,
  maxExecutionTimeMs: 15_000,
  yieldIntervalRows: 1_000,
};

export class AuditExecutionCancelledError extends Error {
  constructor(message = 'Выполнение проверки отменено пользователем.') {
    super(message);
    this.name = 'AuditExecutionCancelledError';
  }
}

export class AuditExecutionLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditExecutionLimitError';
  }
}

export class AuditRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditRuntimeError';
  }
}

export function assertWithinBudget(
  startedAtMs: number,
  limits: AuditExecutionLimits,
  signal?: AbortSignal
): void {
  if (signal?.aborted) {
    throw new AuditExecutionCancelledError();
  }
  if (Date.now() - startedAtMs > limits.maxExecutionTimeMs) {
    throw new AuditExecutionLimitError(
      `Превышен лимит времени выполнения (${Math.round(limits.maxExecutionTimeMs / 1000)} сек). Уточните условие ГДЕ или ОГРАНИЧИТЬ.`
    );
  }
}

export function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
