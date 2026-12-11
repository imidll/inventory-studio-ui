import type { Project } from '@/entities/project/types';

export interface ProjectDateGroup {
  key: string;
  dateLabel: string;
  weekdayLabel: string;
  items: Project[];
}

export function formatRussianProjectsCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} проект`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} проекта`;
  }
  return `${count} проектов`;
}

export function formatProjectRowTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatProjectRowShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date
    .toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    .replace(/\s*г\.?$/, '');
}

export function formatMetricCount(value: number): string {
  return value.toLocaleString('ru-RU');
}

export function formatAuditDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function toCalendarKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function groupProjectsByDate(
  projects: Project[],
  dateField: 'updatedAt' | 'createdAt' = 'updatedAt',
  referenceNow: Date = new Date()
): ProjectDateGroup[] {
  const todayKey = toCalendarKey(referenceNow);
  const yesterdayDate = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate() - 1
  );
  const yesterdayKey = toCalendarKey(yesterdayDate);

  const groups: ProjectDateGroup[] = [];
  const groupsByKey = new Map<string, ProjectDateGroup>();

  for (const project of projects) {
    const rawIso = project[dateField];
    const parsed = new Date(rawIso);
    const isValid = !Number.isNaN(parsed.getTime());
    const key = isValid ? toCalendarKey(parsed) : 'unknown';

    let group = groupsByKey.get(key);
    if (!group) {
      let dateLabel = 'Без даты';
      let weekdayLabel = '';

      if (isValid) {
        if (key === todayKey) {
          dateLabel = 'Сегодня';
        } else if (key === yesterdayKey) {
          dateLabel = 'Вчера';
        } else {
          dateLabel = parsed
            .toLocaleDateString('ru-RU', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
            .replace(/\s*г\.?$/, '');
        }
        weekdayLabel = parsed.toLocaleDateString('ru-RU', { weekday: 'long' });
      }

      group = {
        key,
        dateLabel,
        weekdayLabel,
        items: [],
      };
      groupsByKey.set(key, group);
      groups.push(group);
    }

    group.items.push(project);
  }

  return groups;
}
