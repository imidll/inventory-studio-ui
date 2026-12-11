import type { Project } from '@/entities/project/types';

export function createSeedProjects(referenceNow: Date = new Date()): Project[] {
  const dayMs = 24 * 60 * 60 * 1000;
  const isoAgo = (daysAgo: number, hoursOffset = 0) =>
    new Date(referenceNow.getTime() - daysAgo * dayMs - hoursOffset * 3600 * 1000).toISOString();

  const todayTimestamp = () => {
    const dt = new Date(
      referenceNow.getFullYear(),
      referenceNow.getMonth(),
      referenceNow.getDate(),
      Math.max(0, referenceNow.getHours() - 2),
      15
    );
    if (dt.getTime() > referenceNow.getTime()) {
      return new Date(referenceNow.getTime() - 5 * 60 * 1000).toISOString();
    }
    return dt.toISOString();
  };

  const yesterdayAt = (hour: number, minute: number) =>
    new Date(
      referenceNow.getFullYear(),
      referenceNow.getMonth(),
      referenceNow.getDate() - 1,
      hour,
      minute
    ).toISOString();

  const todayAt = todayTimestamp();
  const yesterdayStamp = yesterdayAt(16, 40);
  const fiveDaysAgo = isoAgo(5, 3);
  const twentyTwoDaysAgo = isoAgo(22, 8);

  return [
    {
      id: 'demo-north-warehouse',
      name: 'Склад «Север»',
      description: 'Ежеквартальная сверка остатков основного распределительного узла и резервных стеллажей.',
      status: 'in-progress',
      isFavorite: true,
      isArchived: false,
      tags: ['warehouse', 'north', 'q1'],
      createdAt: isoAgo(18, 4),
      updatedAt: todayAt,
      isDemo: true,
      metrics: {
        sourcesCount: 4,
        rowsCount: 2690,
        remarksCount: 147,
        criticalRemarksCount: 23,
        lastAuditAt: todayAt,
      },
    },
    {
      id: 'demo-equipment-audit',
      name: 'Инвентаризация оборудования',
      description: 'Проверка серийных номеров серверных стоек, измерительных приборов и списанной техники.',
      status: 'needs-attention',
      isFavorite: true,
      isArchived: false,
      tags: ['hardware', 'serials'],
      createdAt: isoAgo(26, 6),
      updatedAt: yesterdayStamp,
      isDemo: true,
      metrics: {
        sourcesCount: 2,
        rowsCount: 780,
        remarksCount: 412,
        criticalRemarksCount: 57,
        lastAuditAt: yesterdayStamp,
      },
    },
    {
      id: 'demo-west-branch',
      name: 'Сверка филиала «Запад»',
      description: 'Контрольное сопоставление складских карточек с отгрузками за последний расчётный период.',
      status: 'in-review',
      isFavorite: false,
      isArchived: false,
      tags: ['branch-west', 'reconciliation'],
      createdAt: isoAgo(14, 1),
      updatedAt: fiveDaysAgo,
      isDemo: true,
      metrics: {
        sourcesCount: 2,
        rowsCount: 315,
        remarksCount: 12,
        criticalRemarksCount: 0,
        lastAuditAt: fiveDaysAgo,
      },
    },
    {
      id: 'demo-datacenter-consumables',
      name: 'Реестр расходников ЦОД',
      description: 'Подготовка базового перечня оптических патч-кордов, SFP-модулей и источников питания.',
      status: 'not-started',
      isFavorite: false,
      isArchived: false,
      tags: ['datacenter', 'consumables'],
      createdAt: isoAgo(9, 2),
      updatedAt: isoAgo(9, 2),
      isDemo: true,
      metrics: {
        sourcesCount: 0,
        rowsCount: 0,
        remarksCount: 0,
        criticalRemarksCount: 0,
        lastAuditAt: null,
      },
    },
    {
      id: 'demo-archive-components',
      name: 'Аудит архива комплектующих',
      description: 'Закрытая проверка консервации комплектующих и подтверждение балансовых позиций.',
      status: 'completed',
      isFavorite: false,
      isArchived: false,
      tags: ['archive', 'warehouse'],
      createdAt: isoAgo(45, 3),
      updatedAt: twentyTwoDaysAgo,
      isDemo: true,
      metrics: {
        sourcesCount: 3,
        rowsCount: 842,
        remarksCount: 38,
        criticalRemarksCount: 6,
        lastAuditAt: twentyTwoDaysAgo,
      },
    },
  ];
}
