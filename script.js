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
  alarmEnabled: localStorage.getItem(STORAGE_KEYS.alarm) !== "false"
};

let tickId = null;
let pipWindow = null;

const elements = {
  body: document.body,
  timeDisplay: document.querySelector("#timeDisplay"),
  statusText: document.querySelector("#statusText"),
  timerControls: document.querySelector("#timerControls"),
  timerModeButton: document.querySelector("#timerModeButton"),
  clockModeButton: document.querySelector("#clockModeButton"),
  hoursInput: document.querySelector("#hoursInput"),
  minutesInput: document.querySelector("#minutesInput"),
  secondsInput: document.querySelector("#secondsInput"),
  startPauseButton: document.querySelector("#startPauseButton"),
  resetButton: document.querySelector("#resetButton"),
  themeToggle: document.querySelector("#themeToggle"),
  pipButton: document.querySelector("#pipButton"),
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
}

function setStatus(message) {
  elements.statusText.textContent = `상태: ${message}`;
  updatePip();
}

function clearDoneEffects() {
  elements.body.classList.remove("done");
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
  elements.timerControls.hidden = !isTimer;
  elements.timerModeButton.classList.toggle("active", isTimer);
  elements.clockModeButton.classList.toggle("active", !isTimer);
  elements.timerModeButton.setAttribute("aria-pressed", String(isTimer));
  elements.clockModeButton.setAttribute("aria-pressed", String(!isTimer));

  if (!isTimer) {
    setStatus("시계 모드");
  } else if (state.timerStatus === "idle") {
    setStatus("대기 중");
  }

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
  void elements.body.offsetWidth;
  elements.body.classList.add("done");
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

  elements.alarmToggle.textContent = state.alarmEnabled ? "알람 켜짐" : "알람 꺼짐";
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

function updatePip() {
  if (!pipWindow || pipWindow.closed) return;
  const pipTime = pipWindow.document.querySelector(".pip-time");
  const pipControls = pipWindow.document.querySelector(".pip-controls");
  const pipStartButton = pipWindow.document.querySelector("[data-pip-start]");
  if (!pipTime) return;
  pipWindow.document.body.classList.toggle("clock", state.mode === "clock");
  pipWindow.document.body.classList.toggle("timer", state.mode === "timer");
  pipTime.textContent = state.mode === "clock" ? formatClock() : formatMs(state.remainingMs);
  if (pipControls) {
    pipControls.hidden = state.mode !== "timer";
  }
  if (pipStartButton) {
    pipStartButton.textContent = state.timerStatus === "running"
      ? "일시정지"
      : state.timerStatus === "paused"
        ? "재개"
        : "시작";
  }
}

async function openPip() {
  if (!("documentPictureInPicture" in window)) {
    setStatus("현재 브라우저에서는 PIP 모드를 지원하지 않습니다. Chrome 최신 버전 사용을 권장합니다.");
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
      <div class="pip-time"></div>
      <div class="pip-controls" hidden>
        <button class="primary-button" type="button" data-pip-start>시작</button>
        <button type="button" data-pip-reset>초기화</button>
      </div>
    </main>
  `;
  pipWindow.document.querySelector("[data-pip-start]").addEventListener("click", () => {
    state.timerStatus === "running" ? pauseTimer() : startTimer();
  });
  pipWindow.document.querySelector("[data-pip-reset]").addEventListener("click", resetTimer);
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
  elements.clockModeButton.addEventListener("click", () => setMode("clock"));

  [elements.hoursInput, elements.minutesInput, elements.secondsInput].forEach((input) => {
    input.addEventListener("change", () => {
      input.value = clampNumber(input.value, Number(input.min), Number(input.max));
      updateTimerFromInputs();
    });
    input.addEventListener("input", updateTimerFromInputs);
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

    if (event.key.toLowerCase() === "r" && state.mode === "timer") {
      resetTimer();
    }
  });
}

function init() {
  setInputsFromMs(state.initialMs);
  bindEvents();
  applyTheme();
  setMode(state.mode === "clock" ? "clock" : "timer");
  startTicker();
}

init();
