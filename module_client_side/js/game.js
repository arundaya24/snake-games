(function (global) {
  "use strict";

  const BOARD_WIDTH = 960;
  const BOARD_HEIGHT = 600;
  const CELL_SIZE = 20;
  const GRID_COLS = BOARD_WIDTH / CELL_SIZE; // 48
  const GRID_ROWS = BOARD_HEIGHT / CELL_SIZE; // 30
  const INITIAL_SNAKE_LENGTH = 6;
  const SPEED_CELLS_PER_SEC = 4;
  const STEP_INTERVAL = 1 / SPEED_CELLS_PER_SEC; // 0.25s per petak

  const DIR_MAP = {
    ArrowUp: { dx: 0, dy: -1 },
    KeyW: { dx: 0, dy: -1 },
    ArrowDown: { dx: 0, dy: 1 },
    KeyS: { dx: 0, dy: 1 },
    ArrowLeft: { dx: -1, dy: 0 },
    KeyA: { dx: -1, dy: 0 },
    ArrowRight: { dx: 1, dy: 0 },
    KeyD: { dx: 1, dy: 0 },
  };

  const FOOD_PALETTE = {
    apple: { fill: "#ff4757", highlight: "#ff9aa2", ring: "#ff7f8a" },
    citrus: { fill: "#ffa502", highlight: "#ffd480", ring: "#ffc048" },
    berry: { fill: "#2ed573", highlight: "#9ff3c0", ring: "#7bed9f" },
  };

  // DOM References
  const instructionsScreen = document.getElementById("instructions-screen");
  const gameScreen = document.getElementById("game-screen");
  const startForm = document.getElementById("start-form");
  const playerNameInput = document.getElementById("player-name");
  const playBtn = document.getElementById("play-btn");
  const menuHighScoreEl = document.getElementById("menu-highscore");

  const hudPlayerEl = document.getElementById("hud-player");
  const hudScoreEl = document.getElementById("hud-score");
  const hudTimeEl = document.getElementById("hud-time");
  const hudHighScoreEl = document.getElementById("hud-highscore");
  const muteBtn = document.getElementById("mute-btn");

  const boardStage = document.querySelector(".board-stage");
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const rewindBanner = document.getElementById("rewind-banner");
  const rewindBannerTime = document.getElementById("rewind-banner-time");

  const normalControls = document.getElementById("normal-controls");
  const rewindBtn = document.getElementById("rewind-btn");
  const rewindControls = document.getElementById("rewind-controls");
  const rewindSlider = document.getElementById("rewind-slider");
  const rewindOffsetText = document.getElementById("rewind-offset-text");
  const applyRewindBtn = document.getElementById("apply-rewind-btn");
  const cancelRewindBtn = document.getElementById("cancel-rewind-btn");

  const gameOverOverlay = document.getElementById("gameover-overlay");
  const goPlayerEl = document.getElementById("go-player");
  const goScoreEl = document.getElementById("go-score");
  const goHighScoreEl = document.getElementById("go-highscore");
  const goTimeEl = document.getElementById("go-time");
  const goNewRecordEl = document.getElementById("go-new-record");
  const playAgainBtn = document.getElementById("play-again-btn");
  const backMenuBtn = document.getElementById("back-menu-btn");
  const srAnnouncer = document.getElementById("sr-announcer");

  // Audio SFX
  const sounds = {
    start: new Audio("assets/audio/start.wav"),
    eat: new Audio("assets/audio/eat.wav"),
    rewind: new Audio("assets/audio/rewind.wav"),
    gameover: new Audio("assets/audio/gameover.wav"),
  };

  Object.values(sounds).forEach((audio) => {
    audio.preload = "auto";
  });

  // Managers
  const storage = global.PhytonsStorage;
  const foodManager = new global.PhytonsFood.FoodManager(GRID_COLS, GRID_ROWS);
  const rewindManager = new global.PhytonsRewind.RewindManager();

  // Game State
  let gameState = "MENU"; // MENU | PLAYING | REWIND | GAMEOVER
  let playerName = "";
  let snake = [];
  let direction = { dx: 1, dy: 0 };
  let directionQueue = [];
  let score = INITIAL_SNAKE_LENGTH;
  let highScore = storage.getHighScore();
  let roundBaselineHighScore = highScore;
  let elapsedTime = 0;
  let moveAccumulator = 0;
  let muted = storage.getMuted();

  let rafId = null;
  let lastFrameTime = 0;
  let activePreviewSnapshot = null;

  function announce(message) {
    if (srAnnouncer) {
      srAnnouncer.textContent = message;
    }
  }

  function playSfx(name) {
    if (muted) return;
    const base = sounds[name];
    if (!base) return;
    try {
      base.currentTime = 0;
      const p = base.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {});
      }
    } catch (_err) {
      // Abaikan jika browser memblokir autoplay audio
    }
  }

  function formatTime(seconds) {
    const totalSec = Math.max(0, Math.floor(seconds));
    const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const secs = String(totalSec % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function createInitialSnake() {
    const centerRow = Math.floor(GRID_ROWS / 2); // 15
    const headX = Math.floor(GRID_COLS / 2) + 2; // 26 -> rentang x: 21..26 (21 kiri, 6 ular, 21 kanan)
    const segments = [];
    for (let i = 0; i < INITIAL_SNAKE_LENGTH; i++) {
      segments.push({ x: headX - i, y: centerRow });
    }
    return segments;
  }

  function captureSnapshot() {
    return {
      snake: snake.map((seg) => ({ x: seg.x, y: seg.y })),
      direction: { dx: direction.dx, dy: direction.dy },
      directionQueue: directionQueue.map((d) => ({ dx: d.dx, dy: d.dy })),
      score,
      elapsedTime,
      moveAccumulator,
      foodState: foodManager.getSnapshot(),
    };
  }

  function applySnapshot(snapshot) {
    snake = snapshot.snake.map((seg) => ({ x: seg.x, y: seg.y }));
    direction = { dx: snapshot.direction.dx, dy: snapshot.direction.dy };
    directionQueue = (snapshot.directionQueue || []).map((d) => ({
      dx: d.dx,
      dy: d.dy,
    }));
    score = snapshot.score;
    elapsedTime = snapshot.elapsedTime;
    moveAccumulator = snapshot.moveAccumulator;
    foodManager.restoreSnapshot(snapshot.foodState);
    updateHud(score, elapsedTime);
  }

  function updateHud(displayScore = score, displayTime = elapsedTime) {
    hudPlayerEl.textContent = playerName;
    hudScoreEl.textContent = String(displayScore);
    hudTimeEl.textContent = formatTime(displayTime);
    hudHighScoreEl.textContent = String(Math.max(highScore, displayScore));
  }

  function updateMuteUI() {
    muteBtn.textContent = muted ? "SFX: OFF" : "SFX: ON";
    muteBtn.setAttribute("aria-pressed", String(muted));
  }

  function syncPlayButtonState() {
    const valid = playerNameInput.value.trim().length > 0;
    playBtn.disabled = !valid;
  }

  function startNewGame() {
    const rawName = playerNameInput.value.trim();
    if (!rawName) return;

    playerName = rawName;
    storage.saveLastPlayer(playerName);

    snake = createInitialSnake();
    direction = { dx: 1, dy: 0 };
    directionQueue = [];
    score = INITIAL_SNAKE_LENGTH;
    elapsedTime = 0;
    moveAccumulator = 0;

    highScore = storage.getHighScore();
    roundBaselineHighScore = highScore;
    if (score > highScore) {
      highScore = score;
      storage.saveHighScore(highScore, playerName);
    }

    foodManager.reset(snake);
    rewindManager.reset(captureSnapshot());

    gameState = "PLAYING";
    instructionsScreen.hidden = true;
    gameScreen.hidden = false;
    gameOverOverlay.hidden = true;
    rewindControls.hidden = true;
    normalControls.hidden = false;
    rewindBanner.hidden = true;
    boardStage.classList.remove("is-rewinding");

    updateHud();
    render();
    playSfx("start");
    announce(`Permainan dimulai untuk ${playerName}. Panjang awal 6.`);

    startLoop();
  }

  function startLoop() {
    stopLoop();
    lastFrameTime = performance.now();
    rafId = global.requestAnimationFrame(gameLoop);
  }

  function stopLoop() {
    if (rafId !== null) {
      global.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function gameLoop(timestamp) {
    if (gameState !== "PLAYING") return;

    const dt = Math.min(Math.max((timestamp - lastFrameTime) / 1000, 0), 0.1);
    lastFrameTime = timestamp;

    stepSimulation(dt);
    render();

    if (gameState === "PLAYING") {
      rafId = global.requestAnimationFrame(gameLoop);
    }
  }

  function stepSimulation(dt) {
    elapsedTime += dt;
    foodManager.update(dt, snake);

    moveAccumulator += dt;
    while (moveAccumulator >= STEP_INTERVAL) {
      moveAccumulator -= STEP_INTERVAL;
      advanceSnakeOneCell();
      if (gameState !== "PLAYING") {
        return;
      }
    }

    rewindManager.record(dt, captureSnapshot);
    updateHud();
  }

  function advanceSnakeOneCell() {
    if (directionQueue.length > 0) {
      direction = directionQueue.shift();
    }

    const head = snake[0];
    const nextX = (head.x + direction.dx + GRID_COLS) % GRID_COLS;
    const nextY = (head.y + direction.dy + GRID_ROWS) % GRID_ROWS;

    const willEat = foodManager.foods.some((f) => f.x === nextX && f.y === nextY);
    const bodyLimit = willEat ? snake.length : snake.length - 1;

    for (let i = 0; i < bodyLimit; i++) {
      if (snake[i].x === nextX && snake[i].y === nextY) {
        triggerGameOver();
        return;
      }
    }

    const newHead = { x: nextX, y: nextY };
    snake.unshift(newHead);

    if (willEat) {
      foodManager.consumeAt(nextX, nextY, snake);
      score = snake.length;
      if (score > highScore) {
        highScore = score;
        storage.saveHighScore(highScore, playerName);
      }
      playSfx("eat");
      announce(`Skor ${score}`);
    } else {
      snake.pop();
    }

    updateHud();
  }

  function triggerGameOver() {
    gameState = "GAMEOVER";
    stopLoop();

    const isNewRecord = score > roundBaselineHighScore;
    if (score > highScore) {
      highScore = score;
    }
    storage.saveHighScore(highScore, playerName);

    goPlayerEl.textContent = playerName;
    goScoreEl.textContent = String(score);
    goHighScoreEl.textContent = String(highScore);
    goTimeEl.textContent = formatTime(elapsedTime);
    goNewRecordEl.hidden = !isNewRecord;

    gameOverOverlay.hidden = false;
    updateHud();
    render();
    playSfx("gameover");
    announce(`Game Over. Skor akhir ${score}. Skor tertinggi ${highScore}.`);
    playAgainBtn.focus();
  }

  // Rewind Mode Controls
  function enterRewindMode() {
    if (gameState !== "PLAYING") return;

    gameState = "REWIND";
    stopLoop();

    const currentSnap = captureSnapshot();
    rewindManager.enterRewind(currentSnap);

    const maxAvailable = rewindManager.getMaxAvailableSeconds();
    const initialNotch = maxAvailable >= 1 ? 1 : 0;

    rewindSlider.value = String(initialNotch);
    normalControls.hidden = true;
    rewindControls.hidden = false;
    rewindBanner.hidden = false;
    boardStage.classList.add("is-rewinding");

    previewRewindNotch(initialNotch);
    rewindSlider.focus();
    announce("Mode Time Rewind aktif. Gunakan slider 0 sampai 5 detik.");
  }

  function previewRewindNotch(notchValue) {
    if (gameState !== "REWIND") return;

    const { snapshot, actualOffset } = rewindManager.getSnapshotAtOffset(notchValue);
    if (!snapshot) return;

    activePreviewSnapshot = snapshot;

    const roundedActual = Math.round(actualOffset * 10) / 10;
    if (Number(notchValue) === 0 || roundedActual === 0) {
      rewindOffsetText.textContent = "Sekarang (0s)";
      rewindBannerTime.textContent = "0s";
    } else {
      const labelSec =
        Math.abs(roundedActual - Number(notchValue)) < 0.2
          ? `${notchValue} detik lalu`
          : `${roundedActual.toFixed(1)}s lalu (awal)`;
      rewindOffsetText.textContent = labelSec;
      rewindBannerTime.textContent = `-${roundedActual.toFixed(1)}s`;
    }

    rewindSlider.setAttribute("aria-valuenow", String(notchValue));
    rewindSlider.setAttribute("aria-valuetext", `Mundur ${notchValue} detik`);

    // Render pratinjau langsung dari snapshot terpilih tanpa merusak preRewindSnapshot
    applySnapshot(snapshot);
    render(true);
  }

  function applyRewindMode() {
    if (gameState !== "REWIND") return;

    const chosen = activePreviewSnapshot || rewindManager.preRewindSnapshot;
    const restored = rewindManager.confirmRewind(chosen);
    applySnapshot(restored);

    activePreviewSnapshot = null;
    rewindControls.hidden = true;
    normalControls.hidden = false;
    rewindBanner.hidden = true;
    boardStage.classList.remove("is-rewinding");

    gameState = "PLAYING";
    playSfx("rewind");
    announce(`Rewind diterapkan. Permainan dilanjutkan pada waktu ${formatTime(elapsedTime)}.`);
    render();
    startLoop();
  }

  function cancelRewindMode() {
    if (gameState !== "REWIND") return;

    const restored = rewindManager.cancelRewind();
    if (restored) {
      applySnapshot(restored);
    }

    activePreviewSnapshot = null;
    rewindControls.hidden = true;
    normalControls.hidden = false;
    rewindBanner.hidden = true;
    boardStage.classList.remove("is-rewinding");

    gameState = "PLAYING";
    announce("Rewind dibatalkan. Permainan dilanjutkan.");
    render();
    startLoop();
  }

  function queueDirection(newDir) {
    if (gameState !== "PLAYING") return;

    const lastPlanned =
      directionQueue.length > 0
        ? directionQueue[directionQueue.length - 1]
        : direction;

    const isOpposite =
      newDir.dx === -lastPlanned.dx && newDir.dy === -lastPlanned.dy;
    const isSame =
      newDir.dx === lastPlanned.dx && newDir.dy === lastPlanned.dy;

    if (isOpposite || isSame) return;

    if (directionQueue.length < 2) {
      directionQueue.push(newDir);
    }
  }

  // Canvas Rendering
  function render(isRewindPreview = false) {
    ctx.fillStyle = "#0f151f";
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Subtle 48x30 grid lines (20x20 px)
    ctx.strokeStyle = "#16202e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < GRID_COLS; c++) {
      const x = c * CELL_SIZE + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, BOARD_HEIGHT);
    }
    for (let r = 1; r < GRID_ROWS; r++) {
      const y = r * CELL_SIZE + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(BOARD_WIDTH, y);
    }
    ctx.stroke();

    // Render Foods with 5-second expiration ring
    for (const food of foodManager.foods) {
      drawFood(food);
    }

    // Render Snake (tail to head so head draws on top)
    for (let i = snake.length - 1; i >= 0; i--) {
      drawSnakeSegment(snake[i], i);
    }

    if (isRewindPreview) {
      ctx.fillStyle = "rgba(255, 165, 2, 0.07)";
      ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    }
  }

  function drawFood(food) {
    const cx = food.x * CELL_SIZE + CELL_SIZE / 2;
    const cy = food.y * CELL_SIZE + CELL_SIZE / 2;
    const palette = FOOD_PALETTE[food.kind] || FOOD_PALETTE.apple;
    const ratio = Math.max(0, Math.min(1, food.ttl / food.maxTtl));

    // Expiration countdown ring
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      8.5,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * ratio
    );
    ctx.strokeStyle = food.ttl <= 1.5 ? "#ffffff" : palette.ring;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Pulse subtly when close to expiring
    const radius = food.ttl <= 1.2 ? 5.6 + Math.sin(food.ttl * 18) * 0.7 : 6.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.fill;
    ctx.fill();

    // Specular highlight
    ctx.beginPath();
    ctx.arc(cx - 2, cy - 2, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = palette.highlight;
    ctx.fill();
  }

  function drawSnakeSegment(seg, index) {
    const x = seg.x * CELL_SIZE + 1;
    const y = seg.y * CELL_SIZE + 1;
    const size = CELL_SIZE - 2;

    if (index === 0) {
      ctx.fillStyle = "#2ee56e";
      drawRoundedRect(x, y, size, size, 5);
      ctx.fill();

      // Eyes oriented toward direction
      ctx.fillStyle = "#0d131a";
      let e1x = x + 12;
      let e1y = y + 5;
      let e2x = x + 12;
      let e2y = y + 13;

      if (direction.dx === -1) {
        e1x = x + 5;
        e2x = x + 5;
      } else if (direction.dy === -1) {
        e1x = x + 5;
        e1y = y + 5;
        e2x = x + 13;
        e2y = y + 5;
      } else if (direction.dy === 1) {
        e1x = x + 5;
        e1y = y + 13;
        e2x = x + 13;
        e2y = y + 13;
      }

      ctx.beginPath();
      ctx.arc(e1x, e1y, 2.2, 0, Math.PI * 2);
      ctx.arc(e2x, e2y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = index % 2 === 0 ? "#1cb854" : "#18a34a";
      drawRoundedRect(x, y, size, size, 4);
      ctx.fill();
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Event Listeners
  playerNameInput.addEventListener("input", syncPlayButtonState);

  startForm.addEventListener("submit", (e) => {
    e.preventDefault();
    startNewGame();
  });

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    storage.setMuted(muted);
    updateMuteUI();
  });

  rewindBtn.addEventListener("click", enterRewindMode);

  rewindSlider.addEventListener("input", () => {
    previewRewindNotch(Number(rewindSlider.value));
  });

  applyRewindBtn.addEventListener("click", applyRewindMode);
  cancelRewindBtn.addEventListener("click", cancelRewindMode);

  playAgainBtn.addEventListener("click", startNewGame);

  backMenuBtn.addEventListener("click", () => {
    stopLoop();
    gameState = "MENU";
    gameOverOverlay.hidden = true;
    gameScreen.hidden = true;
    instructionsScreen.hidden = false;
    menuHighScoreEl.textContent = String(storage.getHighScore());
    syncPlayButtonState();
    playerNameInput.focus();
  });

  document.addEventListener("keydown", (e) => {
    if (gameState === "MENU") return;

    if (e.code === "Space") {
      // Biarkan tombol yang sedang fokus merespons Spasi secara native kecuali tombol Rewind
      const activeEl = document.activeElement;
      if (gameState === "PLAYING") {
        e.preventDefault();
        enterRewindMode();
      } else if (
        gameState === "REWIND" &&
        (!activeEl || activeEl.tagName !== "BUTTON")
      ) {
        e.preventDefault();
        applyRewindMode();
      }
      return;
    }

    if (gameState === "REWIND") {
      if (e.code === "Escape") {
        e.preventDefault();
        cancelRewindMode();
      } else if (e.code === "Enter" && document.activeElement === rewindSlider) {
        e.preventDefault();
        applyRewindMode();
      }
      return;
    }

    if (gameState === "PLAYING") {
      const mapped = DIR_MAP[e.code];
      if (mapped) {
        e.preventDefault();
        queueDirection(mapped);
      }
    }
  });

  // Initial Setup
  function init() {
    menuHighScoreEl.textContent = String(highScore);
    const savedName = storage.getLastPlayer();
    if (savedName) {
      // Jangan pre-fill otomatis? Tunggu: halaman instruksi awal harus disabled saat input kosong!
      // Biarkan kosong agar validasi awal selalu teruji saat halaman dibuka pertama kali.
    }
    updateMuteUI();
    syncPlayButtonState();
    playerNameInput.focus();
  }

  init();

  global.PhytonsGame = {
    getState: () => ({
      gameState,
      playerName,
      score,
      highScore,
      elapsedTime,
      snake: snake.map((s) => ({ ...s })),
      direction: { ...direction },
      foods: foodManager.foods.map((f) => ({ ...f })),
      snapshotCount: rewindManager.snapshots.length,
    }),
  };
})(window);
