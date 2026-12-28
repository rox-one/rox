import { For, type JSX } from 'solid-js';
import { API_GUIDE_PATH, STATS_URL } from '../../core/site-links';
import { SignupButton } from '../SignupButton';
import './model-cards.css';

/** The prices are those of stats.rox.one and of the guide to Rox API,
    `apps/docs/developers/api.mdx`; change them together. */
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
      <i class="rx-model-field" aria-hidden="true" />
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

/** The own models of Rox: one is free in the app, one is paid by use. */
export function ModelCards() {
  return (
    <div class="rx-models">
      <ModelCard
        id="max"
        name="Rox R1 Max"
        badge="Основная модель"
        text="Для чатов, агентов и длинных задач с кодом. Уже выбрана в Rox, настраивать ничего не нужно."
        price={
          <>
            <b>Бесплатно</b>
            <small>всем, кто зарегистрировался в Rox</small>
          </>
        }
        facts={[
          { name: 'Контекст', value: '256 тыс. токенов' },
          { name: 'Где работает', value: 'приложение и API' },
        ]}
      >
        <SignupButton event="models" />
        <a
          class="rx-button rx-button-line"
          href={STATS_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Лидерборд моделей
        </a>
      </ModelCard>
      <ModelCard
        id="cyber"
        name="Rox Cyber"
        badge="Кибербезопасность"
        text="Ищет уязвимости, проверяет настройки серверов и пишет защищённый код. Для тех, кто отвечает за безопасность."
        price={
          <>
            <b>$1,40</b>
            <small>за миллион токенов на входе</small>
            <b>$5,60</b>
            <small>за миллион токенов на выходе</small>
          </>
        }
        facts={[
          { name: 'Контекст', value: '256 тыс. токенов' },
          { name: 'Повторный вход из кэша', value: '$0,14 за миллион' },
        ]}
      >
        <a class="rx-button" href={API_GUIDE_PATH}>
          Подключить через Rox API
        </a>
      </ModelCard>
    </div>
  );
}
