# Lecture notes — free setup

The public library runs on GitHub Pages. A Google Apps Script connected to a
private Google Sheet records student details and shared download counts; PDFs
are stored in Google Drive. Google free-account quotas apply.

## Spreadsheet and Apps Script

1. Create a Google Sheet and keep it private.
2. Open **Extensions → Apps Script** and paste the contents of
   `apps-script/Code.gs` into `Code.gs`.
3. Save, return to the sheet, reload, and choose **Lecture notes → Set up
   sheets**. Approve the Google permissions.
4. On the **Notes** tab, add one row per note:
   `Note ID | Title | Course | Description | Drive file ID | Updated`.
   Use a unique lowercase, hyphen-separated note ID.
5. Upload PDFs to Google Drive and set sharing to **Anyone with the link →
   Viewer**. In the Notes row, you can paste either the file ID or its sharing
   link (for example `https://drive.google.com/file/d/FILE_ID/view`).
6. In Apps Script, choose **Deploy → New deployment → Web app**, select
   **Execute as: Me** and **Who has access: Anyone**, then deploy.
7. Copy the deployment URL ending in `/exec` into
   `window.LECTURE_NOTES_SCRIPT_URL` in `docs/config.js`. Save the change.

The Apps Script web app runs as you. Keep the spreadsheet private; students
only see note titles and aggregate counts.

## GitHub Pages

GitHub Pages is enabled for the `main` branch `/docs` folder. The public URL is
<https://vairam1993.github.io/vairam-notes/>.

## Student records and exports

Students enter their name, roll number, institution, and country before each
download and consent to having the note and time recorded. Download details
are saved in the private **Downloads** sheet and aggregate per-note totals in
**Counts**. Export the records as Excel from the spreadsheet using **File →
Download → Microsoft Excel (.xlsx)**. Delete student rows when you no longer
need identifiable details; the Counts sheet keeps aggregate totals.

## Access and storage

The PDF must be shared as **Anyone with the link** for students to download.
This logs downloads through the site, but a student can still share the Drive
link. The Apps Script workflow doesn't provide strict access control. The
GitHub-hosted copy of a PDF, if present, is also public.

## Module quizzes

The **Quizzes** link opens a separate page. Add quiz titles and questions in
`docs/quizzes.json`; each title can have up to five modules and no more than 50
questions in total across its modules. A question uses a zero-based answer
index:

```json
{
  "modules": [
    { "id": "1", "name": "Module 1" },
    { "id": "2", "name": "Module 2" },
    { "id": "3", "name": "Module 3" },
    { "id": "4", "name": "Module 4" },
    { "id": "5", "name": "Module 5" }
  ],
  "titles": {
    "Quiz title": {
      "1": [
        {
          "question": "Example question?",
          "options": ["First choice", "Second choice"],
          "answer": 0,
          "explanation": "Why the first choice is correct."
        }
      ],
      "2": []
    }
  }
}
```

Students answer one question at a time. Each module quiz has a five-minute
timer; correct answers and explanations appear after completion. The score card
is displayed on screen for students to capture with a screenshot; it is not
downloaded or stored by the site.
