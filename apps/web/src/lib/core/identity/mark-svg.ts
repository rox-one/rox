import {
  calm,
  centers,
  letters,
  loopMs,
  outlines,
  side,
  starts,
  steps,
  type Tempo,
  type Turns,
  windowOf,
} from './signature';

type Colors = readonly [stem: string, bowl: string];

/** The resting R as two filled paths. */
export function stillMark([stem, bowl]: Colors, turns: Turns = letters[0]) {
  const [left, right] = outlines(turns);
  return `<path fill="${stem}" d="${left}"/><path fill="${bowl}" d="${right}"/>`;
}

// The curve every tool knows for the easing in signature.ts.
const TURN = '.83 0 .17 1';
const REST = '0 0 1 1';
const short = (n: number) => String(+n.toFixed(5)).replace(/^0\./, '.');

/** The loop without script: each quarter turns itself, in a few keyframes. */
export function movingMark(colors: Colors, tempo: Tempo = calm) {
  const loop = loopMs(tempo);
  const half = side / 2;
  const shape = `M${-half} ${-half}H${half}A${side} ${side} 0 0 1 ${-half} ${half}Z`;
  return centers
    .map(([x, y], q) => {
      const times: number[] = [0];
      const angles: number[] = [starts[0][q] * 90];
      const splines: string[] = [];
      const [from, to] = windowOf(q);
      for (const [i] of letters.entries()) {
        const start = i * (tempo.hold + tempo.move) + tempo.hold;
        times.push((start + from * tempo.move) / loop);
        times.push((start + to * tempo.move) / loop);
        angles.push(starts[i][q] * 90, (starts[i][q] + steps[i][q]) * 90);
        splines.push(REST, TURN);
      }
      if (times[times.length - 1] < 1) {
        times.push(1);
        angles.push(angles[angles.length - 1]);
        splines.push(REST);
      }
      return `<g transform="translate(${x} ${y})"><path fill="${colors[q % 2]}" d="${shape}" transform="rotate(${angles[0]})"><animateTransform attributeName="transform" type="rotate" calcMode="spline" dur="${loop}ms" keyTimes="${times.map(short).join(';')}" values="${angles.join(';')}" keySplines="${splines.join(';')}" repeatCount="indefinite"/></path></g>`;
    })
    .join('');
}
