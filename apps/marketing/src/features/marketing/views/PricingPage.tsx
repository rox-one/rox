import { setPageSeo } from '../../../app/utils/utilSeo';
import {
  Page,
  PageEnd,
  PageHero,
  PageQuestions,
  type Question,
} from '../components/PageParts';
import { CostsCall } from '../components/pricing/CostsCall';
import {
  ModelPacks,
  PlanCards,
  PlanMatrix,
} from '../components/pricing/PlanCatalogViews';
import { RoxAppIcon } from '../components/RoxAppIcon';
import { OPEN } from '../core/availability';
import { PLAN_CATALOG, PLAN_PRICES } from '../core/plan-catalog';
import { GITHUB_URL } from '../core/site-links';
import { HeroThreads, iconEnd } from '../motion/HeroThreads';

const QUESTIONS: readonly Question[] = [
  {
    q: 'Какой тариф выбрать?',
    a: (
      <p>
        Начните с Free: в нём есть все разделы Rox и агенты на модели Rox R1
        Max. Перейдите на Pro, если нужны Claude, GPT и Gemini или третий
        почтовый ящик. Team берут, когда за несколько человек платит компания.
      </p>
    ),
  },
  {
    q: 'На сколько хватает моделей в Pro и Team?',
    a: (
      <p>
        Мы считаем расход по ценам производителей моделей: на Pro это $10 в
        месяц, на Team $16 у каждого. Сильная модель тратит их быстрее, чем
        лёгкая, а длинная задача быстрее, чем короткий вопрос. Работа на Rox R1
        Max в этот расход не входит. Объём обновляется каждый месяц, остаток не
        переносится.
      </p>
    ),
  },
  {
    q: 'Что будет, если модели закончатся раньше?',
    a: (
      <p>
        Агенты продолжат работать на Rox R1 Max.{' '}
        {OPEN.billing
          ? 'Чтобы вернуться к Claude, GPT и Gemini раньше, купите пакет от $10. Он не сгорает. Расход из пакета стоит на 25% дороже цены производителя.'
          : 'Когда откроется оплата, можно будет купить пакет от $10. Он не сгорает, а расход из него будет стоить на 25% дороже цены производителя.'}
      </p>
    ),
  },
  {
    q: 'Чем Team отличается от нескольких Pro?',
    a: (
      <p>
        На Pro каждый платит за себя. На Team компания получает один счёт, общие
        пакеты моделей с месячным пределом, помощь специалиста при переносе и
        приоритетную поддержку. Моделей у каждого больше, чем на Pro.
      </p>
    ),
  },
  ...(OPEN.billing
    ? [
        {
          q: 'Как сменить или отменить тариф?',
          a: (
            <p>
              В настройках, в разделе оплаты. После отмены тариф работает до
              конца оплаченного срока.
            </p>
          ),
        },
      ]
    : []),
  {
    q: 'Можно ли поставить Rox на свой сервер?',
    a: (
      <p>
        Да. <a href={GITHUB_URL}>Исходный код открыт</a> по лицензии AGPL-3.0:
        если вы меняете его и даёте доступ другим людям, изменения тоже нужно
        открыть.
      </p>
    ),
  },
  {
    q: 'Кто видит мои данные?',
    a: (
      <p>
        Вы и те, с кем вы поделились. Агенты видят только то, что доступно вам.
        Подробнее на странице <a href="/docs/security">о безопасности</a>.
      </p>
    ),
  },
];

export default function PricingPage() {
  setPageSeo({
    title: 'Тарифы Rox: Free, Pro и Team',
    description: `Rox бесплатный. Pro с моделями Claude, GPT и Gemini стоит ${PLAN_PRICES.pro.annual} в месяц, Team для компании ${PLAN_PRICES.business.annual} за человека при оплате за год.`,
    path: '/pricing',
    lang: 'ru',
  });
  return (
    <Page>
      <PageHero
        icon={<RoxAppIcon size={64} />}
        heading="Rox бесплатный. Платите, когда нужно больше"
        lead={
          OPEN.billing
            ? 'Почта, чаты, звонки, документы, задачи и агенты есть на каждом тарифе. Pro добавляет Claude, GPT и Gemini, Team ещё и общий счёт для компании.'
            : 'Почта, чаты, звонки, документы, задачи и агенты есть на каждом тарифе. Pro добавит Claude, GPT и Gemini, Team ещё и общий счёт для компании. Оплата откроется скоро.'
        }
        behind={
          <HeroThreads
            ends={(['mail', 'doc', 'task', 'call'] as const).map(iconEnd)}
          />
        }
      />
      <section class="rx-section" aria-label="Тарифы">
        <PlanCards catalog={PLAN_CATALOG} />
        <ModelPacks />
        <PlanMatrix catalog={PLAN_CATALOG} />
      </section>
      <CostsCall />
      <PageQuestions items={QUESTIONS} />
      <PageEnd />
    </Page>
  );
}
