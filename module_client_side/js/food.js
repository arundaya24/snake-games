(function (global) {
  "use strict";

  const SPAWN_INTERVAL = 3.0; // Muncul acak tiap 3 detik
  const FOOD_LIFETIME = 5.0; // Kedaluwarsa/hilang setelah 5 detik
  const MIN_FOODS = 3; // Jumlah minimum di papan
  const MAX_FOODS = 5; // Jumlah maksimum di papan
  const FOOD_KINDS = ["apple", "citrus", "berry"];

  class FoodManager {
    constructor(cols, rows) {
      this.cols = cols;
      this.rows = rows;
      this.foods = [];
      this.spawnTimer = 0;
      this.nextId = 1;
    }

    reset(snake) {
      this.foods = [];
      this.spawnTimer = 0;
      this.nextId = 1;
      this.ensureMinimumFoods(snake);
    }

    spawnOne(snake) {
      const occupied = new Set();
      for (const seg of snake) {
        occupied.add(`${seg.x},${seg.y}`);
      }
      for (const f of this.foods) {
        occupied.add(`${f.x},${f.y}`);
      }

      const freeCells = [];
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          if (!occupied.has(`${x},${y}`)) {
            freeCells.push({ x, y });
          }
        }
      }

      if (freeCells.length === 0) return false;

      const pick = freeCells[Math.floor(Math.random() * freeCells.length)];
      const kind = FOOD_KINDS[(this.nextId - 1) % FOOD_KINDS.length];
      this.foods.push({
        id: this.nextId++,
        x: pick.x,
        y: pick.y,
        ttl: FOOD_LIFETIME,
        maxTtl: FOOD_LIFETIME,
        kind,
      });
      return true;
    }

    ensureMinimumFoods(snake) {
      while (this.foods.length < MIN_FOODS) {
        if (!this.spawnOne(snake)) break;
      }
    }

    update(dt, snake) {
      for (let i = 0; i < this.foods.length; i++) {
        this.foods[i].ttl -= dt;
      }
      this.foods = this.foods.filter((f) => f.ttl > 0);

      this.spawnTimer += dt;
      while (this.spawnTimer >= SPAWN_INTERVAL) {
        this.spawnTimer -= SPAWN_INTERVAL;
        if (this.foods.length < MAX_FOODS) {
          this.spawnOne(snake);
        }
      }

      this.ensureMinimumFoods(snake);
    }

    consumeAt(x, y, snake) {
      const idx = this.foods.findIndex((f) => f.x === x && f.y === y);
      if (idx === -1) return null;
      const [eaten] = this.foods.splice(idx, 1);
      this.ensureMinimumFoods(snake);
      return eaten;
    }

    getSnapshot() {
      return {
        foods: this.foods.map((f) => ({
          id: f.id,
          x: f.x,
          y: f.y,
          ttl: f.ttl,
          maxTtl: f.maxTtl,
          kind: f.kind,
        })),
        spawnTimer: this.spawnTimer,
        nextId: this.nextId,
      };
    }

    restoreSnapshot(data) {
      this.foods = (data.foods || []).map((f) => ({
        id: f.id,
        x: f.x,
        y: f.y,
        ttl: f.ttl,
        maxTtl: f.maxTtl,
        kind: f.kind,
      }));
      this.spawnTimer = Number(data.spawnTimer) || 0;
      this.nextId = Number(data.nextId) || 1;
    }
  }

  global.PhytonsFood = {
    SPAWN_INTERVAL,
    FOOD_LIFETIME,
    MIN_FOODS,
    MAX_FOODS,
    FoodManager,
  };
})(window);
