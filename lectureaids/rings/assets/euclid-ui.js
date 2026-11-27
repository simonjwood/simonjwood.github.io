/* Interactive extended Euclidean algorithm — shared by the Z, Q[X] and F_p[X] pages.
 * Usage:  EuclidApp({ mode: "int" | "Q" | "Fp", examples: [...], defaults: {...} }) */
(function () {
  "use strict";
  const { tex: T, c: C, esc } = UI;

  /* ------------------------------------------------------------------ */
  /* parsing                                                             */
  /* ------------------------------------------------------------------ */
  function parseInt_(s, name) {
    const t = String(s).replace(/[\s_,]/g, "").replace(/[−–]/g, "-");
    if (!/^[+-]?\d+$/.test(t)) throw new Error(`${name} must be a whole number`);
    if (t.replace(/^[+-]/, "").length > 300) throw new Error(`${name} is too long (max 300 digits)`);
    return BigInt(t);
  }

  function parseInputs(mode, raw) {
    if (mode === "int") {
      const a = parseInt_(raw.a, "a"), b = parseInt_(raw.b, "b");
      if (a === 0n && b === 0n) throw new Error("gcd(0, 0) = 0 — choose at least one nonzero number");
      return { D: Alg.ZZ, a, b };
    }
    let F;
    if (mode === "Q") F = Alg.QQ;
    else {
      const p = Number(String(raw.p).trim());
      if (!Number.isInteger(p) || p < 2) throw new Error("p must be a prime number");
      if (p > 999983) throw new Error("Please choose p below one million");
      if (!Alg.isPrime(p)) throw new Error(`${p} is not prime`);
      F = Alg.makeFp(p);
    }
    let A, B;
    try { A = Alg.parsePoly(raw.a, F); } catch (e) { throw new Error("a: " + e.message); }
    try { B = Alg.parsePoly(raw.b, F); } catch (e) { throw new Error("b: " + e.message); }
    const va = /[a-zA-Z]/.test(raw.a) ? A.variable : null, vb = /[a-zA-Z]/.test(raw.b) ? B.variable : null;
    if (va && vb && va !== vb) throw new Error(`Use the same variable in a and b (found ${va} and ${vb})`);
    const v = va || vb || "X";
    const D = Alg.PolyDomain(F, v);
    if (D.P.isZero(A.poly) && D.P.isZero(B.poly)) {
      throw new Error(mode === "Fp" ? `Both polynomials are 0 in ${F.name.replace("_", "")}` : "Both polynomials are 0");
    }
    return { D, F, a: A.poly, b: B.poly, v };
  }

  /* ------------------------------------------------------------------ */
  /* formatting helpers                                                  */
  /* ------------------------------------------------------------------ */
  const sym = (letter, k) => `${letter}_{${k}}`;
  function fmt(st, x) { return st.D.tex(x); }
  function fmtP(st, x) { return st.D.texParen(x); }
  function degTex(st, x) {
    if (st.mode === "int") return "";
    const d = st.D.P.deg(x);
    return d < 0 ? "-\\infty" : String(d);
  }
  /* "q·r" with sensible bracketing */
  function prod(st, q, r) {
    if (st.mode === "int") return `${Alg.ZZ.texParen(q)} \\cdot ${Alg.ZZ.texParen(r)}`;
    return `${fmtP(st, q)}\\,${fmtP(st, r)}`;
  }
  function minus(st, x, y) {
    // "x - y" where y is a product string
    return `${fmt(st, x)} - ${y}`;
  }

  /* ------------------------------------------------------------------ */
  /* the app                                                             */
  /* ------------------------------------------------------------------ */
  window.EuclidApp = function (cfg) {
    const mode = cfg.mode;
    const app = document.getElementById("app");
    const isPoly = mode !== "int";
    app.innerHTML = `
      <section class="card">
        <form class="inputs" id="form" autocomplete="off">
          <div class="field"><label for="in-a">a</label><input id="in-a" spellcheck="false" inputmode="${isPoly ? "text" : "numeric"}"></div>
          <div class="field"><label for="in-b">b</label><input id="in-b" spellcheck="false" inputmode="${isPoly ? "text" : "numeric"}"></div>
          ${mode === "Fp" ? '<div class="field narrow"><label for="in-p">prime p</label><input id="in-p" type="number" min="2" step="1"></div>' : ""}
          <button class="btn" type="submit">Run</button>
        </form>
        <div class="hint">${cfg.hint || ""}</div>
        <div class="chips" id="examples"><span class="label">Examples:</span></div>
        ${mode === "Fp" ? '<div class="chips" id="primes"><span class="label">Same a, b with p =</span></div>' : ""}
        <div class="error" id="err" role="alert"></div>
      </section>
      <div class="card" style="margin-top:16px;padding:10px 14px"><div id="stepper"></div></div>
      <div class="grid-main" style="margin-top:16px">
        <div class="stack">
          <section class="card" aria-live="polite"><h3>This step</h3><div id="step"></div></section>
          <section class="card result"><h3>Result</h3><div id="result"></div></section>
        </div>
        <div class="stack">
          <section class="card"><h3 id="vis-title"></h3><div id="vis" class="figure"></div><div id="vis-caption" class="caption"></div></section>
          ${isPoly ? '<section class="card"><h3>Degrees of the remainders</h3><div id="degs" class="figure"></div><div class="caption">The degree is the Euclidean function: it drops strictly at each step, so the algorithm must stop.</div></section>' : ""}
        </div>
      </div>
      <section class="card" style="margin-top:16px">
        <div class="tabs" role="tablist">
          <button class="tab" role="tab" aria-selected="true" data-tab="table">Extended table</button>
          <button class="tab" role="tab" aria-selected="false" data-tab="back">Back-substitution</button>
        </div>
        <div id="tab-table">
          <div class="table-wrap" id="table"></div>
          <p class="note small">Every row satisfies ${T("r_k = " + C("cs", "s_k") + "\\,a + " + C("ct", "t_k") + "\\,b")}.
          Row ${T("k")} is <em>row ${T("k-2")} minus ${T(C("cq", "q_k"))} times row ${T("k-1")}</em>, so the identity is inherited.
          The highlighted rows are the two used in the current step.</p>
        </div>
        <div id="tab-back" hidden></div>
      </section>`;

    const $ = (id) => document.getElementById(id);
    const inA = $("in-a"), inB = $("in-b"), inP = $("in-p");
    const st = { mode, res: null, D: null, k: 0, m: 0, tab: "table" };

    /* examples */
    const exBox = $("examples");
    cfg.examples.forEach((ex) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = ex.label;
      b.title = `a = ${ex.a},  b = ${ex.b}${ex.p ? `,  p = ${ex.p}` : ""}`;
      b.addEventListener("click", () => {
        inA.value = ex.a; inB.value = ex.b;
        if (inP && ex.p) inP.value = ex.p;
        run();
      });
      exBox.appendChild(b);
    });
    if (mode === "Fp") {
      const pBox = $("primes");
      [2, 3, 5, 7, 11, 13, 17, 101].forEach((p) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "chip";
        b.textContent = p;
        b.dataset.p = p;
        b.addEventListener("click", () => { inP.value = p; run(true); });
        pBox.appendChild(b);
      });
    }

    const stepper = UI.Stepper($("stepper"), (k) => {
      st.k = k;
      render();
      if (st.hash) UI.writeHash(Object.assign({}, st.hash, k ? { step: k } : {}));
    });

    /* tabs */
    app.querySelectorAll(".tab").forEach((t) =>
      t.addEventListener("click", () => {
        st.tab = t.dataset.tab;
        app.querySelectorAll(".tab").forEach((u) => u.setAttribute("aria-selected", String(u === t)));
        $("tab-table").hidden = st.tab !== "table";
        $("tab-back").hidden = st.tab !== "back";
        render();
      })
    );

    $("form").addEventListener("submit", (e) => { e.preventDefault(); run(); });

    function run(keepStep) {
      const raw = { a: inA.value, b: inB.value, p: inP ? inP.value : undefined };
      [inA, inB, inP].forEach((x) => x && x.removeAttribute("aria-invalid"));
      let parsed;
      try {
        parsed = parseInputs(mode, raw);
      } catch (e) {
        $("err").textContent = e.message;
        const m = /^(a|b):/.exec(e.message);
        if (m) (m[1] === "a" ? inA : inB).setAttribute("aria-invalid", "true");
        else if (/prime|p must|p below/.test(e.message) && inP) inP.setAttribute("aria-invalid", "true");
        return;
      }
      $("err").textContent = "";
      let res;
      try {
        res = Alg.extendedEuclid(parsed.D, parsed.a, parsed.b);
      } catch (e) {
        $("err").textContent = e.message;
        return;
      }
      Object.assign(st, parsed, { res, m: res.rows.length - 2 });
      const h = { a: raw.a, b: raw.b };
      if (mode === "Fp") h.p = raw.p;
      st.hash = h;
      app.querySelectorAll("#examples .chip").forEach((chip, i) => {
        const ex = cfg.examples[i];
        chip.classList.toggle("active", ex.a === raw.a && ex.b === raw.b && (!ex.p || String(ex.p) === String(raw.p)));
      });
      if (mode === "Fp") app.querySelectorAll("#primes .chip").forEach((chip) => chip.classList.toggle("active", chip.dataset.p === String(raw.p).trim()));
      stepper.reset(st.m, keepStep ? st.m : 0);
    }

    /* ---------------- rendering ---------------- */
    function render() {
      if (!st.res) return;
      renderStep();
      renderResult();
      if (st.tab === "table") renderTable(); else renderBack();
      renderVis();
      if (isPoly) renderDegrees();
    }

    function renderStep() {
      const { res, k, m, D } = st;
      const rows = res.rows;
      const el = $("step");
      let h = "";
      if (k === 0) {
        h += `<span class="pill">Setup</span>`;
        h += `<div class="step-eq">${T(`${C("cr", "r_{-1}")} = ${fmt(st, rows[0].r)}, \\qquad ${C("cr", "r_0")} = ${fmt(st, rows[1].r)}`, true)}</div>`;
        if (mode === "int" && (st.a < 0n || st.b < 0n)) {
          h += `<p class="step-text">The gcd only depends on ${T("|a|")} and ${T("|b|")}, so we start from those; the sign is recorded in ${T(C("cs", "s_{-1}"))} or ${T(C("ct", "t_0"))}.</p>`;
        } else {
          h += `<p class="step-text">The first two rows are the inputs themselves: ${T(`a = ${C("cs", "1")}\\cdot a + ${C("ct", "0")}\\cdot b`)} and ${T(`b = ${C("cs", "0")}\\cdot a + ${C("ct", "1")}\\cdot b`)}.</p>`;
        }
        if (m === 0) h += `<p class="step-text">Since ${T("b = 0")}, there is nothing to divide: ${T(`\\gcd(a, 0) = ${mode === "int" ? "|a|" : "a"}`)}${isPoly ? " (made monic)" : ""}.</p>`;
        else h += `<p class="step-text muted">Press <strong>→</strong> to divide ${T("r_{-1}")} by ${T("r_0")}.</p>`;
        el.innerHTML = h;
        return;
      }
      const j = k;
      const prev = rows[j - 1], cur = rows[j], next = rows[j + 1];
      const q = cur.q, r = next.r;
      const zero = D.isZero(r);
      h += `<span class="pill${zero ? " done" : ""}">Step ${j}: divide ${T(sym("r", j - 2))} by ${T(sym("r", j - 1))}</span>`;
      const eqL = `\\underbrace{${C("cr", fmt(st, prev.r))}}_{r_{${j - 2}}}`;
      const eqQ = `\\underbrace{${C("cq", fmtP(st, q))}}_{q_{${j}}}${mode === "int" ? "\\cdot" : "\\,"}\\underbrace{${C("cr", fmtP(st, cur.r))}}_{r_{${j - 1}}}`;
      const eqR = `\\underbrace{${C("cr", fmt(st, r))}}_{r_{${j}}}`;
      const eqLen = texLen(fmt(st, prev.r) + fmt(st, q) + fmt(st, cur.r) + fmt(st, r));
      const eq = eqLen > 46
        ? `\\begin{aligned} ${eqL} &= ${eqQ} \\\\ &\\quad + ${eqR} \\end{aligned}`
        : `${eqL} = ${eqQ} + ${eqR}`;
      h += `<div class="step-eq">${T(eq, true)}</div>`;
      if (mode === "int") h += `<p class="step-text">The remainder satisfies ${T(`0 \\le r_{${j}} = ${fmt(st, r)} < r_{${j - 1}} = ${fmt(st, cur.r)}`)}.</p>`;
      else h += `<p class="step-text">The remainder has smaller degree: ${T(`\\deg r_{${j}} = ${degTex(st, r)} < ${degTex(st, cur.r)} = \\deg r_{${j - 1}}`)}.</p>`;
      if (zero) {
        h += `<p class="step-text"><strong>The remainder is ${T("0")}, so the algorithm stops.</strong> The gcd is the last nonzero remainder ${T(`r_{${j - 1}} = ${fmt(st, cur.r)}`)}${isPoly && !st.F.eq(D.P.lc(cur.r), st.F.one) ? ", made monic" : ""}.</p>`;
      } else {
        h += `<p class="step-text small muted">Update the coefficients (row ${j} = row ${j - 2} − ${T(`q_{${j}}`)} · row ${j - 1}):</p>`;
        const upd = (L, cls, a0, a1, a2) =>
          T(`${C(cls, `${L}_{${j}}`)} = ${L}_{${j - 2}} - q_{${j}}${L}_{${j - 1}} = ${minus(st, a0, prod(st, q, a1))} = ${C(cls, fmt(st, a2))}`);
        h += `<div class="updates">${upd("s", "cs", prev.s, cur.s, next.s)}${upd("t", "ct", prev.t, cur.t, next.t)}</div>`;
      }
      if (isPoly) h += longDivision(st, j);
      el.innerHTML = h;
    }

    function longDivision(st, j) {
      const dm = st.res.divisions[j];
      const P = st.D.P, v = st.v;
      if (!dm.steps.length) {
        return `<details class="long-div" open><summary>Long division</summary><p class="small">${T(`\\deg r_{${j - 2}} < \\deg r_{${j - 1}}`)}, so the quotient is ${T("0")} and the remainder is ${T(`r_{${j - 2}}`)} itself.</p></details>`;
      }
      let inv = "";
      if (st.mode === "Fp") {
        const c = dm.lcb, ci = dm.lcbInv, p = st.F.p;
        inv = c === 1
          ? `<p class="small">The leading coefficient of ${T(`r_{${j - 1}}`)} is ${T("1")}, so no inverse is needed.</p>`
          : `<p class="small">Each new quotient term divides by the leading coefficient ${T(String(c))} of ${T(`r_{${j - 1}}`)}. In ${T(st.F.texName)}: ${T(`${c}^{-1} = ${ci}`)}, because ${T(`${c}\\cdot ${ci} = ${c * ci} \\equiv 1 \\pmod{${p}}`)}.</p>`;
      }
      const lines = [];
      lines.push(`& ${P.tex(dm.steps[0].before, v)} & `);
      dm.steps.forEach((s, i) => {
        lines.push(`-\\!\\!& \\left(${P.tex(s.sub, v)}\\right) & \\leftarrow\\ ${C("cq", P.tex(s.term, v))}\\cdot r_{${j - 1}}`);
        lines.push(`\\hline & ${P.tex(s.after, v)} & ${i === dm.steps.length - 1 ? `= r_{${j}}` : ""}`);
      });
      const arr = `{\\def\\arraystretch{1.45}\\begin{array}{rll} ${lines.join(" \\\\ ")} \\end{array}}`;
      return `<details class="long-div" open><summary>Long division of ${T(`r_{${j - 2}}`)} by ${T(`r_{${j - 1}}`)}</summary>
        ${inv}<div class="ld-steps">${T(arr, true)}</div>
        <p class="small muted">Each line cancels the leading term; the quotient is the sum of the terms: ${T(`q_{${j}} = ${C("cq", P.tex(dm.q, v))}`)}.</p></details>`;
    }

    function renderResult() {
      const el = $("result");
      const { res, k, m } = st;
      if (k < m) {
        const what = mode === "int"
          ? `The Bézout coefficients are integers ${T(C("cs", "s"))} and ${T(C("ct", "t"))} with ${T(`${C("cs", "s")}\\,a + ${C("ct", "t")}\\,b = \\gcd(a, b)`)}. In the table they are ${T(C("cs", "s_k"))} and ${T(C("ct", "t_k"))} in the row of the last nonzero remainder.`
          : `The Bézout coefficients are polynomials ${T(C("cs", "s"))} and ${T(C("ct", "t"))} with ${T(`${C("cs", "s")}\\,a + ${C("ct", "t")}\\,b = \\gcd(a, b)`)}. In the table they are ${T(C("cs", "s_k"))} and ${T(C("ct", "t_k"))} in the row of the last nonzero remainder, divided by its leading coefficient so that the gcd is monic.`;
        el.innerHTML = `<p class="muted">The gcd and its Bézout coefficients appear when the algorithm finishes (step ${m}).</p><p class="note small">${what}</p>`;
        return;
      }
      const g = res.gcd, s = res.s, t = res.t;
      let h = "";
      if (mode === "int") {
        h += `<div class="big">${T(`\\gcd(${st.a}, ${st.b}) = ${C("cr", g.toString())}`, true)}</div>`;
        h += `<div class="big">${T(`${C("cr", g.toString())} = ${C("cs", Alg.ZZ.texParen(s))}\\cdot ${Alg.ZZ.texParen(st.a)} + ${C("ct", Alg.ZZ.texParen(t))}\\cdot ${Alg.ZZ.texParen(st.b)}`, true)}</div>`;
        h += `<p class="note">Check: ${T(`${s * st.a} + ${Alg.ZZ.texParen(t * st.b)} = ${g}`)}.</p>`;
        if (g !== 0n && st.a !== 0n && st.b !== 0n) {
          h += `<p class="note">The coefficients are not unique: for every ${T("n\\in\\mathbb Z")}, ${T(`(s + n\\tfrac{b}{g},\\ t - n\\tfrac{a}{g}) = (${s} ${st.b / g < 0n ? "-" : "+"} ${Alg.babs(st.b / g)}n,\\ ${t} ${st.a / g < 0n ? "+" : "-"} ${Alg.babs(st.a / g)}n)`)} works too.</p>`;
        }
      } else {
        const P = st.D.P, v = st.v, F = st.F;
        const raw = res.raw.r;
        const lc = P.lc(raw);
        h += `<div class="big">${T(`\\gcd(a, b) = ${C("cr", P.tex(g, v))}`, true)}</div>`;
        if (!F.eq(lc, F.one)) {
          h += `<p class="note">The last nonzero remainder is ${T(`r_{${res.n - 1}} = ${P.tex(raw, v)}`)}; dividing by its leading coefficient ${T(F.tex(lc))} makes it monic, and the same factor ${T(`${F.tex(lc)}^{-1} = ${F.tex(F.inv(lc))}`)} rescales ${T("s")} and ${T("t")}.</p>`;
        } else if (P.deg(g) === 0) {
          h += `<p class="note">The gcd is ${T("1")}: the polynomials are coprime${mode === "Fp" ? ` over ${T(F.texName)}` : ""}.</p>`;
        }
        const bez = texLen(P.tex(s, v) + P.tex(t, v) + P.tex(g, v)) > 40
          ? `\\begin{aligned} ${C("cr", P.tex(g, v))} &= ${C("cs", P.texParen(s, v))}\\cdot a \\\\ &\\quad + ${C("ct", P.texParen(t, v))}\\cdot b \\end{aligned}`
          : `${C("cr", P.tex(g, v))} = ${C("cs", P.texParen(s, v))}\\cdot a + ${C("ct", P.texParen(t, v))}\\cdot b`;
        h += `<div class="big">${T(bez, true)}</div>`;
        h += `<p class="note small">with ${T(`a = ${P.tex(st.a, v)}`)} and ${T(`b = ${P.tex(st.b, v)}`)}${mode === "Fp" ? `, all coefficients in ${T(F.texName)}` : ""}.</p>`;
        const check = P.add(P.mul(s, st.a), P.mul(t, st.b));
        h += `<p class="note small">Check: expanding ${T("s\\,a + t\\,b")} gives ${T(P.tex(check, v))} ${P.eq(check, g) ? "✓" : "✗"}</p>`;
      }
      el.innerHTML = h;
    }

    function renderTable() {
      const { res, k, m, D } = st;
      const rows = res.rows;
      const last = Math.min(k + 1, rows.length - 1);
      let h = `<table class="euclid"><thead><tr><th>k</th><th>${T(C("cr", "r_k"))} remainder</th><th>${T(C("cq", "q_k"))} quotient</th><th>${T(C("cs", "s_k"))}</th><th>${T(C("ct", "t_k"))}</th></tr></thead><tbody>`;
      for (let i = 0; i <= last; i++) {
        const row = rows[i];
        const cls = [];
        if (k > 0 && (i === k - 1 || i === k)) cls.push("src");
        if (k > 0 && i === k + 1) cls.push("new");
        if (k === m && i === res.n) cls.push("gcd");
        if (D.isZero(row.r)) cls.push("zero");
        // q_k sits on the row of r_k, the remainder it produces
        const qRow = rows[i - 1];
        const qCell = i >= 2 && i <= k + 1 && qRow && qRow.q !== undefined ? T(C("cq", fmt(st, qRow.q))) : "";
        h += `<tr class="${cls.join(" ")}"><td class="k">${i === 0 ? "−1" : i - 1}</td><td>${T(C("cr", fmt(st, row.r)))}</td><td>${qCell}</td><td>${T(C("cs", fmt(st, row.s)))}</td><td>${T(C("ct", fmt(st, row.t)))}</td></tr>`;
      }
      h += "</tbody></table>";
      $("table").innerHTML = h;
    }

    function renderBack() {
      const el = $("tab-back");
      const { res, k, m, D } = st;
      if (k < m) {
        el.innerHTML = `<p class="muted">Back-substitution runs the algorithm in reverse, so finish it first (press <strong>End</strong> or ⏭).</p>`;
        return;
      }
      const rows = res.rows, n = res.n;
      if (n === 0) { el.innerHTML = `<p>${T("b = 0")}: the gcd is ${T("r_{-1}")} itself, ${T("r_{-1} = 1\\cdot r_{-1} + 0\\cdot r_0")}.</p>`; return; }
      if (n === 1) { el.innerHTML = `<p>The first division is already exact, so the gcd is ${T("r_0")}: ${T(`r_0 = ${C("cs", "0")}\\cdot r_{-1} + ${C("ct", "1")}\\cdot r_0`)}.</p>`; return; }
      const bs = Alg.backSubstitution(D, res);
      const R = (i) => fmtP(st, rows[i].r);
      const g = fmt(st, rows[n].r);
      let h = `<p class="note small">Start from the last division with a nonzero remainder and solve it for ${T(`r_{${n - 1}}`)}. Then repeatedly replace the remainder with the larger index using the division one step earlier, until only ${T("r_{-1}")} and ${T("r_0")} are left.</p><div class="backsub">`;
      bs.forEach(({ j, u, v }, idx) => {
        const why = idx === 0
          ? `From step ${n - 1}: ${T(`r_{${n - 1}} = r_{${n - 3}} - q_{${n - 1}} r_{${n - 2}}`)}`
          : `Substitute ${T(`r_{${j}} = r_{${j - 2}} - q_{${j}}\\,r_{${j - 1}}`)}`;
        h += `<div class="line"><div class="why">${why}</div><div>${T(`${C("cr", g)} = ${C("cs", fmtP(st, u))}\\cdot ${R(j - 1)} + ${C("ct", fmtP(st, v))}\\cdot ${R(j)}`)}</div></div>`;
      });
      h += `</div>`;
      const lastBs = bs[bs.length - 1];
      h += `<p class="note small">The final line expresses ${T(`r_{${n - 1}}`)} in terms of ${T("r_{-1}")} and ${T("r_0")}; its coefficients are exactly ${T(`s_{${n - 1}}`)} and ${T(`t_{${n - 1}}`)} from the table (${D.isZero(D.sub(lastBs.u, rows[n].s)) && D.isZero(D.sub(lastBs.v, rows[n].t)) ? "they agree ✓" : "check"}).`;
      if (mode === "int" && (st.a < 0n || st.b < 0n)) h += ` Since ${T("r_{-1} = |a|")} and ${T("r_0 = |b|")}, change the signs of the coefficients to match those of ${T("a")} and ${T("b")}.`;
      if (isPoly && !st.F.eq(st.D.P.lc(rows[n].r), st.F.one)) h += ` Finally divide by the leading coefficient to make the gcd monic.`;
      h += `</p>`;
      el.innerHTML = h;
    }

    /* ---------------- visualisations ---------------- */
    function renderVis() {
      if (mode === "int") return visRectangle();
      if (mode === "Q") return visGraph();
      return visEvalGrid();
    }

    /* Integers: tiling an r0 × r1 rectangle by squares.
     * Positions are kept as BigInts and only converted to pixels relative to the
     * current view, so zooming stays exact even for huge numbers. */
    function visRectangle() {
      $("vis-title").textContent = "Cutting squares off a rectangle";
      const el = $("vis"), cap = $("vis-caption");
      const { res, k, m } = st;
      const rows = res.rows;
      const R = rows.map((r) => r.r);
      if (R[1] === 0n || R[0] === 0n) {
        el.innerHTML = "";
        cap.textContent = "One of the numbers is 0, so there is no rectangle to cut up.";
        return;
      }
      const W = R[0], H = R[1];
      const pieces = [], rem = [{ x: 0n, y: 0n, w: W, h: H }];
      let x = 0n, y = 0n, horiz = true;
      for (let j = 1; j <= m; j++) {
        const q = rows[j].q, s = R[j];
        pieces.push({ j, q, s, x, y, horiz });
        if (horiz) { x += q * s; rem.push({ x, y, w: R[j + 1], h: s }); }
        else { y += q * s; rem.push({ x, y, w: s, h: R[j + 1] }); }
        horiz = !horiz;
      }
      const g = res.gcd;
      let focus = k === 0 ? rem[0] : rem[k - 1];
      // very long thin strips: show only the first part of the strip
      let cropped = false;
      if (k > 0 && focus.w > 6n * focus.h) { focus = { ...focus, w: 6n * focus.h }; cropped = true; }
      else if (k > 0 && focus.h > 6n * focus.w) { focus = { ...focus, h: 6n * focus.w }; cropped = true; }
      const ratio = Number((focus.w * focus.h * 10000n) / (W * H)) / 10000;
      const avail = Math.max(260, el.clientWidth || 560);
      const zoomed = ratio < 0.12 || cropped;
      const short = (n) => {
        const t = n.toString();
        return t.length <= 12 ? t : `${t[0]}.${t.slice(1, 4)}… × 10${toSup(t.length - 1)}`;
      };
      const tones = ["--c-r", "--c-q", "--c-s", "--c-t"];
      let uid = 0;

      function view(vr, maxW, maxH, opt) {
        const pad = opt.labels ? { l: 40, t: 26, r: 8, b: 8 } : { l: 4, t: 4, r: 4, b: 4 };
        const vw = Number(vr.w), vh = Number(vr.h);
        const scale = Math.min((maxW - pad.l - pad.r) / vw, maxH / vh);
        const pw = vw * scale, ph = vh * scale;
        const X = (bx) => pad.l + Number(bx - vr.x) * scale;
        const Y = (by) => pad.t + Number(by - vr.y) * scale;
        const inView = (x0, y0, x1, y1) => x1 > vr.x && x0 < vr.x + vr.w && y1 > vr.y && y0 < vr.y + vr.h;
        const id = `clip${++uid}`;
        const parts = [`<defs><clipPath id="${id}"><rect x="${pad.l}" y="${pad.t}" width="${pw}" height="${ph}"/></clipPath>
          <pattern id="hatch${uid}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" stroke-width="1.4" opacity="0.5"/></pattern></defs><g clip-path="url(#${id})">`];
        for (const pc of pieces) {
          if (pc.j > k) break;
          if (pc.q === 0n) continue;
          const col = `var(${tones[(pc.j - 1) % 4]})`;
          const current = pc.j === k;
          const fillOp = current ? 0.34 : 0.15;
          const sw = current ? 2.4 : 1.1;
          const sPx = Number(pc.s) * scale;
          const ext = pc.horiz ? [pc.x, pc.y, pc.x + pc.q * pc.s, pc.y + pc.s] : [pc.x, pc.y, pc.x + pc.s, pc.y + pc.q * pc.s];
          if (!inView(...ext)) continue;
          if (pc.q <= 120n && sPx >= 2.5) {
            for (let i = 0n; i < pc.q; i++) {
              const sx = pc.horiz ? pc.x + i * pc.s : pc.x, sy = pc.horiz ? pc.y : pc.y + i * pc.s;
              if (!inView(sx, sy, sx + pc.s, sy + pc.s)) continue;
              parts.push(`<rect x="${X(sx)}" y="${Y(sy)}" width="${sPx}" height="${sPx}" fill="${col}" fill-opacity="${fillOp}" stroke="${col}" stroke-width="${sw}"/>`);
              if (opt.labels && sPx >= 30) {
                const label = pc.s.toString().length > 8 ? "" : pc.s.toString();
                const fs = Math.min(22, sPx * 0.3, (sPx * 1.4) / Math.max(2, label.length));
                if (fs >= 9) parts.push(`<text x="${X(sx) + sPx / 2}" y="${Y(sy) + sPx / 2}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" fill="${col}" font-weight="600">${label}</text>`);
              }
            }
          } else {
            const bx = X(ext[0]), by = Y(ext[1]), bw = Number(ext[2] - ext[0]) * scale, bh = Number(ext[3] - ext[1]) * scale;
            parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${col}" fill-opacity="${fillOp}" stroke="${col}" stroke-width="${sw}"/>`);
            parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="url(#hatch${uid})" style="color:${col}"/>`);
            if (opt.labels && bw > 90 && bh > 16) parts.push(`<text x="${bx + bw / 2}" y="${by + bh / 2}" text-anchor="middle" dominant-baseline="central" font-size="13" fill="${col}" font-weight="600">${pc.q} squares of side ${pc.s}</text>`);
          }
        }
        // what is still left to cut
        if (k < m) {
          const r = rem[k];
          if (r.w > 0n && r.h > 0n && inView(r.x, r.y, r.x + r.w, r.y + r.h)) {
            const rw = Number(r.w) * scale, rh = Number(r.h) * scale;
            parts.push(`<rect x="${X(r.x)}" y="${Y(r.y)}" width="${rw}" height="${rh}" fill="var(--accent-soft)" stroke="var(--accent)" stroke-dasharray="6 5" stroke-width="1.6"/>`);
            if (opt.labels && rw > 74 && rh > 22) parts.push(`<text x="${X(r.x) + rw / 2}" y="${Y(r.y) + rh / 2}" text-anchor="middle" dominant-baseline="central" font-size="13" fill="var(--accent)">${r.w > r.h ? r.w : r.h} × ${r.w > r.h ? r.h : r.w} left</text>`);
          }
        }
        // gcd grid at the end
        if (k === m && g > 0n) {
          const gPx = Number(g) * scale;
          if (gPx >= 5 && vr.w / g <= 400n && vr.h / g <= 400n) {
            let d = "";
            for (let gx = vr.x - (vr.x % g) + g; gx < vr.x + vr.w; gx += g) d += `M${X(gx)} ${Y(vr.y)}V${Y(vr.y + vr.h)}`;
            for (let gy = vr.y - (vr.y % g) + g; gy < vr.y + vr.h; gy += g) d += `M${X(vr.x)} ${Y(gy)}H${X(vr.x + vr.w)}`;
            parts.push(`<path d="${d}" stroke="var(--c-s)" stroke-width="0.9" opacity="0.6" fill="none"/>`);
          }
        }
        parts.push(`</g>`);
        if (opt.focus) {
          const f = opt.focus;
          const fx = Math.max(X(f.x), pad.l), fy = Math.max(Y(f.y), pad.t);
          const fw = Math.max(4, Number(f.w) * scale), fh = Math.max(4, Number(f.h) * scale);
          parts.push(`<rect x="${fx - 2}" y="${fy - 2}" width="${fw + 4}" height="${fh + 4}" fill="none" stroke="var(--c-hi)" stroke-width="2" rx="2"/>`);
        }
        parts.push(`<rect x="${pad.l}" y="${pad.t}" width="${pw}" height="${ph}" fill="none" stroke="var(--ink)" stroke-width="${opt.labels ? 2 : 1.2}"/>`);
        if (opt.labels) {
          parts.push(`<text x="${pad.l + pw / 2}" y="${pad.t - 9}" text-anchor="middle" font-size="13" fill="var(--ink-soft)">${opt.top}</text>`);
          parts.push(`<text x="${pad.l - 9}" y="${pad.t + ph / 2}" text-anchor="middle" font-size="13" fill="var(--ink-soft)" transform="rotate(-90 ${pad.l - 9} ${pad.t + ph / 2})">${opt.left}</text>`);
        }
        const sw = pw + pad.l + pad.r, sh = ph + pad.t + pad.b;
        return `<svg viewBox="0 0 ${sw} ${sh}" style="max-width:${sw}px" role="img" aria-label="${opt.aria}">${parts.join("")}</svg>`;
      }

      let html = "";
      if (zoomed) {
        html += `<div class="small muted" style="font-family:var(--sans);font-size:12.5px;margin-bottom:4px">Whole rectangle (red box: the part being cut now)</div>`;
        html += view(rem[0], avail, 120, { focus, aria: "Overview of the whole rectangle" });
        html += `<div class="small muted" style="font-family:var(--sans);font-size:12.5px;margin:12px 0 4px">Zoomed in</div>`;
        const lbl = (v, full) => short(v) + (cropped && v !== full ? " (first part)" : "");
        const orig = k === 0 ? rem[0] : rem[k - 1];
        html += view(focus, avail, 340, { labels: true, top: lbl(focus.w, orig.w), left: lbl(focus.h, orig.h), aria: `Zoomed view of a ${focus.w} by ${focus.h} rectangle` });
      } else {
        html += view(rem[0], avail, 400, { labels: true, top: `r₋₁ = ${short(W)}`, left: `r₀ = ${short(H)}`, aria: `Rectangle of size ${W} by ${H} cut into squares` });
      }
      el.innerHTML = html;

      if (k === 0) cap.innerHTML = `Start with an ${T("r_{-1}\\times r_0")} rectangle. Step ${T("k")} cuts off ${T("q_k")} squares of side ${T("r_{k-1}")}, as many as fit; the strip that is left over is ${T("r_k")} wide.`;
      else if (k < m) cap.innerHTML = `Step ${k}: ${T(`q_{${k}} = ${rows[k].q}`)} square${rows[k].q === 1n ? "" : "s"} of side ${T(`r_{${k - 1}} = ${R[k]}`)} fit along the side of length ${T(`r_{${k - 2}} = ${R[k - 1]}`)}, leaving a strip of width ${T(`r_{${k}} = ${R[k + 1]}`)} (dashed).`;
      else cap.innerHTML = `The last squares fit exactly. Their side ${T(`${g}`)} divides the side of every larger square, so ${T(`${g}\\times${g}`)} squares (green grid) tile the whole rectangle. So ${T(`${g}`)} divides both ${T("a")} and ${T("b")}, and it is the greatest such number.`;
      if (W / H > 12n || H / W > 12n) cap.innerHTML += ` <span class="muted">The rectangle is very long and thin.</span>`;
    }

    /* Q[X]: real graphs — every remainder vanishes at the common roots */
    function visGraph() {
      $("vis-title").textContent = "Common roots survive every step";
      const el = $("vis"), cap = $("vis-caption");
      const { res, k, m } = st;
      const P = st.D.P;
      const toF = (p) => p.map((c) => Number(c.n) / Number(c.d));
      const aF = toF(st.a), bF = toF(st.b), gF = toF(res.gcd);
      const realRoots = (p) => rootsReal(p);
      const ra = realRoots(aF), rb = realRoots(bF), rg = realRoots(gF);
      const all = [...ra, ...rb];
      let lo = all.length ? Math.min(...all) : -2, hi = all.length ? Math.max(...all) : 2;
      const span = Math.max(hi - lo, 3);
      lo -= span * 0.18 + 0.5; hi += span * 0.18 + 0.5;
      lo = Math.max(lo, -60); hi = Math.min(hi, 60);

      // newest remainder visible at this step
      const idx = Math.min(k + 1, res.rows.length - 1);
      let newest = idx;
      while (newest > 1 && P.isZero(res.rows[newest].r)) newest--;
      const curve = k === m ? gF : toF(res.rows[newest].r);
      const Wd = 560, Hd = 300, padL = 10, padR = 10, padT = 14, padB = 30;
      const xs = (x) => padL + ((x - lo) / (hi - lo)) * (Wd - padL - padR);
      const yc = (Hd - padB + padT) / 2, amp = (Hd - padB - padT) / 2 - 6;
      const N = 500;
      function path(coeffs) {
        if (!coeffs.length) return "";
        const vals = [];
        let maxAbs = 0;
        for (let i = 0; i <= N; i++) {
          const x = lo + ((hi - lo) * i) / N;
          let v = 0;
          for (let e = coeffs.length - 1; e >= 0; e--) v = v * x + coeffs[e];
          vals.push([x, v]);
          if (isFinite(v)) maxAbs = Math.max(maxAbs, Math.abs(v));
        }
        if (!maxAbs) maxAbs = 1;
        return vals.map(([x, v], i) => {
          const u = v / maxAbs;
          const yy = Math.asinh(12 * u) / Math.asinh(12);
          return `${i ? "L" : "M"}${xs(x).toFixed(2)} ${(yc - yy * amp).toFixed(2)}`;
        }).join("");
      }
      const parts = [];
      parts.push(`<line x1="${padL}" x2="${Wd - padR}" y1="${yc}" y2="${yc}" stroke="var(--axis)" stroke-width="1"/>`);
      // ticks
      const step = niceStep((hi - lo) / 8);
      for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) {
        const tx = xs(t);
        parts.push(`<line x1="${tx}" x2="${tx}" y1="${yc - 3}" y2="${yc + 3}" stroke="var(--axis)"/>`);
        parts.push(`<text x="${tx}" y="${Hd - 8}" text-anchor="middle" font-size="11" fill="var(--ink-soft)">${+t.toFixed(6)}</text>`);
      }
      // common roots
      for (const r of rg) parts.push(`<line x1="${xs(r)}" x2="${xs(r)}" y1="${padT}" y2="${Hd - padB}" stroke="var(--c-s)" stroke-dasharray="4 4" stroke-width="1.5"/>`);
      parts.push(`<path d="${path(aF)}" fill="none" stroke="var(--c-a)" stroke-width="1.6" opacity="0.45"/>`);
      parts.push(`<path d="${path(bF)}" fill="none" stroke="var(--c-b)" stroke-width="1.6" opacity="0.45"/>`);
      const curveConst = curve.length <= 1;
      if (k > 0 && !curveConst) parts.push(`<path d="${path(curve)}" fill="none" stroke="${k === m ? "var(--c-s)" : "var(--c-r)"}" stroke-width="2.8"/>`);
      const near = (r, list) => list.some((x) => Math.abs(x - r) < 1e-4 * Math.max(1, Math.abs(r)));
      for (const r of ra) if (!near(r, rg)) parts.push(`<circle cx="${xs(r)}" cy="${yc}" r="4.5" fill="var(--card-solid)" stroke="var(--c-a)" stroke-width="2"/>`);
      for (const r of rb) if (!near(r, rg)) parts.push(`<circle cx="${xs(r)}" cy="${yc}" r="4.5" fill="var(--card-solid)" stroke="var(--c-b)" stroke-width="2"/>`);
      for (const r of rg) parts.push(`<circle cx="${xs(r)}" cy="${yc}" r="5.5" fill="var(--c-s)"/>`);
      el.innerHTML = `<svg viewBox="0 0 ${Wd} ${Hd}" role="img" aria-label="Graphs of a, b and the current remainder">${parts.join("")}</svg>
        <div class="legend"><span><i style="background:var(--c-a)"></i>a</span><span><i style="background:var(--c-b)"></i>b</span>${k > 0 ? (curveConst ? `<span>${k === m ? "gcd" : `newest remainder r<sub>${newest - 1}</sub>`} is a nonzero constant (no roots)</span>` : k === m ? '<span><i style="background:var(--c-s)"></i>gcd</span>' : `<span><i style="background:var(--c-r)"></i>newest remainder r<sub>${newest - 1}</sub></span>`) : ""}<span><i class="dot" style="background:var(--c-s)"></i>common real root</span></div>`;
      const rgTxt = rg.length ? `Here the common real root${rg.length > 1 ? "s are" : " is"} ${T(rg.map(fmtNum).join(",\\ "))}.` : "Here a and b have no common real root.";
      cap.innerHTML = `Because ${T("r_k = s_k a + t_k b")}, every remainder vanishes wherever ${T("a")} and ${T("b")} both do, so the common roots survive every step and are exactly the roots of the gcd. ${rgTxt} <span class="muted">Each curve is rescaled and vertically compressed to fit; the zeros are unaffected.</span>`;
    }

    /* F_p[X]: value table — common zeros are zeros of every remainder */
    function visEvalGrid() {
      const p = st.F.p;
      const el = $("vis"), cap = $("vis-caption");
      const { res, k, m } = st;
      const P = st.D.P;
      $("vis-title").textContent = `Values at every element of 𝔽${toSub(p)}`;
      const visible = [];
      visible.push({ name: "a", poly: st.a, cls: "ca" });
      visible.push({ name: "b", poly: st.b, cls: "cb" });
      const lastRow = Math.min(k + 1, res.rows.length - 1);
      for (let i = 2; i <= lastRow; i++) if (!P.isZero(res.rows[i].r)) visible.push({ name: `r<sub>${i - 1}</sub>`, poly: res.rows[i].r, cls: "cr", i });
      if (k === m) visible.push({ name: "gcd", poly: res.gcd, cls: "cs" });
      if (p > 31) {
        let txt = "";
        if (p <= 20000) {
          const common = [];
          for (let x = 0; x < p; x++) if (P.evalAt(st.a, x) === 0 && P.evalAt(st.b, x) === 0) common.push(x);
          txt = common.length ? `The common roots of ${T("a")} and ${T("b")} in ${T(st.F.texName)} are ${T(common.slice(0, 40).join(",\\ ") + (common.length > 40 ? ",\\dots" : ""))}.` : `${T("a")} and ${T("b")} have no common root in ${T(st.F.texName)}.`;
        }
        el.innerHTML = `<p class="note">The full table of values is shown for ${T("p \\le 31")}.</p>`;
        cap.innerHTML = txt + ` Every remainder ${T("r_k = s_k a + t_k b")} vanishes at the common roots, and so does the gcd.`;
        return;
      }
      const common = new Set();
      for (let x = 0; x < p; x++) if (P.evalAt(st.a, x) === 0 && P.evalAt(st.b, x) === 0) common.add(x);
      let h = `<div class="eval-wrap"><table class="evalgrid"><thead><tr><th class="rowh">${st.v} =</th>`;
      for (let x = 0; x < p; x++) h += `<th>${x}</th>`;
      h += `</tr></thead><tbody>`;
      for (const row of visible) {
        h += `<tr${row.i !== undefined && row.i !== lastRow && k !== m ? ' class="dim"' : ""}><th class="rowh ${row.cls}">${row.name}(${st.v})</th>`;
        for (let x = 0; x < p; x++) {
          const val = P.evalAt(row.poly, x);
          h += `<td class="${val === 0 ? "z" : ""}${common.has(x) ? " common" : ""}">${val}</td>`;
        }
        h += `</tr>`;
      }
      h += `</tbody></table></div>`;
      el.innerHTML = h;
      const list = [...common];
      cap.innerHTML = (list.length
        ? `Outlined columns: the common roots ${T(list.join(",\\ "))} of ${T("a")} and ${T("b")}. Since ${T("r_k = s_k a + t_k b")}, each remainder is ${T("0")} there as well, and so is the gcd.`
        : `${T("a")} and ${T("b")} have no common root in ${T(st.F.texName)}. They can still share a factor of degree ${T("\\ge 2")} without roots, and that factor would show up in the gcd.`) +
        ` <span class="muted">Shaded cells are zeros.</span>`;
    }

    function renderDegrees() {
      const el = $("degs");
      const { res, k } = st;
      const P = st.D.P;
      const rows = res.rows;
      const n = rows.length;
      const maxDeg = Math.max(1, ...rows.map((r) => P.deg(r.r)));
      const Wd = 560, Hd = 170, padB = 26, padT = 18, padL = 8;
      const bw = Math.min(56, (Wd - padL * 2) / n);
      const gap = bw * 0.22;
      const yS = (d) => Hd - padB - (d / maxDeg) * (Hd - padB - padT);
      const parts = [];
      parts.push(`<line x1="0" x2="${Wd}" y1="${Hd - padB}" y2="${Hd - padB}" stroke="var(--axis)"/>`);
      for (let i = 0; i < n; i++) {
        const d = P.deg(rows[i].r);
        const x = padL + i * bw + gap / 2, w = bw - gap;
        const shown = i <= k + 1;
        const op = shown ? 1 : 0.15;
        const isNew = k > 0 && i === k + 1;
        const fill = isNew ? "var(--c-hi)" : "var(--c-r)";
        if (d >= 0) {
          parts.push(`<rect x="${x}" y="${yS(d)}" width="${w}" height="${Math.max(1.5, Hd - padB - yS(d))}" rx="3" fill="${fill}" fill-opacity="${shown ? 0.75 : 0.15}"/>`);
          if (shown) parts.push(`<text x="${x + w / 2}" y="${yS(d) - 5}" text-anchor="middle" font-size="12" fill="var(--ink)" opacity="${op}">${d}</text>`);
        } else if (shown) {
          parts.push(`<text x="${x + w / 2}" y="${Hd - padB - 6}" text-anchor="middle" font-size="12" fill="var(--ink-soft)">−∞</text>`);
        }
        parts.push(`<text x="${x + w / 2}" y="${Hd - 8}" text-anchor="middle" font-size="12" fill="var(--ink-soft)" opacity="${shown ? 1 : 0.35}">r${toSub(i - 1)}</text>`);
      }
      el.innerHTML = `<svg viewBox="0 0 ${Wd} ${Hd}" role="img" aria-label="Degrees of the remainders">${parts.join("")}</svg>`;
    }

    /* re-render on resize (the rectangle depends on width) and theme change */
    if (window.ResizeObserver) {
      let lastW = 0;
      new ResizeObserver(UI.debounce(() => {
        const w = $("vis").clientWidth;
        if (w !== lastW) { lastW = w; if (st.res) renderVis(); }
      }, 80)).observe($("vis"));
    }

    /* initial state: hash, else defaults */
    const h = UI.readHash();
    const d = cfg.defaults;
    inA.value = h.a ?? d.a;
    inB.value = h.b ?? d.b;
    if (inP) inP.value = h.p ?? d.p;
    run();
    if (h.step) stepper.go(Number(h.step) || 0);
  };

  /* ------------------------------------------------------------------ */
  /* numerics                                                            */
  /* ------------------------------------------------------------------ */
  const SUBS = "₀₁₂₃₄₅₆₇₈₉";
  /* rough visible length of a TeX string, for deciding when to break lines */
  function texLen(s) {
    return s.replace(/\\tfrac\{([^}]*)\}\{([^}]*)\}/g, "$1/$2").replace(/\^\{([^}]*)\}/g, "$1").replace(/\\[a-zA-Z]+/g, "").replace(/[{}\s]/g, "").length;
  }
  function toSup(n) { return String(n).split("").map((ch) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+ch] ?? ch).join(""); }
  function toSub(n) { return String(n).split("").map((ch) => (ch === "-" ? "₋" : SUBS[+ch] ?? ch)).join(""); }
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  }
  function fmtNum(x) {
    const r = Math.round(x);
    if (Math.abs(x - r) < 1e-7) return String(r);
    for (const d of [2, 3, 4, 5, 6, 8, 10]) {
      const n = Math.round(x * d);
      if (Math.abs(x * d - n) < 1e-7) return `${n < 0 ? "-" : ""}\\tfrac{${Math.abs(n)}}{${d}}`;
    }
    return x.toFixed(4).replace(/0+$/, "");
  }
  /* Real roots of a real polynomial (coefficients low → high) via Durand–Kerner. */
  function rootsReal(c) {
    c = c.slice();
    while (c.length && c[c.length - 1] === 0) c.pop();
    if (c.some((x) => !isFinite(x))) return [];
    const n = c.length - 1;
    if (n < 1 || n > 60) return [];
    const lead = c[n];
    const a = c.map((x) => x / lead);
    const R = 1 + Math.max(...a.slice(0, n).map(Math.abs));
    let z = [];
    for (let k = 0; k < n; k++) {
      const ang = (2 * Math.PI * k) / n + 0.4;
      z.push([R * 0.9 * Math.cos(ang), R * 0.9 * Math.sin(ang)]);
    }
    const mul = (u, v) => [u[0] * v[0] - u[1] * v[1], u[0] * v[1] + u[1] * v[0]];
    const div = (u, v) => { const d = v[0] * v[0] + v[1] * v[1] || 1e-300; return [(u[0] * v[0] + u[1] * v[1]) / d, (u[1] * v[0] - u[0] * v[1]) / d]; };
    const ev = (x) => { let r = [1, 0]; for (let e = n - 1; e >= 0; e--) r = [r[0] * x[0] - r[1] * x[1] + a[e], r[0] * x[1] + r[1] * x[0]]; return r; };
    for (let it = 0; it < 800; it++) {
      let delta = 0;
      for (let k = 0; k < n; k++) {
        let den = [1, 0];
        for (let j = 0; j < n; j++) if (j !== k) den = mul(den, [z[k][0] - z[j][0], z[k][1] - z[j][1]]);
        const corr = div(ev(z[k]), den);
        z[k] = [z[k][0] - corr[0], z[k][1] - corr[1]];
        delta = Math.max(delta, Math.abs(corr[0]) + Math.abs(corr[1]));
      }
      if (delta < 1e-14) break;
    }
    const out = [];
    for (const [re, im] of z) {
      if (Math.abs(im) < 2e-4 * Math.max(1, Math.abs(re))) {
        if (!out.some((x) => Math.abs(x - re) < 1e-3 * Math.max(1, Math.abs(re)))) out.push(re);
      }
    }
    // snap to nearby simple rationals
    return out.map((x) => {
      for (const d of [1, 2, 3, 4, 5, 6, 8, 10]) {
        const n = Math.round(x * d);
        if (Math.abs(x * d - n) < 1e-4) return n / d;
      }
      return x;
    }).sort((u, v) => u - v);
  }
})();
