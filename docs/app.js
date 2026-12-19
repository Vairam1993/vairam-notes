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
let quizData = { modules: [], courses: {} };
let currentQuiz = null;
let quizAnswers = [];
let quizIndex = 0;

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
  for (const course of courses) courseFilter.add(new Option(course, course));
}

function fillQuizCourses() {
  const quizCourse = document.querySelector("#quiz-course");
  const courses = [...new Set(notes.map((note) => note.course))].sort((a, b) => a.localeCompare(b));
  quizCourse.replaceChildren(new Option("Select a course", ""));
  for (const course of courses) quizCourse.add(new Option(course, course));
}

async function loadQuizData() {
  try {
    const response = await fetch("./quizzes.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Quiz configuration could not be loaded.");
    quizData = await response.json();
  } catch (error) {
    quizData = { modules: [], courses: {} };
  }
}

function getQuizQuestions(course, moduleId) {
  const courseModules = quizData.courses?.[course];
  if (courseModules && Array.isArray(courseModules[moduleId])) {
    return courseModules[moduleId].slice(0, 50);
  }
  if (courseModules && Array.isArray(courseModules[moduleId]?.questions)) {
    return courseModules[moduleId].questions.slice(0, 50);
  }
  const module = quizData.modules?.find((item) => String(item.id) === String(moduleId));
  return Array.isArray(module?.questions) ? module.questions.slice(0, 50) : [];
}

function startQuiz() {
  const course = document.querySelector("#quiz-course").value;
  const moduleId = document.querySelector("#quiz-module").value;
  const studentName = document.querySelector("#quiz-name").value.trim();
  const rollNumber = document.querySelector("#quiz-roll").value.trim();
  const quizError = document.querySelector("#quiz-error");

  if (!course || !moduleId || !studentName || !rollNumber) {
    quizError.textContent = "Please select a course and module, then enter your name and roll number.";
    quizError.hidden = false;
    return;
  }

  const questions = getQuizQuestions(course, moduleId);
  if (questions.length === 0) {
    quizError.textContent = "Quiz questions for this module have not been added yet.";
    quizError.hidden = false;
    return;
  }

  quizError.hidden = true;
  currentQuiz = {
    course,
    moduleId,
    moduleName: quizData.modules?.find((item) => String(item.id) === String(moduleId))?.name || `Module ${moduleId}`,
    studentName,
    rollNumber,
    questions,
  };
  quizAnswers = new Array(questions.length).fill(null);
  quizIndex = 0;
  document.querySelector("#quiz-setup").hidden = true;
  document.querySelector("#quiz-result").hidden = true;
  document.querySelector("#quiz-player").hidden = false;
  renderQuizQuestion();
}

function renderQuizQuestion() {
  const question = currentQuiz.questions[quizIndex];
  const progress = ((quizIndex + 1) / currentQuiz.questions.length) * 100;
  document.querySelector("#quiz-progress-label").textContent =
    `Question ${quizIndex + 1} of ${currentQuiz.questions.length}`;
  document.querySelector("#quiz-progress-bar").style.width = `${progress}%`;
  document.querySelector("#quiz-question").textContent = question.question;

  const options = document.querySelector("#quiz-options");
  options.replaceChildren();
  question.options.forEach((text, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiz-option";
    if (quizAnswers[quizIndex] === index) button.classList.add("selected");
    button.innerHTML = `<span class="quiz-option-letter">${String.fromCharCode(65 + index)}</span><span></span>`;
    button.lastElementChild.textContent = text;
    button.addEventListener("click", () => {
      quizAnswers[quizIndex] = index;
      options.querySelectorAll(".quiz-option").forEach((option) => option.classList.remove("selected"));
      button.classList.add("selected");
    });
    options.append(button);
  });

  document.querySelector("#quiz-back").disabled = quizIndex === 0;
  document.querySelector("#quiz-next").innerHTML =
    quizIndex === currentQuiz.questions.length - 1
      ? "Finish quiz <span aria-hidden=\"true\">→</span>"
      : "Next <span aria-hidden=\"true\">→</span>";
}

function moveQuiz(direction) {
  if (quizAnswers[quizIndex] === null) {
    const options = document.querySelector("#quiz-options");
    options.animate(
      [{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(0)" }],
      { duration: 180 },
    );
    return;
  }
  if (direction > 0 && quizIndex === currentQuiz.questions.length - 1) {
    finishQuiz();
    return;
  }
  quizIndex = Math.max(0, Math.min(currentQuiz.questions.length - 1, quizIndex + direction));
  renderQuizQuestion();
}

function finishQuiz() {
  let score = 0;
  currentQuiz.questions.forEach((question, index) => {
    if (quizAnswers[index] === question.answer) score += 1;
  });
  const total = currentQuiz.questions.length;
  const percent = Math.round((score / total) * 100);
  document.querySelector("#quiz-player").hidden = true;
  document.querySelector("#quiz-result").hidden = false;
  document.querySelector("#quiz-score").textContent = `${score} / ${total} (${percent}%)`;
  document.querySelector("#quiz-result-message").textContent =
    percent >= 70
      ? "Excellent work. You have demonstrated a strong understanding of this module."
      : "Good effort. Review the material and try this module again when you are ready.";
  currentQuiz.score = score;
  currentQuiz.total = total;
  currentQuiz.percent = percent;
  currentQuiz.completedAt = new Date();
}

function downloadScoreCard() {
  if (!currentQuiz) return;
  const lines = [
    "DR. R. VAIRA VIGNESH — MODULE SCORE CARD",
    "",
    `Student name: ${currentQuiz.studentName}`,
    `Roll number: ${currentQuiz.rollNumber}`,
    `Course: ${currentQuiz.course}`,
    `Module: ${currentQuiz.moduleName}`,
    `Score: ${currentQuiz.score}/${currentQuiz.total}`,
    `Percentage: ${currentQuiz.percent}%`,
    `Completed: ${currentQuiz.completedAt.toLocaleString()}`,
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `quiz-score-${currentQuiz.studentName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-module-${currentQuiz.moduleId}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function loadNotes() {
  if (!SCRIPT_URL) {
    noteList.hidden = true;
    emptyState.hidden = true;
    loadError.textContent = "The instructor is setting up the notes service. Please check back soon.";
    loadError.hidden = false;
    countValue.textContent = "—";
    countLabel.textContent = "resources";
    return;
  }

  loadError.hidden = true;
  const script = document.createElement("script");
  const timeout = window.setTimeout(
    () => finish({ error: "The notes service did not respond." }),
    15000,
  );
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
    fillQuizCourses();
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
    loadError.textContent = "The instructor is setting up the notes service. Please check back soon.";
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
  downloadForm.reset();
  noteIdField.value = noteId;
  downloadError.hidden = true;
  downloadError.textContent = "";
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
    loadQuizData();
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
document.querySelector("#quiz-start").addEventListener("click", startQuiz);
document.querySelector("#quiz-next").addEventListener("click", () => moveQuiz(1));
document.querySelector("#quiz-back").addEventListener("click", () => moveQuiz(-1));
document.querySelector("#quiz-download").addEventListener("click", downloadScoreCard);
document.querySelector("#quiz-restart").addEventListener("click", () => {
  document.querySelector("#quiz-result").hidden = true;
  document.querySelector("#quiz-setup").hidden = false;
  document.querySelector("#quiz-player").hidden = true;
  document.querySelector("#quiz-name").value = "";
  document.querySelector("#quiz-roll").value = "";
  document.querySelector("#quiz-module").value = "";
});
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    searchInput.focus();
  }
});

loadNotes();
