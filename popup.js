document.addEventListener("DOMContentLoaded", () => {
  loadStats()

  // イベントリスナーを設定
  document.getElementById("open-dashboard").addEventListener("click", openDashboard)
  document.getElementById("reset-daily").addEventListener("click", resetDailyTime)
})

// 統計情報を読み込み
function loadStats() {
  window.chrome.runtime.sendMessage(
    {
      action: "getLearningData",
    },
    (data) => {
      if (data) {
        document.getElementById("daily-time").textContent = formatTime(data.dailyTime || 0)
        document.getElementById("total-time").textContent = formatTime(data.totalTime || 0)
        document.getElementById("video-count").textContent = (data.videoHistory || []).length
      }
    },
  )
}

// 管理画面を開く
function openDashboard() {
  window.chrome.tabs.create({
    url: window.chrome.runtime.getURL("dashboard.html"),
  })
}

// 今日の時間をリセット
function resetDailyTime() {
  if (confirm("今日の学習時間をリセットしますか？")) {
    window.chrome.runtime.sendMessage(
      {
        action: "updateLearningData",
        data: {
          dailyTime: 0,
          isTimerRunning: false,
          timerStartTime: null,
        },
      },
      () => {
        loadStats()
      },
    )
  }
}

// 時間フォーマット関数
function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60

  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
}
