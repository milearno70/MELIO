import { ApiError, apiRequest, clearAuthToken } from "../api.js";
import { startAppPage } from "../core/page-shell.js";

const CATEGORIES = ["Programming", "Mathematics", "English", "Database Systems", "Computer Networks", "Personal", "Other"];
const PRIORITIES = ["low", "medium", "high"];

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function mapTask(task) {
  return {
    id: task.id,
    title: task.title,
    description: task.description || "",
    category: task.category,
    priority: task.priority,
    dueDate: task.dueDate || "",
    completed: Boolean(task.isCompleted),
    createdAt: task.createdAt
  };
}

function createAction(label, className, text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute("aria-label", label);
  button.textContent = text;
  return button;
}

async function initializeTasks(root) {
  const page = root.querySelector(".tasks-page");
  const groupsContainer = page.querySelector("[data-task-groups]");
  const emptyState = page.querySelector("[data-tasks-empty]");
  const search = page.querySelector("[data-task-search]");
  const categoryFilter = page.querySelector("[data-category-filter]");
  const statusFilter = page.querySelector("[data-status-filter]");
  const priorityFilter = page.querySelector("[data-priority-filter]");
  const dialog = page.querySelector("[data-task-dialog]");
  const form = page.querySelector("[data-task-form]");
  let tasks = [];
  let editingId = null;
  let busy = false;

  function setBusy(value) {
    busy = value;
    page.setAttribute("aria-busy", String(value));
    page.querySelector("[data-new-task]").disabled = value;
  }

  function showError(error, action) {
    console.error(`MELIO could not ${action} planner tasks.`, error);
    if (error instanceof ApiError && error.status === 401) {
      clearAuthToken();
      window.location.replace("login.html");
      return;
    }
    window.alert(`Could not ${action} your tasks. ${error.message || "Please try again."}`);
  }

  async function loadTasks() {
    setBusy(true);
    try {
      const result = await apiRequest("/api/tasks");
      if (!Array.isArray(result)) throw new Error("The task response was not a list.");
      tasks = result.map(mapTask);
      render();
    } catch (error) {
      showError(error, "load");
      throw error;
    } finally {
      setBusy(false);
    }
  }

  function getVisibleTasks() {
    const query = search.value.trim().toLocaleLowerCase();
    const today = localDateKey();
    return tasks.filter((task) => {
      const searchableText = [task.title, task.description, task.category, task.priority].join(" ").toLocaleLowerCase();
      const matchesSearch = !query || searchableText.includes(query);
      const matchesCategory = categoryFilter.value === "all" || task.category === categoryFilter.value;
      const matchesPriority = priorityFilter.value === "all" || task.priority === priorityFilter.value;
      let matchesStatus = true;
      if (statusFilter.value === "todo") matchesStatus = !task.completed;
      if (statusFilter.value === "completed") matchesStatus = task.completed;
      if (statusFilter.value === "today") matchesStatus = !task.completed && task.dueDate === today;
      if (statusFilter.value === "upcoming") matchesStatus = !task.completed && task.dueDate > today;
      return matchesSearch && matchesCategory && matchesPriority && matchesStatus;
    });
  }

  function taskGroup(task) {
    if (task.completed) return "Completed";
    const today = localDateKey();
    if (task.dueDate && task.dueDate < today) return "Past due";
    if (task.dueDate === today) return "Due today";
    if (task.dueDate > today) return "Coming up";
    return "No deadline";
  }

  function formatDueDate(task) {
    if (!task.dueDate) return "No due date";
    if (task.dueDate === localDateKey()) return "Today";
    const [year, month, day] = task.dueDate.split("-").map(Number);
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" })
      .format(new Date(year, month - 1, day));
  }

  async function updateTask(task, changes, action = "update") {
    try {
      const updated = await apiRequest(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify(changes)
      });
      tasks = tasks.map((item) => item.id === updated.id ? mapTask(updated) : item);
      render();
    } catch (error) {
      showError(error, action);
      render();
    }
  }

  function renderTask(task) {
    const item = document.createElement("li");
    item.className = "task-item";
    item.dataset.completed = String(task.completed);

    const checkbox = document.createElement("input");
    checkbox.className = "task-item__check";
    checkbox.type = "checkbox";
    checkbox.checked = task.completed;
    checkbox.setAttribute("aria-label", `Mark ${task.title} ${task.completed ? "incomplete" : "complete"}`);
    checkbox.addEventListener("change", () => {
      checkbox.disabled = true;
      void updateTask(task, { isCompleted: checkbox.checked }, "update");
    });

    const main = document.createElement("div");
    main.className = "task-item__main";
    const title = document.createElement("h3");
    title.className = "task-item__title";
    title.textContent = task.title;
    main.append(title);
    if (task.description) {
      const description = document.createElement("p");
      description.className = "task-item__description";
      description.textContent = task.description;
      main.append(description);
    }

    const meta = document.createElement("div");
    meta.className = "task-item__meta";
    const category = document.createElement("span");
    category.className = "task-item__category";
    category.textContent = task.category;
    const priority = document.createElement("span");
    priority.className = "task-item__priority";
    priority.dataset.priority = task.priority;
    priority.textContent = `${task.priority[0].toUpperCase()}${task.priority.slice(1)} priority`;
    const due = document.createElement("time");
    due.className = "task-item__due";
    due.textContent = formatDueDate(task);
    if (task.dueDate) due.dateTime = task.dueDate;
    const overdue = !task.completed && task.dueDate && task.dueDate < localDateKey();
    due.dataset.overdue = String(Boolean(overdue));
    meta.append(category, priority, due);
    main.append(meta);

    const actions = document.createElement("div");
    actions.className = "task-item__actions";
    const edit = createAction(`Edit ${task.title}`, "task-item__action", "✎");
    edit.addEventListener("click", () => openEditor(task));
    const remove = createAction(`Delete ${task.title}`, "task-item__action task-item__action--delete", "×");
    remove.addEventListener("click", () => void deleteTask(task.id));
    actions.append(edit, remove);
    item.append(checkbox, main, actions);
    return item;
  }

  function render() {
    const visibleTasks = getVisibleTasks();
    const groups = new Map([
      ["Past due", []],
      ["Due today", []],
      ["Coming up", []],
      ["No deadline", []],
      ["Completed", []]
    ]);
    visibleTasks.forEach((task) => groups.get(taskGroup(task)).push(task));

    const sections = [];
    for (const [label, groupTasks] of groups) {
      if (groupTasks.length === 0) continue;
      groupTasks.sort((a, b) => {
        if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        return priorityOrder[a.priority] - priorityOrder[b.priority] ||
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
      const section = document.createElement("section");
      section.className = "task-group";
      section.setAttribute("aria-label", `${label} tasks`);
      const heading = document.createElement("h2");
      heading.className = "task-group__heading";
      heading.textContent = label;
      const count = document.createElement("span");
      count.className = "task-group__count";
      count.textContent = String(groupTasks.length);
      heading.append(count);
      const list = document.createElement("ul");
      list.className = "task-list";
      list.append(...groupTasks.map(renderTask));
      section.append(heading, list);
      sections.push(section);
    }
    groupsContainer.replaceChildren(...sections);
    emptyState.hidden = visibleTasks.length > 0;

    const today = localDateKey();
    page.querySelector("[data-open-count]").textContent = String(tasks.filter((task) => !task.completed).length);
    page.querySelector("[data-complete-count]").textContent = String(tasks.filter((task) => task.completed).length);
    page.querySelector("[data-overdue-count]").textContent = String(
      tasks.filter((task) => !task.completed && task.dueDate && task.dueDate < today).length
    );
    renderCategoryChips();
  }

  function renderCategoryChips() {
    const activeCategory = categoryFilter.value;
    const chips = CATEGORIES.slice(0, 5).map((category) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "task-category-chip";
      button.dataset.category = category;
      button.textContent = category;
      button.setAttribute("aria-pressed", String(activeCategory === category));
      button.addEventListener("click", () => {
        categoryFilter.value = activeCategory === category ? "all" : category;
        render();
      });
      return button;
    });
    page.querySelector("[data-category-chips]").replaceChildren(...chips);
  }

  function openEditor(task = null) {
    if (busy) return;
    editingId = task ? task.id : null;
    page.querySelector("[data-task-dialog-title]").textContent = task ? "Edit task" : "New task";
    form.elements.namedItem("title").value = task ? task.title : "";
    form.elements.namedItem("description").value = task ? task.description : "";
    form.elements.namedItem("category").value = task ? task.category : "Programming";
    form.elements.namedItem("priority").value = task ? task.priority : "medium";
    form.elements.namedItem("dueDate").value = task ? task.dueDate : "";
    dialog.showModal();
    form.elements.namedItem("title").focus();
  }

  async function deleteTask(id) {
    const task = tasks.find((item) => item.id === id);
    if (!task || busy || !window.confirm(`Delete “${task.title}” from your planner?`)) return;
    setBusy(true);
    try {
      await apiRequest(`/api/tasks/${id}`, { method: "DELETE" });
      tasks = tasks.filter((item) => item.id !== id);
      render();
    } catch (error) {
      showError(error, "delete");
    } finally {
      setBusy(false);
    }
  }

  page.querySelector("[data-new-task]").addEventListener("click", () => openEditor());
  search.addEventListener("input", render);
  categoryFilter.addEventListener("change", render);
  statusFilter.addEventListener("change", render);
  priorityFilter.addEventListener("change", render);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || busy) return;
    const formData = new FormData(form);
    const title = String(formData.get("title")).trim();
    if (!title) {
      form.elements.namedItem("title").focus();
      return;
    }
    const dueDate = String(formData.get("dueDate"));
    const payload = {
      title,
      description: String(formData.get("description")).trim(),
      category: String(formData.get("category")),
      priority: String(formData.get("priority")),
      dueDate: dueDate || null
    };
    setBusy(true);
    try {
      if (editingId) {
        payload.dueDate = dueDate;
        const updated = await apiRequest(`/api/tasks/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload)
        });
        tasks = tasks.map((task) => task.id === updated.id ? mapTask(updated) : task);
      } else {
        const created = await apiRequest("/api/tasks", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        tasks.unshift(mapTask(created));
      }
      dialog.close();
      render();
    } catch (error) {
      showError(error, editingId ? "update" : "create");
    } finally {
      setBusy(false);
    }
  });

  page.querySelectorAll("[data-close-task]").forEach((button) => {
    button.addEventListener("click", () => dialog.close());
  });

  await loadTasks();
}

startAppPage({
  templateId: "tasks-template",
  activePage: "tasks",
  pageName: "Tasks",
  initialize: initializeTasks
});
