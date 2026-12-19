const API_BASE = (window.NOTES_API_BASE || "").replace(/\/+$/, "");
const noteList = document.querySelector("#note-list");
const emptyState = document.querySelector("#empty-state");
const searchInput = document.querySelector("#search");
const courseFilter = document.querySelector("#course-filter");
const countValue = document.querySelector("#note-count");
const countLabel = document.querySelector("#note-count-label");
const loadError = document.querySelector("#load-error");
const downloadDialog = document.querySelector("#download-dialog");
const downloadForm = document.querySelector("#download-form");
const downloadError = document.querySelector("#download-error");
const submitDownload = document.querySelector("#submit-download");

let notes = [];

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function makeFileIcon() {
  const wrapper = document.createElement("span");
  wrapper.className = "file-icon";
  wrapper.setAttribute("aria-hidden", "true");
  wrapper.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4M9 12h6M9 15h6"/></svg>';
  return wrapper;
}

function makeDownloadIcon() {
  return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8m-3-3 3 3 3-3M3 11v2h10v-2"/></svg>';
}

function renderNotes() {
  const query = searchInput.value.trim().toLowerCase();
  const selectedCourse = courseFilter.value;
  const filtered = notes.filter((note) => {
    const matchesCourse = selectedCourse === "all" || note.course === selectedCourse;
    const searchable = `${note.title} ${note.course} ${note.description}`.toLowerCase();
    return matchesCourse && searchable.includes(query);
  });

  noteList.replaceChildren();
  countValue.textContent = String(filtered.length);
  countLabel.textContent = filtered.length === 1 ? "resource" : "resources";

  if (filtered.length === 0) {
    noteList.hidden = true;
    emptyState.hidden = false;
    const noNotes = notes.length === 0;
    document.querySelector("#empty-title").textContent = noNotes
      ? "Your next study session starts here."
      : "No notes match that search.";
    document.querySelector("#empty-description").textContent = noNotes
      ? "No notes have been added just yet. Check back soon for fresh material from class."
      : "Try another search or choose a different course to find what you need.";
    return;
  }

  noteList.hidden = false;
  emptyState.hidden = true;
  for (const note of filtered) {
    const row = document.createElement("article");
    row.className = "note-row";
    row.append(makeFileIcon());

    const details = document.createElement("div");
    const title = document.createElement("p");
    title.className = "note-title";
    title.textContent = note.title;
    title.title = note.title;
    const description = document.createElement("p");
    description.className = "note-description";
    description.textContent = note.description || "Lecture notes";
    details.append(title, description);
    row.append(details);

    const course = document.createElement("div");
    course.className = "course-column";
    const courseName = document.createElement("p");
    courseName.className = "course-name";
    courseName.textContent = note.course;
    const noteDate = document.createElement("span");
    noteDate.className = "note-date";
    noteDate.textContent = note.updated ? `Updated ${note.updated}` : "Course material";
    course.append(courseName, noteDate);
    row.append(course);

    const metadata = document.createElement("div");
    metadata.className = "file-meta";
    const format = document.createElement("span");
    format.className = "file-format";
    format.textContent = note.format;
    const size = document.createElement("div");
    size.textContent = formatSize(note.size);
    metadata.append(format, size);
    row.append(metadata);

    const button = document.createElement("button");
    button.className = "download-action";
    button.type = "button";
    button.dataset.noteId = note.id;
    button.setAttribute("aria-label", `Download ${note.title}; downloaded ${note.downloads} times`);
    button.innerHTML = `${makeDownloadIcon()}<span>${note.downloads.toLocaleString()}</span>`;
    row.append(button);
    noteList.append(row);
  }
}

function fillCourseFilter() {
  const courses = [...new Set(notes.map((note) => note.course))].sort((a, b) => a.localeCompare(b));
  for (const course of courses) {
    const option = document.createElement("option");
    option.value = course;
    option.textContent = course;
    courseFilter.append(option);
  }
}

async function loadNotes() {
  try {
    const response = await fetch(apiUrl("/api/notes"), { cache: "no-store" });
    if (!response.ok) throw new Error(`Notes request failed (${response.status})`);
    notes = await response.json();
    fillCourseFilter();
    renderNotes();
  } catch (error) {
    console.error("Could not load lecture notes:", error);
    noteList.hidden = true;
    emptyState.hidden = true;
    loadError.hidden = false;
    countValue.textContent = "—";
    countLabel.textContent = "resources";
  }
}

function openDownloadDialog(noteId) {
  downloadForm.action = apiUrl(`/download/${encodeURIComponent(noteId)}`);
  downloadError.hidden = true;
  downloadError.textContent = "";
  downloadForm.reset();
  downloadDialog.showModal();
  downloadForm.elements.name.focus();
}

function showFormError(message) {
  downloadError.textContent = message;
  downloadError.hidden = false;
}

function responseFilename(response) {
  const disposition = response.headers.get("Content-Disposition") || "";
  const utf8Name = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (utf8Name) return decodeURIComponent(utf8Name);
  return disposition.match(/filename="?([^";]+)"?/i)?.[1] || "lecture-notes.pdf";
}

noteList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-note-id]");
  if (button) openDownloadDialog(button.dataset.noteId);
});

downloadForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  submitDownload.disabled = true;
  downloadError.hidden = true;
  try {
    const response = await fetch(downloadForm.action, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams(new FormData(downloadForm)),
      cache: "no-store",
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || "We couldn't record your details or download that note.");
    }
    const file = await response.blob();
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = responseFilename(response);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    downloadDialog.close();
    downloadForm.reset();
    await loadNotes();
  } catch (error) {
    showFormError(error.message);
  } finally {
    submitDownload.disabled = false;
  }
});

document.querySelector("#close-download-dialog").addEventListener("click", () => downloadDialog.close());
document.querySelector("#cancel-download").addEventListener("click", () => downloadDialog.close());
searchInput.addEventListener("input", renderNotes);
courseFilter.addEventListener("change", renderNotes);
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    searchInput.focus();
  }
});

loadNotes();
