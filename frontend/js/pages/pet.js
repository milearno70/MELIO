import { DEFAULT_PET_LOOK, mountPetAvatar, PET_HAIR_COLORS } from "../components/pet-avatar.js";
import { createNewPetState, readPetState, savePetState } from "../core/pet-state.js";
import { ApiError, clearAuthToken } from "../api.js";
import { fetchStudySessions } from "../core/study-sessions.js";
import { startAppPage } from "../core/page-shell.js";

const REWARDS = [
  {
    id: "focus-friend",
    title: "Focus Friend",
    description: "Finish three focus sessions together.",
    icon: "✦",
    target: 3,
    progress: (state, focusSessions) => focusSessions.length
  },
  {
    id: "gentle-care",
    title: "Gentle Care",
    description: "Share three cozy treats with your study buddy.",
    icon: "♡",
    target: 3,
    progress: (state) => state.feedCount
  },
  {
    id: "happy-heart",
    title: "Happy Heart",
    description: "Help your study buddy feel 90% happy.",
    icon: "♥",
    target: 90,
    progress: (state) => state.happiness
  }
];
function normalizeFocusSessions(value) {
  return Array.isArray(value)
    ? value.filter((session) => session &&
      !session.sample &&
      (session.mode === "focus" || session.type === "Focus") &&
      session.completed === true &&
      session.skipped !== true)
    : [];
}

function renderChoices(container, choices, selected, onSelect, colorChoices = false) {
  const buttons = choices.map((choice) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `pet-choice${colorChoices ? " pet-choice--swatch" : ""}`;
    const value = typeof choice === "object" ? choice.name : choice;
    const label = colorChoices ? value : `${typeof choice === "number" ? "Option" : "Style"} ${value}`;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(value === selected));
    if (colorChoices) {
      button.style.backgroundColor = choice.hex;
      button.title = value;
    } else {
      button.textContent = String(value);
    }
    button.addEventListener("click", () => onSelect(value));
    return button;
  });
  container.replaceChildren(...buttons);
}

async function initializePet(root, currentUser) {
  const page = root.querySelector(".pet-page");
  const creation = page.querySelector("[data-pet-creation]");
  const petView = page.querySelector("[data-pet-view]");
  const form = creation.querySelector("[data-adoption-form]");
  const nameInput = form.querySelector("#pet-name");
  const creationError = creation.querySelector("[data-adoption-error]");
  let state = await readPetState(currentUser);

  if (!state) {
    creation.hidden = false;
    petView.hidden = true;
    const avatar = mountPetAvatar(creation.querySelector("[data-creation-avatar]"), DEFAULT_PET_LOOK, "Pet preview");

    function renderCreationCustomizer() {
      const look = avatar.getLook();
      renderChoices(creation.querySelector("[data-create-skin-options]"), [1, 2, 3, 4], look.skin, (skin) => updateCreationLook({ skin }));
      renderChoices(creation.querySelector("[data-create-outfit-options]"), [1, 2, 3, 4, 5], look.clothes, (clothes) => updateCreationLook({ clothes }));
      renderChoices(creation.querySelector("[data-create-face-options]"), [1, 2, 3, 4], look.face, (face) => updateCreationLook({ face }));
      renderChoices(creation.querySelector("[data-create-hair-style-options]"), [1, 2, 3, 4, 5], look.hairStyle, (hairStyle) => updateCreationLook({ hairStyle }));
      renderChoices(creation.querySelector("[data-create-hair-color-options]"), PET_HAIR_COLORS, look.hairColor, (hairColor) => updateCreationLook({ hairColor }), true);
      creation.querySelector("[data-create-hair-color-group]").hidden = !look.hairStyle;
    }

    function updateCreationLook(changes) {
      avatar.update(changes);
      renderCreationCustomizer();
    }

    nameInput.addEventListener("input", () => {
      nameInput.setCustomValidity("");
      creationError.hidden = true;
      avatar.setName(nameInput.value.trim());
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      if (!name || Array.from(name).length > 20) {
        nameInput.setCustomValidity(name ? "Use a name with no more than 20 characters." : "Please choose a name.");
        form.reportValidity();
        return;
      }

      nameInput.setCustomValidity("");
      state = createNewPetState(name, avatar.getLook());
      try { await savePetState(currentUser, state); } catch (error) {
        console.error("MELIO could not save the new pet.", error);
        creationError.textContent = "We couldn’t save your pet. Please try again.";
        creationError.hidden = false;
        return;
      }

      window.location.assign("pet.html");
    });

    renderCreationCustomizer();
    return;
  }

  creation.hidden = true;
  petView.hidden = false;
  let focusSessions = [];
  const avatar = mountPetAvatar(page.querySelector("[data-pet-avatar]"), state.look, state.name);
  const rewardStatus = page.querySelector("[data-reward-status]");

  async function saveState() {
    const status = page.querySelector("[data-pet-save-status]");
    status.textContent = "Syncing your study buddy…";
    status.dataset.state = "saving";
    try {
      await savePetState(currentUser, state);
      status.textContent = `${state.name}’s care is saved to your MELIO account.`;
      status.dataset.state = "saved";
    } catch (error) {
      console.error("MELIO could not sync pet state.", error);
      status.textContent = `Could not sync ${state.name}’s care. Try again.`;
      status.dataset.state = "error";
    }
  }

  function gainXp(amount) {
    const total = state.xp + amount;
    state.level += Math.floor(total / 100);
    state.xp = total % 100;
    return state.level;
  }

  function updateMeter(selector, value, label) {
    const meter = page.querySelector(selector);
    meter.setAttribute("aria-valuenow", String(value));
    meter.setAttribute("aria-label", label);
    meter.querySelector("span").style.setProperty("--pet-progress", `${value}%`);
  }

  function renderState() {
    page.querySelectorAll("[data-pet-name]").forEach((element) => {
      element.textContent = state.name;
    });
    page.querySelector("[data-happiness-value]").textContent = `${state.happiness}%`;
    page.querySelector("[data-energy-value]").textContent = `${state.energy}%`;
    page.querySelector("[data-level]").textContent = String(state.level);
    page.querySelector("[data-xp-value]").textContent = String(state.xp);
    page.querySelector("[data-treat-count]").textContent = String(state.treats);
    page.querySelector("[data-pet-message]").textContent = state.message;
    updateMeter("[data-happiness-bar]", state.happiness, `${state.name}’s happiness`);
    updateMeter("[data-energy-bar]", state.energy, `${state.name}’s energy`);
    updateMeter("[data-xp-bar]", state.xp, `${state.name}’s friendship experience`);
    page.querySelector("[data-care-action='feed']").disabled = state.treats === 0;
    page.querySelector("[data-care-action='play']").disabled = state.energy < 10;
    page.querySelector("[data-reward-count]").textContent =
      `${state.claimedRewards.length} ${state.claimedRewards.length === 1 ? "sticker" : "stickers"} collected`;
  }

  function renderCustomizer() {
    const look = avatar.getLook();
    renderChoices(page.querySelector("[data-skin-options]"), [1, 2, 3, 4], look.skin, (skin) => updateLook({ skin }));
    renderChoices(page.querySelector("[data-outfit-options]"), [1, 2, 3, 4, 5], look.clothes, (clothes) => updateLook({ clothes }));
    renderChoices(page.querySelector("[data-face-options]"), [1, 2, 3, 4], look.face, (face) => updateLook({ face }));
    renderChoices(page.querySelector("[data-hair-style-options]"), [1, 2, 3, 4, 5], look.hairStyle, (hairStyle) => updateLook({ hairStyle }));
    renderChoices(page.querySelector("[data-hair-color-options]"), PET_HAIR_COLORS, look.hairColor, (hairColor) => updateLook({ hairColor }), true);
    page.querySelector("[data-hair-color-group]").hidden = !look.hairStyle;
  }

  async function updateLook(changes) {
    state.look = avatar.update(changes);
    await saveState();
    renderCustomizer();
  }

  function renderRewards() {
    const grid = page.querySelector("[data-reward-grid]");
    const cards = REWARDS.map((reward) => {
      const progress = reward.progress(state, focusSessions);
      const claimed = state.claimedRewards.includes(reward.id);
      const ready = progress >= reward.target;
      const card = document.createElement("article");
      card.className = "reward-card";

      const top = document.createElement("div");
      top.className = "reward-card__top";
      const sticker = document.createElement("span");
      sticker.className = "reward-card__sticker";
      sticker.setAttribute("aria-hidden", "true");
      sticker.textContent = reward.icon;
      const titleWrap = document.createElement("div");
      const title = document.createElement("h3");
      title.textContent = reward.title;
      const description = document.createElement("p");
      description.textContent = reward.description;
      titleWrap.append(title, description);
      top.append(sticker, titleWrap);

      const progressLabel = document.createElement("div");
      progressLabel.className = "reward-card__progress-label";
      const progressCopy = document.createElement("span");
      progressCopy.textContent = claimed ? "Collected" : ready ? "Ready to collect" : "Your progress";
      const progressValue = document.createElement("span");
      progressValue.textContent = `${Math.min(progress, reward.target)} / ${reward.target}`;
      progressLabel.append(progressCopy, progressValue);
      const track = document.createElement("div");
      track.className = "progress-track";
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", `${reward.title} progress`);
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", String(reward.target));
      track.setAttribute("aria-valuenow", String(Math.min(progress, reward.target)));
      const fill = document.createElement("span");
      fill.style.setProperty("--progress", `${Math.min(100, progress / reward.target * 100)}%`);
      fill.style.setProperty("--progress-color", "var(--color-primary)");
      track.append(fill);

      const button = document.createElement("button");
      button.type = "button";
      button.className = "reward-card__button";
      button.disabled = !ready || claimed;
      button.dataset.claimed = String(claimed);
      button.textContent = claimed ? "Sticker collected" : ready ? "Collect reward" : "In progress";
      button.setAttribute("aria-label", `${button.textContent}: ${reward.title}`);
      button.addEventListener("click", async () => {
        if (!ready || claimed) return;
        state.claimedRewards.push(reward.id);
        state.treats = Math.min(99, state.treats + 1);
        const previousLevel = state.level;
        const newLevel = gainXp(15);
        state.message = newLevel > previousLevel
          ? `${state.name} levelled up! Your friendship is growing.`
          : `${reward.title} is tucked into the sticker book!`;
        await saveState();
        renderState();
        renderRewards();
      });

      card.append(top, progressLabel, track, button);
      return card;
    });
    grid.replaceChildren(...cards);
  }

  async function loadFocusSessions() {
    rewardStatus.hidden = false;
    rewardStatus.textContent = "Loading focus-session progress…";
    try {
      focusSessions = normalizeFocusSessions(await fetchStudySessions(currentUser, { limit: 1000 }));
      rewardStatus.hidden = true;
      renderRewards();
    } catch (error) {
      console.error("MELIO could not load Pet & Rewards focus-session progress.", error);
      if (error instanceof ApiError && error.status === 401) {
        clearAuthToken();
        window.location.replace("login.html");
        return;
      }
      rewardStatus.textContent = "Focus-session progress could not be loaded. Please try again later.";
    }
  }

  async function interact(action) {
    if (action === "feed") {
      if (state.treats < 1) {
        state.message = `${state.name} is out of treats. Collect a sticker reward for another one.`;
        renderState();
        return;
      }
      state.treats -= 1;
      state.feedCount += 1;
      state.happiness = Math.min(100, state.happiness + 12);
      state.energy = Math.min(100, state.energy + 4);
      const previousLevel = state.level;
      gainXp(8);
      state.message = state.level > previousLevel
        ? `${state.name} grew a level after that lovely treat!`
        : `${state.name} happily accepted a little treat. ♡`;
    } else if (action === "play") {
      if (state.energy < 10) {
        state.message = `${state.name} needs a little rest before playing.`;
        renderState();
        return;
      }
      state.happiness = Math.min(100, state.happiness + 15);
      state.energy = Math.max(0, state.energy - 12);
      const previousLevel = state.level;
      gainXp(12);
      state.message = state.level > previousLevel
        ? `A lovely playtime leveled ${state.name} up!`
        : `${state.name} had so much fun playing with you! ✦`;
    } else if (action === "rest") {
      state.energy = Math.min(100, state.energy + 25);
      state.happiness = Math.min(100, state.happiness + 2);
      const previousLevel = state.level;
      gainXp(4);
      state.message = state.level > previousLevel
        ? `${state.name} woke up a little more grown-up!`
        : `A quiet rest helped ${state.name} feel refreshed. ☾`;
    }

    await saveState();
    renderState();
    renderRewards();
  }

  page.querySelectorAll("[data-care-action]").forEach((button) => {
    button.addEventListener("click", () => { void interact(button.dataset.careAction); });
  });

  renderState();
  renderCustomizer();
  renderRewards();
  void loadFocusSessions();
}

startAppPage({
  templateId: "pet-template",
  activePage: "pet",
  pageName: "Pet & Rewards",
  initialize: initializePet
});
