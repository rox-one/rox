import CaretDown from '@icon/system/regular/caret-down.svg';
import {
  createPromptCopy,
  PromptNotice,
  SetupWithAgentButton,
} from '../components/SetupWithAgent';
import { SDK_AGENT_PROMPT } from '../core/sdk-agent-prompt';
import { ProductLayout } from './ProductPage';
import './rox-sdk-page.css';

/** The product page of the SDK with a prompt for a coding agent. */
export default function RoxSdkPage() {
  const { outcome, copy } = createPromptCopy();
  return (
    <>
      <ProductLayout
        path="/sdk"
        class="rx-sdk"
        actions={<SetupWithAgentButton onPress={copy} />}
      >
        <section
          class="rx-section rx-sdk-prompt"
          aria-labelledby="agent-prompt"
        >
          <h2 id="agent-prompt">Поручите настройку своему агенту</h2>
          <p>
            Скопируйте промпт и отправьте его своему агенту. Он установит пакет,
            подскажет, где взять ключ, и проверит подключение.
          </p>
          <details>
            <summary>
              Прочитать промпт целиком
              <CaretDown width="12" height="12" aria-hidden="true" />
            </summary>
            <pre tabindex="0">{SDK_AGENT_PROMPT}</pre>
          </details>
        </section>
      </ProductLayout>
      <PromptNotice outcome={outcome()} />
    </>
  );
}
