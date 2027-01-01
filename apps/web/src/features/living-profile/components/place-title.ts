import { t } from '@app/lib/i18n';
import { match } from 'ts-pattern';
import type { ProfilePlace } from '../core/route';
import { areaLabel, sourceLabel } from './labels';

/** The name of a screen below the three parts, if it is one. */
export const placeTitle = (place: ProfilePlace | undefined) =>
  match(place)
    .with({ kind: 'area' }, ({ area }) => areaLabel(area))
    .with({ kind: 'source' }, ({ source }) => sourceLabel(source))
    .with({ kind: 'fact' }, () => t('livingProfile.fact'))
    .otherwise(() => undefined);
