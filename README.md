# Lecture notes — free, no-code setup

The public library is hosted by GitHub Pages. Students submit their details
through a Google Form, whose responses are saved in a private Google Sheet.
PDFs are hosted on GitHub Pages with the site. No Apps Script or paid hosting
is used.

## Set up the student-details form

1. Create a Google Form at <https://forms.new>.
2. Add required short-answer questions for **Full name**, **Roll number**,
   **Institution**, **Country**, and **Note requested**.
3. Add a required checkbox or agreement question explaining that their details
   and requested note are recorded and retained until you delete them.
4. In the Form's **Responses** tab, choose **Link to Sheets** to save responses
   in a spreadsheet. Keep that spreadsheet private.
5. In the Form, choose **Send → Link**, copy the public responder URL, and set
   `window.GOOGLE_FORM_URL` in `docs/config.js` to that URL. Commit the change.

Optional: to prefill the Note requested answer, find its `entry` number from
Google Forms' **Get pre-filled link** feature. Set
`window.GOOGLE_FORM_NOTE_FIELD` in `docs/config.js` to the digits after
`entry.` in that generated link. If you skip this, students type the note title
into the form themselves.

## Add PDFs and publish

1. Put each PDF inside `docs/notes/` in this repository.
2. Add an entry to `docs/notes.json`, for example:

   ```json
   [
     {
       "id": "week-1-introduction",
       "title": "Week 1: Introduction",
       "course": "Course name",
       "description": "Topics covered in this lecture.",
       "updated": "Dec 19, 2026",
       "file": "notes/week-1-introduction.pdf",
       "format": "PDF",
       "size": 1250000
     }
   ]
   ```

3. Commit both the PDF and `docs/notes.json` to the repository.
4. In repository **Settings → Pages**, choose **Deploy from a branch**, select
   `main` and `/docs`, then save.
5. The public site URL is
   <https://vairam1993.github.io/vairam-notes/>.

Only put lecture materials intended for public download in this repository.
GitHub Pages files are public. Do not put student details or the response
spreadsheet in GitHub.

## Student records and counts

The form opens before the download button becomes available in the page. The
site cannot verify that a student submitted the form, and direct public file
URLs can be shared, so this is an honor-system step rather than access control.
GitHub Pages also cannot count downloads. Use the private Form response sheet
to count requests by note, or download the spreadsheet as Excel using **File →
Download → Microsoft Excel (.xlsx)**. Delete student rows when you no longer
need the identifiable details.
