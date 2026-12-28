/** The site on this computer: `bun run dev`, then http://localhost:8790. */
import worker from '../src/worker';

const server = Bun.serve({
  port: Number(process.env.PORT ?? 8790),
  fetch: (request) => worker.fetch(request),
});
console.log(`http://localhost:${server.port}`);
