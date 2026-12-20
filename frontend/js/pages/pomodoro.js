import { readStoredData, writeStoredData } from "../core/storage.js";
import { startAppPage } from "../core/page-shell.js";
import { ApiError, apiRequest, clearAuthToken } from "../api.js";
import {
  syncPendingStudySessions,
  startServerTimedStudySession,
  updateServerTimedStudySession
} from "../core/study-sessions.js";
import { mountPetAvatar } from "../components/pet-avatar.js";
import { initializeMusicPlayer } from "../components/music-player.js";
import { awardFocusSessionXp, readPetState } from "../core/pet-state.js";

const DEFAULT_SETTINGS = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
  longBreakEvery: 4,
  subject: "Programming",
  preset: "classic",
  autoStartFocus: false,
  autoStartBreaks: false,
  soundEnabled: true,
  soundVolume: 35,
  notificationsEnabled: false
};
const PRESETS = {
  classic: { focus: 25, shortBreak: 5, longBreak: 15, longBreakEvery: 4 },
  deepFocus: { focus: 50, shortBreak: 10, longBreak: 20, longBreakEvery: 3 },
  shortStudy: { focus: 15, shortBreak: 3, longBreak: 10, longBreakEvery: 4 }
};
const MODE_LABELS = {
  focus: "Focus session",
  shortBreak: "Short break",
  longBreak: "Long break"
};
const MODES = Object.keys(MODE_LABELS);
const SUBJECTS = ["Programming", "Mathematics", "English", "Database Systems", "Computer Networks"];

function scopedStorageKey(baseKey, currentUser) {
  const userId = typeof currentUser?.id === "string" ? currentUser.id.trim() : "";
  if (!userId) throw new Error("Pomodoro data requires a signed-in user id.");
  return `${baseKey}:${encodeURIComponent(userId)}`;
}

function createId() {
  if (typeof window.crypto?.randomUUID === "function") return window.crypto.randomUUID();

  const bytes = new Uint8Array(16);
  if (typeof window.crypto?.getRandomValues === "function") {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

function toIsoDate(value, fallback = null) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function boundedInteger(value, minimum, maximum, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? Math.min(maximum, Math.max(minimum, Math.round(parsed)))
    : fallback;
}

function normalizeSettings(value) {
  const stored = value && typeof value === "object" ? value : {};
  const settings = { ...DEFAULT_SETTINGS };
  settings.focus = boundedInteger(stored.focus, 1, 180, DEFAULT_SETTINGS.focus);
  settings.shortBreak = boundedInteger(stored.shortBreak, 1, 60, DEFAULT_SETTINGS.shortBreak);
  settings.longBreak = boundedInteger(stored.longBreak, 1, 90, DEFAULT_SETTINGS.longBreak);
  settings.longBreakEvery = boundedInteger(stored.longBreakEvery, 2, 10, DEFAULT_SETTINGS.longBreakEvery);
  settings.subject = SUBJECTS.includes(stored.subject) ? stored.subject : DEFAULT_SETTINGS.subject;
  settings.preset = ["classic", "deepFocus", "shortStudy"].includes(stored.preset)
    ? stored.preset
    : "custom";
  settings.autoStartFocus = stored.autoStartFocus === true;
  settings.autoStartBreaks = stored.autoStartBreaks === true;
  settings.soundEnabled = stored.soundEnabled !== false;
  settings.soundVolume = boundedInteger(stored.soundVolume, 0, 100, DEFAULT_SETTINGS.soundVolume);
  settings.notificationsEnabled = stored.notificationsEnabled === true;
  return settings;
}

function normalizeSessions(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((session) => session && typeof session.id === "string" && !session.sample)
    .map((session) => {
      const skipped = session.skipped === true;
      const endedAt = toIsoDate(session.endedAt || session.completedAt, new Date().toISOString());
      const elapsedSeconds = boundedInteger(
        session.elapsedSeconds ?? Number(session.minutes) * 60,
        0,
        86400,
        0
      );
      const mode = MODES.includes(session.mode) ? session.mode : "focus";
      return {
        id: session.id,
        mode,
        subject: typeof session.subject === "string" && session.subject.trim()
          ? session.subject.trim()
          : DEFAULT_SETTINGS.subject,
        startedAt: toIsoDate(session.startedAt, endedAt),
        endedAt,
        completedAt: endedAt,
        elapsedSeconds,
        focusedSeconds: boundedInteger(
          session.focusedSeconds ?? (mode === "focus" ? elapsedSeconds : 0),
          0,
          86400,
          0
        ),
        taskId: typeof session.taskId === "string" && session.taskId ? session.taskId : null,
        taskTitle: typeof session.taskTitle === "string" ? session.taskTitle : null,
        focusNotes: typeof session.focusNotes === "string" ? session.focusNotes : null,
        distractionNotes: typeof session.distractionNotes === "string" ? session.distractionNotes : null,
        minutes: Math.floor(elapsedSeconds / 60),
        completed: session.completed === undefined ? !skipped : session.completed === true,
        skipped,
        syncState: session.syncState === "synced" ? "synced" : "pending"
      };
    })
    .slice(-500);
}

function normalizeActiveSession(value, mode) {
  if (!value || typeof value !== "object" || !MODES.includes(value.mode)) return null;
  const startedAt = toIsoDate(value.startedAt);
  if (!startedAt) return null;
  return {
    id: typeof value.id === "string" && value.id ? value.id : createId(),
    mode,
    subject: SUBJECTS.includes(value.subject) ? value.subject : DEFAULT_SETTINGS.subject,
    startedAt,
    elapsedSeconds: boundedInteger(value.elapsedSeconds, 0, 86400, 0),
    focusedSeconds: boundedInteger(value.focusedSeconds, 0, 86400, 0),
    taskId: typeof value.taskId === "string" && value.taskId ? value.taskId : null,
    taskTitle: typeof value.taskTitle === "string" ? value.taskTitle : null,
    taskCategory: typeof value.taskCategory === "string" ? value.taskCategory : null,
    focusNotes: typeof value.focusNotes === "string" ? value.focusNotes : "",
    distractionNotes: typeof value.distractionNotes === "string" ? value.distractionNotes : "",
    serverVerified: value.serverVerified === true,
    segmentStartedAt: Number.isFinite(Number(value.segmentStartedAt))
      ? Number(value.segmentStartedAt)
      : null
  };
}

function normalizeTimer(value, settings) {
  const stored = value && typeof value === "object" ? value : {};
  const mode = MODES.includes(stored.mode) ? stored.mode : "focus";
  let state = ["idle", "running", "paused"].includes(stored.state) ? stored.state : "idle";
  let activeSession = normalizeActiveSession(stored.activeSession, mode);
  const endsAt = stored.endsAt !== null && stored.endsAt !== undefined && Number.isFinite(Number(stored.endsAt))
    ? Number(stored.endsAt)
    : null;
  let remainingSeconds = boundedInteger(stored.remainingSeconds, 0, 180 * 60, settings[mode] * 60);

  if (state === "running" && (!activeSession || endsAt === null)) {
    state = activeSession ? "paused" : "idle";
  }
  if (state === "idle") activeSession = null;
  if (state !== "running" && activeSession) activeSession.segmentStartedAt = null;

  return {
    mode,
    state,
    remainingSeconds,
    endsAt: state === "running" ? endsAt : null,
    activeSession
  };
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function formatElapsed(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes} min` : `${remainder} sec`;
}

async function initializePomodoro(root, currentUser) {
  const page = root.querySelector(".pomodoro-page");
  initializeMusicPlayer(page, currentUser);
  const focusCard = page.querySelector(".focus-card");
  const buddyCard = page.querySelector("[data-study-buddy]");
  const buddyEmpty = page.querySelector("[data-buddy-empty]");
  const buddyStage = page.querySelector("[data-buddy-stage]");
  const buddyName = page.querySelector("[data-buddy-name]");
  const buddyStatus = page.querySelector("[data-buddy-status]");
  let petState = await readPetState(currentUser);
  let buddyAvatar = null;
  if (petState) {
    buddyCard.hidden = false;
    buddyEmpty.hidden = true;
    buddyName.textContent = petState.name;
    buddyAvatar = mountPetAvatar(
      page.querySelector("[data-buddy-avatar]"),
      petState.look,
      petState.name
    );
  } else {
    buddyCard.hidden = true;
    buddyEmpty.hidden = false;
  }

  const keys = {
    settings: scopedStorageKey("pomodoro-settings", currentUser),
    sessions: scopedStorageKey("study-sessions", currentUser),
    timer: scopedStorageKey("pomodoro-timer-state", currentUser)
  };
  const timeDisplay = page.querySelector("[data-timer-display]");
  const modeLabel = page.querySelector("[data-mode-label]");
  const dial = page.querySelector("[data-timer-dial]");
  const status = page.querySelector("[data-timer-status]");
  const startButton = page.querySelector("[data-start]");
  const pauseButton = page.querySelector("[data-pause]");
  const resetButton = page.querySelector("[data-reset]");
  const skipButton = page.querySelector("[data-skip]");
  const settingsForm = page.querySelector("[data-settings-form]");
  const settingsFeedback = page.querySelector("[data-settings-feedback]");
  const sessionsList = page.querySelector("[data-session-list]");
  const emptySessions = page.querySelector("[data-empty-sessions]");
  const sessionSyncStatus = page.querySelector("[data-session-sync-status]");
  const subjectSelect = page.querySelector("[data-subject]");
  const taskSelect = page.querySelector("[data-task-select]");
  const taskSelectStatus = page.querySelector("[data-task-select-status]");
  const focusNotesInput = page.querySelector("[data-focus-notes]");
  const distractionNotesInput = page.querySelector("[data-distraction-notes]");
  const presetSelect = page.querySelector("[data-preset]");
  const cycleCount = page.querySelector("[data-cycle-count]");
  const cycleInterval = page.querySelector("[data-cycle-interval]");
  const soundVolume = page.querySelector("[data-sound-volume]");
  const soundVolumeValue = page.querySelector("[data-sound-volume-value]");
  const notificationFeedback = page.querySelector("[data-notification-feedback]");
  const fullscreenButton = page.querySelector("[data-fullscreen]");

  let settings = normalizeSettings(readStoredData(keys.settings, DEFAULT_SETTINGS));
  let sessions = normalizeSessions(readStoredData(keys.sessions, []));
  let timer = normalizeTimer(readStoredData(keys.timer, null), settings);
  let intervalId = null;
  let sessionSyncPromise = null;
  let completionRetryAt = 0;
  let audioContext = null;
  let buddyHappyUntil = 0;
  let buddyHappyTimeoutId = null;

  function durationFor(mode) {
    return settings[mode] * 60;
  }

  function setBuddyMood(mood, message) {
    if (!buddyAvatar) return;
    buddyStage.dataset.mood = mood;
    buddyStatus.textContent = message;
  }

  function updateBuddyMood() {
    if (!buddyAvatar || Date.now() < buddyHappyUntil) return;

    const mood = timer.mode === "focus"
      ? timer.state === "running"
        ? "studying"
        : timer.state === "paused"
          ? "resting"
          : "ready"
      : timer.mode === "longBreak"
        ? "sleeping"
        : "resting";
    const messages = {
      ready: `${petState.name} is ready to study with you.`,
      studying: `${petState.name} is studying along with you.`,
      resting: `${petState.name} is resting during this break.`,
      sleeping: `${petState.name} is having a cozy nap.`
    };

    if (buddyStage.dataset.mood !== mood || buddyStatus.textContent !== messages[mood]) {
      setBuddyMood(mood, messages[mood]);
    }
  }

  function celebrateBuddy() {
    if (!buddyAvatar) return;
    window.clearTimeout(buddyHappyTimeoutId);
    buddyHappyUntil = Date.now() + 3500;
    setBuddyMood("happy", `${petState.name} is happy you finished a session!`);
    buddyHappyTimeoutId = window.setTimeout(() => {
      buddyHappyUntil = 0;
      updateBuddyMood();
    }, 3500);
  }

  function completedFocusSessions() {
    return sessions.filter((session) => session.mode === "focus" && session.completed && !session.skipped).length;
  }

  function persistSettings() {
    return writeStoredData(keys.settings, settings);
  }

  function persistTimer() {
    const saved = writeStoredData(keys.timer, timer);
    if (!saved) status.textContent = "Could not save your timer state. Keep this page open and try again.";
    return saved;
  }

  function renderNotificationFeedback() {
    if (!("Notification" in window)) {
      notificationFeedback.textContent = "Browser notifications are not supported here.";
    } else if (Notification.permission === "granted" && settings.notificationsEnabled) {
      notificationFeedback.textContent = "Browser notifications are on.";
    } else if (Notification.permission === "denied") {
      notificationFeedback.textContent = "Notifications are blocked in browser settings.";
    } else {
      notificationFeedback.textContent = settings.notificationsEnabled
        ? "Click Enable browser notifications to allow them."
        : "Notifications are off.";
    }
  }

  function renderSettings() {
    for (const key of ["focus", "shortBreak", "longBreak", "longBreakEvery"]) {
      settingsForm.elements.namedItem(key).value = String(settings[key]);
    }
    subjectSelect.value = settings.subject;
    presetSelect.value = settings.preset;
    page.querySelector("[data-auto-start-focus]").checked = settings.autoStartFocus;
    page.querySelector("[data-auto-start-breaks]").checked = settings.autoStartBreaks;
    page.querySelector("[data-sound-enabled]").checked = settings.soundEnabled;
    page.querySelector("[data-notifications-enabled]").checked = settings.notificationsEnabled;
    soundVolume.value = String(settings.soundVolume);
    soundVolumeValue.value = `${settings.soundVolume}%`;
    soundVolumeValue.textContent = `${settings.soundVolume}%`;
    cycleInterval.textContent = String(settings.longBreakEvery);
    renderNotificationFeedback();
  }

  function renderSessions() {
    const visibleSessions = [...sessions].slice(-5).reverse();
    sessionsList.replaceChildren();
    emptySessions.hidden = visibleSessions.length > 0;

    for (const session of visibleSessions) {
      const item = document.createElement("li");
      item.dataset.skipped = String(session.skipped);
      const dot = document.createElement("span");
      const label = document.createElement("span");
      const details = document.createElement("span");
      dot.className = "session-list__dot";
      dot.setAttribute("aria-hidden", "true");
      const taskLabel = session.taskTitle ? ` · ${session.taskTitle}` : "";
      label.textContent = `${session.subject}${taskLabel} · ${MODE_LABELS[session.mode].replace(" session", "")}`;
      details.className = "session-list__duration";
      const result = session.skipped ? "Skipped" : "Completed";
      const time = new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit"
      }).format(new Date(session.endedAt));
      details.textContent = `${result} · ${formatElapsed(session.elapsedSeconds)} · ${time}`;
      item.append(dot, label, details);
      sessionsList.append(item);
    }
    const pendingCount = sessions.filter((session) => session.syncState !== "synced").length;
    sessionSyncStatus.hidden = pendingCount === 0;
    sessionSyncStatus.textContent = pendingCount
      ? `${pendingCount} session${pendingCount === 1 ? " is" : "s are"} saved on this device and will sync when the server is available.`
      : "";
  }

  function render() {
    const total = durationFor(timer.mode);
    const progress = total === 0 ? 0 : (1 - timer.remainingSeconds / total) * 360;
    const formattedTime = formatTime(timer.remainingSeconds);
    timeDisplay.value = formattedTime;
    timeDisplay.textContent = formattedTime;
    modeLabel.textContent = MODE_LABELS[timer.mode];
    updateBuddyMood();
    dial.style.setProperty("--timer-progress", `${Math.max(0, Math.min(360, progress))}deg`);
    dial.setAttribute("aria-label", `${formattedTime} remaining, ${MODE_LABELS[timer.mode]}`);
    startButton.querySelector("[data-start-label]").textContent = timer.state === "running"
      ? "Timer is running"
      : timer.state === "paused"
        ? `Resume ${timer.mode === "focus" ? "focus" : "break"}`
        : `Start ${timer.mode === "focus" ? "focus" : "break"}`;
    startButton.disabled = timer.state === "running";
    pauseButton.disabled = timer.state !== "running";
    skipButton.disabled = false;
    const contextLocked = timer.state === "running" || Boolean(timer.activeSession);
    subjectSelect.disabled = contextLocked;
    taskSelect.disabled = contextLocked;
    focusNotesInput.disabled = contextLocked;
    distractionNotesInput.disabled = contextLocked;
    settingsForm.querySelectorAll("input, select, button[type='submit']").forEach((control) => {
      control.disabled = timer.state === "running";
    });
    for (const button of page.querySelectorAll("[data-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === timer.mode));
      button.disabled = timer.state !== "idle";
    }
    cycleCount.textContent = String(completedFocusSessions() % settings.longBreakEvery);
  }

  function stopInterval() {
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  }

  function updateActiveSession(endTime) {
    const active = timer.activeSession;
    if (!active || active.segmentStartedAt === null) return { elapsed: 0, focused: 0 };
    const elapsed = Math.max(0, Math.floor((endTime - active.segmentStartedAt) / 1000));
    return {
      elapsed,
      focused: timer.mode === "focus" ? elapsed : 0
    };
  }

  function saveActiveSession(completed, skipped, endTime) {
    const active = timer.activeSession;
    if (!active) return { saved: true, isNew: false };
    if (sessions.some((session) => session.id === active.id)) {
      return { saved: true, isNew: false };
    }

    const segment = updateActiveSession(endTime);
    const elapsedSeconds = active.elapsedSeconds + segment.elapsed;
    const focusedSeconds = active.focusedSeconds + segment.focused;
    const endedAt = new Date(endTime).toISOString();
    const session = {
      id: active.id,
      mode: active.mode,
      subject: active.subject,
      startedAt: active.startedAt,
      endedAt,
      completedAt: endedAt,
      elapsedSeconds,
      focusedSeconds,
      taskId: active.taskId,
      taskTitle: active.taskTitle,
      focusNotes: active.focusNotes,
      distractionNotes: active.distractionNotes,
      minutes: Math.floor(elapsedSeconds / 60),
      completed,
      skipped,
      syncState: "pending"
    };
    sessions.push(session);
    if (!writeStoredData(keys.sessions, sessions)) {
      sessions.pop();
      return { saved: false, isNew: false };
    }
    return { saved: true, isNew: true };
  }

  function addServerSkippedSession(serverSession) {
    const mode = serverSession.type === "Focus"
      ? "focus"
      : serverSession.type === "LongBreak" ? "longBreak" : "shortBreak";
    const endedAt = serverSession.endedAt;
    const elapsedSeconds = Math.max(0, Math.floor(
      (new Date(endedAt).getTime() - new Date(serverSession.startedAt).getTime()) / 1000
    ));
    sessions = sessions.filter((session) => session.id !== serverSession.id);
    sessions.push({
      id: serverSession.id, mode, subject: serverSession.subject,
      startedAt: serverSession.startedAt, endedAt, completedAt: endedAt,
      elapsedSeconds, focusedSeconds: 0, taskId: serverSession.taskId,
      taskTitle: serverSession.taskTitle, minutes: Math.floor(elapsedSeconds / 60),
      completed: false, skipped: true, syncState: "synced"
    });
    writeStoredData(keys.sessions, sessions);
  }

  async function syncPendingSessions() {
    if (sessionSyncPromise) return sessionSyncPromise;
    sessionSyncPromise = (async () => {
      try {
        const result = await syncPendingStudySessions(currentUser);
        sessions = normalizeSessions(readStoredData(keys.sessions, []));
        renderSessions();
        if (result.error) {
          if (result.error instanceof ApiError && result.error.status === 401) {
            clearAuthToken();
            window.location.replace("login.html");
            return result;
          }
          sessionSyncStatus.hidden = false;
          sessionSyncStatus.textContent = `${result.pendingCount} session${result.pendingCount === 1 ? " is" : "s are"} saved on this device and will retry.`;
        }
        return result;
      } catch (error) {
        console.error("MELIO could not sync Pomodoro sessions.", error);
        sessionSyncStatus.hidden = false;
        sessionSyncStatus.textContent = "Your sessions are saved on this device. Sync will retry later.";
        return { error };
      } finally {
        sessionSyncPromise = null;
      }
    })();
    return sessionSyncPromise;
  }

  async function loadTasks() {
    taskSelect.disabled = true;
    taskSelectStatus.hidden = false;
    taskSelectStatus.textContent = "Loading your tasks…";
    try {
      const tasks = await apiRequest("/api/tasks");
      if (!Array.isArray(tasks)) throw new Error("The task response was not a list.");

      const options = [new Option("No task linked", "")];
      tasks.forEach((task) => {
        if (!task || typeof task.id !== "string" || typeof task.title !== "string") return;
        const option = new Option(`${task.title} · ${task.category}`, task.id);
        option.dataset.taskTitle = task.title;
        option.dataset.taskCategory = task.category;
        options.push(option);
      });
      taskSelect.replaceChildren(...options);

      if (timer.activeSession?.taskId &&
          !tasks.some((task) => task && task.id === timer.activeSession.taskId)) {
        timer.activeSession.taskId = null;
        timer.activeSession.taskTitle = null;
        timer.activeSession.taskCategory = null;
        persistTimer();
        taskSelectStatus.textContent = "The task linked to your saved timer is no longer available; this session will be unlinked.";
      } else {
        taskSelectStatus.textContent = tasks.length
          ? "Choose one of your tasks to link it to this session."
          : "No tasks yet. You can still study without linking a task.";
      }
      taskSelect.value = timer.activeSession?.taskId || "";
      taskSelectStatus.hidden = false;
    } catch (error) {
      console.error("MELIO could not load tasks for the Pomodoro timer.", error);
      if (error instanceof ApiError && error.status === 401) {
        clearAuthToken();
        window.location.replace("login.html");
        return;
      }
      taskSelectStatus.hidden = false;
      taskSelectStatus.textContent = `Tasks could not be loaded. You can still study without linking one. ${error.message}`;
    } finally {
      taskSelect.disabled = timer.state === "running" || Boolean(timer.activeSession);
    }
  }

  function sendCompletionNotification(mode) {
    if (!settings.notificationsEnabled || !("Notification" in window)) return;
    if (Notification.permission !== "granted") {
      notificationFeedback.textContent = Notification.permission === "denied"
        ? "Notifications are blocked in browser settings."
        : "Click Enable browser notifications to allow them.";
      return;
    }
    try {
      new Notification(`${MODE_LABELS[mode]} complete`, {
        body: mode === "focus" ? "Lovely work. Time for your next small step." : "Your break is over when you are ready."
      });
    } catch (error) {
      console.error("MELIO could not show a Pomodoro notification.", error);
      notificationFeedback.textContent = "The browser could not show a notification.";
    }
  }

  function ensureAudioContext() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return null;
    try {
      if (!audioContext) audioContext = new AudioContextConstructor();
      if (audioContext.state === "suspended") {
        audioContext.resume().catch((error) => {
          console.error("MELIO could not resume the completion sound.", error);
        });
      }
      return audioContext;
    } catch (error) {
      console.error("MELIO could not initialize the completion sound.", error);
      settingsFeedback.textContent = "The timer works, but the completion sound is unavailable.";
      return null;
    }
  }

  function playCompletionSound() {
    if (!settings.soundEnabled || settings.soundVolume === 0) return;
    const context = ensureAudioContext();
    if (!context) {
      settingsFeedback.textContent = "Completion sound is not supported in this browser.";
      return;
    }
    try {
      const gain = context.createGain();
      const now = context.currentTime;
      const volume = settings.soundVolume / 100 * 0.16;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
      gain.connect(context.destination);
      [659.25, 880].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, now + index * 0.12);
        oscillator.connect(gain);
        oscillator.start(now + index * 0.12);
        oscillator.stop(now + 0.9);
      });
    } catch (error) {
      console.error("MELIO could not play the completion sound.", error);
      settingsFeedback.textContent = "The completion sound could not be played.";
    }
  }

  function notifyCompletion(mode) {
    playCompletionSound();
    sendCompletionNotification(mode);
  }

  function updateFullscreenButton() {
    const active = document.fullscreenElement === focusCard;
    fullscreenButton.textContent = active ? "Exit fullscreen" : "Enter fullscreen";
    fullscreenButton.setAttribute("aria-pressed", String(active));
  }

  async function completeTimer() {
    stopInterval();
    const completedMode = timer.mode;
    const completedSessionId = timer.activeSession?.id;
    if (!completedSessionId || !timer.activeSession?.serverVerified) {
      completionRetryAt = Date.now() + 5000;
      status.textContent = "This timer was not started by the server. Reset it and start a new verified session.";
      render();
      return;
    }

    let savedSession;
    try {
      savedSession = await updateServerTimedStudySession(completedSessionId, "complete");
    } catch (error) {
      console.error("MELIO could not complete the server timer.", error);
      completionRetryAt = Date.now() + 5000;
      status.textContent = "Your timer ended, but the server could not verify completion. It will retry.";
      intervalId = window.setInterval(tick, 250);
      render();
      return;
    }
    const endedAt = savedSession.endedAt;
    const activeSegment = updateActiveSession(Date.now());
    const elapsedSeconds = (timer.activeSession?.elapsedSeconds || 0) + activeSegment.elapsed;
    const localSession = {
      id: savedSession.id,
      mode: completedMode,
      subject: savedSession.subject,
      startedAt: savedSession.startedAt,
      endedAt,
      completedAt: endedAt,
      elapsedSeconds,
      focusedSeconds: savedSession.focusedSeconds,
      taskId: savedSession.taskId,
      taskTitle: savedSession.taskTitle,
      focusNotes: timer.activeSession.focusNotes,
      distractionNotes: timer.activeSession.distractionNotes,
      minutes: Math.floor(elapsedSeconds / 60),
      completed: true,
      skipped: false,
      syncState: "synced"
    };
    sessions = sessions.filter((session) => session.id !== completedSessionId);
    sessions.push(localSession);
    writeStoredData(keys.sessions, sessions);
    const saved = { saved: true, isNew: true };

    if (completedMode === "focus" && completedSessionId && petState) {
      await syncPendingSessions();
      let award;
      try {
        award = await awardFocusSessionXp(currentUser, completedSessionId);
      } catch (error) {
        console.error("MELIO could not save the study buddy XP award.", error);
        completionRetryAt = Date.now() + 5000;
        status.textContent = `Your session is saved, but ${petState.name}’s XP could not sync. Retrying shortly.`;
        render();
        window.setTimeout(() => {
          if (timer.state === "running" && timer.endsAt !== null) tick();
        }, 5000);
        return;
      }
      if (award.status === "save-failed") {
        completionRetryAt = Date.now() + 5000;
        status.textContent = `Your session is saved, but ${petState.name}’s XP could not be saved. Retrying shortly.`;
        render();
        window.setTimeout(() => {
          if (timer.state === "running" && timer.endsAt !== null) tick();
        }, 5000);
        return;
      }
      if (award.status === "awarded" || award.status === "already-awarded") {
        petState = award.pet;
      } else if (award.status === "no-pet") {
        petState = null;
        buddyCard.hidden = true;
        buddyEmpty.hidden = false;
        buddyAvatar = null;
      }
    }

    celebrateBuddy();
    timer.state = "idle";
    timer.endsAt = null;
    timer.activeSession = null;
    const focusCount = completedFocusSessions();
    const nextMode = completedMode === "focus"
      ? focusCount > 0 && focusCount % settings.longBreakEvery === 0 ? "longBreak" : "shortBreak"
      : "focus";
    timer.mode = nextMode;
    timer.remainingSeconds = durationFor(nextMode);
    const savedTimer = persistTimer();
    const completionMessage = completedMode === "focus"
      ? nextMode === "longBreak"
        ? "Lovely work. You’ve earned a long break."
        : "Focus session complete. Take a little short break."
      : "Break complete. Ready for another focus session?";
    status.textContent = savedTimer
      ? completionMessage
      : "The session was recorded, but the timer state could not be saved. It will reconcile on your next visit.";
    renderSessions();
    render();
    if (saved.isNew) notifyCompletion(completedMode);
    if (!savedTimer) return;

    const autoStart = completedMode === "focus" ? settings.autoStartBreaks : settings.autoStartFocus;
    if (autoStart) startTimer();
  }

  function tick() {
    if (timer.state !== "running" || timer.endsAt === null) return;
    timer.remainingSeconds = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
    if (timer.remainingSeconds <= 0) {
      if (Date.now() >= completionRetryAt) completeTimer();
      else render();
      return;
    }
    render();
  }

  async function startTimer() {
    if (timer.state === "running") return;
    if (timer.remainingSeconds <= 0) timer.remainingSeconds = durationFor(timer.mode);

    try {
      if (timer.activeSession?.serverVerified) {
        if (timer.state === "paused") {
          await updateServerTimedStudySession(timer.activeSession.id, "resume");
        }
      } else {
        if (timer.activeSession) {
          timer.activeSession = null;
          status.textContent = "An older local timer cannot earn verified progress. Starting a new server timer.";
        }
        const session = {
          id: createId(),
          mode: timer.mode,
          subject: settings.subject,
          taskId: taskSelect.value || null,
          focusNotes: focusNotesInput.value.trim(),
          distractionNotes: distractionNotesInput.value.trim()
        };
        const started = await startServerTimedStudySession(session);
        timer.activeSession = {
          ...session,
          startedAt: started.startedAt,
          elapsedSeconds: 0,
          focusedSeconds: 0,
          taskTitle: taskSelect.selectedOptions[0]?.dataset.taskTitle || null,
          taskCategory: taskSelect.selectedOptions[0]?.dataset.taskCategory || null,
          focusNotes: focusNotesInput.value.trim(),
          distractionNotes: distractionNotesInput.value.trim(),
          segmentStartedAt: null,
          serverVerified: true
        };
      }
    } catch (error) {
      console.error("MELIO could not start the server timer.", error);
      status.textContent = "A secure study timer needs a connection to MELIO. Reconnect and try again.";
      render();
      return;
    }

    timer.activeSession.segmentStartedAt = Date.now();
    timer.endsAt = Date.now() + timer.remainingSeconds * 1000;
    timer.state = "running";
    status.textContent = `${MODE_LABELS[timer.mode]} in progress. One small step at a time.`;
    ensureAudioContext();
    stopInterval();
    persistTimer();
    intervalId = window.setInterval(tick, 250);
    render();
  }
  async function pauseTimer() {
    if (timer.state !== "running" || timer.endsAt === null) return;
    if (timer.endsAt <= Date.now()) {
      await completeTimer();
      return;
    }
    try {
      await updateServerTimedStudySession(timer.activeSession.id, "pause");
    } catch (error) {
      console.error("MELIO could not pause the server timer.", error);
      status.textContent = "The server could not confirm the pause. Your timer is still running.";
      return;
    }
    const now = Date.now();
    const segment = updateActiveSession(now);
    if (timer.activeSession) {
      timer.activeSession.elapsedSeconds += segment.elapsed;
      timer.activeSession.focusedSeconds += segment.focused;
      timer.activeSession.segmentStartedAt = null;
    }
    timer.remainingSeconds = Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
    timer.state = "paused";
    timer.endsAt = null;
    stopInterval();
    status.textContent = "Paused. Your place is saved.";
    persistTimer();
    render();
  }
  async function resetTimer() {
    if (timer.state === "running" && timer.endsAt !== null && timer.endsAt <= Date.now()) {
      await completeTimer();
      return;
    }
    if (timer.activeSession?.serverVerified) {
      try {
        const skipped = await updateServerTimedStudySession(timer.activeSession.id, "skip");
        addServerSkippedSession(skipped);
      } catch (error) {
        console.error("MELIO could not reset the server timer.", error);
        status.textContent = "The server could not save this skipped session. Your timer has been kept.";
        return;
      }
    }
    stopInterval();
    timer.state = "idle";
    timer.endsAt = null;
    timer.activeSession = null;
    timer.remainingSeconds = durationFor(timer.mode);
    status.textContent = "Timer reset. Ready when you are.";
    persistTimer();
    renderSessions();
    render();
  }
  async function skipTimer() {
    if (timer.state === "running" && timer.endsAt !== null && timer.endsAt <= Date.now()) {
      await completeTimer();
      return;
    }
    if (timer.activeSession?.serverVerified) {
      try {
        const skipped = await updateServerTimedStudySession(timer.activeSession.id, "skip");
        addServerSkippedSession(skipped);
      } catch (error) {
        console.error("MELIO could not skip the server timer.", error);
        status.textContent = "The server could not save this skipped session. Your timer has been kept.";
        return;
      }
    }
    stopInterval();
    const skippedMode = timer.mode;
    timer.mode = skippedMode === "focus" ? "shortBreak" : "focus";
    timer.state = "idle";
    timer.endsAt = null;
    timer.activeSession = null;
    timer.remainingSeconds = durationFor(timer.mode);
    status.textContent = `${MODE_LABELS[skippedMode]} skipped. ${MODE_LABELS[timer.mode]} selected.`;
    persistTimer();
    renderSessions();
    render();
  }
  function selectPreset(presetName) {
    if (!PRESETS[presetName]) return;
    settings = normalizeSettings({ ...settings, ...PRESETS[presetName], preset: presetName });
    renderSettings();
    if (timer.state === "idle" && !timer.activeSession) {
      timer.remainingSeconds = durationFor(timer.mode);
      persistTimer();
    }
    const saved = persistSettings();
    settingsFeedback.textContent = saved ? "Preset saved. Adjust the minutes any time." : "Could not save this preset.";
    render();
  }

  settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!settingsForm.reportValidity()) return;

    const formData = new FormData(settingsForm);
    settings = normalizeSettings({
      ...settings,
      focus: formData.get("focus"),
      shortBreak: formData.get("shortBreak"),
      longBreak: formData.get("longBreak"),
      longBreakEvery: formData.get("longBreakEvery"),
      autoStartFocus: page.querySelector("[data-auto-start-focus]").checked,
      autoStartBreaks: page.querySelector("[data-auto-start-breaks]").checked,
      preset: presetSelect.value
    });
    if (timer.state === "idle" && !timer.activeSession) {
      timer.remainingSeconds = durationFor(timer.mode);
      persistTimer();
    }
    const saved = persistSettings();
    renderSettings();
    render();
    settingsFeedback.textContent = saved ? "Your timer rhythm is saved." : "Could not save your timer settings.";
  });

  presetSelect.addEventListener("change", () => {
    if (presetSelect.value !== "custom") selectPreset(presetSelect.value);
  });

  settingsForm.querySelectorAll("input[name='focus'], input[name='shortBreak'], input[name='longBreak'], input[name='longBreakEvery']")
    .forEach((input) => {
      input.addEventListener("input", () => {
        presetSelect.value = "custom";
      });
    });

  subjectSelect.addEventListener("change", () => {
    settings.subject = subjectSelect.value;
    if (!persistSettings()) {
      status.textContent = "Could not save your subject preference.";
      return;
    }
    status.textContent = `${settings.subject} is ready for your next session.`;
  });

  taskSelect.addEventListener("change", () => {
    const selectedTask = taskSelect.selectedOptions[0];
    taskSelectStatus.textContent = selectedTask?.value
      ? `${selectedTask.dataset.taskTitle} is linked to your next session.`
      : "No task will be linked to your next session.";
    taskSelectStatus.hidden = false;
  });

  for (const selector of ["[data-auto-start-focus]", "[data-auto-start-breaks]", "[data-sound-enabled]", "[data-notifications-enabled]"]) {
    page.querySelector(selector).addEventListener("change", (event) => {
      const field = {
        "[data-auto-start-focus]": "autoStartFocus",
        "[data-auto-start-breaks]": "autoStartBreaks",
        "[data-sound-enabled]": "soundEnabled",
        "[data-notifications-enabled]": "notificationsEnabled"
      }[selector];
      settings[field] = event.currentTarget.checked;
      const saved = persistSettings();
      if (!saved) settingsFeedback.textContent = "Could not save this preference.";
      if (field === "notificationsEnabled") renderNotificationFeedback();
    });
  }

  soundVolume.addEventListener("input", () => {
    settings.soundVolume = boundedInteger(soundVolume.value, 0, 100, DEFAULT_SETTINGS.soundVolume);
    soundVolumeValue.value = `${settings.soundVolume}%`;
    soundVolumeValue.textContent = `${settings.soundVolume}%`;
    if (!persistSettings()) settingsFeedback.textContent = "Could not save the sound volume.";
  });

  page.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      if (timer.state !== "idle" || timer.activeSession) {
        status.textContent = "Reset or skip the current session before changing modes.";
        return;
      }
      timer.mode = button.dataset.mode;
      timer.remainingSeconds = durationFor(timer.mode);
      status.textContent = `${MODE_LABELS[timer.mode]} selected.`;
      persistTimer();
      render();
    });
  });

  startButton.addEventListener("click", startTimer);
  pauseButton.addEventListener("click", pauseTimer);
  resetButton.addEventListener("click", resetTimer);
  skipButton.addEventListener("click", skipTimer);

  page.querySelector("[data-request-notifications]").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      notificationFeedback.textContent = "Browser notifications are not supported here.";
      return;
    }
    if (Notification.permission === "granted") {
      settings.notificationsEnabled = true;
      page.querySelector("[data-notifications-enabled]").checked = true;
      const saved = persistSettings();
      renderNotificationFeedback();
      if (!saved) notificationFeedback.textContent = "Could not save your notification preference.";
      return;
    }
    if (Notification.permission === "denied") {
      notificationFeedback.textContent = "Notifications are blocked in browser settings.";
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        settings.notificationsEnabled = true;
        page.querySelector("[data-notifications-enabled]").checked = true;
        const saved = persistSettings();
        notificationFeedback.textContent = saved
          ? "Browser notifications are on."
          : "Permission was granted, but the preference could not be saved.";
      } else {
        notificationFeedback.textContent = "Notifications were not allowed. The timer will still work.";
      }
    } catch (error) {
      console.error("MELIO could not request notification permission.", error);
      notificationFeedback.textContent = "Could not request notification permission.";
    }
  });

  fullscreenButton.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement === focusCard) await document.exitFullscreen();
      else await focusCard.requestFullscreen();
    } catch (error) {
      console.error("MELIO could not change Pomodoro fullscreen mode.", error);
      status.textContent = "Fullscreen is not available in this browser.";
    }
  });
  document.addEventListener("fullscreenchange", updateFullscreenButton);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });

  renderSettings();
  focusNotesInput.value = timer.activeSession?.focusNotes || "";
  distractionNotesInput.value = timer.activeSession?.distractionNotes || "";
  taskSelect.value = timer.activeSession?.taskId || "";
  renderSessions();
  render();
  void loadTasks();
  void syncPendingSessions();
  window.setInterval(syncPendingSessions, 30000);
  window.addEventListener("online", syncPendingSessions);
  if (timer.state === "paused") status.textContent = "Paused. Your place is saved.";
  if (timer.state === "running") {
    status.textContent = `${MODE_LABELS[timer.mode]} in progress. One small step at a time.`;
  }
  if (timer.state === "running") {
    tick();
    if (timer.state === "running" && intervalId === null) intervalId = window.setInterval(tick, 250);
  }
  updateFullscreenButton();
}

startAppPage({
  templateId: "pomodoro-template",
  activePage: "pomodoro",
  pageName: "Pomodoro",
  initialize: initializePomodoro
});
