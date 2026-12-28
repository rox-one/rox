import { t } from '@app/lib/i18n';
import {
  FREE_DEFAULT_MODEL,
  MODEL_PRETTYNAME,
} from '@core/component/AI/constant/model';
import { describe, expect, it } from 'vitest';
import { planComparison } from './plan-comparison';

describe('planComparison', () => {
  it('names the model the backend gives the free plan', () => {
    expect(planComparison().map((row) => row.values.free)).toContain(
      MODEL_PRETTYNAME[FREE_DEFAULT_MODEL]
    );
  });

  it('does not count SSO/SAML sign-in as included in any plan', () => {
    const rows = planComparison().filter((row) => /SSO|SAML/.test(row.feature));
    expect(rows).toEqual([
      {
        feature: t('onboardingPlans.featureCompanySignIn'),
        values: {
          free: t('onboardingPlans.notIncluded'),
          premium: t('onboardingPlans.notIncluded'),
          business: t('onboardingPlans.soon'),
          max: t('onboardingPlans.soon'),
        },
      },
    ]);
  });
});
