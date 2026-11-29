import { icon } from "../components/icons.js";
import { apiRequest, ApiError } from "../api.js";
import { readStoredData, writeStoredData } from "../core/storage.js";
import { startAppPage } from "../core/page-shell.js";

const STORAGE_KEY = "library-books";
const VIEW_KEY = "library-view";
const VIEW_MODES = ["bookshelf", "grid", "list"];
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const STATUS_LABELS = {
  ToRead: "To Read",
  Reading: "Reading",
  Completed: "Completed"
};
const CATEGORY_COLORS = {
  Programming: "#c5e5f4",
  "Web Development": "#ccebd9",
  "English & IELTS": "#fff0b5",
  "UI/UX Design": "#ded3f4",
  "University Materials": "#ffddc6",
  "Personal Resources": "#f7c5d8",
  Textbook: "#ded3f4",
  Fiction: "#f7c5d8",
  Other: "#fff0b5"
};

function createIconButton(label, className, symbol) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute("aria-label", label);
  button.textContent = symbol;
  return button;
}

function formatStatus(status) {
  return STATUS_LABELS[status] || "To Read";
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function parseTags(value) {
  return [...new Set(value.split(",").map((tag) => tag.trim()).filter(Boolean))];
}

function normalizeLegacyBooks(value) {
  if (!Array.isArray(value)) return [];
  return value.map((book, index) => {
    const progress = Number(book?.progress);
    return {
      id: typeof book?.id === "string" && book.id.trim()
        ? book.id.trim().slice(0, 100)
        : `legacy-book-${index + 1}`,
      title: typeof book?.title === "string" ? book.title : "",
      author: typeof book?.author === "string" ? book.author : null,
      summary: typeof book?.summary === "string" ? book.summary : "",
      category: typeof book?.category === "string" ? book.category : "Other",
      status: typeof book?.status === "string" ? book.status : "ToRead",
      progress: Number.isFinite(progress) ? Math.max(0, Math.min(100, Math.round(progress))) : 0
    };
  });
}

function initializeLibrary(root, currentUser) {
  const page = root.querySelector(".library-page");
  const grid = page.querySelector("[data-book-grid]");
  const search = page.querySelector("[data-book-search]");
  const emptyState = page.querySelector("[data-library-empty]");
  const noResultsState = page.querySelector("[data-library-no-results]");
  const loadingState = page.querySelector("[data-library-loading]");
  const errorState = page.querySelector("[data-library-error]");
  const errorMessage = page.querySelector("[data-library-error-message]");
  const feedback = page.querySelector("[data-library-feedback]");
  const legacyBanner = page.querySelector("[data-legacy-banner]");
  const editorDialog = page.querySelector("[data-editor-dialog]");
  const detailsDialog = page.querySelector("[data-details-dialog]");
  const bookForm = page.querySelector("[data-book-form]");
  const progressInput = bookForm.elements.namedItem("ProgressPercent");
  const progressOutput = page.querySelector("[data-progress-output]");
  const collectionSelect = bookForm.elements.namedItem("CollectionId");
  const fileInput = bookForm.elements.namedItem("File");
  const editorFeedback = page.querySelector("[data-editor-feedback]");
  const saveButton = page.querySelector("[data-save-material]");
  const legacyImportKey = `library-books-imported:${currentUser.id}`;
  const legacyImportButton = page.querySelector("[data-import-legacy]");
  let materials = [];
  let collections = [];
  let loadState = "loading";
  let loadError = "";
  let activeFilter = "all";
  let viewMode = readStoredData(VIEW_KEY, "bookshelf");
  if (!VIEW_MODES.includes(viewMode)) viewMode = "bookshelf";
  const legacyBooks = normalizeLegacyBooks(readStoredData(STORAGE_KEY, null));
  let legacyImportDismissed = readStoredData(legacyImportKey, false) === true;
  let editingId = null;
  let detailsId = null;

  function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    feedback.classList.toggle("is-error", isError);
    feedback.setAttribute("role", isError ? "alert" : "status");
  }

  function showEditorFeedback(message) {
    editorFeedback.textContent = message;
    editorFeedback.hidden = !message;
  }

  function visibleMaterials() {
    const query = search.value.trim().toLocaleLowerCase();
    const recentCutoff = Date.now() - RECENT_WINDOW_MS;
    const visible = materials.filter((material) => {
      const tags = Array.isArray(material.tags) ? material.tags : [];
      const title = typeof material.title === "string" ? material.title : "";
      const matchesQuery = !query ||
        title.toLocaleLowerCase().includes(query) ||
        tags.some((tag) => tag.toLocaleLowerCase().includes(query));
      const matchesStatus = (activeFilter !== "Reading" && activeFilter !== "Completed") ||
        material.status === activeFilter;
      const matchesFavorite = activeFilter !== "favorites" || material.isFavorite;
      const createdAt = Date.parse(material.createdAt);
      const matchesRecent = activeFilter !== "recent" ||
        (Number.isFinite(createdAt) && createdAt >= recentCutoff);
      return matchesQuery && matchesStatus && matchesFavorite && matchesRecent;
    });

    if (activeFilter === "recent") {
      visible.sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));
    }
    return visible;
  }

  function renderStats() {
    page.querySelector("[data-book-total]").textContent = String(materials.length);
    page.querySelector("[data-book-reading]").textContent =
      String(materials.filter((material) => material.status === "Reading").length);
    page.querySelector("[data-book-finished]").textContent =
      String(materials.filter((material) => material.status === "Completed").length);
  }

  function renderCollectionOptions() {
    const noCollection = document.createElement("option");
    noCollection.value = "";
    noCollection.textContent = "No collection";
    collectionSelect.replaceChildren(noCollection);
    for (const collection of collections) {
      const option = document.createElement("option");
      option.value = collection.id;
      option.textContent = collection.name;
      collectionSelect.append(option);
    }
  }

  function makeProgressTrack(material) {
    const track = document.createElement("div");
    track.className = "progress-track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `${material.title} reading progress`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(material.progressPercent));
    const fill = document.createElement("span");
    fill.style.setProperty("--progress", `${material.progressPercent}%`);
    track.append(fill);
    return track;
  }

  function renderMaterial(material) {
    const card = document.createElement("article");
    card.className = "book-card";
    const categoryColor = Object.prototype.hasOwnProperty.call(CATEGORY_COLORS, material.category)
      ? CATEGORY_COLORS[material.category]
      : CATEGORY_COLORS.Other;
    card.style.setProperty("--book-cover", categoryColor);

    const coverWrap = document.createElement("div");
    coverWrap.className = "book-card__cover-wrap";
    const cover = document.createElement("button");
    cover.type = "button";
    cover.className = "book-card__cover";
    cover.setAttribute("aria-label", `View details for ${material.title}`);
    const category = document.createElement("span");
    category.className = "book-card__category";
    category.textContent = material.category;
    const title = document.createElement("span");
    title.className = "book-card__title";
    title.textContent = material.title;
    const mark = document.createElement("span");
    mark.className = "book-card__mark";
    mark.innerHTML = icon("library");
    mark.setAttribute("aria-hidden", "true");
    const author = document.createElement("span");
    author.className = "book-card__author";
    author.textContent = material.author || "A little knowledge, just for you";
    cover.append(category, title, mark, author);
    cover.addEventListener("click", () => openDetails(material.id));

    const favorite = createIconButton(
      material.isFavorite ? `Remove ${material.title} from favorites` : `Add ${material.title} to favorites`,
      "book-card__favorite",
      "★"
    );
    favorite.setAttribute("aria-pressed", String(material.isFavorite));
    favorite.addEventListener("click", () => {
      void updateFavorite(material.id, !material.isFavorite);
    });
    coverWrap.append(cover, favorite);

    const meta = document.createElement("div");
    meta.className = "book-card__meta";
    const status = document.createElement("div");
    status.className = "book-card__status";
    const statusText = document.createElement("span");
    statusText.className = "book-card__status-label";
    statusText.textContent = formatStatus(material.status);
    const actions = document.createElement("span");
    actions.className = "book-card__actions";
    if (material.hasFile) {
      const download = createIconButton(`Download ${material.title}`, "book-card__action", "↓");
      download.addEventListener("click", () => {
        void downloadMaterial(material);
      });
      actions.append(download);
    }
    const edit = createIconButton(`Edit ${material.title}`, "book-card__action", "✎");
    edit.addEventListener("click", () => openEditor(material));
    const remove = createIconButton(`Delete ${material.title}`, "book-card__action", "×");
    remove.addEventListener("click", () => {
      void deleteMaterial(material.id);
    });
    actions.append(edit, remove);
    status.append(statusText, actions);

    const progress = document.createElement("div");
    progress.className = "book-card__progress";
    const track = makeProgressTrack(material);
    const percent = document.createElement("span");
    percent.textContent = `${material.progressPercent}%`;
    progress.append(track, percent);

    const tags = document.createElement("div");
    tags.className = "book-card__tags";
    const materialTags = Array.isArray(material.tags) ? material.tags : [];
    for (const tagText of materialTags.slice(0, 3)) {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = tagText;
      tags.append(tag);
    }
    if (materialTags.length > 3) {
      const remainder = document.createElement("span");
      remainder.className = "book-card__tag-more";
      remainder.textContent = `+${materialTags.length - 3}`;
      tags.append(remainder);
    }

    const description = document.createElement("p");
    description.className = "book-card__description";
    description.textContent = material.description || "No notes added yet.";
    const date = document.createElement("span");
    date.className = "book-card__date";
    date.textContent = `Added ${formatDate(material.createdAt)}`;

    meta.append(status, progress);
    if (tags.childElementCount) meta.append(tags);
    meta.append(description, date);
    card.append(coverWrap, meta);
    return card;
  }

  function render() {
    const isLoading = loadState === "loading";
    const hasError = loadState === "error";
    const isReady = loadState === "ready";
    const results = isReady ? visibleMaterials() : [];
    const isEmpty = isReady && materials.length === 0;
    const hasNoResults = isReady && materials.length > 0 && results.length === 0;

    page.setAttribute("aria-busy", String(isLoading));
    loadingState.hidden = !isLoading;
    errorState.hidden = !hasError;
    errorMessage.textContent = loadError;
    grid.hidden = !isReady || results.length === 0;
    grid.dataset.viewMode = viewMode;
    grid.replaceChildren(...results.map(renderMaterial));
    emptyState.hidden = !isEmpty;
    noResultsState.hidden = !hasNoResults;
    legacyBanner.hidden = !isReady || legacyBooks.length === 0 || legacyImportDismissed;
    for (const button of page.querySelectorAll("[data-view]")) {
      button.setAttribute("aria-pressed", String(button.dataset.view === viewMode));
    }
    for (const button of page.querySelectorAll("[data-filter]")) {
      button.setAttribute("aria-pressed", String(button.dataset.filter === activeFilter));
    }
    renderStats();
  }

  function openEditor(material = null) {
    editingId = material ? material.id : null;
    bookForm.reset();
    showEditorFeedback("");
    page.querySelector("[data-editor-title]").textContent =
      material ? "Edit this material" : "Add a material";
    bookForm.elements.namedItem("Title").value = material ? material.title : "";
    bookForm.elements.namedItem("Author").value = material ? material.author || "" : "";
    const categorySelect = bookForm.elements.namedItem("Category");
    if (material && !Array.from(categorySelect.options).some((option) => option.value === material.category)) {
      const option = document.createElement("option");
      option.value = material.category;
      option.textContent = material.category;
      categorySelect.add(option);
    }
    categorySelect.value = material ? material.category : "Programming";
    bookForm.elements.namedItem("Status").value = material ? material.status : "ToRead";
    collectionSelect.value = material?.collectionId || "";
    bookForm.elements.namedItem("Tags").value = material && Array.isArray(material.tags)
      ? material.tags.join(", ")
      : "";
    bookForm.elements.namedItem("Description").value = material ? material.description : "";
    progressInput.value = String(material ? material.progressPercent : 0);
    progressOutput.textContent = `${progressInput.value}%`;
    fileInput.value = "";
    fileInput.required = !material;
    fileInput.closest("[data-file-field]").hidden = Boolean(material);
    editorDialog.showModal();
    bookForm.elements.namedItem("Title").focus();
  }

  function openDetails(materialOrId) {
    const material = typeof materialOrId === "string"
      ? materials.find((item) => item.id === materialOrId)
      : materialOrId;
    if (!material) return;
    detailsId = material.id;
    page.querySelector("[data-details-category]").textContent = material.category;
    page.querySelector("[data-details-title]").textContent = material.title;
    page.querySelector("[data-details-author]").textContent = material.author || "Author not listed";
    page.querySelector("[data-details-status]").textContent = formatStatus(material.status);
    page.querySelector("[data-details-progress]").textContent = `${material.progressPercent}%`;
    page.querySelector("[data-details-summary]").textContent =
      material.description || "No notes for this material yet.";
    page.querySelector("[data-details-file]").textContent = material.hasFile
      ? material.originalFileName || "File attached"
      : "Details only — no file attached";
    const favorite = page.querySelector("[data-details-favorite]");
    favorite.setAttribute("aria-pressed", String(material.isFavorite));
    favorite.textContent = material.isFavorite ? "Remove from favorites" : "Add to favorites";
    page.querySelector("[data-details-download]").hidden = !material.hasFile;
    const bar = page.querySelector("[data-details-progressbar]");
    bar.setAttribute("aria-label", `${material.title} reading progress`);
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    bar.setAttribute("aria-valuenow", String(material.progressPercent));
    bar.querySelector("span").style.setProperty("--progress", `${material.progressPercent}%`);
    detailsDialog.showModal();
  }

  async function loadLibrary() {
    loadState = "loading";
    loadError = "";
    render();
    try {
      const [loadedMaterials, loadedCollections] = await Promise.all([
        apiRequest("/api/library/materials"),
        apiRequest("/api/library/collections")
      ]);
      if (!Array.isArray(loadedMaterials) || !Array.isArray(loadedCollections)) {
        throw new TypeError("The library response had an unexpected format.");
      }
      materials = loadedMaterials;
      collections = loadedCollections;
      renderCollectionOptions();
      loadState = "ready";
      render();
      return true;
    } catch (error) {
      console.error("MELIO could not load your library materials.", error);
      loadState = "error";
      loadError = error instanceof ApiError ? error.message : "Please try again in a moment.";
      render();
      return false;
    }
  }

  async function updateFavorite(id, isFavorite) {
    try {
      const updated = await apiRequest(`/api/library/materials/${encodeURIComponent(id)}/favorite`, {
        method: "PATCH",
        body: JSON.stringify({ isFavorite })
      });
      materials = materials.map((material) => material.id === id ? updated : material);
      render();
      showFeedback(isFavorite ? "Added to your favorites." : "Removed from your favorites.");
      return updated;
    } catch (error) {
      console.error("MELIO could not update this favorite.", error);
      showFeedback(error instanceof ApiError ? error.message : "Could not update this favorite. Try again.", true);
      return null;
    }
  }

  async function downloadMaterial(material) {
    if (!material.hasFile) return;
    try {
      const blob = await apiRequest(`/api/library/materials/${encodeURIComponent(material.id)}/download`, {
        responseType: "blob"
      });
      if (!(blob instanceof Blob)) throw new TypeError("The library download did not return a file.");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = material.originalFileName || "library-material";
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showFeedback(`Downloaded ${material.originalFileName || "your material"}.`);
    } catch (error) {
      console.error("MELIO could not download this material.", error);
      showFeedback(error instanceof ApiError ? error.message : "Could not download this material. Try again.", true);
    }
  }

  async function deleteMaterial(id) {
    const material = materials.find((item) => item.id === id);
    if (!material || !window.confirm(`Remove “${material.title}” and its file from your library?`)) return;
    try {
      await apiRequest(`/api/library/materials/${encodeURIComponent(id)}`, { method: "DELETE" });
      materials = materials.filter((item) => item.id !== id);
      if (detailsDialog.open && detailsId === id) detailsDialog.close();
      render();
      showFeedback("Material removed from your library.");
    } catch (error) {
      console.error("MELIO could not delete this material.", error);
      showFeedback(error instanceof ApiError ? error.message : "Could not remove this material. Try again.", true);
    }
  }

  async function saveMaterial(event) {
    event.preventDefault();
    if (!bookForm.reportValidity()) return;

    const formData = new FormData(bookForm);
    const tags = parseTags(String(formData.get("Tags") || ""));
    formData.delete("Tags");
    for (const tag of tags) formData.append("Tags", tag);
    if (!formData.get("CollectionId")) formData.delete("CollectionId");

    saveButton.disabled = true;
    saveButton.textContent = "Saving…";
    showEditorFeedback("");
    try {
      if (editingId) {
        const updated = {
          title: String(formData.get("Title")).trim(),
          author: String(formData.get("Author") || "").trim() || null,
          description: String(formData.get("Description") || "").trim(),
          category: String(formData.get("Category")),
          status: String(formData.get("Status")),
          progressPercent: Number(formData.get("ProgressPercent")),
          collectionId: formData.get("CollectionId") || null,
          tags
        };
        await apiRequest(`/api/library/materials/${encodeURIComponent(editingId)}`, {
          method: "PUT",
          body: JSON.stringify(updated)
        });
      } else {
        const file = fileInput.files[0];
        if (!file) {
          showEditorFeedback("Choose a file to add this material.");
          return;
        }
        if (file.size > MAX_FILE_SIZE_BYTES) {
          showEditorFeedback("Files must be 25 MiB or smaller.");
          return;
        }
        await apiRequest("/api/library/materials", { method: "POST", body: formData });
      }

      editorDialog.close();
      const loaded = await loadLibrary();
      if (loaded) showFeedback(editingId ? "Your material has been updated." : "Your material has been added.");
    } catch (error) {
      console.error("MELIO could not save this material.", error);
      showEditorFeedback(error instanceof ApiError ? error.message : "Could not save this material. Try again.");
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Save material";
    }
  }

  async function importLegacyBooks() {
    if (legacyBooks.length === 0) return;
    legacyImportButton.disabled = true;
    legacyImportButton.textContent = "Importing…";
    try {
      let importedCount = 0;
      let alreadyImportedCount = 0;
      for (let offset = 0; offset < legacyBooks.length; offset += 500) {
        const result = await apiRequest("/api/library/materials/import-legacy", {
          method: "POST",
          body: JSON.stringify({ materials: legacyBooks.slice(offset, offset + 500) })
        });
        importedCount += result.importedCount;
        alreadyImportedCount += result.alreadyImportedCount;
      }
      legacyImportDismissed = true;
      const preferenceSaved = writeStoredData(legacyImportKey, true);
      legacyBanner.hidden = true;
      const loaded = await loadLibrary();
      if (loaded) {
        const message = `Imported ${importedCount} book${importedCount === 1 ? "" : "s"}; ${alreadyImportedCount} were already in your account. The browser copy remains saved.`;
        showFeedback(preferenceSaved
          ? message
          : `${message} This reminder may appear again because your browser could not save the import preference.`,
        !preferenceSaved);
      }
    } catch (error) {
      console.error("MELIO could not import the saved browser books.", error);
      showFeedback(error instanceof ApiError
        ? error.message
        : "Could not import the saved books. Your browser copy is unchanged.", true);
    } finally {
      legacyImportButton.disabled = false;
      legacyImportButton.textContent = "Import saved books";
    }
  }

  page.querySelector("[data-add-material]").addEventListener("click", () => openEditor());
  page.querySelector("[data-empty-add-material]").addEventListener("click", () => openEditor());
  search.addEventListener("input", render);
  page.querySelectorAll("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      render();
    });
  });
  page.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      viewMode = button.dataset.view;
      const saved = writeStoredData(VIEW_KEY, viewMode);
      render();
      if (!saved) showFeedback("Your view changed, but this browser could not remember it.", true);
    });
  });
  page.querySelectorAll("[data-clear-filters]").forEach((button) => {
    button.addEventListener("click", () => {
      search.value = "";
      activeFilter = "all";
      render();
      search.focus();
    });
  });

  progressInput.addEventListener("input", () => {
    progressOutput.textContent = `${progressInput.value}%`;
  });
  bookForm.addEventListener("submit", saveMaterial);
  page.querySelectorAll("[data-close-editor]").forEach((button) => {
    button.addEventListener("click", () => editorDialog.close());
  });
  page.querySelectorAll("[data-close-details]").forEach((button) => {
    button.addEventListener("click", () => detailsDialog.close());
  });
  page.querySelector("[data-details-edit]").addEventListener("click", () => {
    const material = materials.find((item) => item.id === detailsId);
    detailsDialog.close();
    if (material) openEditor(material);
  });
  page.querySelector("[data-details-favorite]").addEventListener("click", async () => {
    const material = materials.find((item) => item.id === detailsId);
    if (!material) return;
    const updated = await updateFavorite(material.id, !material.isFavorite);
    if (updated && detailsDialog.open) openDetails(updated);
  });
  page.querySelector("[data-details-download]").addEventListener("click", () => {
    const material = materials.find((item) => item.id === detailsId);
    if (material) void downloadMaterial(material);
  });
  detailsDialog.addEventListener("close", () => {
    detailsId = null;
  });
  page.querySelector("[data-library-retry]").addEventListener("click", () => {
    void loadLibrary();
  });
  legacyImportButton.addEventListener("click", () => {
    void importLegacyBooks();
  });

  render();
  void loadLibrary();
}

startAppPage({
  templateId: "library-template",
  activePage: "library",
  pageName: "My Library",
  initialize: initializeLibrary
});
