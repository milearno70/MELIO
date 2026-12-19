import { ApiError, clearAuthToken } from "../api.js";
import { startAppPage } from "../core/page-shell.js";
import {
  fetchStudySessions,
  fetchStudySummary,
  syncPendingStudySessions,
  updateDailyStudyGoal
} from "../core/study-sessions.js";

const SUBJECT_COLORS = ["#bfe9d2", "#c5e5f4", "#f7c5d8", "#ded3f4", "#ffddc6", "#fff0b5"];

function formatDuration(seconds) {
  const totalMinutes = Math.floor(Math.max(0, seconds) / 60);
  if (totalMinutes < 1) return `${Math.max(0, Math.floor(seconds))} sec`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
}

function isFocusSession(session) {
  return session.type === "Focus" || session.mode === "focus";
}

function getSessionDate(session) {
  return new Date(session.startedAt).toISOString().slice(0, 10);
}

function initializeTracking(root, currentUser) {
  const page = root.querySelector(".tracking-page");
  const chart = page.querySelector("[data-activity-chart]");
  const subjectList = page.querySelector("[data-subject-list]");
  const sessionList = page.querySelector("[data-session-list]");
  const subjectFilter = page.querySelector("[data-subject-filter]");
  const goalForm = page.querySelector("[data-goal-form]");
  const goalInput = goalForm.elements.namedItem("dailyGoal");
  const goalFeedback = page.querySelector("[data-goal-feedback]");
  const status = page.querySelector("[data-tracking-status]");
  const errorContainer = page.querySelector("[data-tracking-error]");
  const errorMessage = page.querySelector("[data-tracking-error-message]");
  const retryButton = page.querySelector("[data-tracking-retry]");
  const syncStatus = page.querySelector("[data-tracking-sync-status]");
  let sessions = [];
  let dailyGoal = null;
  let period = 7;

  function getRange() {
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    return {
      from: new Date(todayUtc - (period - 1) * 24 * 60 * 60 * 1000),
      to: new Date(todayUtc + 24 * 60 * 60 * 1000)
    };
  }

  function getRangeSessions() {
    const { from, to } = getRange();
    return sessions.filter((session) => {
      const sessionTime = new Date(session.startedAt).getTime();
      const matchesRange = sessionTime >= from.getTime() && sessionTime < to.getTime();
      const matchesSubject = subjectFilter.value === "all" || session.subject === subjectFilter.value;
      return matchesRange && matchesSubject;
    });
  }

  function makeDayBuckets(rangeSessions) {
    const { from } = getRange();
    const count = period;
    const buckets = Array.from({ length: count }, (_, index) => {
      const date = new Date(from.getTime() + index * 24 * 60 * 60 * 1000);
      return { key: date.toISOString().slice(0, 10), date, seconds: 0 };
    });
    const byDate = new Map(buckets.map((bucket) => [bucket.key, bucket]));
    rangeSessions.filter(isFocusSession).forEach((session) => {
      const bucket = byDate.get(getSessionDate(session));
      if (bucket) bucket.seconds += Number(session.focusedSeconds) || 0;
    });
    return buckets;
  }

  function renderChart(rangeSessions) {
    const buckets = makeDayBuckets(rangeSessions);
    const maxSeconds = Math.max(1, ...buckets.map((bucket) => bucket.seconds));
    const items = buckets.map((bucket) => {
      const item = document.createElement("li");
      item.className = "activity-day";
      const value = document.createElement("span");
      value.className = "activity-day__value";
      value.textContent = bucket.seconds ? formatDuration(bucket.seconds) : "–";
      const bar = document.createElement("span");
      bar.className = "activity-day__bar";
      bar.dataset.active = String(bucket.seconds > 0);
      bar.setAttribute("role", "img");
      const barFill = document.createElement("span");
      barFill.style.height = bucket.seconds ? `${Math.max(5, bucket.seconds / maxSeconds * 100)}%` : "0";
      bar.append(barFill);
      const label = document.createElement("time");
      label.className = "activity-day__label";
      label.dateTime = bucket.key;
      label.textContent = period === 7
        ? new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" }).format(bucket.date)
        : new Intl.DateTimeFormat(undefined, { month: "numeric", day: "numeric", timeZone: "UTC" }).format(bucket.date);
      item.setAttribute("aria-label", `${bucket.key}: ${formatDuration(bucket.seconds)} focused`);
      bar.setAttribute("aria-label", `${formatDuration(bucket.seconds)} focused`);
      item.append(value, bar, label);
      return item;
    });
    chart.style.setProperty("--day-count", String(period));
    chart.replaceChildren(...items);
    page.querySelector("[data-chart-empty]").hidden = rangeSessions.some(
      (session) => isFocusSession(session) && Number(session.focusedSeconds) > 0
    );
  }

  function renderSubjects(rangeSessions) {
    const totals = new Map();
    rangeSessions.filter(isFocusSession).forEach((session) => {
      const subject = typeof session.subject === "string" && session.subject.trim()
        ? session.subject.trim()
        : "Independent study";
      totals.set(subject, (totals.get(subject) || 0) + (Number(session.focusedSeconds) || 0));
    });
    const entries = [...totals.entries()]
      .filter(([, seconds]) => seconds > 0)
      .sort((first, second) => second[1] - first[1]);
    const maxSeconds = Math.max(1, ...entries.map(([, seconds]) => seconds));
    const items = entries.map(([subject, seconds], index) => {
      const item = document.createElement("li");
      item.className = "subject-item";
      const name = document.createElement("span");
      name.className = "subject-item__name";
      name.textContent = subject;
      const time = document.createElement("span");
      time.className = "subject-item__time";
      time.textContent = formatDuration(seconds);
      const track = document.createElement("div");
      track.className = "subject-item__track";
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", `${subject} study time`);
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", String(maxSeconds));
      track.setAttribute("aria-valuenow", String(seconds));
      const fill = document.createElement("span");
      fill.style.setProperty("--subject-progress", `${seconds / maxSeconds * 100}%`);
      fill.style.setProperty("--subject-color", SUBJECT_COLORS[index % SUBJECT_COLORS.length]);
      track.append(fill);
      item.append(name, time, track);
      return item;
    });
    subjectList.replaceChildren(...items);
    page.querySelector("[data-subject-empty]").hidden = entries.length > 0;
  }

  function renderSessions(rangeSessions) {
    const sortedSessions = [...rangeSessions].sort(
      (first, second) => new Date(second.endedAt) - new Date(first.endedAt)
    );
    const items = sortedSessions.map((session) => {
      const item = document.createElement("li");
      item.className = "tracking-session";
      const subject = document.createElement("span");
      subject.className = "tracking-session__subject";
      const taskLabel = session.taskTitle ? ` · ${session.taskTitle}` : "";
      const modeLabel = session.type === "ShortBreak"
        ? "Short break"
        : session.type === "LongBreak"
          ? "Long break"
          : "Focus";
      subject.textContent = `${session.subject || "Independent study"}${taskLabel} · ${modeLabel}${session.skipped ? " · Skipped" : ""}`;
      const date = document.createElement("time");
      date.className = "tracking-session__date";
      date.dateTime = session.endedAt;
      date.textContent = new Intl.DateTimeFormat(undefined, {
        month: "numeric",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
      }).format(new Date(session.endedAt));
      const duration = document.createElement("span");
      duration.className = "tracking-session__duration";
      duration.textContent = formatDuration(Number(session.focusedSeconds) || 0);
      item.append(subject, date, duration);
      return item;
    });
    sessionList.replaceChildren(...items);
    page.querySelector("[data-session-empty]").hidden = sortedSessions.length > 0;
  }

  function render() {
    const rangeSessions = getRangeSessions();
    const focusSessions = rangeSessions.filter(isFocusSession);
    const totalSeconds = focusSessions.reduce(
      (total, session) => total + (Number(session.focusedSeconds) || 0),
      0
    );
    const activeDays = new Set(
      focusSessions
        .filter((session) => Number(session.focusedSeconds) > 0)
        .map(getSessionDate)
    ).size;
    page.querySelector("[data-total-time]").textContent = formatDuration(totalSeconds);
    page.querySelector("[data-session-total]").textContent = String(
      focusSessions.filter((session) => session.completed && !session.skipped).length
    );
    page.querySelector("[data-active-days]").textContent = String(activeDays);
    if (dailyGoal !== null) goalInput.value = String(dailyGoal);
    renderChart(rangeSessions);
    renderSubjects(rangeSessions);
    renderSessions(rangeSessions);
  }

  function showError(error, action) {
    console.error(`MELIO could not ${action} study tracking data.`, error);
    if (error instanceof ApiError && error.status === 401) {
      clearAuthToken();
      window.location.replace("login.html");
      return;
    }
    errorMessage.textContent = `Could not ${action} your study data. ${error.message}`;
    errorContainer.hidden = false;
  }

  function refreshSubjectOptions() {
    const selected = subjectFilter.value;
    const subjects = [...new Set(sessions.map((session) => session.subject).filter(Boolean))]
      .sort((first, second) => first.localeCompare(second));
    subjectFilter.replaceChildren(new Option("All subjects", "all"));
    subjects.forEach((subject) => subjectFilter.add(new Option(subject, subject)));
    subjectFilter.value = subjects.includes(selected) ? selected : "all";
  }

  async function loadData() {
    status.hidden = false;
    status.textContent = "Loading your study sessions…";
    errorContainer.hidden = true;
    retryButton.disabled = true;
    goalInput.disabled = true;
    page.setAttribute("aria-busy", "true");
    const { from, to } = getRange();

    try {
      const syncResult = await syncPendingStudySessions(currentUser);
      syncStatus.hidden = !syncResult.error;
      syncStatus.textContent = syncResult.error
        ? `${syncResult.pendingCount} session${syncResult.pendingCount === 1 ? " is" : "s are"} saved on this device and will retry when the API is available.`
        : "";

      const [sessionResult, summaryResult] = await Promise.allSettled([
        fetchStudySessions(currentUser, { from, to, limit: 1000 }),
        fetchStudySummary(period)
      ]);

      if (sessionResult.status === "rejected") throw sessionResult.reason;
      sessions = sessionResult.value;
      if (summaryResult.status === "fulfilled") {
        dailyGoal = summaryResult.value.dailyGoalMinutes;
        goalInput.disabled = false;
      } else {
        showError(summaryResult.reason, "load your daily goal");
      }

      refreshSubjectOptions();
      render();
      status.hidden = true;
      if (summaryResult.status === "rejected") {
        errorContainer.hidden = false;
      }
    } catch (error) {
      showError(error, "load");
      status.hidden = true;
    } finally {
      retryButton.disabled = false;
      page.setAttribute("aria-busy", "false");
    }
  }

  page.querySelectorAll("[data-period]").forEach((button) => {
    button.addEventListener("click", () => {
      period = Number(button.dataset.period);
      page.querySelectorAll("[data-period]").forEach((periodButton) => {
        periodButton.setAttribute("aria-pressed", String(periodButton === button));
      });
      void loadData();
    });
  });

  subjectFilter.addEventListener("change", render);
  retryButton.addEventListener("click", () => void loadData());
  goalForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!goalForm.reportValidity() || goalInput.disabled) return;

    const requestedGoal = Math.min(720, Math.max(5, Math.round(Number(goalInput.value) / 5) * 5));
    const saveButton = goalForm.querySelector("[type='submit']");
    saveButton.disabled = true;
    goalInput.disabled = true;
    goalFeedback.textContent = "Saving your daily goal…";
    try {
      const result = await updateDailyStudyGoal(requestedGoal);
      dailyGoal = result.dailyGoalMinutes;
      goalInput.value = String(dailyGoal);
      goalFeedback.textContent = "Daily study goal saved to your account.";
    } catch (error) {
      showError(error, "save");
      goalFeedback.textContent = "Could not save your goal. Please try again.";
    } finally {
      goalInput.disabled = dailyGoal === null;
      saveButton.disabled = false;
    }
  });

  void loadData();
}

startAppPage({
  templateId: "tracking-template",
  activePage: "tracking",
  pageName: "Study Tracking",
  initialize: initializeTracking
});
