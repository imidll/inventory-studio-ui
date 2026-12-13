import { sourceRepository } from '@/entities/source/repository';
import type { SourceDatasetRow } from '@/entities/source/types';
import { useSourcesStore } from '@/store/sourcesStore';

export async function loadRowsForDatasets(
  datasetIds: string[],
  signal?: AbortSignal
): Promise<Map<string, SourceDatasetRow[]>> {
  const uniqueIds = Array.from(new Set(datasetIds));
  const result = new Map<string, SourceDatasetRow[]>();
  const cache = useSourcesStore.getState().rowsCache;

  for (const datasetId of uniqueIds) {
    if (signal?.aborted) {
      throw new Error('Операция загрузки данных отменена.');
    }
    const cached = cache[datasetId];
    if (cached) {
      result.set(datasetId, cached);
      continue;
    }
    const rows = await sourceRepository.getDatasetRows(datasetId);
    result.set(datasetId, rows);
  }

  return result;
}
