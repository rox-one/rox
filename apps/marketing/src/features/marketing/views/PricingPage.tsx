import { setPageSeo } from '../../../app/utils/utilSeo';
import {
  Page,
  PageEnd,
  PageHero,
  PageQuestions,
  type Question,
} from '../components/PageParts';
import { PlanCards, PlanMatrix } from '../components/pricing/PlanCatalogViews';
import { RoxAppIcon } from '../components/RoxAppIcon';
import { OPEN } from '../core/availability';
import { PLAN_CATALOG, PLAN_PRICES } from '../core/plan-catalog';
import { GITHUB_URL } from '../core/site-links';

const QUESTIONS: readonly Question[] = [
  {
    q: 'Что будет, если закончится объём ИИ?',
    a: (
      <p>
        {OPEN.billing
          ? 'Можно перейти на тариф больше. На платном тарифе можно также купить пакет или включить оплату по расходу с месячным пределом. Объём обновляется каждый месяц, остаток не переносится. Купленные пакеты не сгорают.'
          : 'Объём обновляется каждый месяц, остаток не переносится. Когда откроется оплата, можно будет перейти на тариф больше.'}
      </p>
    ),
  },
  {
    q: 'Можно ли работать одному?',
    a: (
      <p>
        Да. Цена за человека одинаковая и для одного, и для команды. Коллег
        можно пригласить в любой момент.
      </p>
    ),
  },
  {
    q: 'Могут ли у людей в команде быть разные тарифы?',
    a: (
      <p>
        Да. В одной команде бывают Pro, Business и Max, а при оплате за год
        Business и Max. Платное место нужно каждому участнику такой команды.
        Объём ИИ у каждого свой, пакеты и оплата по расходу общие.
      </p>
    ),
  },
  {
    q: 'Чем Business отличается от Max?',
    a: (
      <p>
        Объёмом ИИ и числом сценариев. Business стоит{' '}
        {PLAN_PRICES.business.annual} за человека в месяц при оплате за год, Max
        стоит {PLAN_PRICES.max.annual}. При помесячной оплате{' '}
        {PLAN_PRICES.business.monthly} и {PLAN_PRICES.max.monthly}.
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
    title: 'Тарифы Rox: бесплатно, Pro, Business и Max',
    description: `Начните бесплатно. Pro стоит ${PLAN_PRICES.pro.monthly} за человека в месяц, Business ${PLAN_PRICES.business.annual} и Max ${PLAN_PRICES.max.annual} при оплате за год. Почта, чаты, документы, задачи и агенты есть на каждом тарифе.`,
    path: '/pricing',
    lang: 'ru',
  });
  return (
    <Page>
      <PageHero
        icon={<RoxAppIcon size={64} />}
        heading="Начните бесплатно"
        lead={
          OPEN.billing
            ? 'Почта, чаты, звонки, документы, задачи и агенты есть на каждом тарифе. Платные добавляют все модели и больше ИИ.'
            : 'Почта, чаты, звонки, документы, задачи и агенты есть на каждом тарифе. Сейчас открыт бесплатный, оплата остальных появится скоро.'
        }
      />
      <section class="rx-section" aria-label="Тарифы">
        <PlanCards catalog={PLAN_CATALOG} />
        <PlanMatrix catalog={PLAN_CATALOG} />
      </section>
      <section class="rx-section rx-end rx-plans-costs" aria-labelledby="costs">
        <h2 id="costs">Сколько вы платите сейчас?</h2>
        <p>Отметьте программы команды и сравните с Rox</p>
        <a class="rx-button rx-button-big rx-button-line" href="/replace-apps">
          Посчитать
        </a>
      </section>
      <PageQuestions items={QUESTIONS} />
      <PageEnd hidePricing />
    </Page>
  );
}
