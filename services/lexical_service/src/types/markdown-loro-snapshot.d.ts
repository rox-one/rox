export function markdownToLoroSnapshot(
  markdown: string,
  initialPins?: string[],
  author?: { writtenByProgram?: boolean }
): Promise<Uint8Array | undefined>;
