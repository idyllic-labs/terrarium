/** Terminal colour. NO_COLOR and pipes get plain text. */
const on = process.env.NO_COLOR === undefined && (process.stdout.isTTY === true || process.env.FORCE_COLOR !== undefined);
const paint = (r: number, g: number, b: number) => (text: string) => (on ? `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m` : text);
export const blue = paint(143, 184, 255), pink = paint(255, 170, 179), amber = paint(255, 207, 112), ice = paint(168, 226, 240), bone = paint(241, 239, 232), quiet = paint(130, 135, 146);
export const bold = (text: string) => (on ? `\x1b[1m${text}\x1b[22m` : text);
