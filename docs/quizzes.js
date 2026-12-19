const titleSelect = document.querySelector("#quiz-title-select");
const moduleSelect = document.querySelector("#quiz-module");
const setup = document.querySelector("#quiz-setup");
const player = document.querySelector("#quiz-player");
const result = document.querySelector("#quiz-result");
const setupError = document.querySelector("#quiz-error");
const answerError = document.querySelector("#quiz-answer-error");

let quizData = { modules: [], titles: {} };
let currentQuiz = null;
let currentIndex = 0;
let answers = [];
let timerInterval = null;
let deadline = 0;

async function loadQuizTitles() {
  try {
    const response = await fetch("./quizzes.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Quiz configuration could not be loaded.");
    quizData = await response.json();
    if (!quizData.titles || typeof quizData.titles !== "object" || Array.isArray(quizData.titles)) {
      throw new Error("Quiz titles are missing from the quiz configuration.");
    }

    const titles = Object.keys(quizData.titles);
    titleSelect.replaceChildren(new Option(
      titles.length ? "Select a quiz title" : "No quiz titles available yet",
      "",
    ));
    titleSelect.disabled = titles.length === 0;
    titles.sort((a, b) => a.localeCompare(b)).forEach((title) => titleSelect.add(new Option(title, title)));
  } catch (error) {
    titleSelect.replaceChildren(new Option("Quiz titles could not be loaded", ""));
    titleSelect.disabled = true;
    setupError.textContent = error.message || "Quiz titles could not be loaded. Please try again later.";
    setupError.hidden = false;
  }
}

function modulesForTitle(title) {
  const titleModules = quizData.titles[title] || {};
  return (quizData.modules || []).filter((module) => Array.isArray(titleModules[String(module.id)]));
}

function updateModules() {
  const title = titleSelect.value;
  const modules = title ? modulesForTitle(title) : [];
  moduleSelect.replaceChildren(new Option(
    modules.length ? "Select a module" : "No modules available",
    "",
  ));
  modules.forEach((module) => moduleSelect.add(new Option(module.name, String(module.id))));
  moduleSelect.disabled = modules.length === 0;
}

function validateTitleQuestions(title) {
  const titleModules = quizData.titles[title] || {};
  const moduleIds = new Set((quizData.modules || []).map((module) => String(module.id)));
  if ((quizData.modules || []).length > 5) throw new Error("A quiz title can have no more than five modules.");
  let total = 0;
  for (const [moduleId, questions] of Object.entries(titleModules)) {
    if (!moduleIds.has(moduleId)) throw new Error(`Module ${moduleId} is not one of the five configured modules.`);
    if (!Array.isArray(questions)) {
      throw new Error(`Module ${moduleId} questions must be a list.`);
    }
    total += questions.length;
    for (const [index, question] of questions.entries()) {
      if (
        typeof question.question !== "string"
        || !Array.isArray(question.options)
        || question.options.length < 2
        || !Number.isInteger(question.answer)
        || question.answer < 0
        || question.answer >= question.options.length
      ) {
        throw new Error(`Module ${moduleId}, question ${index + 1} has invalid question, options, or correct answer data.`);
      }
    }
  }
  if (total > 50) throw new Error("This quiz title has more than 50 questions across its five modules.");
}

function startQuiz() {
  const title = titleSelect.value;
  const moduleId = moduleSelect.value;
  const studentName = document.querySelector("#quiz-name").value.trim();
  const rollNumber = document.querySelector("#quiz-roll").value.trim();
  if (!title || !moduleId || !studentName || !rollNumber) {
    setupError.textContent = "Select a quiz title and module, then enter your name and roll number.";
    setupError.hidden = false;
    return;
  }

  try {
    validateTitleQuestions(title);
  } catch (error) {
    setupError.textContent = error.message;
    setupError.hidden = false;
    return;
  }

  const module = (quizData.modules || []).find((item) => String(item.id) === moduleId);
  const questions = quizData.titles[title][moduleId];
  if (!questions || questions.length === 0) {
    setupError.textContent = "Questions for this module have not been added yet.";
    setupError.hidden = false;
    return;
  }

  currentQuiz = {
    title,
    moduleName: module.name,
    studentName,
    rollNumber,
    questions,
    startedAt: Date.now(),
    timedOut: false,
  };
  currentIndex = 0;
  answers = new Array(questions.length).fill(null);
  deadline = Date.now() + 5 * 60 * 1000;
  setupError.hidden = true;
  setup.hidden = true;
  result.hidden = true;
  player.hidden = false;
  renderQuestion();
  updateTimer();
  timerInterval = window.setInterval(updateTimer, 250);
}

function renderQuestion() {
  const question = currentQuiz.questions[currentIndex];
  document.querySelector("#quiz-progress-label").textContent =
    `Question ${currentIndex + 1} of ${currentQuiz.questions.length}`;
  document.querySelector("#quiz-progress-bar").style.width =
    `${((currentIndex + 1) / currentQuiz.questions.length) * 100}%`;
  document.querySelector("#quiz-question").textContent = question.question;
  answerError.hidden = true;

  const options = document.querySelector("#quiz-options");
  options.replaceChildren();
  question.options.forEach((text, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiz-option";
    button.setAttribute("aria-pressed", String(answers[currentIndex] === index));
    if (answers[currentIndex] === index) button.classList.add("selected");
    const letter = document.createElement("span");
    letter.className = "quiz-option-letter";
    letter.textContent = String.fromCharCode(65 + index);
    const label = document.createElement("span");
    label.textContent = text;
    button.append(letter, label);
    button.addEventListener("click", () => {
      answers[currentIndex] = index;
      options.querySelectorAll(".quiz-option").forEach((option) => {
        option.classList.remove("selected");
        option.setAttribute("aria-pressed", "false");
      });
      button.classList.add("selected");
      button.setAttribute("aria-pressed", "true");
      answerError.hidden = true;
    });
    options.append(button);
  });

  document.querySelector("#quiz-back").disabled = currentIndex === 0;
  document.querySelector("#quiz-next").innerHTML =
    currentIndex === currentQuiz.questions.length - 1
      ? "Finish quiz"
      : "Next <span aria-hidden=\"true\">→</span>";
}

function moveQuestion(direction) {
  if (answers[currentIndex] === null) {
    answerError.textContent = "Choose an answer before continuing.";
    answerError.hidden = false;
    return;
  }
  if (direction > 0 && currentIndex === currentQuiz.questions.length - 1) {
    finishQuiz(false);
    return;
  }
  currentIndex += direction;
  renderQuestion();
}

function updateTimer() {
  const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const timer = document.querySelector("#quiz-timer");
  timer.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  timer.classList.toggle("urgent", remaining <= 60);
  if (remaining === 0) finishQuiz(true);
}

function finishQuiz(timedOut) {
  if (!currentQuiz || currentQuiz.completedAt) return;
  window.clearInterval(timerInterval);
  currentQuiz.completedAt = Date.now();
  currentQuiz.timedOut = timedOut;

  const score = currentQuiz.questions.reduce(
    (sum, question, index) => sum + Number(answers[index] === question.answer),
    0,
  );
  const total = currentQuiz.questions.length;
  document.querySelector("#quiz-score").textContent =
    `${score} / ${total} correct (${Math.round((score / total) * 100)}%)`;
  document.querySelector("#quiz-student-result").textContent =
    `Student: ${currentQuiz.studentName} | Roll number: ${currentQuiz.rollNumber}`;
  document.querySelector("#quiz-title-result").textContent = `Title: ${currentQuiz.title}`;
  document.querySelector("#quiz-module-result").textContent = `Module: ${currentQuiz.moduleName}`;
  document.querySelector("#quiz-time-result").textContent =
    timedOut ? "Time: 5 minutes (time expired)" : "Time: " + formatElapsed(currentQuiz.completedAt - currentQuiz.startedAt);
  renderAnswerReview();
  player.hidden = true;
  result.hidden = false;
}

function formatElapsed(milliseconds) {
  const seconds = Math.min(300, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} sec`;
}

function renderAnswerReview() {
  const list = document.querySelector("#answer-review-list");
  list.replaceChildren();
  currentQuiz.questions.forEach((question, index) => {
    const item = document.createElement("li");
    const prompt = document.createElement("strong");
    prompt.textContent = question.question;
    const studentAnswer = document.createElement("p");
    studentAnswer.textContent = answers[index] === null
      ? "Your answer: Not answered"
      : `Your answer: ${question.options[answers[index]]}`;
    const correctAnswer = document.createElement("p");
    correctAnswer.className = "correct-answer";
    correctAnswer.textContent = `Correct answer: ${question.options[question.answer]}`;
    item.append(prompt, studentAnswer, correctAnswer);
    if (question.explanation) {
      const explanation = document.createElement("p");
      explanation.className = "answer-explanation";
      explanation.textContent = `Explanation: ${question.explanation}`;
      item.append(explanation);
    }
    list.append(item);
  });
}

function resetQuiz() {
  window.clearInterval(timerInterval);
  currentQuiz = null;
  answers = [];
  titleSelect.value = "";
  moduleSelect.replaceChildren(new Option("Select a title first", ""));
  moduleSelect.disabled = true;
  document.querySelector("#quiz-name").value = "";
  document.querySelector("#quiz-roll").value = "";
  result.hidden = true;
  player.hidden = true;
  setup.hidden = false;
}

titleSelect.addEventListener("change", updateModules);
document.querySelector("#quiz-start").addEventListener("click", startQuiz);
document.querySelector("#quiz-next").addEventListener("click", () => moveQuestion(1));
document.querySelector("#quiz-back").addEventListener("click", () => moveQuestion(-1));
document.querySelector("#quiz-restart").addEventListener("click", resetQuiz);

loadQuizTitles();
