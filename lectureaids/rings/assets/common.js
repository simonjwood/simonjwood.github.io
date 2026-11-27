/* Shared page chrome: header/nav, theme toggle, KaTeX helpers, stepper, URL state. */
(function () {
  "use strict";
  const UI = (window.UI = {});

  /* ---------- theme ---------- */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  };
  const saved = store.get("rings-theme");
  if (saved === "light" || saved === "dark") document.documentElement.setAttribute("data-theme", saved);
  const isDark = () => {
    const t = document.documentElement.getAttribute("data-theme");
    if (t) return t === "dark";
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  };
  UI.isDark = isDark;
  const themeListeners = [];
  UI.onThemeChange = (f) => themeListeners.push(f);

  /* ---------- header ---------- */
  const PAGES = [
    ["index.html", "Overview"],
    ["long-division.html", "Long division"],
    ["euclid-integers.html", "Euclidean division in ℤ"],
    ["euclid-rational.html", "Euclidean division in ℚ[X]"],
    ["euclid-finite-field.html", "Euclidean division in \u{1D53D}ₚ[X]"],
    ["gaussian-integers.html", "Gaussian integers"],
  ];
  const sun = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>';
  const moon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/></svg>';
  const menu = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

  function buildHeader() {
    const here = location.pathname.split("/").pop() || "index.html";
    const header = document.createElement("header");
    header.className = "site-header";
    header.innerHTML = `<div class="inner">
      <a class="brand" href="index.html">Rings <span>·</span> visualised</a>
      <nav class="site-nav" id="site-nav">${PAGES.map(
        ([href, label]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ""}>${label}</a>`
      ).join("")}</nav>
      <button class="icon-btn nav-toggle" aria-label="Menu" aria-controls="site-nav" aria-expanded="false">${menu}</button>
      <button class="icon-btn theme-toggle" aria-label="Toggle dark mode"></button>
    </div>`;
    document.body.prepend(header);
    const tbtn = header.querySelector(".theme-toggle");
    const paint = () => { tbtn.innerHTML = isDark() ? sun : moon; };
    paint();
    tbtn.addEventListener("click", () => {
      const next = isDark() ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      store.set("rings-theme", next);
      paint();
      themeListeners.forEach((f) => f());
    });
    if (window.matchMedia) {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { paint(); themeListeners.forEach((f) => f()); });
    }
    const nbtn = header.querySelector(".nav-toggle"), nav = header.querySelector(".site-nav");
    nbtn.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      nbtn.setAttribute("aria-expanded", String(open));
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildHeader);
  else buildHeader();

  /* ---------- KaTeX ---------- */
  const katexOpts = (display) => ({
    displayMode: !!display,
    throwOnError: false,
    strict: false,
    trust: (ctx) => ctx.command === "\\htmlClass",
  });
  UI.tex = (src, display) => {
    if (!window.katex) return `<code>${src}</code>`;
    return window.katex.renderToString(String(src), katexOpts(display));
  };
  UI.setTex = (el, src, display) => { el.innerHTML = UI.tex(src, display); };
  /* colour a TeX fragment with a CSS class */
  UI.c = (cls, src) => `\\htmlClass{${cls}}{${src}}`;
  UI.esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

  /* ---------- URL hash state ---------- */
  UI.readHash = () => {
    const h = location.hash.replace(/^#/, "");
    const out = {};
    for (const [k, v] of new URLSearchParams(h)) out[k] = v;
    return out;
  };
  UI.writeHash = (obj) => {
    const s = new URLSearchParams(obj).toString();
    history.replaceState(null, "", "#" + s);
  };

  /* ---------- stepper ---------- */
  const ICONS = {
    first: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5v14M18 6l-7 6 7 6"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    last: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 5v14M6 6l7 6-7 6"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5.5" width="4" height="13" rx="1"/><rect x="13.5" y="5.5" width="4" height="13" rx="1"/></svg>',
  };
  UI.Stepper = function (container, onChange) {
    container.classList.add("stepper");
    container.innerHTML = `
      <button class="icon-btn" data-a="first" aria-label="First step">${ICONS.first}</button>
      <button class="icon-btn" data-a="prev" aria-label="Previous step">${ICONS.prev}</button>
      <button class="icon-btn" data-a="play" aria-label="Play">${ICONS.play}</button>
      <button class="icon-btn" data-a="next" aria-label="Next step">${ICONS.next}</button>
      <button class="icon-btn" data-a="last" aria-label="Last step">${ICONS.last}</button>
      <span class="count" aria-live="polite"></span>
      <span class="bar"><span></span></span>
      <span class="kbd">← → keys</span>`;
    const st = { k: 0, max: 0, timer: null };
    const btn = (a) => container.querySelector(`[data-a="${a}"]`);
    const count = container.querySelector(".count"), bar = container.querySelector(".bar span");
    function paint() {
      btn("first").disabled = btn("prev").disabled = st.k <= 0;
      btn("next").disabled = btn("last").disabled = st.k >= st.max;
      btn("play").disabled = st.max === 0;
      btn("play").innerHTML = st.timer ? ICONS.pause : ICONS.play;
      btn("play").setAttribute("aria-label", st.timer ? "Pause" : "Play");
      count.textContent = st.k === 0 ? `Setup · 0 / ${st.max}` : `Step ${st.k} / ${st.max}`;
      bar.style.width = st.max ? `${(100 * st.k) / st.max}%` : "100%";
    }
    function go(k, fromTimer) {
      if (!fromTimer) stop();
      st.k = Math.max(0, Math.min(st.max, k));
      paint();
      onChange(st.k);
    }
    function stop() { if (st.timer) { clearInterval(st.timer); st.timer = null; paint(); } }
    function play() {
      if (st.timer) return stop();
      if (st.k >= st.max) go(0);
      st.timer = setInterval(() => {
        if (st.k >= st.max) return stop();
        go(st.k + 1, true);
        if (st.k >= st.max) stop();
      }, 1500);
      paint();
    }
    container.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const a = b.dataset.a;
      if (a === "first") go(0);
      else if (a === "prev") go(st.k - 1);
      else if (a === "next") go(st.k + 1);
      else if (a === "last") go(st.max);
      else if (a === "play") play();
    });
    document.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select, [contenteditable]")) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowRight") { go(st.k + 1); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { go(st.k - 1); e.preventDefault(); }
      else if (e.key === "Home") { go(0); e.preventDefault(); }
      else if (e.key === "End") { go(st.max); e.preventDefault(); }
    });
    return {
      reset(max, k = 0) { stop(); st.max = max; go(k); },
      get k() { return st.k; },
      go,
    };
  };

  /* ---------- small helpers ---------- */
  UI.debounce = (f, ms) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => f(...args), ms); };
  };
  UI.svgEl = (tag, attrs = {}, text) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  UI.cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
})();

/* Render inline \( ... \) maths inside elements marked data-tex. */
(function () {
  function renderInline() {
    document.querySelectorAll("[data-tex]").forEach((el) => {
      el.innerHTML = el.innerHTML.replace(/\\\((.+?)\\\)/g, (_, src) => window.UI.tex(src.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")));
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", renderInline);
  else renderInline();
})();
