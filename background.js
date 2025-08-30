// Chrome extension APIs are available globally in service worker

// Error handling for service worker initialization
try {
  console.log("Service worker starting...");
} catch (error) {
  console.error("Service worker initialization error:", error);
}

const DATA_VERSION = "1.0.0";
const MAX_VIDEO_HISTORY = 500; // 履歴保持数を増加
const BACKUP_INTERVAL = 24 * 60 * 60 * 1000; // 24時間ごとにバックアップ

// Basic service worker functionality test
chrome.runtime.onStartup.addListener(() => {
  console.log("Service worker started");
});

chrome.runtime.onInstalled.addListener(() => {
  try {
    console.log("Extension installed, initializing...");
    initializeData();
    setupPeriodicBackup();
  } catch (error) {
    console.error("Error in onInstalled listener:", error);
  }
});

async function initializeData() {
  try {
    const result = await chrome.storage.local.get([
      "learningData",
      "dataVersion",
    ]);

    if (!result.learningData || !result.dataVersion) {
      // 初回インストール時の初期データ
      const initialData = {
        version: DATA_VERSION,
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
        statistics: {
          totalVideosRated: 0,
          understoodVideos: 0,
          difficultVideos: 0,
          averageSessionTime: 0,
          longestSession: 0,
          totalSessions: 0,
          createdAt: new Date().toISOString(),
        },
        settings: {
          autoBackup: true,
          maxHistorySize: MAX_VIDEO_HISTORY,
          notificationsEnabled: true,
        },
      };

      await chrome.storage.local.set({
        learningData: initialData,
        dataVersion: DATA_VERSION,
      });

      console.log("Learning data initialized");
    } else if (result.dataVersion !== DATA_VERSION) {
      // データマイグレーション
      await migrateData(result.learningData, result.dataVersion);
    }

    // データ整合性チェック
    await validateDataIntegrity();
  } catch (error) {
    console.error("Error initializing data:", error);
    await createEmergencyBackup();
  }

  // 毎日0時にリセットするアラームを設定
  chrome.alarms.create("dailyReset", {
    when: getNextMidnight(),
    periodInMinutes: 24 * 60,
  });
}

async function migrateData(oldData, oldVersion) {
  try {
    console.log(`Migrating data from version ${oldVersion} to ${DATA_VERSION}`);

    const migratedData = { ...oldData };

    // バージョン固有のマイグレーション処理
    if (!migratedData.statistics) {
      migratedData.statistics = {
        totalVideosRated: migratedData.videoHistory?.length || 0,
        understoodVideos:
          migratedData.videoHistory?.filter((v) => v.rating === "understood")
            .length || 0,
        difficultVideos:
          migratedData.videoHistory?.filter((v) => v.rating === "difficult")
            .length || 0,
        averageSessionTime: 0,
        longestSession: 0,
        totalSessions: 0,
        createdAt: new Date().toISOString(),
      };
    }

    if (!migratedData.settings) {
      migratedData.settings = {
        autoBackup: true,
        maxHistorySize: MAX_VIDEO_HISTORY,
        notificationsEnabled: true,
      };
    }

    // 新しいフィールドの追加
    if (!migratedData.dailyHistory) {
      migratedData.dailyHistory = {};
    }

    if (!migratedData.currentVideoUrl) {
      migratedData.currentVideoUrl = null;
    }

    migratedData.version = DATA_VERSION;

    await chrome.storage.local.set({
      learningData: migratedData,
      dataVersion: DATA_VERSION,
    });

    console.log("Data migration completed successfully");
  } catch (error) {
    console.error("Error during data migration:", error);
    throw error;
  }
}

async function validateDataIntegrity() {
  try {
    const result = await chrome.storage.local.get(["learningData"]);
    const data = result.learningData;

    if (!data) return;

    let hasChanges = false;

    // 必須フィールドの確認
    if (typeof data.dailyTime !== "number") {
      data.dailyTime = 0;
      hasChanges = true;
    }

    if (typeof data.totalTime !== "number") {
      data.totalTime = 0;
      hasChanges = true;
    }

    if (!Array.isArray(data.videoHistory)) {
      data.videoHistory = [];
      hasChanges = true;
    }

    if (!data.dailyHistory || typeof data.dailyHistory !== "object") {
      data.dailyHistory = {};
      hasChanges = true;
    }

    if (
      typeof data.currentVideoUrl !== "string" &&
      data.currentVideoUrl !== null
    ) {
      data.currentVideoUrl = null;
      hasChanges = true;
    }

    // 動画履歴の重複除去
    const uniqueVideos = new Map();
    data.videoHistory.forEach((video) => {
      if (
        video.id &&
        (!uniqueVideos.has(video.id) ||
          new Date(video.lastUpdated) >
            new Date(uniqueVideos.get(video.id).lastUpdated))
      ) {
        uniqueVideos.set(video.id, video);
      }
    });

    if (uniqueVideos.size !== data.videoHistory.length) {
      data.videoHistory = Array.from(uniqueVideos.values());
      hasChanges = true;
    }

    // 統計情報の再計算
    if (data.statistics) {
      const recalculatedStats = calculateStatistics(data);
      if (
        JSON.stringify(data.statistics) !== JSON.stringify(recalculatedStats)
      ) {
        data.statistics = { ...data.statistics, ...recalculatedStats };
        hasChanges = true;
      }
    }

    if (hasChanges) {
      await chrome.storage.local.set({ learningData: data });
      console.log("Data integrity issues fixed");
    }
  } catch (error) {
    console.error("Error validating data integrity:", error);
  }
}

function calculateStatistics(data) {
  const videoHistory = data.videoHistory || [];

  return {
    totalVideosRated: videoHistory.length,
    understoodVideos: videoHistory.filter((v) => v.rating === "understood")
      .length,
    difficultVideos: videoHistory.filter((v) => v.rating === "difficult")
      .length,
    averageSessionTime:
      data.totalTime > 0 && data.statistics?.totalSessions > 0
        ? Math.round(data.totalTime / data.statistics.totalSessions)
        : 0,
    longestSession: data.statistics?.longestSession || 0,
    totalSessions: data.statistics?.totalSessions || 0,
  };
}

function setupPeriodicBackup() {
  chrome.alarms.create("periodicBackup", {
    when: Date.now() + BACKUP_INTERVAL,
    periodInMinutes: 24 * 60, // 24時間ごと
  });
}

async function createEmergencyBackup() {
  try {
    const result = await chrome.storage.local.get(["learningData"]);
    if (result.learningData) {
      const backupData = {
        ...result.learningData,
        backupCreatedAt: new Date().toISOString(),
        backupType: "emergency",
      };

      await chrome.storage.local.set({
        [`backup_emergency_${Date.now()}`]: backupData,
      });

      console.log("Emergency backup created");
    }
  } catch (error) {
    console.error("Error creating emergency backup:", error);
  }
}

async function createBackup(type = "manual") {
  try {
    const result = await chrome.storage.local.get(["learningData"]);
    if (!result.learningData)
      return { success: false, error: "No data to backup" };

    const backupData = {
      ...result.learningData,
      backupCreatedAt: new Date().toISOString(),
      backupType: type,
    };

    const backupKey = `backup_${type}_${Date.now()}`;
    await chrome.storage.local.set({ [backupKey]: backupData });

    // 古いバックアップを削除（最新5個まで保持）
    await cleanupOldBackups(type);

    return { success: true, backupKey };
  } catch (error) {
    console.error("Error creating backup:", error);
    return { success: false, error: error.message };
  }
}

async function cleanupOldBackups(type, maxBackups = 5) {
  try {
    const allData = await chrome.storage.local.get(null);
    const backupKeys = Object.keys(allData)
      .filter((key) => key.startsWith(`backup_${type}_`))
      .sort((a, b) => {
        const timeA = Number.parseInt(a.split("_").pop());
        const timeB = Number.parseInt(b.split("_").pop());
        return timeB - timeA; // 新しい順
      });

    if (backupKeys.length > maxBackups) {
      const keysToRemove = backupKeys.slice(maxBackups);
      await chrome.storage.local.remove(keysToRemove);
      console.log(`Cleaned up ${keysToRemove.length} old backups`);
    }
  } catch (error) {
    console.error("Error cleaning up old backups:", error);
  }
}

async function exportData() {
  try {
    const result = await chrome.storage.local.get(["learningData"]);
    if (!result.learningData)
      return { success: false, error: "No data to export" };

    const exportData = {
      ...result.learningData,
      exportedAt: new Date().toISOString(),
      exportVersion: DATA_VERSION,
    };

    return {
      success: true,
      data: exportData,
      filename: `youtube-learning-data-${
        new Date().toISOString().split("T")[0]
      }.json`,
    };
  } catch (error) {
    console.error("Error exporting data:", error);
    return { success: false, error: error.message };
  }
}

async function importData(importedData) {
  try {
    // データ検証
    if (!importedData || typeof importedData !== "object") {
      return { success: false, error: "Invalid data format" };
    }

    // 現在のデータをバックアップ
    await createBackup("pre_import");

    // インポートデータの処理
    const processedData = {
      version: DATA_VERSION,
      dailyTime: importedData.dailyTime || 0,
      totalTime: importedData.totalTime || 0,
      lastResetDate: importedData.lastResetDate || new Date().toDateString(),
      videoHistory: Array.isArray(importedData.videoHistory)
        ? importedData.videoHistory
        : [],
      isTimerRunning: false, // インポート時はタイマーを停止
      isPaused: false,
      timerStartTime: null,
      pausedTime: 0,
      currentVideoId: null,
      currentVideoUrl: null,
      dailyHistory: importedData.dailyHistory || {},
      statistics: importedData.statistics || calculateStatistics(importedData),
      settings: {
        ...{
          autoBackup: true,
          maxHistorySize: MAX_VIDEO_HISTORY,
          notificationsEnabled: true,
        },
        ...importedData.settings,
      },
    };

    await chrome.storage.local.set({ learningData: processedData });
    await validateDataIntegrity();

    return { success: true };
  } catch (error) {
    console.error("Error importing data:", error);
    return { success: false, error: error.message };
  }
}

// アラームイベントリスナー
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "dailyReset") {
    await resetDailyTime();
  } else if (alarm.name === "periodicBackup") {
    await createBackup("automatic");
  }
});

// 次の0時のタイムスタンプを取得
function getNextMidnight() {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  return tomorrow.getTime();
}

// 日次時間をリセット
async function resetDailyTime() {
  try {
    const result = await chrome.storage.local.get(["learningData"]);
    if (result.learningData) {
      const data = result.learningData;
      data.dailyTime = 0;
      data.lastResetDate = new Date().toDateString();
      data.isTimerRunning = false;
      data.isPaused = false;
      data.timerStartTime = null;
      data.pausedTime = 0;
      data.currentVideoId = null;
      data.currentVideoUrl = null;

      await chrome.storage.local.set({ learningData: data });
      console.log("Daily time reset completed");
    }
  } catch (error) {
    console.error("Error resetting daily time:", error);
  }
}

async function recordSession(sessionTime) {
  try {
    const result = await chrome.storage.local.get(["learningData"]);
    const data = result.learningData || {};

    if (!data.statistics) {
      data.statistics = calculateStatistics(data);
    }

    data.statistics.totalSessions = (data.statistics.totalSessions || 0) + 1;
    data.statistics.longestSession = Math.max(
      data.statistics.longestSession || 0,
      sessionTime
    );
    data.statistics.averageSessionTime =
      data.totalTime > 0 && data.statistics.totalSessions > 0
        ? Math.round(data.totalTime / data.statistics.totalSessions)
        : 0;

    await chrome.storage.local.set({ learningData: data });
    return { success: true };
  } catch (error) {
    console.error("Error recording session:", error);
    return { success: false, error: error.message };
  }
}

function updateVideoHistory(newVideoData) {
  return new Promise(async (resolve) => {
    try {
      const result = await chrome.storage.local.get(["learningData"]);
      const data = result.learningData || {};
      const videoHistory = data.videoHistory || [];

      // 既存の動画を検索
      const existingIndex = videoHistory.findIndex(
        (video) => video.id === newVideoData.id
      );

      if (existingIndex !== -1) {
        // 既存の動画の評価を更新
        videoHistory[existingIndex] = {
          ...videoHistory[existingIndex],
          ...newVideoData,
          lastUpdated: new Date().toISOString(),
        };
      } else {
        // 新しい動画を追加
        videoHistory.push({
          ...newVideoData,
          createdAt: new Date().toISOString(),
          lastUpdated: new Date().toISOString(),
        });
      }

      const maxHistorySize = data.settings?.maxHistorySize || MAX_VIDEO_HISTORY;
      if (videoHistory.length > maxHistorySize) {
        videoHistory.splice(0, videoHistory.length - maxHistorySize);
      }

      data.videoHistory = videoHistory;

      data.statistics = { ...data.statistics, ...calculateStatistics(data) };

      await chrome.storage.local.set({ learningData: data });
      resolve({ success: true, isUpdate: existingIndex !== -1 });
    } catch (error) {
      console.error("Error updating video history:", error);
      resolve({ success: false, error: error.message });
    }
  });
}

function getVideoRating(videoId) {
  return new Promise(async (resolve) => {
    try {
      const result = await chrome.storage.local.get(["learningData"]);
      const data = result.learningData || {};
      const videoHistory = data.videoHistory || [];
      const video = videoHistory.find((v) => v.id === videoId);
      resolve(video ? video.rating : null);
    } catch (error) {
      console.error("Error getting video rating:", error);
      resolve(null);
    }
  });
}

function removeVideoRating(videoId) {
  return new Promise(async (resolve) => {
    try {
      const result = await chrome.storage.local.get(["learningData"]);
      const data = result.learningData || {};
      const videoHistory = data.videoHistory || [];
      const filteredHistory = videoHistory.filter(
        (video) => video.id !== videoId
      );

      data.videoHistory = filteredHistory;

      data.statistics = { ...data.statistics, ...calculateStatistics(data) };

      await chrome.storage.local.set({ learningData: data });
      resolve({ success: true });
    } catch (error) {
      console.error("Error removing video rating:", error);
      resolve({ success: false, error: error.message });
    }
  });
}

// 現在のYouTube動画情報を取得
async function getCurrentVideo() {
  try {
    console.log("getCurrentVideo called");

    // アクティブなタブを取得
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    console.log("Active tab:", tab);

    if (!tab || !tab.url) {
      console.log("No active tab or URL found");
      return { success: false, error: "No active tab found" };
    }

    console.log("Tab URL:", tab.url);

    // YouTubeの動画URLかチェック
    const url = new URL(tab.url);
    console.log("URL hostname:", url.hostname);

    if (url.hostname !== "www.youtube.com" && url.hostname !== "youtube.com") {
      console.log("Not a YouTube page");
      return { success: false, error: "Not a YouTube page" };
    }

    // 動画IDを抽出
    let videoId = null;
    if (url.pathname === "/watch" && url.searchParams.has("v")) {
      videoId = url.searchParams.get("v");
      console.log("Video ID from watch page:", videoId);
    } else if (url.pathname.startsWith("/embed/")) {
      videoId = url.pathname.split("/")[2];
      console.log("Video ID from embed page:", videoId);
    }

    if (!videoId) {
      console.log("No video ID found in URL");
      return { success: false, error: "No video ID found" };
    }

    const result = {
      success: true,
      videoId: videoId,
      videoUrl: tab.url,
      title: tab.title || `YouTube Video ${videoId}`,
    };

    console.log("Returning result:", result);
    return result;
  } catch (error) {
    console.error("Error getting current video:", error);
    return { success: false, error: error.message };
  }
}

// 学習データを保存
async function saveLearningData(data) {
  try {
    await chrome.storage.local.set({ learningData: data });
    return { success: true };
  } catch (error) {
    console.error("Error saving learning data:", error);
    return { success: false, error: error.message };
  }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const handleAsync = async () => {
    try {
      switch (request.action) {
        case "updateLearningData":
          const result = await chrome.storage.local.get(["learningData"]);
          const data = result.learningData || {};

          if (
            request.data.videoHistory &&
            request.data.videoHistory.length > 0
          ) {
            const videoData = request.data.videoHistory[0];
            const updateResult = await updateVideoHistory(videoData);
            return updateResult;
          }

          // その他のデータは通常通り更新
          Object.assign(data, request.data);
          await chrome.storage.local.set({ learningData: data });
          return { success: true };

        case "getLearningData":
          const learningResult = await chrome.storage.local.get([
            "learningData",
          ]);
          return { success: true, data: learningResult.learningData || {} };

        case "saveLearningData":
          return await saveLearningData(request.data);

        case "getCurrentVideo":
          return await getCurrentVideo();

        case "getVideoRating":
          const rating = await getVideoRating(request.videoId);
          return { rating };

        case "removeVideoRating":
          return await removeVideoRating(request.videoId);

        case "getVideoHistory":
          const historyResult = await chrome.storage.local.get([
            "learningData",
          ]);
          const historyData = historyResult.learningData || {};
          let videoHistory = historyData.videoHistory || [];

          // フィルタリング
          if (request.filter) {
            if (request.filter.rating) {
              videoHistory = videoHistory.filter(
                (video) => video.rating === request.filter.rating
              );
            }
            if (request.filter.dateFrom) {
              const fromDate = new Date(request.filter.dateFrom);
              videoHistory = videoHistory.filter(
                (video) => new Date(video.createdAt) >= fromDate
              );
            }
            if (request.filter.dateTo) {
              const toDate = new Date(request.filter.dateTo);
              videoHistory = videoHistory.filter(
                (video) => new Date(video.createdAt) <= toDate
              );
            }
          }

          // ソート
          videoHistory.sort(
            (a, b) => new Date(b.lastUpdated) - new Date(a.lastUpdated)
          );
          return { success: true, videoHistory };

        case "recordSession":
          return await recordSession(request.sessionTime);

        case "createBackup":
          return await createBackup(request.type || "manual");

        case "exportData":
          return await exportData();

        case "importData":
          return await importData(request.data);

        case "getStatistics":
          const statsResult = await chrome.storage.local.get(["learningData"]);
          const statsData = statsResult.learningData || {};
          return {
            success: true,
            statistics: statsData.statistics || calculateStatistics(statsData),
          };

        case "validateData":
          await validateDataIntegrity();
          return { success: true };

        default:
          return { success: false, error: "Unknown action" };
      }
    } catch (error) {
      console.error(`Error handling ${request.action}:`, error);
      return { success: false, error: error.message };
    }
  };

  handleAsync().then(sendResponse);
  return true; // 非同期レスポンスを示す
});

// Service worker status check
console.log("Service worker loaded successfully");
