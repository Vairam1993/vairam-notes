#!/usr/bin/env python3
import base64
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import zipfile
from datetime import datetime, timezone
from email.parser import BytesParser
from email.policy import default
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlparse
from xml.sax.saxutils import escape


ROOT = Path(__file__).resolve().parent
SITE_DIR = ROOT / "docs"
DATA_DIR = Path(os.environ.get("DATA_DIR", ROOT / "data"))
NOTES_DIR = DATA_DIR / "notes"
DB_PATH = DATA_DIR / "downloads.sqlite3"
SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
MAX_FORM_BYTES = 16 * 1024
MAX_UPLOAD_BYTES = 26 * 1024 * 1024
ALLOWED_ORIGINS = {
    origin.strip().rstrip("/")
    for origin in os.environ.get(
        "ALLOWED_ORIGINS",
        "http://localhost:8000,http://127.0.0.1:8000",
    ).split(",")
    if origin.strip()
}


def initialize_database():
    NOTES_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as database:
        database.executescript(
            """
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                course TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                filename TEXT NOT NULL UNIQUE,
                updated TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS download_counts (
                note_id TEXT PRIMARY KEY,
                count INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS download_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                downloaded_at TEXT NOT NULL,
                student_name TEXT NOT NULL,
                roll_number TEXT NOT NULL,
                institution TEXT NOT NULL,
                country TEXT NOT NULL,
                note_id TEXT NOT NULL,
                note_title TEXT NOT NULL
            );
            """
        )


def column_name(number):
    letters = ""
    while number:
        number, remainder = divmod(number - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters


def safe_xml_text(value):
    text = str(value)
    text = "".join(
        character
        for character in text
        if character in "\t\n\r" or ord(character) >= 0x20
    )
    return escape(text)


def make_worksheet(rows):
    sheet_rows = []
    for row_number, values in enumerate(rows, start=1):
        cells = []
        for column_number, value in enumerate(values, start=1):
            reference = f"{column_name(column_number)}{row_number}"
            cells.append(
                f'<c r="{reference}" t="inlineStr"><is><t xml:space="preserve">'
                f"{safe_xml_text(value)}</t></is></c>"
            )
        sheet_rows.append(f'<row r="{row_number}">{"".join(cells)}</row>')
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<sheetData>{''.join(sheet_rows)}</sheetData></worksheet>"
    )


def make_workbook(details, summary):
    output = BytesIO()
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    root_relationships = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Download details" sheetId="1" r:id="rId1"/>'
        '<sheet name="Counts by note" sheetId="2" r:id="rId2"/></sheets></workbook>'
    )
    workbook_relationships = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
        "</Relationships>"
    )
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as workbook_zip:
        workbook_zip.writestr("[Content_Types].xml", content_types)
        workbook_zip.writestr("_rels/.rels", root_relationships)
        workbook_zip.writestr("xl/workbook.xml", workbook)
        workbook_zip.writestr("xl/_rels/workbook.xml.rels", workbook_relationships)
        workbook_zip.writestr("xl/worksheets/sheet1.xml", make_worksheet(details))
        workbook_zip.writestr("xl/worksheets/sheet2.xml", make_worksheet(summary))
    return output.getvalue()


class NotesHandler(SimpleHTTPRequestHandler):
    server_version = "LectureNotes"
    sys_version = ""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE_DIR), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; script-src 'self'; "
            "img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; "
            "base-uri 'self'; object-src 'none'",
        )
        super().end_headers()

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path == "/api/notes":
            self.send_notes()
        elif path == "/admin":
            if self.authenticate_admin():
                self.send_admin_page()
        elif path == "/admin/export.xlsx":
            if self.authenticate_admin():
                self.send_excel()
        elif path == "/admin.js":
            if self.authenticate_admin():
                try:
                    self.send_bytes((ROOT / "admin.js").read_bytes(), "text/javascript; charset=utf-8")
                except OSError:
                    self.send_error(500, "Admin script is unavailable")
        elif path == "/admin.css":
            if self.authenticate_admin():
                try:
                    self.send_bytes((ROOT / "admin.css").read_bytes(), "text/css; charset=utf-8")
                except OSError:
                    self.send_error(500, "Admin stylesheet is unavailable")
        elif path == "/":
            self.path = "/index.html"
            super().do_GET()
        elif path in {"/index.html", "/styles.css", "/app.js", "/config.js"}:
            self.path = path
            super().do_GET()
        elif path.startswith("/download/"):
            self.send_error(405, "Submit the student details form to download this note")
        else:
            self.send_error(404)

    def do_POST(self):
        path = unquote(urlparse(self.path).path)
        if path.startswith("/download/"):
            self.record_and_send_download(path.removeprefix("/download/"))
        elif path == "/admin/upload":
            if self.authenticate_admin() and self.check_same_origin():
                self.upload_note()
        elif path == "/admin/clear":
            if self.authenticate_admin() and self.check_same_origin():
                self.clear_student_records()
        else:
            self.send_error(404)

    def do_OPTIONS(self):
        if not self.check_cors_origin():
            self.send_error(403, "Origin is not allowed")
            return
        self.send_response(204)
        self.add_cors_headers()
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_HEAD(self):
        self.send_error(405)

    def check_cors_origin(self):
        origin = self.headers.get("Origin")
        if origin is None:
            self.cors_origin = None
            return True
        normalized_origin = origin.rstrip("/")
        if normalized_origin not in ALLOWED_ORIGINS:
            self.cors_origin = None
            return False
        self.cors_origin = normalized_origin
        return True

    def add_cors_headers(self):
        origin = getattr(self, "cors_origin", None)
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Expose-Headers", "Content-Disposition")
            self.send_header("Vary", "Origin")

    def check_same_origin(self):
        origin = self.headers.get("Origin")
        if origin is None or urlparse(origin).netloc != self.headers.get("Host"):
            self.send_json({"error": "Admin requests must come from this site."}, 403)
            return False
        return True

    def authenticate_admin(self):
        expected_user = os.environ.get("ADMIN_USERNAME", "instructor")
        expected_password = os.environ.get("ADMIN_PASSWORD", "")
        if len(expected_password) < 16:
            self.send_json(
                {"error": "Set ADMIN_PASSWORD to a secret of at least 16 characters."},
                503,
            )
            return False
        authorization = self.headers.get("Authorization", "")
        scheme, _, encoded = authorization.partition(" ")
        try:
            decoded = base64.b64decode(encoded, validate=True).decode("utf-8")
            username, separator, password = decoded.partition(":")
        except (ValueError, UnicodeDecodeError):
            username, separator, password = "", "", ""
        if (
            scheme.lower() != "basic"
            or not separator
            or not hmac.compare_digest(username.encode("utf-8"), expected_user.encode("utf-8"))
            or not hmac.compare_digest(password.encode("utf-8"), expected_password.encode("utf-8"))
        ):
            self.send_response(401)
            self.send_header("WWW-Authenticate", 'Basic realm="Lecture notes admin", charset="UTF-8"')
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return False
        return True

    def send_admin_page(self):
        try:
            content = (ROOT / "admin.html").read_bytes()
            self.send_bytes(content, "text/html; charset=utf-8", cache_control="no-store")
        except OSError:
            self.send_error(500, "Admin page is unavailable")

    def send_notes(self):
        if not self.check_cors_origin():
            self.send_json({"error": "Origin is not allowed."}, 403)
            return
        try:
            with sqlite3.connect(DB_PATH) as database:
                notes = database.execute(
                    """
                    SELECT n.id, n.title, n.course, n.description, n.updated,
                           n.filename, COALESCE(c.count, 0)
                    FROM notes n
                    LEFT JOIN download_counts c ON c.note_id = n.id
                    ORDER BY n.updated DESC, n.title COLLATE NOCASE
                    """
                ).fetchall()
            payload = []
            for note_id, title, course, description, updated, filename, count in notes:
                note_path = (NOTES_DIR / filename).resolve()
                if note_path.parent != NOTES_DIR.resolve() or not note_path.is_file():
                    continue
                payload.append(
                    {
                        "id": note_id,
                        "title": title,
                        "course": course,
                        "description": description,
                        "updated": updated,
                        "format": note_path.suffix.lstrip(".").upper() or "FILE",
                        "size": note_path.stat().st_size,
                        "downloads": count,
                    }
                )
            self.send_json(payload)
        except sqlite3.Error:
            self.send_json({"error": "Could not load notes."}, 500)

    def record_and_send_download(self, note_id):
        if not self.check_cors_origin():
            self.send_json({"error": "Origin is not allowed."}, 403)
            return
        if not SLUG_PATTERN.fullmatch(note_id):
            self.send_json({"error": "Note not found."}, 404)
            return
        content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if content_type != "application/x-www-form-urlencoded" or length > MAX_FORM_BYTES:
            self.send_json({"error": "Invalid download form."}, 400)
            return
        try:
            form = parse_qs(
                self.rfile.read(length).decode("utf-8"),
                keep_blank_values=True,
                max_num_fields=12,
            )
        except (UnicodeDecodeError, ValueError):
            self.send_json({"error": "Invalid download form."}, 400)
            return

        def form_value(field, maximum):
            value = form.get(field, [""])[0].strip()
            if not value or len(value) > maximum or any(ord(char) < 32 for char in value):
                return None
            return value

        student = {
            "name": form_value("name", 120),
            "roll_number": form_value("roll_number", 80),
            "institution": form_value("institution", 200),
            "country": form_value("country", 120),
        }
        if any(value is None for value in student.values()) or form.get("consent") != ["yes"]:
            self.send_json(
                {"error": "Complete every field and agree to the access-record notice."},
                400,
            )
            return

        try:
            with sqlite3.connect(DB_PATH, timeout=10) as database:
                note = database.execute(
                    "SELECT title, filename FROM notes WHERE id = ?",
                    (note_id,),
                ).fetchone()
                if note is None:
                    self.send_json({"error": "Note not found."}, 404)
                    return
                title, filename = note
                note_path = (NOTES_DIR / filename).resolve()
                if note_path.parent != NOTES_DIR.resolve() or not note_path.is_file():
                    self.send_json({"error": "Note file is unavailable."}, 404)
                    return
                downloaded_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
                database.execute(
                    """
                    INSERT INTO download_records
                        (downloaded_at, student_name, roll_number, institution, country, note_id, note_title)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        downloaded_at,
                        student["name"],
                        student["roll_number"],
                        student["institution"],
                        student["country"],
                        note_id,
                        title,
                    ),
                )
                database.execute(
                    """
                    INSERT INTO download_counts (note_id, count) VALUES (?, 1)
                    ON CONFLICT(note_id) DO UPDATE SET count = count + 1
                    """,
                    (note_id,),
                )
            self.send_file_download(note_path)
        except sqlite3.Error:
            self.send_json({"error": "Could not record this download."}, 500)
        except OSError:
            self.send_error(500, "Could not send the note file")

    def send_file_download(self, note_path):
        content_type = mimetypes.guess_type(note_path.name)[0] or "application/octet-stream"
        fallback_name = re.sub(r"[^A-Za-z0-9._-]", "_", note_path.name)
        encoded_name = quote(note_path.name, safe="")
        self.send_response(200)
        self.add_cors_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(note_path.stat().st_size))
        self.send_header(
            "Content-Disposition",
            f"attachment; filename=\"{fallback_name}\"; filename*=UTF-8''{encoded_name}",
        )
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with note_path.open("rb") as note_file:
            while chunk := note_file.read(64 * 1024):
                self.wfile.write(chunk)

    def upload_note(self):
        if self.headers.get("Content-Type", "").split(";", 1)[0].lower() != "multipart/form-data":
            self.send_json({"error": "Use the note upload form."}, 400)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_UPLOAD_BYTES:
            self.send_json({"error": "Upload must be smaller than 25 MB."}, 413)
            return
        content_type = self.headers.get("Content-Type", "")
        try:
            message = BytesParser(policy=default).parsebytes(
                b"Content-Type: "
                + content_type.encode("ascii")
                + b"\r\nMIME-Version: 1.0\r\n\r\n"
                + self.rfile.read(length)
            )
            if not message.is_multipart():
                raise ValueError("Invalid multipart form")
            fields = {}
            upload = None
            for part in message.iter_parts():
                field_name = part.get_param("name", header="content-disposition")
                payload = part.get_payload(decode=True) or b""
                if field_name == "file":
                    upload = (part.get_filename() or "", payload)
                elif field_name in {"title", "course", "description"}:
                    fields[field_name] = payload.decode("utf-8").strip()
        except (ValueError, UnicodeDecodeError, AttributeError):
            self.send_json({"error": "Invalid upload form."}, 400)
            return

        title = fields.get("title", "")
        course = fields.get("course", "")
        description = fields.get("description", "")
        if (
            not title
            or len(title) > 160
            or not course
            or len(course) > 160
            or len(description) > 500
            or upload is None
            or not upload[0].lower().endswith(".pdf")
            or not upload[1].startswith(b"%PDF-")
        ):
            self.send_json(
                {"error": "Provide a title, course, and valid PDF (maximum 25 MB)."},
                400,
            )
            return

        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "lecture-note"
        note_id = f"{slug[:48]}-{secrets.token_hex(3)}"
        filename = f"{note_id}.pdf"
        note_path = NOTES_DIR / filename
        try:
            note_path.write_bytes(upload[1])
            with sqlite3.connect(DB_PATH) as database:
                database.execute(
                    """
                    INSERT INTO notes (id, title, course, description, filename, updated)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        note_id,
                        title,
                        course,
                        description,
                        filename,
                        datetime.now(timezone.utc).date().isoformat(),
                    ),
                )
            self.send_json({"message": "Note added to the library."}, 201)
        except (OSError, sqlite3.Error):
            note_path.unlink(missing_ok=True)
            self.send_json({"error": "Could not save this note."}, 500)

    def send_excel(self):
        try:
            with sqlite3.connect(DB_PATH) as database:
                records = database.execute(
                    """
                    SELECT downloaded_at, student_name, roll_number, institution, country,
                           note_id, note_title
                    FROM download_records
                    ORDER BY downloaded_at DESC, id DESC
                    """
                ).fetchall()
                notes = database.execute(
                    """
                    SELECT n.id, n.title, COALESCE(c.count, 0), COUNT(r.id)
                    FROM notes n
                    LEFT JOIN download_counts c ON c.note_id = n.id
                    LEFT JOIN download_records r ON r.note_id = n.id
                    GROUP BY n.id, n.title, c.count
                    ORDER BY n.title COLLATE NOCASE
                    """
                ).fetchall()
            details = [[
                "Downloaded at (UTC)",
                "Student name",
                "Roll number",
                "Institution",
                "Country",
                "Note ID",
                "Note title",
            ]]
            details.extend([list(record) for record in records])
            summary = [["Note title", "Note ID", "Lifetime downloads", "Retained student records"]]
            summary.extend([list(note) for note in notes])
            content = make_workbook(details, summary)
            self.send_response(200)
            self.send_header(
                "Content-Type",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
            self.send_header("Content-Disposition", 'attachment; filename="lecture-downloads.xlsx"')
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(content)
        except sqlite3.Error:
            self.send_json({"error": "Could not export download records."}, 500)

    def clear_student_records(self):
        if self.headers.get("Content-Type", "").split(";", 1)[0].lower() != "application/json":
            self.send_json({"error": "Invalid request."}, 400)
            return
        if self.headers.get("X-Admin-Action") != "clear-records":
            self.send_json({"error": "Invalid request."}, 403)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 1024:
                raise ValueError("Request is too large")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if payload != {"confirm": True}:
                raise ValueError("Confirmation required")
            with sqlite3.connect(DB_PATH) as database:
                database.execute("DELETE FROM download_records")
            self.send_json({"message": "Student details deleted. Aggregate counters were kept."})
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
            self.send_json({"error": "Confirm deletion to clear student details."}, 400)
        except sqlite3.Error:
            self.send_json({"error": "Could not clear student details."}, 500)

    def send_json(self, payload, status=200):
        encoded = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.add_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def send_bytes(self, content, content_type, cache_control="no-store"):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    initialize_database()
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), NotesHandler)
    print(f"Lecture notes API listening on http://0.0.0.0:{port}")
    server.serve_forever()
