import { t } from '@app/lib/i18n';
import {
  type PlanCatalog,
  type PlanTier,
  planActiveRoutines,
  planModels,
  planMonthlyRuns,
  planOnboarding,
  planStorageLabels,
  planUsageLabels,
} from '../../paywall/plans';

type ComparisonRow = { feature: string; values: Record<PlanTier, string> };

/**
 * Feature comparison shown below the unchanged trial offer, in the interface
 * language. Phones show the same copy in a table that scrolls sideways.
 */
export function planComparison(catalog?: PlanCatalog): ComparisonRow[] {
  const included = t('onboardingPlans.included');
  const notIncluded = t('onboardingPlans.notIncluded');
  const soon = t('onboardingPlans.soon');
  const unlimited = t('onboardingPlans.unlimited');
  return [
    {
      feature: t('onboardingPlans.featureUsage'),
      values: planUsageLabels(),
    },
    {
      feature: t('onboardingPlans.featureInboxes'),
      values: {
        free: t('onboardingPlans.upTo', { count: 2 }),
        premium: unlimited,
        business: unlimited,
        max: unlimited,
      },
    },
    { feature: t('onboardingPlans.featureModels'), values: planModels() },
    {
      feature: t('onboardingPlans.featureRoutines'),
      values: planActiveRoutines(catalog),
    },
    {
      feature: t('onboardingPlans.featureRuns'),
      values: planMonthlyRuns(),
    },
    {
      feature: t('onboardingPlans.featureStorage'),
      values: planStorageLabels(catalog),
    },
    {
      feature: t('onboardingPlans.featureCalls'),
      values: {
        free: included,
        premium: included,
        business: included,
        max: included,
      },
    },
    {
      feature: t('onboardingPlans.featureSecurity'),
      values: {
        free: notIncluded,
        premium: notIncluded,
        business: included,
        max: included,
      },
    },
    // An organization cannot set up its own identity provider in the product yet.
    {
      feature: t('onboardingPlans.featureCompanySignIn'),
      values: {
        free: notIncluded,
        premium: notIncluded,
        business: soon,
        max: soon,
      },
    },
    {
      feature: t('onboardingPlans.featureSupport'),
      values: planOnboarding(),
    },
  ];
}
