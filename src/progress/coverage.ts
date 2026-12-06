import type { Interval } from '../shared/types';
export function mergeIntervals(intervals: Interval[], duration: number): Interval[] {
  const sorted = intervals.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .map(([a, b]) => [Math.max(0, a), Math.min(duration > 0 ? duration : b, b)] as Interval)
    .filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  const result: Interval[] = [];
  for (const interval of sorted) {
    const last = result.at(-1);
    if (last && interval[0] <= last[1] + 0.25) last[1] = Math.max(last[1], interval[1]);
    else result.push([...interval]);
  }
  return result;
}
export function watchedSeconds(intervals: Interval[]): number { return intervals.reduce((sum, [a, b]) => sum + b - a, 0); }
