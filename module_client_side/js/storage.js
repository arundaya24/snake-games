(function (global) {
  "use strict";

  const STORAGE_KEY = "phytons_arcade_data_v1";

  const DEFAULT_STATS = {
    gamesPlayed: 0,
    totalFoodEaten: 0,
    totalRewindsUsed: 0,
    bestSurvivalTime: 0,
    lastSession: null,
  };

  const DEFAULT_DATA = {
    highScore: 0,
    highScorePlayer: "",
    lastPlayerName: "",
    muted: false,
    difficulty: "normal",
    stats: { ...DEFAULT_STATS },
  };

  function safeRead() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_DATA, stats: { ...DEFAULT_STATS } };
      const parsed = JSON.parse(raw);
      const parsedStats = parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {};
      return {
        highScore: Number.isFinite(Number(parsed.highScore))
          ? Math.max(0, Math.floor(Number(parsed.highScore)))
          : 0,
        highScorePlayer:
          typeof parsed.highScorePlayer === "string" ? parsed.highScorePlayer : "",
        lastPlayerName:
          typeof parsed.lastPlayerName === "string" ? parsed.lastPlayerName : "",
        muted: Boolean(parsed.muted),
        difficulty:
          parsed.difficulty === "easy" || parsed.difficulty === "hard"
            ? parsed.difficulty
            : "normal",
        stats: {
          gamesPlayed: Math.max(0, Math.floor(Number(parsedStats.gamesPlayed) || 0)),
          totalFoodEaten: Math.max(0, Math.floor(Number(parsedStats.totalFoodEaten) || 0)),
          totalRewindsUsed: Math.max(0, Math.floor(Number(parsedStats.totalRewindsUsed) || 0)),
          bestSurvivalTime: Math.max(0, Number(parsedStats.bestSurvivalTime) || 0),
          lastSession:
            parsedStats.lastSession && typeof parsedStats.lastSession === "object"
              ? { ...parsedStats.lastSession }
              : null,
        },
      };
    } catch (_err) {
      return { ...DEFAULT_DATA, stats: { ...DEFAULT_STATS } };
    }
  }

  function safeWrite(data) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function getHighScore() {
    return safeRead().highScore;
  }

  function saveHighScore(score, playerName) {
    const data = safeRead();
    const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
    if (cleanScore > data.highScore) {
      data.highScore = cleanScore;
      data.highScorePlayer = String(playerName || "").trim();
      safeWrite(data);
      return true;
    }
    return false;
  }

  function saveSessionStats(session) {
    const data = safeRead();
    const cleanScore = Math.max(0, Math.floor(Number(session.finalScore) || 0));
    const foodEaten = Math.max(0, Math.floor(Number(session.foodEaten) || 0));
    const rewindsUsed = Math.max(0, Math.floor(Number(session.rewindsUsed) || 0));
    const survivalTime = Math.max(0, Number(session.survivalTime) || 0);

    if (cleanScore > data.highScore) {
      data.highScore = cleanScore;
      data.highScorePlayer = String(session.playerName || "").trim();
    }

    data.stats.gamesPlayed += 1;
    data.stats.totalFoodEaten += foodEaten;
    data.stats.totalRewindsUsed += rewindsUsed;
    if (survivalTime > data.stats.bestSurvivalTime) {
      data.stats.bestSurvivalTime = survivalTime;
    }
    data.stats.lastSession = {
      playerName: String(session.playerName || "").trim(),
      finalScore: cleanScore,
      highScore: data.highScore,
      foodEaten,
      survivalTime,
      rewindsUsed,
      difficulty: session.difficulty || "normal",
    };

    safeWrite(data);
    return data.stats;
  }

  function getStats() {
    return safeRead().stats;
  }

  function getLastPlayer() {
    return safeRead().lastPlayerName;
  }

  function saveLastPlayer(playerName) {
    const data = safeRead();
    data.lastPlayerName = String(playerName || "").trim();
    safeWrite(data);
  }

  function getDifficulty() {
    return safeRead().difficulty;
  }

  function saveDifficulty(difficulty) {
    const data = safeRead();
    data.difficulty =
      difficulty === "easy" || difficulty === "hard" ? difficulty : "normal";
    safeWrite(data);
  }

  function getMuted() {
    return safeRead().muted;
  }

  function setMuted(muted) {
    const data = safeRead();
    data.muted = Boolean(muted);
    safeWrite(data);
  }

  function resetAll() {
    try {
      global.localStorage.removeItem(STORAGE_KEY);
      return true;
    } catch (_err) {
      return false;
    }
  }

  global.PhytonsStorage = {
    STORAGE_KEY,
    loadState: safeRead,
    getHighScore,
    saveHighScore,
    saveSessionStats,
    getStats,
    getLastPlayer,
    saveLastPlayer,
    getDifficulty,
    saveDifficulty,
    getMuted,
    setMuted,
    resetAll,
  };
})(window);
