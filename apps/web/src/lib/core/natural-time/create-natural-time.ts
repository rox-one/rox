import { timeWasmCall } from '@app/lib/devtools/wasm';
import { readRussianInput } from '@core/util/dateSearch/russianInput';
import { fireAndForget } from '@core/util/fireAndForget';
import { Telemetry } from '@rox-one/observability';
import { ResultAsync } from 'neverthrow';
import { type Accessor, createSignal } from 'solid-js';
import { loadNaturalTimeWasm, type NaturalTimeWasmModule } from './wasm-module';

/** The natural_time reader as it loads. A failed load is tried again by the next caller. */
export type NaturalTimeState =
  | { status: 'loading' }
  | { status: 'ready'; reader: NaturalTimeWasmModule }
  | { status: 'failed' };

/** Starts loading the reader, without suspending while it loads. */
export function createNaturalTime(): Accessor<NaturalTimeState> {
  const [state, setState] = createSignal<NaturalTimeState>({
    status: 'loading',
  });
  fireAndForget(loadInto(setState), 'natural-time');
  return state;
}

async function loadInto(setState: (state: NaturalTimeState) => void) {
  const loaded = await ResultAsync.fromPromise(
    loadNaturalTimeWasm(),
    (error) => error
  );
  if (loaded.isErr()) {
    Telemetry.error(loaded.error, { surface: 'natural-time' });
    setState({ status: 'failed' });
    return;
  }
  setState({ status: 'ready', reader: reportingReads(loaded.value) });
}

/** The English reader, given Russian too, with each read reported to devtools. */
function reportingReads(wasm: NaturalTimeWasmModule): NaturalTimeWasmModule {
  return {
    default: wasm.default,
    read: (phrase, ...rest) =>
      timeWasmCall('natural_time', 'read', () =>
        wasm.read(readRussianInput(phrase), ...rest)
      ),
    readOtherMeridiem: (phrase, ...rest) =>
      timeWasmCall('natural_time', 'readOtherMeridiem', () =>
        wasm.readOtherMeridiem(readRussianInput(phrase), ...rest)
      ),
  };
}
