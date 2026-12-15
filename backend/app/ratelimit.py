from __future__ import annotations

import math
import time
from collections import deque


class SlidingWindowRateLimiter:
    """In-memory per-API-key sliding 60-second window RPM rate limiter."""

    def __init__(self, window_seconds: float = 60.0) -> None:
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = {}

    def check(self, key_id: str, limit_rpm: int) -> tuple[bool, int, int]:
        """Record a request if under `limit_rpm`.

        Returns:
            (allowed, remaining, retry_after_seconds)
        """
        if limit_rpm <= 0:
            return True, 999999, 0

        now = time.monotonic()
        cutoff = now - self.window_seconds
        bucket = self._buckets.get(key_id)
        if bucket is None:
            bucket = deque()
            self._buckets[key_id] = bucket

        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= limit_rpm:
            retry_after = max(1, math.ceil(self.window_seconds - (now - bucket[0])))
            return False, 0, retry_after

        bucket.append(now)
        remaining = max(0, limit_rpm - len(bucket))

        # Periodic cleanup if buckets grow very large
        if len(self._buckets) > 2000:
            stale = [k for k, dq in self._buckets.items() if not dq or dq[-1] <= cutoff]
            for k in stale:
                self._buckets.pop(k, None)

        return True, remaining, 0

    def reset(self) -> None:
        self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter(window_seconds=60.0)
