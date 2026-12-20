import { readStoredData, writeStoredData } from "./storage.js";

const PROFILE_KEY = "user-profile";
const APPEARANCE_KEY = "app-appearance";
const NOTIFICATIONS_KEY = "notification-preferences";
const DEFAULT_PROFILE = { name: "Mely", email: "" };
export const DEFAULT_APPEARANCE = { theme: "paper", textSize: "standard", reduceMotion: false };
export const DEFAULT_NOTIFICATIONS = { taskReminders: true, studyNudges: true, rewardUpdates: true };

const THEMES = ["paper", "rose", "mint"];
const TEXT_SIZES = ["standard", "large"];

function userScopedKey(baseKey, currentUser) {
  const userId = typeof currentUser?.id === "string" ? currentUser.id.trim() : "";
  return userId ? `${baseKey}:${encodeURIComponent(userId)}` : null;
}

function readForUser(baseKey, currentUser, fallback) {
  const key = userScopedKey(baseKey, currentUser);
  return key ? readStoredData(key, fallback) : fallback;
}

function writeForUser(baseKey, currentUser, value) {
  const key = userScopedKey(baseKey, currentUser);
  return key ? writeStoredData(key, value) : false;
}

export function readUserProfile(currentUser) {
  const stored = readForUser(PROFILE_KEY, currentUser, null);
  if (!stored || typeof stored !== "object") return { ...DEFAULT_PROFILE };
  return {
    name: typeof stored.name === "string" && stored.name.trim() ? stored.name.trim().slice(0, 40) : DEFAULT_PROFILE.name,
    email: typeof stored.email === "string" ? stored.email.trim().slice(0, 120) : DEFAULT_PROFILE.email
  };
}

export function saveUserProfile(profile, currentUser) {
  return writeForUser(PROFILE_KEY, currentUser, {
    name: String(profile.name || DEFAULT_PROFILE.name).trim().slice(0, 40) || DEFAULT_PROFILE.name,
    email: String(profile.email || "").trim().slice(0, 120)
  });
}

export function readAppearancePreferences(currentUser) {
  const stored = readForUser(APPEARANCE_KEY, currentUser, null);
  if (!stored || typeof stored !== "object") return { ...DEFAULT_APPEARANCE };
  return {
    theme: THEMES.includes(stored.theme) ? stored.theme : DEFAULT_APPEARANCE.theme,
    textSize: TEXT_SIZES.includes(stored.textSize) ? stored.textSize : DEFAULT_APPEARANCE.textSize,
    reduceMotion: Boolean(stored.reduceMotion)
  };
}

export function saveAppearancePreferences(preferences, currentUser) {
  return writeForUser(APPEARANCE_KEY, currentUser, {
    theme: THEMES.includes(preferences.theme) ? preferences.theme : DEFAULT_APPEARANCE.theme,
    textSize: TEXT_SIZES.includes(preferences.textSize) ? preferences.textSize : DEFAULT_APPEARANCE.textSize,
    reduceMotion: Boolean(preferences.reduceMotion)
  });
}

export function readNotificationPreferences(currentUser) {
  const stored = readForUser(NOTIFICATIONS_KEY, currentUser, null);
  if (!stored || typeof stored !== "object") return { ...DEFAULT_NOTIFICATIONS };
  return {
    taskReminders: stored.taskReminders === undefined ? DEFAULT_NOTIFICATIONS.taskReminders : Boolean(stored.taskReminders),
    studyNudges: stored.studyNudges === undefined ? DEFAULT_NOTIFICATIONS.studyNudges : Boolean(stored.studyNudges),
    rewardUpdates: stored.rewardUpdates === undefined ? DEFAULT_NOTIFICATIONS.rewardUpdates : Boolean(stored.rewardUpdates)
  };
}

export function saveNotificationPreferences(preferences, currentUser) {
  return writeForUser(NOTIFICATIONS_KEY, currentUser, {
    taskReminders: Boolean(preferences.taskReminders),
    studyNudges: Boolean(preferences.studyNudges),
    rewardUpdates: Boolean(preferences.rewardUpdates)
  });
}

export function applyAppPreferences(root, currentUser) {
  const appearance = readAppearancePreferences(currentUser);
  const profile = readUserProfile(currentUser);
  const documentRoot = root.ownerDocument.documentElement;
  documentRoot.dataset.colorTheme = appearance.theme;
  documentRoot.dataset.textSize = appearance.textSize;
  documentRoot.dataset.reduceMotion = String(appearance.reduceMotion);

  const profileGroup = root.querySelector(".sidebar__profile");
  if (!profileGroup) return;
  const name = profileGroup.querySelector("[data-profile-name]");
  const avatar = profileGroup.querySelector(".sidebar__avatar");
  const displayName = typeof currentUser?.name === "string" && currentUser.name.trim()
    ? currentUser.name.trim()
    : profile.name;
  profileGroup.setAttribute("aria-label", `Profile: ${displayName}, Level 3 learner`);
  name.textContent = displayName;
  avatar.textContent = Array.from(displayName)[0].toLocaleUpperCase();
}
