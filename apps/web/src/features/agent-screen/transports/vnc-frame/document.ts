/** Nothing loads from anywhere; the one inline module script is the bundle below. */
export const VNC_FRAME_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:";

/**
 * The document of a sandboxed frame that runs noVNC. `</script`, `<script` and
 * `<!--` inside the bundle (in any case) would end or change the inline script,
 * so their `<` is written as `\x3c`, which means the same inside the
 * JavaScript strings and regexes where such text can occur.
 *
 * `connect` is the one origin the frame may connect to; without it the frame
 * has no network at all. It is put into markup: pass only a checked origin.
 */
export function vncFrameDocument(code: string, connect?: string): string {
  const inline = code.replace(/<(\/?script|!--)/gi, '\\x3c$1');
  const policy = connect
    ? `${VNC_FRAME_CSP}; connect-src ${connect}`
    : VNC_FRAME_CSP;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>html,body,#screen{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}</style></head><body><div id="screen"></div><script type="module">${inline}</script></body></html>`;
}
