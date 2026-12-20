import { test, expect } from "@playwright/test";

test("planner creates, edits, completes and deletes a server-backed task", async ({ page }) => {
  const userId = "8e6dce6d-1d73-4c37-a8e4-8a61f6a4b5c1";
  const tasks = [];
  await page.addInitScript(() => {
    localStorage.setItem("melio:auth-token", "browser-test-token");
    window.MELIO_API_BASE_URL = "https://localhost:7259";
  });

  await page.route("https://localhost:7259/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const corsHeaders = {
      "access-control-allow-origin": "http://127.0.0.1:4173",
      "access-control-allow-headers": "authorization,content-type,accept",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS"
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }

    if (url.pathname === "/api/auth/me") {
      await route.fulfill({
        status: 200,
        contentType: "application/json", headers: corsHeaders,
        body: JSON.stringify({ id: userId, name: "Browser Tester", email: "browser@example.test" })
      });
      return;
    }

    if (url.pathname === "/api/tasks" && request.method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", headers: corsHeaders, body: JSON.stringify(tasks) });
      return;
    }

    if (url.pathname === "/api/tasks" && request.method() === "POST") {
      const payload = request.postDataJSON();
      const created = {
        id: "3d7fbc24-7b0a-4ef6-ae2a-2a52a17bb7aa",
        ...payload,
        dueDate: payload.dueDate || null,
        isCompleted: false,
        createdAt: new Date().toISOString()
      };
      tasks.unshift(created);
      await route.fulfill({ status: 201, contentType: "application/json", headers: corsHeaders, body: JSON.stringify(created) });
      return;
    }

    const taskId = url.pathname.split("/").pop();
    const index = tasks.findIndex((task) => task.id === taskId);
    if (index < 0) {
      await route.fulfill({ status: 404, contentType: "application/json", headers: corsHeaders, body: JSON.stringify({ message: "Task not found." }) });
      return;
    }

    if (request.method() === "PATCH") {
      const patch = request.postDataJSON();
      tasks[index] = {
        ...tasks[index],
        ...patch,
        dueDate: patch.dueDate === "" ? null : patch.dueDate ?? tasks[index].dueDate
      };
      await route.fulfill({ status: 200, contentType: "application/json", headers: corsHeaders, body: JSON.stringify(tasks[index]) });
      return;
    }

    if (request.method() === "DELETE") {
      tasks.splice(index, 1);
      await route.fulfill({ status: 204, headers: corsHeaders, body: "" });
      return;
    }

    await route.fulfill({ status: 405, headers: corsHeaders, body: "" });
  });

  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/tasks.html");
  await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /New task/ }).click();
  await page.getByLabel("Task", { exact: true }).fill("Finish MELIO API");
  await page.getByLabel(/A little more detail/).fill("Add browser coverage");
  await page.locator('select[name="category"]').selectOption("Programming");
  await page.locator('select[name="priority"]').selectOption("high");
  await page.getByLabel("Due date").fill("2026-12-23");
  await page.getByRole("button", { name: "Save task" }).click();

  await expect(page.getByRole("heading", { name: "Finish MELIO API" })).toBeVisible();
  await expect(page.locator(".task-item__priority")).toHaveText("High priority");
  expect(tasks).toHaveLength(1);

  await page.getByRole("button", { name: "Edit Finish MELIO API" }).click();
  await page.getByLabel("Task", { exact: true }).fill("Finish MELIO browser tests");
  await page.getByLabel("Due date").fill("");
  await page.getByRole("button", { name: "Save task" }).click();
  await expect(page.getByRole("heading", { name: "Finish MELIO browser tests" })).toBeVisible();
  expect(tasks[0].dueDate).toBeNull();

  await page.getByRole("checkbox", { name: "Mark Finish MELIO browser tests complete" }).check();
  await expect(page.locator(".task-item[data-completed='true']")).toHaveCount(1);
  expect(tasks[0].isCompleted).toBe(true);

  await page.getByRole("button", { name: "Delete Finish MELIO browser tests" }).click();
  await expect(page.getByText("No tasks match these filters")).toBeVisible();
  expect(tasks).toHaveLength(0);
});

test("browser preference cache is isolated by account id", async ({ page }) => {
  await page.goto("/login.html");
  const values = await page.evaluate(async () => {
    const preferences = await import("/js/core/preferences.js");
    const firstUser = { id: "account-one", name: "First learner" };
    const secondUser = { id: "account-two", name: "Second learner" };

    preferences.saveAppearancePreferences(
      { theme: "rose", textSize: "large", reduceMotion: true },
      firstUser
    );
    preferences.saveUserProfile(
      { name: "First profile", email: "first@example.test" },
      firstUser
    );

    return {
      firstTheme: preferences.readAppearancePreferences(firstUser).theme,
      secondTheme: preferences.readAppearancePreferences(secondUser).theme,
      firstName: preferences.readUserProfile(firstUser).name,
      secondName: preferences.readUserProfile(secondUser).name
    };
  });

  expect(values.firstTheme).toBe("rose");
  expect(values.secondTheme).toBe("paper");
  expect(values.firstName).toBe("First profile");
  expect(values.secondName).toBe("Mely");
});
