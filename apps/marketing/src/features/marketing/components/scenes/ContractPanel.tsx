import ArrowLeft from '@icon/system/regular/arrow-left.svg';
import {
  createEffect,
  createSignal,
  on,
  onCleanup,
  onMount,
  Show,
  useContext,
} from 'solid-js';
import { isCalm, withAnime } from '../../primitives/motion';
import { SiteIcon } from '../SiteIcon';
import { CONTRACT_MAIL, type Contract, useContract } from './contract';
import { Avatar, PEOPLE, type Person, Tick } from './parts';
import { Turn } from './turn';
import './contract.css';

type TaskSource = {
  title: string;
  from: string;
  at: string;
  body: string;
  task?: { title: string; who: Person; due: string };
};

type Detail = {
  mail: TaskSource;
  source: boolean;
  explain: boolean;
  trigger: HTMLButtonElement;
};

/** The calling scene stays mounted. Closing restores the same selection and focus. */
export function createTaskLink() {
  const turn = useContext(Turn);
  const contract = useContract();
  const [detail, setDetail] = createSignal<Detail>();
  createEffect(
    on(contract.version, () => setDetail(undefined), { defer: true })
  );
  return {
    contract,
    detail,
    open(
      trigger: HTMLButtonElement,
      source = false,
      mail: TaskSource = CONTRACT_MAIL
    ) {
      turn?.take();
      const explain = mail === CONTRACT_MAIL && !source && !contract.linked();
      if (explain) contract.link();
      setDetail({ mail, source, explain, trigger });
    },
    dismiss: () => setDetail(undefined),
    close() {
      const trigger = detail()?.trigger;
      setDetail(undefined);
      trigger?.focus({ preventScroll: true });
    },
  };
}

type Link = ReturnType<typeof createTaskLink>;

export function TaskPanel(props: { link: Link; back: string }) {
  return (
    <Show when={props.link.detail()} keyed>
      {(detail) => (
        <TaskDetail
          detail={detail}
          contract={
            detail.mail === CONTRACT_MAIL ? props.link.contract : undefined
          }
          back={props.back}
          close={props.link.close}
        />
      )}
    </Show>
  );
}

function TaskDetail(props: {
  detail: Detail;
  contract?: Contract;
  back: string;
  close: () => void;
}) {
  const { mail, source, explain } = props.detail;
  const task = mail.task ?? { title: mail.title, who: 'anna', due: undefined };
  const [reading, setReading] = createSignal(source);
  let back!: HTMLButtonElement;
  let subject!: HTMLSpanElement;
  let title!: HTMLSpanElement;
  let reference!: HTMLButtonElement;
  let origin!: HTMLSpanElement;

  // Animation is optional. The subject and the back link stay visible if the
  // import fails, if the preference changes, or if the visitor interrupts it.
  onMount(() => back.focus({ preventScroll: true }));
  const turn = useContext(Turn);
  let played = false;
  createEffect(() => {
    if (reading() || turn?.reduced() || !explain || played || isCalm()) return;
    played = true;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stop = withAnime(({ createTimeline }) => {
      if (media.matches || !subject.isConnected) return;
      const pulse = {
        backgroundColor: [
          'rgba(84,164,242,0)',
          'rgba(84,164,242,.32)',
          'rgba(84,164,242,0)',
        ],
      };
      const timeline = createTimeline({
        defaults: { duration: 360, ease: 'outQuad' },
      })
        .add([subject, title], pulse)
        .add([origin, reference], pulse);
      return () => timeline.revert();
    });
    let cancelled = false;
    const cancel = () => {
      if (!cancelled) stop();
      cancelled = true;
    };
    media.addEventListener('change', cancel, { once: true });
    onCleanup(() => {
      media.removeEventListener('change', cancel);
      cancel();
    });
  });

  const goBack = () => {
    if (source || !reading()) return props.close();
    setReading(false);
    reference.focus({ preventScroll: true });
  };
  return (
    <section
      class="rs-mail-task rs-contract"
      aria-label={
        reading()
          ? `Письмо «${mail.title}»`
          : `Задача из письма «${mail.title}»`
      }
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        goBack();
      }}
    >
      <div class="rs-head">
        <button
          type="button"
          class="rs-title"
          ref={back}
          aria-keyshortcuts="Escape"
          onClick={goBack}
        >
          <ArrowLeft width="14" height="14" aria-hidden="true" />
          {reading() && !source ? 'К задаче' : props.back}
        </button>
        <small>
          Демо ·{' '}
          {reading()
            ? 'Письмо'
            : props.contract
              ? CONTRACT_MAIL.task.id
              : 'Задача из письма'}
        </small>
      </div>
      <div hidden={reading()}>
        <h4 class="rs-card-title">
          <SiteIcon name="task" size={17} />
          <span ref={title}>{task.title}</span>
        </h4>
        <dl>
          <dt>Исполнитель</dt>
          <dd>
            <Avatar person={task.who} doing="отвечает за задачу" />
            {PEOPLE[task.who].name}
          </dd>
          <Show when={task.due}>
            <dt>Срок</dt>
            <dd>
              <SiteIcon name="calendar" size={14} />
              {task.due}
            </dd>
          </Show>
          <dt>Статус</dt>
          <dd>
            <Show
              when={props.contract}
              fallback={
                <>
                  <span class="rs-status" data-status="todo" />К выполнению
                </>
              }
            >
              {(shared) => (
                <button
                  type="button"
                  class="rs-contract-toggle"
                  role="checkbox"
                  aria-label={`Готово: ${task.title}`}
                  aria-checked={shared().done()}
                  onClick={() => shared().toggle()}
                >
                  <span class="rs-square">
                    <Tick on={shared().done()} />
                  </span>
                  {shared().status()}
                </button>
              )}
            </Show>
          </dd>
        </dl>
        <Show when={props.contract}>
          {(shared) => <small role="status">{shared().lastChange()}</small>}
        </Show>
      </div>
      <div class="rs-mail-source">
        <b class="rs-title">
          <SiteIcon name="mail" size={14} />
          <span ref={subject}>{mail.title}</span>
        </b>
        <small>
          <span ref={origin}>
            {mail.from} · {mail.at}
          </span>
        </small>
        <p>{mail.body}</p>
        <button
          type="button"
          class="rs-source-link"
          ref={reference}
          hidden={reading()}
          onClick={() => {
            setReading(true);
            back.focus({ preventScroll: true });
          }}
        >
          <SiteIcon name="link" size={14} />
          Открыть письмо
        </button>
      </div>
    </section>
  );
}
