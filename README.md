# Lecture notes — free setup

The public site runs on GitHub Pages. A Google Apps Script bound to a private
Google Sheet records downloads, keeps per-note totals, and lets you export the
sheet as Excel. PDFs are stored in Google Drive. This uses free account tiers
and is subject to Google storage and Apps Script quotas.

## Set up the private Google Sheet

1. Create a Google Sheet in your own account. Keep it private.
2. Open **Extensions → Apps Script**, replace the editor contents with
   `apps-script/Code.gs`, and save.
3. Return to the sheet and reload it. Choose **Lecture notes → Set up sheets**
   from the new menu and approve the requested Google permissions.
4. Add rows to the **Notes** tab with columns:
   `Note ID | Title | Course | Description | Drive file ID | Updated`.
   Use a lowercase, hyphen-separated ID, such as `week-1-introduction`.
5. Upload each PDF to your Google Drive. Set sharing to **Anyone with the link
   → Viewer**, then copy its file ID into the Notes tab. The file ID is the
   text after `/d/` in its Drive URL.
6. In Apps Script, choose **Deploy → New deployment → Web app**. Set **Execute
   as** to *Me* and **Who has access** to *Anyone*, then deploy. Copy the web
   app URL ending in `/exec`.

The spreadsheet stays private; students only see note titles and aggregate
counts. The Apps Script web app runs as you and writes download rows to the
sheet.

## Connect and publish the site

1. Open `docs/config.js` in the GitHub repository and set
   `window.LECTURE_NOTES_SCRIPT_URL` to the Apps Script `/exec` URL. Save the
   file.
2. In the repository, open **Settings → Pages**. Choose **Deploy from a
   branch**, then select `main` and `/docs`.
3. The site address will be `https://vairam1993.github.io/vairam-notes/`.

## Student records and Excel

Before each download, students enter their name, roll number, institution, and
country and agree to the notice. Each submission adds a row to the private
**Downloads** sheet and increments the per-note lifetime count in **Counts**.
Records stay until you delete them. To get an Excel file, use **File → Download
→ Microsoft Excel (.xlsx)** in the Google Sheet. Delete rows from **Downloads**
when you no longer need the identifiable student data; **Counts** keeps the
aggregate totals.

## Free-tier and access notes

The setup has no monthly hosting charge within the free-tier quotas. Google
Drive storage and Apps Script usage are limited by your account's free quota.
For a student to open a PDF, Drive sharing must be **Anyone with the link**.
That means this form logs downloads but is not strict access control: a student
could share the Drive link and someone else could use it without submitting
the form. The form does not collect an IP address.
