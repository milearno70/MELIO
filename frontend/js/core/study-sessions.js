import { apiRequest } from "../api.js";
import { readStoredData, writeStoredData } from "./storage.js";

function sessionsKey(currentUser) {
  const userId = typeof currentUser?.id === "string" ? currentUser.id.trim() : "";
  if (!userId) throw new Error("Study sessions require a signed-in user id.");
  return `study-sessions:${encodeURIComponent(userId)}`;
}

function isValidSession(session) {
  return session && typeof session.id === "string" && session.id.length > 0;
}

function toApiSession(session) {
  const type = {
    focus: "Focus",
    shortBreak: "ShortBreak",
    longBreak: "LongBreak"
  }[session.mode];

  if (!type) throw new Error("A study session has an unsupported timer type.");

  return {
    id: session.id,
    type,
    subject: session.subject,
    taskId: session.taskId || null,
    startedAt: session.startedAt,
    endedAt: session.endedAt || session.completedAt,
    focusedSeconds: Number(session.focusedSeconds) || 0,
    completed: session.completed === true,
    skipped: session.skipped === true,
    focusNotes: session.focusNotes || null,
    distractionNotes: session.distractionNotes || null
  };
}

function fromApiSession(session) {
  const mode = {
    Focus: "focus",
    ShortBreak: "shortBreak",
    LongBreak: "longBreak"
  }[session.type];

  if (!mode) throw new Error("The study session response contains an unsupported timer type.");

  return {
    ...session,
    mode,
    completedAt: session.endedAt,
    elapsedSeconds: Math.max(
      0,
      Math.floor((new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()) / 1000)
    ),
    minutes: Math.floor(session.focusedSeconds / 60),
    syncState: "synced"
  };
}

function localPendingSessions(currentUser) {
  const stored = readStoredData(sessionsKey(currentUser), []);
  return Array.isArray(stored)
    ? stored.filter((session) => isValidSession(session) && session.syncState !== "synced")
    : [];
}

export async function syncPendingStudySessions(currentUser) {
  const key = sessionsKey(currentUser);
  const stored = readStoredData(key, []);
  if (!Array.isArray(stored)) {
    return { syncedCount: 0, pendingCount: 0, error: new Error("Saved study sessions could not be read.") };
  }

  let syncedCount = 0;
  for (const session of stored) {
    if (!isValidSession(session) || session.syncState === "synced") continue;

    try {
      await apiRequest("/api/study-sessions", {
        method: "POST",
        body: JSON.stringify(toApiSession(session))
      });
    } catch (error) {
      return {
        syncedCount,
        pendingCount: stored.filter((item) => isValidSession(item) && item.syncState !== "synced").length,
        error
      };
    }

    session.syncState = "synced";
    if (!writeStoredData(key, stored)) {
      return {
        syncedCount,
        pendingCount: stored.filter((item) => isValidSession(item) && item.syncState !== "synced").length,
        error: new Error("The session synced, but its local sync status could not be saved.")
      };
    }
    syncedCount += 1;
  }

  return { syncedCount, pendingCount: 0, error: null };
}

export async function fetchStudySessions(currentUser, { from, to, limit = 500 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (from) params.set("from", from.toISOString());
  if (to) params.set("to", to.toISOString());

  const remoteSessions = await apiRequest(`/api/study-sessions?${params}`);
  if (!Array.isArray(remoteSessions)) throw new Error("The study session response was not a list.");

  const sessions = remoteSessions.map(fromApiSession);
  const seenIds = new Set(sessions.map((session) => session.id));
  const pending = localPendingSessions(currentUser)
    .map((session) => ({
      ...session,
      type: session.mode === "focus"
        ? "Focus"
        : session.mode === "shortBreak"
          ? "ShortBreak"
          : "LongBreak"
    }))
    .filter((session) => {
      if (seenIds.has(session.id)) return false;
      const startedAt = new Date(session.startedAt).getTime();
      return (!from || startedAt >= from.getTime()) && (!to || startedAt < to.getTime());
    });

  return [...sessions, ...pending].sort(
    (first, second) => new Date(second.startedAt) - new Date(first.startedAt)
  );
}

export function readPendingStudySessionCount(currentUser) {
  return localPendingSessions(currentUser).length;
}

export function fetchStudySummary(days = 7) {
  return apiRequest(`/api/study-sessions/summary?days=${encodeURIComponent(days)}`);
}

export function updateDailyStudyGoal(dailyGoalMinutes) {
  return apiRequest("/api/study-sessions/daily-goal", {
    method: "PUT",
    body: JSON.stringify({ dailyGoalMinutes })
  });
}

const sessionTypes = { focus: "Focus", shortBreak: "ShortBreak", longBreak: "LongBreak" };

export function startServerTimedStudySession(session) {
  const type = sessionTypes[session.mode];
  if (!type) throw new Error("Unsupported study session type.");
  return apiRequest("/api/study-sessions/start", {
    method: "POST",
    body: JSON.stringify({
      id: session.id,
      type,
      subject: session.subject,
      taskId: session.taskId || null,
      focusNotes: session.focusNotes || null,
      distractionNotes: session.distractionNotes || null
    })
  });
}

export function updateServerTimedStudySession(sessionId, action) {
  if (!["pause", "resume", "complete", "skip"].includes(action)) {
    throw new Error("Unsupported server timer action.");
  }
  return apiRequest(`/api/study-sessions/${encodeURIComponent(sessionId)}/${action}`, {
    method: "POST"
  });
}
