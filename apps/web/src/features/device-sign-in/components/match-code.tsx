import { t } from '@app/lib/i18n';

/** The number both devices show, large enough to compare across a desk. */
export function MatchCode(props: { value: string }) {
  return (
    <strong
      aria-label={t('deviceSignIn.matchCodeLabel', { code: props.value })}
      class="block text-center text-4xl font-medium tracking-[0.25em] text-ink tabular-nums"
    >
      {props.value}
    </strong>
  );
}
