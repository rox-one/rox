import { For, type JSX } from 'solid-js';
import { API_GUIDE_PATH } from '../../core/site-links';
import { SignupButton } from '../SignupButton';
import './model-cards.css';

const BINARY_ROWS = [
  '0 1 1 0 1 0 0 1 0 1 1 0',
  '1 0 0 1 0 1 1 0 1 0 0 1',
  '0 1 0 1 1 0 1 0 0 1 1 0',
  '1 1 0 0 1 0 0 1 1 0 1 0',
  '0 0 1 1 0 1 0 1 0 1 0 1',
  '1 0 1 0 0 1 1 0 1 0 1 1',
  '0 1 1 0 1 0 0 1 0 1 0 0',
  '1 0 0 1 1 0 1 0 1 1 0 1',
] as const;

const MATRIX_ROWS = [
  'ｱ 7 ｳ ｴ 0 ｶ ｷ 9 ｸ ｹ ｺ ｻ',
  'ｼ ｽ 1 ｾ ｿ ﾀ ﾁ ﾂ ﾃ 4 ﾄ ﾅ',
  'ﾆ ﾇ ﾈ ﾉ ﾊ ﾋ ﾌ 2 ﾍ ﾎ ﾏ ﾐ',
  'ﾑ 5 ﾒ ﾓ ﾔ ﾕ ﾖ ﾗ ﾘ ﾙ 0 ﾚ',
  'ﾛ ﾜ ﾝ 8 ｱ ｲ ｳ ｴ ｵ ｶ ｷ ｸ',
  'ｹ ｺ ｻ ｼ 3 ｽ ｾ ｿ ﾀ ﾁ ﾂ ﾃ',
  'ﾄ ﾅ ﾆ ﾇ ﾈ 6 ﾉ ﾊ ﾋ ﾌ ﾍ ﾎ',
  'ﾏ ﾐ ﾑ ﾒ ﾓ ﾔ 1 ﾕ ﾖ ﾗ ﾘ ﾙ',
] as const;

function GlyphBackdrop(props: { kind: 'binary' | 'matrix' }) {
  const rows = props.kind === 'binary' ? BINARY_ROWS : MATRIX_ROWS;
  const patternId = props.kind === 'binary' ? 'rx-glyph-bin' : 'rx-glyph-mtx';
  return (
    <svg class="rx-model-glyphs" data-glyphs={props.kind} aria-hidden="true">
      <defs>
        <pattern
          id={patternId}
          width="192"
          height="144"
          patternUnits="userSpaceOnUse"
        >
          <For each={rows}>
            {(row, index) => (
              <text x="4" y={14 + index() * 18} textLength="184">
                {row}
              </text>
            )}
          </For>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}

function ModelCard(props: {
  id: string;
  glyphs: 'binary' | 'matrix';
  name: string;
  badge: string;
  text: string;
  price: JSX.Element;
  facts: readonly { name: string; value: string }[];
  children: JSX.Element;
}) {
  return (
    <article class="rx-model" data-model={props.id}>
      <GlyphBackdrop kind={props.glyphs} />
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

/** The own models of Rox: one is free in the app, one is paid by use. The prices
    are also in the guide to Rox API, `apps/docs/developers/api.mdx` and its
    Russian copy; change them together. */
export function ModelCards() {
  return (
    <div class="rx-models">
      <ModelCard
        id="free"
        glyphs="binary"
        name="Бесплатная безлимитная модель"
        badge="Включена сразу"
        text="Полноценный ИИ для чатов, писем, документов, задач и агентов уже встроен в Rox. Настраивать ничего не нужно."
        price={
          <span>
            <b>0 ₽</b>
            <small>для каждого аккаунта, карта не нужна</small>
          </span>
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
        id="cyber"
        glyphs="matrix"
        name="Rox Cyber"
        badge="Кибербезопасность"
        text="Ищет уязвимости, проверяет настройки серверов и пишет защищённый код. Для тех, кто отвечает за безопасность."
        price={
          <>
            <span>
              <b>$0,60</b>
              <small>за миллион токенов на входе</small>
            </span>
            <span>
              <b>$1,20</b>
              <small>за миллион токенов на выходе</small>
            </span>
          </>
        }
        facts={[
          { name: 'Где работает', value: 'Rox API' },
          { name: 'Имя в API', value: 'rox/rox-r1-cyber-beta' },
        ]}
      >
        <a class="rx-button" href={API_GUIDE_PATH}>
          Подключить через Rox API
        </a>
      </ModelCard>
    </div>
  );
}
