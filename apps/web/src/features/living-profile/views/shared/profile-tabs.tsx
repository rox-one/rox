import { t } from '@app/lib/i18n';
import { Tabs } from '@ui';
import { match } from 'ts-pattern';
import type { ProfileScreen } from '../../primitives/profile-screen';

type Tab = 'twin' | 'sign' | 'sources';

/** The three parts of a profile; areas and facts belong to the twin. */
export function ProfileTabs(props: { screen: ProfileScreen }) {
  const tab = () =>
    match(props.screen.place()?.kind)
      .returnType<Tab>()
      .with('sign', () => 'sign')
      .with('sources', 'source', () => 'sources')
      .otherwise(() => 'twin');
  return (
    <Tabs<Tab>
      aria-label={t('livingProfile.sectionsLabel')}
      size="md"
      touch="pills"
      options={[
        { value: 'twin', label: t('livingProfile.title') },
        { value: 'sign', label: t('livingProfile.sign') },
        { value: 'sources', label: t('livingProfile.sources') },
      ]}
      value={tab()}
      onChange={(kind) => props.screen.open({ kind })}
    />
  );
}
