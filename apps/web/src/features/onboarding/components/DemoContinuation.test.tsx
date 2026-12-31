/** @vitest-environment jsdom */
import { t } from '@app/lib/i18n';
import { render } from 'solid-js/web';
import { expect, it, vi } from 'vitest';
import { DemoContinuation } from './DemoContinuation';

it.each([
  ['support', 'common.demoSupportTitle', 'common.demoSupportBody'],
  ['contract', 'common.demoContractTitle', 'common.demoContractBody'],
  ['meeting', 'common.demoMeetingTitle', 'common.demoMeetingBody'],
] as const)(
  'opens a separate editable %s draft only on request',
  (example, title, body) => {
    const target = document.body.appendChild(document.createElement('div'));
    const open = vi.fn();
    const skip = vi.fn();
    const dispose = render(
      () => <DemoContinuation example={example} onOpen={open} onSkip={skip} />,
      target
    );
    try {
      expect(target.querySelector('h2')?.textContent).toBe(t(title));
      expect(open).not.toHaveBeenCalled();
      target.querySelector('button')?.click();
      expect(open).toHaveBeenCalledWith({
        initialTitle: t(title),
        initialContent: t(body),
        composerContext: { key: 'rox-demo-' + example },
      });
      expect(skip).not.toHaveBeenCalled();
    } finally {
      dispose();
      target.remove();
    }
  }
);

it('lets returning users skip the sample without opening a draft', () => {
  const target = document.body.appendChild(document.createElement('div'));
  const open = vi.fn();
  const skip = vi.fn();
  const dispose = render(
    () => <DemoContinuation example="meeting" onOpen={open} onSkip={skip} />,
    target
  );
  try {
    target.querySelectorAll('button')[1].click();
    expect(skip).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  } finally {
    dispose();
    target.remove();
  }
});
