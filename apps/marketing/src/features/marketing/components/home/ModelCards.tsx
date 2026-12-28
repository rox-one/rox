import { For, type JSX } from 'solid-js';
import { API_GUIDE_PATH } from '../../core/site-links';
import { SignupButton } from '../SignupButton';
import './model-cards.css';

function ModelCard(props: {
  id: string;
  name: string;
  badge: string;
  text: string;
  price: JSX.Element;
  facts: readonly { name: string; value: string }[];
  children: JSX.Element;
}) {
  return (
    <article class="rx-model" data-model={props.id}>
      <header>
        <h3>{props.name}</h3>
        <span>{props.badge}</span>
      </header>
      <p>{props.text}</p>
      <div class="rx-model-price">{props.price}</div>
      <dl>
        <For each={props.facts}>
          {(fact) => (
            <div>
              <dt>{fact.name}</dt>
              <dd>{fact.value}</dd>
            </div>
          )}
        </For>
      </dl>
      <footer>{props.children}</footer>
    </article>
  );
}

/** Two core AI advantages of Rox: a free unlimited model and an agent harness
    that cuts standard AI spend by 70%+ while preserving quality. */
export function ModelCards() {
  return (
    <div class="rx-models">
      <ModelCard
        id="free"
        name="Бесплатная безлимитная модель"
        badge="Включена сразу"
        text="Полноценный ИИ для чатов, писем, документов, задач и агентов уже встроен в Rox. Работает без лимитов на сообщения и без привязки карты."
        price={
          <>
            <b>0 ₽</b>
            <small>без лимитов для каждого аккаунта</small>
          </>
        }
        facts={[
          { name: 'Доступ', value: 'сразу после регистрации' },
          { name: 'Где работает', value: 'чаты, агенты, задачи и документы' },
        ]}
      >
        <SignupButton event="models" />
        <a class="rx-button rx-button-line" href="/pricing">
          Тарифы и модели
        </a>
      </ModelCard>
      <ModelCard
        id="harness"
        name="Агентский harness Rox"
        badge="−70%+ к затратам"
        text="Сжимает контекст, переиспользует кэш и направляет шаги на нужную модель — стандартные затраты на агентов падают на 70%+ при сохранении качества."
        price={
          <>
            <b>−70%+</b>
            <small>к стандартным затратам при том же качестве</small>
          </>
        }
        facts={[
          { name: 'За счёт чего', value: 'сжатие контекста, кэш и роутинг' },
          { name: 'Совместимость', value: 'встроенные и ваши агенты' },
        ]}
      >
        <a class="rx-button" href="/agents">
          Как работают агенты
        </a>
        <a class="rx-button rx-button-line" href={API_GUIDE_PATH}>
          Rox API
        </a>
      </ModelCard>
    </div>
  );
}
