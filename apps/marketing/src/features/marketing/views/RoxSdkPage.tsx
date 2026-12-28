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
          <h2 id="agent-prompt">Настройку можно поручить агенту</h2>
          <p>
            Скопируйте промпт и отправьте его своему агенту. Он установит пакет,
            подскажет, где взять ключ, и проверит подключение.
          </p>
          <details>
            <summary>Посмотреть промпт</summary>
            <pre tabindex="0">{SDK_AGENT_PROMPT}</pre>
          </details>
        </section>
      </ProductLayout>
      <PromptNotice outcome={outcome()} />
    </>
  );
}
