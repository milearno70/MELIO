import { DEFAULT_PET_LOOK } from "../components/pet-avatar.js";
import { readStoredData, writeStoredData } from "./storage.js";
import { apiRequest } from "../api.js";

const PET_STATE_KEY = "pet-rewards-state";
const ADOPTION_DISMISSED_KEY = "pet-adoption-dismissed";
const FOCUS_SESSION_XP = 10;

function userScopedKey(baseKey, currentUser) {
  const userId = typeof currentUser?.id === "string" ? currentUser.id.trim() : "";
  if (!userId) throw new Error("Pet data requires a signed-in user id.");
  return `${baseKey}:${encodeURIComponent(userId)}`;
}

function boundedNumber(value, fallback, maximum) {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? Math.min(maximum, Math.max(0, Math.round(parsed)))
    : fallback;
}

export function normalizePetState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (!name || Array.from(name).length > 20) return null;

  return {
    name,
    look: { ...DEFAULT_PET_LOOK, ...(value.look && typeof value.look === "object" ? value.look : {}) },
    happiness: boundedNumber(value.happiness, 100, 100),
    energy: boundedNumber(value.energy, 100, 100),
    xp: boundedNumber(value.xp, 0, 99),
    level: Math.max(1, boundedNumber(value.level, 1, 999)),
    awardedFocusSessionIds: Array.isArray(value.awardedFocusSessionIds)
      ? [...new Set(value.awardedFocusSessionIds
        .filter((sessionId) => typeof sessionId === "string" && sessionId.trim())
        .map((sessionId) => sessionId.trim()))]
      : [],
    treats: boundedNumber(value.treats, 0, 99),
    feedCount: boundedNumber(value.feedCount, 0, 9999),
    claimedRewards: Array.isArray(value.claimedRewards)
      ? [...new Set(value.claimedRewards.filter((rewardId) => typeof rewardId === "string"))]
      : [],
    message: typeof value.message === "string" && value.message.trim()
      ? value.message.slice(0, 180)
      : `${name} is happy you’re here. What shall you do together?`
  };
}

export function createNewPetState(name, look) {
  return normalizePetState({
    name,
    look,
    happiness: 100,
    energy: 100,
    xp: 0,
    level: 1,
    awardedFocusSessionIds: [],
    treats: 4,
    feedCount: 0,
    claimedRewards: []
  });
}

export async function readPetState(currentUser) {
  const legacyKey = userScopedKey(PET_STATE_KEY, currentUser);
  const remote = await apiRequest("/api/pet/state");
  if (remote) return normalizePetState(remote);
  const legacy = normalizePetState(readStoredData(legacyKey, null));
  if (legacy) {
    await savePetState(currentUser, legacy);
    return legacy;
  }
  return null;
}

export async function savePetState(currentUser, state) {
  const normalized = normalizePetState(state);
  if (!normalized) throw new TypeError("Cannot save an invalid pet state.");
  await apiRequest("/api/pet/state", { method: "PUT", body: JSON.stringify(normalized) });
  return true;
}

export async function awardFocusSessionXp(currentUser, sessionId) {
  if (typeof sessionId !== "string" || !sessionId.trim()) {
    throw new TypeError("A completed focus session requires an id.");
  }

  const id = sessionId.trim();
  const state = await readPetState(currentUser);
  if (!state) return { status: "no-pet" };
  if (state.awardedFocusSessionIds.includes(id)) {
    return { status: "already-awarded", pet: state };
  }

  const totalXp = state.xp + FOCUS_SESSION_XP;
  const level = Math.min(999, state.level + Math.floor(totalXp / 100));
  const updatedState = {
    ...state,
    level,
    xp: totalXp % 100,
    awardedFocusSessionIds: [...state.awardedFocusSessionIds, id],
    message: level > state.level
      ? `${state.name} levelled up after your focus session!`
      : `${state.name} is proud of your focus. +${FOCUS_SESSION_XP} XP.`
  };

  await savePetState(currentUser, updatedState);
  return { status: "awarded", pet: updatedState };
}

export async function hasDeferredPetAdoption(currentUser) {
  const legacyKey = userScopedKey(ADOPTION_DISMISSED_KEY, currentUser);
  const result = await apiRequest("/api/pet/adoption-deferred");
  if (result?.deferred === true) return true;
  if (readStoredData(legacyKey, false) === true) {
    await deferPetAdoption(currentUser);
    return true;
  }
  return false;
}

export async function deferPetAdoption(currentUser) {
  userScopedKey(ADOPTION_DISMISSED_KEY, currentUser);
  await apiRequest("/api/pet/adoption-deferred", {
    method: "PUT",
    body: JSON.stringify({ deferred: true })
  });
  return true;
}
