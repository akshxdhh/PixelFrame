from __future__ import annotations

import math
from dataclasses import dataclass


def _smoothing_factor(cutoff_hz: float, dt_seconds: float) -> float:
    r = 2.0 * math.pi * cutoff_hz * dt_seconds
    return r / (r + 1.0)


def _exp_smooth(alpha: float, current: float, previous: float) -> float:
    return alpha * current + (1.0 - alpha) * previous


class OneEuroFilter:
    """Adaptive low-pass filter: steady when still, responsive during fast motion."""

    def __init__(
        self,
        min_cutoff: float = 1.5,
        beta: float = 0.1,
        derivative_cutoff: float = 1.0,
    ) -> None:
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.derivative_cutoff = derivative_cutoff
        self._prev_val: float | None = None
        self._prev_deriv: float = 0.0
        self._prev_ts_ms: float | None = None

    def reset(self) -> None:
        self._prev_val = None
        self._prev_deriv = 0.0
        self._prev_ts_ms = None

    def filter(self, value: float, timestamp_ms: float) -> float:
        if self._prev_val is None or self._prev_ts_ms is None:
            self._prev_val = value
            self._prev_deriv = 0.0
            self._prev_ts_ms = timestamp_ms
            return value

        dt_ms = max(1.0, timestamp_ms - self._prev_ts_ms)
        dt_sec = dt_ms / 1000.0
        self._prev_ts_ms = timestamp_ms

        raw_deriv = (value - self._prev_val) / dt_sec
        ed_alpha = _smoothing_factor(self.derivative_cutoff, dt_sec)
        deriv = _exp_smooth(ed_alpha, raw_deriv, self._prev_deriv)
        self._prev_deriv = deriv

        cutoff = self.min_cutoff + self.beta * abs(deriv)
        alpha = _smoothing_factor(cutoff, dt_sec)
        filtered = _exp_smooth(alpha, value, self._prev_val)
        self._prev_val = filtered
        return filtered


@dataclass(frozen=True)
class NormalizedRect:
    x: float
    y: float
    width: float
    height: float


class RectSmoother:
    def __init__(self) -> None:
        self._x = OneEuroFilter(1.6, 0.12)
        self._y = OneEuroFilter(1.6, 0.12)
        self._w = OneEuroFilter(1.2, 0.08)
        self._h = OneEuroFilter(1.2, 0.08)

    def reset(self) -> None:
        self._x.reset()
        self._y.reset()
        self._w.reset()
        self._h.reset()

    def smooth(self, rect: NormalizedRect, timestamp_ms: float) -> NormalizedRect:
        x = max(0.0, min(0.92, self._x.filter(rect.x, timestamp_ms)))
        y = max(0.0, min(0.92, self._y.filter(rect.y, timestamp_ms)))
        w = max(0.08, min(1.0 - x, self._w.filter(rect.width, timestamp_ms)))
        h = max(0.08, min(1.0 - y, self._h.filter(rect.height, timestamp_ms)))
        return NormalizedRect(x=x, y=y, width=w, height=h)
