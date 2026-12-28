import { createSignal } from 'solid-js';

const [moving, setMoving] = createSignal(true);

/** The visitor's switch for every self-playing scene on the page. */
export { moving as scenesMoving, setMoving as setScenesMoving };
