/* Gaussian integers: an interactive plane with three modes —
 * norm, division with remainder, factorisation. */
(function () {
  "use strict";
  const { tex: T, c: C } = UI;
  const G = window.Gauss;
  const LIMIT = 100000; // max |re|, |im| accepted from text input

  /* ------------------------------------------------------------------ */
  /* Plane: pan / zoom / draggable lattice handles                       */
  /* ------------------------------------------------------------------ */
  function Plane(svg, opts) {
    const view = { cx: 0, cy: 0, u: 40 };
    let W = 600, H = 500, raf = 0;
    const P = (x, y) => [W / 2 + (x - view.cx) * view.u, H / 2 - (y - view.cy) * view.u];
    const fromPx = (px, py) => [view.cx + (px - W / 2) / view.u, view.cy - (py - H / 2) / view.u];

    function drawBase() {
      const out = [];
      const [x0, y1] = fromPx(0, 0), [x1, y0] = fromPx(W, H);
      const u = view.u;
      // grid
      const gstep = u >= 10 ? 1 : u >= 2 ? 5 : u >= 0.5 ? 25 : 100;
      let d = "";
      for (let x = Math.ceil(x0 / gstep) * gstep; x <= x1; x += gstep) { const [px] = P(x, 0); d += `M${px.toFixed(1)} 0V${H}`; }
      for (let y = Math.ceil(y0 / gstep) * gstep; y <= y1; y += gstep) { const [, py] = P(0, y); d += `M0 ${py.toFixed(1)}H${W}`; }
      out.push(`<path d="${d}" stroke="var(--grid)" stroke-width="1" fill="none"/>`);
      // axes
      const [ox, oy] = P(0, 0);
      out.push(`<path d="M0 ${oy}H${W}M${ox} 0V${H}" stroke="var(--axis)" stroke-width="1.2"/>`);
      // ticks
      const tstep = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].find((s) => s * u >= 46) || 100000;
      const lab = [];
      for (let x = Math.ceil(x0 / tstep) * tstep; x <= x1; x += tstep) {
        if (x === 0) continue;
        const [px] = P(x, 0);
        const ty = Math.min(Math.max(oy + 15, 14), H - 6);
        lab.push(`<text x="${px}" y="${ty}" text-anchor="middle" font-size="11" fill="var(--ink-soft)">${x}</text>`);
      }
      for (let y = Math.ceil(y0 / tstep) * tstep; y <= y1; y += tstep) {
        if (y === 0) continue;
        const [, py] = P(0, y);
        const tx = Math.min(Math.max(ox - 6, 30), W - 4);
        lab.push(`<text x="${tx}" y="${py + 4}" text-anchor="end" font-size="11" fill="var(--ink-soft)">${y === 1 ? "" : y === -1 ? "−" : y < 0 ? "−" + -y : y}i</text>`);
      }
      out.push(lab.join(""));
      // lattice points
      if (u >= 7) {
        const r = u >= 40 ? 2.6 : u >= 14 ? 2 : 1.3;
        let dots = "";
        for (let x = Math.ceil(x0); x <= x1; x++)
          for (let y = Math.ceil(y0); y <= y1; y++) {
            const [px, py] = P(x, y);
            dots += `M${(px - r).toFixed(1)} ${py.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
          }
        out.push(`<path d="${dots}" fill="var(--lattice)"/>`);
      }
      return out.join("");
    }

    /* drawing context for overlays */
    const ctx = {
      P, view,
      bounds() { const [x0, y1] = fromPx(0, 0), [x1, y0] = fromPx(W, H); return { x0, x1, y0, y1 }; },
      line(a, b, attrs = "") { const [x1, y1] = P(...a), [x2, y2] = P(...b); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${attrs}/>`; },
      arrow(a, b, color, w = 2.2, attrs = "") {
        const [x1, y1] = P(...a), [x2, y2] = P(...b);
        const L = Math.hypot(x2 - x1, y2 - y1);
        if (L < 2) return "";
        const ux = (x2 - x1) / L, uy = (y2 - y1) / L;
        const hl = Math.min(11, L * 0.45), hw = hl * 0.45;
        const bx = x2 - ux * hl, by = y2 - uy * hl;
        return `<line x1="${x1}" y1="${y1}" x2="${bx}" y2="${by}" stroke="${color}" stroke-width="${w}" ${attrs}/>` +
          `<path d="M${x2} ${y2}L${bx - uy * hw} ${by + ux * hw}L${bx + uy * hw} ${by - ux * hw}Z" fill="${color}"/>`;
      },
      circle(c, rWorld, attrs = "") { const [x, y] = P(...c); return `<circle cx="${x}" cy="${y}" r="${Math.max(0, rWorld * view.u)}" ${attrs}/>`; },
      dot(z, r, fill, stroke = "var(--card-solid)", sw = 1.5) { const [x, y] = P(...z); return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`; },
      ring(z, r, color, sw = 2) { const [x, y] = P(...z); return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}"/>`; },
      label(z, text, color, dx = 10, dy = -10, size = 15, cls = "math") {
        const [x, y] = P(...z);
        return `<text class="${cls}" x="${x + dx}" y="${y + dy}" font-size="${size}" fill="${color}" paint-order="stroke" stroke="var(--card-solid)" stroke-width="3.5" stroke-linejoin="round">${text}</text>`;
      },
      poly(pts, attrs = "") { return `<polygon points="${pts.map((p) => P(...p).join(",")).join(" ")}" ${attrs}/>`; },
      path(pts, attrs = "") { return `<path d="${pts.map((p, i) => (i ? "L" : "M") + P(...p).join(" ")).join("")}" ${attrs}/>`; },
    };

    function render() {
      raf = 0;
      const rect = svg.getBoundingClientRect();
      W = Math.max(200, rect.width); H = Math.max(200, rect.height);
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      let s = drawBase();
      s += opts.overlay(ctx);
      for (const h of opts.handles()) {
        const [x, y] = P(...h.get());
        s += `<g class="handle" data-id="${h.id}" tabindex="0" role="slider" aria-label="${h.aria}" aria-valuetext="${G.str(h.get())}" transform="translate(${x} ${y})">
          <circle r="16" fill="transparent"/>
          <circle class="ring" r="8" fill="${h.color}" stroke="var(--card-solid)" stroke-width="2.5"/>
          <text class="math" x="11" y="-11" font-size="18" font-weight="600" fill="${h.color}" paint-order="stroke" stroke="var(--card-solid)" stroke-width="4" stroke-linejoin="round">${h.label}</text></g>`;
      }
      const focusedId = document.activeElement && document.activeElement.closest && document.activeElement.closest(".handle")?.dataset.id;
      svg.innerHTML = s;
      if (focusedId) svg.querySelector(`.handle[data-id="${focusedId}"]`)?.focus({ preventScroll: true });
    }
    const request = () => { if (!raf) raf = requestAnimationFrame(render); };

    /* pointer interaction */
    let drag = null;
    svg.addEventListener("pointerdown", (e) => {
      const hEl = e.target.closest(".handle");
      svg.setPointerCapture(e.pointerId);
      const rect = svg.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      if (hEl) {
        drag = { kind: "handle", id: hEl.dataset.id };
      } else {
        drag = { kind: "pan", sx: px, sy: py, cx: view.cx, cy: view.cy, moved: false };
        svg.classList.add("dragging");
      }
      e.preventDefault();
    });
    svg.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const rect = svg.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      if (drag.kind === "handle") {
        const [x, y] = fromPx(px, py);
        const z = [Math.round(x), Math.round(y)].map((v) => (v === 0 ? 0 : v));
        const h = opts.handles().find((hh) => hh.id === drag.id);
        if (h && !G.eq(h.get(), z)) { h.set(z); opts.changed(); }
      } else {
        const dx = px - drag.sx, dy = py - drag.sy;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        if (drag.moved) { view.cx = drag.cx - dx / view.u; view.cy = drag.cy + dy / view.u; request(); }
      }
    });
    const end = (e) => {
      if (!drag) return;
      if (drag.kind === "pan" && !drag.moved && opts.onClick) {
        const rect = svg.getBoundingClientRect();
        const [x, y] = fromPx(e.clientX - rect.left, e.clientY - rect.top);
        opts.onClick([Math.round(x), Math.round(y)].map((v) => (v === 0 ? 0 : v)));
      }
      drag = null;
      svg.classList.remove("dragging");
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", () => { drag = null; svg.classList.remove("dragging"); });
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      zoomAt(px, py, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    svg.addEventListener("keydown", (e) => {
      const hEl = e.target.closest(".handle");
      if (!hEl) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const h = opts.handles().find((hh) => hh.id === hEl.dataset.id);
      const z = h.get();
      h.set([z[0] + d[0], z[1] + d[1]]);
      opts.changed();
    });
    function zoomAt(px, py, f) {
      const [wx, wy] = fromPx(px, py);
      view.u = Math.min(160, Math.max(0.02, view.u * f));
      view.cx = wx - (px - W / 2) / view.u;
      view.cy = wy + (py - H / 2) / view.u;
      request();
    }
    function fit(points, minHalf = 4) {
      const rect = svg.getBoundingClientRect();
      W = Math.max(200, rect.width); H = Math.max(200, rect.height);
      const xs = points.map((p) => p[0]).concat([0]), ys = points.map((p) => p[1]).concat([0]);
      const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
      view.cx = (xmin + xmax) / 2; view.cy = (ymin + ymax) / 2;
      const hw = Math.max(((xmax - xmin) / 2) * 1.1 + 1, minHalf), hh = Math.max(((ymax - ymin) / 2) * 1.1 + 1, minHalf);
      view.u = Math.min(W / (2 * hw), H / (2 * hh), 90);
      request();
    }
    if (window.ResizeObserver) new ResizeObserver(request).observe(svg);
    UI.onThemeChange(request);
    return { render: request, fit, zoom: (f) => zoomAt(W / 2, H / 2, f), view, ctx };
  }

  /* ------------------------------------------------------------------ */
  /* App                                                                 */
  /* ------------------------------------------------------------------ */
  const MODES = [
    ["norm", "Norm"],
    ["div", "Division with remainder"],
    ["factor", "Factorisation"],
  ];

  window.GaussianApp = function () {
    const app = document.getElementById("app");
    app.innerHTML = `
      <div class="tabs" role="tablist" id="mode-tabs">${MODES.map(([id, label]) => `<button class="tab" role="tab" data-mode="${id}">${label}</button>`).join("")}</div>
      <div class="grid-gauss">
        <section class="card" style="padding:12px">
          <div class="plane-wrap">
            <svg class="plane" id="plane" aria-label="The complex plane with the Gaussian integers"></svg>
            <div class="plane-tools">
              <button class="icon-btn" id="zin" aria-label="Zoom in">+</button>
              <button class="icon-btn" id="zout" aria-label="Zoom out">−</button>
              <button class="icon-btn" id="zfit" aria-label="Fit to view" title="Fit to view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
            </div>
          </div>
          <div class="toggles" id="toggles"></div>
          <div class="hint" id="plane-hint"></div>
        </section>
        <section class="stack">
          <div class="card" id="controls"></div>
          <div class="card info" id="info" aria-live="polite"></div>
        </section>
      </div>
      <section class="card" style="margin-top:20px" id="extra"></section>`;

    const $ = (id) => document.getElementById(id);
    const h0 = UI.readHash();
    const parseOr = (s, d) => { try { const z = G.parse(s); return z; } catch { return d; } };
    const S = {
      mode: MODES.some(([m]) => m === h0.mode) ? h0.mode : "norm",
      z: parseOr(h0.z, [3, 2]),
      w: parseOr(h0.w, [1, 2]),
      mul: h0.mul === "1",
      showNorms: h0.labels === "1",
      alpha: parseOr(h0.a, [9, 7]),
      beta: parseOr(h0.b, [3, 2]),
      showAll: h0.all === "1",
      fz: parseOr(h0.f, [3, 9]),
      showPrimes: h0.primes !== "0",
    };

    let plane;
    const modes = {};

    /* ---------------- NORM ---------------- */
    modes.norm = {
      handles: () => {
        const hs = [{ id: "z", label: "z", aria: "z", color: "var(--c-r)", get: () => S.z, set: (v) => (S.z = v) }];
        if (S.mul) hs.push({ id: "w", label: "w", aria: "w", color: "var(--c-q)", get: () => S.w, set: (v) => (S.w = v) });
        return hs;
      },
      onClick: (z) => { S.z = z; changed(); },
      fitPoints: () => {
        const R = Math.sqrt(Math.max(G.norm(S.z), S.mul ? G.norm(G.mul(S.z, S.w)) : 0, S.mul ? G.norm(S.w) : 0));
        return [[R, R], [-R, -R]];
      },
      toggles: () => `
        <label><input type="checkbox" id="t-mul" ${S.mul ? "checked" : ""}> Multiply by a second point w</label>
        <label><input type="checkbox" id="t-norms" ${S.showNorms ? "checked" : ""}> Label every point with its norm</label>`,
      hint: "Drag z (or click anywhere) to move it. Drag the background to pan, scroll to zoom. Arrow keys move a focused point.",
      controls: () => `<h3>Inputs</h3>
        <form class="inputs" id="norm-form"><div class="field"><label for="in-z">z</label><input id="in-z" value="${G.str(S.z)}" spellcheck="false"></div>
        ${S.mul ? `<div class="field"><label for="in-w">w</label><input id="in-w" value="${G.str(S.w)}" spellcheck="false"></div>` : ""}
        <button class="btn" type="submit">Show</button></form><div class="error" id="err"></div>`,
      bindControls() {
        $("norm-form").addEventListener("submit", (e) => {
          e.preventDefault();
          try {
            S.z = readG("in-z");
            if (S.mul) S.w = readG("in-w");
            $("err").textContent = "";
            changed(true);
          } catch (err) { $("err").textContent = err.message; }
        });
      },
      overlay(ctx) {
        const out = [];
        const z = S.z, N = G.norm(z);
        if (S.showNorms && ctx.view.u >= 30) {
          const b = ctx.bounds();
          for (let x = Math.ceil(b.x0); x <= b.x1; x++)
            for (let y = Math.ceil(b.y0); y <= b.y1; y++)
              out.push(ctx.label([x, y], x * x + y * y, "var(--ink-soft)", 5, -5, 10.5, ""));
        }
        const R = Math.sqrt(N);
        out.push(ctx.circle([0, 0], R, `fill="none" stroke="var(--c-r)" stroke-width="1.6" stroke-dasharray="6 5" opacity="0.8"`));
        // all points of norm N
        const same = pointsOfNorm(N);
        const assoc = G.units.map((u) => G.mul(z, u));
        if (N > 0) out.push(ctx.poly(assoc, `fill="var(--c-r)" fill-opacity="0.06" stroke="var(--c-r)" stroke-opacity="0.35" stroke-width="1.2"`));
        for (const p of same) {
          const isAssoc = assoc.some((a) => G.eq(a, p));
          out.push(isAssoc ? ctx.dot(p, 5, "var(--c-r)") : ctx.ring(p, 6, "var(--c-r)", 2));
        }
        if (N > 0 && !G.eq(G.conj(z), z)) out.push(ctx.label(G.conj(z), "z̄", "var(--c-r)", 9, 18, 15));
        out.push(ctx.arrow([0, 0], z, "var(--c-r)", 2));
        if (S.mul) {
          const w = S.w, zw = G.mul(z, w);
          out.push(ctx.circle([0, 0], Math.sqrt(G.norm(w)), `fill="none" stroke="var(--c-q)" stroke-width="1.4" stroke-dasharray="4 5" opacity="0.7"`));
          out.push(ctx.circle([0, 0], Math.sqrt(G.norm(zw)), `fill="none" stroke="var(--c-s)" stroke-width="1.6" stroke-dasharray="6 5" opacity="0.8"`));
          out.push(ctx.arrow([0, 0], w, "var(--c-q)", 2));
          out.push(ctx.arrow([0, 0], zw, "var(--c-s)", 2.6));
          out.push(angleArc(ctx, Math.atan2(w[1], w[0]), 0.9, "var(--c-q)"));
          out.push(angleArc(ctx, Math.atan2(z[1], z[0]), 1.3, "var(--c-r)"));
          out.push(angleArc(ctx, Math.atan2(zw[1], zw[0]), 1.7, "var(--c-s)"));
          out.push(ctx.dot(zw, 7, "var(--c-s)"));
          out.push(ctx.label(zw, "zw", "var(--c-s)", 11, -11, 18));
        }
        return out.join("");
      },
      info() {
        const z = S.z, N = G.norm(z);
        let h = `<h3>The norm</h3>`;
        h += T(`N(${C("cr", "z")}) = N(${G.tex(z)}) = ${z[0] < 0 ? `(${z[0]})` : z[0]}^2 + ${z[1] < 0 ? `(${z[1]})` : z[1]}^2 = ${C("cr", N)}`, true);
        h += `<p class="small">${T("N(a+bi) = a^2+b^2 = (a+bi)(a-bi) = z\\bar z")} is the squared distance from ${T("0")}, so everything of norm ${T(N)} lies on the dashed circle of radius ${T(`\\sqrt{${N}}`)}.</p>`;
        if (N === 0) return h + `<p>${T("z = 0")} is the only element of norm ${T("0")}.</p>`;
        const same = pointsOfNorm(N);
        const assoc = G.units.map((u) => G.mul(z, u));
        const others = same.filter((p) => !assoc.some((a) => G.eq(a, p)));
        h += `<p class="small"><strong>${same.length}</strong> Gaussian integer${same.length === 1 ? " has" : "s have"} norm ${T(N)}. Filled dots are the <em>associates</em> ${T(`z, iz, -z, -iz`)} (rotations by quarter turns, i.e. multiplication by a unit). ${others.length ? `The ${others.length} ringed point${others.length > 1 ? "s are" : " is"} not associate to ${T("z")}${others.some((p) => G.eq(p, G.conj(z))) ? `, e.g. the conjugate ${T(`\\bar z = ${G.tex(G.conj(z))}`)}` : ""}.` : ""}</p>`;
        if (N === 1) h += `<p class="small">${T("N(z)=1")}: ${T("z")} is a <strong>unit</strong>, with inverse ${T(`\\bar z = ${G.tex(G.conj(z))}`)}.</p>`;
        else {
          const prime = G.isGaussianPrime(z);
          h += `<p class="small">${T("z")} is ${prime ? "<strong>a Gaussian prime</strong>" : "<strong>not</strong> a Gaussian prime"}${primeReason(z, prime)}.</p>`;
        }
        if (S.mul) {
          const w = S.w, zw = G.mul(z, w);
          h += `<h3 style="margin-top:16px">The norm is multiplicative</h3>`;
          h += T(`${C("cr", "z")}${C("cq", "w")} = ${G.texParen(z)}${G.texParen(w)} = ${C("cs", G.tex(zw))}`, true);
          h += T(`N(${C("cr", "z")})\\,N(${C("cq", "w")}) = ${C("cr", N)}\\cdot ${C("cq", G.norm(w))} = ${C("cs", G.norm(zw))} = N(${C("cs", "zw")})`, true);
          h += `<p class="small">Multiplying by ${T("w")} scales lengths by ${T("|w|")} and rotates by the angle of ${T("w")}: the arcs show that the angles add.</p>`;
        }
        return h;
      },
      extra() {
        return `<h2>Why the norm matters</h2>
        <div class="grid-2">
          <p class="small">The norm ${T("N\\colon \\mathbb Z[i]\\to\\mathbb Z_{\\ge 0}")} turns questions about ${T("\\mathbb Z[i]")} into questions about ordinary integers. Because ${T("N(zw)=N(z)N(w)")}, a factorisation ${T("z = xy")} gives a factorisation ${T("N(z)=N(x)N(y)")} in ${T("\\mathbb Z")}.</p>
          <ul class="small" style="margin:0;padding-left:1.2em">
            <li>${T("z")} is a unit ${T("\\iff N(z) = 1")}, so the units are ${T("\\pm1, \\pm i")}.</li>
            <li>If ${T("N(z)")} is a prime number, then ${T("z")} is a Gaussian prime. Not all Gaussian primes are of this form.</li>
            <li>Associates have the same norm, but the same norm does not imply associate: compare ${T("2+i")} and ${T("2-i")}.</li>
            <li>The norm is the Euclidean function of ${T("\\mathbb Z[i]")} (see the next tab).</li>
          </ul>
        </div>`;
      },
    };

    /* ---------------- DIVISION ---------------- */
    modes.div = {
      handles: () => [
        { id: "a", label: "α", aria: "alpha", color: "var(--c-r)", get: () => S.alpha, set: (v) => (S.alpha = v) },
        { id: "b", label: "β", aria: "beta", color: "var(--c-q)", get: () => S.beta, set: (v) => (S.beta = G.isZero(v) ? S.beta : v) },
      ],
      fitPoints: () => {
        const qb = G.mul(G.divmod(S.alpha, S.beta).q, S.beta), R = Math.sqrt(G.norm(S.beta));
        return [S.alpha, S.beta, [qb[0] - R, qb[1] - R], [qb[0] + R, qb[1] + R]];
      },
      toggles: () => `<label><input type="checkbox" id="t-all" ${S.showAll ? "checked" : ""}> Show every valid choice of quotient</label>`,
      hint: "Drag α and β. The orange lattice is the set of multiples γβ; α is divided by the multiple nearest to it.",
      controls: () => `<h3>Inputs</h3>
        <form class="inputs" id="div-form"><div class="field"><label for="in-a">α</label><input id="in-a" value="${G.str(S.alpha)}" spellcheck="false"></div>
        <div class="field"><label for="in-b">β</label><input id="in-b" value="${G.str(S.beta)}" spellcheck="false"></div>
        <button class="btn" type="submit">Divide</button></form><div class="error" id="err"></div>`,
      bindControls() {
        $("div-form").addEventListener("submit", (e) => {
          e.preventDefault();
          try {
            const a = readG("in-a"), b = readG("in-b");
            if (G.isZero(b)) throw new Error("β must be nonzero");
            S.alpha = a; S.beta = b;
            $("err").textContent = "";
            changed(true);
          } catch (err) { $("err").textContent = err.message; }
        });
      },
      overlay(ctx) {
        const out = [];
        const a = S.alpha, b = S.beta;
        const { q, r } = G.divmod(a, b);
        const qb = G.mul(q, b);
        // lattice of multiples of beta: lines {gamma*beta + t*beta}, {gamma*beta + t*i*beta}
        const bnd = ctx.bounds();
        const Nb = G.norm(b);
        const reach = Math.ceil(Math.hypot(bnd.x1 - bnd.x0, bnd.y1 - bnd.y0) / Math.sqrt(Nb)) + 2;
        const cen = [(bnd.x0 + bnd.x1) / 2, (bnd.y0 + bnd.y1) / 2];
        // centre index: approx cen / beta
        const cq = [Math.round((cen[0] * b[0] + cen[1] * b[1]) / Nb), Math.round((cen[1] * b[0] - cen[0] * b[1]) / Nb)];
        if (reach <= 120) {
          let d = "";
          const ib = G.mul([0, 1], b);
          for (let k = -reach; k <= reach; k++) {
            const p1 = G.add(G.mul([cq[0] + k, cq[1]], b), [0, 0]);
            const s1 = [p1[0] - reach * ib[0], p1[1] - reach * ib[1]], e1 = [p1[0] + reach * ib[0], p1[1] + reach * ib[1]];
            const p2 = G.mul([cq[0], cq[1] + k], b);
            const s2 = [p2[0] - reach * b[0], p2[1] - reach * b[1]], e2 = [p2[0] + reach * b[0], p2[1] + reach * b[1]];
            d += `M${ctx.P(...s1).join(" ")}L${ctx.P(...e1).join(" ")}M${ctx.P(...s2).join(" ")}L${ctx.P(...e2).join(" ")}`;
          }
          out.push(`<path d="${d}" stroke="var(--c-q)" stroke-width="1" opacity="0.35" fill="none"/>`);
          if (reach <= 60) {
            for (let x = -reach; x <= reach; x++)
              for (let y = -reach; y <= reach; y++) {
                const m = G.mul([cq[0] + x, cq[1] + y], b);
                if (m[0] < bnd.x0 - 1 || m[0] > bnd.x1 + 1 || m[1] < bnd.y0 - 1 || m[1] > bnd.y1 + 1) continue;
                out.push(ctx.dot(m, 3.4, "var(--c-q)", "none", 0));
              }
          }
        }
        // Voronoi square of q*beta: q*beta + (±1/2 ± i/2) beta
        const corner = (s, t) => [qb[0] + (s * b[0] - t * b[1]) / 2, qb[1] + (s * b[1] + t * b[0]) / 2];
        out.push(ctx.poly([corner(1, 1), corner(-1, 1), corner(-1, -1), corner(1, -1)], `fill="var(--c-s)" fill-opacity="0.13" stroke="var(--c-s)" stroke-width="1.6"`));
        out.push(ctx.circle(qb, Math.sqrt(Nb), `fill="none" stroke="var(--c-hi)" stroke-width="1.4" stroke-dasharray="5 5" opacity="0.75"`));
        // all valid quotients
        if (S.showAll) {
          for (const alt of G.allQuotients(a, b)) {
            if (G.eq(alt.q, q)) continue;
            const ab = G.mul(alt.q, b);
            out.push(ctx.ring(ab, 7, "var(--c-t)", 2));
            out.push(ctx.arrow(ab, a, "var(--c-t)", 1.8, `stroke-dasharray="5 4"`));
          }
        }
        out.push(ctx.arrow([0, 0], b, "var(--c-q)", 2.2));
        if (!G.isZero(q)) out.push(ctx.arrow([0, 0], qb, "var(--c-q)", 1.4, `stroke-dasharray="3 4" opacity="0.7"`));
        out.push(ctx.dot(qb, 7, "var(--c-s)"));
        out.push(ctx.label(qb, "qβ", "var(--c-s)", -30, 20, 17));
        out.push(ctx.arrow(qb, a, "var(--c-hi)", 2.8));
        const mid = [(qb[0] + a[0]) / 2, (qb[1] + a[1]) / 2];
        if (!G.isZero(r)) out.push(ctx.label(mid, "r", "var(--c-hi)", 8, 16, 18));
        return out.join("");
      },
      info() {
        const a = S.alpha, b = S.beta;
        const { q, r, exact } = G.divmod(a, b);
        const { x, y, N } = exact;
        const frac = (n, d) => { const g = gcdNum(n, d); const nn = n / g, dd = d / g; return dd === 1 ? `${nn}` : `${nn < 0 ? "-" : ""}\\tfrac{${Math.abs(nn)}}{${dd}}`; };
        const all = G.allQuotients(a, b);
        let h = `<h3>Division with remainder</h3>`;
        h += T(`\\frac{${C("cr", "\\alpha")}}{${C("cq", "\\beta")}} = \\frac{\\alpha\\bar\\beta}{N(\\beta)} = \\frac{${G.tex([x, y])}}{${N}} = ${frac(x, N)} ${y < 0 ? "-" : "+"} ${frac(Math.abs(y), N)}\\,i`, true);
        h += `<p class="small">Round the real and imaginary parts to the nearest integers to get the quotient:</p>`;
        h += T(`q = ${C("cs", G.tex(q))}, \\qquad r = \\alpha - q\\beta = ${C("chi", G.tex(r))}`, true);
        h += T(`${C("cr", G.tex(a))} = ${C("cs", G.texParen(q))}${C("cq", G.texParen(b))} + ${C("chi", G.texParen(r))}`, true);
        h += T(`N(${C("chi", "r")}) = ${G.norm(r)} \\le \\tfrac12 N(${C("cq", "\\beta")}) = ${N / 2} < N(\\beta) = ${N}`, true);
        h += `<p class="small">Geometrically, the multiples of ${T("\\beta")} form a square lattice (orange), rotated and scaled by ${T("\\beta")}. ${T("\\alpha")} lies in the green square around its nearest multiple ${T("q\\beta")}, and every point of that square is within ${T("|\\beta|/\\sqrt2")} of the centre. So ${T("N(r) \\le N(\\beta)/2")}, well inside the dashed circle of radius ${T("|\\beta|")}.</p>`;
        h += `<p class="small">${all.length === 1 ? `Here only one quotient gives ${T("N(r) < N(\\beta)")}.` : `<strong>${all.length}</strong> different quotients give ${T("N(r) < N(\\beta)")}: ${all.map((o) => T(`(${G.tex(o.q)},\\ ${G.tex(o.r)})`)).join(", ")}. Quotient and remainder are not unique in ${T("\\mathbb Z[i]")}${S.showAll ? " (purple)" : " (tick the box to see them)"}.`}</p>`;
        return h;
      },
      extra() {
        return `<h2>ℤ[i] is a Euclidean domain</h2>
        <p class="small">For all ${T("\\alpha, \\beta\\in\\mathbb Z[i]")} with ${T("\\beta\\ne 0")} there are ${T("q, r\\in\\mathbb Z[i]")} with ${T("\\alpha = q\\beta + r")} and ${T("N(r) < N(\\beta)")}. The picture is the proof: the squares of side ${T("|\\beta|")} around the multiples of ${T("\\beta")} cover the plane, and no point of such a square is as far as ${T("|\\beta|")} from its centre.
        Consequently ${T("\\mathbb Z[i]")} is a principal ideal domain and a unique factorisation domain, which is what makes the factorisation tab work.
        Try dragging ${T("\\alpha")} across an edge of the green square and watch ${T("q")} jump.</p>`;
      },
    };

    /* ---------------- FACTORISATION ---------------- */
    const FCOLS = ["var(--c-r)", "var(--c-q)", "var(--c-t)", "var(--c-s)", "var(--c-hi)", "var(--c-a)"];
    modes.factor = {
      handles: () => [{ id: "f", label: "z", aria: "z", color: "var(--ink)", get: () => S.fz, set: (v) => (S.fz = G.isZero(v) ? S.fz : v) }],
      onClick: (z) => { if (!G.isZero(z)) { S.fz = z; changed(); } },
      fitPoints: () => {
        const pts = [S.fz];
        try {
          for (const p of pathPoints(G.factor(S.fz))) pts.push(p);
        } catch { /* ignore */ }
        return pts;
      },
      toggles: () => `<label><input type="checkbox" id="t-primes" ${S.showPrimes ? "checked" : ""}> Show all Gaussian primes in view</label>`,
      hint: "Drag z or click any point to factor it. The path multiplies the prime factors one at a time, starting from 1.",
      controls: () => `<h3>Factor a Gaussian integer</h3>
        <form class="inputs" id="f-form"><div class="field"><label for="in-f">z</label><input id="in-f" value="${G.str(S.fz)}" spellcheck="false"></div>
        <button class="btn" type="submit">Factor</button></form>
        <div class="chips"><span class="label">Try:</span>${["3+9i", "5", "2", "7", "13", "-17+19i", "60+40i", "1+7i", "385"].map((s) => `<button type="button" class="chip" data-z="${s}">${s}</button>`).join("")}</div>
        <div class="error" id="err"></div>`,
      bindControls() {
        const go = (z) => { S.fz = z; $("err").textContent = ""; changed(true); };
        $("f-form").addEventListener("submit", (e) => {
          e.preventDefault();
          try {
            const z = readG("in-f");
            if (G.isZero(z)) throw new Error("0 has no factorisation");
            go(z);
          } catch (err) { $("err").textContent = err.message; }
        });
        $("controls").querySelectorAll("[data-z]").forEach((b) => b.addEventListener("click", () => go(G.parse(b.dataset.z))));
      },
      overlay(ctx) {
        const out = [];
        const z = S.fz;
        let f;
        try { f = G.factor(z); } catch { return ""; }
        const b = ctx.bounds();
        const count = (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1);
        if (S.showPrimes && count <= 60000) {
          const r = ctx.view.u >= 30 ? 4 : ctx.view.u >= 12 ? 3 : 1.8;
          let d = "";
          for (let x = Math.ceil(b.x0); x <= b.x1; x++)
            for (let y = Math.ceil(b.y0); y <= b.y1; y++) {
              if (!G.isGaussianPrime([x, y])) continue;
              const [px, py] = ctx.P(x, y);
              d += `M${(px - r).toFixed(1)} ${py.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
            }
          out.push(`<path d="${d}" fill="var(--c-t)" opacity="0.35"/>`);
        }
        out.push(ctx.circle([0, 0], Math.sqrt(G.norm(z)), `fill="none" stroke="var(--ink-soft)" stroke-width="1" stroke-dasharray="4 6" opacity="0.6"`));
        // path of partial products
        const pts = pathPoints(f);
        const cols = [];
        f.factors.forEach((fac, i) => { for (let e = 0; e < fac.exp; e++) cols.push(FCOLS[i % FCOLS.length]); });
        for (let i = 1; i < pts.length; i++) {
          const col = i <= cols.length ? cols[i - 1] : "var(--ink-soft)";
          out.push(ctx.arrow(pts[i - 1], pts[i], col, 2.2, i > cols.length ? `stroke-dasharray="4 4"` : ""));
          if (i < pts.length - 1) out.push(ctx.dot(pts[i], 3.5, col));
        }
        out.push(ctx.dot([1, 0], 4.5, "var(--ink-soft)"));
        // the prime factors themselves
        f.factors.forEach((fac, i) => {
          const col = FCOLS[i % FCOLS.length];
          out.push(ctx.dot(fac.prime, 7.5, col));
          out.push(ctx.label(fac.prime, `π${sub(i + 1)}`, col, 10, -10, 16));
        });
        return out.join("");
      },
      info() {
        const z = S.fz;
        let f;
        try { f = G.factor(z); } catch (e) { return `<p class="error">${e.message}</p>`; }
        const N = G.norm(z);
        const normTex = f.normFactors.length ? f.normFactors.map(([p, e]) => (e > 1 ? `${p}^{${e}}` : `${p}`)).join("\\cdot ") : "1";
        let h = `<h3>Factorisation</h3>`;
        const unitTex = G.eq(f.unit, [1, 0]) ? "" : G.eq(f.unit, [-1, 0]) ? "-" : G.eq(f.unit, [0, 1]) ? "i\\cdot " : "-i\\cdot ";
        const facTex = f.factors.map((fac, i) => {
          const base = C(`fc${i % FCOLS.length}`, G.texParen(fac.prime));
          return fac.exp > 1 ? `${base}^{${fac.exp}}` : base;
        }).join("\\,");
        if (!f.factors.length) h += T(`${G.tex(z)} \\text{ is a unit}`, true);
        else h += T(`${G.tex(z)} = ${unitTex}${facTex}`, true);
        h += `<p class="small">Step 1: factor the norm in ${T("\\mathbb Z")}: ${T(`N(z) = ${N} = ${normTex}`)}. Step 2: every Gaussian prime ${T("\\pi")} divides exactly one rational prime ${T("p")}, namely the one with ${T("\\pi \\mid p")}, so we look above each ${T("p \\mid N(z)")}:</p>`;
        h += `<div class="factor-list">`;
        for (const [p, e] of f.normFactors) {
          const facs = f.factors.map((fac, i) => ({ ...fac, i })).filter((fac) => fac.p === p);
          let txt;
          if (p === 2) txt = `${T("2 = -i(1+i)^2")} — <em>ramified</em>`;
          else if (p % 4 === 3) txt = `${T(`${p} \\equiv 3 \\pmod 4`)} stays prime — <em>inert</em>, so ${T(`${p}^2 \\mid N(z)`)}`;
          else {
            const [x, y] = G.twoSquares(p);
            txt = `${T(`${p} = ${x}^2 + ${y}^2 = (${G.tex([x, y])})(${G.tex([x, -y])})`)} — <em>splits</em>`;
          }
          h += `<div class="factor-item">${facs.map((fac) => `<span class="sw" style="background:${FCOLS[fac.i % FCOLS.length]}"></span>${T(`\\pi_{${fac.i + 1}} = ${G.tex(fac.prime)}${fac.exp > 1 ? `\\ (\\times ${fac.exp})` : ""}`)}`).join(" ")}<span class="kind">${txt}</span></div>`;
        }
        h += `</div>`;
        if (f.factors.length) h += `<p class="small">Unit: ${T(G.tex(f.unit))}. The primes are normalised to lie in the first quadrant (real part ${T("> 0")}, imaginary part ${T("\\ge 0")}); any associate would do. The arrows multiply ${T("1")} by each factor in turn — every multiplication rotates and stretches — and the dashed arrow multiplies by the unit.</p>`;
        return h;
      },
      extra() {
        let rows = "";
        for (let p = 2; p <= 61; p++) {
          if (!Alg.isPrime(p)) continue;
          let kind, dec;
          if (p === 2) { kind = "ramified"; dec = "2 = -i(1+i)^2"; }
          else if (p % 4 === 3) { kind = "inert"; dec = `${p}\\text{ is prime in }\\mathbb Z[i]`; }
          else { const [x, y] = G.twoSquares(p); kind = "splits"; dec = `${p} = (${G.tex([x, y])})(${G.tex([x, -y])})`; }
          rows += `<tr><td>${T(String(p))}</td><td>${T(`${p % 4}`)}</td><td>${kind}</td><td>${T(dec)}</td></tr>`;
        }
        return `<h2>How rational primes factor in ℤ[i]</h2>
          <div class="grid-2"><div>
          <p class="small">Every Gaussian prime divides exactly one ordinary prime ${T("p")}, and what happens to ${T("p")} depends only on ${T("p \\bmod 4")}:</p>
          <ul class="small" style="padding-left:1.2em">
            <li>${T("p = 2")} <strong>ramifies</strong>: it is a unit times the square of ${T("1+i")}.</li>
            <li>${T("p\\equiv 1 \\pmod 4")} <strong>splits</strong> into two non-associate primes ${T("\\pi\\bar\\pi")}. Equivalently, by Fermat's two-squares theorem, ${T("p = a^2+b^2")}.</li>
            <li>${T("p\\equiv 3 \\pmod 4")} stays prime (<strong>inert</strong>), because ${T("a^2+b^2 \\not\\equiv 3 \\pmod 4")}.</li>
          </ul>
          <p class="small">With the toggle on, the purple dots show all Gaussian primes in view. Note the eightfold symmetry: associates and conjugates of a prime are prime.</p></div>
          <div class="table-wrap"><table class="split-table"><thead><tr><th>p</th><th>p mod 4</th><th>type</th><th>in ℤ[i]</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
      },
    };

    /* ---------------- wiring ---------------- */
    function readG(id) {
      const z = G.parse($(id).value);
      if (Math.abs(z[0]) > LIMIT || Math.abs(z[1]) > LIMIT) throw new Error(`Please keep real and imaginary parts below ${LIMIT}`);
      return z;
    }
    function writeHash() {
      const hh = { mode: S.mode };
      if (S.mode === "norm") { hh.z = G.str(S.z); if (S.mul) { hh.mul = "1"; hh.w = G.str(S.w); } if (S.showNorms) hh.labels = "1"; }
      if (S.mode === "div") { hh.a = G.str(S.alpha); hh.b = G.str(S.beta); if (S.showAll) hh.all = "1"; }
      if (S.mode === "factor") { hh.f = G.str(S.fz); if (!S.showPrimes) hh.primes = "0"; }
      UI.writeHash(hh);
    }
    function syncInputs() {
      const set = (id, z) => { const el = $(id); if (el && document.activeElement !== el) el.value = G.str(z); };
      set("in-z", S.z); set("in-w", S.w); set("in-a", S.alpha); set("in-b", S.beta); set("in-f", S.fz);
    }
    function changed(refit) {
      const M = modes[S.mode];
      if (refit) plane.fit(M.fitPoints());
      plane.render();
      $("info").innerHTML = M.info();
      syncInputs();
      writeHash();
    }
    function setMode(m, initial) {
      S.mode = m;
      const M = modes[m];
      app.querySelectorAll("#mode-tabs .tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.mode === m)));
      $("controls").innerHTML = M.controls();
      M.bindControls();
      $("toggles").innerHTML = M.toggles();
      $("plane-hint").textContent = M.hint;
      $("extra").innerHTML = M.extra();
      bindToggles();
      plane.fit(M.fitPoints());
      changed();
    }
    function bindToggles() {
      const bind = (id, key, refit) => {
        const el = $(id);
        if (el) el.addEventListener("change", () => { S[key] = el.checked; if (id === "t-mul") $("controls").innerHTML = modes.norm.controls(), modes.norm.bindControls(); changed(refit); });
      };
      bind("t-mul", "mul", true);
      bind("t-norms", "showNorms");
      bind("t-all", "showAll");
      bind("t-primes", "showPrimes");
    }

    plane = Plane($("plane"), {
      overlay: (ctx) => modes[S.mode].overlay(ctx),
      handles: () => modes[S.mode].handles(),
      changed: () => changed(false),
      onClick: (z) => modes[S.mode].onClick && modes[S.mode].onClick(z),
    });
    $("zin").addEventListener("click", () => plane.zoom(1.4));
    $("zout").addEventListener("click", () => plane.zoom(1 / 1.4));
    $("zfit").addEventListener("click", () => plane.fit(modes[S.mode].fitPoints()));
    app.querySelectorAll("#mode-tabs .tab").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));
    setMode(S.mode, true);
  };

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */
  function pointsOfNorm(N) {
    const out = [];
    if (N === 0) return [[0, 0]];
    const R = Math.floor(Math.sqrt(N));
    for (let x = -R; x <= R; x++) {
      const y2 = N - x * x, y = Math.round(Math.sqrt(y2));
      if (y * y === y2) { out.push([x === 0 ? 0 : x, y]); if (y) out.push([x === 0 ? 0 : x, -y]); }
    }
    return out;
  }
  function primeReason(z, prime) {
    const N = G.norm(z);
    const [x, y] = z.map(Math.abs);
    if (x === 0 || y === 0) {
      const n = x + y;
      if (prime) return `: ${T(`${n}`)} is a prime number ${T("\\equiv 3 \\pmod 4")}`;
      if (Alg.isPrime(n)) return n === 2 ? `: ${T("2 = -i(1+i)^2")}` : `: ${T(`${n} = ${G.twoSquares(n)[0]}^2 + ${G.twoSquares(n)[1]}^2`)} splits`;
      return `: ${T(`${n}`)} is not prime in ${T("\\mathbb Z")}`;
    }
    if (prime) return `, because its norm ${T(N)} is a prime number`;
    return `, because its norm ${T(N)} is not a prime number (see the factorisation tab)`;
  }
  function pathPoints(f) {
    const pts = [[1, 0]];
    let cur = [1, 0];
    for (const fac of f.factors) for (let e = 0; e < fac.exp; e++) { cur = G.mul(cur, fac.prime); pts.push(cur); }
    if (!G.eq(f.unit, [1, 0])) pts.push(G.mul(cur, f.unit));
    return pts;
  }
  function angleArc(ctx, theta, rPx, color) {
    // arc from angle 0 to theta at radius rPx*ctx.view.u? use fixed pixel radii
    const R = 26 * rPx;
    const [ox, oy] = ctx.P(0, 0);
    let t = theta;
    if (t < 0) t += 2 * Math.PI;
    const x1 = ox + R, y1 = oy;
    const x2 = ox + R * Math.cos(t), y2 = oy - R * Math.sin(t);
    const large = t > Math.PI ? 1 : 0;
    return `<path d="M${x1} ${y1}A${R} ${R} 0 ${large} 0 ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="1.8" opacity="0.8"/>`;
  }
  function gcdNum(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; }
  function sub(n) { return String(n).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[+d]).join(""); }
})();
