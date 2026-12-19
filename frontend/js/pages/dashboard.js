import { icon } from "../components/icons.js";
import { mountPetAvatar } from "../components/pet-avatar.js";
import { ApiError, apiRequest, clearAuthToken } from "../api.js";
import { deferPetAdoption, hasDeferredPetAdoption, readPetState } from "../core/pet-state.js";
import {
  fetchStudySessions,
  fetchStudySummary,
  syncPendingStudySessions
} from "../core/study-sessions.js";

const STUDY_SUBJECT_COLORS = ["#91d3ae", "#f29db9", "#89c9e2", "#b8a4e8", "#f1c74a", "#ffddc6"];

function formatStudyDuration(seconds) {
  const totalSeconds = Math.floor(Math.max(0, seconds));
  if (totalSeconds > 0 && totalSeconds < 60) return `${totalSeconds} sec`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
}

function isFocusSession(session) {
  return session.type === "Focus" || session.mode === "focus";
}

async function initializePetBuddy(root, currentUser) {
  const card = root.querySelector(".dashboard-card--buddy");
  if (!card) return;

  const invite = card.querySelector("[data-buddy-invite]");
  const deferred = card.querySelector("[data-buddy-deferred]");
  const adopted = card.querySelector("[data-buddy-adopted]");
  const visitLink = card.querySelector("[data-buddy-visit]");
  const error = card.querySelector("[data-buddy-error]");

  function showState(state) {
    invite.hidden = state !== "invite";
    deferred.hidden = state !== "deferred";
    adopted.hidden = state !== "adopted";
    visitLink.hidden = state !== "adopted";
  }

  card.querySelectorAll("[data-buddy-adopt]").forEach((button) => {
    button.addEventListener("click", () => {
      window.location.assign("pet.html?mode=create");
    });
  });

  card.querySelector("[data-buddy-later]").addEventListener("click", async () => {
    try { await deferPetAdoption(currentUser); } catch (error) {
      console.error("MELIO could not save the pet adoption preference.", error);
      error.textContent = "We couldn’t save your choice. Please try again.";
      error.hidden = false;
      return;
    }
    showState("deferred");
  });

  let pet;
  let deferredChoice = false;
  try {
    [pet, deferredChoice] = await Promise.all([readPetState(currentUser), hasDeferredPetAdoption(currentUser)]);
  } catch (error) {
    console.error("MELIO could not load the study buddy.", error);
    showState("invite");
    error.textContent = "Your study buddy could not be loaded. Refresh to retry.";
    error.hidden = false;
    return;
  }
  if (!pet) {
    showState(deferredChoice ? "deferred" : "invite");
    return;
  }

  showState("adopted");
  card.querySelector("[data-buddy-name]").textContent = pet.name;
  card.querySelector("[data-buddy-level]").textContent = `Level ${pet.level}`;
  card.querySelector("[data-buddy-happiness-value]").textContent = `${pet.happiness}/100`;
  card.querySelector("[data-buddy-energy-value]").textContent = `${pet.energy}/100`;
  card.querySelector("[data-buddy-xp-label]").textContent = `XP to level ${pet.level + 1}`;
  card.querySelector("[data-buddy-xp-value]").textContent = `${pet.xp}/100`;

  [
    ["[data-buddy-happiness]", pet.happiness, `${pet.name} happiness`],
    ["[data-buddy-energy]", pet.energy, `${pet.name} energy`],
    ["[data-buddy-xp]", pet.xp, `${pet.name} experience`]
  ].forEach(([selector, value, label]) => {
    const meter = card.querySelector(selector);
    meter.setAttribute("aria-label", label);
    meter.setAttribute("aria-valuenow", String(value));
    meter.querySelector("span").style.setProperty("--progress", `${value}%`);
  });

  mountPetAvatar(card.querySelector("[data-buddy-avatar]"), pet.look, pet.name);
}

export async function initializeDashboard(root, currentUser) {
  const greeting = root.querySelector("#dashboard-title");
  greeting.textContent = `Haii, ${currentUser.name}!`;

  await initializePetBuddy(root, currentUser);
  initializeStudySummary(root, currentUser);

  root.querySelectorAll("[data-dashboard-icon]").forEach((element) => {
    element.innerHTML = icon(element.dataset.dashboardIcon);
  });

  const mobileCloseLinks = root.querySelectorAll(".sidebar__link");
  mobileCloseLinks.forEach((link) => {
    link.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 680px)").matches) {
        root.dispatchEvent(new CustomEvent("melio:close-navigation"));
      }
    });
  });

  const taskForm = root.querySelector("[data-task-form]");
  const taskList = root.querySelector("[data-task-list]");
  const loadingMessage = root.querySelector("[data-task-loading]");
  const emptyMessage = root.querySelector("[data-task-empty]");
  const errorMessage = root.querySelector("[data-task-error]");
  const errorText = root.querySelector("[data-task-error-message]");
  const retryButton = root.querySelector("[data-task-retry]");
  const taskProgress = root.querySelector("[data-task-progress]");
  const submitButton = taskForm.querySelector("[type='submit']");
  let tasks = [];

  function renderTasks() {
    taskList.replaceChildren();
    emptyMessage.hidden = tasks.length > 0;
    taskProgress.textContent = `${tasks.filter((task) => task.isCompleted).length}/${tasks.length}`;

    for (const task of tasks) {
      const row = document.createElement("li");
      row.className = "task-row";
      row.dataset.completed = String(task.isCompleted);

      const completeButton = document.createElement("button");
      completeButton.className = "task-row__check";
      completeButton.type = "button";
      completeButton.textContent = task.isCompleted ? "✓" : "";
      completeButton.setAttribute("aria-label", task.isCompleted
        ? `Mark ${task.title} incomplete`
        : `Complete ${task.title}`);
      completeButton.setAttribute("aria-pressed", String(task.isCompleted));
      completeButton.addEventListener("click", () => updateTask(task, completeButton));

      const title = document.createElement("span");
      title.className = "task-row__title";
      title.textContent = task.title;

      const category = document.createElement("span");
      category.className = "tag";
      category.textContent = task.category;
      category.dataset.category = task.category;

      const deleteButton = document.createElement("button");
      deleteButton.className = "task-row__delete";
      deleteButton.type = "button";
      deleteButton.textContent = "×";
      deleteButton.setAttribute("aria-label", `Delete ${task.title}`);
      deleteButton.addEventListener("click", () => deleteTask(task, deleteButton));

      row.append(completeButton, title, category, deleteButton);
      taskList.append(row);
    }
  }

  function showError(error, action) {
    console.error(`MELIO could not ${action} dashboard tasks.`, error);
    if (error instanceof ApiError && error.status === 401) {
      clearAuthToken();
      window.location.replace("login.html");
      return;
    }
    errorText.textContent = `Could not ${action} tasks. ${error.message}`;
    errorMessage.hidden = false;
  }

  async function loadTasks() {
    loadingMessage.textContent = "Loading your tasks…";
    loadingMessage.hidden = false;
    errorMessage.hidden = true;
    emptyMessage.hidden = true;
    taskList.setAttribute("aria-busy", "true");
    submitButton.disabled = true;
    retryButton.disabled = true;
    try {
      const result = await apiRequest("/api/tasks");
      if (!Array.isArray(result)) throw new Error("The task response was not a list.");
      tasks = result;
      renderTasks();
    } catch (error) {
      showError(error, "load");
    } finally {
      loadingMessage.hidden = true;
      taskList.setAttribute("aria-busy", "false");
      submitButton.disabled = false;
      retryButton.disabled = false;
    }
  }

  async function updateTask(task, button) {
    const originalLabel = button.getAttribute("aria-label");
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.setAttribute("aria-label", `Updating ${task.title}`);
    errorMessage.hidden = true;
    try {
      const updatedTask = await apiRequest(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isCompleted: !task.isCompleted })
      });
      tasks = tasks.map((item) => item.id === updatedTask.id ? updatedTask : item);
      renderTasks();
    } catch (error) {
      showError(error, "update");
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.setAttribute("aria-label", originalLabel);
    }
  }

  async function deleteTask(task, button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.setAttribute("aria-label", `Deleting ${task.title}`);
    errorMessage.hidden = true;
    try {
      await apiRequest(`/api/tasks/${task.id}`, { method: "DELETE" });
      tasks = tasks.filter((item) => item.id !== task.id);
      renderTasks();
    } catch (error) {
      showError(error, "delete");
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.setAttribute("aria-label", `Delete ${task.title}`);
    }
  }

  taskForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!taskForm.reportValidity()) return;

    const formData = new FormData(taskForm);
    const title = String(formData.get("title")).trim();
    if (!title) {
      taskForm.elements.namedItem("title").focus();
      return;
    }

    submitButton.disabled = true;
    const originalButtonText = submitButton.textContent;
    submitButton.textContent = "Adding…";
    taskForm.setAttribute("aria-busy", "true");
    errorMessage.hidden = true;
    try {
      const task = await apiRequest("/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          title,
          category: String(formData.get("category"))
        })
      });
      tasks.unshift(task);
      taskForm.reset();
      renderTasks();
    } catch (error) {
      showError(error, "add");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = originalButtonText;
      taskForm.removeAttribute("aria-busy");
    }
  });

  retryButton.addEventListener("click", loadTasks);
  await loadTasks();
}

function initializeStudySummary(root, currentUser) {
  const status = root.querySelector("[data-study-summary-status]");
  const errorContainer = root.querySelector("[data-study-summary-error]");
  const errorMessage = root.querySelector("[data-study-summary-error-message]");
  const retryButton = root.querySelector("[data-study-summary-retry]");
  const syncStatus = root.querySelector("[data-study-sync-status]");
  const weekChart = root.querySelector("[data-week-chart]");
  const subjectList = root.querySelector("[data-study-subject-list]");

  function showError(error, action) {
    console.error(`MELIO could not ${action} dashboard study data.`, error);
    if (error instanceof ApiError && error.status === 401) {
      clearAuthToken();
      window.location.replace("login.html");
      return;
    }
    errorMessage.textContent = `Could not ${action} study data. ${error.message}`;
    errorContainer.hidden = false;
  }

  function renderSummary(summary) {
    root.querySelector("[data-today-study-time]").textContent =
      formatStudyDuration(summary.todayFocusedSeconds);
    root.querySelector("[data-today-session-count]").textContent =
      String(summary.todayCompletedFocusSessions);
    root.querySelector("[data-daily-study-goal]").textContent =
      formatStudyDuration(summary.dailyGoalMinutes * 60);
    const remainingMinutes = Math.max(
      0,
      Math.ceil((summary.dailyGoalMinutes * 60 - summary.todayFocusedSeconds) / 60)
    );
    root.querySelector("[data-daily-goal-remaining]").textContent = remainingMinutes
      ? `${remainingMinutes} min to your daily goal`
      : "Daily goal reached!";
    root.querySelector("[data-daily-goal-percent]").textContent =
      `${summary.todayProgressPercent}%`;
    const ring = root.querySelector("[data-daily-goal-ring]");
    ring.style.setProperty("--goal-progress", `${summary.todayProgressPercent}%`);
    ring.setAttribute(
      "aria-label",
      `Daily goal progress: ${summary.todayProgressPercent} percent, ${formatStudyDuration(summary.todayFocusedSeconds)} of ${formatStudyDuration(summary.dailyGoalMinutes * 60)}`
    );

    const days = summary.days;
    const maxSeconds = Math.max(1, ...days.map((day) => day.focusedSeconds));
    weekChart.replaceChildren(...days.map((day, index) => {
      const item = document.createElement("div");
      item.className = "week-chart__day";
      const bar = document.createElement("span");
      bar.className = "week-chart__bar";
      const height = day.focusedSeconds
        ? Math.max(0.45, day.focusedSeconds / maxSeconds * 8.5)
        : 0.3;
      bar.style.setProperty("--bar-height", `${height}rem`);
      bar.style.setProperty("--bar-color", STUDY_SUBJECT_COLORS[index % STUDY_SUBJECT_COLORS.length]);
      bar.setAttribute("aria-label", `${day.date}: ${formatStudyDuration(day.focusedSeconds)} focused`);
      const label = document.createElement("span");
      label.textContent = new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        timeZone: "UTC"
      }).format(new Date(`${day.date}T00:00:00Z`));
      item.append(bar, label);
      return item;
    }));
    root.querySelector("[data-week-chart-empty]").hidden =
      days.some((day) => day.focusedSeconds > 0);
  }

  function renderSubjects(sessions) {
    const totals = new Map();
    sessions.filter(isFocusSession).forEach((session) => {
      const subject = typeof session.subject === "string" && session.subject.trim()
        ? session.subject.trim()
        : "Independent study";
      totals.set(subject, (totals.get(subject) || 0) + (Number(session.focusedSeconds) || 0));
    });
    const entries = [...totals.entries()]
      .filter(([, seconds]) => seconds > 0)
      .sort((first, second) => second[1] - first[1]);
    const maxSeconds = Math.max(1, ...entries.map(([, seconds]) => seconds));
    subjectList.replaceChildren(...entries.map(([subject, seconds], index) => {
      const item = document.createElement("li");
      item.className = "subject-item";
      const name = document.createElement("span");
      name.textContent = subject;
      const time = document.createElement("span");
      time.textContent = `${Math.round(seconds / maxSeconds * 100)}%`;
      const track = document.createElement("div");
      track.className = "progress-track";
      const fill = document.createElement("span");
      fill.style.setProperty("--progress", `${seconds / maxSeconds * 100}%`);
      fill.style.setProperty("--progress-color", STUDY_SUBJECT_COLORS[index % STUDY_SUBJECT_COLORS.length]);
      track.append(fill);
      item.append(name, time, track);
      return item;
    }));
    root.querySelector("[data-study-subject-empty]").hidden = entries.length > 0;
  }

  async function loadStudySummary() {
    status.hidden = false;
    status.textContent = "Loading your study stats…";
    errorContainer.hidden = true;
    retryButton.disabled = true;
    try {
      const syncResult = await syncPendingStudySessions(currentUser);
      syncStatus.hidden = !syncResult.error;
      syncStatus.textContent = syncResult.error
        ? `${syncResult.pendingCount} session${syncResult.pendingCount === 1 ? " is" : "s are"} saved on this device and will retry when the API is available.`
        : "";

      const now = new Date();
      const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      const from = new Date(todayUtc - 6 * 24 * 60 * 60 * 1000);
      const to = new Date(todayUtc + 24 * 60 * 60 * 1000);
      const [summaryResult, sessionResult] = await Promise.allSettled([
        fetchStudySummary(7),
        fetchStudySessions(currentUser, { from, to, limit: 1000 })
      ]);
      if (summaryResult.status === "rejected") throw summaryResult.reason;
      renderSummary(summaryResult.value);

      if (sessionResult.status === "fulfilled") {
        renderSubjects(sessionResult.value);
      } else {
        renderSubjects([]);
        showError(sessionResult.reason, "load");
      }
      status.hidden = true;
    } catch (error) {
      showError(error, "load");
      status.hidden = true;
    } finally {
      retryButton.disabled = false;
    }
  }

  retryButton.addEventListener("click", () => void loadStudySummary());
  void loadStudySummary();
}
