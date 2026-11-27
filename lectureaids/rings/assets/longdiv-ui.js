/* Polynomial long division over Q or F_p, step by step. */
(function () {
  "use strict";
  const { tex: T, c: C } = UI;
  const PRIMES = [2, 3, 5, 7, 11, 13];
  const EXAMPLES = [
    { label: "ℚ: (X³ − 2X² − 4) ÷ (X − 3)", field: "Q", f: "X^3 - 2X^2 - 4", g: "X - 3" },
    { label: "ℚ: quadratic divisor", field: "Q", f: "2X^4 + 3X^3 - X + 5", g: "X^2 + X + 1" },
    { label: "ℚ: fractions appear", field: "Q", f: "X^4 + 1", g: "2X^2 + 3" },
    { label: "ℚ: exact division", field: "Q", f: "X^5 - 1", g: "X - 1" },
    { label: "𝔽₅: needs an inverse", field: "5", f: "X^4 + 3X^3 + 2X + 1", g: "3X^2 + 2" },
    { label: "𝔽₇: linear divisor", field: "7", f: "4X^3 + 2X + 5", g: "3X + 1" },
    { label: "𝔽₂", field: "2", f: "X^5 + X + 1", g: "X^2 + X + 1" },
    { label: "𝔽₁₁", field: "11", f: "X^6 + 5X^4 + 2", g: "2X^3 + 6X + 1" },
  ];

  window.LongDivisionApp = function () {
    const app = document.getElementById("app");
    app.innerHTML = `
      <section class="card">
        <div class="chips" style="margin-top:0" id="fields"><span class="label">Coefficients in</span></div>
        <form class="inputs" id="form" autocomplete="off" style="margin-top:14px">
          <div class="field"><label for="in-f">f (dividend)</label><input id="in-f" spellcheck="false"></div>
          <div class="field"><label for="in-g">g (divisor)</label><input id="in-g" spellcheck="false"></div>
          <button class="btn" type="submit">Divide</button>
        </form>
        <div class="hint">Polynomials like <code>X^4 + 3X^3 - 2</code>, <code>1/2 X^2 + X</code> or <code>(X-1)(X+2)</code>. Over 𝔽<sub>p</sub> the coefficients are reduced mod p.</div>
        <div class="chips" id="examples"><span class="label">Examples:</span></div>
        <div class="error" id="err" role="alert"></div>
      </section>
      <div class="card" style="margin-top:16px;padding:10px 14px"><div id="stepper"></div></div>
      <div class="grid-main ld-grid" style="margin-top:16px">
        <div class="stack">
          <section class="card" id="card-step" aria-live="polite"><h3>This step</h3><div id="step"></div></section>
          <section class="card result" id="card-result"><h3>Result</h3><div id="result"></div></section>
        </div>
        <div class="stack">
          <section class="card" id="card-tableau"><h3>Long division</h3><div class="table-wrap" id="tableau"></div>
            <p class="caption">Terms of the same degree are written in the same column; gaps are left for missing powers of ${T("X")}.</p></section>
          <section class="card" id="lookup-card" hidden>
            <div class="tabs" role="tablist" id="op-tabs">
              <button class="tab" role="tab" data-op="mul">Multiplication table</button>
              <button class="tab" role="tab" data-op="add">Addition table</button>
            </div>
            <div class="table-wrap" id="lookup"></div>
            <div class="caption" id="lookup-caption"></div>
          </section>
        </div>
      </div>`;

    const $ = (id) => document.getElementById(id);
    const inF = $("in-f"), inG = $("in-g");
    const st = { field: "Q", F: null, P: null, v: "X", f: null, g: null, res: null, steps: [], k: 0, op: "mul", opManual: false, pick: null };

    /* field chips */
    const fieldBox = $("fields");
    [["Q", "ℚ"], ...PRIMES.map((p) => [String(p), `𝔽${sub(p)}`])].forEach(([id, label]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.dataset.field = id;
      b.textContent = label;
      b.addEventListener("click", () => { st.field = id; run(); });
      fieldBox.appendChild(b);
    });
    EXAMPLES.forEach((ex) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = ex.label;
      b.addEventListener("click", () => { st.field = ex.field; inF.value = ex.f; inG.value = ex.g; run(); });
      $("examples").appendChild(b);
    });
    app.querySelectorAll("#op-tabs .tab").forEach((t) => t.addEventListener("click", () => { st.op = t.dataset.op; st.opManual = true; renderLookup(); }));
    $("form").addEventListener("submit", (e) => { e.preventDefault(); run(); });

    const stepper = UI.Stepper($("stepper"), (k) => {
      st.k = k;
      if (!st.opManual) st.op = st.steps[k] && st.steps[k].kind === "subtract" ? "add" : "mul";
      st.pick = null;
      render();
      if (st.hash) UI.writeHash(Object.assign({}, st.hash, k ? { step: k } : {}));
    });

    function run() {
      $("err").textContent = "";
      [inF, inG].forEach((x) => x.removeAttribute("aria-invalid"));
      const F = st.field === "Q" ? Alg.QQ : Alg.makeFp(Number(st.field));
      let f, g;
      try { f = Alg.parsePoly(inF.value, F); } catch (e) { inF.setAttribute("aria-invalid", "true"); $("err").textContent = "f: " + e.message; return; }
      try { g = Alg.parsePoly(inG.value, F); } catch (e) { inG.setAttribute("aria-invalid", "true"); $("err").textContent = "g: " + e.message; return; }
      const P = Alg.Poly(F);
      if (P.isZero(g.poly)) {
        inG.setAttribute("aria-invalid", "true");
        $("err").textContent = st.field === "Q" ? "The divisor g must not be 0." : `The divisor g is 0 in 𝔽${sub(st.field)}: every coefficient is a multiple of ${st.field}.`;
        return;
      }
      const vf = /[a-zA-Z]/.test(inF.value) ? f.variable : null, vg = /[a-zA-Z]/.test(inG.value) ? g.variable : null;
      if (vf && vg && vf !== vg) { $("err").textContent = `Use the same variable in f and g (found ${vf} and ${vg}).`; return; }
      Object.assign(st, { F, P, v: vf || vg || "X", f: f.poly, g: g.poly });
      st.res = P.divmod(st.f, st.g);
      st.steps = [{ kind: "setup" }];
      st.res.steps.forEach((_, i) => st.steps.push({ kind: "divide", i }, { kind: "multiply", i }, { kind: "subtract", i }));
      st.steps.push({ kind: "done" });
      st.opManual = false;
      st.hash = { field: st.field, f: inF.value, g: inG.value };
      app.querySelectorAll("#fields .chip").forEach((c) => c.classList.toggle("active", c.dataset.field === st.field));
      app.querySelectorAll("#examples .chip").forEach((c, i) => {
        const ex = EXAMPLES[i];
        c.classList.toggle("active", ex.field === st.field && ex.f === inF.value && ex.g === inG.value);
      });
      $("lookup-card").hidden = st.field === "Q";
      stepper.reset(st.steps.length - 1);
    }

    /* ---------------- helpers ---------------- */
    const isFp = () => st.field !== "Q";
    const p = () => Number(st.field);
    const tx = (a) => st.P.tex(a, st.v);
    const txp = (a) => st.P.texParen(a, st.v);
    const deg = (a) => st.P.deg(a);
    const degTex = (a) => (deg(a) < 0 ? "-\\infty" : String(deg(a)));
    function mono(c, e) {
      // TeX of the single term c x^e, sign included
      return tx(st.P.monomial(c, e));
    }
    /* signed term for a tableau cell */
    function cellTerm(c, e, first) {
      const F = st.F, v = st.v;
      const neg = F.isNeg(c);
      const abs = neg ? F.neg(c) : c;
      const one = F.eq(abs, F.one);
      const xp = e === 0 ? "" : e === 1 ? v : `${v}^{${e}}`;
      const body = e === 0 ? F.texAbs(abs) : (one ? "" : F.texAbs(abs)) + xp;
      if (first) return (neg ? "-" : "") + body;
      return (neg ? "-\\," : "+\\,") + body;
    }
    /* current remainder before iteration i */
    const before = (i) => st.res.steps[i].before;

    /* ---------------- render ---------------- */
    function render() {
      renderTableau();
      renderStep();
      renderResult();
      if (isFp()) renderLookup();
    }

    function renderTableau() {
      const { f, g, res, steps, k } = st;
      const s = steps[k];
      const D = Math.max(deg(f), 0);
      const cols = [];
      for (let e = D; e >= 0; e--) cols.push(e);
      // how much of iteration i is visible
      const vis = (i) => {
        if (s.kind === "done") return 3;
        if (s.kind === "setup") return 0;
        if (i < s.i) return 3;
        if (i > s.i) return 0;
        return { divide: 1, multiply: 2, subtract: 3 }[s.kind];
      };
      const n = res.steps.length;
      const cur = s.kind === "setup" || s.kind === "done" ? -1 : s.i;
      // quotient row
      const qTerms = new Map();
      for (let i = 0; i < n; i++) if (vis(i) >= 1) { const t = res.steps[i].term; qTerms.set(deg(t), { c: t[deg(t)], i }); }
      let h = `<table class="ld-table"><tbody>`;
      const rowHTML = (lead, op, cells, label, cls = "") => `<tr class="${cls}"><td class="ld-g">${lead}</td><td class="ld-op">${op}</td>${cells}<td class="ld-label">${label}</td></tr>`;
      // quotient
      let firstSeen = false;
      let qc = "";
      for (const e of cols) {
        const t = qTerms.get(e);
        if (!t) { qc += `<td class="ld-c"></td>`; continue; }
        const isNew = t.i === cur && s.kind === "divide";
        const hl = t.i === cur && (s.kind === "divide" || s.kind === "multiply");
        qc += `<td class="ld-c cq${hl ? " ld-hl" : ""}${isNew ? " ld-new" : ""}">${T(cellTerm(t.c, e, !firstSeen))}</td>`;
        firstSeen = true;
      }
      h += rowHTML("", "", qc, qTerms.size ? T("q") : "", "ld-q");
      // dividend
      const polyCells = (a, opts = {}) => {
        let out = "", first = true;
        for (const e of cols) {
          const c = a[e];
          const cls = ["ld-c"];
          if (opts.top) cls.push("ld-top");
          if (opts.under) cls.push("ld-under");
          if (opts.hlLead && e === deg(a)) cls.push("ld-hl");
          if (opts.hlAll && c !== undefined && !st.F.isZero(c)) cls.push("ld-hl2");
          if (opts.newRow) cls.push("ld-new");
          if (c === undefined || st.F.isZero(c)) {
            if (opts.zeroAt === e) out += `<td class="${cls.join(" ")} ld-faint">${T("0")}</td>`;
            else if (opts.showZero && e === 0 && st.P.isZero(a)) out += `<td class="${cls.join(" ")}">${T("0")}</td>`;
            else out += `<td class="${cls.join(" ")}"></td>`;
            continue;
          }
          out += `<td class="${cls.join(" ")}">${T(cellTerm(c, e, first))}</td>`;
          first = false;
        }
        return out;
      };
      const gLead = s.kind === "divide";
      const gTex = T(tx(g).replace(/^/, ""));
      h += rowHTML(`<span class="${gLead ? "ld-hl-text" : ""}">${gTex}</span>`, "", polyCells(f, { top: true, hlLead: s.kind === "divide" && cur === 0, showZero: true }), T("f"), "ld-f");
      for (let i = 0; i < n; i++) {
        const v = vis(i);
        const stp = res.steps[i];
        if (v >= 2) {
          const hl = i === cur;
          h += rowHTML("", T("-"), polyCells(stp.sub, { under: true, hlAll: hl && (s.kind === "multiply" || s.kind === "subtract"), newRow: hl && s.kind === "multiply" }),
            `${T(`${C("cq", mono(stp.term[deg(stp.term)], deg(stp.term)))}\\cdot g`)}`, "ld-sub");
        }
        if (v >= 3) {
          const last = i === n - 1;
          const hl = i === cur && s.kind === "subtract";
          const isRem = last || (i === cur);
          h += rowHTML("", "", polyCells(stp.after, {
            zeroAt: deg(stp.before),
            showZero: true,
            newRow: hl,
            hlLead: (cur === i + 1 && s.kind === "divide"),
            hlAll: (s.kind === "done" && last),
          }), last && (s.kind === "done" || (i === cur && deg(stp.after) < deg(g))) ? T(C("chi", "r")) : isRem ? T(`R_{${i + 1}}`) : T(`R_{${i + 1}}`), "ld-r");
        }
      }
      h += `</tbody></table>`;
      $("tableau").innerHTML = h;
    }

    function renderStep() {
      const { res, steps, k, g, F } = st;
      const s = steps[k];
      const el = $("step");
      const n = res.steps.length;
      const dg = deg(g);
      let h = "";
      if (s.kind === "setup") {
        h += `<span class="pill">Setup</span>`;
        h += T(`f = ${tx(st.f)}, \\qquad g = ${tx(g)}`, true);
        h += `<p class="step-text">We look for a quotient ${T("q")} and a remainder ${T("r")} with ${T("f = q\\,g + r")} and ${T("\\deg r < \\deg g = " + dg)}.</p>`;
        h += `<p class="step-text">Write ${T("f")} with its terms in decreasing degree, leaving gaps for missing powers. Then repeat three moves until the degree of what is left is less than ${T(String(dg))}:</p>`;
        h += `<ol class="step-text small" style="margin:6px 0;padding-left:1.3em"><li><strong>Divide</strong> the leading term of what is left by the leading term of ${T("g")}.</li><li><strong>Multiply</strong> ${T("g")} by that new quotient term.</li><li><strong>Subtract</strong> the product.</li></ol>`;
        if (n === 0) h += `<p class="step-text">Here ${T(`\\deg f = ${degTex(st.f)} < ${dg} = \\deg g`)} already, so there is nothing to do: ${T("q = 0")} and ${T("r = f")}.</p>`;
        else h += `<p class="step-text muted">Press <strong>→</strong> to start.</p>`;
        if (isFp()) h += `<p class="note small">We are working in ${T(F.texName)}: every coefficient is one of ${T(`0, 1, \\dots, ${p() - 1}`)}, and all arithmetic is mod ${T(String(p()))}.</p>`;
        el.innerHTML = h;
        return;
      }
      if (s.kind === "done") {
        h += `<span class="pill done">Finished</span>`;
        const r = res.r;
        h += `<p class="step-text">What is left, ${T(`r = ${tx(r)}`)}, has degree ${T(degTex(r))} ${T("<")} ${T(String(dg))} ${T("= \\deg g")}, so we stop.</p>`;
        h += `<p class="step-text">The quotient is the sum of the terms written above the line, and the remainder is the last line.</p>`;
        el.innerHTML = h;
        return;
      }
      const i = s.i, stp = res.steps[i];
      const R = stp.before, d = deg(R), a = R[d], b = st.P.lc(g), e = d - dg;
      const c = stp.term[e];
      const Rname = i === 0 ? "f" : `R_{${i}}`;
      h += `<span class="pill">Round ${i + 1} of ${n} · ${s.kind}</span>`;
      if (s.kind === "divide") {
        h += `<p class="step-text">The leading term of ${T(Rname)} is ${T(mono(a, d))}; the leading term of ${T("g")} is ${T(mono(b, dg))}. Divide one by the other:</p>`;
        h += T(`\\frac{${mono(a, d)}}{${mono(b, dg)}} = ${C("cq", mono(c, e))}`, true);
        if (isFp()) {
          const bi = F.inv(b);
          if (b === 1) h += `<p class="step-text small">The leading coefficient of ${T("g")} is ${T("1")}, so dividing by it changes nothing: ${T(`${a}/1 = ${a}`)}.</p>`;
          else {
            h += `<p class="step-text small">In ${T(F.texName)}, dividing by ${T(String(b))} means multiplying by its inverse. In row ${T(String(b))} of the multiplication table, the ${T("1")} is in column ${T(String(bi))}, so ${T(`${b}^{-1} = ${bi}`)} (check: ${T(`${b}\\cdot ${bi} = ${b * bi} \\equiv 1`)}).</p>`;
            h += `<p class="step-text small">Then ${T(`\\tfrac{${a}}{${b}} = ${a}\\cdot ${bi} = ${a * bi}${a * bi >= p() ? ` \\equiv ${c}` : ""} \\pmod{${p()}}`)}.</p>`;
          }
        } else if (!F.eq(b, F.one)) {
          h += `<p class="step-text small">Coefficients: ${T(`${F.tex(a)} \\div ${F.tex(b).replace(/^-/, "(-") + (F.isNeg(b) ? ")" : "")} = ${F.tex(c)}`)}; powers: ${T(`${st.v}^{${d}} / ${st.v}^{${dg}} = ${st.v}^{${e}}`)}.</p>`;
        }
        h += `<p class="step-text">Write ${T(C("cq", mono(c, e)))} in the quotient, above the ${T(e === 0 ? "constant" : e === 1 ? st.v : `${st.v}^{${e}}`)} column.</p>`;
      } else if (s.kind === "multiply") {
        h += `<p class="step-text">Multiply all of ${T("g")} by the new quotient term:</p>`;
        h += T(`${C("cq", mono(c, e))}\\cdot ${txp(g)} = ${tx(stp.sub)}`, true);
        if (isFp()) {
          const parts = [];
          for (let k2 = g.length - 1; k2 >= 0; k2--) {
            if (F.isZero(g[k2])) continue;
            const prod = c * g[k2];
            parts.push(T(`${c}\\cdot ${g[k2]} = ${prod}${prod >= p() ? ` \\equiv ${prod % p()}` : ""}`));
          }
          h += `<p class="step-text small">Coefficient by coefficient, mod ${T(String(p()))} (highlighted in the multiplication table): ${parts.join(", ")}.</p>`;
        }
        h += `<p class="step-text">Write the product under ${T(Rname)}, each term in the column of its degree.</p>`;
      } else {
        const after = stp.after;
        h += `<p class="step-text">Subtract the product from ${T(Rname)}:</p>`;
        h += T(`${txp(R)} - ${txp(stp.sub)} = ${tx(after)}`, true);
        const lines = [];
        for (let k2 = d; k2 >= 0; k2--) {
          const x = R[k2] ?? F.zero, y = stp.sub[k2] ?? F.zero;
          if (F.isZero(x) && F.isZero(y)) continue;
          const z = F.sub(x, y);
          const pw = k2 === 0 ? "1" : k2 === 1 ? st.v : `${st.v}^{${k2}}`;
          if (isFp()) {
            const raw = x - y;
            lines.push(T(`${pw}\\!:\\ ${x} - ${y} = ${raw}${raw < 0 || raw >= p() ? ` \\equiv ${z}` : ""}`));
          } else lines.push(T(`${pw}\\!:\\ ${F.tex(x)} - ${F.isNeg(y) ? `(${F.tex(y)})` : F.tex(y)} = ${F.tex(z)}`));
        }
        h += `<details class="long-div" open><summary>Column by column${isFp() ? ` (mod ${p()})` : ""}</summary><div class="updates small">${lines.join("")}</div></details>`;
        h += `<p class="step-text">The leading terms cancel, as they were designed to, so the degree drops: ${T(`\\deg ${i + 1 < n ? `R_{${i + 1}}` : "r"} = ${degTex(after)}`)}.</p>`;
        if (i + 1 < n) h += `<p class="step-text">Since ${T(`${degTex(after)} \\ge ${dg} = \\deg g`)}, we go round again.</p>`;
        else h += `<p class="step-text">Since ${T(`${degTex(after)} < ${dg} = \\deg g`)}, we stop: this is the remainder ${T(C("chi", "r"))}.</p>`;
        if (isFp()) h += `<p class="note small">Subtraction mod ${p()} can be read off the addition table: ${T("x - y")} is the column in row ${T("y")} that contains ${T("x")}.</p>`;
      }
      el.innerHTML = h;
    }

    function renderResult() {
      const { res, steps, k } = st;
      const el = $("result");
      if (steps[k].kind !== "done") {
        el.innerHTML = `<p class="muted">When the division is finished, this box shows ${T("f = q\\,g + r")} with ${T("\\deg r < \\deg g")}.</p>`;
        return;
      }
      let h = T(`${C("cq", "q")} = ${C("cq", tx(res.q))}, \\qquad ${C("chi", "r")} = ${C("chi", tx(res.r))}`, true);
      const long = (tx(st.f) + tx(res.q) + tx(st.g) + tx(res.r)).length > 70;
      h += `<div class="big">${T(long
        ? `\\begin{aligned} ${tx(st.f)} &= ${C("cq", txp(res.q))}\\,${txp(st.g)} \\\\ &\\quad + ${C("chi", tx(res.r))} \\end{aligned}`
        : `${tx(st.f)} = ${C("cq", txp(res.q))}\\,${txp(st.g)} + ${C("chi", tx(res.r))}`, true)}</div>`;
      const check = st.P.add(st.P.mul(res.q, st.g), res.r);
      h += `<p class="note small">Check: expanding ${T("q\\,g + r")} gives ${T(tx(check))} ${st.P.eq(check, st.f) ? "✓" : "✗"}</p>`;
      if (st.P.isZero(res.r)) h += `<p class="note">The remainder is ${T("0")}, so ${T("g")} divides ${T("f")}${isFp() ? ` in ${T(st.F.texName + `[${st.v}]`)}` : ""}.</p>`;
      el.innerHTML = h;
    }

    /* ---------------- F_p lookup tables ---------------- */
    function renderLookup() {
      const P = p(), F = st.F;
      app.querySelectorAll("#op-tabs .tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.op === st.op)));
      const s = st.steps[st.k];
      const mark = new Map(); // "r,c" -> class
      const rowHl = new Set();
      let caption = "";
      const add = (r, c, cls) => mark.set(`${r},${c}`, cls);
      if (st.op === "mul") {
        if (st.pick !== null) {
          const bi = st.pick === 0 ? null : F.inv(st.pick);
          rowHl.add(st.pick);
          if (bi !== null) add(st.pick, bi, "lk-key");
          caption = st.pick === 0 ? `${T("0")} has no inverse: row ${T("0")} contains no ${T("1")}.` : `Row ${T(String(st.pick))}: the ${T("1")} is in column ${T(String(bi))}, so ${T(`${st.pick}^{-1} = ${bi}`)}.`;
        } else if (s.kind === "divide") {
          const stp = st.res.steps[s.i];
          const R = stp.before, a = R[deg(R)], b = st.P.lc(st.g), bi = F.inv(b);
          rowHl.add(b);
          add(b, bi, "lk-key");
          add(a, bi, "lk-ans");
          caption = b === 1 ? `Dividing by ${T("1")} needs no lookup.` : `Find the ${T("1")} in row ${T(String(b))}: it is in column ${T(String(bi))}, so ${T(`${b}^{-1} = ${bi}`)}. Then row ${T(String(a))}, column ${T(String(bi))} gives ${T(`${a}\\cdot ${bi} = ${F.mul(a, bi)}`)}.`;
        } else if (s.kind === "multiply") {
          const stp = st.res.steps[s.i];
          const c = stp.term[deg(stp.term)];
          rowHl.add(c);
          for (let k2 = 0; k2 < st.g.length; k2++) if (!F.isZero(st.g[k2])) add(c, st.g[k2], "lk-ans");
          caption = `Row ${T(String(c))} gives the products of the quotient term's coefficient ${T(String(c))} with the coefficients of ${T("g")}.`;
        } else {
          caption = `Every row except ${T("0")} contains exactly one ${T("1")}; its column is the inverse of the row number. The ringed cells are the pairs ${T("a\\cdot a^{-1} = 1")}. Click a row number to look up its inverse.`;
        }
      } else {
        if (s.kind === "subtract") {
          const stp = st.res.steps[s.i];
          const R = stp.before;
          for (let k2 = deg(R); k2 >= 0; k2--) {
            const x = R[k2] ?? 0, y = stp.sub[k2] ?? 0;
            if (x === 0 && y === 0) continue;
            add(y, F.sub(x, y), "lk-ans");
            rowHl.add(y);
          }
          caption = `To compute ${T("x - y")}, look in row ${T("y")} for the entry ${T("x")}: its column is ${T("x - y")}. The highlighted cells are this step's subtractions.`;
        } else caption = `${T("x - y")} is the column in row ${T("y")} that contains ${T("x")}. The zeros mark the pairs ${T("y + (-y) = 0")}.`;
      }
      let h = `<table class="lookup"><thead><tr><th class="corner">${st.op === "mul" ? "×" : "+"}</th>`;
      const start = st.op === "mul" ? 1 : 0;
      for (let c = start; c < P; c++) h += `<th>${c}</th>`;
      h += `</tr></thead><tbody>`;
      for (let r = start; r < P; r++) {
        h += `<tr class="${rowHl.has(r) ? "lk-row" : ""}"><th>${st.op === "mul" ? `<button type="button" class="lk-pick" data-r="${r}" aria-label="Inverse of ${r}">${r}</button>` : r}</th>`;
        for (let c = start; c < P; c++) {
          const v = st.op === "mul" ? (r * c) % P : (r + c) % P;
          const cls = [];
          const m = mark.get(`${r},${c}`);
          if (m) cls.push(m);
          if (st.op === "mul" && v === 1) cls.push("lk-one");
          if (st.op === "add" && v === 0) cls.push("lk-one");
          h += `<td class="${cls.join(" ")}">${v}</td>`;
        }
        h += `</tr>`;
      }
      h += `</tbody></table>`;
      $("lookup").innerHTML = h;
      $("lookup-caption").innerHTML = caption + (st.op === "mul" ? ` <span class="muted">(Row and column ${T("0")} are left out: everything times ${T("0")} is ${T("0")}.)</span>` : "");
      $("lookup").querySelectorAll(".lk-pick").forEach((b) => b.addEventListener("click", () => {
        const r = Number(b.dataset.r);
        st.pick = st.pick === r ? null : r;
        renderLookup();
      }));
    }

    /* initial state */
    const h = UI.readHash();
    st.field = h.field && (h.field === "Q" || PRIMES.includes(Number(h.field))) ? h.field : "5";
    inF.value = h.f ?? "X^4 + 3X^3 + 2X + 1";
    inG.value = h.g ?? "3X^2 + 2";
    run();
    if (h.step) stepper.go(Number(h.step) || 0);
  };

  function sub(n) { return String(n).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[+d]).join(""); }
})();
