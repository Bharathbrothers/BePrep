/* BharatPrep Open — Zero-build open-access UPSC study archive
 * Pure static JS, safe DOM helpers (no raw HTML injection), compatible localStorage keys.
 */
(() => {
  'use strict';

  const GS_KEY = 'upsc-progress';
  const TOPPERS_KEY = 'upsc-toppers-progress';
  const THEME_KEY = 'mainsprep-theme';
  const SYNC_URL_KEY = 'bp-open-sync-url';
  const SYNC_TOKEN_KEY = 'bp-open-sync-token';
  const PAGE_SIZE = 40;

  const state = {
    section: 'gs',
    gsMode: 'bank',      // 'bank' | 'compare' | 'topper'
    essayMode: 'copies', // 'copies' | 'pyqs'
    q: '',
    filterA: '',
    filterB: '',
    status: '',
    page: 1,
    limit: PAGE_SIZE,
    loadSeq: 0,
    loadingMsg: 'Loading archive data…',
    loading: false,
    cache: {
      gs: null,
      copies: null,
      questions: null,
      essay: null,
      optionals: null,
      sociology: null,
    },
    derived: {
      toppersList: null,
      urlMeta: null,
      compareGroups: null,
      gsTopics: null,
      essayCats: null,
      optSubjects: null,
      optYears: null,
      socPapers: null,
    },
    progress: {
      gs: readJson(GS_KEY, {}),
      toppers: readJson(TOPPERS_KEY, {}),
    },
    preview: {
      bucket: 'toppers',
      key: '',
      title: '',
      subtitle: '',
      url: '',
      page: 0,
    },
  };

  // Safe DOM factory
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = String(v);
        else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, String(v));
      }
    }
    if (children !== undefined && children !== null) {
      const list = Array.isArray(children) ? children : [children];
      for (const c of list) {
        if (c === null || c === undefined || c === false) continue;
        node.appendChild(typeof c === 'string' || typeof c === 'number'
          ? document.createTextNode(String(c))
          : c);
      }
    }
    return node;
  }

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      showToast('Browser storage is full or blocked.');
    }
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function sanitizeUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
      const u = new URL(s);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch {
      return '';
    }
  }

  function drivePreviewUrl(rawUrl, page) {
    const safe = sanitizeUrl(rawUrl);
    if (!safe) return '';
    const m = safe.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i) ||
              safe.match(/drive\.google\.com\/open\?id=([^&#]+)/i);
    if (m) {
      return `https://drive.google.com/file/d/${encodeURIComponent(m[1])}/preview${page > 0 ? `#page=${page}` : ''}`;
    }
    return '';
  }

  function driveViewUrl(fileId, page) {
    const id = encodeURIComponent(String(fileId || '').trim());
    if (!id) return '';
    return `https://drive.google.com/file/d/${id}/view${page > 0 ? `#page=${page}` : ''}`;
  }

  function driveEmbedFromId(fileId, page) {
    const id = encodeURIComponent(String(fileId || '').trim());
    if (!id) return '';
    return `https://drive.google.com/file/d/${id}/preview${page > 0 ? `#page=${page}` : ''}`;
  }

  function isLegacyVisionCdn(url) {
    return /^https?:\/\/cdn\.visionias\.in\/toppersanswerbooklet\//i.test(String(url || ''));
  }

  function archiveSearchUrl(query) {
    return `https://www.google.com/search?q=${encodeURIComponent(String(query || '').trim() + ' UPSC topper copy pdf')}`;
  }

  function withPage(url, page) {
    const safe = sanitizeUrl(url);
    if (!safe) return '';
    if (!page || page <= 0) return safe;
    const base = safe.split('#')[0];
    return `${base}#page=${page}`;
  }

  // Progress helpers
  function getStatus(bucket, key) {
    const map = bucket === 'gs' ? state.progress.gs : state.progress.toppers;
    const entry = map && map[key];
    return entry && (entry.s === 'done' || entry.s === 'review') ? entry.s : '';
  }

  function setStatus(bucket, key, nextStatus) {
    const map = bucket === 'gs' ? state.progress.gs : state.progress.toppers;
    const current = getStatus(bucket, key);
    if (current === nextStatus || !nextStatus) {
      delete map[key];
    } else {
      map[key] = { s: nextStatus, d: today() };
    }
    writeJson(bucket === 'gs' ? GS_KEY : TOPPERS_KEY, map);
    updateProgressCounters();
    if (!dom.previewModal.hidden && state.preview.bucket === bucket && state.preview.key === key) {
      syncPreviewStatusButtons();
    }
  }

  function updateProgressCounters() {
    let done = 0;
    let review = 0;
    for (const bucket of [state.progress.gs, state.progress.toppers]) {
      for (const v of Object.values(bucket || {})) {
        if (v && v.s === 'done') done++;
        else if (v && v.s === 'review') review++;
      }
    }
    dom.statDone.textContent = done.toLocaleString();
    dom.statReview.textContent = review.toLocaleString();
  }

  let toastTimer = null;
  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { dom.toast.hidden = true; }, 2800);
  }

  function statusButtons(bucket, key, onChange) {
    const st = getStatus(bucket, key);
    const doneBtn = el('button', {
      type: 'button',
      class: `btn btn-status${st === 'done' ? ' is-done' : ''}`,
      text: st === 'done' ? '✓ Done' : 'Mark Done',
      'aria-pressed': st === 'done' ? 'true' : 'false',
      onClick: () => {
        setStatus(bucket, key, 'done');
        if (onChange) onChange();
        else render();
      },
    });
    const revBtn = el('button', {
      type: 'button',
      class: `btn btn-status${st === 'review' ? ' is-review' : ''}`,
      text: st === 'review' ? '★ Review' : 'Review',
      'aria-pressed': st === 'review' ? 'true' : 'false',
      onClick: () => {
        setStatus(bucket, key, 'review');
        if (onChange) onChange();
        else render();
      },
    });
    return [doneBtn, revBtn];
  }

  function openPreview({ bucket, key, title, subtitle, url, fileId, page }) {
    const p = Number(page) || 0;
    const directUrl = fileId ? driveViewUrl(fileId, p) : withPage(url, p);
    const embedUrl = fileId ? driveEmbedFromId(fileId, p) : drivePreviewUrl(url, p);
    const restricted = isLegacyVisionCdn(url);

    state.preview = { bucket, key, title, subtitle, url: directUrl, page: p };
    dom.previewTitle.textContent = title || 'Document Preview';
    dom.previewSubtitle.textContent = subtitle || '';
    dom.previewOpenExt.href = directUrl || '#';
    dom.previewOpenExt.hidden = !directUrl;
    syncPreviewStatusButtons();

    if (embedUrl) {
      dom.previewIframe.src = embedUrl;
      dom.previewIframe.hidden = false;
      dom.previewFallback.hidden = true;
    } else {
      dom.previewIframe.src = 'about:blank';
      dom.previewIframe.hidden = true;
      dom.previewFallback.hidden = false;
      dom.previewFallbackMsg.textContent = restricted
        ? 'This legacy cdn.visionias.in booklet is restricted (HTTP 403 AccessDenied) on the original host. Try searching for an archived copy below.'
        : 'This external publisher PDF does not permit inline preview inside a frame. Open it directly in a new tab or search for an archived copy.';
      dom.previewFallbackOpen.href = directUrl || '#';
      dom.previewFallbackOpen.hidden = !directUrl;
      dom.previewFallbackSearch.href = archiveSearchUrl(title || subtitle);
    }
    dom.previewModal.hidden = false;
  }

  function syncPreviewStatusButtons() {
    const st = state.preview.key ? getStatus(state.preview.bucket, state.preview.key) : '';
    dom.previewBtnDone.className = `btn btn-status${st === 'done' ? ' is-done' : ''}`;
    dom.previewBtnDone.textContent = st === 'done' ? '✓ Done' : 'Mark Done';
    dom.previewBtnReview.className = `btn btn-status${st === 'review' ? ' is-review' : ''}`;
    dom.previewBtnReview.textContent = st === 'review' ? '★ Review' : 'For Review';
    dom.previewBtnDone.hidden = !state.preview.key;
    dom.previewBtnReview.hidden = !state.preview.key;
  }

  function closePreview() {
    dom.previewModal.hidden = true;
    dom.previewIframe.src = 'about:blank';
    render();
  }

  // Resilient data loading (subpath-safe, Cache API, retries, timeout, streaming progress)
  const DATA_CACHE_NAME = 'bharatprep-open-data-v1';

  function baseDirHref() {
    const href = window.location.href.split('#')[0].split('?')[0];
    return href.endsWith('/') ? href : href.slice(0, href.lastIndexOf('/') + 1);
  }

  function dataCandidates(fileName) {
    const base = baseDirHref();
    return [new URL('data/' + fileName, base).href, new URL(fileName, base).href];
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function setLoadingMessage(msg, seq) {
    if (seq !== undefined && seq !== state.loadSeq) return;
    state.loadingMsg = msg;
    if (dom.resultsMeta) dom.resultsMeta.textContent = msg;
    const box = dom.contentArea && dom.contentArea.querySelector('.state-box');
    if (box && state.loading) box.textContent = msg;
  }

  async function fetchStreamJson(url, label, seq) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 60000) : null;
    try {
      const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'default' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const totalBytes = Number(res.headers.get('content-length')) || 0;
      if (!res.body || !res.body.getReader || totalBytes < 500000) {
        const text = await res.text();
        return { data: JSON.parse(text), responseText: text };
      }
      const reader = res.body.getReader();
      const chunks = [];
      let received = 0;
      let lastReport = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        const now = Date.now();
        if (now - lastReport > 140) {
          lastReport = now;
          const mb = (received / 1048576).toFixed(1);
          const totMb = (totalBytes / 1048576).toFixed(1);
          setLoadingMessage(`Downloading ${label}: ${mb} / ${totMb} MB…`, seq);
        }
      }
      const merged = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) { merged.set(c, offset); offset += c.byteLength; }
      const text = new TextDecoder('utf-8').decode(merged);
      setLoadingMessage(`Parsing ${label}…`, seq);
      return { data: JSON.parse(text), responseText: text };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchJsonCached(cacheKey, fileName, seq) {
    if (state.cache[cacheKey]) return state.cache[cacheKey];
    const urls = dataCandidates(fileName);
    const cacheApi = typeof caches !== 'undefined' ? caches : null;

    if (cacheApi) {
      try {
        const cache = await cacheApi.open(DATA_CACHE_NAME);
        for (const u of urls) {
          const hit = await cache.match(u);
          if (hit) {
            setLoadingMessage(`Opening cached ${fileName}…`, seq);
            const data = await hit.json();
            state.cache[cacheKey] = data;
            return data;
          }
        }
      } catch { /* ignore private-browsing Cache API errors */ }
    }

    let lastErr = null;
    for (const u of urls) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          if (attempt > 1) setLoadingMessage(`Retrying ${fileName} (${attempt}/3)…`, seq);
          else setLoadingMessage(`Loading ${fileName}…`, seq);
          const { data, responseText } = await fetchStreamJson(u, fileName, seq);
          state.cache[cacheKey] = data;
          if (cacheApi) {
            try {
              const cache = await cacheApi.open(DATA_CACHE_NAME);
              await cache.put(u, new Response(responseText, { headers: { 'Content-Type': 'application/json' } }));
            } catch { /* quota exceeded */ }
          }
          return data;
        } catch (err) {
          lastErr = err;
          if (err && /HTTP 404/.test(String(err.message))) break; // try fallback path right away
          if (attempt < 3) await sleep(attempt === 1 ? 600 : 1400);
        }
      }
    }
    throw new Error(`Could not load ${fileName} (${lastErr && lastErr.message ? lastErr.message : 'network error'}). Ensure data/${fileName} is uploaded to GitHub Pages.`);
  }

  async function ensureSectionData(seq) {
    if (state.section === 'prelims') return;
    if (state.section === 'gs') {
      if (state.gsMode === 'bank') {
        const d = await fetchJsonCached('gs', 'gs-data.json', seq);
        if (!state.derived.gsTopics) {
          const set = new Set();
          for (const t of d.t || []) if (t && t[1]) set.add(String(t[1]));
          state.derived.gsTopics = [...set].sort();
        }
      } else {
        const copies = await fetchJsonCached('copies', 'topperscopy-copies.json', seq);
        if (!state.derived.toppersList) {
          const urlMeta = new Map();
          const list = [];
          for (const [name, info] of Object.entries(copies.toppers || {})) {
            const arr = info.copies || [];
            list.push({ name, air: info.air || 0, year: info.year || 0, copies: arr });
            for (const c of arr) {
              if (c && c[2] && !urlMeta.has(c[2])) {
                urlMeta.set(c[2], { topper: name, air: info.air || 0, year: info.year || 0, paper: c[0] || '', source: c[1] || '' });
              }
            }
          }
          list.sort((a, b) => (b.year - a.year) || ((a.air || 9999) - (b.air || 9999)) || a.name.localeCompare(b.name));
          state.derived.toppersList = list;
          state.derived.urlMeta = urlMeta;
        }
        if (state.gsMode === 'compare') {
          const qd = await fetchJsonCached('questions', 'topperscopy-questions.json', seq);
          if (!state.derived.compareGroups) {
            const groups = new Map();
            const urls = qd.u || [];
            const qs = qd.q || [];
            const rows = qd.r || [];
            for (let i = 0; i < rows.length; i++) {
              const row = rows[i];
              const u = urls[row[0]];
              const qt = qs[row[2]];
              if (u && qt) {
                const page = row[1] || 0;
                const norm = qt.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120);
                if (norm) {
                  let g = groups.get(norm);
                  if (!g) {
                    g = { key: norm, text: qt, items: [], papers: new Set() };
                    groups.set(norm, g);
                  }
                  const meta = state.derived.urlMeta.get(u) || { topper: 'Unknown', air: 0, year: 0, paper: '', source: '' };
                  if (meta.paper) g.papers.add(meta.paper);
                  g.items.push({ url: u, page, ...meta });
                }
              }
              if (i > 0 && i % 15000 === 0) {
                setLoadingMessage(`Indexing ${i.toLocaleString()} / ${rows.length.toLocaleString()} topper questions…`, seq);
                await sleep(0);
                if (seq !== state.loadSeq) return;
              }
            }
            const arr = [...groups.values()].map((g) => ({
              key: g.key,
              text: g.text,
              items: g.items,
              papers: [...g.papers],
            }));
            arr.sort((a, b) => b.items.length - a.items.length);
            state.derived.compareGroups = arr;
          }
        }
      }
    } else if (state.section === 'essay') {
      const es = await fetchJsonCached('essay', 'essay-sheet-data.json', seq);
      if (!state.derived.essayCats) {
        const s = new Set();
        for (const e of es.essays || []) for (const c of e.cats || []) if (c && c[0]) s.add(c[0]);
        for (const p of es.pyqs || []) for (const c of p.cats || []) if (c && c[0]) s.add(c[0]);
        state.derived.essayCats = [...s].sort();
      }
    } else if (state.section === 'optionals') {
      const opt = await fetchJsonCached('optionals', 'topperscopy-optionals.json', seq);
      if (!state.derived.optSubjects) {
        const subs = new Set();
        const yrs = new Set();
        for (const e of opt.entries || []) {
          if (e.s) subs.add(e.s);
          if (e.y) yrs.add(String(e.y));
        }
        state.derived.optSubjects = [...subs].sort();
        state.derived.optYears = [...yrs].sort((a, b) => Number(b) - Number(a));
      }
    } else if (state.section === 'sociology') {
      await fetchJsonCached('sociology', 'sociology-excel-data.json', seq);
    }
  }

  // UI config per section
  const SECTIONS = {
    gs: {
      title: 'GS Bank & Topper Copies',
      subtitle: 'Search 10,279 GS questions, compare multiple toppers writing on the same prompt across 117,000+ extracted questions, or browse 1,951 toppers. Save progress on every item.',
      tabs: [
        { id: 'bank', label: 'GS Bank (10,279)' },
        { id: 'compare', label: 'Compare Topper Answers' },
        { id: 'topper', label: 'By Topper (1,951)' },
      ],
    },
    essay: {
      title: 'Essay Topper Sheet & PYQs',
      subtitle: '306 mapped essay copies (Handwritten & Typed Google Drive links) plus 96 categorized UPSC Essay PYQs.',
      tabs: [
        { id: 'copies', label: 'Topper Essay Copies (306)' },
        { id: 'pyqs', label: 'Essay PYQs (96)' },
      ],
    },
    optionals: {
      title: 'Optional Subject Topper Copies',
      subtitle: '1,644 topper test booklets across 14 optional subjects with extracted page-linked questions.',
      tabs: [],
    },
    sociology: {
      title: 'Sociology Optional Topper Index',
      subtitle: '5,531 extracted Sociology questions & excerpts across 415 Drive-hosted PDFs — filter by Paper I/II, thinker, concept, or question.',
      tabs: [],
    },
    prelims: {
      title: 'Prelims PYQ MCQ Practice',
      subtitle: 'Responsive standalone MCQ practice workspace. Attempts save automatically in your browser.',
      tabs: [],
    },
  };

  function populateSelect(select, placeholder, options, value) {
    select.textContent = '';
    select.appendChild(el('option', { value: '', text: placeholder }));
    for (const opt of options) {
      const o = typeof opt === 'string' ? { v: opt, l: opt } : opt;
      select.appendChild(el('option', { value: o.v, text: o.l }));
    }
    select.value = value || '';
  }

  function configureControls() {
    const cfg = SECTIONS[state.section];
    dom.sectionTitle.textContent = cfg.title;
    dom.sectionSubtitle.textContent = cfg.subtitle;

    for (const btn of document.querySelectorAll('.nav-btn')) {
      btn.classList.toggle('is-active', btn.dataset.section === state.section);
    }

    // Sub-tabs
    dom.subtabsRow.textContent = '';
    if (cfg.tabs.length > 0) {
      dom.subtabsRow.hidden = false;
      const activeTab = state.section === 'gs' ? state.gsMode : state.essayMode;
      for (const t of cfg.tabs) {
        dom.subtabsRow.appendChild(el('button', {
          type: 'button',
          class: `subtab${activeTab === t.id ? ' is-active' : ''}`,
          text: t.label,
          onClick: () => {
            if (state.section === 'gs') state.gsMode = t.id;
            else state.essayMode = t.id;
            state.filterA = '';
            state.filterB = '';
            state.page = 1;
            state.limit = PAGE_SIZE;
            loadAndRender();
          },
        }));
      }
    } else {
      dom.subtabsRow.hidden = true;
    }

    const isPrelims = state.section === 'prelims';
    dom.filterBar.hidden = isPrelims;
    dom.resultsMeta.hidden = isPrelims;
    dom.contentArea.hidden = isPrelims;
    dom.prelimsPanel.hidden = !isPrelims;
    if (isPrelims) {
      dom.paginationBar.hidden = true;
      const desired = './prelims/index.html';
      if (!dom.prelimsFrame.getAttribute('src')) dom.prelimsFrame.setAttribute('src', desired);
      syncPrelimsTheme();
      return;
    }

    dom.filterQ.value = state.q;
    dom.filterStatus.value = state.status;
    dom.wrapFilterA.hidden = false;
    dom.wrapFilterB.hidden = false;
    dom.wrapFilterStatus.hidden = false;

    if (state.section === 'gs') {
      if (state.gsMode === 'bank') {
        populateSelect(dom.filterA, 'All GS Papers', [
          { v: '1', l: 'GS1' }, { v: '2', l: 'GS2' }, { v: '3', l: 'GS3' }, { v: '4', l: 'GS4' },
        ], state.filterA);
        populateSelect(dom.filterB, 'All Themes', state.derived.gsTopics || [], state.filterB);
      } else if (state.gsMode === 'compare') {
        populateSelect(dom.filterA, 'All Papers', ['GS1', 'GS2', 'GS3', 'GS4', 'Essay'], state.filterA);
        populateSelect(dom.filterB, 'Min 1 topper', [
          { v: '2', l: '2+ toppers (Compare)' },
          { v: '3', l: '3+ toppers' },
          { v: '5', l: '5+ toppers' },
        ], state.filterB);
        dom.wrapFilterStatus.hidden = true;
      } else {
        populateSelect(dom.filterA, 'All Papers', ['GS1', 'GS2', 'GS3', 'GS4', 'Essay'], state.filterA);
        populateSelect(dom.filterB, 'All Years', ['2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017'], state.filterB);
        dom.wrapFilterStatus.hidden = false;
      }
    } else if (state.section === 'essay') {
      populateSelect(dom.filterA, 'All Themes / Categories', state.derived.essayCats || [], state.filterA);
      dom.wrapFilterB.hidden = true;
      dom.wrapFilterStatus.hidden = state.essayMode === 'pyqs';
    } else if (state.section === 'optionals') {
      populateSelect(dom.filterA, 'All Optional Subjects', state.derived.optSubjects || [], state.filterA);
      populateSelect(dom.filterB, 'All Years', state.derived.optYears || [], state.filterB);
    } else if (state.section === 'sociology') {
      populateSelect(dom.filterA, 'All Papers', [
        { v: '1', l: 'Paper I' },
        { v: '2', l: 'Paper II' },
      ], state.filterA);
      populateSelect(dom.filterB, 'Content Filter', [
        { v: 'diagram', l: 'With Diagram / Flow' },
        { v: 'thinker', l: 'With Thinker / Concept' },
      ], state.filterB);
    }
  }

  function updatePagination(total, shown) {
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const startIdx = (state.page - 1) * PAGE_SIZE;
    const endIdx = Math.min(total, startIdx + shown);
    dom.resultsMeta.textContent = total === 0
      ? 'No matching entries.'
      : `Showing ${(startIdx + 1).toLocaleString()}–${endIdx.toLocaleString()} of ${total.toLocaleString()} results (Page ${state.page.toLocaleString()} of ${totalPages.toLocaleString()})`;
    dom.paginationBar.hidden = total <= PAGE_SIZE;
    if (!dom.paginationBar.hidden) {
      dom.paginationBar.textContent = '';
      const prevBtn = el('button', {
        type: 'button',
        class: 'btn btn-outline',
        text: '← Prev',
        disabled: state.page <= 1,
        onClick: () => { if (state.page > 1) { state.page--; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
      });
      const info = el('span', {
        class: 'page-info',
        text: `Page ${state.page.toLocaleString()} of ${totalPages.toLocaleString()}`,
      });
      const nextBtn = el('button', {
        type: 'button',
        class: 'btn btn-outline',
        text: 'Next →',
        disabled: state.page >= totalPages,
        onClick: () => { if (state.page < totalPages) { state.page++; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
      });
      dom.paginationBar.appendChild(prevBtn);
      dom.paginationBar.appendChild(info);
      dom.paginationBar.appendChild(nextBtn);
    }
  }

  function pageSlice(matches) {
    const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const start = (state.page - 1) * PAGE_SIZE;
    return matches.slice(start, start + PAGE_SIZE);
  }

  function render() {
    if (state.section === 'prelims') return;
    const area = dom.contentArea;
    area.textContent = '';

    if (state.loading) {
      dom.resultsMeta.textContent = state.loadingMsg || 'Loading dataset…';
      area.appendChild(el('div', { class: 'state-box', text: state.loadingMsg || 'Loading public archive data…' }));
      dom.paginationBar.hidden = true;
      return;
    }

    const q = state.q.trim().toLowerCase();
    let total = 0;
    let shown = 0;

    if (state.section === 'gs') {
      if (state.gsMode === 'bank') {
        const res = renderGsBank(area, q);
        total = res.total; shown = res.shown;
      } else if (state.gsMode === 'compare') {
        const res = renderCompare(area, q);
        total = res.total; shown = res.shown;
      } else {
        const res = renderToppers(area, q);
        total = res.total; shown = res.shown;
      }
    } else if (state.section === 'essay') {
      const res = state.essayMode === 'copies' ? renderEssayCopies(area, q) : renderEssayPyqs(area, q);
      total = res.total; shown = res.shown;
    } else if (state.section === 'optionals') {
      const res = renderOptionals(area, q);
      total = res.total; shown = res.shown;
    } else if (state.section === 'sociology') {
      const res = renderSociology(area, q);
      total = res.total; shown = res.shown;
    }

    updatePagination(total, shown);
  }

  function renderGsBank(area, q) {
    const d = state.cache.gs;
    if (!d) return { total: 0, shown: 0 };
    const matches = [];
    for (let i = 0; i < d.q.length; i++) {
      const row = d.q[i];
      const file = d.f[row[0]] || ['', ''];
      const paper = String(row[6] || '');
      const micro = d.t[row[7]] || [];
      const theme = String(micro[1] || '');
      if (state.filterA && paper !== state.filterA) continue;
      if (state.filterB && theme !== state.filterB) continue;
      const key = `${file[0]}|${row[1]}|${row[4]}`;
      const st = getStatus('gs', key);
      if (state.status === 'done' && st !== 'done') continue;
      if (state.status === 'review' && st !== 'review') continue;
      if (state.status === 'pending' && st) continue;
      if (q) {
        const hay = `${row[2]} ${row[3]} ${theme} ${micro[3] || ''} ${file[0]}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      matches.push({ row, file, micro, key, st });
    }
    const slice = pageSlice(matches);
    for (const item of slice) {
      const { row, file, micro, key, st } = item;
      const page = Number(row[4]) || 0;
      const openUrl = withPage(file[1], page);
      const card = el('article', { class: `card${st ? ` is-${st}` : ''}` }, [
        el('div', { class: 'card-top' }, [
          el('div', { class: 'card-main' }, [
            el('div', {
              class: 'card-meta',
              text: [
                row[6] ? `GS${row[6]}` : 'GS',
                micro[1] || '',
                micro[3] || '',
                row[1] ? `${row[1]}` : '',
                page ? `p.${page}` : '',
                file[0] || '',
              ].filter(Boolean).join(' · '),
            }),
            el('h3', { class: 'card-title', text: row[2] || 'Untitled question' }),
            row[3] ? el('p', { class: 'card-excerpt', text: String(row[3]).slice(0, 360) + (String(row[3]).length > 360 ? '…' : '') }) : null,
          ]),
          el('div', { class: 'card-actions' }, [
            ...statusButtons('gs', key),
            openUrl ? el('button', {
              type: 'button',
              class: 'btn btn-outline',
              text: page ? `Read p.${page}` : 'Read PDF',
              onClick: () => openPreview({
                bucket: 'gs',
                key,
                title: row[2] || file[0],
                subtitle: `${file[0]}${page ? ` · Page ${page}` : ''}`,
                url: file[1],
                page,
              }),
            }) : null,
          ]),
        ]),
      ]);
      area.appendChild(card);
    }
    if (!slice.length) area.appendChild(el('div', { class: 'state-box', text: 'No GS questions match your current filters.' }));
    return { total: matches.length, shown: slice.length };
  }

  function renderCompare(area, q) {
    const groups = state.derived.compareGroups || [];
    const minCount = Number(state.filterB) || 1;
    const matches = [];
    for (const g of groups) {
      if (g.items.length < minCount) continue;
      if (state.filterA && !g.papers.includes(state.filterA)) continue;
      if (q && !g.text.toLowerCase().includes(q) && !g.items.some((x) => x.topper.toLowerCase().includes(q))) continue;
      matches.push(g);
    }
    const slice = pageSlice(matches);
    for (const g of slice) {
      const list = el('ul', { class: 'sublist' }, g.items.map((it) => {
        const key = `copy:${it.url}`;
        return el('li', { class: 'sublist-item' }, [
          el('div', { class: 'sublist-text' }, [
            el('div', { text: `${it.topper}${it.air ? ` (AIR ${it.air})` : ''}${it.year ? ` · ${it.year}` : ''}` }),
            el('div', { class: 'sublist-meta', text: `${it.paper || 'GS'} · ${it.source || 'Archive'} · p.${it.page || 1}` }),
          ]),
          el('div', { class: 'card-actions' }, [
            ...statusButtons('toppers', key),
            el('button', {
              type: 'button',
              class: 'btn btn-outline',
              text: 'Open',
              onClick: () => openPreview({
                bucket: 'toppers',
                key,
                title: `${it.topper} — ${it.paper}`,
                subtitle: g.text.slice(0, 140),
                url: it.url,
                page: it.page,
              }),
            }),
          ]),
        ]);
      }));
      area.appendChild(el('article', { class: 'card' }, [
        el('div', { class: 'card-meta', text: `${g.items.length} topper ${g.items.length === 1 ? 'attempt' : 'attempts'} · ${g.papers.join(', ') || 'GS'}` }),
        el('h3', { class: 'card-title', text: g.text }),
        el('details', { class: 'expander', open: g.items.length <= 3 }, [
          el('summary', { text: `Compare ${g.items.length} topper ${g.items.length === 1 ? 'copy' : 'copies'}` }),
          list,
        ]),
      ]));
    }
    if (!slice.length) area.appendChild(el('div', { class: 'state-box', text: 'No grouped topper questions match your filters.' }));
    return { total: matches.length, shown: slice.length };
  }

  function renderToppers(area, q) {
    const list = state.derived.toppersList || [];
    const matches = [];
    for (const t of list) {
      if (state.filterB && String(t.year) !== state.filterB) continue;
      const filteredCopies = t.copies.filter((c) => {
        if (state.filterA && c[0] !== state.filterA) return false;
        const st = getStatus('toppers', `copy:${c[2]}`);
        if (state.status === 'done' && st !== 'done') return false;
        if (state.status === 'review' && st !== 'review') return false;
        if (state.status === 'pending' && st) return false;
        return true;
      });
      if (!filteredCopies.length) continue;
      if (q && !t.name.toLowerCase().includes(q) && !filteredCopies.some((c) => `${c[0]} ${c[1]}`.toLowerCase().includes(q))) continue;
      matches.push({ ...t, filteredCopies });
    }
    const slice = pageSlice(matches);
    for (const t of slice) {
      const copyItems = t.filteredCopies.map((c) => {
        const key = `copy:${c[2]}`;
        const restricted = isLegacyVisionCdn(c[2]);
        return el('li', { class: 'sublist-item' }, [
          el('div', { class: 'sublist-text' }, [
            el('div', { text: `${c[0] || 'GS'} · ${c[1] || 'Source'}${c[3] ? ` · ${c[3]} Qs` : ''}` }),
            restricted ? el('div', { class: 'origin-note', text: 'Legacy S3 link may require search fallback.' }) : null,
          ]),
          el('div', { class: 'card-actions' }, [
            ...statusButtons('toppers', key),
            el('button', {
              type: 'button',
              class: 'btn btn-outline',
              text: 'Open',
              onClick: () => openPreview({
                bucket: 'toppers',
                key,
                title: `${t.name} — ${c[0] || 'GS'}`,
                subtitle: `${c[1] || ''}${t.year ? ` · ${t.year}` : ''}`,
                url: c[2],
                page: 0,
              }),
            }),
          ]),
        ]);
      });
      area.appendChild(el('article', { class: 'card' }, [
        el('div', { class: 'card-meta', text: [t.year || '', t.air ? `AIR ${t.air}` : '', `${t.filteredCopies.length} ${t.filteredCopies.length === 1 ? 'booklet' : 'booklets'}`].filter(Boolean).join(' · ') }),
        el('h3', { class: 'card-title', text: t.name }),
        el('ul', { class: 'sublist' }, copyItems),
      ]));
    }
    if (!slice.length) area.appendChild(el('div', { class: 'state-box', text: 'No toppers match your current filters.' }));
    return { total: matches.length, shown: slice.length };
  }

  function renderEssayCopies(area, q) {
    const es = state.cache.essay;
    if (!es) return { total: 0, shown: 0 };
    const matches = [];
    for (const e of es.essays || []) {
      const cats = (e.cats || []).map((c) => c[0]);
      if (state.filterA && !cats.includes(state.filterA)) continue;
      const key = `essaypdf:${e.hwId || e.tyId || e.fn}`;
      const st = getStatus('toppers', key);
      if (state.status === 'done' && st !== 'done') continue;
      if (state.status === 'review' && st !== 'review') continue;
      if (state.status === 'pending' && st) continue;
      if (q) {
        const hay = `${e.q} ${e.t} ${e.fn} ${cats.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      matches.push({ e, cats, key, st });
    }
    const slice = pageSlice(matches);
    const grid = el('div', { class: 'grid-cards' });
    for (const { e, cats, key, st } of slice) {
      grid.appendChild(el('article', { class: `card${st ? ` is-${st}` : ''}` }, [
        el('div', { class: 'card-meta', text: [e.t || e.fn, cats.slice(0, 2).join(' · ')].filter(Boolean).join(' · ') }),
        el('h3', { class: 'card-title', text: e.q }),
        e.sim && e.sim.length ? el('p', { class: 'card-excerpt', text: `Similar PYQ: ${e.sim[0][0]}` }) : null,
        el('div', { class: 'card-actions' }, [
          ...statusButtons('toppers', key),
          e.hwId ? el('button', {
            type: 'button',
            class: 'btn btn-outline',
            text: 'Handwritten',
            onClick: () => openPreview({ bucket: 'toppers', key, title: `${e.t || e.fn} (Handwritten)`, subtitle: e.q, fileId: e.hwId }),
          }) : null,
          e.tyId ? el('button', {
            type: 'button',
            class: 'btn btn-outline',
            text: 'Typed',
            onClick: () => openPreview({ bucket: 'toppers', key, title: `${e.t || e.fn} (Typed)`, subtitle: e.q, fileId: e.tyId }),
          }) : null,
        ]),
      ]));
    }
    area.appendChild(slice.length ? grid : el('div', { class: 'state-box', text: 'No essays match your current filters.' }));
    return { total: matches.length, shown: slice.length };
  }

  function renderEssayPyqs(area, q) {
    const es = state.cache.essay;
    if (!es) return { total: 0, shown: 0 };
    const matches = (es.pyqs || []).filter((p) => {
      const cats = (p.cats || []).map((c) => c[0]);
      if (state.filterA && !cats.includes(state.filterA)) return false;
      if (q && !`${p.q} ${p.y} ${cats.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const slice = pageSlice(matches);
    for (const p of slice) {
      const key = `essaypyq:${p.y}:${p.q.slice(0, 60)}`;
      const st = getStatus('toppers', key);
      area.appendChild(el('article', { class: `card${st ? ` is-${st}` : ''}` }, [
        el('div', { class: 'card-top' }, [
          el('div', { class: 'card-main' }, [
            el('div', { class: 'card-meta', text: [p.y || '', (p.cats || []).map((c) => c[0]).join(' · ')].filter(Boolean).join(' · ') }),
            el('h3', { class: 'card-title', text: p.q }),
          ]),
          el('div', { class: 'card-actions' }, statusButtons('toppers', key)),
        ]),
      ]));
    }
    if (!slice.length) area.appendChild(el('div', { class: 'state-box', text: 'No essay PYQs match your filters.' }));
    return { total: matches.length, shown: slice.length };
  }

  function renderOptionals(area, q) {
    const opt = state.cache.optionals;
    if (!opt) return { total: 0, shown: 0 };
    const matches = [];
    for (const e of opt.entries || []) {
      if (state.filterA && e.s !== state.filterA) continue;
      if (state.filterB && String(e.y || '') !== state.filterB) continue;
      const key = `copy:${e.u || `${e.s}|${e.t}|${e.n}`}`;
      const st = getStatus('toppers', key);
      if (state.status === 'done' && st !== 'done') continue;
      if (state.status === 'review' && st !== 'review') continue;
      if (state.status === 'pending' && st) continue;
      if (q) {
        const qText = (e.q || []).slice(0, 20).map((x) => x[1]).join(' ');
        if (!`${e.t} ${e.s} ${e.n} ${e.src} ${qText}`.toLowerCase().includes(q)) continue;
      }
      matches.push({ e, key, st });
    }
    const slice = pageSlice(matches);
    for (const { e, key, st } of slice) {
      const qs = Array.isArray(e.q) ? e.q : [];
      const restricted = isLegacyVisionCdn(e.u);
      area.appendChild(el('article', { class: `card${st ? ` is-${st}` : ''}` }, [
        el('div', { class: 'card-top' }, [
          el('div', { class: 'card-main' }, [
            el('div', { class: 'card-meta', text: [e.s, e.src || '', e.y || '', e.a ? `AIR ${e.a}` : '', qs.length ? `${qs.length} Qs` : ''].filter(Boolean).join(' · ') }),
            el('h3', { class: 'card-title', text: `${e.t} — ${e.n || e.s}` }),
            restricted ? el('p', { class: 'origin-note', text: 'Legacy S3 link may return access denied; use search fallback in preview.' }) : null,
          ]),
          el('div', { class: 'card-actions' }, [
            ...statusButtons('toppers', key),
            e.u ? el('button', {
              type: 'button',
              class: 'btn btn-outline',
              text: 'Open PDF',
              onClick: () => openPreview({ bucket: 'toppers', key, title: `${e.t} — ${e.s}`, subtitle: e.n || '', url: e.u }),
            }) : null,
          ]),
        ]),
        qs.length ? el('details', { class: 'expander' }, [
          el('summary', { text: `View ${qs.length} extracted questions` }),
          el('ul', { class: 'sublist' }, qs.slice(0, 30).map((qq) => el('li', { class: 'sublist-item' }, [
            el('span', { class: 'sublist-text', text: String(qq[1] || '') }),
            e.u ? el('a', {
              class: 'btn btn-outline',
              href: withPage(e.u, Number(qq[0]) || 0),
              target: '_blank',
              rel: 'noopener noreferrer',
              text: `p.${qq[0] || 1}`,
            }) : null,
          ]))),
        ]) : null,
      ]));
    }
    if (!slice.length) area.appendChild(el('div', { class: 'state-box', text: 'No optional booklets match your filters.' }));
    return { total: matches.length, shown: slice.length };
  }

  function renderSociology(area, q) {
    const soc = state.cache.sociology;
    if (!soc) return { total: 0, shown: 0 };
    const matches = [];
    for (let i = 0; i < (soc.questions || []).length; i++) {
      const row = soc.questions[i];
      const file = soc.files[row[0]] || ['', ''];
      const topic = String(row[6] || '');
      if (state.filterA === '1' && !/paper\s*[–-]?\s*i\b/i.test(topic)) continue;
      if (state.filterA === '2' && !/paper\s*[–-]?\s*ii\b/i.test(topic)) continue;
      if (state.filterB === 'diagram' && !row[5]) continue;
      if (state.filterB === 'thinker' && !row[4]) continue;
      const key = `socpdf:${file[1]}|${row[1]}|${i}`;
      const st = getStatus('toppers', key);
      if (state.status === 'done' && st !== 'done') continue;
      if (state.status === 'review' && st !== 'review') continue;
      if (state.status === 'pending' && st) continue;
      if (q) {
        const hay = `${row[2]} ${row[3]} ${row[4]} ${row[6]} ${file[0]}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      matches.push({ row, file, key, st });
    }
    const slice = pageSlice(matches);
    for (const { row, file, key, st } of slice) {
      const page = Number(row[1]) || 1;
      area.appendChild(el('article', { class: `card${st ? ` is-${st}` : ''}` }, [
        el('div', { class: 'card-top' }, [
          el('div', { class: 'card-main' }, [
            el('div', { class: 'card-meta', text: [file[0], `p.${page}`, row[6] || ''].filter(Boolean).join(' · ') }),
            el('h3', { class: 'card-title', text: row[2] || 'Extracted question' }),
            row[4] ? el('p', { class: 'card-meta', text: String(row[4]).replace(/[{}]/g, '') }) : null,
            row[3] ? el('p', { class: 'card-excerpt', text: String(row[3]).slice(0, 340) + (String(row[3]).length > 340 ? '…' : '') }) : null,
          ]),
          el('div', { class: 'card-actions' }, [
            ...statusButtons('toppers', key),
            file[1] ? el('button', {
              type: 'button',
              class: 'btn btn-outline',
              text: `Read p.${page}`,
              onClick: () => openPreview({
                bucket: 'toppers',
                key,
                title: file[0] || 'Sociology Topper Copy',
                subtitle: row[2] || '',
                fileId: file[1],
                page,
              }),
            }) : null,
          ]),
        ]),
      ]));
    }
    if (!slice.length) area.appendChild(el('div', { class: 'state-box', text: 'No Sociology answers match your filters.' }));
    return { total: matches.length, shown: slice.length };
  }

  async function loadAndRender() {
    const seq = ++state.loadSeq;
    configureControls();
    if (state.section === 'prelims') {
      state.loading = false;
      const desired = new URL('prelims/index.html', baseDirHref()).href;
      if (dom.prelimsFrame.getAttribute('src') !== desired) dom.prelimsFrame.setAttribute('src', desired);
      return;
    }
    state.loading = true;
    state.loadingMsg = 'Loading archive data…';
    render();
    try {
      await ensureSectionData(seq);
      if (seq !== state.loadSeq) return;
      state.loading = false;
      configureControls();
      render();
    } catch (err) {
      if (seq !== state.loadSeq) return;
      state.loading = false;
      dom.contentArea.textContent = '';
      dom.contentArea.appendChild(el('div', { class: 'state-box' }, [
        el('div', { text: err instanceof Error ? err.message : 'Unable to load archive data.' }),
        el('div', { class: 'btn-row', style: 'justify-content:center;margin-top:0.9rem' }, [
          el('button', { type: 'button', class: 'btn btn-primary', text: 'Retry', onClick: () => loadAndRender() }),
          el('button', { type: 'button', class: 'btn btn-outline', text: 'Clear Cache & Reload', onClick: async () => {
            try { if (typeof caches !== 'undefined') await caches.delete(DATA_CACHE_NAME); } catch {}
            state.cache = { gs: null, copies: null, questions: null, essay: null, optionals: null, sociology: null };
            loadAndRender();
          } }),
        ]),
      ]));
      dom.resultsMeta.textContent = 'Load failed — tap Retry';
      dom.paginationBar.hidden = true;
    }
  }

  // Sync & Backup
  function collectExportPayload() {
    const out = {
      exportedAt: new Date().toISOString(),
      [GS_KEY]: state.progress.gs,
      [TOPPERS_KEY]: state.progress.toppers,
    };
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('pre-') || k.startsWith('soc-'))) {
          out[k] = localStorage.getItem(k);
        }
      }
    } catch {
      // noop
    }
    return out;
  }

  function mergeImportedPayload(data) {
    if (!data || typeof data !== 'object') return;
    if (data[GS_KEY] && typeof data[GS_KEY] === 'object') {
      state.progress.gs = { ...state.progress.gs, ...data[GS_KEY] };
      writeJson(GS_KEY, state.progress.gs);
    }
    if (data[TOPPERS_KEY] && typeof data[TOPPERS_KEY] === 'object') {
      state.progress.toppers = { ...state.progress.toppers, ...data[TOPPERS_KEY] };
      writeJson(TOPPERS_KEY, state.progress.toppers);
    }
    for (const [k, v] of Object.entries(data)) {
      if ((k.startsWith('pre-') || k.startsWith('soc-')) && typeof v === 'string') {
        try { localStorage.setItem(k, v); } catch { /* noop */ }
      }
    }
    updateProgressCounters();
    render();
  }

  function updateSyncBadge() {
    const url = localStorage.getItem(SYNC_URL_KEY) || '';
    const connected = /^https:\/\/script\.google\.com\//i.test(url);
    dom.syncDot.classList.toggle('is-connected', connected);
    dom.syncBtnLabel.textContent = connected ? 'Synced URL' : 'Save & Sync';
  }

  async function syncPush() {
    const url = sanitizeUrl(dom.syncUrl.value);
    const token = dom.syncToken.value.trim();
    if (!url || !url.startsWith('https://script.google.com/')) {
      dom.syncFeedback.textContent = 'Enter a valid https://script.google.com/macros/s/.../exec URL.';
      return;
    }
    localStorage.setItem(SYNC_URL_KEY, url);
    localStorage.setItem(SYNC_TOKEN_KEY, token);
    updateSyncBadge();
    dom.syncFeedback.textContent = 'Pushing progress to your sheet…';
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'save', token, data: collectExportPayload() }),
      });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok || resJson.ok === false) throw new Error(resJson.error || `HTTP ${res.status}`);
      dom.syncFeedback.textContent = 'Progress pushed to your Google Sheet.';
      showToast('Progress pushed.');
    } catch (err) {
      dom.syncFeedback.textContent = `Push failed: ${err instanceof Error ? err.message : 'network error'}`;
    }
  }

  async function syncPull() {
    const url = sanitizeUrl(dom.syncUrl.value);
    const token = dom.syncToken.value.trim();
    if (!url || !url.startsWith('https://script.google.com/')) {
      dom.syncFeedback.textContent = 'Enter your Google Apps Script URL first.';
      return;
    }
    dom.syncFeedback.textContent = 'Pulling saved progress…';
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'load', token }),
      });
      const json = await res.json();
      if (json && json.ok === false) throw new Error(json.error || 'Sync failed');
      const payload = json && (json.data || json.progress || json);
      mergeImportedPayload(payload);
      dom.syncFeedback.textContent = 'Progress pulled and merged.';
      showToast('Progress synced.');
    } catch (err) {
      dom.syncFeedback.textContent = `Pull failed: ${err instanceof Error ? err.message : 'network error'}`;
    }
  }

  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    try { localStorage.setItem(THEME_KEY, mode); } catch { /* noop */ }
    dom.themeIcon.textContent = mode === 'dark' ? '☀' : '☾';
    syncPrelimsTheme();
  }

  function syncPrelimsTheme() {
    try {
      const mode = document.documentElement.getAttribute('data-theme') || 'light';
      const doc = dom.prelimsFrame && dom.prelimsFrame.contentDocument;
      if (doc && doc.documentElement) doc.documentElement.setAttribute('data-theme', mode);
    } catch {
      // noop
    }
  }

  // Bind DOM refs
  const dom = {
    sectionTitle: document.getElementById('section-title'),
    sectionSubtitle: document.getElementById('section-subtitle'),
    statDone: document.getElementById('stat-done'),
    statReview: document.getElementById('stat-review'),
    subtabsRow: document.getElementById('subtabs-row'),
    filterBar: document.getElementById('filter-bar'),
    filterQ: document.getElementById('filter-q'),
    filterA: document.getElementById('filter-a'),
    filterB: document.getElementById('filter-b'),
    filterStatus: document.getElementById('filter-status'),
    wrapFilterA: document.getElementById('wrap-filter-a'),
    wrapFilterB: document.getElementById('wrap-filter-b'),
    wrapFilterStatus: document.getElementById('wrap-filter-status'),
    resultsMeta: document.getElementById('results-meta'),
    contentArea: document.getElementById('content-area'),
    paginationBar: document.getElementById('pagination-bar'),
    btnLoadMore: document.getElementById('btn-load-more'),
    prelimsPanel: document.getElementById('prelims-panel'),
    prelimsFrame: document.getElementById('prelims-frame'),
    previewModal: document.getElementById('preview-modal'),
    previewTitle: document.getElementById('preview-title'),
    previewSubtitle: document.getElementById('preview-subtitle'),
    previewOpenExt: document.getElementById('preview-open-ext'),
    previewBtnDone: document.getElementById('preview-btn-done'),
    previewBtnReview: document.getElementById('preview-btn-review'),
    previewClose: document.getElementById('preview-close'),
    previewIframe: document.getElementById('preview-iframe'),
    previewFallback: document.getElementById('preview-fallback'),
    previewFallbackMsg: document.getElementById('preview-fallback-msg'),
    previewFallbackOpen: document.getElementById('preview-fallback-open'),
    previewFallbackSearch: document.getElementById('preview-fallback-search'),
    syncModal: document.getElementById('sync-modal'),
    syncClose: document.getElementById('sync-close'),
    syncUrl: document.getElementById('sync-url'),
    syncToken: document.getElementById('sync-token'),
    syncFeedback: document.getElementById('sync-feedback'),
    syncDot: document.getElementById('sync-dot'),
    syncBtnLabel: document.getElementById('sync-btn-label'),
    toast: document.getElementById('toast'),
    themeIcon: document.getElementById('theme-icon'),
  };

  // Events
  for (const btn of document.querySelectorAll('.nav-btn')) {
    if (btn.tagName !== 'BUTTON') continue;
    btn.addEventListener('click', () => {
      const next = btn.dataset.section;
      if (!next) return;
      if (next === state.section && !state.loading) return;
      state.section = next;
      state.q = '';
      state.filterA = '';
      state.filterB = '';
      state.status = '';
      state.page = 1;
      state.limit = PAGE_SIZE;
      if (location.hash.replace('#', '') !== next) location.hash = next;
      loadAndRender();
    });
  }

  window.addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '');
    if (SECTIONS[h] && h !== state.section) {
      state.section = h;
      state.q = ''; state.filterA = ''; state.filterB = ''; state.status = ''; state.page = 1;
      loadAndRender();
    }
  });

  let searchTimer = null;
  dom.filterQ.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = dom.filterQ.value;
      state.page = 1;
      render();
    }, 180);
  });
  dom.filterA.addEventListener('change', () => { state.filterA = dom.filterA.value; state.page = 1; render(); });
  dom.filterB.addEventListener('change', () => { state.filterB = dom.filterB.value; state.page = 1; render(); });
  dom.filterStatus.addEventListener('change', () => { state.status = dom.filterStatus.value; state.page = 1; render(); });
  document.getElementById('btn-clear-filters').addEventListener('click', () => {
    state.q = ''; state.filterA = ''; state.filterB = ''; state.status = ''; state.page = 1;
    dom.filterQ.value = ''; dom.filterA.value = ''; dom.filterB.value = ''; dom.filterStatus.value = '';
    render();
  });
  if (dom.btnLoadMore) dom.btnLoadMore.addEventListener('click', () => { state.page++; render(); });

  dom.previewBtnDone.addEventListener('click', () => setStatus(state.preview.bucket, state.preview.key, 'done'));
  dom.previewBtnReview.addEventListener('click', () => setStatus(state.preview.bucket, state.preview.key, 'review'));
  dom.previewClose.addEventListener('click', closePreview);
  dom.previewModal.addEventListener('click', (e) => { if (e.target === dom.previewModal) closePreview(); });

  document.getElementById('btn-open-sync').addEventListener('click', () => {
    dom.syncUrl.value = localStorage.getItem(SYNC_URL_KEY) || '';
    dom.syncToken.value = localStorage.getItem(SYNC_TOKEN_KEY) || '';
    dom.syncFeedback.textContent = '';
    dom.syncModal.hidden = false;
  });
  dom.syncClose.addEventListener('click', () => { dom.syncModal.hidden = true; });
  dom.syncModal.addEventListener('click', (e) => { if (e.target === dom.syncModal) dom.syncModal.hidden = true; });
  document.getElementById('btn-sync-save-push').addEventListener('click', syncPush);
  document.getElementById('btn-sync-pull').addEventListener('click', syncPull);
  document.getElementById('btn-sync-disconnect').addEventListener('click', () => {
    localStorage.removeItem(SYNC_URL_KEY);
    localStorage.removeItem(SYNC_TOKEN_KEY);
    dom.syncUrl.value = '';
    dom.syncToken.value = '';
    updateSyncBadge();
    dom.syncFeedback.textContent = 'Sync URL removed. Local browser storage remains active.';
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(collectExportPayload(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bharatprep-progress-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Progress exported as JSON.');
  });

  document.getElementById('input-import-json').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      mergeImportedPayload(JSON.parse(text));
      dom.syncFeedback.textContent = 'Backup imported and merged.';
      showToast('Progress imported.');
    } catch {
      dom.syncFeedback.textContent = 'Invalid JSON backup file.';
    }
    e.target.value = '';
  });

  document.getElementById('btn-theme').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  dom.prelimsFrame.addEventListener('load', syncPrelimsTheme);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!dom.previewModal.hidden) closePreview();
      if (!dom.syncModal.hidden) dom.syncModal.hidden = true;
    }
  });

  // Init
  const savedTheme = (() => {
    try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  })();
  applyTheme(savedTheme);
  updateProgressCounters();
  updateSyncBadge();

  const defaultSec = (document.body && document.body.dataset && document.body.dataset.defaultSection) || '';
  const initialHash = location.hash.replace('#', '');
  if (SECTIONS[initialHash]) state.section = initialHash;
  else if (SECTIONS[defaultSec]) state.section = defaultSec;
  loadAndRender();
})();
