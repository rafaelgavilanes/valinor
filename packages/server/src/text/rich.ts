import type { SpanClass, TextSpan } from '@aurinor/shared';

/** A piece of a line with its colour. */
export const span = (c: SpanClass, s: string): TextSpan => ({ c, s });

const BAR = 10;

/** A bar drawn with letters, so that it lines up in the log: the full part and the empty part. */
export function bar(tone: SpanClass, value: number, max: number, width = BAR): TextSpan[] {
  const full = max > 0 ? Math.max(0, Math.min(width, Math.round((value / max) * width))) : 0;
  // Something left is never drawn as nothing, and something missing is never drawn as full.
  const shown = value > 0 && full === 0 ? 1 : value < max && full === width ? width - 1 : full;
  return [span(tone, '█'.repeat(shown)), span('dim', '░'.repeat(width - shown))];
}

/** A name and what it is worth, in a cell of fixed width: columns of these line up. */
export function cell(label: string, value: string, labelWidth: number, valueWidth: number): TextSpan[] {
  return [span('label', label.padEnd(labelWidth)), span('value', ` ${value.padStart(valueWidth)}`)];
}

/** Cells side by side, `perRow` to a line, with a gap between them. */
export function grid(cells: TextSpan[][], perRow: number, gap = '   '): TextSpan[][] {
  const rows: TextSpan[][] = [];
  for (let i = 0; i < cells.length; i += perRow) {
    const row: TextSpan[] = [];
    cells.slice(i, i + perRow).forEach((c, j) => row.push(...(j ? [{ s: gap }] : []), ...c));
    rows.push(row);
  }
  return rows;
}
