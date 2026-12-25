# BePrep Open — Public UPSC Study Archive

All credits to Toppers Repo and Nickel sheets.
A zero-build, open-access static website containing only **unencrypted public study datasets**:
- **GS Bank & Topper Copies** (`data/gs-data.json`, `data/topperscopy-copies.json`, `data/topperscopy-questions.json`, `data/topperscopy-syllabus.json`)
- **Essay Topper Sheet & PYQs** (`data/essay-sheet-data.json`)
- **Optional Subjects** (`data/topperscopy-optionals.json`, `data/topperscopy-syllabus-optionals.json`)
- **Sociology Topper Index** (`data/sociology-excel-data.json`)
- **Prelims PYQ MCQ Practice** (`prelims/index.html`)

No login, no server, no environment variables, and **no encrypted MAB files or private keys** are included.

## Hosting (Free)
- **GitHub Pages:** Push all files in this folder to a public repository and enable **Settings → Pages → Deploy from branch (`main`, root `/`)**.
- **Vercel:** Drag/import the folder or repo as a static site (Framework Preset: **Other**, Build Command: empty, Output Directory: `.`).
- **Netlify:** Drop the folder into Netlify Drop or connect the repository.

## Saving Progress
1. **Automatic Browser Storage:** Every **Mark Done** and **For Review** button saves immediately to `localStorage` using BharatPrep/V3 compatible keys (`upsc-progress`, `upsc-toppers-progress`, plus `pre-*` and `soc-*`).
2. **JSON Backup:** Open **Save & Sync → Export Progress JSON** to save a portable backup, or **Import JSON** to restore on another device.
3. **Optional Google Apps Script Sync:** Enter your own deployed Google Apps Script Web App URL (and optional token) in **Save & Sync**. The URL stays strictly in your own browser storage. Your script should accept `POST` JSON with `action: "save"` (`{ action, token, data }`) and `action: "load"` (`{ action, token }`, returning `{ ok: true, data: { ... } }`).

## Notes on External PDFs
- **Google Drive links** open inside the built-in preview modal (or directly in a new tab at `#page=N`).
- **Legacy `cdn.visionias.in` S3 links** may return HTTP 403 `AccessDenied` from the upstream server; each card provides a **Find Archived Copy** search link.
