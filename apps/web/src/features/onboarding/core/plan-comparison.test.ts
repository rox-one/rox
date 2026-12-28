import { formatLocale, t } from '@app/lib/i18n';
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

  it('includes calls and 10,000 routine runs a month in every plan', () => {
    const row = (feature: string) =>
      planComparison().find((row) => row.feature === feature)?.values;
    expect(
      new Set(Object.values(row(t('onboardingPlans.featureCalls')) ?? {}))
    ).toEqual(new Set([t('onboardingPlans.included')]));
    const total = (10_000).toLocaleString(formatLocale());
    expect(row(t('onboardingPlans.featureRuns'))).toEqual({
      free: t('onboardingPlans.runsFree', { total }),
      premium: t('onboardingPlans.runsPaid', { total }),
      business: t('onboardingPlans.runsPaid', { total }),
      max: t('onboardingPlans.runsPaid', { total }),
    });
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
