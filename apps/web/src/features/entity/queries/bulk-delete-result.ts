import { t } from '@app/lib/i18n';
import type { EntityData } from '../types/entity';

/** Per-item outcomes of a bulk delete, including retry targets. */
export class BulkDeleteFailure extends Error {
  readonly deletedEntities: EntityData[];
  readonly failedEntities: EntityData[];

  constructor(
    entities: EntityData[],
    readonly results: boolean[],
    cause?: unknown,
    readonly acknowledgements?: ReadonlyMap<string, Promise<boolean>>
  ) {
    const deletedEntities = entities.filter(
      (_, index) => results[index] === true
    );
    const failedEntities = entities.filter(
      (_, index) => results[index] !== true
    );
    super(
      deletedEntities.length > 0
        ? t('itemLists.deletedPart', {
            deleted: deletedEntities.length,
            total: entities.length,
            failed: failedEntities.length,
          })
        : cause instanceof Error
          ? cause.message
          : t('itemLists.deleteFailed'),
      { cause }
    );
    this.name = 'BulkDeleteFailure';
    this.deletedEntities = deletedEntities;
    this.failedEntities = failedEntities;
  }
}
