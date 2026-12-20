import { test, expect } from "@playwright/test";

const PASSWORD = "MELIO-CI-Password-123";

async function registerUser(request, label) {
  const email = `melio-${label}-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}@example.test`;
  const response = await request.post("/api/auth/register", {
    data: { name: "MELIO Integration", email, password: PASSWORD }
  });
  expect(response.status()).toBe(201);
  const body = await response.json();
  return { token: body.accessToken, user: body.user, email };
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

async function openAsUser(page, token) {
  await page.addInitScript((value) => {
    localStorage.setItem("melio:auth-token", value);
    window.MELIO_API_BASE_URL = window.location.origin;
  }, token);
}

test("real Chromium manages SQL Server tasks and enforces account ownership", async ({ page, request }) => {
  const first = await registerUser(request, "tasks");
  const second = await registerUser(request, "other");
  await openAsUser(page, first.token);
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/tasks.html");
  await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /New task/ }).click();
  await page.getByLabel("Task", { exact: true }).fill("SQL-backed integration task");
  await page.getByLabel(/A little more detail/).fill("Persisted through the real API and SQL Server.");
  await page.locator('select[name="category"]').selectOption("Programming");
  await page.locator('select[name="priority"]').selectOption("high");
  await page.getByLabel("Due date").fill("2026-12-28");
  await page.getByRole("button", { name: "Save task" }).click();

  const taskHeading = page.getByRole("heading", { name: "SQL-backed integration task" });
  await expect(taskHeading).toBeVisible();
  const list = await request.get("/api/tasks", { headers: auth(first.token) });
  expect(list.status()).toBe(200);
  const tasks = await list.json();
  const task = tasks.find((item) => item.title === "SQL-backed integration task");
  expect(task).toBeTruthy();
  expect(task.priority).toBe("high");

  const hiddenFromOtherUser = await request.get(`/api/tasks/${task.id}`, {
    headers: auth(second.token)
  });
  expect(hiddenFromOtherUser.status()).toBe(404);

  await page.getByRole("button", { name: "Edit SQL-backed integration task" }).click();
  await page.getByLabel("Task", { exact: true }).fill("Updated SQL-backed task");
  await page.getByRole("button", { name: "Save task" }).click();
  await expect(page.getByRole("heading", { name: "Updated SQL-backed task" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Mark Updated SQL-backed task complete" }).check();
  await expect(page.locator(".task-item[data-completed='true']")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete Updated SQL-backed task" }).click();
  await expect(page.getByRole("heading", { name: "Updated SQL-backed task" })).toHaveCount(0);
  const afterDelete = await request.get(`/api/tasks/${task.id}`, { headers: auth(first.token) });
  expect(afterDelete.status()).toBe(404);
});

test("real Chromium Pomodoro start, pause, resume and skip use server-owned timer records", async ({ page, request }) => {
  const account = await registerUser(request, "pomodoro");
  await openAsUser(page, account.token);
  await page.goto("/pomodoro.html");
  await expect(page.getByRole("heading", { name: "Pomodoro", exact: true })).toBeVisible();

  await page.locator("[data-start]").click();
  await expect(page.locator("[data-pause]")).toBeEnabled();
  await page.locator("[data-pause]").click();
  await expect(page.locator("[data-timer-status]")).toContainText("Paused. Your place is saved.");
  await page.locator("[data-start]").click();
  await expect(page.locator("[data-pause]")).toBeEnabled();
  await page.locator("[data-skip]").click();
  await expect(page.locator("[data-timer-status]")).toContainText("Focus session skipped");

  const localSessions = await page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key) || "[]"),
  `melio:study-sessions:${encodeURIComponent(account.user.id)}`);
  expect(localSessions).toHaveLength(1);
  expect(localSessions[0].skipped).toBe(true);
  const persisted = await request.get(`/api/study-sessions/${localSessions[0].id}`, {
    headers: auth(account.token)
  });
  expect(persisted.status()).toBe(200);
  expect((await persisted.json()).skipped).toBe(true);
});

test("SQL Server pet XP ignores forged historical sessions and credits server elapsed time", async ({ request }) => {
  test.setTimeout(120_000);
  const account = await registerUser(request, "pet");
  const headers = auth(account.token);
  const pet = await request.put("/api/pet/state", {
    headers,
    data: {
      name: "Mochi",
      look: {},
      happiness: 100,
      energy: 100,
      feedCount: 0,
      claimedRewards: [],
      message: "Ready to study."
    }
  });
  expect(pet.status()).toBe(200);

  const now = new Date();
  const fakeId = crypto.randomUUID();
  const forged = await request.post("/api/study-sessions", {
    headers,
    data: {
      id: fakeId,
      type: "Focus",
      subject: "Programming",
      startedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
      endedAt: now.toISOString(),
      focusedSeconds: 7200,
      completed: true,
      skipped: false
    }
  });
  expect(forged.status()).toBe(201);
  const afterForgery = await request.get("/api/pet/state", { headers });
  expect((await afterForgery.json()).xp).toBe(0);

  const sessionId = crypto.randomUUID();
  const started = await request.post("/api/study-sessions/start", {
    headers,
    data: { id: sessionId, type: "Focus", subject: "Programming" }
  });
  expect(started.status()).toBe(201);
  await new Promise((resolve) => setTimeout(resolve, 61_000));
  const completed = await request.post(`/api/study-sessions/${sessionId}/complete`, { headers });
  expect(completed.status()).toBe(200);
  expect((await completed.json()).focusedSeconds).toBeGreaterThanOrEqual(60);

  const earned = await request.get("/api/pet/state", { headers });
  const canonicalPet = await earned.json();
  expect(canonicalPet.xp).toBe(10);
  expect(canonicalPet.awardedFocusSessionIds).toContain(sessionId);
});

test("SQL Server Library upload, metadata, annotations and downloads are account-isolated", async ({ request }) => {
  const owner = await registerUser(request, "library");
  const other = await registerUser(request, "library-other");
  const headers = auth(owner.token);
  const fileText = "%PDF-1.4\nMELIO private library integration file.";
  const uploaded = await request.post("/api/library/materials", {
    headers,
    multipart: {
      title: "MELIO Integration Notes",
      category: "Programming",
      status: "ToRead",
      progressPercent: "0",
      file: {
        name: "integration-notes.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(fileText, "utf8")
      }
    }
  });
  expect(uploaded.status()).toBe(201);
  const material = await uploaded.json();
  expect(material.hasFile).toBe(true);

  const download = await request.get(`/api/library/materials/${material.id}/download`, { headers });
  expect(download.status()).toBe(200);
  expect(await download.text()).toBe(fileText);

  const hiddenMaterial = await request.get(`/api/library/materials/${material.id}`, {
    headers: auth(other.token)
  });
  expect(hiddenMaterial.status()).toBe(404);
  const hiddenFile = await request.get(`/api/library/materials/${material.id}/download`, {
    headers: auth(other.token)
  });
  expect(hiddenFile.status()).toBe(404);

  const updated = await request.put(`/api/library/materials/${material.id}`, {
    headers,
    data: {
      title: "Updated MELIO Integration Notes",
      author: "MELIO",
      description: "Saved through the SQL Server-backed Library API.",
      category: "Programming",
      status: "Reading",
      progressPercent: 25,
      collectionId: null,
      tags: ["CI"]
    }
  });
  expect(updated.status()).toBe(200);
  expect((await updated.json()).title).toBe("Updated MELIO Integration Notes");

  const favorite = await request.patch(`/api/library/materials/${material.id}/favorite`, {
    headers,
    data: { isFavorite: true }
  });
  expect(favorite.status()).toBe(200);
  expect((await favorite.json()).isFavorite).toBe(true);

  const progress = await request.patch(`/api/library/materials/${material.id}/reading-progress`, {
    headers,
    data: { currentPage: 3, totalPages: 10 }
  });
  expect(progress.status()).toBe(200);
  expect((await progress.json()).progressPercent).toBe(30);

  const annotation = await request.post(`/api/library/materials/${material.id}/reader-annotations`, {
    headers,
    data: { kind: "Note", pageNumber: 1, text: "Review this section.", boundsJson: null }
  });
  expect(annotation.status()).toBe(201);
  const annotationRecord = await annotation.json();
  const annotations = await request.get(`/api/library/materials/${material.id}/reader-annotations`, { headers });
  expect(annotations.status()).toBe(200);
  expect(await annotations.json()).toHaveLength(1);
  const editedAnnotation = await request.put(
    `/api/library/materials/${material.id}/reader-annotations/${annotationRecord.id}`,
    { headers, data: { text: "Reviewed in integration tests." } }
  );
  expect(editedAnnotation.status()).toBe(200);
  const removedAnnotation = await request.delete(
    `/api/library/materials/${material.id}/reader-annotations/${annotationRecord.id}`,
    { headers }
  );
  expect(removedAnnotation.status()).toBe(204);

  const hiddenAnnotations = await request.get(
    `/api/library/materials/${material.id}/reader-annotations`,
    { headers: auth(other.token) }
  );
  expect(hiddenAnnotations.status()).toBe(404);

  const deleted = await request.delete(`/api/library/materials/${material.id}`, { headers });
  expect(deleted.status()).toBe(204);
  const afterDelete = await request.get(`/api/library/materials/${material.id}`, { headers });
  expect(afterDelete.status()).toBe(404);
});
