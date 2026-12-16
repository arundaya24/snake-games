(function (global) {
  "use strict";

  const MAX_REWIND_SECONDS = 5;
  const SAMPLE_INTERVAL = 0.1; // 10 snapshot/detik untuk presisi rewind per 1 detik
  const MAX_HISTORY_AGE = 6.0;

  function cloneSnapshot(snap) {
    if (!snap) return null;
    return {
      snake: snap.snake.map((seg) => ({ x: seg.x, y: seg.y })),
      direction: { dx: snap.direction.dx, dy: snap.direction.dy },
      directionQueue: (snap.directionQueue || []).map((d) => ({ dx: d.dx, dy: d.dy })),
      score: snap.score,
      foodEaten: Number(snap.foodEaten) || 0,
      elapsedTime: snap.elapsedTime,
      moveAccumulator: snap.moveAccumulator,
      foodState: {
        foods: (snap.foodState.foods || []).map((f) => ({
          id: f.id,
          x: f.x,
          y: f.y,
          ttl: f.ttl,
          maxTtl: f.maxTtl,
          kind: f.kind,
        })),
        spawnTimer: snap.foodState.spawnTimer,
        nextId: snap.foodState.nextId,
      },
    };
  }

  class RewindManager {
    constructor() {
      this.snapshots = [];
      this.sampleAccumulator = 0;
      this.isRewinding = false;
      this.preRewindSnapshot = null;
    }

    reset(initialSnapshot) {
      this.snapshots = initialSnapshot ? [cloneSnapshot(initialSnapshot)] : [];
      this.sampleAccumulator = 0;
      this.isRewinding = false;
      this.preRewindSnapshot = null;
    }

    record(dt, createSnapshotFn) {
      this.sampleAccumulator += dt;
      if (this.sampleAccumulator < SAMPLE_INTERVAL) return;

      while (this.sampleAccumulator >= SAMPLE_INTERVAL) {
        this.sampleAccumulator -= SAMPLE_INTERVAL;
      }

      const snap = cloneSnapshot(createSnapshotFn());
      this.snapshots.push(snap);

      // Pertahankan snapshot dalam rentang 6 detik terakhir (selalu sisakan minimal 1)
      const cutoff = snap.elapsedTime - MAX_HISTORY_AGE;
      while (this.snapshots.length > 2 && this.snapshots[1].elapsedTime <= cutoff) {
        this.snapshots.shift();
      }
    }

    enterRewind(currentSnapshot) {
      this.isRewinding = true;
      this.preRewindSnapshot = cloneSnapshot(currentSnapshot);
    }

    getMaxAvailableSeconds() {
      if (!this.preRewindSnapshot || this.snapshots.length === 0) return 0;
      const earliest = this.snapshots[0].elapsedTime;
      const span = Math.max(0, this.preRewindSnapshot.elapsedTime - earliest);
      return Math.min(MAX_REWIND_SECONDS, span);
    }

    getSnapshotAtOffset(secondsBack) {
      if (!this.preRewindSnapshot) return { snapshot: null, actualOffset: 0 };

      const clampedBack = Math.max(0, Math.min(MAX_REWIND_SECONDS, Number(secondsBack) || 0));
      if (clampedBack === 0 || this.snapshots.length === 0) {
        return {
          snapshot: cloneSnapshot(this.preRewindSnapshot),
          actualOffset: 0,
        };
      }

      const targetTime = Math.max(0, this.preRewindSnapshot.elapsedTime - clampedBack);
      let best = this.snapshots[0];
      let bestDiff = Math.abs(best.elapsedTime - targetTime);

      for (let i = 1; i < this.snapshots.length; i++) {
        const diff = Math.abs(this.snapshots[i].elapsedTime - targetTime);
        if (diff <= bestDiff) {
          best = this.snapshots[i];
          bestDiff = diff;
        }
      }

      return {
        snapshot: cloneSnapshot(best),
        actualOffset: Math.max(0, this.preRewindSnapshot.elapsedTime - best.elapsedTime),
      };
    }

    confirmRewind(chosenSnapshot) {
      const target = cloneSnapshot(chosenSnapshot);
      // Pangkas riwayat masa depan setelah titik rewind agar timeline tetap konsisten
      this.snapshots = this.snapshots.filter(
        (s) => s.elapsedTime <= target.elapsedTime + 0.0005
      );
      if (
        this.snapshots.length === 0 ||
        Math.abs(this.snapshots[this.snapshots.length - 1].elapsedTime - target.elapsedTime) > 0.001
      ) {
        this.snapshots.push(cloneSnapshot(target));
      }
      this.sampleAccumulator = 0;
      this.isRewinding = false;
      this.preRewindSnapshot = null;
      return target;
    }

    cancelRewind() {
      const restored = cloneSnapshot(this.preRewindSnapshot);
      this.isRewinding = false;
      this.preRewindSnapshot = null;
      return restored;
    }
  }

  global.PhytonsRewind = {
    MAX_REWIND_SECONDS,
    SAMPLE_INTERVAL,
    RewindManager,
    cloneSnapshot,
  };
})(window);
