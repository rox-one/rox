import { cleanup, render } from '@solidjs/testing-library';
import { afterEach, describe, expect, it } from 'vitest';
import { FREE_AI } from '../../core/plan-catalog';
import { PRODUCT_PAGES } from '../../core/product-pages';
import { ModelCards } from './ModelCards';

afterEach(cleanup);

describe('Free model conditions', () => {
  it('shares app usage, exhaustion and API terms with the agent FAQ', () => {
    const { container } = render(() => <ModelCards />);
    const faq = PRODUCT_PAGES['/agents'].questions.map(({ a }) => a).join(' ');
    for (const condition of [FREE_AI.usage, FREE_AI.exhausted, FREE_AI.api]) {
      expect(container.textContent).toContain(condition);
      expect(faq).toContain(condition);
    }
    expect(container.textContent + faq).not.toMatch(/безлимит|без лимит|70%/i);
  });
});
