/**
 * Y-axis range fitted to the data (instead of starting at 0), so small price
 * movements are visible. Returns a padded domain with round tick values.
 */
export function fitAxis(values: (number | null | undefined)[], tickCount = 5) {
  const nums = values.filter((v): v is number => typeof v === "number" && isFinite(v));
  if (nums.length === 0) return { domain: [0, "auto"] as [number, "auto"], ticks: undefined, decimals: 0 };

  let lo = Math.min(...nums);
  let hi = Math.max(...nums);
  // A flat series still gets a visible band around it (±5%).
  const span = hi - lo || Math.abs(hi) * 0.1 || 1;
  lo -= span * 0.15;
  hi += span * 0.15;
  if (Math.min(...nums) >= 0) lo = Math.max(0, lo);

  const raw = (hi - lo) / (tickCount - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;

  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + (step / mag === 2.5 ? 1 : 0));
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Number(t.toFixed(decimals)));
  return { domain: [ticks[0], ticks[ticks.length - 1]] as [number, number], ticks, decimals };
}
