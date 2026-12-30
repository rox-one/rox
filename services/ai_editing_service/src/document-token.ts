import { z } from 'zod';

const Claims = z.object({
  access_level: z.string().optional().catch(undefined),
  actor: z.string().nullish().catch(undefined),
  agent_correlation_id: z.string().nullish().catch(undefined),
  by_program: z.boolean().optional().catch(undefined),
});

/** Read claims only. SyncService must verify this same token before any model or write runs. */
function readClaims(token: string): z.infer<typeof Claims> | undefined {
  try {
    const payload = token.split('.')[1] ?? '';
    const claims = Claims.safeParse(
      JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    );
    return claims.success ? claims.data : undefined;
  } catch {
    return undefined;
  }
}

export function tokenAccessLevel(token: string): string | undefined {
  return readClaims(token)?.access_level;
}

/** Whether a program writes with this token, such as an agent or a bot, rather
 * than a person. */
export function tokenIsForProgram(token: string): boolean {
  const claims = readClaims(token);
  return Boolean(
    claims?.by_program || claims?.actor || claims?.agent_correlation_id
  );
}
