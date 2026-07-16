const STORAGE_KEYS = {
  theme: "pipTimerTheme",
  size: "pipTimerSize",
  duration: "pipTimerLastDuration",
  alarm: "pipTimerAlarmEnabled",
  mode: "pipTimerLastMode"
};

const pipSizes = {
  small: { width: 320, height: 180 },
  medium: { width: 480, height: 270 },
  large: { width: 640, height: 360 }
};

const state = {
  mode: localStorage.getItem(STORAGE_KEYS.mode) || "timer",
  theme: localStorage.getItem(STORAGE_KEYS.theme) || "light",
  pipSize: localStorage.getItem(STORAGE_KEYS.size) || "medium",
  timerStatus: "idle",
  remainingMs: Number(localStorage.getItem(STORAGE_KEYS.duration)) || 25 * 60 * 1000,
  initialMs: Number(localStorage.getItem(STORAGE_KEYS.duration)) || 25 * 60 * 1000,
  endTime: null,
  stopwatchStatus: "idle",
  stopwatchElapsedMs: 0,
  stopwatchStartedAt: null,
  alarmEnabled: localStorage.getItem(STORAGE_KEYS.alarm) !== "false"
};

let tickId = null;
let pipWindow = null;
let appFullscreen = false;

const elements = {
  body: document.body,
  timeDisplay: document.querySelector("#timeDisplay"),
  statusText: document.querySelector("#statusText"),
  timerControls: document.querySelector("#timerControls"),
  stopwatchControls: document.querySelector("#stopwatchControls"),
  timerModeButton: document.querySelector("#timerModeButton"),
  stopwatchModeButton: document.querySelector("#stopwatchModeButton"),
  clockModeButton: document.querySelector("#clockModeButton"),
  hoursInput: document.querySelector("#hoursInput"),
  minutesInput: document.querySelector("#minutesInput"),
  secondsInput: document.querySelector("#secondsInput"),
  startPauseButton: document.querySelector("#startPauseButton"),
  resetButton: document.querySelector("#resetButton"),
  stopwatchStartPauseButton: document.querySelector("#stopwatchStartPauseButton"),
  stopwatchResetButton: document.querySelector("#stopwatchResetButton"),
  themeToggle: document.querySelector("#themeToggle"),
  pipButton: document.querySelector("#pipButton"),
  fullscreenButton: document.querySelector("#fullscreenButton"),
  fullscreenExitButton: document.querySelector("#fullscreenExitButton"),
  fullscreenControls: document.querySelector("#fullscreenControls"),
  fullscreenStartPauseButton: document.querySelector("#fullscreenStartPauseButton"),
  fullscreenResetButton: document.querySelector("#fullscreenResetButton"),
  fullscreenModeButtons: document.querySelectorAll("[data-fullscreen-mode]"),
  timePanel: document.querySelector("#timePanel"),
  alarmToggle: document.querySelector("#alarmToggle"),
  alarmPreview: document.querySelector("#alarmPreview"),
  pipSizeInputs: document.querySelectorAll("input[name='pipSize']"),
  presetButtons: document.querySelectorAll("[data-preset]")
};

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatMs(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function formatStopwatch(ms) {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function formatClock(date = new Date()) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function durationFromInputs() {
  const hours = clampNumber(elements.hoursInput.value, 0, 99);
  const minutes = clampNumber(elements.minutesInput.value, 0, 59);
  const seconds = clampNumber(elements.secondsInput.value, 0, 59);
  return ((hours * 3600) + (minutes * 60) + seconds) * 1000;
}

function clampNumber(value, min, max) {
  const number = Number.parseInt(value, 10);
  if (Number.isNaN(number)) return min;
  return Math.min(max, Math.max(min, number));
}

function setInputsFromMs(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  elements.hoursInput.value = Math.floor(totalSeconds / 3600);
  elements.minutesInput.value = Math.floor((totalSeconds % 3600) / 60);
  elements.secondsInput.value = totalSeconds % 60;
  updatePipTimerInputs();
}

function updatePipTimerInputs() {
  if (!pipWindow || pipWindow.closed) return;
  const inputs = pipWindow.document.querySelectorAll("[data-pip-time]");
  if (!inputs.length) return;

  const totalSeconds = Math.floor(state.initialMs / 1000);
  const values = {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };

  inputs.forEach((input) => {
    if (pipWindow.document.activeElement !== input) {
      input.value = values[input.dataset.pipTime];
    }
    input.disabled = state.timerStatus === "running" || state.mode !== "timer";
  });
}

function setStatus(message) {
  elements.statusText.textContent = `상태: ${message}`;
  updatePip();
}

function clearDoneEffects() {
  elements.body.classList.remove("done");
  elements.timePanel.classList.remove("done");
  if (pipWindow && !pipWindow.closed) {
    pipWindow.document.body.classList.remove("done");
  }
}

function applyTheme() {
  elements.body.classList.toggle("dark", state.theme === "dark");
  elements.body.classList.toggle("light", state.theme === "light");
  elements.themeToggle.textContent = state.theme === "dark" ? "라이트 모드" : "다크 모드";
  localStorage.setItem(STORAGE_KEYS.theme, state.theme);

  if (pipWindow && !pipWindow.closed) {
    pipWindow.document.body.className = `pip-body ${state.theme}${state.timerStatus === "done" ? " done" : ""}`;
  }
}

function setMode(mode) {
  state.mode = mode;
  localStorage.setItem(STORAGE_KEYS.mode, mode);

  const isTimer = mode === "timer";
  const isStopwatch = mode === "stopwatch";
  elements.timerControls.hidden = !isTimer;
  elements.stopwatchControls.hidden = !isStopwatch;
  elements.timerModeButton.classList.toggle("active", isTimer);
  elements.stopwatchModeButton.classList.toggle("active", isStopwatch);
  elements.clockModeButton.classList.toggle("active", mode === "clock");
  elements.timerModeButton.setAttribute("aria-pressed", String(isTimer));
  elements.stopwatchModeButton.setAttribute("aria-pressed", String(isStopwatch));
  elements.clockModeButton.setAttribute("aria-pressed", String(mode === "clock"));

  if (mode === "clock") {
    setStatus("시계 모드");
  } else if (isStopwatch) {
    setStatus(state.stopwatchStatus === "running" ? "스톱워치 실행 중" : state.stopwatchStatus === "paused" ? "일시정지" : "대기 중");
  } else if (state.timerStatus === "idle") {
    setStatus("대기 중");
  }

  render();
}

function getStopwatchElapsed() {
  if (state.stopwatchStatus !== "running") return state.stopwatchElapsedMs;
  return state.stopwatchElapsedMs + (Date.now() - state.stopwatchStartedAt);
}

function startStopwatch() {
  if (state.stopwatchStatus === "running") return;
  state.stopwatchStartedAt = Date.now();
  state.stopwatchStatus = "running";
  setStatus("스톱워치 실행 중");
  render();
}

function pauseStopwatch() {
  if (state.stopwatchStatus !== "running") return;
  state.stopwatchElapsedMs = getStopwatchElapsed();
  state.stopwatchStartedAt = null;
  state.stopwatchStatus = "paused";
  setStatus("일시정지");
  render();
}

function resetStopwatch() {
  state.stopwatchStatus = "idle";
  state.stopwatchElapsedMs = 0;
  state.stopwatchStartedAt = null;
  setStatus("대기 중");
  render();
}

function updateTimerFromInputs() {
  if (state.timerStatus !== "idle" && state.timerStatus !== "done") return;
  const duration = durationFromInputs();
  state.initialMs = duration;
  state.remainingMs = duration;
  localStorage.setItem(STORAGE_KEYS.duration, String(duration));
  render();
}

function startTimer() {
  const duration = state.timerStatus === "paused" ? state.remainingMs : durationFromInputs();

  if (duration < 1000) {
    setStatus("시간을 1초 이상 설정해주세요.");
    return;
  }

  state.initialMs = state.timerStatus === "paused" ? state.initialMs : duration;
  state.remainingMs = duration;
  state.endTime = Date.now() + duration;
  state.timerStatus = "running";
  clearDoneEffects();
  localStorage.setItem(STORAGE_KEYS.duration, String(state.initialMs));
  setInputsFromMs(state.initialMs);
  setStatus("타이머 실행 중");
  render();
}

function pauseTimer() {
  if (state.timerStatus !== "running") return;
  state.remainingMs = Math.max(0, state.endTime - Date.now());
  state.endTime = null;
  state.timerStatus = "paused";
  setStatus("일시정지");
  render();
}

function resetTimer() {
  state.timerStatus = "idle";
  state.endTime = null;
  state.remainingMs = state.initialMs || durationFromInputs();
  clearDoneEffects();
  setInputsFromMs(state.remainingMs);
  setStatus("대기 중");
  render();
}

function completeTimer() {
  state.timerStatus = "done";
  state.remainingMs = 0;
  state.endTime = null;
  setStatus("타이머 완료!");
  elements.body.classList.remove("done");
  elements.timePanel.classList.remove("done");
  void elements.body.offsetWidth;
  void elements.timePanel.offsetWidth;
  elements.body.classList.add("done");
  elements.timePanel.classList.add("done");
  flashPip();
  if (state.alarmEnabled) {
    playAlarm().catch(() => {
      setStatus("브라우저 정책으로 알람 소리가 차단되었습니다. 화면을 한 번 클릭한 뒤 다시 시도해주세요.");
    });
  }
}

// Date.now()와 종료 예정 시간을 비교해서 탭 지연이 있어도 남은 시간을 보정한다.
function updateRunningTimer() {
  if (state.timerStatus !== "running") return;
  state.remainingMs = Math.max(0, state.endTime - Date.now());
  if (state.remainingMs <= 0) {
    completeTimer();
  }
}

function render() {
  updateRunningTimer();

  if (state.mode === "clock") {
    elements.timeDisplay.textContent = formatClock();
  } else if (state.mode === "stopwatch") {
    elements.timeDisplay.textContent = formatStopwatch(getStopwatchElapsed());
  } else {
    elements.timeDisplay.textContent = formatMs(state.remainingMs);
  }

  if (state.timerStatus === "running") {
    elements.startPauseButton.textContent = "일시정지";
  } else if (state.timerStatus === "paused") {
    elements.startPauseButton.textContent = "재개";
  } else {
    elements.startPauseButton.textContent = "시작";
  }

  elements.stopwatchStartPauseButton.textContent = state.stopwatchStatus === "running"
    ? "일시정지"
    : state.stopwatchStatus === "paused"
      ? "재개"
      : "시작";
  elements.alarmToggle.textContent = state.alarmEnabled ? "알람 켜짐" : "알람 꺼짐";
  elements.fullscreenButton.textContent = getFullscreenElement() || appFullscreen ? "전체화면 종료" : "전체화면 열기";
  const hasFullscreenControls = state.mode !== "clock";
  elements.fullscreenControls.hidden = !hasFullscreenControls;
  elements.fullscreenModeButtons.forEach((button) => {
    const isActive = button.dataset.fullscreenMode === state.mode;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  if (hasFullscreenControls) {
    const isStopwatch = state.mode === "stopwatch";
    const status = isStopwatch ? state.stopwatchStatus : state.timerStatus;
    elements.fullscreenStartPauseButton.textContent = status === "running"
      ? "일시정지"
      : status === "paused"
        ? "재개"
        : "시작";
  }
  updatePip();
}

function startTicker() {
  render();
  tickId = window.setInterval(render, 250);
}

function getCurrentCssText() {
  return Array.from(document.styleSheets)
    .map((sheet) => {
      try {
        return Array.from(sheet.cssRules).map((rule) => rule.cssText).join("\n");
      } catch {
        return "";
      }
    })
    .join("\n");
}

function flashPip() {
  if (!pipWindow || pipWindow.closed) return;
  pipWindow.document.body.classList.remove("done");
  void pipWindow.document.body.offsetWidth;
  pipWindow.document.body.classList.add("done");
}

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function setAppFullscreen(enabled) {
  appFullscreen = enabled;
  elements.timePanel.classList.toggle("app-fullscreen", enabled);
  elements.body.classList.toggle("fullscreen-open", enabled);
  render();
}

async function enterFullscreen() {
  try {
    if (elements.timePanel.requestFullscreen) {
      await elements.timePanel.requestFullscreen();
      return;
    }
    if (elements.timePanel.webkitRequestFullscreen) {
      elements.timePanel.webkitRequestFullscreen();
      return;
    }
  } catch {
    // iOS 등 요소 전체화면을 제한하는 브라우저에서는 앱 내부 전체화면을 사용한다.
  }
  setAppFullscreen(true);
}

async function exitFullscreen() {
  if (appFullscreen) {
    setAppFullscreen(false);
  } else if (document.exitFullscreen) {
    await document.exitFullscreen();
  } else if (document.webkitExitFullscreen) {
    document.webkitExitFullscreen();
  } else {
    throw new Error("Fullscreen API is not supported.");
  }
}

function updatePip() {
  if (!pipWindow || pipWindow.closed) return;
  const pipTime = pipWindow.document.querySelector(".pip-time");
  const pipControls = pipWindow.document.querySelector(".pip-controls");
  const pipTimerSettings = pipWindow.document.querySelector(".pip-timer-settings");
  const pipStartButton = pipWindow.document.querySelector("[data-pip-start]");
  if (!pipTime) return;
  pipWindow.document.body.classList.toggle("clock", state.mode === "clock");
  pipWindow.document.body.classList.toggle("timer", state.mode === "timer");
  pipWindow.document.body.classList.toggle("stopwatch", state.mode === "stopwatch");
  pipTime.textContent = state.mode === "clock"
    ? formatClock()
    : state.mode === "stopwatch"
      ? formatStopwatch(getStopwatchElapsed())
      : formatMs(state.remainingMs);
  if (pipControls) {
    pipControls.hidden = state.mode === "clock";
  }
  if (pipTimerSettings) {
    pipTimerSettings.hidden = state.mode !== "timer";
  }
  pipWindow.document.querySelectorAll("[data-pip-mode]").forEach((button) => {
    const isActive = button.dataset.pipMode === state.mode;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  if (pipStartButton) {
    const status = state.mode === "stopwatch" ? state.stopwatchStatus : state.timerStatus;
    pipStartButton.textContent = status === "running" ? "일시정지" : status === "paused" ? "재개" : "시작";
  }
  updatePipTimerInputs();
}

async function openPip() {
  if (!("documentPictureInPicture" in window)) {
    try {
      await enterFullscreen();
      setStatus("모바일 브라우저에서 PIP를 지원하지 않아 전체화면으로 실행했습니다.");
    } catch {
      setStatus("현재 브라우저에서는 PIP 및 전체화면 모드를 지원하지 않습니다.");
    }
    return;
  }

  if (pipWindow && !pipWindow.closed) {
    setStatus("PIP 창이 이미 열려 있습니다.");
    updatePip();
    return;
  }

  const size = pipSizes[state.pipSize] || pipSizes.medium;
  pipWindow = await window.documentPictureInPicture.requestWindow(size);
  // PIP 문서는 별도 창이므로 현재 앱 스타일을 복사해서 같은 테마와 큰 숫자 UI를 유지한다.
  pipWindow.document.head.innerHTML = `
    <title>PIP Timer & Clock</title>
    <style>${getCurrentCssText()}</style>
    <link rel="stylesheet" href="${new URL("style.css", window.location.href).href}">
  `;
  pipWindow.document.body.className = `pip-body ${state.theme} ${state.mode}`;
  pipWindow.document.body.innerHTML = `
    <main class="pip-view" aria-live="polite">
      <div class="pip-mode-switch" aria-label="PIP 모드 선택">
        <button class="mode-button" type="button" data-pip-mode="timer">타이머</button>
        <button class="mode-button" type="button" data-pip-mode="stopwatch">스톱워치</button>
        <button class="mode-button" type="button" data-pip-mode="clock">시계</button>
      </div>
      <div class="pip-time"></div>
      <div class="pip-timer-settings" hidden>
        <label>
          <span>시</span>
          <input type="text" inputmode="numeric" pattern="[0-9]*" data-min="0" data-max="99" data-pip-time="hours">
        </label>
        <label>
          <span>분</span>
          <input type="text" inputmode="numeric" pattern="[0-9]*" data-min="0" data-max="59" data-pip-time="minutes">
        </label>
        <label>
          <span>초</span>
          <input type="text" inputmode="numeric" pattern="[0-9]*" data-min="0" data-max="59" data-pip-time="seconds">
        </label>
      </div>
      <div class="pip-controls" hidden>
        <div class="pip-button-row">
          <button class="primary-button" type="button" data-pip-start>시작</button>
          <button type="button" data-pip-reset>초기화</button>
        </div>
      </div>
    </main>
  `;
  pipWindow.document.querySelectorAll("[data-pip-mode]").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.pipMode));
  });
  pipWindow.document.querySelectorAll("[data-pip-time]").forEach((input) => {
    const updateFromPipInputs = () => {
      if (state.timerStatus === "running") return;
      const getValue = (name, max) => {
        const target = pipWindow.document.querySelector(`[data-pip-time="${name}"]`);
        return clampNumber(target.value, 0, max);
      };
      const duration = (
        (getValue("hours", 99) * 3600)
        + (getValue("minutes", 59) * 60)
        + getValue("seconds", 59)
      ) * 1000;
      state.timerStatus = "idle";
      state.initialMs = duration;
      state.remainingMs = duration;
      clearDoneEffects();
      setInputsFromMs(duration);
      localStorage.setItem(STORAGE_KEYS.duration, String(duration));
      setStatus("대기 중");
      render();
    };
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "");
      updateFromPipInputs();
    });
    input.addEventListener("blur", () => {
      input.value = clampNumber(input.value, Number(input.dataset.min), Number(input.dataset.max));
      updateFromPipInputs();
    });
    input.addEventListener("focus", () => window.setTimeout(() => input.select(), 0));
  });
  pipWindow.document.querySelector("[data-pip-start]").addEventListener("click", () => {
    if (state.mode === "stopwatch") {
      state.stopwatchStatus === "running" ? pauseStopwatch() : startStopwatch();
    } else {
      state.timerStatus === "running" ? pauseTimer() : startTimer();
    }
  });
  pipWindow.document.querySelector("[data-pip-reset]").addEventListener("click", () => {
    state.mode === "stopwatch" ? resetStopwatch() : resetTimer();
  });
  pipWindow.addEventListener("pagehide", () => {
    pipWindow = null;
    setStatus(state.mode === "clock" ? "시계 모드" : "PIP 창 닫힘");
  });
  setStatus("PIP 모드 실행 중");
  updatePip();
}

// 외부 음원 없이 Web Audio API로 짧은 비프음 10회를 만든다.
async function playAlarm() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  const context = new AudioContextClass();
  if (context.state === "suspended") {
    await context.resume();
  }

  const now = context.currentTime;
  Array.from({ length: 10 }, (_, index) => index * 0.32).forEach((offset) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(880, now + offset);
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.218, now + offset + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now + offset);
    oscillator.stop(now + offset + 0.24);
  });

  window.setTimeout(() => context.close(), 3650);
}

function bindEvents() {
  elements.timerModeButton.addEventListener("click", () => setMode("timer"));
  elements.stopwatchModeButton.addEventListener("click", () => setMode("stopwatch"));
  elements.clockModeButton.addEventListener("click", () => setMode("clock"));

  [elements.hoursInput, elements.minutesInput, elements.secondsInput].forEach((input) => {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "");
      updateTimerFromInputs();
    });
    input.addEventListener("blur", () => {
      input.value = clampNumber(input.value, Number(input.dataset.min), Number(input.dataset.max));
      updateTimerFromInputs();
    });
    input.addEventListener("focus", () => window.setTimeout(() => input.select(), 0));
  });

  elements.presetButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const ms = Number(button.dataset.preset) * 1000;
      if (state.timerStatus === "running") {
        state.initialMs += ms;
        state.endTime += ms;
        state.remainingMs = Math.max(0, state.endTime - Date.now());
      } else {
        if (state.timerStatus === "done") {
          state.remainingMs = 0;
        }
        state.timerStatus = "idle";
        state.remainingMs += ms;
        state.initialMs = state.remainingMs;
      }

      clearDoneEffects();
      setInputsFromMs(state.remainingMs);
      localStorage.setItem(STORAGE_KEYS.duration, String(state.initialMs));
      setStatus(state.timerStatus === "running" ? "타이머 시간 추가됨" : "대기 중");
      render();
    });
  });

  elements.startPauseButton.addEventListener("click", () => {
    if (state.timerStatus === "running") {
      pauseTimer();
    } else {
      startTimer();
    }
  });

  elements.resetButton.addEventListener("click", resetTimer);
  elements.stopwatchStartPauseButton.addEventListener("click", () => {
    state.stopwatchStatus === "running" ? pauseStopwatch() : startStopwatch();
  });
  elements.stopwatchResetButton.addEventListener("click", resetStopwatch);

  elements.themeToggle.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
    render();
  });

  elements.pipButton.addEventListener("click", () => {
    openPip().catch(() => {
      setStatus("PIP 모드를 열 수 없습니다.");
    });
  });

  elements.fullscreenButton.addEventListener("click", async () => {
    try {
      if (getFullscreenElement() || appFullscreen) {
        await exitFullscreen();
      } else {
        await enterFullscreen();
      }
    } catch {
      setStatus("전체화면 모드를 열 수 없습니다.");
    }
    render();
  });
  elements.fullscreenExitButton.addEventListener("click", () => {
    if (getFullscreenElement() || appFullscreen) {
      exitFullscreen().catch(() => setStatus("전체화면 모드를 종료할 수 없습니다."));
    }
  });
  elements.fullscreenStartPauseButton.addEventListener("click", () => {
    if (state.mode === "stopwatch") {
      state.stopwatchStatus === "running" ? pauseStopwatch() : startStopwatch();
    } else if (state.mode === "timer") {
      state.timerStatus === "running" ? pauseTimer() : startTimer();
    }
  });
  elements.fullscreenResetButton.addEventListener("click", () => {
    if (state.mode === "stopwatch") resetStopwatch();
    if (state.mode === "timer") resetTimer();
  });
  elements.fullscreenModeButtons.forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.fullscreenMode));
  });
  document.addEventListener("fullscreenchange", render);
  document.addEventListener("webkitfullscreenchange", render);

  elements.alarmToggle.addEventListener("click", () => {
    state.alarmEnabled = !state.alarmEnabled;
    localStorage.setItem(STORAGE_KEYS.alarm, String(state.alarmEnabled));
    render();
  });

  elements.alarmPreview.addEventListener("click", () => {
    playAlarm().catch(() => {
      setStatus("브라우저 정책으로 알람 소리가 차단되었습니다. 화면을 한 번 클릭한 뒤 다시 시도해주세요.");
    });
  });

  elements.pipSizeInputs.forEach((input) => {
    input.checked = input.value === state.pipSize;
    input.addEventListener("change", () => {
      state.pipSize = input.value;
      localStorage.setItem(STORAGE_KEYS.size, state.pipSize);
      setStatus("PIP 크기 저장됨");
    });
  });

  document.addEventListener("keydown", (event) => {
    const tagName = document.activeElement?.tagName;
    if (tagName === "INPUT" || tagName === "TEXTAREA") return;

    if (event.code === "Space" && state.mode === "timer") {
      event.preventDefault();
      state.timerStatus === "running" ? pauseTimer() : startTimer();
    }

    if (event.code === "Space" && state.mode === "stopwatch") {
      event.preventDefault();
      state.stopwatchStatus === "running" ? pauseStopwatch() : startStopwatch();
    }

    if (event.key.toLowerCase() === "r") {
      if (state.mode === "timer") resetTimer();
      if (state.mode === "stopwatch") resetStopwatch();
    }
  });
}

function init() {
  setInputsFromMs(state.initialMs);
  bindEvents();
  applyTheme();
  setMode(["timer", "stopwatch", "clock"].includes(state.mode) ? state.mode : "timer");
  startTicker();
}

init();
