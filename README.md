# Lecture notes

Students use a GitHub Pages site to browse notes. The Python API runs on Render,
where student details, download totals, and uploaded PDFs stay on a private,
persistent disk. The server uses only Python's standard library.

## Local development

```sh
python3 server.py
```

Open <http://localhost:8000>. To access the protected admin page locally, set
`ADMIN_PASSWORD` to a secret at least 16 characters long and visit `/admin`.

## Publishing

1. Create a GitHub repository named `lecture-notes` and add this project.
2. In repository **Settings → Pages**, choose deploy from branch `main` and the
   `/docs` folder. The Pages URL will be
   `https://vairam1993.github.io/lecture-notes/`.
3. Replace the empty `NOTES_API_BASE` value in `docs/config.js` with the Render
   service URL after deployment.
4. Create a Render Blueprint from the same repository using `render.yaml`.
   Set `ADMIN_PASSWORD` in Render to a strong secret (at least 16 characters).
   The configured persistent disk is required for student records and notes.

GitHub Pages is static; it does not receive or store student data. The API only
accepts browser requests from `https://vairam1993.github.io`. Keep the Render
service at one instance while using its SQLite database.

## Add and manage notes

After Render is deployed, open `https://<your-render-service>.onrender.com/admin`
and sign in with username `instructor` and the `ADMIN_PASSWORD` you set in
Render. Upload a PDF (up to 25 MB), enter its title and course, and submit. The
PDF is saved on Render's private persistent disk, not in the Pages repository.

## Student records and Excel export

Before each download, students must enter their name, roll number, institution,
and country and agree to the notice. The private database records those fields,
the note, and the download time. Records are retained until you clear them on
the admin page. The Excel workbook has a detail sheet and a totals-by-note
sheet. Clearing student details does not reset aggregate download counters.

Set a strong admin password and do not share it with students. The export and
note-management page require that password.
