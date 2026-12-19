const SCRIPT_URL = (window.LECTURE_NOTES_SCRIPT_URL || "").trim();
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
let submittingDownload = false;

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
    format.textContent = "PDF";
    const size = document.createElement("div");
    size.textContent = formatSize(note.size || 0);
    metadata.append(format, size);
    row.append(metadata);

    const button = document.createElement("button");
    button.className = "download-action";
    button.type = "button";
    button.dataset.noteId = note.id;
    button.setAttribute("aria-label", `Download ${note.title}; downloaded ${note.downloads} times`);
    button.innerHTML = `${makeDownloadIcon()}<span>${Number(note.downloads || 0).toLocaleString()}</span>`;
    row.append(button);
    noteList.append(row);
  }
}

function fillCourseFilter() {
  courseFilter.replaceChildren(new Option("All courses", "all"));
  const courses = [...new Set(notes.map((note) => note.course))].sort((a, b) => a.localeCompare(b));
  for (const course of courses) {
    courseFilter.add(new Option(course, course));
  }
}

function loadNotes() {
  if (!SCRIPT_URL) {
    noteList.hidden = true;
    emptyState.hidden = true;
    loadError.textContent = "The instructor is setting up the free notes service. Please check back soon.";
    loadError.hidden = false;
    countValue.textContent = "—";
    countLabel.textContent = "resources";
    return;
  }

  loadError.hidden = true;
  const script = document.createElement("script");
  const timeout = window.setTimeout(() => finish({ error: "The notes service did not respond." }), 15000);
  let completed = false;

  function finish(response) {
    if (completed) return;
    completed = true;
    window.clearTimeout(timeout);
    script.remove();
    delete window.lectureNotesCallback;
    if (!Array.isArray(response)) {
      noteList.hidden = true;
      emptyState.hidden = true;
      loadError.textContent = response?.error || "We couldn't load the notes right now. Please try again later.";
      loadError.hidden = false;
      countValue.textContent = "—";
      countLabel.textContent = "resources";
      return;
    }
    notes = response;
    fillCourseFilter();
    renderNotes();
  }

  window.lectureNotesCallback = finish;
  script.onerror = () => finish({ error: "We couldn't connect to the notes service." });
  script.src = `${SCRIPT_URL}?action=notes&callback=lectureNotesCallback&t=${Date.now()}`;
  script.referrerPolicy = "no-referrer";
  document.head.append(script);
}

function openDownloadDialog(noteId) {
  if (!SCRIPT_URL) {
    loadError.textContent = "The instructor is setting up the free notes service. Please check back soon.";
    loadError.hidden = false;
    return;
  }
  downloadForm.action = `${SCRIPT_URL}?action=download`;
  downloadForm.target = "_blank";
  let noteIdField = downloadForm.querySelector('input[name="note_id"]');
  if (!noteIdField) {
    noteIdField = document.createElement("input");
    noteIdField.type = "hidden";
    noteIdField.name = "note_id";
    downloadForm.append(noteIdField);
  }
  noteIdField.value = noteId;
  downloadError.hidden = true;
  downloadError.textContent = "";
  downloadForm.reset();
  noteIdField.value = noteId;
  downloadDialog.showModal();
  downloadForm.elements.name.focus();
}

noteList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-note-id]");
  if (button) openDownloadDialog(button.dataset.noteId);
});

downloadForm.addEventListener("submit", () => {
  submittingDownload = true;
  submitDownload.disabled = true;
  downloadError.hidden = true;
  window.setTimeout(() => {
    downloadDialog.close();
    downloadForm.reset();
    submittingDownload = false;
    submitDownload.disabled = false;
    loadNotes();
  }, 2500);
});

downloadDialog.addEventListener("close", () => {
  if (!submittingDownload) downloadForm.reset();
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
