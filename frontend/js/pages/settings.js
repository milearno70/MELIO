import {
  DEFAULT_APPEARANCE,
  applyAppPreferences,
  readAppearancePreferences,
  readNotificationPreferences,
  readUserProfile,
  saveAppearancePreferences,
  saveNotificationPreferences,
  saveUserProfile
} from "../core/preferences.js";
import { startAppPage } from "../core/page-shell.js";
import { apiRequest } from "../api.js";

async function initializeSettings(root, currentUser) {
  const page = root.querySelector(".settings-page");
  const profileForm = page.querySelector("[data-profile-form]");
  const appearanceForm = page.querySelector("[data-appearance-form]");
  const notificationsForm = page.querySelector("[data-notifications-form]");
  const nameInput = profileForm.elements.namedItem("name");
  let profile = readUserProfile(currentUser);
  let appearance = readAppearancePreferences(currentUser);
  let notifications = readNotificationPreferences(currentUser);
  try {
    const remote = await apiRequest("/api/preferences");
    if (remote?.profile && typeof remote.profile === "object") {
      profile = { ...profile, ...remote.profile };
      saveUserProfile(profile, currentUser);
    }
    if (remote?.appearance && typeof remote.appearance === "object") {
      appearance = { ...appearance, ...remote.appearance };
      saveAppearancePreferences(appearance, currentUser);
    }
    if (remote?.notifications && typeof remote.notifications === "object") {
      notifications = { ...notifications, ...remote.notifications };
      saveNotificationPreferences(notifications, currentUser);
    }
  } catch (error) {
    console.error("MELIO could not load account preferences.", error);
    page.querySelector("[data-profile-feedback]").textContent = "Could not load your account settings from the server.";
  }
  async function syncPreferences() {
    await apiRequest("/api/preferences", {
      method: "PUT",
      body: JSON.stringify({
        profile: readUserProfile(currentUser),
        appearance: readAppearancePreferences(currentUser),
        notifications: readNotificationPreferences(currentUser)
      })
    });
  }

  nameInput.value = profile.name;
  profileForm.elements.namedItem("email").value = profile.email;
  appearanceForm.querySelector(`[name="theme"][value="${appearance.theme}"]`).checked = true;
  appearanceForm.elements.namedItem("textSize").value = appearance.textSize;
  appearanceForm.elements.namedItem("reduceMotion").checked = appearance.reduceMotion;
  for (const [key, value] of Object.entries(notifications)) {
    notificationsForm.elements.namedItem(key).checked = value;
  }

  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(profileForm);
    const name = String(formData.get("name") || "").trim();
    nameInput.setCustomValidity(name ? "" : "Enter a display name.");
    if (!profileForm.reportValidity()) return;
    const saved = saveUserProfile({
      name,
      email: formData.get("email")
    }, currentUser);
    const feedback = page.querySelector("[data-profile-feedback]");
    if (saved) {
      try {
        await syncPreferences();
        feedback.textContent = "Your profile is saved to your MELIO account.";
        feedback.dataset.state = "saved";
        applyAppPreferences(root, { ...currentUser, name });
      } catch (error) {
        console.error("MELIO could not sync profile preferences.", error);
        feedback.textContent = "Could not sync your profile. Please try again.";
        feedback.dataset.state = "error";
      }
    } else {
      feedback.textContent = "Could not save your profile.";
      feedback.dataset.state = "error";
    }
  });

  appearanceForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(appearanceForm);
    const saved = saveAppearancePreferences({
      theme: formData.get("theme"),
      textSize: formData.get("textSize"),
      reduceMotion: formData.has("reduceMotion")
    }, currentUser);
    const feedback = page.querySelector("[data-appearance-feedback]");
    if (saved) {
      try {
        await syncPreferences();
        feedback.textContent = "Your notebook style is saved to your MELIO account.";
        feedback.dataset.state = "saved";
        applyAppPreferences(root, currentUser);
      } catch (error) {
        console.error("MELIO could not sync appearance preferences.", error);
        feedback.textContent = "Could not sync your appearance settings.";
        feedback.dataset.state = "error";
      }
    } else {
      feedback.textContent = "Could not save your appearance settings.";
      feedback.dataset.state = "error";
    }
  });

  page.querySelector("[data-reset-appearance]").addEventListener("click", async () => {
    appearanceForm.querySelector(`[name="theme"][value="${DEFAULT_APPEARANCE.theme}"]`).checked = true;
    appearanceForm.elements.namedItem("textSize").value = DEFAULT_APPEARANCE.textSize;
    appearanceForm.elements.namedItem("reduceMotion").checked = DEFAULT_APPEARANCE.reduceMotion;
    const saved = saveAppearancePreferences(DEFAULT_APPEARANCE, currentUser);
    const feedback = page.querySelector("[data-appearance-feedback]");
    if (saved) {
      try {
        await syncPreferences();
        feedback.textContent = "Warm paper is back and synced to your account.";
        feedback.dataset.state = "saved";
        applyAppPreferences(root, currentUser);
      } catch (error) {
        console.error("MELIO could not sync reset preferences.", error);
        feedback.textContent = "The reset could not be synced.";
        feedback.dataset.state = "error";
      }
    } else {
      feedback.textContent = "Could not reset appearance settings.";
      feedback.dataset.state = "error";
    }
  });

  notificationsForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(notificationsForm);
    const saved = saveNotificationPreferences({
      taskReminders: formData.has("taskReminders"),
      studyNudges: formData.has("studyNudges"),
      rewardUpdates: formData.has("rewardUpdates")
    }, currentUser);
    const feedback = page.querySelector("[data-notifications-feedback]");
    if (saved) {
      try {
        await syncPreferences();
        feedback.textContent = "Reminder preferences are saved to your account. Delivery integration is separate.";
        feedback.dataset.state = "saved";
      } catch (error) {
        console.error("MELIO could not sync notification preferences.", error);
        feedback.textContent = "Could not sync reminder preferences.";
        feedback.dataset.state = "error";
      }
    } else {
      feedback.textContent = "Could not save reminder preferences.";
      feedback.dataset.state = "error";
    }
  });
}

startAppPage({
  templateId: "settings-template",
  activePage: "settings",
  pageName: "Settings",
  initialize: initializeSettings
});
