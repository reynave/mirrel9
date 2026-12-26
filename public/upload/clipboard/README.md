# Clipboard image uploads (`public/upload/clipboard`)

Runtime folder for images pasted into the Quill editor (`post.content` or
`widget.content`, `system/public/js/posts-editor.js`). Files in this folder are stored under random
UUID names and served publicly at `/upload/clipboard/<uuid>.<ext>` by the
`express.static` middleware for `public/` in `server.js` (`public/` is served at
the site root, `maxAge: '1h'`).

Every successful upload also inserts one row into the `clipboard` table with
`tableName = 'post'` or `'widget'`, `tableField = 'content'`, `tableId` = owning record id,
`fileName = '<uuid>.<ext>'` (the stored clipboard image name, e.g.
`3f0c2c9e-....png`), `presence = 1`, `inputBy`/`updateBy` = the logged-in user
id, and DB-default timestamps (`publishedDate`, `inputDate`, `updateDate` =
`CURRENT_TIMESTAMP`).

Keep this folder and this `README.md` in the repository: the upload controller
creates the folder with `fs.mkdir(..., { recursive: true })`, but Git does not
track empty directories. The uploaded image files themselves are runtime data
and are ignored by `.gitignore` (`public/upload/clipboard/*` except
`README.md`). Do not delete the folder or the README.

## Endpoint

| Item | Value |
| --- | --- |
| Method + path | `POST /api/v1/uploads/clipboard` |
| Router | `system/router/api/upload.router.js` (mounted at `/api/v1/uploads` in `system/router/api/index.js`) |
| Middleware | `system/middleware/upload.middleware.js` (`uploadClipboardImage`, multer `memoryStorage`) then `system/validation/upload.validation.js` (`clipboardRules`) + `validate` |
| Controller | `system/controller/api/upload.controller.js` (`clipboard`) |
| Model | `system/model/clipboard.model.js` (`create`, `findById` for the `clipboard` table) |
| Auth | `authenticateSessionOrToken` + `authorize('admin', 'editor')`: website session cookie `mirrel9.sid` (created by `POST /api/v1/auth/session`) or `Authorization: Bearer <JWT>`; other roles get `403`, guests `401` |
| Body | `multipart/form-data`: file in the field `image`, plus text fields `tableName` (required: `post`/`posts` stored as `post`, or `widget`/`widgets` stored as `widget`), `tableField` (optional, default `content`, only `content` accepted), `tableId` (required: existing `post.id` or `widget.id`) |
| Size limit | 5 MB per file (`MAX_FILE_SIZE = 5 * 1024 * 1024`) |
| Allowed types | PNG, JPEG, GIF, WebP - the request `Content-Type` must be `image/png`, `image/jpeg`, `image/gif`, or `image/webp`, and the stored bytes must match a real image signature (magic bytes) for one of those four formats |
| Stored name | `<uuid>.<ext>` (Node `crypto.randomUUID()`; extension comes from the detected signature: `png`, `jpg`, `gif`, `webp` - never from the client filename) |
| Stored location | `server/public/upload/clipboard/<uuid>.<ext>` |
| Public URL | `/upload/clipboard/<uuid>.<ext>` (relative URL, same origin) |
| Database record | One `clipboard` row per upload: `tableName='post'` or `'widget'`, `tableField='content'`, `tableId=<record.id>`, `fileName='<uuid>.<ext>'` (same value as the response `filename` and the last segment of `url`), `presence=1` (default), `inputBy`/`updateBy=<req.user.id>`, `publishedDate`/`inputDate`/`updateDate` = `CURRENT_TIMESTAMP` (default). DDL is in `system/database/schema.sql` (and the root `mirrel9_db.sql` dump). |

Success response (`201 Created`, standard `{ success, message, data }` envelope):

```json
{
  "success": true,
  "message": "Gambar berhasil diunggah",
  "data": {
    "id": 24,
    "url": "/upload/clipboard/3f0c2c9e-6d0e-4a6e-9f7d-5a0f2e1b8c44.png",
    "filename": "3f0c2c9e-6d0e-4a6e-9f7d-5a0f2e1b8c44.png",
    "mime": "image/png",
    "size": 18432
  }
}
```

`id` is the new `clipboard` row id (not the post id). "Gambar berhasil diunggah"
is Indonesian for "image uploaded successfully" (the API keeps its Indonesian
user-facing messages).

Error responses use the standard error envelope:

| Status | Cause |
| --- | --- |
| `400` | No file, wrong multipart field name (must be `image`), client MIME type outside the four allowed types, or file bytes are not a valid PNG/JPEG/GIF/WebP |
| `401` | No session cookie and no Bearer token |
| `403` | Authenticated user role is not `admin` or `editor` (e.g. `user`) |
| `413` | File is larger than 5 MB |
| `422` | Missing/invalid `tableName` (must be `post`/`posts` or `widget`/`widgets`), `tableField` (only `content`), or `tableId` (integer >= 1), or `tableId` does not match an existing `post`/`widget` row (`Post (tableId) tidak ditemukan` / `Widget (tableId) tidak ditemukan`) |

Example (PowerShell - use `curl.exe`, not the `curl` alias):

```powershell
# JWT Bearer
curl.exe -i -X POST http://localhost:3000/api/v1/uploads/clipboard `
  -H "Authorization: Bearer <TOKEN>" `
  -F "image=@C:\path\to\image.png;type=image/png" `
  -F "tableName=post" -F "tableField=content" -F "tableId=9"

# Website session cookie (log in first, save the cookie jar)
curl.exe -i -c cookies.txt -X POST http://localhost:3000/login `
  -H "Content-Type: application/x-www-form-urlencoded" `
  --data "email=admin@mirrel9.local&password=Admin%2312345"
curl.exe -i -b cookies.txt -X POST http://localhost:3000/api/v1/uploads/clipboard `
  -F "image=@C:\path\to\image.png;type=image/png" `
  -F "tableName=post" -F "tableField=content" -F "tableId=9"
```

## Editor behaviour (`system/public/js/posts-editor.js`)

- **Paste an image file**: a capture-phase `paste` listener on `document`
  (limited to the editor root) reads image `File` objects from
  `clipboardData.items` / `clipboardData.files`, calls `event.preventDefault()`
  and `event.stopPropagation()` so Quill's own paste handler never sees the
  binary paste, uploads each file through `uploadClipboardImage()`, and inserts
  the returned URL as a Quill image embed at the cursor.
- **Paste rich HTML with embedded images**: when pasted HTML contains
  `<img src="data:image/...">` or `<img src="blob:...">`, the script waits for
  Quill to paste it, then uploads each embedded image and swaps its `src` in the
  editor delta with the returned `/upload/clipboard/...` URL
  (`uploadEmbeddedDataImages()`).
- **Why upload instead of keeping base64**: `cleanHtml()`
  (`system/helper/sanitize.js`) drops `data:` URLs when the post is saved, so a
  pasted base64 image would disappear on save. Relative URLs such as
  `/upload/clipboard/<uuid>.png` are kept, so the saved `post.content` references
  the uploaded file.
- **Concurrency**: `isUploadingClipboard` blocks overlapping upload batches in
  one editor; a second paste while an upload is running shows the status message
  `Wait for the previous image upload to finish...` in the widget status element.
- **Status messages** use the English UI strings already used by the editor
  (`Uploading clipboard image...`, `Clipboard image uploaded`,
  `Failed to upload image: <message>`).
- **Clipboard table target**: before sending, `uploadClipboardImage()` reads the
  editor target from `mirrel-data-json` (`{ id, table, field }`) and appends
  `tableName` (editor alias `posts` is sent as `post`, `widgets` as `widget`), `tableField`
  (`content` for the Quill editor) and `tableId` (record id) to the `FormData`.
  If the metadata is missing/invalid the upload is aborted with
  `Invalid mirrel-data-json metadata on the editor.`
- The Quill toolbar `image` button is separate: it still prompts for an
  `http(s)://` image URL and inserts it directly (no upload).
- The client sends `FormData` without setting a `Content-Type` header so the
  browser adds the multipart boundary. The server never trusts the client
  filename, extension, or MIME type: it only accepts the upload when the bytes
  match a supported image signature.

## AI agent notes

- Keep the multipart fields in sync between
  `system/public/js/posts-editor.js` (`UPLOAD_CLIPBOARD_URL` form append:
  `image`, `tableName`, `tableField`, `tableId`),
  `system/middleware/upload.middleware.js` (`upload.single('image')`),
  `system/validation/upload.validation.js` (`clipboardRules`),
  `system/controller/api/upload.controller.js`, and this document when changing
  the contract.
- The endpoint runs behind `authenticateSessionOrToken`, so the browser editor
  works with the `/login` session cookie; do not add a route without
  `authorize('admin', 'editor')`.
- Only `tableName = 'post'` or `'widget'` / `tableField = 'content'` are accepted (aliases
  `posts`/`widgets` are normalized to `post`/`widget`), and `tableId` must be an existing
  `post.id` or `widget.id`; a missing record returns `422` before any file or row is written.
- Never trust `file.mimetype` alone - the controller re-detects the format from
  magic bytes (`IMAGE_SIGNATURES`) and uses the detected extension.
- Files stay in memory (multer `memoryStorage`) until the signature check
  passes; do not switch to `diskStorage` with original filenames.
- The image file is written first and the `clipboard` row second; if the
  `INSERT` fails the controller unlinks the file again, so a failed upload
  leaves neither file nor row.
- `fileName` in the `clipboard` row is the server-generated `<uuid>.<ext>`
  stored name (never the client filename); it matches the response `filename`
  and the basename of `url` / the file in `public/upload/clipboard/`.
- When changing `system/public/js/posts-editor.js`, bump the `?v=` cache-buster
  on its `<script>` tag in `system/view/admin/partials/cms-footer.ejs`
  (currently `?v=20261217-6`).
- This folder is runtime storage only: no cleanup/rotation is implemented yet,
  so orphaned images (and their `clipboard` rows, e.g. after a post is deleted)
  stay until removed manually. Uploaded files are ignored by Git; never commit
  them.
- Related docs: `AI-AGENT/agent-server.md` (repository map, REST API contract,
  security checklist), `AI-AGENT/agent-cms.md` (sections 6.5, 8.3, 8.4),
  `system/public/README.md`, `system/view/admin/partials/README.md`, and the
  Indonesian user guide in `README.md`.

