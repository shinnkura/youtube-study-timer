let learningTimer = null;
let startTime = null;
let pausedTime = 0;
let isTimerRunning = false;
let isPaused = false;
let currentVideoId = null;
let retryCount = 0;
let currentVideoRating = null;
const MAX_RETRIES = 10; // リトライ回数を増加
let extensionContextValid = true; // 拡張機能のコンテキストが有効かどうか
let contextCheckInterval = null; // コンテキストチェック用のインターバル

// デバッグログ関数
function debugLog(message, data = null) {
  console.log(`[YouTube Learning Tracker] ${message}`, data || "");
}

// 拡張機能のコンテキストが有効かチェックする関数
function checkExtensionContext() {
  try {
    if (!chrome.runtime || !chrome.runtime.id) {
      if (extensionContextValid) {
        extensionContextValid = false;
        debugLog("拡張機能のコンテキストが無効になりました");

        // タイマーを停止
        if (learningTimer) {
          clearInterval(learningTimer);
          learningTimer = null;
        }

        // 状態をリセット
        isTimerRunning = false;
        isPaused = false;

        // ユーザーに通知
        showExtensionContextError();

        // 自動復旧を試行
        attemptAutoRecovery();
      }
      return false;
    } else {
      if (!extensionContextValid) {
        extensionContextValid = true;
        debugLog("拡張機能のコンテキストが復旧しました");

        // 状態を復元
        if (isTimerRunning && !isPaused) {
          startTimer();
        }

        // 復旧成功の通知
        showRecoverySuccess();
      }
      return true;
    }
  } catch (error) {
    if (extensionContextValid) {
      extensionContextValid = false;
      debugLog("拡張機能のコンテキストチェックでエラーが発生しました:", error);

      // 自動復旧を試行
      attemptAutoRecovery();
    }
    return false;
  }
}

// 自動復旧を試行する関数
function attemptAutoRecovery() {
  debugLog("自動復旧を試行しています...");

  // 3秒後に復旧チェックを試行
  setTimeout(() => {
    if (checkExtensionContext()) {
      debugLog("自動復旧に成功しました");
      showRecoverySuccess();
    } else {
      debugLog("自動復旧に失敗しました");
      // さらに5秒後に再試行
      setTimeout(() => {
        if (checkExtensionContext()) {
          debugLog("2回目の自動復旧に成功しました");
          showRecoverySuccess();
        } else {
          debugLog("自動復旧の試行を終了しました");
        }
      }, 5000);
    }
  }, 3000);
}

// 復旧成功の通知を表示
function showRecoverySuccess() {
  const notification = document.createElement("div");
  notification.className = "extension-recovery-success";
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: #10b981;
    color: white;
    padding: 12px 16px;
    border-radius: 8px;
    font-size: 14px;
    z-index: 10000;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    max-width: 300px;
  `;

  notification.innerHTML = `
    <div style="margin-bottom: 8px; font-weight: 600;">✅ 復旧完了</div>
    <div>拡張機能の接続が復旧しました</div>
  `;

  document.body.appendChild(notification);

  // 3秒後に自動で削除
  setTimeout(() => {
    if (notification.parentNode) {
      notification.remove();
    }
  }, 3000);
}

// 安全なメッセージ送信関数（エラーハンドリング付き）
function safeSendMessage(message, callback = null, maxRetries = 3) {
  return new Promise((resolve, reject) => {
    let retryCount = 0;

    const attemptSend = () => {
      try {
        // コンテキストチェック
        if (!checkExtensionContext()) {
          reject(new Error("Extension context invalid"));
          return;
        }

        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            const error = chrome.runtime.lastError;

            if (error.message.includes("Extension context invalidated")) {
              debugLog(
                `Extension context invalidated (attempt ${
                  retryCount + 1
                }/${maxRetries})`
              );

              if (retryCount < maxRetries) {
                retryCount++;
                debugLog(
                  `Retrying in 2 seconds... (${retryCount}/${maxRetries})`
                );

                setTimeout(() => {
                  attemptSend();
                }, 2000);
                return;
              } else {
                debugLog("Max retries reached, giving up");
                reject(
                  new Error("Extension context invalidated after max retries")
                );
                return;
              }
            } else {
              reject(error);
              return;
            }
          }

          // 成功時の処理
          if (callback) {
            callback(response);
          }
          resolve(response);
        });
      } catch (error) {
        reject(error);
      }
    };

    attemptSend();
  });
}

// 拡張機能のコンテキストエラーを表示する関数
function showExtensionContextError(message = null) {
  const defaultMessage =
    "拡張機能のコンテキストが無効になりました。ページを再読み込みしてください。";
  const errorMessage = message || defaultMessage;

  // 既存のエラー通知があれば削除
  const existingNotification = document.querySelector(
    ".extension-context-error"
  );
  if (existingNotification) {
    existingNotification.remove();
  }

  const notification = document.createElement("div");
  notification.className = "extension-context-error";
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: #ef4444;
    color: white;
    padding: 16px 20px;
    border-radius: 8px;
    font-size: 14px;
    z-index: 10000;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    max-width: 350px;
    line-height: 1.4;
  `;

  // エラーメッセージと復旧手順を表示
  notification.innerHTML = `
    <div style="margin-bottom: 8px; font-weight: 600;">⚠️ 拡張機能エラー</div>
    <div style="margin-bottom: 12px;">${errorMessage}</div>
    <div style="font-size: 12px; opacity: 0.9;">
      <strong>復旧方法:</strong><br>
      1. ページを再読み込み (F5)<br>
      2. 拡張機能を無効化→再有効化<br>
      3. Chromeを再起動
    </div>
    <button id="reload-page-btn" style="
      background: #ffffff;
      color: #ef4444;
      border: none;
      padding: 6px 12px;
      border-radius: 4px;
      font-size: 12px;
      margin-top: 8px;
      cursor: pointer;
      font-weight: 600;
    ">ページ再読み込み</button>
  `;

  document.body.appendChild(notification);

  // 再読み込みボタンのイベントリスナー
  const reloadBtn = notification.querySelector("#reload-page-btn");
  if (reloadBtn) {
    reloadBtn.addEventListener("click", () => {
      window.location.reload();
    });
  }

  // 10秒後に自動で削除（ユーザーが手動で対処できるよう長めに設定）
  setTimeout(() => {
    if (notification.parentNode) {
      notification.remove();
    }
  }, 10000);
}

// コンテキストチェックを開始する関数
function startContextCheck() {
  // 既存のインターバルをクリア
  if (contextCheckInterval) {
    clearInterval(contextCheckInterval);
  }

  // 定期的にコンテキストをチェック（3秒ごと）- より頻繁にチェック
  contextCheckInterval = setInterval(() => {
    checkExtensionContext();
  }, 3000);

  debugLog("コンテキストチェックを開始しました（3秒間隔）");
}

// ページ読み込み時の初期化
function initializeExtension() {
  debugLog("Extension initialization started");

  // 拡張機能のコンテキストチェックを開始
  startContextCheck();

  // 既存のコントロールを削除
  const existingControls = document.querySelector("#learning-controls");
  if (existingControls) {
    existingControls.remove();
  }

  // 動画IDを取得
  const urlParams = new URLSearchParams(window.location.search);
  currentVideoId = urlParams.get("v");

  debugLog("Current video ID:", currentVideoId);

  if (!currentVideoId) {
    debugLog("No video ID found, skipping initialization");
    return;
  }

  // YouTubeのDOM読み込みを待つ
  waitForYouTubeElements();
}

function waitForYouTubeElements() {
  debugLog("Waiting for YouTube elements...");

  // より包括的なセレクターリスト
  const targetSelectors = [
    "#primary-inner",
    "#primary",
    "#player",
    "#above-the-fold",
    "#content",
    "#page-manager",
    "ytd-watch-flexy",
    "ytd-page-manager",
  ];

  const checkElements = () => {
    debugLog(`Checking elements (attempt ${retryCount + 1}/${MAX_RETRIES})`);

    for (const selector of targetSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        debugLog(`Found target element: ${selector}`);
        createLearningControls();
        createVideoRatingButtons();
        restoreTimerState();
        return;
      }
    }

    // より柔軟な検索: 動画プレーヤー関連の要素を探す
    const fallbackSelectors = [
      '[data-testid="player"]',
      '[data-testid="primary"]',
      "ytd-player",
      "ytd-watch-flexy",
      "#movie_player",
    ];

    for (const selector of fallbackSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        debugLog(`Found fallback element: ${selector}`);
        createLearningControls();
        createVideoRatingButtons();
        restoreTimerState();
        return;
      }
    }

    retryCount++;
    if (retryCount < MAX_RETRIES) {
      debugLog(`Retrying in 1 second... (${retryCount}/${MAX_RETRIES})`);
      setTimeout(checkElements, 1000);
    } else {
      debugLog("Max retries reached, trying alternative approach");
      // 最後の手段: body直下に挿入を試行
      tryAlternativeInsertion();
    }
  };

  checkElements();
}

// 代替挿入方法
function tryAlternativeInsertion() {
  debugLog("Trying alternative insertion method");

  // body直下に挿入を試行
  const body = document.body;
  if (body) {
    debugLog("Inserting controls into body");
    createLearningControls();
    createVideoRatingButtons();
    setTimeout(() => {
      restoreTimerState();
    }, 200);
  } else {
    debugLog("Body not found, extension failed to initialize");
  }
}

// 学習コントロールパネルを作成
function createLearningControls() {
  debugLog("Creating learning controls");

  const controlsContainer = document.createElement("div");
  controlsContainer.id = "learning-controls";
  controlsContainer.className = "learning-controls";

  controlsContainer.innerHTML = `
    <div class="learning-panel">
      <div class="timer-display">
        <span class="timer-label">今日の学習時間:</span>
        <span id="daily-time">00:00:00</span>
      </div>
      <div class="timer-controls">
        <button id="start-timer" class="timer-btn start-btn">学習開始</button>
        <button id="pause-timer" class="timer-btn pause-btn" style="display: none;">一時停止</button>
        <button id="resume-timer" class="timer-btn resume-btn" style="display: none;">再開</button>
        <button id="stop-timer" class="timer-btn stop-btn" style="display: none;">学習停止</button>
        <span id="current-session">00:00:00</span>
      </div>
      <div class="session-info">
        <span id="session-status" class="session-status"></span>
      </div>
    </div>
  `;

  // 挿入先を探す（優先順位付き）
  let targetElement = null;
  const insertionSelectors = [
    "#primary-inner",
    "#primary",
    "#player",
    "#above-the-fold",
    "#content",
    "#page-manager",
    "ytd-watch-flexy",
    "ytd-page-manager",
    '[data-testid="player"]',
    '[data-testid="primary"]',
  ];

  for (const selector of insertionSelectors) {
    const element = document.querySelector(selector);
    if (element) {
      targetElement = element;
      debugLog(`Found insertion target: ${selector}`);
      break;
    }
  }

  if (targetElement) {
    try {
      targetElement.insertBefore(controlsContainer, targetElement.firstChild);
      debugLog("Controls inserted successfully");

      // 要素の作成完了を待つ
      setTimeout(() => {
        // 作成された要素の存在確認
        const createdElements = {
          startTimer: document.getElementById("start-timer"),
          pauseTimer: document.getElementById("pause-timer"),
          resumeTimer: document.getElementById("resume-timer"),
          stopTimer: document.getElementById("stop-timer"),
          sessionStatus: document.getElementById("session-status"),
          currentSession: document.getElementById("current-session"),
          dailyTime: document.getElementById("daily-time"),
        };

        debugLog("作成された要素の存在確認:", {
          startTimer: !!createdElements.startTimer,
          pauseTimer: !!createdElements.pauseTimer,
          resumeTimer: !!createdElements.resumeTimer,
          stopTimer: !!createdElements.stopTimer,
          sessionStatus: !!createdElements.sessionStatus,
          currentSession: !!createdElements.currentSession,
          dailyTime: !!createdElements.dailyTime,
        });

        // イベントリスナーを追加
        setupEventListeners();

        // 日次時間を更新
        updateDailyTimeDisplay();
      }, 200);
    } catch (error) {
      debugLog("Error inserting controls:", error);
      // エラーが発生した場合はbody直下に挿入
      document.body.insertBefore(controlsContainer, document.body.firstChild);
      setTimeout(() => {
        // 作成された要素の存在確認
        const createdElements = {
          startTimer: document.getElementById("start-timer"),
          pauseTimer: document.getElementById("pause-timer"),
          resumeTimer: document.getElementById("resume-timer"),
          stopTimer: document.getElementById("stop-timer"),
          sessionStatus: document.getElementById("session-status"),
          currentSession: document.getElementById("current-session"),
          dailyTime: document.getElementById("daily-time"),
        };

        debugLog("エラー処理後の要素存在確認:", {
          startTimer: !!createdElements.startTimer,
          pauseTimer: !!createdElements.pauseTimer,
          resumeTimer: !!createdElements.resumeTimer,
          stopTimer: !!createdElements.stopTimer,
          sessionStatus: !!createdElements.sessionStatus,
          currentSession: !!createdElements.currentSession,
          dailyTime: !!createdElements.dailyTime,
        });

        setupEventListeners();
        updateDailyTimeDisplay();
      }, 100);
    }
  } else {
    debugLog("No target element found, inserting into body");
    document.body.insertBefore(controlsContainer, document.body.firstChild);
    setTimeout(() => {
      // 作成された要素の存在確認
      const createdElements = {
        startTimer: document.getElementById("start-timer"),
        pauseTimer: document.getElementById("pause-timer"),
        resumeTimer: document.getElementById("resume-timer"),
        stopTimer: document.getElementById("stop-timer"),
        sessionStatus: document.getElementById("session-status"),
        currentSession: document.getElementById("current-session"),
        dailyTime: document.getElementById("daily-time"),
      };

      debugLog("body挿入後の要素存在確認:", {
        startTimer: !!createdElements.startTimer,
        pauseTimer: !!createdElements.pauseTimer,
        resumeTimer: !!createdElements.resumeTimer,
        stopTimer: !!createdElements.stopTimer,
        sessionStatus: !!createdElements.sessionStatus,
        currentSession: !!createdElements.currentSession,
        dailyTime: !!createdElements.dailyTime,
      });

      setupEventListeners();
      updateDailyTimeDisplay();
    }, 100);
  }
}

// イベントリスナーの設定
function setupEventListeners() {
  try {
    debugLog("イベントリスナーの設定を開始");

    const startBtn = document.getElementById("start-timer");
    const pauseBtn = document.getElementById("pause-timer");
    const resumeBtn = document.getElementById("resume-timer");
    const stopBtn = document.getElementById("stop-timer");

    // 要素の存在確認
    debugLog("要素の存在確認:", {
      startBtn: !!startBtn,
      pauseBtn: !!pauseBtn,
      resumeBtn: !!resumeBtn,
      stopBtn: !!stopBtn,
    });

    if (startBtn) {
      startBtn.addEventListener("click", startLearningTimer);
      debugLog("学習開始ボタンのイベントリスナーを設定");
    } else {
      debugLog("学習開始ボタンが見つかりません");
    }

    if (pauseBtn) {
      pauseBtn.addEventListener("click", pauseLearningTimer);
      debugLog("一時停止ボタンのイベントリスナーを設定");
    } else {
      debugLog("一時停止ボタンが見つかりません");
    }

    if (resumeBtn) {
      resumeBtn.addEventListener("click", resumeLearningTimer);
      debugLog("再開ボタンのイベントリスナーを設定");
    } else {
      debugLog("再開ボタンが見つかりません");
    }

    if (stopBtn) {
      stopBtn.addEventListener("click", stopLearningTimer);
      debugLog("学習停止ボタンのイベントリスナーを設定");
    } else {
      debugLog("学習停止ボタンが見つかりません");
    }

    debugLog("Event listeners set up successfully");
  } catch (error) {
    debugLog("Error setting up event listeners:", error);
  }
}

// 動画評価ボタンを作成
function createVideoRatingButtons() {
  debugLog("Creating video rating buttons");

  try {
    const ratingContainer = document.createElement("div");
    ratingContainer.id = "video-rating";
    ratingContainer.className = "video-rating";

    ratingContainer.innerHTML = `
      <div class="rating-panel">
        <span class="rating-label">この動画の評価:</span>
        <div class="rating-buttons">
          <button id="understood-btn" class="rating-btn understood-btn">
            <span class="rating-icon">✓</span>
            <span class="rating-text">理解できた</span>
          </button>
          <button id="difficult-btn" class="rating-btn difficult-btn">
            <span class="rating-icon">?</span>
            <span class="rating-text">難しかった</span>
          </button>
          <button id="remove-rating-btn" class="rating-btn remove-btn" style="display: none;">
            <span class="rating-icon">×</span>
            <span class="rating-text">評価を削除</span>
          </button>
        </div>
        <div class="rating-status" id="rating-status"></div>
      </div>
    `;

    // 学習コントロールの下に挿入
    const learningControls = document.getElementById("learning-controls");
    if (learningControls) {
      learningControls.appendChild(ratingContainer);
      debugLog("Rating buttons added to learning controls");

      // 要素の作成完了を待つ
      setTimeout(() => {
        // イベントリスナーを追加
        setupRatingEventListeners();

        // 要素の存在を再確認してから評価確認を実行
        const ratingStatus = document.getElementById("rating-status");
        if (ratingStatus) {
          debugLog("rating-status要素が確認できました。評価確認を実行します。");
          checkExistingRating();
        } else {
          debugLog(
            "rating-status要素が見つかりません。評価確認をスキップします。"
          );
        }
      }, 200);
    } else {
      debugLog(
        "Learning controls not found, inserting rating buttons into body"
      );
      document.body.appendChild(ratingContainer);

      // 要素の作成完了を待つ
      setTimeout(() => {
        // イベントリスナーを追加
        setupRatingEventListeners();

        // 要素の存在を再確認してから評価確認を実行
        const ratingStatus = document.getElementById("rating-status");
        if (ratingStatus) {
          debugLog("rating-status要素が確認できました。評価確認を実行します。");
          checkExistingRating();
        } else {
          debugLog(
            "rating-status要素が見つかりません。評価確認をスキップします。"
          );
        }
      }, 200);
    }
  } catch (error) {
    debugLog("Error creating video rating buttons:", error);
  }
}

// 評価ボタンのイベントリスナー設定
function setupRatingEventListeners() {
  try {
    const understoodBtn = document.getElementById("understood-btn");
    const difficultBtn = document.getElementById("difficult-btn");
    const removeBtn = document.getElementById("remove-rating-btn");

    if (understoodBtn)
      understoodBtn.addEventListener("click", () => rateVideo("understood"));
    if (difficultBtn)
      difficultBtn.addEventListener("click", () => rateVideo("difficult"));
    if (removeBtn) removeBtn.addEventListener("click", removeVideoRating);

    debugLog("Rating event listeners set up successfully");
  } catch (error) {
    debugLog("Error setting up rating event listeners:", error);
  }
}

function checkExistingRating() {
  debugLog("checkExistingRating called");

  if (!currentVideoId) {
    debugLog("currentVideoIdが設定されていないため、評価確認をスキップします");
    return;
  }

  // 必要な要素の存在確認
  const ratingStatus = document.getElementById("rating-status");
  if (!ratingStatus) {
    debugLog("rating-status要素が見つからないため、評価確認をスキップします");
    return;
  }

  debugLog("動画ID:", currentVideoId);

  try {
    chrome.runtime.sendMessage(
      {
        action: "getVideoRating",
        videoId: currentVideoId,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error(
            "Error checking existing rating:",
            chrome.runtime.lastError
          );
          return;
        }

        debugLog("評価確認のレスポンス:", response);

        if (response && response.rating) {
          currentVideoRating = response.rating;
          debugLog("既存の評価を復元:", response.rating);
          updateRatingUI(response.rating);
        } else {
          currentVideoRating = null;
          debugLog("既存の評価なし");
          updateRatingUI(null);
        }
      }
    );
  } catch (error) {
    console.error("Error in checkExistingRating:", error);
  }
}

function updateRatingUI(rating) {
  debugLog("updateRatingUI called with rating:", rating);

  const understoodBtn = document.getElementById("understood-btn");
  const difficultBtn = document.getElementById("difficult-btn");
  const removeBtn = document.getElementById("remove-rating-btn");
  const statusElement = document.getElementById("rating-status");

  // 要素の存在確認とログ出力
  debugLog("評価UI要素の存在確認:", {
    understoodBtn: !!understoodBtn,
    difficultBtn: !!difficultBtn,
    removeBtn: !!removeBtn,
    statusElement: !!statusElement,
  });

  if (!understoodBtn || !difficultBtn || !removeBtn || !statusElement) {
    debugLog("必要な要素が見つからないため、updateRatingUIをスキップします");
    debugLog("見つからない要素:", {
      understoodBtn: !understoodBtn ? "見つからない" : "OK",
      difficultBtn: !difficultBtn ? "見つからない" : "OK",
      removeBtn: !removeBtn ? "見つからない" : "OK",
      statusElement: !statusElement ? "見つからない" : "OK",
    });
    return;
  }

  // すべてのボタンをリセット
  understoodBtn.classList.remove("active");
  difficultBtn.classList.remove("active");
  removeBtn.style.display = "none";
  statusElement.textContent = "";

  if (rating === "understood") {
    understoodBtn.classList.add("active");
    removeBtn.style.display = "inline-flex";
    statusElement.textContent =
      "この動画は「理解できた」として記録されています";
    statusElement.className = "rating-status understood-status";
  } else if (rating === "difficult") {
    difficultBtn.classList.add("active");
    removeBtn.style.display = "inline-flex";
    statusElement.textContent =
      "この動画は「難しかった」として記録されています";
    statusElement.className = "rating-status difficult-status";
  } else {
    statusElement.textContent = "まだ評価されていません";
    statusElement.className = "rating-status no-rating-status";
  }
}

function pauseLearningTimer() {
  if (!isTimerRunning || isPaused) return;

  isPaused = true;
  pausedTime += Date.now() - startTime;

  // タイマー停止
  clearInterval(learningTimer);

  // UI更新
  const pauseTimer = document.getElementById("pause-timer");
  const resumeTimer = document.getElementById("resume-timer");
  const sessionStatus = document.getElementById("session-status");

  if (pauseTimer) pauseTimer.style.display = "none";
  if (resumeTimer) resumeTimer.style.display = "inline-block";
  if (sessionStatus) sessionStatus.textContent = "一時停止中";

  // 状態を保存
  saveTimerState();
}

function resumeLearningTimer() {
  if (!isTimerRunning || !isPaused) return;

  isPaused = false;
  startTime = Date.now();

  // タイマー再開
  learningTimer = setInterval(updateCurrentSession, 100); // より高精度な更新間隔

  // UI更新
  const resumeTimer = document.getElementById("resume-timer");
  const pauseTimer = document.getElementById("pause-timer");
  const sessionStatus = document.getElementById("session-status");

  if (resumeTimer) resumeTimer.style.display = "none";
  if (pauseTimer) pauseTimer.style.display = "inline-block";
  if (sessionStatus) sessionStatus.textContent = "学習中...";

  // 状態を保存
  saveTimerState();
}

// 学習タイマー開始
function startLearningTimer() {
  if (isTimerRunning) return;

  isTimerRunning = true;
  isPaused = false;
  startTime = Date.now();
  pausedTime = 0;

  // UI更新
  const startTimer = document.getElementById("start-timer");
  const pauseTimer = document.getElementById("pause-timer");
  const stopTimer = document.getElementById("stop-timer");
  const sessionStatus = document.getElementById("session-status");

  // 要素の存在確認とログ出力
  debugLog("UI更新要素の存在確認:", {
    startTimer: !!startTimer,
    pauseTimer: !!pauseTimer,
    stopTimer: !!stopTimer,
    sessionStatus: !!sessionStatus,
  });

  if (startTimer) startTimer.style.display = "none";
  if (pauseTimer) pauseTimer.style.display = "inline-block";
  if (stopTimer) stopTimer.style.display = "inline-block";
  if (sessionStatus) {
    sessionStatus.textContent = "学習中...";
  } else {
    debugLog("session-status要素が見つかりません");
  }

  learningTimer = setInterval(updateCurrentSession, 100);

  // 状態を保存
  saveTimerState();
}

// 学習タイマー停止
function stopLearningTimer() {
  if (!isTimerRunning) return;

  const sessionTime = Math.floor(
    (pausedTime + (isPaused ? 0 : Date.now() - startTime)) / 1000
  );

  isTimerRunning = false;
  isPaused = false;
  pausedTime = 0;

  // タイマー停止
  clearInterval(learningTimer);

  // UI更新
  const startTimer = document.getElementById("start-timer");
  const pauseTimer = document.getElementById("pause-timer");
  const resumeTimer = document.getElementById("resume-timer");
  const stopTimer = document.getElementById("stop-timer");
  const currentSession = document.getElementById("current-session");
  const sessionStatus = document.getElementById("session-status");

  if (startTimer) startTimer.style.display = "inline-block";
  if (pauseTimer) pauseTimer.style.display = "none";
  if (resumeTimer) resumeTimer.style.display = "none";
  if (stopTimer) stopTimer.style.display = "none";
  if (currentSession) currentSession.textContent = "00:00:00";
  if (sessionStatus) sessionStatus.textContent = "";

  // 学習時間を保存（最低1秒以上の場合のみ）
  if (sessionTime > 0) {
    saveLearningTime(sessionTime);
    showSessionComplete(sessionTime);
  }

  // 状態をクリア
  clearTimerState();
}

function updateCurrentSession() {
  if (!isTimerRunning) return;

  let elapsed;
  if (isPaused) {
    elapsed = Math.floor(pausedTime / 1000);
  } else {
    elapsed = Math.floor((pausedTime + Date.now() - startTime) / 1000);
  }

  // 要素の存在確認
  const currentSessionElement = document.getElementById("current-session");
  if (currentSessionElement) {
    currentSessionElement.textContent = formatTime(elapsed);
  } else {
    console.warn("current-session要素が見つかりません");
  }
}

function showSessionComplete(seconds) {
  const message = `学習セッション完了！ ${formatTime(
    seconds
  )} を記録しました。`;

  const notification = document.createElement("div");
  notification.className = "session-complete-notification";
  notification.textContent = message;

  document.body.appendChild(notification);

  setTimeout(() => {
    notification.remove();
  }, 4000);
}

// 動画を評価
function rateVideo(rating) {
  if (!currentVideoId) {
    showRatingFeedback("エラー: 動画IDが取得できませんでした", "error");
    return;
  }

  // より詳細な動画情報を取得
  const videoTitle =
    document.querySelector("h1.ytd-watch-metadata yt-formatted-string")
      ?.textContent || "Unknown";
  const channelName =
    document.querySelector("#owner #channel-name a")?.textContent ||
    document.querySelector("#upload-info #channel-name a")?.textContent ||
    "Unknown Channel";
  const videoUrl = window.location.href;
  const thumbnailUrl = `https://img.youtube.com/vi/${currentVideoId}/maxresdefault.jpg`;

  // 動画の長さを取得（可能な場合）
  const durationElement = document.querySelector(".ytp-time-duration");
  const duration = durationElement ? durationElement.textContent : null;

  const videoData = {
    id: currentVideoId,
    title: videoTitle,
    channelName: channelName,
    url: videoUrl,
    thumbnailUrl: thumbnailUrl,
    duration: duration,
    rating: rating,
    timestamp: new Date().toISOString(),
  };

  // バックグラウンドスクリプトに送信
  try {
    chrome.runtime.sendMessage(
      {
        action: "updateLearningData",
        data: {
          videoHistory: [videoData],
        },
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error("Error rating video:", chrome.runtime.lastError);
          showRatingFeedback("評価の保存に失敗しました", "error");
          return;
        }

        if (response && response.success) {
          currentVideoRating = rating;
          updateRatingUI(rating);

          const isUpdate = response.isUpdate;
          const message = isUpdate
            ? `評価を「${
                rating === "understood" ? "理解できた" : "難しかった"
              }」に変更しました`
            : `「${
                rating === "understood" ? "理解できた" : "難しかった"
              }」として記録しました`;

          showRatingFeedback(message, "success");
        } else {
          showRatingFeedback("評価の保存に失敗しました", "error");
        }
      }
    );
  } catch (error) {
    console.error("Error in rateVideo:", error);
    showRatingFeedback("評価の保存中にエラーが発生しました", "error");
  }
}

function removeVideoRating() {
  if (!currentVideoId || !currentVideoRating) return;

  if (!confirm("この動画の評価を削除しますか？")) return;

  try {
    chrome.runtime.sendMessage(
      {
        action: "removeVideoRating",
        videoId: currentVideoId,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error("Error removing rating:", chrome.runtime.lastError);
          showRatingFeedback("評価の削除に失敗しました", "error");
          return;
        }

        if (response && response.success) {
          currentVideoRating = null;
          updateRatingUI(null);
          showRatingFeedback("評価を削除しました", "success");
        } else {
          showRatingFeedback("評価の削除に失敗しました", "error");
        }
      }
    );
  } catch (error) {
    console.error("Error in removeVideoRating:", error);
    showRatingFeedback("評価の削除中にエラーが発生しました", "error");
  }
}

function showRatingFeedback(message, type = "success") {
  const feedback = document.createElement("div");
  feedback.className = `rating-feedback ${type}-feedback`;
  feedback.textContent = message;

  document.body.appendChild(feedback);

  setTimeout(
    () => {
      feedback.remove();
    },
    type === "error" ? 5000 : 3000
  );
}

function saveLearningTime(seconds) {
  try {
    // 拡張機能のコンテキストをチェック
    if (!checkExtensionContext()) {
      debugLog(
        "拡張機能のコンテキストが無効です。学習時間の保存をスキップします。"
      );
      showExtensionContextError(
        "学習時間の保存ができませんでした。ページを再読み込みしてください。"
      );
      return;
    }

    chrome.runtime.sendMessage(
      {
        action: "getLearningData",
      },
      (response) => {
        if (chrome.runtime.lastError) {
          if (
            chrome.runtime.lastError.message.includes(
              "Extension context invalidated"
            )
          ) {
            debugLog(
              "拡張機能のコンテキストが無効になりました。学習時間の保存をスキップします。"
            );
            showExtensionContextError(
              "拡張機能の接続が失われました。学習時間の保存をスキップします。"
            );
          } else {
            console.error(
              "Error getting learning data:",
              chrome.runtime.lastError
            );
            showExtensionContextError("学習データの取得に失敗しました。");
          }
          return;
        }

        const data = response || {};
        const updatedData = {
          dailyTime: (data.dailyTime || 0) + seconds,
          totalTime: (data.totalTime || 0) + seconds,
        };

        chrome.runtime.sendMessage(
          {
            action: "updateLearningData",
            data: updatedData,
          },
          (response) => {
            if (chrome.runtime.lastError) {
              if (
                chrome.runtime.lastError.message.includes(
                  "Extension context invalidated"
                )
              ) {
                debugLog(
                  "拡張機能のコンテキストが無効になりました。学習時間の保存をスキップします。"
                );
                showExtensionContextError(
                  "拡張機能の接続が失われました。学習時間の保存をスキップします。"
                );
              } else {
                console.error(
                  "Error updating learning data:",
                  chrome.runtime.lastError
                );
                showExtensionContextError("学習時間の更新に失敗しました。");
              }
              return;
            }
            updateDailyTimeDisplay();
          }
        );
      }
    );
  } catch (error) {
    if (error.message.includes("Extension context invalidated")) {
      debugLog(
        "拡張機能のコンテキストが無効になりました。学習時間の保存をスキップします。"
      );
      showExtensionContextError(
        "拡張機能の接続が失われました。学習時間の保存をスキップします。"
      );
    } else {
      console.error("Error in saveLearningTime:", error);
      showExtensionContextError("学習時間の保存中にエラーが発生しました。");
    }
  }
}

function updateDailyTimeDisplay() {
  try {
    // 拡張機能のコンテキストをチェック
    if (!checkExtensionContext()) {
      debugLog(
        "拡張機能のコンテキストが無効です。日次時間の更新をスキップします。"
      );
      return;
    }

    chrome.runtime.sendMessage(
      {
        action: "getLearningData",
      },
      (data) => {
        if (chrome.runtime.lastError) {
          if (
            chrome.runtime.lastError.message.includes(
              "Extension context invalidated"
            )
          ) {
            debugLog(
              "拡張機能のコンテキストが無効になりました。日次時間の更新をスキップします。"
            );
          } else {
            console.error(
              "Error getting daily time:",
              chrome.runtime.lastError
            );
          }
          return;
        }

        const dailyTimeElement = document.getElementById("daily-time");
        if (dailyTimeElement && data) {
          dailyTimeElement.textContent = formatTime(data.dailyTime || 0);
        }
      }
    );
  } catch (error) {
    if (error.message.includes("Extension context invalidated")) {
      debugLog(
        "拡張機能のコンテキストが無効になりました。日次時間の更新をスキップします。"
      );
    } else {
      console.error("Error in updateDailyTimeDisplay:", error);
    }
  }
}

async function saveTimerState() {
  try {
    // 拡張機能のコンテキストをチェック
    if (!checkExtensionContext()) {
      debugLog(
        "拡張機能のコンテキストが無効です。タイマー状態の保存をスキップします。"
      );
      showExtensionContextError(
        "タイマー状態の保存ができませんでした。ページを再読み込みしてください。"
      );
      return;
    }

    await safeSendMessage({
      action: "updateLearningData",
      data: {
        isTimerRunning: isTimerRunning,
        isPaused: isPaused,
        timerStartTime: startTime,
        pausedTime: pausedTime,
        currentVideoId: currentVideoId,
      },
    });

    debugLog("タイマー状態の保存が完了しました");
  } catch (error) {
    if (error.message.includes("Extension context invalidated")) {
      debugLog(
        "拡張機能のコンテキストが無効になりました。タイマー状態の保存をスキップします。"
      );
      showExtensionContextError(
        "拡張機能の接続が失われました。ページを再読み込みしてください。"
      );
      resetTimerState();
    } else if (error.message.includes("Extension context invalid")) {
      debugLog("拡張機能のコンテキストが無効です");
      showExtensionContextError(
        "拡張機能の接続が失われました。ページを再読み込みしてください。"
      );
      resetTimerState();
    } else {
      console.error("Error saving timer state:", error);
      showExtensionContextError("タイマー状態の保存中にエラーが発生しました。");
    }
  }
}

// タイマー状態をクリア
function clearTimerState() {
  try {
    // 拡張機能のコンテキストをチェック
    if (!checkExtensionContext()) {
      debugLog(
        "拡張機能のコンテキストが無効です。タイマー状態のクリアをスキップします。"
      );
      return;
    }

    chrome.runtime.sendMessage(
      {
        action: "updateLearningData",
        data: {
          isTimerRunning: false,
          isPaused: false,
          timerStartTime: null,
          pausedTime: 0,
          currentVideoId: null,
        },
      },
      (response) => {
        if (chrome.runtime.lastError) {
          if (
            chrome.runtime.lastError.message.includes(
              "Extension context invalidated"
            )
          ) {
            debugLog(
              "拡張機能のコンテキストが無効になりました。タイマー状態のクリアをスキップします。"
            );
          } else {
            console.error(
              "Error clearing timer state:",
              chrome.runtime.lastError
            );
          }
        }
      }
    );
  } catch (error) {
    if (error.message.includes("Extension context invalidated")) {
      debugLog(
        "拡張機能のコンテキストが無効になりました。タイマー状態のクリアをスキップします。"
      );
    } else {
      console.error("Error clearing timer state:", error);
    }
  }
}

// エラー発生時のタイマー状態リセット
function resetTimerState() {
  debugLog("タイマー状態をリセットしています...");

  // タイマーを停止
  if (learningTimer) {
    clearInterval(learningTimer);
    learningTimer = null;
  }

  // 状態をリセット
  isTimerRunning = false;
  isPaused = false;
  startTime = null;
  pausedTime = 0;

  // UIを更新
  updateTimerUI();

  // セッション状態をクリア
  const sessionStatus = document.getElementById("session-status");
  if (sessionStatus) {
    sessionStatus.textContent = "拡張機能エラー - 再読み込みが必要";
    sessionStatus.style.color = "#ef4444";
  }

  // ボタンの状態をリセット
  const startTimer = document.getElementById("start-timer");
  const stopTimer = document.getElementById("stop-timer");
  const pauseTimer = document.getElementById("pause-timer");
  const resumeTimer = document.getElementById("resume-timer");

  if (startTimer) startTimer.style.display = "inline-block";
  if (stopTimer) stopTimer.style.display = "none";
  if (pauseTimer) pauseTimer.style.display = "none";
  if (resumeTimer) resumeTimer.style.display = "none";
}

// タイマーUIの更新
function updateTimerUI() {
  const sessionStatus = document.getElementById("session-status");
  const startTimer = document.getElementById("start-timer");
  const stopTimer = document.getElementById("stop-timer");
  const pauseTimer = document.getElementById("pause-timer");
  const resumeTimer = document.getElementById("resume-timer");

  if (!sessionStatus) return;

  if (isTimerRunning && !isPaused) {
    sessionStatus.textContent = "学習中...";
    sessionStatus.style.color = "#10b981";
    if (startTimer) startTimer.style.display = "none";
    if (stopTimer) stopTimer.style.display = "inline-block";
    if (pauseTimer) pauseTimer.style.display = "inline-block";
    if (resumeTimer) resumeTimer.style.display = "none";
  } else if (isPaused) {
    sessionStatus.textContent = "一時停止中";
    sessionStatus.style.color = "#f59e0b";
    if (startTimer) startTimer.style.display = "none";
    if (stopTimer) stopTimer.style.display = "inline-block";
    if (pauseTimer) pauseTimer.style.display = "none";
    if (resumeTimer) resumeTimer.style.display = "inline-block";
  } else {
    sessionStatus.textContent = "学習開始待ち";
    sessionStatus.style.color = "#6b7280";
    if (startTimer) startTimer.style.display = "inline-block";
    if (stopTimer) stopTimer.style.display = "none";
    if (pauseTimer) pauseTimer.style.display = "none";
    if (resumeTimer) resumeTimer.style.display = "none";
  }
}

function restoreTimerState() {
  try {
    // 拡張機能のコンテキストをチェック
    if (!checkExtensionContext()) {
      debugLog(
        "拡張機能のコンテキストが無効です。タイマー状態の復元をスキップします。"
      );
      return;
    }

    chrome.runtime.sendMessage(
      {
        action: "getLearningData",
      },
      (data) => {
        if (chrome.runtime.lastError) {
          if (
            chrome.runtime.lastError.message.includes(
              "Extension context invalidated"
            )
          ) {
            debugLog(
              "拡張機能のコンテキストが無効になりました。タイマー状態の復元をスキップします。"
            );
          } else {
            console.error(
              "Error restoring timer state:",
              chrome.runtime.lastError
            );
          }
          return;
        }

        if (!data) {
          debugLog(
            "学習データが取得できませんでした。タイマー状態の復元をスキップします。"
          );
          return;
        }

        // 同じ動画でタイマーが動いていた場合のみ復元
        if (data.isTimerRunning && data.currentVideoId === currentVideoId) {
          isTimerRunning = true;
          isPaused = data.isPaused || false;
          startTime = data.timerStartTime;
          pausedTime = data.pausedTime || 0;

          // UI更新
          const startTimer = document.getElementById("start-timer");
          const stopTimer = document.getElementById("stop-timer");
          const pauseTimer = document.getElementById("pause-timer");
          const resumeTimer = document.getElementById("resume-timer");
          const sessionStatus = document.getElementById("session-status");

          if (startTimer) startTimer.style.display = "none";
          if (stopTimer) stopTimer.style.display = "inline-block";

          if (isPaused) {
            if (pauseTimer) pauseTimer.style.display = "none";
            if (resumeTimer) resumeTimer.style.display = "inline-block";
            if (sessionStatus) sessionStatus.textContent = "一時停止中";
          } else {
            if (pauseTimer) pauseTimer.style.display = "inline-block";
            if (resumeTimer) resumeTimer.style.display = "none";
            if (sessionStatus) sessionStatus.textContent = "学習中...";

            // タイマー再開
            learningTimer = setInterval(updateCurrentSession, 100);
          }
        }
      }
    );
  } catch (error) {
    console.error("Error in restoreTimerState:", error);
  }
}

// 時間フォーマット関数
function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  return `${hours.toString().padStart(2, "0")}:${minutes
    .toString()
    .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

let currentUrl = window.location.href;
let initializationTimeout = null;

const observer = new MutationObserver(() => {
  if (window.location.href !== currentUrl) {
    currentUrl = window.location.href;
    retryCount = 0;

    // 前回のタイムアウトをクリア
    if (initializationTimeout) {
      clearTimeout(initializationTimeout);
    }

    // 少し遅延させて確実に読み込む
    initializationTimeout = setTimeout(initializeExtension, 1500);
  }
});

observer.observe(document.body, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["class", "id"],
});

window.addEventListener("beforeunload", () => {
  // コンテキストチェックを停止
  if (contextCheckInterval) {
    clearInterval(contextCheckInterval);
    contextCheckInterval = null;
  }

  if (isTimerRunning && !isPaused) {
    // 現在のセッション時間を保存
    const sessionTime = Math.floor(
      (pausedTime + Date.now() - startTime) / 1000
    );
    if (sessionTime > 0) {
      saveLearningTime(sessionTime);
    }
  }
});

// 初期化
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeExtension);
} else {
  initializeExtension();
}
