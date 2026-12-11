import type { NormalizedRect } from '../types/pixelframe';

function smoothingFactor(cutoffHz: number, dtSeconds: number): number {
  const r = 2 * Math.PI * cutoffHz * dtSeconds;
  return r / (r + 1);
}

function exponentialSmooth(alpha: number, current: number, previous: number): number {
  return alpha * current + (1 - alpha) * previous;
}

/**
 * One-Euro adaptive low-pass filter: jitter-free when stationary, low-latency when moving fast.
 */
export class OneEuroFilter {
  private prevValue: number | null = null;
  private prevDerivative = 0;
  private prevTimestampMs: number | null = null;

  constructor(
    private readonly minCutoff = 1.4,
    private readonly beta = 0.08,
    private readonly derivativeCutoff = 1.0,
  ) {}

  public reset(): void {
    this.prevValue = null;
    this.prevDerivative = 0;
    this.prevTimestampMs = null;
  }

  public filter(value: number, timestampMs: number): number {
    if (this.prevValue === null || this.prevTimestampMs === null) {
      this.prevValue = value;
      this.prevDerivative = 0;
      this.prevTimestampMs = timestampMs;
      return value;
    }

    const dtMs = Math.max(1, timestampMs - this.prevTimestampMs);
    const dtSeconds = dtMs / 1000;
    this.prevTimestampMs = timestampMs;

    const rawDerivative = (value - this.prevValue) / dtSeconds;
    const edAlpha = smoothingFactor(this.derivativeCutoff, dtSeconds);
    const filteredDerivative = exponentialSmooth(edAlpha, rawDerivative, this.prevDerivative);
    this.prevDerivative = filteredDerivative;

    const cutoff = this.minCutoff + this.beta * Math.abs(filteredDerivative);
    const alpha = smoothingFactor(cutoff, dtSeconds);
    const filteredValue = exponentialSmooth(alpha, value, this.prevValue);
    this.prevValue = filteredValue;
    return filteredValue;
  }
}

export class RectSmoother {
  private readonly xFilter = new OneEuroFilter(1.6, 0.12, 1.0);
  private readonly yFilter = new OneEuroFilter(1.6, 0.12, 1.0);
  private readonly wFilter = new OneEuroFilter(1.3, 0.08, 1.0);
  private readonly hFilter = new OneEuroFilter(1.3, 0.08, 1.0);

  public reset(): void {
    this.xFilter.reset();
    this.yFilter.reset();
    this.wFilter.reset();
    this.hFilter.reset();
  }

  public smooth(rect: NormalizedRect, timestampMs: number): NormalizedRect {
    const x = Math.max(0, Math.min(0.95, this.xFilter.filter(rect.x, timestampMs)));
    const y = Math.max(0, Math.min(0.95, this.yFilter.filter(rect.y, timestampMs)));
    const width = Math.max(0.08, Math.min(1 - x, this.wFilter.filter(rect.width, timestampMs)));
    const height = Math.max(0.08, Math.min(1 - y, this.hFilter.filter(rect.height, timestampMs)));
    return { x, y, width, height };
  }
}
