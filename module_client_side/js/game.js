(function (global) {
  "use strict";

  const BOARD_WIDTH = 960;
  const BOARD_HEIGHT = 600;
  const CELL_SIZE = 20;
  const GRID_COLS = BOARD_WIDTH / CELL_SIZE; // 48
  const GRID_ROWS = BOARD_HEIGHT / CELL_SIZE; // 30
  const INITIAL_SNAKE_LENGTH = 6;

  const DIFFICULTY_CONFIG = {
    easy: { label: "EASY", speed: 2.5 },
    normal: { label: "NORMAL", speed: 4 }, // Standar wajib LKS: 4 petak/detik
    hard: { label: "HARD", speed: 7 },
  };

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
  const difficultyInputs = document.querySelectorAll('input[name="difficulty"]');
  const playBtn = document.getElementById("play-btn");
  const resetDataBtn = document.getElementById("reset-data-btn");
  const menuHighScoreEl = document.getElementById("menu-highscore");

  const hudModeEl = document.getElementById("hud-mode");
  const hudPlayerEl = document.getElementById("hud-player");
  const hudScoreEl = document.getElementById("hud-score");
  const hudTimeEl = document.getElementById("hud-time");
  const hudHighScoreEl = document.getElementById("hud-highscore");
  const pauseBtn = document.getElementById("pause-btn");
  const muteBtn = document.getElementById("mute-btn");

  const boardStage = document.querySelector(".board-stage");
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const rewindBanner = document.getElementById("rewind-banner");
  const rewindBannerTime = document.getElementById("rewind-banner-time");

  const pausedOverlay = document.getElementById("paused-overlay");
  const resumeBtn = document.getElementById("resume-btn");
  const pauseMenuBtn = document.getElementById("pause-menu-btn");

  const normalControls = document.getElementById("normal-controls");
  const rewindBtn = document.getElementById("rewind-btn");
  const rewindControls = document.getElementById("rewind-controls");
  const rewindSlider = document.getElementById("rewind-slider");
  const rewindCurrentTimeEl = document.getElementById("rewind-current-time");
  const rewindTargetTimeEl = document.getElementById("rewind-target-time");
  const rewindTimelineFill = document.getElementById("rewind-timeline-fill");
  const tickNotchButtons = document.querySelectorAll(".tick-notch");
  const confirmRewindBtn = document.getElementById("confirm-rewind-btn");
  const cancelRewindBtn = document.getElementById("cancel-rewind-btn");

  const gameOverOverlay = document.getElementById("gameover-overlay");
  const goPlayerEl = document.getElementById("go-player");
  const goScoreEl = document.getElementById("go-score");
  const goHighScoreEl = document.getElementById("go-highscore");
  const goFoodEatenEl = document.getElementById("go-food-eaten");
  const goTimeEl = document.getElementById("go-time");
  const goRewindsEl = document.getElementById("go-rewinds");
  const goNewRecordEl = document.getElementById("go-new-record");
  const playAgainBtn = document.getElementById("play-again-btn");
  const backMenuBtn = document.getElementById("back-menu-btn");
  const srAnnouncer = document.getElementById("sr-announcer");

  // Preloaded local Audio SFX pool (anti-lag, tanpa alokasi baru saat loop)
  const sounds = {
    start: new Audio("assets/audio/start.wav"),
    eat: new Audio("assets/audio/eat.wav"),
    rewind: new Audio("assets/audio/rewind.wav"),
    rewindCancel: new Audio("assets/audio/rewind_cancel.wav"),
    gameover: new Audio("assets/audio/gameover.wav"),
  };

  Object.values(sounds).forEach((audio) => {
    audio.preload = "auto";
  });

  let hasUserInteracted = false;
  function markUserInteraction() {
    hasUserInteracted = true;
  }
  document.addEventListener("pointerdown", markUserInteraction, { once: true, capture: true });
  document.addEventListener("keydown", markUserInteraction, { once: true, capture: true });

  // Managers
  const storage = global.PhytonsStorage;
  const foodManager = new global.PhytonsFood.FoodManager(GRID_COLS, GRID_ROWS);
  const rewindManager = new global.PhytonsRewind.RewindManager();

  // Game State
  let gameState = "MENU"; // MENU | PLAYING | PAUSED | REWIND | GAMEOVER
  let playerName = "";
  let difficulty = storage.getDifficulty();
  let stepInterval = 1 / DIFFICULTY_CONFIG[difficulty].speed;

  let snake = [];
  let direction = { dx: 1, dy: 0 };
  let directionQueue = [];
  let score = INITIAL_SNAKE_LENGTH;
  let foodEaten = 0;
  let rewindsUsed = 0;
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
    if (muted || !hasUserInteracted) return;
    const base = sounds[name];
    if (!base) return;
    try {
      base.pause();
      base.currentTime = 0;
      const playPromise = base.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {});
      }
    } catch (_err) {
      // Abaikan jika browser memblokir playback
    }
  }

  function formatTime(seconds) {
    const totalSec = Math.max(0, Math.floor(seconds));
    const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const secs = String(totalSec % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function getSelectedDifficulty() {
    for (const radio of difficultyInputs) {
      if (radio.checked) return radio.value;
    }
    return "normal";
  }

  function applyDifficulty(mode) {
    const validMode = DIFFICULTY_CONFIG[mode] ? mode : "normal";
    difficulty = validMode;
    stepInterval = 1 / DIFFICULTY_CONFIG[validMode].speed;
    storage.saveDifficulty(validMode);
    for (const radio of difficultyInputs) {
      radio.checked = radio.value === validMode;
    }
    if (hudModeEl) {
      hudModeEl.textContent = DIFFICULTY_CONFIG[validMode].label;
    }
  }

  function createInitialSnake() {
    const centerRow = Math.floor(GRID_ROWS / 2); // 15
    const headX = Math.floor(GRID_COLS / 2) + 2; // 26 -> rentang x: 21..26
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
      foodEaten,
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
    foodEaten = Number(snapshot.foodEaten) || Math.max(0, score - INITIAL_SNAKE_LENGTH);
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

  function updatePauseUI() {
    const isPaused = gameState === "PAUSED";
    pauseBtn.textContent = isPaused ? "Resume (P)" : "Pause (P)";
    pauseBtn.setAttribute("aria-pressed", String(isPaused));
    pauseBtn.disabled = gameState === "REWIND" || gameState === "GAMEOVER";
  }

  function syncPlayButtonState() {
    const valid = playerNameInput.value.trim().length > 0;
    playBtn.disabled = !valid;
  }

  function startNewGame() {
    hasUserInteracted = true;
    const rawName = playerNameInput.value.trim();
    if (!rawName) return;

    playerName = rawName;
    storage.saveLastPlayer(playerName);
    applyDifficulty(getSelectedDifficulty());

    snake = createInitialSnake();
    direction = { dx: 1, dy: 0 };
    directionQueue = [];
    score = INITIAL_SNAKE_LENGTH;
    foodEaten = 0;
    rewindsUsed = 0;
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
    pausedOverlay.hidden = true;
    gameOverOverlay.hidden = true;
    rewindControls.hidden = true;
    normalControls.hidden = false;
    rewindBanner.hidden = true;
    boardStage.classList.remove("is-rewinding", "is-paused");

    updateHud();
    updatePauseUI();
    render();
    playSfx("start");
    announce(`Permainan dimulai untuk ${playerName} pada mode ${DIFFICULTY_CONFIG[difficulty].label}.`);

    startLoop();
  }

  function returnToMainMenu() {
    stopLoop();
    gameState = "MENU";
    pausedOverlay.hidden = true;
    gameOverOverlay.hidden = true;
    rewindControls.hidden = true;
    normalControls.hidden = false;
    rewindBanner.hidden = true;
    boardStage.classList.remove("is-rewinding", "is-paused");

    gameScreen.hidden = true;
    instructionsScreen.hidden = false;
    menuHighScoreEl.textContent = String(storage.getHighScore());
    syncPlayButtonState();
    playerNameInput.focus();
    announce("Kembali ke menu utama dan halaman instruksi.");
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
    while (moveAccumulator >= stepInterval) {
      moveAccumulator -= stepInterval;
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
      foodEaten += 1;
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

  // Pause & Resume System
  function pauseGame() {
    if (gameState !== "PLAYING") return;
    stopLoop();
    gameState = "PAUSED";
    pausedOverlay.hidden = false;
    boardStage.classList.add("is-paused");
    updatePauseUI();
    resumeBtn.focus();
    announce("Permainan dijeda.");
  }

  function resumeGame() {
    if (gameState !== "PAUSED") return;
    pausedOverlay.hidden = true;
    boardStage.classList.remove("is-paused");
    gameState = "PLAYING";
    updatePauseUI();
    render();
    announce("Permainan dilanjutkan.");
    startLoop();
  }

  function togglePause() {
    if (gameState === "PLAYING") pauseGame();
    else if (gameState === "PAUSED") resumeGame();
  }

  function triggerGameOver() {
    gameState = "GAMEOVER";
    stopLoop();

    const isNewRecord = score > roundBaselineHighScore;
    if (score > highScore) {
      highScore = score;
    }

    storage.saveSessionStats({
      playerName,
      finalScore: score,
      foodEaten,
      survivalTime: elapsedTime,
      rewindsUsed,
      difficulty,
    });

    goPlayerEl.textContent = playerName;
    goScoreEl.textContent = String(score);
    goHighScoreEl.textContent = String(highScore);
    goFoodEatenEl.textContent = String(foodEaten);
    goTimeEl.textContent = formatTime(elapsedTime);
    goRewindsEl.textContent = String(rewindsUsed);
    goNewRecordEl.hidden = !isNewRecord;

    gameOverOverlay.hidden = false;
    updateHud();
    updatePauseUI();
    render();
    playSfx("gameover");
    announce(`Game Over. Skor akhir ${score}. Skor tertinggi ${highScore}.`);
    playAgainBtn.focus();
  }

  // Advanced Rewind Timeline Controls
  function enterRewindMode() {
    if (gameState !== "PLAYING") return;

    gameState = "REWIND";
    stopLoop();

    const currentSnap = captureSnapshot();
    rewindManager.enterRewind(currentSnap);

    const maxAvailable = rewindManager.getMaxAvailableSeconds();
    const initialNotch = maxAvailable >= 1 ? 1 : 0;

    rewindCurrentTimeEl.textContent = formatTime(currentSnap.elapsedTime);
    rewindSlider.value = String(initialNotch);
    normalControls.hidden = true;
    rewindControls.hidden = false;
    rewindBanner.hidden = false;
    boardStage.classList.add("is-rewinding");
    updatePauseUI();

    playSfx("rewind");
    previewRewindNotch(initialNotch);
    rewindSlider.focus();
    announce("Mode Time Rewind aktif. Pilih takik 0 sampai 5 detik.");
  }

  function previewRewindNotch(notchValue) {
    if (gameState !== "REWIND") return;

    const notch = Math.max(0, Math.min(5, Number(notchValue) || 0));
    const { snapshot, actualOffset } = rewindManager.getSnapshotAtOffset(notch);
    if (!snapshot) return;

    activePreviewSnapshot = snapshot;

    const roundedActual = Math.round(actualOffset * 10) / 10;
    const targetTimeStr = formatTime(snapshot.elapsedTime);
    const offsetStr = roundedActual === 0 ? "0s" : `-${roundedActual.toFixed(1)}s`;

    rewindTargetTimeEl.textContent = `${targetTimeStr} (${offsetStr})`;
    rewindBannerTime.textContent = offsetStr;
    rewindTimelineFill.style.width = `${(notch / 5) * 100}%`;

    for (const btn of tickNotchButtons) {
      btn.classList.toggle("is-active", Number(btn.dataset.notch) === notch);
    }

    rewindSlider.setAttribute("aria-valuenow", String(notch));
    rewindSlider.setAttribute(
      "aria-valuetext",
      `Mundur ${notch} detik ke waktu ${targetTimeStr}`
    );

    applySnapshot(snapshot);
    render(true);
  }

  function confirmRewindMode() {
    if (gameState !== "REWIND") return;

    const chosen = activePreviewSnapshot || rewindManager.preRewindSnapshot;
    const restored = rewindManager.confirmRewind(chosen);
    applySnapshot(restored);
    rewindsUsed += 1;

    activePreviewSnapshot = null;
    rewindControls.hidden = true;
    normalControls.hidden = false;
    rewindBanner.hidden = true;
    boardStage.classList.remove("is-rewinding");

    gameState = "PLAYING";
    updatePauseUI();
    playSfx("rewind");
    announce(`Rewind dikonfirmasi ke waktu ${formatTime(elapsedTime)}.`);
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
    updatePauseUI();
    playSfx("rewindCancel");
    announce("Rewind dibatalkan. Permainan dilanjutkan dari posisi sebelum Rewind.");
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

    // Grid 48x30 (20x20 px)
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

    for (const food of foodManager.foods) {
      drawFood(food);
    }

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

    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.strokeStyle = food.ttl <= 1.5 ? "#ffffff" : palette.ring;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const radius = food.ttl <= 1.2 ? 5.6 + Math.sin(food.ttl * 18) * 0.7 : 6.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.fill;
    ctx.fill();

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

  for (const radio of difficultyInputs) {
    radio.addEventListener("change", () => {
      applyDifficulty(radio.value);
    });
  }

  startForm.addEventListener("submit", (e) => {
    e.preventDefault();
    startNewGame();
  });

  resetDataBtn.addEventListener("click", () => {
    const confirmed = global.confirm(
      "Reset seluruh data tersimpan (High Score, statistik sesi, nama terakhir, dan pengaturan)?"
    );
    if (!confirmed) return;

    storage.resetAll();
    highScore = 0;
    roundBaselineHighScore = 0;
    score = INITIAL_SNAKE_LENGTH;
    foodEaten = 0;
    rewindsUsed = 0;
    muted = false;
    playerName = "";
    playerNameInput.value = "";
    menuHighScoreEl.textContent = "0";

    applyDifficulty("normal");
    updateMuteUI();
    syncPlayButtonState();
    playerNameInput.focus();
    announce("Seluruh data High Score dan statistik permainan telah direset.");
  });

  pauseBtn.addEventListener("click", togglePause);
  resumeBtn.addEventListener("click", resumeGame);
  pauseMenuBtn.addEventListener("click", returnToMainMenu);

  muteBtn.addEventListener("click", () => {
    hasUserInteracted = true;
    muted = !muted;
    storage.setMuted(muted);
    updateMuteUI();
  });

  rewindBtn.addEventListener("click", enterRewindMode);

  rewindSlider.addEventListener("input", () => {
    previewRewindNotch(Number(rewindSlider.value));
  });

  for (const tickBtn of tickNotchButtons) {
    tickBtn.addEventListener("click", () => {
      const notch = Number(tickBtn.dataset.notch);
      rewindSlider.value = String(notch);
      previewRewindNotch(notch);
      rewindSlider.focus();
    });
  }

  confirmRewindBtn.addEventListener("click", confirmRewindMode);
  cancelRewindBtn.addEventListener("click", cancelRewindMode);

  playAgainBtn.addEventListener("click", startNewGame);
  backMenuBtn.addEventListener("click", returnToMainMenu);

  document.addEventListener("keydown", (e) => {
    if (gameState === "MENU") return;

    if (e.code === "KeyP" && (gameState === "PLAYING" || gameState === "PAUSED")) {
      e.preventDefault();
      togglePause();
      return;
    }

    if (e.code === "Space") {
      const activeEl = document.activeElement;
      if (gameState === "PLAYING") {
        e.preventDefault();
        enterRewindMode();
      } else if (
        gameState === "REWIND" &&
        (!activeEl || activeEl !== cancelRewindBtn)
      ) {
        e.preventDefault();
        confirmRewindMode();
      }
      return;
    }

    if (gameState === "REWIND") {
      if (e.code === "Escape") {
        e.preventDefault();
        cancelRewindMode();
      } else if (e.code === "Enter" && document.activeElement === rewindSlider) {
        e.preventDefault();
        confirmRewindMode();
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

  function init() {
    menuHighScoreEl.textContent = String(highScore);
    applyDifficulty(difficulty);
    updateMuteUI();
    syncPlayButtonState();
    playerNameInput.focus();
  }

  init();

  global.PhytonsGame = {
    getState: () => ({
      gameState,
      playerName,
      difficulty,
      speedCellsPerSec: DIFFICULTY_CONFIG[difficulty].speed,
      stepInterval,
      score,
      highScore,
      foodEaten,
      rewindsUsed,
      elapsedTime,
      muted,
      hasUserInteracted,
      snake: snake.map((s) => ({ ...s })),
      direction: { ...direction },
      foods: foodManager.foods.map((f) => ({ ...f })),
      snapshotCount: rewindManager.snapshots.length,
    }),
  };
})(window);
