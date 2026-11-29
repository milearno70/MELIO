import { icon } from "../components/icons.js";
import { apiRequest, ApiError } from "../api.js";
import { readStoredData, writeStoredData } from "../core/storage.js";
import { startAppPage } from "../core/page-shell.js";

const STORAGE_KEY = "library-books";
const VIEW_KEY = "library-view";
const VIEW_MODES = ["bookshelf", "grid", "list"];
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024;
const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const PDFJS_ASSET_URL = new URL("../../assets/vendor/pdfjs-6.5.438/", import.meta.url);
const PDFJS_MODULE_URL = new URL("pdf.min.mjs", PDFJS_ASSET_URL);
const PDFJS_WORKER_URL = new URL("pdf.worker.mjs", PDFJS_ASSET_URL);
const READER_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DOCX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DOCX_PREVIEW_ASSET_URL = new URL("../../assets/vendor/docx-preview-0.4.1/", import.meta.url);
const DOCX_PREVIEW_SCRIPT_URL = new URL("docx-preview.min.js", DOCX_PREVIEW_ASSET_URL);
const JSZIP_SCRIPT_URL = new URL("jszip-3.10.2.min.js", DOCX_PREVIEW_ASSET_URL);
const DOCX_PREVIEW_ALLOWED_ELEMENTS = new Set([
  "BLOCKQUOTE", "BR", "CAPTION", "CODE", "COL", "COLGROUP", "DIV", "EM",
  "H1", "H2", "H3", "H4", "H5", "H6", "HR", "IMG", "LI", "OL", "P",
  "PRE", "SECTION", "SPAN", "STRONG", "SUB", "SUP", "TABLE", "TBODY",
  "TD", "TFOOT", "TH", "THEAD", "TR", "U", "UL"
]);
const DOCX_PREVIEW_BLOCKED_ELEMENTS = new Set([
  "APPLET", "AUDIO", "BASE", "BUTTON", "CANVAS", "EMBED", "FORM", "FRAME",
  "IFRAME", "INPUT", "LINK", "MATH", "META", "OBJECT", "SCRIPT", "SOURCE",
  "STYLE", "SVG", "TRACK", "VIDEO"
]);
const DOCX_PREVIEW_MAX_NODES = 100000;
const DOCX_PREVIEW_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const DOCX_PREVIEW_MAX_TOTAL_IMAGE_BYTES = 10 * 1024 * 1024;
const COVER_FILE_MIME_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp"
};
const COVER_MANIFEST_URL = new URL("../../assets/images/covers/covers.json", import.meta.url);
const COVER_DIRECTORY_URL = new URL("./", COVER_MANIFEST_URL);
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

function sanitizeDocxPreview(container) {
  let nodeCount = 0;
  let totalImageBytes = 0;
  const pending = Array.from(container.childNodes);

  while (pending.length > 0) {
    const node = pending.pop();
    nodeCount += 1;
    if (nodeCount > DOCX_PREVIEW_MAX_NODES) {
      throw new Error("This document is too complex to preview safely.");
    }
    if (node.nodeType === Node.TEXT_NODE) continue;
    if (node.nodeType !== Node.ELEMENT_NODE) {
      node.remove();
      continue;
    }

    const tagName = node.tagName.toUpperCase();
    if (DOCX_PREVIEW_BLOCKED_ELEMENTS.has(tagName)) {
      node.remove();
      continue;
    }
    if (!DOCX_PREVIEW_ALLOWED_ELEMENTS.has(tagName)) {
      const children = Array.from(node.childNodes);
      const replacement = document.createDocumentFragment();
      for (const child of children) replacement.append(child);
      node.replaceWith(replacement);
      for (let index = children.length - 1; index >= 0; index -= 1) {
        pending.push(children[index]);
      }
      continue;
    }

    let safeImageSource = null;
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase();
      if (tagName === "IMG" && name === "src") {
        const match = /^data:image\/(?:png|jpeg|gif|webp);base64,([a-z0-9+/]+={0,2})$/i.exec(attribute.value);
        if (match && match[1].length % 4 === 0) {
          const padding = match[1].endsWith("==") ? 2 : match[1].endsWith("=") ? 1 : 0;
          const imageBytes = match[1].length * 3 / 4 - padding;
          if (imageBytes <= DOCX_PREVIEW_MAX_IMAGE_BYTES &&
              totalImageBytes + imageBytes <= DOCX_PREVIEW_MAX_TOTAL_IMAGE_BYTES) {
            safeImageSource = attribute.value;
            totalImageBytes += imageBytes;
          }
        }
      } else if (tagName === "IMG" && name === "alt" && attribute.value.length <= 500) {
        continue;
      } else if ((tagName === "TD" || tagName === "TH") &&
          (name === "colspan" || name === "rowspan") &&
          /^(?:[1-9]|[1-4]\d|50)$/.test(attribute.value)) {
        continue;
      } else if (tagName === "OL" && name === "start" && /^\d{1,5}$/.test(attribute.value)) {
        continue;
      } else if (name === "dir" && ["ltr", "rtl", "auto"].includes(attribute.value.toLowerCase())) {
        continue;
      }
      node.removeAttribute(attribute.name);
    }

    if (tagName === "IMG") {
      if (!safeImageSource) {
        node.remove();
        continue;
      }
      node.setAttribute("src", safeImageSource);
    }

    const children = Array.from(node.childNodes);
    for (let index = children.length - 1; index >= 0; index -= 1) {
      pending.push(children[index]);
    }
  }
}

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

async function loadCoverTemplates() {
  const response = await fetch(COVER_MANIFEST_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error("The cover template manifest could not be loaded.");
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new TypeError("The cover template manifest must be a list.");

  const ids = new Set();
  return entries.map((entry) => {
    if (!entry ||
        typeof entry.id !== "string" ||
        !/^[a-z0-9][a-z0-9-]{0,79}$/.test(entry.id) ||
        ids.has(entry.id) ||
        typeof entry.name !== "string" ||
        !entry.name.trim() ||
        entry.name.length > 100 ||
        typeof entry.src !== "string") {
      throw new TypeError("The cover template manifest contains an invalid entry.");
    }

    const url = new URL(entry.src, COVER_DIRECTORY_URL);
    if (url.origin !== COVER_DIRECTORY_URL.origin ||
        !url.pathname.startsWith(COVER_DIRECTORY_URL.pathname) ||
        !/\.(?:jpe?g|png|webp)$/i.test(url.pathname)) {
      throw new TypeError("Cover templates must be image files inside the covers folder.");
    }

    ids.add(entry.id);
    return { id: entry.id, name: entry.name.trim(), src: url.href };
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
  const readingDashboard = page.querySelector("[data-reading-dashboard]");
  const recentMaterials = page.querySelector("[data-dashboard-recently-opened]");
  const recentEmptyState = page.querySelector("[data-dashboard-recent-empty]");
  const continueMaterials = page.querySelector("[data-dashboard-continue-reading]");
  const continueEmptyState = page.querySelector("[data-dashboard-continue-empty]");
  const editorDialog = page.querySelector("[data-editor-dialog]");
  const detailsDialog = page.querySelector("[data-details-dialog]");
  const bookForm = page.querySelector("[data-book-form]");
  const progressInput = bookForm.elements.namedItem("ProgressPercent");
  const progressOutput = page.querySelector("[data-progress-output]");
  const collectionSelect = bookForm.elements.namedItem("CollectionId");
  const fileInput = bookForm.elements.namedItem("File");
  const editorFeedback = page.querySelector("[data-editor-feedback]");
  const saveButton = page.querySelector("[data-save-material]");
  const coverSelection = bookForm.elements.namedItem("CoverSelection");
  const coverTemplateOptions = page.querySelector("[data-cover-template-options]");
  const coverFileInput = page.querySelector("[data-cover-file]");
  const coverFileField = page.querySelector("[data-cover-file-field]");
  const coverPreviewImage = page.querySelector("[data-cover-preview-image]");
  const coverPreviewDefault = page.querySelector("[data-cover-preview-default]");
  const coverFeedback = page.querySelector("[data-cover-feedback]");
  const readerDialog = page.querySelector("[data-reader-dialog]");
  const readerTitle = page.querySelector("[data-reader-title]");
  const readerSubtitle = page.querySelector("[data-reader-subtitle]");
  const readerStatus = page.querySelector("[data-reader-status]");
  const readerPdfControls = page.querySelector("[data-reader-pdf-controls]");
  const readerDocumentElement = page.querySelector("[data-reader-document]");
  const readerPageSurface = page.querySelector("[data-reader-page-surface]");
  const readerCanvas = page.querySelector("[data-reader-canvas]");
  const readerTextLayerElement = page.querySelector("[data-reader-text-layer]");
  const readerHighlightLayer = page.querySelector("[data-reader-highlight-layer]");
  const readerTextPreview = page.querySelector("[data-reader-text-preview]");
  const readerImagePreview = page.querySelector("[data-reader-image-preview]");
  const readerDocxNote = page.querySelector("[data-reader-docx-note]");
  const readerDocxPreview = page.querySelector("[data-reader-docx-preview]");
  const readerDownloadOnly = page.querySelector("[data-reader-download-only]");
  const readerAnnotationsSection = page.querySelector("[data-reader-annotations]");
  const readerAnnotationList = page.querySelector("[data-reader-annotation-list]");
  const readerNoteForm = page.querySelector("[data-reader-note-form]");
  const readerNoteInput = readerNoteForm.elements.namedItem("ReaderNote");
  const readerNoteLabel = page.querySelector("[data-reader-note-label]");
  const readerNoteSave = page.querySelector("[data-reader-note-save]");
  const readerNoteCancel = page.querySelector("[data-reader-note-cancel]");
  const readerPageInput = page.querySelector("[data-reader-page]");
  const readerPageCount = page.querySelector("[data-reader-page-count]");
  const readerZoomLabel = page.querySelector("[data-reader-zoom]");
  const readerHighlightButton = page.querySelector("[data-reader-highlight]");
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
  let coverTemplates = [];
  const coverTemplatesById = new Map();
  const customCoverUrls = new Map();
  const pendingCoverLoads = new Map();
  const coverLoadEpochs = new Map();
  let localCoverPreviewUrl = null;
  let editorPreviewGeneration = 0;
  let readerMaterial = null;
  let readerGeneration = 0;
  let readerPdfModulePromise = null;
  let readerDocxPreviewPromise = null;
  let readerPdfLoadingTask = null;
  let readerPdfDocument = null;
  let readerPdfRenderTask = null;
  let readerTextLayer = null;
  let readerPageNumber = 1;
  let readerZoom = 1;
  let readerAnnotations = [];
  let readerImageObjectUrl = null;
  let readerHasSelectableText = false;
  let readerEditingNoteId = null;
  let readerProgressTimer = null;
  let readerProgressSnapshot = null;
  let readerProgressInFlight = false;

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

  function showCoverFeedback(message) {
    coverFeedback.textContent = message;
    coverFeedback.hidden = !message;
  }

  function updateCoverTemplateOptions() {
    coverTemplateOptions.replaceChildren();
    coverTemplatesById.clear();
    for (const template of coverTemplates) {
      coverTemplatesById.set(template.id, template);
      const option = document.createElement("option");
      option.value = `template:${template.id}`;
      option.textContent = template.name;
      coverTemplateOptions.append(option);
    }
  }

  function clearLocalCoverPreview() {
    if (localCoverPreviewUrl) {
      URL.revokeObjectURL(localCoverPreviewUrl);
      localCoverPreviewUrl = null;
    }
  }

  function invalidateCustomCover(materialId) {
    coverLoadEpochs.set(materialId, (coverLoadEpochs.get(materialId) || 0) + 1);
    const cachedUrl = customCoverUrls.get(materialId);
    if (cachedUrl) {
      URL.revokeObjectURL(cachedUrl);
      customCoverUrls.delete(materialId);
    }
  }

  async function loadCustomCoverUrl(materialId) {
    const cachedUrl = customCoverUrls.get(materialId);
    if (cachedUrl) return cachedUrl;

    const epoch = coverLoadEpochs.get(materialId) || 0;
    const requestKey = `${materialId}:${epoch}`;
    if (!pendingCoverLoads.has(requestKey)) {
      const request = apiRequest(`/api/library/materials/${encodeURIComponent(materialId)}/cover`, {
        responseType: "blob"
      }).then((blob) => {
        if (!(blob instanceof Blob) || !Object.values(COVER_FILE_MIME_TYPES).includes(blob.type)) {
          throw new TypeError("The API returned an unsupported cover image.");
        }

        const url = URL.createObjectURL(blob);
        if ((coverLoadEpochs.get(materialId) || 0) !== epoch) {
          URL.revokeObjectURL(url);
          return null;
        }

        const previousUrl = customCoverUrls.get(materialId);
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        customCoverUrls.set(materialId, url);
        return url;
      }).finally(() => pendingCoverLoads.delete(requestKey));
      pendingCoverLoads.set(requestKey, request);
    }

    return pendingCoverLoads.get(requestKey);
  }

  function showDefaultCoverPreview() {
    coverPreviewImage.hidden = true;
    coverPreviewImage.removeAttribute("src");
    coverPreviewImage.alt = "";
    coverPreviewDefault.hidden = false;
  }

  function showCoverImagePreview(src, alt = "") {
    coverPreviewImage.src = src;
    coverPreviewImage.alt = alt;
    coverPreviewImage.hidden = false;
    coverPreviewDefault.hidden = true;
  }

  function updateCoverPreview(material = null) {
    const generation = ++editorPreviewGeneration;
    const choice = coverSelection.value;
    const selectedFile = coverFileInput.files[0];
    coverFileField.hidden = choice !== "custom";
    showCoverFeedback("");
    clearLocalCoverPreview();

    if (choice === "default") {
      showDefaultCoverPreview();
      return;
    }

    if (choice.startsWith("template:")) {
      const template = coverTemplatesById.get(choice.slice("template:".length));
      if (!template) {
        showDefaultCoverPreview();
        showCoverFeedback("That built-in cover is no longer available. Choose another cover.");
        return;
      }
      showCoverImagePreview(template.src, `Preview of ${template.name}`);
      return;
    }

    if (selectedFile) {
      const extension = `.${selectedFile.name.split(".").pop().toLowerCase()}`;
      if (!Object.prototype.hasOwnProperty.call(COVER_FILE_MIME_TYPES, extension)) {
        coverFileInput.value = "";
        showDefaultCoverPreview();
        showCoverFeedback("Choose a JPG, PNG or WEBP image.");
        return;
      }
      if (selectedFile.size <= 0 || selectedFile.size > MAX_COVER_SIZE_BYTES) {
        coverFileInput.value = "";
        showDefaultCoverPreview();
        showCoverFeedback("Cover images must be between 1 byte and 5 MiB.");
        return;
      }
      localCoverPreviewUrl = URL.createObjectURL(selectedFile);
      showCoverImagePreview(localCoverPreviewUrl, "Preview of your custom cover");
      return;
    }

    if (material?.coverType === "Custom") {
      showDefaultCoverPreview();
      loadCustomCoverUrl(material.id).then((url) => {
        if (generation === editorPreviewGeneration && coverSelection.value === "custom" && url) {
          showCoverImagePreview(url, "Preview of your current custom cover");
        }
      }).catch((error) => {
        console.error("MELIO could not load this cover preview.", error);
        if (generation === editorPreviewGeneration) {
          showCoverFeedback(error instanceof ApiError ? error.message : "Could not load the current cover preview.");
        }
      });
      return;
    }

    showDefaultCoverPreview();
    showCoverFeedback("Choose an image file to use a custom cover.");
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

  function renderDashboardItem(material, isRecent) {
    const item = document.createElement("article");
    item.className = "reading-dashboard__item";

    const mark = document.createElement("span");
    mark.className = "reading-dashboard__item-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = material.contentType === "application/pdf" ? "▤" : "✎";

    const details = document.createElement("div");
    details.className = "reading-dashboard__item-details";
    const title = document.createElement("strong");
    title.className = "reading-dashboard__item-title";
    title.textContent = material.title;
    const subtitle = document.createElement("span");
    subtitle.className = "reading-dashboard__item-subtitle";
    subtitle.textContent = `${material.category} · ${formatStatus(material.status)}`;
    details.append(title, subtitle);

    const action = document.createElement("button");
    action.type = "button";
    action.className = "btn btn-soft btn-small reading-dashboard__item-action";
    const canPreview = Boolean(material.hasFile && getReaderContentKind(material));
    action.textContent = canPreview ? (isRecent ? "Open" : "Continue") : "Details";
    action.setAttribute("aria-label", `${canPreview ? "Open" : "View details for"} ${material.title}`);
    action.addEventListener("click", () => {
      if (canPreview) {
        void openMaterialReader(material);
      } else {
        openDetails(material.id);
      }
    });

    item.append(mark, details, action);
    if (material.status === "Reading" || material.progressPercent > 0) {
      const progress = document.createElement("div");
      progress.className = "reading-dashboard__item-progress";
      const track = makeProgressTrack(material);
      const percent = document.createElement("span");
      percent.textContent = `${material.progressPercent}%`;
      progress.append(track, percent);
      item.append(progress);
    }

    if (isRecent) {
      const openedAt = document.createElement("time");
      openedAt.className = "reading-dashboard__item-date";
      openedAt.dateTime = material.lastOpenedAt;
      openedAt.textContent = `Opened ${formatDate(material.lastOpenedAt)}`;
      item.append(openedAt);
    }

    return item;
  }

  function renderReadingDashboard() {
    const inProgress = materials.filter((material) => material.status === "Reading");
    const averageProgress = inProgress.length
      ? Math.round(inProgress.reduce((sum, material) => sum + material.progressPercent, 0) / inProgress.length)
      : 0;
    page.querySelector("[data-dashboard-total]").textContent = String(materials.length);
    page.querySelector("[data-dashboard-completed]").textContent =
      String(materials.filter((material) => material.status === "Completed").length);
    page.querySelector("[data-dashboard-favorites]").textContent =
      String(materials.filter((material) => material.isFavorite).length);
    page.querySelector("[data-dashboard-progress]").textContent = `${averageProgress}%`;
    page.querySelector("[data-dashboard-progress-note]").textContent = inProgress.length
      ? `Across ${inProgress.length} ${inProgress.length === 1 ? "material" : "materials"} in progress`
      : "No materials in progress";

    const recentlyOpened = materials
      .filter((material) => Number.isFinite(Date.parse(material.lastOpenedAt)))
      .sort((first, second) => Date.parse(second.lastOpenedAt) - Date.parse(first.lastOpenedAt))
      .slice(0, 4);
    recentMaterials.replaceChildren(...recentlyOpened.map((material) => renderDashboardItem(material, true)));
    recentEmptyState.hidden = recentlyOpened.length > 0;

    const continueReading = [...inProgress]
      .sort((first, second) =>
        (Date.parse(second.lastOpenedAt) || Date.parse(second.updatedAt) || 0) -
        (Date.parse(first.lastOpenedAt) || Date.parse(first.updatedAt) || 0))
      .slice(0, 4);
    continueMaterials.replaceChildren(...continueReading.map((material) => renderDashboardItem(material, false)));
    continueEmptyState.hidden = continueReading.length > 0;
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

  function applyCoverImage(material, cover) {
    let imageSource = null;
    let imagePromise = null;

    if (material.coverType === "Template") {
      const template = coverTemplatesById.get(material.coverTemplateId);
      if (!template) {
        console.error(`MELIO could not find the saved cover template for material ${material.id}.`);
        return;
      }
      imageSource = template.src;
    } else if (material.coverType === "Custom") {
      imagePromise = loadCustomCoverUrl(material.id);
    } else {
      return;
    }

    const image = document.createElement("img");
    image.className = "book-card__cover-image";
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    image.loading = "lazy";
    image.decoding = "async";
    cover.prepend(image);
    cover.classList.add("book-card__cover--image");

    if (imageSource) {
      image.src = imageSource;
    } else {
      imagePromise.then((source) => {
        if (source && image.isConnected) image.src = source;
      }).catch((error) => {
        console.error("MELIO could not load a custom cover.", error);
        showFeedback(error instanceof ApiError ? error.message : "A custom cover could not be loaded.", true);
      });
    }
    image.addEventListener("error", () => {
      cover.classList.remove("book-card__cover--image");
      image.remove();
      showFeedback("A cover image could not be displayed. Choose another cover in the material editor.", true);
    });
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
    applyCoverImage(material, cover);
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
    readingDashboard.hidden = !isReady;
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
    if (isReady) renderReadingDashboard();
  }

  function openEditor(material = null) {
    editorPreviewGeneration += 1;
    clearLocalCoverPreview();
    editingId = material ? material.id : null;
    bookForm.reset();
    showEditorFeedback("");
    showCoverFeedback("");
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
    const savedTemplateValue = material?.coverType === "Template"
      ? `template:${material.coverTemplateId}`
      : null;
    if (savedTemplateValue &&
        !coverTemplatesById.has(material.coverTemplateId) &&
        !Array.from(coverTemplateOptions.options).some((option) => option.value === savedTemplateValue)) {
      const option = document.createElement("option");
      option.value = savedTemplateValue;
      option.textContent = "Unavailable built-in cover";
      coverTemplateOptions.append(option);
    }
    coverSelection.value = material?.coverType === "Custom"
      ? "custom"
      : material?.coverType === "Template"
        ? `template:${material.coverTemplateId}`
        : "default";
    updateCoverPreview(material);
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
    const previewKind = getReaderContentKind(material);
    const contentType = typeof material.contentType === "string"
      ? material.contentType.split(";")[0].trim().toLowerCase()
      : "";
    const isPowerPointDocument = contentType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    page.querySelector("[data-details-file]").textContent = material.hasFile
      ? previewKind === "docx"
        ? `${material.originalFileName || "Word document"} · preview available`
        : isPowerPointDocument
          ? `${material.originalFileName || "PowerPoint document"} · download-only`
        : material.originalFileName || "File attached"
      : "Details only — no file attached";
    const favorite = page.querySelector("[data-details-favorite]");
    favorite.setAttribute("aria-pressed", String(material.isFavorite));
    favorite.textContent = material.isFavorite ? "Remove from favorites" : "Add to favorites";
    page.querySelector("[data-details-download]").hidden = !material.hasFile;
    const openButton = page.querySelector("[data-details-open]");
    openButton.hidden = !previewKind;
    openButton.textContent = previewKind === "pdf"
      ? "Read PDF"
      : previewKind === "docx" ? "Preview DOCX" : "Preview material";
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
      try {
        coverTemplates = await loadCoverTemplates();
      } catch (error) {
        console.error("MELIO could not load the built-in cover templates.", error);
        coverTemplates = [];
        showFeedback("Built-in cover templates are unavailable. Default and custom covers are still ready to use.", true);
      }
      updateCoverTemplateOptions();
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

  function getReaderContentKind(material) {
    if (!material) return null;
    const contentType = typeof material.contentType === "string"
      ? material.contentType.split(";")[0].trim().toLowerCase()
      : "";
    if (contentType === "application/pdf") return "pdf";
    if (contentType === DOCX_CONTENT_TYPE) return "docx";
    if (contentType === "text/plain") return "text";
    if (READER_IMAGE_MIME_TYPES.has(contentType)) return "image";
    return null;
  }

  function setReaderStatus(message, isError = false) {
    readerStatus.textContent = message;
    readerStatus.classList.toggle("is-error", isError);
    readerStatus.setAttribute("role", isError ? "alert" : "status");
  }

  function loadPdfJs() {
    if (!readerPdfModulePromise) {
      readerPdfModulePromise = import(PDFJS_MODULE_URL.href).then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL.href;
        return pdfjs;
      }).catch((error) => {
        readerPdfModulePromise = null;
        throw error;
      });
    }
    return readerPdfModulePromise;
  }

  function loadLocalScript(scriptUrl) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = scriptUrl.href;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error("A local DOCX preview component could not be loaded."));
      };
      document.head.append(script);
    });
  }

  function loadDocxPreview() {
    if (!readerDocxPreviewPromise) {
      readerDocxPreviewPromise = loadLocalScript(JSZIP_SCRIPT_URL)
        .then(() => loadLocalScript(DOCX_PREVIEW_SCRIPT_URL))
        .then(() => {
          if (typeof window.JSZip !== "function" ||
              typeof window.docx?.renderAsync !== "function") {
            throw new TypeError("The local DOCX preview components are unavailable.");
          }
          return window.docx;
        })
        .catch((error) => {
          readerDocxPreviewPromise = null;
          throw error;
        });
    }
    return readerDocxPreviewPromise;
  }

  function updateReaderControls() {
    if (!readerPdfDocument) return;
    readerPageInput.min = "1";
    readerPageInput.max = String(readerPdfDocument.numPages);
    readerPageInput.value = String(readerPageNumber);
    readerPageCount.textContent = `of ${readerPdfDocument.numPages}`;
    readerZoomLabel.textContent = `${Math.round(readerZoom * 100)}%`;
    page.querySelector("[data-reader-previous]").disabled = readerPageNumber <= 1;
    page.querySelector("[data-reader-next]").disabled = readerPageNumber >= readerPdfDocument.numPages;
  }

  function renderSavedHighlights() {
    readerHighlightLayer.replaceChildren();
    for (const annotation of readerAnnotations) {
      if (annotation.kind !== "Highlight" || annotation.pageNumber !== readerPageNumber) continue;

      let rectangles;
      try {
        rectangles = JSON.parse(annotation.boundsJson);
      } catch (error) {
        console.error("MELIO could not parse a saved highlight position.", error);
        continue;
      }
      if (!Array.isArray(rectangles)) continue;

      for (const rectangle of rectangles.slice(0, 50)) {
        if (!Array.isArray(rectangle) || rectangle.length !== 4) continue;
        const [x, y, width, height] = rectangle.map(Number);
        if (![x, y, width, height].every(Number.isFinite) ||
            x < 0 || y < 0 || width <= 0 || height <= 0 ||
            x + width > 1.001 || y + height > 1.001) {
          continue;
        }

        const mark = document.createElement("span");
        mark.className = "reader-saved-highlight";
        mark.style.left = `${x * 100}%`;
        mark.style.top = `${y * 100}%`;
        mark.style.width = `${width * 100}%`;
        mark.style.height = `${height * 100}%`;
        readerHighlightLayer.append(mark);
      }
    }
  }

  async function renderPdfPage() {
    if (!readerPdfDocument) return;
    const generation = readerGeneration;
    readerPdfRenderTask?.cancel();
    readerTextLayer?.cancel();
    readerPdfRenderTask = null;
    readerTextLayer = null;

    const pdfPage = await readerPdfDocument.getPage(readerPageNumber);
    if (generation !== readerGeneration || !readerPdfDocument) return;

    const baseViewport = pdfPage.getViewport({ scale: 1 });
    const availableWidth = Math.max(240, readerDocumentElement.clientWidth - 32);
    const fitScale = Math.min(1, availableWidth / baseViewport.width);
    const viewport = pdfPage.getViewport({ scale: fitScale * readerZoom });
    const outputScale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.ceil(viewport.width);
    const height = Math.ceil(viewport.height);
    readerPageSurface.style.width = `${width}px`;
    readerPageSurface.style.height = `${height}px`;
    readerCanvas.width = Math.ceil(width * outputScale);
    readerCanvas.height = Math.ceil(height * outputScale);
    readerCanvas.style.width = `${width}px`;
    readerCanvas.style.height = `${height}px`;

    const context = readerCanvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("This browser could not prepare the PDF page canvas.");
    readerTextLayerElement.replaceChildren();
    const textContent = await pdfPage.getTextContent();
    if (generation !== readerGeneration) return;
    readerHasSelectableText = textContent.items.some(
      (item) => typeof item.str === "string" && item.str.trim().length > 0
    );
    const pdfjs = await loadPdfJs();
    readerTextLayerElement.style.setProperty("--total-scale-factor", String(viewport.scale));
    readerTextLayer = new pdfjs.TextLayer({
      textContentSource: textContent,
      container: readerTextLayerElement,
      viewport
    });
    readerPdfRenderTask = pdfPage.render({
      canvasContext: context,
      viewport,
      transform: outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0]
    });
    const textLayerTask = readerTextLayer.render();

    try {
      await Promise.all([readerPdfRenderTask.promise, textLayerTask]);
    } catch (error) {
      if (error?.name === "RenderingCancelledException" || generation !== readerGeneration) return;
      throw error;
    }
    if (generation !== readerGeneration) return;

    updateReaderControls();
    renderSavedHighlights();
    readerHighlightButton.disabled = !readerHasSelectableText;
    setReaderStatus(readerHasSelectableText
      ? `Page ${readerPageNumber} of ${readerPdfDocument.numPages}. Select text to highlight it.`
      : `Page ${readerPageNumber} of ${readerPdfDocument.numPages} has no selectable text; highlights are unavailable on this page.`);
  }

  async function goToReaderPage(pageNumber) {
    if (!readerPdfDocument) return;
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > readerPdfDocument.numPages) {
      setReaderStatus(`Enter a page from 1 to ${readerPdfDocument.numPages}.`, true);
      return;
    }
    readerPageNumber = pageNumber;
    updateReaderControls();
    try {
      await renderPdfPage();
      scheduleReaderProgressSave();
    } catch (error) {
      console.error("MELIO could not render this PDF page.", error);
      setReaderStatus("This page could not be displayed. Try another page or reopen the material.", true);
    }
  }

  function scheduleReaderProgressSave() {
    if (!readerMaterial || !readerPdfDocument) return;
    readerProgressSnapshot = {
      materialId: readerMaterial.id,
      currentPage: readerPageNumber,
      totalPages: readerPdfDocument.numPages
    };
    if (readerProgressTimer !== null) window.clearTimeout(readerProgressTimer);
    readerProgressTimer = window.setTimeout(() => {
      readerProgressTimer = null;
      void flushReaderProgress();
    }, 500);
  }

  async function flushReaderProgress() {
    if (readerProgressTimer !== null) {
      window.clearTimeout(readerProgressTimer);
      readerProgressTimer = null;
    }
    if (readerProgressInFlight || !readerProgressSnapshot) return;

    const snapshot = readerProgressSnapshot;
    readerProgressSnapshot = null;
    readerProgressInFlight = true;
    try {
      const updated = await apiRequest(
        `/api/library/materials/${encodeURIComponent(snapshot.materialId)}/reading-progress`,
        {
          method: "PATCH",
          body: JSON.stringify({
            currentPage: snapshot.currentPage,
            totalPages: snapshot.totalPages
          })
        }
      );
      materials = materials.map((material) => material.id === updated.id ? updated : material);
      if (readerMaterial?.id === snapshot.materialId) readerMaterial = updated;
      render();
    } catch (error) {
      console.error("MELIO could not save this PDF reading position.", error);
      setReaderStatus(error instanceof ApiError
        ? `Your reading position was not saved: ${error.message}`
        : "Your reading position was not saved. Check your connection and try again.", true);
    } finally {
      readerProgressInFlight = false;
      if (readerProgressSnapshot) void flushReaderProgress();
    }
  }

  function renderReaderAnnotations() {
    readerAnnotationList.replaceChildren();
    if (readerAnnotations.length === 0) {
      const empty = document.createElement("p");
      empty.className = "book-card__date";
      empty.textContent = "No bookmarks, highlights or notes yet.";
      readerAnnotationList.append(empty);
      return;
    }

    const kindLabels = {
      Bookmark: "Bookmark",
      Highlight: "Highlight",
      Note: "Note"
    };
    for (const annotation of readerAnnotations) {
      const item = document.createElement("article");
      item.className = "reader-annotation";
      const content = document.createElement("div");
      content.className = "reader-annotation__content";
      const heading = document.createElement("strong");
      heading.textContent = `${kindLabels[annotation.kind] || "Mark"} · page ${annotation.pageNumber}`;
      content.append(heading);
      if (annotation.text) {
        const text = document.createElement("p");
        text.textContent = annotation.text;
        content.append(text);
      }

      const actions = document.createElement("div");
      actions.className = "reader-annotation__actions";
      const jump = document.createElement("button");
      jump.type = "button";
      jump.className = "btn btn-soft";
      jump.textContent = "Go";
      jump.setAttribute("aria-label", `Go to page ${annotation.pageNumber}`);
      jump.addEventListener("click", () => void goToReaderPage(annotation.pageNumber));
      actions.append(jump);

      if (annotation.kind === "Note") {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn btn-soft";
        edit.textContent = "Edit";
        edit.addEventListener("click", () => {
          readerEditingNoteId = annotation.id;
          readerNoteInput.value = annotation.text || "";
          readerNoteLabel.textContent = `Edit note on page ${annotation.pageNumber}`;
          readerNoteSave.textContent = "Update note";
          readerNoteCancel.hidden = false;
          readerNoteInput.focus();
        });
        actions.append(edit);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-soft";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => void deleteReaderAnnotation(annotation));
      actions.append(remove);
      item.append(content, actions);
      readerAnnotationList.append(item);
    }
  }

  async function createReaderAnnotation(request) {
    if (!readerMaterial) return null;
    try {
      const annotation = await apiRequest(
        `/api/library/materials/${encodeURIComponent(readerMaterial.id)}/reader-annotations`,
        { method: "POST", body: JSON.stringify(request) }
      );
      readerAnnotations = [...readerAnnotations, annotation]
        .sort((first, second) =>
          first.pageNumber - second.pageNumber ||
          Date.parse(first.createdAt) - Date.parse(second.createdAt));
      renderReaderAnnotations();
      renderSavedHighlights();
      return annotation;
    } catch (error) {
      console.error("MELIO could not save this reader annotation.", error);
      setReaderStatus(error instanceof ApiError
        ? error.message
        : "This annotation could not be saved. Try again.", true);
      return null;
    }
  }

  async function deleteReaderAnnotation(annotation) {
    if (!readerMaterial) return;
    try {
      await apiRequest(
        `/api/library/materials/${encodeURIComponent(readerMaterial.id)}/reader-annotations/${encodeURIComponent(annotation.id)}`,
        { method: "DELETE" }
      );
      readerAnnotations = readerAnnotations.filter((item) => item.id !== annotation.id);
      renderReaderAnnotations();
      renderSavedHighlights();
      setReaderStatus(`${annotation.kind} removed.`);
    } catch (error) {
      console.error("MELIO could not remove this reader annotation.", error);
      setReaderStatus(error instanceof ApiError ? error.message : "This annotation could not be removed.", true);
    }
  }

  async function saveReaderNote(event) {
    event.preventDefault();
    const text = readerNoteInput.value.trim();
    if (!readerMaterial || !readerPdfDocument || !text) {
      setReaderStatus("Write a note before saving it.", true);
      return;
    }

    const materialId = readerMaterial.id;
    const editingId = readerEditingNoteId;
    try {
      const annotation = await apiRequest(
        editingId
          ? `/api/library/materials/${encodeURIComponent(materialId)}/reader-annotations/${encodeURIComponent(editingId)}`
          : `/api/library/materials/${encodeURIComponent(materialId)}/reader-annotations`,
        {
          method: editingId ? "PUT" : "POST",
          body: JSON.stringify(editingId
            ? { text }
            : { kind: "Note", pageNumber: readerPageNumber, text })
        }
      );
      readerAnnotations = editingId
        ? readerAnnotations.map((item) => item.id === annotation.id ? annotation : item)
        : [...readerAnnotations, annotation];
      readerAnnotations.sort((first, second) =>
        first.pageNumber - second.pageNumber ||
        Date.parse(first.createdAt) - Date.parse(second.createdAt));
      readerNoteForm.reset();
      readerEditingNoteId = null;
      readerNoteLabel.textContent = "Note on this page";
      readerNoteSave.textContent = "Save note";
      readerNoteCancel.hidden = true;
      renderReaderAnnotations();
      setReaderStatus(editingId ? "Your note has been updated." : "Your note has been saved.");
    } catch (error) {
      console.error("MELIO could not save this reader note.", error);
      setReaderStatus(error instanceof ApiError ? error.message : "Your note could not be saved.", true);
    }
  }

  async function saveReaderHighlight() {
    if (!readerMaterial || !readerPdfDocument || !readerHasSelectableText) {
      setReaderStatus("This PDF page has no selectable text to highlight.", true);
      return;
    }
    const selection = window.getSelection();
    const selectedText = selection?.toString().trim() || "";
    if (!selection || selection.rangeCount === 0 || !selectedText ||
        !readerTextLayerElement.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      setReaderStatus("Select text on this PDF page before saving a highlight.", true);
      return;
    }
    if (selectedText.length > 2000) {
      setReaderStatus("Select a shorter passage (up to 2,000 characters) to highlight.", true);
      return;
    }

    const pageBounds = readerPageSurface.getBoundingClientRect();
    const rectangles = Array.from(selection.getRangeAt(0).getClientRects())
      .map((rect) => {
        const left = Math.max(0, Math.min(1, (rect.left - pageBounds.left) / pageBounds.width));
        const top = Math.max(0, Math.min(1, (rect.top - pageBounds.top) / pageBounds.height));
        const right = Math.max(left, Math.min(1, (rect.right - pageBounds.left) / pageBounds.width));
        const bottom = Math.max(top, Math.min(1, (rect.bottom - pageBounds.top) / pageBounds.height));
        return [left, top, right - left, bottom - top].map((value) => Number(value.toFixed(5)));
      })
      .filter((rect) => rect[2] > 0 && rect[3] > 0);

    if (rectangles.length === 0 || rectangles.length > 50) {
      setReaderStatus("Select a smaller passage that fits within 50 highlight lines.", true);
      return;
    }

    const annotation = await createReaderAnnotation({
      kind: "Highlight",
      pageNumber: readerPageNumber,
      text: selectedText,
      boundsJson: JSON.stringify(rectangles)
    });
    if (annotation) {
      selection.removeAllRanges();
      readerHighlightButton.disabled = true;
      setReaderStatus("Text highlight saved.");
    }
  }

  async function openMaterialReader(material) {
    const kind = getReaderContentKind(material);
    if (!material?.hasFile || !kind) return;

    readerGeneration += 1;
    const generation = readerGeneration;
    readerMaterial = material;
    readerAnnotations = [];
    readerPageNumber = 1;
    readerZoom = 1;
    readerHasSelectableText = false;
    readerEditingNoteId = null;
    readerNoteForm.reset();
    readerNoteLabel.textContent = "Note on this page";
    readerNoteSave.textContent = "Save note";
    readerNoteCancel.hidden = true;
    readerTitle.textContent = material.title;
    readerSubtitle.textContent = material.originalFileName || "Private library material";
    readerPdfControls.hidden = kind !== "pdf";
    readerDocumentElement.hidden = true;
    readerTextPreview.hidden = true;
    readerImagePreview.hidden = true;
    readerDocxNote.hidden = true;
    readerDocxPreview.hidden = true;
    readerDocxPreview.replaceChildren();
    readerDownloadOnly.hidden = true;
    readerAnnotationsSection.hidden = kind !== "pdf";
    readerAnnotationList.replaceChildren();
    setReaderStatus(kind === "pdf"
      ? "Opening your PDF…"
      : kind === "docx" ? "Preparing a safe Word preview…" : "Preparing a safe preview…");
    if (!readerDialog.open) readerDialog.showModal();
    detailsDialog.close();

    try {
      if (kind === "pdf") {
        const [blob, annotations] = await Promise.all([
          apiRequest(`/api/library/materials/${encodeURIComponent(material.id)}/content`, {
            responseType: "blob"
          }),
          apiRequest(`/api/library/materials/${encodeURIComponent(material.id)}/reader-annotations`)
        ]);
        if (generation !== readerGeneration) return;
        if (!(blob instanceof Blob) || (blob.type && blob.type !== "application/pdf")) {
          throw new TypeError("The API returned an invalid PDF preview.");
        }
        if (!Array.isArray(annotations)) throw new TypeError("The reader annotations response was invalid.");

        const pdfjs = await loadPdfJs();
        const loadingTask = pdfjs.getDocument({
          data: await blob.arrayBuffer(),
          cMapUrl: new URL("cmaps/", PDFJS_ASSET_URL).href,
          cMapPacked: true,
          iccUrl: new URL("iccs/", PDFJS_ASSET_URL).href,
          standardFontDataUrl: new URL("standard_fonts/", PDFJS_ASSET_URL).href,
          wasmUrl: new URL("wasm/", PDFJS_ASSET_URL).href
        });
        readerPdfLoadingTask = loadingTask;
        const pdfDocument = await loadingTask.promise;
        if (generation !== readerGeneration) {
          await loadingTask.destroy();
          return;
        }
        readerPdfDocument = pdfDocument;
        readerAnnotations = annotations;
        readerPageNumber = Number.isInteger(material.lastReadPage) &&
          material.lastReadPage > 0 &&
          material.lastReadPage <= pdfDocument.numPages
          ? material.lastReadPage
          : 1;
        readerDocumentElement.hidden = false;
        renderReaderAnnotations();
        await renderPdfPage();
        if (generation === readerGeneration) scheduleReaderProgressSave();
      } else {
        const blob = await apiRequest(`/api/library/materials/${encodeURIComponent(material.id)}/content`, {
          responseType: "blob"
        });
        if (generation !== readerGeneration) return;
        if (!(blob instanceof Blob)) throw new TypeError("The API returned an invalid material preview.");

        if (kind === "docx") {
          if (blob.type && blob.type !== DOCX_CONTENT_TYPE) {
            throw new TypeError("The API returned an invalid Word document.");
          }
          const docxPreview = await loadDocxPreview();
          if (generation !== readerGeneration) return;
          const bodyContainer = document.createElement("div");
          const styleContainer = document.createElement("div");
          await docxPreview.renderAsync(blob, bodyContainer, styleContainer, {
            className: "docx-preview",
            ignoreFonts: true,
            ignoreWidth: true,
            ignoreHeight: true,
            breakPages: false,
            renderAltChunks: false,
            useBase64URL: true
          });
          if (generation !== readerGeneration) return;
          sanitizeDocxPreview(bodyContainer);
          readerDocxPreview.replaceChildren();
          for (const child of Array.from(bodyContainer.childNodes)) {
            readerDocxPreview.append(child);
          }
          if (!readerDocxPreview.textContent.trim() && !readerDocxPreview.querySelector("img")) {
            const emptyMessage = document.createElement("p");
            emptyMessage.textContent = "This Word document has no previewable content.";
            readerDocxPreview.append(emptyMessage);
          }
          readerDocxNote.hidden = false;
          readerDocxPreview.hidden = false;
          setReaderStatus("Read-only Word preview loaded.");
        } else if (kind === "text") {
          readerTextPreview.textContent = await blob.text();
          readerTextPreview.hidden = false;
          setReaderStatus("Text preview loaded.");
        } else if (READER_IMAGE_MIME_TYPES.has(blob.type)) {
          readerImageObjectUrl = URL.createObjectURL(blob);
          readerImagePreview.src = readerImageObjectUrl;
          readerImagePreview.alt = `Preview of ${material.title}`;
          readerImagePreview.hidden = false;
          setReaderStatus("Image preview loaded.");
        } else {
          readerDownloadOnly.hidden = false;
          setReaderStatus("This file is download-only.");
        }
      }
      if (generation === readerGeneration) {
        material.lastOpenedAt = new Date().toISOString();
        renderReadingDashboard();
      }
    } catch (error) {
      if (generation !== readerGeneration) return;
      console.error("MELIO could not open this library material.", error);
      setReaderStatus(kind === "docx"
        ? "Sorry, this Word file could not be previewed. You can still download it from the material details."
        : error instanceof ApiError
          ? error.message
          : "This material could not be opened. Try downloading it instead.", true);
    }
  }

  function releaseReaderResources() {
    void flushReaderProgress();
    readerGeneration += 1;
    readerPdfRenderTask?.cancel();
    readerTextLayer?.cancel();
    readerPdfRenderTask = null;
    readerTextLayer = null;
    if (readerPdfLoadingTask) {
      const loadingTask = readerPdfLoadingTask;
      readerPdfLoadingTask = null;
      void loadingTask.destroy().catch((error) => {
        console.warn("MELIO could not stop the PDF worker cleanly.", error);
      });
    }
    readerPdfDocument = null;
    readerMaterial = null;
    readerAnnotations = [];
    readerHasSelectableText = false;
    readerEditingNoteId = null;
    if (readerImageObjectUrl) {
      URL.revokeObjectURL(readerImageObjectUrl);
      readerImageObjectUrl = null;
    }
    readerImagePreview.removeAttribute("src");
    readerImagePreview.alt = "";
    readerImagePreview.hidden = true;
    readerDocxNote.hidden = true;
    readerDocxPreview.replaceChildren();
    readerDocxPreview.hidden = true;
    readerDocumentElement.hidden = true;
    readerTextPreview.hidden = true;
    readerPdfControls.hidden = true;
    readerAnnotationsSection.hidden = true;
    window.getSelection()?.removeAllRanges();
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

  function coverChoiceNeedsSave(material, choice, file) {
    if (choice === "default") return Boolean(material && material.coverType !== "Default");
    if (choice.startsWith("template:")) {
      const templateId = choice.slice("template:".length);
      return !material || material.coverType !== "Template" || material.coverTemplateId !== templateId;
    }
    if (choice === "custom") return Boolean(file) || !material || material.coverType !== "Custom";
    return false;
  }

  async function saveCoverChoice(materialId, choice, file) {
    if (choice === "default") {
      return apiRequest(`/api/library/materials/${encodeURIComponent(materialId)}/cover`, {
        method: "PATCH",
        body: JSON.stringify({ coverType: "Default" })
      });
    }
    if (choice.startsWith("template:")) {
      return apiRequest(`/api/library/materials/${encodeURIComponent(materialId)}/cover`, {
        method: "PATCH",
        body: JSON.stringify({
          coverType: "Template",
          templateId: choice.slice("template:".length)
        })
      });
    }
    if (choice === "custom" && file) {
      const extension = `.${file.name.split(".").pop().toLowerCase()}`;
      const content = new FormData();
      content.append(
        "File",
        new Blob([file], { type: COVER_FILE_MIME_TYPES[extension] }),
        file.name
      );
      return apiRequest(`/api/library/materials/${encodeURIComponent(materialId)}/cover`, {
        method: "PUT",
        body: content
      });
    }
    throw new TypeError("Choose a cover style before saving.");
  }

  async function saveMaterial(event) {
    event.preventDefault();
    if (!bookForm.reportValidity()) return;

    const formData = new FormData(bookForm);
    const wasEditing = Boolean(editingId);
    const existingMaterial = wasEditing
      ? materials.find((material) => material.id === editingId)
      : null;
    const coverChoice = coverSelection.value;
    const coverFile = coverFileInput.files[0];
    if (coverChoice === "custom" && !coverFile && existingMaterial?.coverType !== "Custom") {
      showCoverFeedback("Choose a JPG, PNG or WEBP image for a custom cover.");
      return;
    }
    if (coverFile) {
      const extension = `.${coverFile.name.split(".").pop().toLowerCase()}`;
      if (!Object.prototype.hasOwnProperty.call(COVER_FILE_MIME_TYPES, extension)) {
        showCoverFeedback("Choose a JPG, PNG or WEBP image.");
        return;
      }
      if (coverFile.size <= 0 || coverFile.size > MAX_COVER_SIZE_BYTES) {
        showCoverFeedback("Cover images must be between 1 byte and 5 MiB.");
        return;
      }
    }
    const shouldSaveCover = coverChoiceNeedsSave(existingMaterial, coverChoice, coverFile);
    const tags = parseTags(String(formData.get("Tags") || ""));
    formData.delete("Tags");
    formData.delete("CoverSelection");
    formData.delete("CoverFile");
    for (const tag of tags) formData.append("Tags", tag);
    if (!formData.get("CollectionId")) formData.delete("CollectionId");

    saveButton.disabled = true;
    saveButton.textContent = "Saving…";
    showEditorFeedback("");
    try {
      let savedMaterial;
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
        savedMaterial = await apiRequest(`/api/library/materials/${encodeURIComponent(editingId)}`, {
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
        savedMaterial = await apiRequest("/api/library/materials", { method: "POST", body: formData });
        editingId = savedMaterial.id;
        fileInput.required = false;
        fileInput.closest("[data-file-field]").hidden = true;
        page.querySelector("[data-editor-title]").textContent = "Edit this material";
      }

      materials = wasEditing
        ? materials.map((material) => material.id === savedMaterial.id ? savedMaterial : material)
        : [...materials, savedMaterial];
      if (shouldSaveCover) {
        const updatedCover = await saveCoverChoice(savedMaterial.id, coverChoice, coverFile);
        invalidateCustomCover(savedMaterial.id);
        materials = materials.map((material) => material.id === updatedCover.id ? updatedCover : material);
      }

      editorDialog.close();
      clearLocalCoverPreview();
      const loaded = await loadLibrary();
      if (loaded) {
        showFeedback(wasEditing ? "Your material and cover have been updated." : "Your material has been added.");
      }
    } catch (error) {
      console.error("MELIO could not save this material.", error);
      showEditorFeedback(error instanceof ApiError
        ? error.message
        : "The material may be saved, but its cover could not be updated. Review the cover choice and try again.");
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
  coverSelection.addEventListener("change", () => {
    if (coverSelection.value !== "custom") coverFileInput.value = "";
    updateCoverPreview(materials.find((material) => material.id === editingId));
  });
  coverFileInput.addEventListener("change", () => {
    coverSelection.value = "custom";
    updateCoverPreview(materials.find((material) => material.id === editingId));
  });
  page.querySelector("[data-remove-cover]").addEventListener("click", () => {
    coverFileInput.value = "";
    coverSelection.value = "default";
    updateCoverPreview(materials.find((material) => material.id === editingId));
  });
  coverPreviewImage.addEventListener("error", () => {
    if (coverPreviewImage.hidden) return;
    showDefaultCoverPreview();
    showCoverFeedback("This cover image could not be previewed. Choose another image or use the default cover.");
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
  page.querySelector("[data-details-open]").addEventListener("click", () => {
    const material = materials.find((item) => item.id === detailsId);
    if (material) void openMaterialReader(material);
  });
  page.querySelectorAll("[data-close-reader]").forEach((button) => {
    button.addEventListener("click", () => readerDialog.close());
  });
  page.querySelector("[data-reader-previous]").addEventListener("click", () => {
    void goToReaderPage(readerPageNumber - 1);
  });
  page.querySelector("[data-reader-next]").addEventListener("click", () => {
    void goToReaderPage(readerPageNumber + 1);
  });
  page.querySelector("[data-reader-page-go]").addEventListener("click", () => {
    void goToReaderPage(Number(readerPageInput.value));
  });
  readerPageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void goToReaderPage(Number(readerPageInput.value));
    }
  });
  page.querySelector("[data-reader-zoom-out]").addEventListener("click", () => {
    readerZoom = Math.max(0.5, Number((readerZoom - 0.25).toFixed(2)));
    void renderPdfPage().catch((error) => {
      console.error("MELIO could not zoom this PDF page.", error);
      setReaderStatus("The page could not be zoomed. Try again.", true);
    });
  });
  page.querySelector("[data-reader-zoom-in]").addEventListener("click", () => {
    readerZoom = Math.min(2.5, Number((readerZoom + 0.25).toFixed(2)));
    void renderPdfPage().catch((error) => {
      console.error("MELIO could not zoom this PDF page.", error);
      setReaderStatus("The page could not be zoomed. Try again.", true);
    });
  });
  page.querySelector("[data-reader-bookmark]").addEventListener("click", async () => {
    if (!readerPdfDocument || !readerMaterial) return;
    if (readerAnnotations.some((item) =>
      item.kind === "Bookmark" && item.pageNumber === readerPageNumber)) {
      setReaderStatus("This page is already bookmarked.");
      return;
    }
    const saved = await createReaderAnnotation({
      kind: "Bookmark",
      pageNumber: readerPageNumber
    });
    if (saved) setReaderStatus(`Page ${readerPageNumber} bookmarked.`);
  });
  readerHighlightButton.addEventListener("click", () => void saveReaderHighlight());
  readerNoteForm.addEventListener("submit", (event) => void saveReaderNote(event));
  readerNoteCancel.addEventListener("click", () => {
    readerEditingNoteId = null;
    readerNoteForm.reset();
    readerNoteLabel.textContent = "Note on this page";
    readerNoteSave.textContent = "Save note";
    readerNoteCancel.hidden = true;
  });
  document.addEventListener("selectionchange", () => {
    if (!readerDialog.open) return;
    const selection = window.getSelection();
    const hasSelection = Boolean(
      selection &&
      selection.rangeCount > 0 &&
      selection.toString().trim() &&
      readerTextLayerElement.contains(selection.getRangeAt(0).commonAncestorContainer)
    );
    readerHighlightButton.disabled = !readerHasSelectableText || !hasSelection;
  });
  readerImagePreview.addEventListener("error", () => {
    if (readerImagePreview.hidden) return;
    setReaderStatus("This image preview could not be displayed. Download the original file instead.", true);
  });
  readerDialog.addEventListener("close", releaseReaderResources);
  detailsDialog.addEventListener("close", () => {
    detailsId = null;
  });
  editorDialog.addEventListener("close", () => {
    editorPreviewGeneration += 1;
    clearLocalCoverPreview();
  });
  window.addEventListener("pagehide", () => {
    clearLocalCoverPreview();
    for (const materialId of customCoverUrls.keys()) invalidateCustomCover(materialId);
    releaseReaderResources();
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
