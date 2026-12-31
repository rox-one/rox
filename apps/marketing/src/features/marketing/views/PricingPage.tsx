import { setPageSeo } from '../../../app/utils/utilSeo';
import {
  Page,
  PageEnd,
  PageHero,
  PageQuestions,
  type Question,
} from '../components/PageParts';
import { CostsCall } from '../components/pricing/CostsCall';
import { PlanCards, PlanMatrix } from '../components/pricing/PlanCatalogViews';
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
        Max. Pro нужен для моделей Anthropic, OpenAI и Google или если почтовых
        ящиков больше двух. Business подходит команде, а Max тем, чьи агенты
        работают на сильных моделях весь день.
      </p>
    ),
  },
  {
    q: 'Что будет, если закончится объём сильных моделей?',
    a: (
      <p>
        Агенты продолжат работать на Rox R1 Max.{' '}
        {OPEN.billing
          ? 'Чтобы вернуться к сильным моделям раньше, перейдите на тариф больше, купите пакет или включите оплату по расходу с месячным пределом. Купленные пакеты не сгорают.'
          : 'Когда откроется оплата, можно будет перейти на тариф больше.'}{' '}
        Объём обновляется каждый месяц, остаток не переносится.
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
        Да. В одной команде бывают Pro, Business и Max. Платное место нужно
        каждому участнику такой команды. Объём ИИ у каждого свой, пакеты и
        оплата по расходу общие.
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
    description: `Начните бесплатно. Pro стоит ${PLAN_PRICES.pro.annual} за человека в месяц, Business ${PLAN_PRICES.business.annual} и Max ${PLAN_PRICES.max.annual} при оплате за год. Почта, чаты, документы, задачи и агенты есть на каждом тарифе.`,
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
            ? 'Почта, чаты, звонки, документы, задачи и агенты есть на каждом тарифе. Платные добавляют модели Anthropic, OpenAI и Google.'
            : 'Почта, чаты, звонки, документы, задачи и агенты есть на каждом тарифе. Платные добавят модели Anthropic, OpenAI и Google, оплата откроется скоро.'
        }
        behind={
          <HeroThreads
            ends={(['mail', 'doc', 'task', 'call'] as const).map(iconEnd)}
          />
        }
      />
      <section class="rx-section" aria-label="Тарифы">
        <PlanCards catalog={PLAN_CATALOG} />
        <PlanMatrix catalog={PLAN_CATALOG} />
      </section>
      <CostsCall />
      <PageQuestions items={QUESTIONS} />
      <PageEnd />
    </Page>
  );
}
