const SHEETS = {
  notes: "Notes",
  downloads: "Downloads",
  counts: "Counts",
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Lecture notes")
    .addItem("Set up sheets", "setupSheets")
    .addToUi();
}

function setupSheets() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty("SPREADSHEET_ID", spreadsheet.getId());

  const notes = getOrCreateSheet_(spreadsheet, SHEETS.notes, [
    "Note ID", "Title", "Course", "Description", "Drive file ID", "Updated",
  ]);
  const downloads = getOrCreateSheet_(spreadsheet, SHEETS.downloads, [
    "Downloaded at (UTC)", "Student name", "Roll number", "Institution",
    "Country", "Note ID", "Note title",
  ]);
  getOrCreateSheet_(spreadsheet, SHEETS.counts, [
    "Note ID", "Lifetime downloads",
  ]);

  [notes, downloads].forEach((sheet) => sheet.setFrozenRows(1));
  spreadsheet.toast("Notes, Downloads, and Counts sheets are ready.");
}

function getOrCreateSheet_(spreadsheet, name, headers) {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return sheet;
}

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!id) throw new Error("Open the spreadsheet and choose Lecture notes → Set up sheets first.");
  return SpreadsheetApp.openById(id);
}

function doGet(event) {
  const callback = event && event.parameter && event.parameter.callback;
  if (event && event.parameter && event.parameter.action === "notes") {
    if (callback !== "lectureNotesCallback") {
      return ContentService.createTextOutput("Invalid callback.");
    }
    try {
      const payload = JSON.stringify(getNotes_());
      return ContentService.createTextOutput(`${callback}(${payload});`)
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    } catch (error) {
      console.error("Could not load notes:", error);
      const payload = JSON.stringify({
        error: error.message || "Could not load notes. Check the Notes sheet and Drive file access.",
      });
      return ContentService.createTextOutput(`${callback}(${payload});`)
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
  }
  return HtmlService.createHtmlOutput(
    "Lecture notes service is running. Use the student site to browse and download notes.",
  );
}

function getNotes_() {
  let stage = "opening the spreadsheet";
  try {
    const spreadsheet = getSpreadsheet_();
    stage = "reading the Notes tab";
    const notesSheet = spreadsheet.getSheetByName(SHEETS.notes);
    if (!notesSheet) throw new Error("The Notes tab is missing. Run setupSheets.");
    const noteRows = notesSheet.getDataRange().getValues();

    stage = "reading the Counts tab";
    const countsSheet = spreadsheet.getSheetByName(SHEETS.counts);
    if (!countsSheet) throw new Error("The Counts tab is missing. Run setupSheets.");
    const countRows = countsSheet.getDataRange().getValues();
    const counts = {};
    countRows.slice(1).forEach((row) => {
      if (row[0]) counts[String(row[0])] = Number(row[1]) || 0;
    });

    return noteRows.slice(1)
      .map((row, index) => ({ row, rowNumber: index + 2 }))
      .filter(({ row }) => row[0] && row[1] && row[2] && row[4])
      .map(({ row, rowNumber }) => {
        stage = `reading the Drive file on Notes row ${rowNumber}`;
        const fileId = driveFileId_(row[4]);
        if (!fileId) {
          throw new Error(`Notes row ${rowNumber} needs a Drive file ID or sharing URL in column E.`);
        }
        const file = DriveApp.getFileById(fileId);
        const updated = row[5] instanceof Date
          ? Utilities.formatDate(row[5], Session.getScriptTimeZone(), "MMM d, yyyy")
          : String(row[5] || "");
        return {
          id: String(row[0]),
          title: String(row[1]),
          course: String(row[2]),
          description: String(row[3] || ""),
          updated,
          size: file.getSize(),
          downloads: counts[String(row[0])] || 0,
        };
      });
  } catch (error) {
    console.error("Notes lookup failed while " + stage + ":", error);
    throw new Error(`Could not load notes while ${stage}. Check the tab or Drive link, then retry.`);
  }
}

function doPost(event) {
  const parameters = event && event.parameter ? event.parameter : {};
  if (parameters.action !== "download") {
    return HtmlService.createHtmlOutput("Invalid request.");
  }

  const student = {
    name: cleanField_(parameters.name, 120),
    rollNumber: cleanField_(parameters.roll_number, 80),
    institution: cleanField_(parameters.institution, 200),
    country: cleanField_(parameters.country, 120),
  };
  const noteId = String(parameters.note_id || "").trim();
  if (
    !student.name
    || !student.rollNumber
    || !student.institution
    || !student.country
    || parameters.consent !== "yes"
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(noteId)
  ) {
    return HtmlService.createHtmlOutput(
      "<h2>Details required</h2><p>Please return to the notes page and complete every field and the consent checkbox.</p>",
    );
  }

  let stage = "opening the spreadsheet";
  try {
    stage = "opening the spreadsheet";
    const spreadsheet = getSpreadsheet_();
    const noteRows = spreadsheet.getSheetByName(SHEETS.notes).getDataRange().getValues();
    stage = "finding the selected note";
    const note = noteRows.slice(1).find((row) => String(row[0]) === noteId);
    if (!note || !note[4]) {
      return HtmlService.createHtmlOutput("<h2>Note not found</h2><p>Please return to the notes page.</p>");
    }

    stage = "checking access to the PDF";
    const fileId = driveFileId_(note[4]);
    if (!fileId) {
      return HtmlService.createHtmlOutput("<h2>Invalid file link</h2><p>Please contact your instructor.</p>");
    }
    const file = DriveApp.getFileById(fileId);
    if (file.isTrashed()) {
      return HtmlService.createHtmlOutput("<h2>Note unavailable</h2><p>Please contact your instructor.</p>");
    }
    const access = file.getSharingAccess();
    if (access !== DriveApp.Access.ANYONE_WITH_LINK && access !== DriveApp.Access.ANYONE) {
      return HtmlService.createHtmlOutput(
        "<h2>Note not shared</h2><p>Your instructor needs to set this PDF to “Anyone with the link can view” in Google Drive.</p>",
      );
    }

    const lock = LockService.getScriptLock();
    stage = "saving the download record";
    lock.waitLock(10000);
    try {
      const now = new Date();
      spreadsheet.getSheetByName(SHEETS.downloads).appendRow([
        now,
        safeSheetText_(student.name),
        safeSheetText_(student.rollNumber),
        safeSheetText_(student.institution),
        safeSheetText_(student.country),
        noteId,
        safeSheetText_(String(note[1])),
      ]);
      incrementCount_(spreadsheet.getSheetByName(SHEETS.counts), noteId);
    } finally {
      lock.releaseLock();
    }

    stage = "preparing the Drive link page";
    const savedDriveUrl = String(note[4]).trim();
    const driveUrl = savedDriveUrl.startsWith("https://drive.google.com/")
      ? savedDriveUrl
      : `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
    return HtmlService.createHtmlOutput(
      `<main style="font:16px Aptos,Segoe UI,sans-serif;max-width:560px;margin:48px auto;padding:24px;color:#18263b">`
      + `<h2>Details recorded</h2><p><strong>${escapeHtml_(String(note[1]))}</strong> is ready in Google Drive.</p>`
      + `<p><a target="_top" href="${escapeHtml_(driveUrl)}">Open the note in Google Drive</a></p></main>`,
    ).setTitle("Your notes are ready");
  } catch (error) {
    console.error("Could not record/download note:", error);
    return HtmlService.createHtmlOutput(
      `<h2>Download unavailable</h2><p>The request failed while ${escapeHtml_(stage)}.</p>`
      + "<p>Please send this message to your instructor. Check the Downloads sheet before retrying; your details may already have been recorded.</p>",
    );
  }
}

function cleanField_(value, maximumLength) {
  const field = String(value || "").trim();
  if (!field || field.length > maximumLength || /[\u0000-\u001f\u007f]/.test(field)) return "";
  return field;
}

function driveFileId_(value) {
  const input = String(value || "").trim();
  const fileUrlMatch = input.match(
    /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/i,
  );
  if (fileUrlMatch) return fileUrlMatch[1];

  const queryUrlMatch = input.match(
    /^https:\/\/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]+)/i,
  );
  if (queryUrlMatch) return queryUrlMatch[1];

  return /^[A-Za-z0-9_-]{10,}$/.test(input) ? input : "";
}

function safeSheetText_(value) {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

function incrementCount_(sheet, noteId) {
  const values = sheet.getDataRange().getValues();
  for (let row = 1; row < values.length; row += 1) {
    if (String(values[row][0]) === noteId) {
      sheet.getRange(row + 1, 2).setValue((Number(values[row][1]) || 0) + 1);
      return;
    }
  }
  sheet.appendRow([noteId, 1]);
}

function escapeHtml_(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}
