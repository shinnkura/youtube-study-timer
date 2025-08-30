// YouTube学習トラッカーダッシュボード

// DOM要素の取得
const elements = {
  dailyTime: document.getElementById("daily-time"),
  totalTime: document.getElementById("total-time"),
  ratedVideos: document.getElementById("rated-videos"),
  dailyProgress: document.getElementById("daily-progress"),
  videoGrid: document.getElementById("video-grid"),
  filterBtns: document.querySelectorAll(".filter-btn"),
  exportBtn: document.getElementById("export-data"),
  importBtn: document.getElementById("import-data"),
  backupBtn: document.getElementById("create-backup"),
  resetBtn: document.getElementById("reset-data"),
  fileInput: document.getElementById("file-input"),
  startLearningBtn: document.getElementById("start-learning"),
  pauseLearningBtn: document.getElementById("pause-learning"),
  stopLearningBtn: document.getElementById("stop-learning"),
  currentVideoInfo: document.getElementById("current-video-info"),
  currentVideoUrl: document.getElementById("current-video-url"),
};

// 要素の存在確認
console.log("要素の存在確認:", {
  dailyTime: !!elements.dailyTime,
  totalTime: !!elements.totalTime,
  ratedVideos: !!elements.ratedVideos,
  dailyProgress: !!elements.dailyProgress,
  videoGrid: !!elements.videoGrid,
  startLearningBtn: !!elements.startLearningBtn,
  pauseLearningBtn: !!elements.pauseLearningBtn,
  stopLearningBtn: !!elements.stopLearningBtn,
});

// グローバル変数
let learningData = {
  dailyTime: 0,
  totalTime: 0,
  videoHistory: [],
  isTimerRunning: false,
  isPaused: false,
  timerStartTime: null,
  pausedTime: 0,
  currentVideoId: null,
  currentVideoUrl: null,
  lastResetDate: new Date().toDateString(),
};

let videoHistory = [];
let currentFilter = "all";
let learningChart = null;
let timerInterval = null;

// 初期化
document.addEventListener("DOMContentLoaded", async () => {
  try {
    console.log("ダッシュボード初期化開始");

    await loadDashboardData();
    setupEventListeners();
    createLearningChart();
    updateTimerDisplay();

    console.log("ダッシュボード初期化完了");
  } catch (error) {
    console.error("ダッシュボード初期化エラー:", error);
  }
});

// データ読み込み
async function loadDashboardData() {
  try {
    console.log("ダッシュボードデータの読み込みを開始");

    // Chrome拡張機能のストレージからデータを取得
    const response = await sendMessage({ action: "getLearningData" });
    console.log("getLearningData response:", response);

    if (response && response.success) {
      learningData = { ...learningData, ...response.data };
      console.log("学習データを読み込みました:", learningData);
    }

    // 動画履歴を取得
    const historyResponse = await sendMessage({ action: "getVideoHistory" });
    console.log("getVideoHistory response:", historyResponse);

    if (historyResponse && historyResponse.success) {
      videoHistory = historyResponse.videoHistory || [];
      console.log("動画履歴を読み込みました:", videoHistory);
    }

    // UIを更新
    updateStatistics();
    updateVideoHistory();
    updateChart();

    // タイマーの状態を復元
    if (learningData.isTimerRunning && !learningData.isPaused) {
      startTimer();
    }
  } catch (error) {
    console.error("Error loading dashboard data:", error);

    if (error.message.includes("Extension context invalidated")) {
      showNotification(
        "拡張機能の接続が失われました。ページを再読み込みしてください。",
        "error"
      );

      // エラー状態のUI表示
      showExtensionErrorState();
    } else {
      showNotification("データの読み込みに失敗しました", "error");
    }
  }
}

// 統計情報の更新
function updateStatistics() {
  console.log("updateStatistics開始");

  // 要素の存在確認
  if (
    !elements.dailyTime ||
    !elements.totalTime ||
    !elements.ratedVideos ||
    !elements.dailyProgress
  ) {
    console.error("必要な要素が見つかりません:", {
      dailyTime: !!elements.dailyTime,
      totalTime: !!elements.totalTime,
      ratedVideos: !!elements.ratedVideos,
      dailyProgress: !!elements.dailyProgress,
    });
    return;
  }

  // 今日の学習時間
  const dailySeconds = learningData.dailyTime || 0;
  elements.dailyTime.textContent = formatTime(dailySeconds);

  // 進捗バーの更新（目標2時間 = 7200秒）
  const dailyProgress = Math.min((dailySeconds / 7200) * 100, 100);
  elements.dailyProgress.style.width = `${dailyProgress}%`;

  // 総学習時間
  const totalSeconds = learningData.totalTime || 0;
  elements.totalTime.textContent = formatTime(totalSeconds);

  // 評価済み動画数
  const ratedCount = videoHistory.filter((v) => v.rating).length;
  elements.ratedVideos.textContent = ratedCount;

  console.log("統計情報を更新しました:", {
    dailyTime: dailySeconds,
    totalTime: totalSeconds,
    ratedVideos: ratedCount,
    totalVideos: videoHistory.length,
  });
}

// 動画履歴の更新
function updateVideoHistory() {
  console.log("動画履歴の更新を開始:", {
    totalVideos: videoHistory.length,
    currentFilter: currentFilter,
    videoHistory: videoHistory,
  });

  // 要素の存在確認
  if (!elements.videoGrid) {
    console.error("videoGrid要素が見つかりません");
    return;
  }

  const filteredVideos = filterVideos(videoHistory, currentFilter);
  console.log("フィルタリング後の動画:", filteredVideos);

  if (filteredVideos.length === 0) {
    console.log("表示する動画がありません");
    elements.videoGrid.innerHTML = `
      <div class="empty-state">
        <svg class="empty-state-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"></path>
        </svg>
        <p>動画履歴がありません</p>
      </div>
    `;
    return;
  }

  elements.videoGrid.innerHTML = filteredVideos
    .map(
      (video) => `
    <div class="video-card">
      <img
        src="${video.thumbnailUrl || "/youtube-video-thumbnail.png"}"
        alt="${video.title}"
        class="video-thumbnail"
        onerror="this.src='/youtube-video-thumbnail.png'"
      >
      <div class="video-info">
        <h4 class="video-title">${escapeHtml(video.title)}</h4>
        <p class="video-channel">${escapeHtml(
          video.channelName || "Unknown Channel"
        )}</p>
        <div class="video-meta">
          <span>${formatDate(video.createdAt)}</span>
          <span class="rating-badge rating-${video.rating}">
            ${video.rating === "understood" ? "理解できた" : "難しかった"}
          </span>
        </div>
      </div>
    </div>
  `
    )
    .join("");
}

// 動画フィルタリング
function filterVideos(videos, filter) {
  switch (filter) {
    case "understood":
      return videos.filter((v) => v.rating === "understood");
    case "difficult":
      return videos.filter((v) => v.rating === "difficult");
    case "recent":
      const oneWeekAgo = new Date();
      oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
      return videos.filter((v) => new Date(v.createdAt) >= oneWeekAgo);
    default:
      return videos;
  }
}

// Chart.jsを使用した学習チャートの作成
function createLearningChart() {
  const ctx = document.getElementById("learning-chart").getContext("2d");

  // 過去7日間のデータを取得
  const chartData = getWeeklyChartData();

  learningChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: chartData.labels,
      datasets: [
        {
          label: "学習時間（分）",
          data: chartData.data,
          backgroundColor: "#ea580c",
          borderColor: "#dc2626",
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: false,
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          title: {
            display: true,
            text: "学習時間（分）",
          },
        },
        x: {
          title: {
            display: true,
            text: "日付",
          },
        },
      },
    },
  });
}

// 週間チャートデータの取得
function getWeeklyChartData() {
  const labels = [];
  const data = [];

  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);

    const dateStr = date.toLocaleDateString("ja-JP", {
      month: "short",
      day: "numeric",
    });
    labels.push(dateStr);

    // 実際のデータがあれば使用、なければ0
    const dayKey = date.toDateString();
    const dayData = learningData.dailyHistory?.[dayKey] || 0;
    data.push(Math.floor(dayData / 60)); // 秒を分に変換
  }

  return { labels, data };
}

// チャートの更新
function updateChart() {
  if (learningChart) {
    const chartData = getWeeklyChartData();
    learningChart.data.labels = chartData.labels;
    learningChart.data.datasets[0].data = chartData.data;
    learningChart.update();
  }
}

// 学習開始
async function startLearning() {
  try {
    console.log("学習開始ボタンがクリックされました");

    // 現在のタブの情報を取得して表示
    try {
      const tabs = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (tabs.length > 0) {
        const currentTab = tabs[0];
        console.log("現在のタブ情報:", {
          url: currentTab.url,
          title: currentTab.title,
          hostname: currentTab.url ? new URL(currentTab.url).hostname : "N/A",
        });

        // 現在のページがYouTubeでない場合の案内
        if (currentTab.url && !currentTab.url.includes("youtube.com")) {
          showNotification(
            `現在のページ: ${currentTab.url}\nYouTubeの動画ページで実行してください。`,
            "error"
          );
          return;
        }
      }
    } catch (tabError) {
      console.log("タブ情報の取得に失敗:", tabError);
    }

    // 現在のYouTube動画のURLを取得
    const response = await sendMessage({ action: "getCurrentVideo" });
    console.log("getCurrentVideo response:", response);

    if (response && response.success) {
      learningData.currentVideoId = response.videoId;
      learningData.currentVideoUrl = response.videoUrl;

      // 動画情報を表示
      if (elements.currentVideoUrl) {
        elements.currentVideoUrl.textContent = response.videoUrl;
      }
      if (elements.currentVideoInfo) {
        elements.currentVideoInfo.style.display = "block";
      }

      // タイマー開始
      startTimer();

      // ボタンの状態を更新
      if (elements.startLearningBtn) {
        elements.startLearningBtn.style.display = "none";
      }
      if (elements.pauseLearningBtn) {
        elements.pauseLearningBtn.style.display = "inline-flex";
      }
      if (elements.stopLearningBtn) {
        elements.stopLearningBtn.style.display = "inline-flex";
      }

      showNotification("学習を開始しました", "success");
    } else {
      const errorMessage = response?.error || "動画情報の取得に失敗しました";
      console.error("Video info error:", errorMessage);

      if (errorMessage.includes("Not a YouTube page")) {
        showNotification(
          "YouTubeの動画ページで実行してください。現在のページはYouTubeではありません。",
          "error"
        );
      } else if (errorMessage.includes("No video ID found")) {
        showNotification(
          "動画IDが見つかりません。YouTubeの動画ページで実行してください。",
          "error"
        );
      } else {
        showNotification(`学習開始に失敗しました: ${errorMessage}`, "error");
      }
    }
  } catch (error) {
    console.error("Start learning error:", error);
    showNotification(
      "学習開始に失敗しました。YouTubeの動画ページで実行してください。",
      "error"
    );
  }
}

// 学習一時停止
function pauseLearning() {
  if (learningData.isTimerRunning && !learningData.isPaused) {
    learningData.isPaused = true;
    learningData.pausedTime = Date.now();
    clearInterval(timerInterval);

    elements.pauseLearningBtn.textContent = "再開";
    showNotification("学習を一時停止しました", "success");
  } else if (learningData.isPaused) {
    // 再開
    learningData.isPaused = false;
    const pauseDuration = Date.now() - learningData.pausedTime;
    learningData.timerStartTime += pauseDuration;
    startTimer();

    elements.pauseLearningBtn.textContent = "一時停止";
    showNotification("学習を再開しました", "success");
  }
}

// 学習終了
async function stopLearning() {
  if (learningData.isTimerRunning) {
    clearInterval(timerInterval);

    // 学習時間を記録
    const sessionTime = Math.floor(
      (Date.now() - learningData.timerStartTime) / 1000
    );
    learningData.dailyTime += sessionTime;
    learningData.totalTime += sessionTime;

    // 日別履歴を更新
    const today = new Date().toDateString();
    if (!learningData.dailyHistory) learningData.dailyHistory = {};
    learningData.dailyHistory[today] =
      (learningData.dailyHistory[today] || 0) + sessionTime;

    // 動画履歴に追加
    if (learningData.currentVideoId) {
      const videoData = {
        id: learningData.currentVideoId,
        url: learningData.currentVideoUrl,
        title: `動画 ${learningData.currentVideoId}`,
        channelName: "Unknown Channel",
        createdAt: new Date().toISOString(),
        duration: sessionTime,
        rating: null,
      };

      videoHistory.unshift(videoData);
      learningData.videoHistory = videoHistory;

      // 動画履歴をChrome拡張機能のストレージに保存
      try {
        await sendMessage({
          action: "updateLearningData",
          data: {
            videoHistory: [videoData],
          },
        });
        console.log("動画履歴を保存しました:", videoData);
      } catch (saveError) {
        console.error("動画履歴の保存に失敗:", saveError);
      }
    }

    // 学習データを保存
    await saveLearningData();

    // 状態をリセット
    learningData.isTimerRunning = false;
    learningData.isPaused = false;
    learningData.timerStartTime = null;
    learningData.currentVideoId = null;
    learningData.currentVideoUrl = null;

    // UIを更新
    if (elements.currentVideoInfo) {
      elements.currentVideoInfo.style.display = "none";
    }
    if (elements.startLearningBtn) {
      elements.startLearningBtn.style.display = "inline-flex";
    }
    if (elements.pauseLearningBtn) {
      elements.pauseLearningBtn.style.display = "none";
      elements.pauseLearningBtn.textContent = "一時停止";
    }
    if (elements.stopLearningBtn) {
      elements.stopLearningBtn.style.display = "none";
    }

    updateStatistics();
    updateVideoHistory();
    updateChart();

    showNotification(
      `学習を終了しました。学習時間: ${formatTime(sessionTime)}`,
      "success"
    );
  }
}

// タイマー開始
function startTimer() {
  if (!learningData.isTimerRunning) {
    learningData.isTimerRunning = true;
    learningData.timerStartTime = Date.now();
  }

  timerInterval = setInterval(() => {
    if (!learningData.isPaused) {
      updateTimerDisplay();
    }
  }, 1000);
}

// タイマー表示の更新
function updateTimerDisplay() {
  if (learningData.isTimerRunning && !learningData.isPaused) {
    const elapsed = Math.floor(
      (Date.now() - learningData.timerStartTime) / 1000
    );
    const currentDailyTime = learningData.dailyTime + elapsed;

    // 要素の存在確認
    if (elements.dailyTime) {
      elements.dailyTime.textContent = formatTime(currentDailyTime);
    }

    // 進捗バーの更新
    if (elements.dailyProgress) {
      const dailyProgress = Math.min((currentDailyTime / 7200) * 100, 100);
      elements.dailyProgress.style.width = `${dailyProgress}%`;
    }
  }
}

// 学習データの保存
async function saveLearningData() {
  try {
    const response = await sendMessage({
      action: "saveLearningData",
      data: learningData,
    });

    if (!response || !response.success) {
      throw new Error("データの保存に失敗しました");
    }
  } catch (error) {
    console.error("Save error:", error);
    showNotification("データの保存に失敗しました", "error");
  }
}

// イベントリスナーの設定
function setupEventListeners() {
  console.log("イベントリスナーの設定を開始");

  // 学習コントロール
  if (elements.startLearningBtn) {
    elements.startLearningBtn.addEventListener("click", startLearning);
    console.log("学習開始ボタンのイベントリスナーを設定");
  } else {
    console.warn("学習開始ボタンが見つかりません");
  }

  if (elements.pauseLearningBtn) {
    elements.pauseLearningBtn.addEventListener("click", pauseLearning);
    console.log("一時停止ボタンのイベントリスナーを設定");
  } else {
    console.warn("一時停止ボタンが見つかりません");
  }

  if (elements.stopLearningBtn) {
    elements.stopLearningBtn.addEventListener("click", stopLearning);
    console.log("学習終了ボタンのイベントリスナーを設定");
  } else {
    console.warn("学習終了ボタンが見つかりません");
  }

  // フィルターボタン
  if (elements.filterBtns && elements.filterBtns.length > 0) {
    elements.filterBtns.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        elements.filterBtns.forEach((b) => b.classList.remove("active"));
        e.target.classList.add("active");
        currentFilter = e.target.dataset.filter;
        updateVideoHistory();
      });
    });
    console.log("フィルターボタンのイベントリスナーを設定");
  } else {
    console.warn("フィルターボタンが見つかりません");
  }

  // データエクスポート
  if (elements.exportBtn) {
    elements.exportBtn.addEventListener("click", exportData);
    console.log("エクスポートボタンのイベントリスナーを設定");
  } else {
    console.warn("エクスポートボタンが見つかりません");
  }

  // データインポート
  if (elements.importBtn) {
    elements.importBtn.addEventListener("click", () => {
      if (elements.fileInput) {
        elements.fileInput.click();
      }
    });
    console.log("インポートボタンのイベントリスナーを設定");
  } else {
    console.warn("インポートボタンが見つかりません");
  }

  if (elements.fileInput) {
    elements.fileInput.addEventListener("change", importData);
    console.log("ファイル入力のイベントリスナーを設定");
  } else {
    console.warn("ファイル入力が見つかりません");
  }

  // バックアップ作成
  if (elements.backupBtn) {
    elements.backupBtn.addEventListener("click", createBackup);
    console.log("バックアップボタンのイベントリスナーを設定");
  } else {
    console.warn("バックアップボタンが見つかりません");
  }

  // データリセット
  if (elements.resetBtn) {
    elements.resetBtn.addEventListener("click", resetData);
    console.log("リセットボタンのイベントリスナーを設定");
  } else {
    console.warn("リセットボタンが見つかりません");
  }

  console.log("イベントリスナーの設定完了");
}

// データエクスポート
async function exportData() {
  try {
    const exportData = {
      learningData: learningData,
      videoHistory: videoHistory,
      exportDate: new Date().toISOString(),
      version: "1.0.0",
    };

    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);

    const link = document.createElement("a");
    link.href = url;
    link.download = `youtube-learning-data-${
      new Date().toISOString().split("T")[0]
    }.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showNotification("データをエクスポートしました", "success");
  } catch (error) {
    console.error("Export error:", error);
    showNotification("エクスポートに失敗しました", "error");
  }
}

// データインポート
async function importData(event) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text);

    if (data.learningData && data.videoHistory) {
      learningData = { ...learningData, ...data.learningData };
      videoHistory = data.videoHistory;

      await saveLearningData();

      showNotification("データをインポートしました", "success");
      await loadDashboardData(); // データを再読み込み
    } else {
      throw new Error("無効なデータ形式です");
    }
  } catch (error) {
    console.error("Import error:", error);
    showNotification("インポートに失敗しました", "error");
  }

  // ファイル入力をリセット
  event.target.value = "";
}

// バックアップ作成
async function createBackup() {
  try {
    await saveLearningData();
    showNotification("バックアップを作成しました", "success");
  } catch (error) {
    console.error("Backup error:", error);
    showNotification("バックアップの作成に失敗しました", "error");
  }
}

// データリセット
async function resetData() {
  if (
    !confirm("すべての学習データを削除しますか？この操作は取り消せません。")
  ) {
    return;
  }

  if (!confirm("本当にすべてのデータを削除しますか？")) {
    return;
  }

  try {
    // 空のデータで初期化
    const initialData = {
      dailyTime: 0,
      totalTime: 0,
      lastResetDate: new Date().toDateString(),
      videoHistory: [],
      isTimerRunning: false,
      isPaused: false,
      timerStartTime: null,
      pausedTime: 0,
      currentVideoId: null,
      currentVideoUrl: null,
      dailyHistory: {},
    };

    learningData = initialData;
    videoHistory = [];

    // データを保存
    await saveLearningData();

    // UIを更新
    updateStatistics();
    updateVideoHistory();
    updateChart();

    showNotification("すべてのデータを削除しました", "success");
  } catch (error) {
    console.error("Reset error:", error);
    showNotification("データの削除に失敗しました", "error");
  }
}

// 通知表示
function showNotification(message, type = "success") {
  const notification = document.createElement("div");
  notification.className = `notification notification-${type}`;
  notification.textContent = message;

  document.body.appendChild(notification);

  setTimeout(
    () => {
      notification.remove();
    },
    type === "error" ? 5000 : 3000
  );
}

// 拡張機能エラー状態の表示
function showExtensionErrorState() {
  const container = document.querySelector(".dashboard-container");
  if (!container) return;

  // エラーメッセージを表示
  const errorMessage = document.createElement("div");
  errorMessage.className = "extension-error-message";
  errorMessage.innerHTML = `
    <div style="text-align: center; padding: 40px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; margin: 20px 0;">
      <h3 style="color: #dc2626; margin-bottom: 16px;">⚠️ 拡張機能エラー</h3>
      <p style="color: #7f1d1d; margin-bottom: 20px;">拡張機能の接続が失われました。</p>
      <button onclick="window.location.reload()" style="
        background: #dc2626;
        color: white;
        border: none;
        padding: 12px 24px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 14px;
      ">ページを再読み込み</button>
    </div>
  `;

  // 既存のエラーメッセージがあれば削除
  const existingError = container.querySelector(".extension-error-message");
  if (existingError) {
    existingError.remove();
  }

  container.insertBefore(errorMessage, container.firstChild);
}

// ユーティリティ関数
function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  return `${hours.toString().padStart(2, "0")}:${minutes
    .toString()
    .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    try {
      if (chrome && chrome.runtime && chrome.runtime.id) {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            console.error("Chrome runtime error:", chrome.runtime.lastError);
            if (
              chrome.runtime.lastError.message.includes(
                "Extension context invalidated"
              )
            ) {
              reject(new Error("Extension context invalidated"));
            } else {
              reject(chrome.runtime.lastError);
            }
            return;
          }
          resolve(response);
        });
      } else {
        // Chrome拡張機能のコンテキスト外でのテスト用
        console.log("Chrome extension context not available:", message);
        resolve({ success: false, error: "Chrome extension not available" });
      }
    } catch (error) {
      console.error("Error in sendMessage:", error);
      reject(error);
    }
  });
}

// ウィンドウリサイズ時のチャート更新
window.addEventListener("resize", () => {
  if (learningChart) {
    learningChart.resize();
  }
});

// ページ離脱時のデータ保存
window.addEventListener("beforeunload", async () => {
  if (learningData.isTimerRunning) {
    await saveLearningData();
  }
});
