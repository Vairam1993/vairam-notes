const GOOGLE_FORM_URL = (window.GOOGLE_FORM_URL || "").trim();
const GOOGLE_FORM_NOTE_FIELD = (window.GOOGLE_FORM_NOTE_FIELD || "").trim();
const noteList = document.querySelector("#note-list");
const emptyState = document.querySelector("#empty-state");
const searchInput = document.querySelector("#search");
const courseFilter = document.querySelector("#course-filter");
const countValue = document.querySelector("#note-count");
const countLabel = document.querySelector("#note-count-label");
const loadError = document.querySelector("#load-error");
const downloadDialog = document.querySelector("#download-dialog");
const studentFormLink = document.querySelector("#student-form-link");
const downloadFileLink = document.querySelector("#download-file-link");
const submittedConfirmation = document.querySelector("#submitted-confirmation");
const selectedNote = document.querySelector("#selected-note");

let notes = [];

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
    format.textContent = note.format || "PDF";
    const size = document.createElement("div");
    size.textContent = formatSize(note.size || 0);
    metadata.append(format, size);
    row.append(metadata);

    const button = document.createElement("button");
    button.className = "download-action";
    button.type = "button";
    button.dataset.noteId = note.id;
    button.setAttribute("aria-label", `Get ${note.title}`);
    button.innerHTML = `${makeDownloadIcon()}<span>Get notes</span>`;
    row.append(button);
    noteList.append(row);
  }
}

function fillCourseFilter() {
  courseFilter.replaceChildren(new Option("All courses", "all"));
  const courses = [...new Set(notes.map((note) => note.course))].sort((a, b) => a.localeCompare(b));
  for (const course of courses) courseFilter.add(new Option(course, course));
}

async function loadNotes() {
  try {
    const response = await fetch("./notes.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Notes request failed (${response.status})`);
    const catalog = await response.json();
    if (!Array.isArray(catalog)) throw new Error("The notes catalog must be a list.");
    notes = catalog.filter((note) => {
      return note && typeof note.id === "string" && typeof note.title === "string"
        && typeof note.course === "string" && typeof note.file === "string"
        && !note.file.startsWith("/") && !note.file.split("/").includes("..");
    });
    loadError.hidden = true;
    fillCourseFilter();
    renderNotes();
  } catch (error) {
    console.error("Could not load lecture notes:", error);
    noteList.hidden = true;
    emptyState.hidden = true;
    loadError.textContent = "We couldn't load the notes right now. Please refresh the page to try again.";
    loadError.hidden = false;
    countValue.textContent = "—";
    countLabel.textContent = "resources";
  }
}

function openDownloadDialog(note) {
  if (!GOOGLE_FORM_URL) {
    loadError.textContent = "The instructor is setting up the student details form. Please check back soon.";
    loadError.hidden = false;
    return;
  }

  const formUrl = new URL(GOOGLE_FORM_URL);
  if (GOOGLE_FORM_NOTE_FIELD) {
    formUrl.searchParams.set(`entry.${GOOGLE_FORM_NOTE_FIELD}`, `${note.title} — ${note.course}`);
  }
  studentFormLink.href = formUrl.toString();
  selectedNote.textContent = `Selected note: ${note.title}`;
  submittedConfirmation.checked = false;
  downloadFileLink.href = `./${note.file.split("/").map(encodeURIComponent).join("/")}`;
  downloadFileLink.setAttribute("aria-disabled", "true");
  downloadFileLink.setAttribute("tabindex", "-1");
  downloadDialog.showModal();
}

noteList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-note-id]");
  if (!button) return;
  const note = notes.find((item) => item.id === button.dataset.noteId);
  if (note) openDownloadDialog(note);
});

submittedConfirmation.addEventListener("change", () => {
  downloadFileLink.setAttribute("aria-disabled", String(!submittedConfirmation.checked));
  if (submittedConfirmation.checked) downloadFileLink.removeAttribute("tabindex");
  else downloadFileLink.setAttribute("tabindex", "-1");
});
downloadFileLink.addEventListener("click", (event) => {
  if (!submittedConfirmation.checked) {
    event.preventDefault();
    return;
  }
  downloadDialog.close();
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
