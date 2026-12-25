# BharatPrep Open — Public UPSC Study Archive

Zero-build, open-access static website containing **only unencrypted public datasets** (zero login, zero encrypted MAB files, zero private keys).

## Pages Included
- `toppers.html` — **Standalone Toppers Archive** (self-contained single HTML file!): **117,288 extracted questions**, **31,690 unique prompts**, **1,951 toppers**, **11,157 booklets**, official GS I–IV & Essay syllabus topic filter, Mark Done / For Review, and `Code.gs` sync.
- `index.html` / `gs.html` — GS Bank (10,279 questions) + Topper comparison.
- `essay.html` — Essay Topper Sheet (306 copies, Handwritten & Typed Drive links + 96 PYQs).
- `optionals.html` — 1,644 Optional Subject topper booklets (14 subjects).
- `sociology.html` — 5,531 Sociology Optional questions across 415 Drive PDFs.
- `prelims/index.html` — Responsive Prelims PYQ MCQ Practice.
- `Code.gs` — Standalone Google Apps Script for optional personal Google Sheets progress sync.

## Required Files to Upload for `toppers.html` on GitHub
If uploading only the Toppers page to an existing GitHub repo, upload these 4 files (all under GitHub's 25 MB web upload limit):
1. `toppers.html`
2. `data/topperscopy-copies.json` (1.6 MB)
3. `data/topperscopy-questions.json` (12.9 MB)
4. `data/topperscopy-syllabus.json` (34 KB)

## Sync Setup (`Code.gs`)
1. Open a Google Sheet → **Extensions → Apps Script** → paste `Code.gs` → **Save**.
2. *(Optional)* **Project Settings → Script Properties** → add `SYNC_TOKEN`.
3. **Deploy → New deployment → Web app** (**Execute as: Me**, **Who has access: Anyone**).
4. Paste the `/exec` URL (and passcode, if set) inside **Save & Sync**.
