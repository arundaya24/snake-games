(function (global) {
  "use strict";

  const STORAGE_KEY = "phytons_arcade_data_v1";

  const DEFAULT_DATA = {
    highScore: 0,
    highScorePlayer: "",
    lastPlayerName: "",
    muted: false,
  };

  function safeRead() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_DATA };
      const parsed = JSON.parse(raw);
      return {
        highScore: Number.isFinite(Number(parsed.highScore))
          ? Math.max(0, Math.floor(Number(parsed.highScore)))
          : 0,
        highScorePlayer:
          typeof parsed.highScorePlayer === "string" ? parsed.highScorePlayer : "",
        lastPlayerName:
          typeof parsed.lastPlayerName === "string" ? parsed.lastPlayerName : "",
        muted: Boolean(parsed.muted),
      };
    } catch (_err) {
      return { ...DEFAULT_DATA };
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

  function getLastPlayer() {
    return safeRead().lastPlayerName;
  }

  function saveLastPlayer(playerName) {
    const data = safeRead();
    data.lastPlayerName = String(playerName || "").trim();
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

  global.PhytonsStorage = {
    STORAGE_KEY,
    loadState: safeRead,
    getHighScore,
    saveHighScore,
    getLastPlayer,
    saveLastPlayer,
    getMuted,
    setMuted,
  };
})(window);
