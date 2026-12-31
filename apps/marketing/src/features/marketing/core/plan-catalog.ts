/**
 * The one source for Rox's own plans: the pricing cards, the comparison
 * matrix, the signup comparison, the savings calculators and the prices quoted
 * in copy all read it. Competitor prices live in `savings-calculator.ts` and
 * `pricing-comparison.ts`.
 *
 * The website cannot import app modules, so check a change against the app's
 * own definitions: prices in `apps/web/src/features/paywall/plans.ts`, limits
 * in `apps/web/src/features/onboarding/core/plan-comparison.ts`, active
 * routines in `crates/ai/routines/scheduled_action/core/src/routine_limit.rs`.
 * The Free model is `FREE_MODEL` in
 * `crates/comms/ai_chat/core/src/models/model_access.rs`.
 */
import { OPEN } from './availability';
import { formatUsd } from './format-usd';

export type PlanId = 'free' | 'pro' | 'business' | 'max';

export type PlanPrice =
  | { status: 'free' }
  | {
      status: 'confirmed';
      /** Per seat, billed monthly. */
      monthlyCents: number;
      /** Per seat per month when billed annually, for plans sold annually. */
      annualMonthlyCents?: number;
    }
  /** Not decided or not verified yet. Never shown as an amount, or as free. */
  | { status: 'unconfirmed' };

export type CatalogPlan<Id extends string = string> = {
  id: Id;
  name: string;
  price: PlanPrice;
  availability: 'available' | 'unavailable';
  note: string;
  service: 'Своими силами' | 'С помощью специалиста' | null;
  cta: string;
  event: string;
  features: readonly string[];
  /** How much AI it holds next to Pro, for the drawing on the card. Free has
      a limited amount without a published size. */
  aiShare?: number;
};

/** `true` is included, `false` is not, a string is shown as written. */
export type PlanValue = boolean | string;

export type CatalogRow<Id extends string = string> = {
  id: string;
  label: string;
  /** A plan with no value is shown as not confirmed, never as included. */
  values: Readonly<Partial<Record<Id, PlanValue>>>;
};

export type PlanCatalog<Id extends string = string> = {
  plans: readonly CatalogPlan<Id>[];
  groups: readonly { name: string; rows: readonly CatalogRow<Id>[] }[];
};

export const PRICE_UNCONFIRMED = 'Цена уточняется';
export const PLAN_UNAVAILABLE = 'Недоступен';

/** The amount and terms every view shows for a plan. */
export function planPriceLabel(plan: CatalogPlan): {
  amount: string;
  terms: string;
} {
  const { price } = plan;
  switch (price.status) {
    case 'free':
      return { amount: formatUsd(0), terms: 'за человека в месяц' };
    case 'unconfirmed':
      return { amount: PRICE_UNCONFIRMED, terms: '' };
    case 'confirmed':
      return price.annualMonthlyCents === undefined
        ? {
            amount: formatUsd(price.monthlyCents),
            terms: 'за человека в месяц',
          }
        : {
            amount: formatUsd(price.annualMonthlyCents),
            terms: `за человека в месяц при оплате за год, ${formatUsd(price.monthlyCents)} помесячно`,
          };
  }
}

export type BillingPeriod = 'month' | 'year';

/** The amount and terms under a chosen way of paying. A plan that is not sold
    for a year says so instead of showing a made-up price. */
export function planPriceAt(
  plan: CatalogPlan,
  period: BillingPeriod
): { cents: number | null; terms: string } {
  const { price } = plan;
  if (price.status === 'unconfirmed') return { cents: null, terms: '' };
  if (price.status === 'free')
    return { cents: 0, terms: 'за человека в месяц' };
  const { monthlyCents, annualMonthlyCents } = price;
  if (period === 'month')
    return { cents: monthlyCents, terms: 'за человека в месяц' };
  return annualMonthlyCents === undefined
    ? {
        cents: monthlyCents,
        terms: 'за человека в месяц, только помесячная оплата',
      }
    : { cents: annualMonthlyCents, terms: planPriceLabel(plan).terms };
}

/** The most a year's payment saves on any plan, in whole percent. */
export const annualSaving = (catalog: PlanCatalog) =>
  Math.max(
    0,
    ...catalog.plans.map(({ price }) =>
      price.status === 'confirmed' && price.annualMonthlyCents !== undefined
        ? Math.floor((1 - price.annualMonthlyCents / price.monthlyCents) * 100)
        : 0
    )
  );

/** Only an available plan with a known price has a signup or purchase action. */
export function canPurchase(plan: CatalogPlan): boolean {
  return (
    plan.availability === 'available' && plan.price.status !== 'unconfirmed'
  );
}

export function planValueLabel(value: PlanValue | undefined): string {
  if (value === undefined) return 'Уточняется';
  if (typeof value === 'string') return value;
  return value ? 'Входит' : 'Не входит';
}

export function catalogPlan<Id extends string>(
  catalog: PlanCatalog<Id>,
  id: Id
): CatalogPlan<Id> {
  const plan = catalog.plans.find((item) => item.id === id);
  if (!plan) throw new Error(`Unknown plan: ${id}`);
  return plan;
}

export function catalogRow<Id extends string>(
  catalog: PlanCatalog<Id>,
  id: string
): CatalogRow<Id> {
  const row = catalog.groups
    .flatMap((group) => group.rows)
    .find((item) => item.id === id);
  if (!row) throw new Error(`Unknown plan row: ${id}`);
  return row;
}

/** Planned, so it is named without a promise that it works. */
const SOON = 'Скоро';

/** The same on every plan, once it works in the hosted app. */
const CALL_NOTES: PlanValue = OPEN.callNotes || SOON;
const ROUTINE_RUNS: PlanValue = OPEN.routineRuns ? '10 000' : SOON;

/** Every account gets the same quota: `PERSONAL_QUOTA_BYTES` on the server. */
const PERSONAL_STORAGE = '1 ТБ';

/** Limits used by both a plan's card and its matrix column. */
const LIMITS = {
  free: {
    models: 'Rox R1 Max',
    usage: 'Ограниченный',
    emailAccounts: 'До 2',
    storage: PERSONAL_STORAGE,
    routines: '10',
  },
  pro: {
    models: 'Все',
    usage: 'Стандартный',
    emailAccounts: 'Без ограничений',
    storage: PERSONAL_STORAGE,
    routines: '1 000',
  },
  business: {
    models: 'Все',
    usage: 'В 3 раза больше Pro',
    emailAccounts: 'Без ограничений',
    storage: PERSONAL_STORAGE,
    routines: '3 000',
  },
  max: {
    models: 'Все',
    usage: 'В 10 раз больше Pro',
    emailAccounts: 'Без ограничений',
    storage: PERSONAL_STORAGE,
    routines: '10 000',
  },
} as const;

/** Model access, the app allowance and API prices are different conditions.
 * See docs/agent-guide/ai-chat.md and apps/docs/ru/developers/api.md.
 */
export const FREE_AI = {
  model: LIMITS.free.models,
  usage: `На Free доступна ${LIMITS.free.models}. Обычные сообщения между людьми не расходуют лимит ИИ. Запросы агентам и правки документов с ИИ учитываются в месячном лимите.`,
  exhausted:
    'Если лимит действует и исчерпан, новые запросы к ИИ приостанавливаются до обновления лимита. Остаток смотрите в настройках в разделе «Использование».',
  api: `Для API нужен ключ моделей. Токены ${LIMITS.free.models} бесплатны, у других моделей свои цены.`,
};

type Limit = keyof (typeof LIMITS)[PlanId];

const limitRow = (id: Limit, label: string): CatalogRow<PlanId> => ({
  id,
  label,
  values: {
    free: LIMITS.free[id],
    pro: LIMITS.pro[id],
    business: LIMITS.business[id],
    max: LIMITS.max[id],
  },
});

const row = (
  id: string,
  label: string,
  free: PlanValue,
  pro: PlanValue,
  business: PlanValue,
  max: PlanValue
): CatalogRow<PlanId> => ({
  id,
  label,
  values: { free, pro, business, max },
});

export const PRO_TRIAL_DAYS = 30;

export const PLAN_CATALOG: PlanCatalog<PlanId> = {
  plans: [
    {
      id: 'free',
      name: 'Free',
      price: { status: 'free' },
      availability: 'available',
      note: 'Чтобы начать',
      service: null,
      cta: 'Начать бесплатно',
      event: 'pricing_free_connect_google',
      features: [
        `${LIMITS.free.usage} объём ИИ, модель ${LIMITS.free.models}`,
        'До 2 почтовых ящиков',
        `${LIMITS.free.storage} на Диске навсегда`,
        'Звонки по ссылке',
        `${LIMITS.free.routines} сценариев`,
      ],
    },
    {
      id: 'pro',
      name: 'Pro',
      price: { status: 'confirmed', monthlyCents: 4000 },
      availability: 'available',
      note: `${PRO_TRIAL_DAYS} дней бесплатно`,
      service: 'Своими силами',
      cta: 'Попробовать Pro',
      event: 'pricing_paid_connect_google',
      aiShare: 1,
      features: [
        'Всё, что есть в Free',
        `${LIMITS.pro.usage} объём ИИ, все модели`,
        'Почтовые ящики без ограничений',
        `${LIMITS.pro.routines} сценариев`,
      ],
    },
    {
      id: 'business',
      name: 'Business',
      price: {
        status: 'confirmed',
        monthlyCents: 9000,
        annualMonthlyCents: 8000,
      },
      availability: 'available',
      note: 'Для команды',
      service: 'С помощью специалиста',
      cta: 'Выбрать Business',
      event: 'pricing_business_connect_google',
      aiShare: 3,
      features: [
        'Всё, что есть в Pro',
        'В 3 раза больше ИИ, чем в Pro',
        'Приоритетная поддержка',
        `${LIMITS.business.routines} сценариев`,
      ],
    },
    {
      id: 'max',
      name: 'Max',
      price: {
        status: 'confirmed',
        monthlyCents: 22000,
        annualMonthlyCents: 20000,
      },
      availability: 'available',
      note: 'Для большой работы с агентами',
      service: 'С помощью специалиста',
      cta: 'Выбрать Max',
      event: 'pricing_max_connect_google',
      aiShare: 10,
      features: [
        'Всё, что есть в Business',
        'В 10 раз больше ИИ, чем в Pro',
        'Приоритетная поддержка',
        `${LIMITS.max.routines} сценариев`,
      ],
    },
  ],
  groups: [
    {
      name: 'ИИ и агенты',
      rows: [
        limitRow('usage', 'Объём ИИ'),
        limitRow('models', 'Модели ИИ'),
        row(
          'agents',
          'Агенты, которые видят вашу работу',
          true,
          true,
          true,
          true
        ),
        limitRow('routines', 'Включённые сценарии'),
        row(
          'routineRuns',
          'Автоматизации в месяц',
          ROUTINE_RUNS,
          ROUTINE_RUNS,
          ROUTINE_RUNS,
          ROUTINE_RUNS
        ),
      ],
    },
    {
      name: 'Рабочее пространство',
      rows: [
        limitRow('emailAccounts', 'Почтовые ящики'),
        limitRow('storage', 'Место на Диске'),
        row('calls', 'Звонки, гости по ссылке', true, true, true, true),
        row(
          'callNotes',
          'Расшифровка и итоги звонков',
          CALL_NOTES,
          CALL_NOTES,
          CALL_NOTES,
          CALL_NOTES
        ),
      ],
    },
    {
      name: 'Команда',
      rows: [
        row('teamMemory', 'Общая память агентов', true, true, true, true),
        row('subteams', 'Подкоманды', false, false, SOON, SOON),
      ],
    },
    {
      name: 'Безопасность и оплата',
      rows: [
        row('sso', 'Вход через SSO/SAML', false, false, SOON, SOON),
        row(
          'billing',
          'Оплата',
          'Бесплатно',
          'За месяц',
          'За месяц или за год',
          'За месяц или за год'
        ),
        row(
          'onboarding',
          'Подключение',
          'Своими силами',
          'Своими силами',
          'С помощью специалиста',
          'С помощью специалиста'
        ),
        row('support', 'Приоритетная поддержка', false, false, true, true),
      ],
    },
  ],
};

function publishedPrice(id: PlanId) {
  const { price } = catalogPlan(PLAN_CATALOG, id);
  if (price.status !== 'confirmed')
    throw new Error(
      `Plan ${id} has no confirmed price, but pages quote it: remove those quotes first`
    );
  return {
    monthly: formatUsd(price.monthlyCents),
    annual: formatUsd(price.annualMonthlyCents ?? price.monthlyCents),
    monthlyCents: price.monthlyCents,
  };
}

/**
 * Prices quoted in sentences and used by the calculators. Those need an amount,
 * so making one of these plans `unconfirmed` stops the build until its quotes
 * are removed.
 */
export const PLAN_PRICES = {
  pro: publishedPrice('pro'),
  business: publishedPrice('business'),
  max: publishedPrice('max'),
};
