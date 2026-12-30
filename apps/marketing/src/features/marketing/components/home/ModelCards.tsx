import { For, type JSX } from 'solid-js';
import { FREE_AI } from '../../core/plan-catalog';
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

export function ModelCards() {
  return (
    <div class="rx-models">
      <ModelCard
        id="free"
        glyphs="binary"
        name={FREE_AI.model}
        badge="Входит в Free"
        text={FREE_AI.usage}
        price={
          <>
            <b>$0</b>
            <small>за тариф Free</small>
          </>
        }
        facts={[
          { name: 'Лимит', value: FREE_AI.exhausted },
          { name: 'API', value: FREE_AI.api },
        ]}
      >
        <SignupButton event="models" />
        <a class="rx-button rx-button-line" href="/pricing">
          Тарифы и модели
        </a>
      </ModelCard>
      <ModelCard
        id="harness"
        glyphs="matrix"
        name="Как работает агент"
        badge="Контекст"
        text="Агент собирает материалы из писем, задач и документов. Для длинных диалогов Rox сжимает контекст и повторно использует данные из кэша."
        price={
          <>
            <b>Кэш</b>
            <small>ускоряет повторную обработку общих частей запроса</small>
          </>
        }
        facts={[
          {
            name: 'Расход',
            value: 'Зависит от модели, длины контекста и числа шагов.',
          },
          {
            name: 'Проверка',
            value: 'Перед отправкой проверьте ответ и источники.',
          },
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
