/* Algebra engine: integers (BigInt), rationals, F_p, polynomials over a field,
 * a small polynomial parser and a generic extended Euclidean algorithm.
 * Classic script: everything hangs off window.Alg (or globalThis.Alg for tests). */
(function (root) {
  "use strict";
  const Alg = (root.Alg = root.Alg || {});

  /* ---------------- BigInt helpers ---------------- */
  const babs = (x) => (x < 0n ? -x : x);
  function bgcd(a, b) {
    a = babs(a); b = babs(b);
    while (b) { const t = a % b; a = b; b = t; }
    return a;
  }
  Alg.babs = babs;
  Alg.bgcd = bgcd;

  /* ---------------- Fields ----------------
   * A field object F provides:
   *   zero, one, add, sub, mul, div, neg, inv, isZero, eq,
   *   fromQ({n,d})  (BigInt numerator/denominator),
   *   isNeg(x)      (for pretty printing signs; F_p is never negative),
   *   texAbs(x)     (TeX of |x|), tex(x), name, texName
   */
  function makeQ(n, d) {
    if (d === 0n) throw new Error("Division by zero");
    if (d < 0n) { n = -n; d = -d; }
    const g = bgcd(n, d) || 1n;
    return { n: n / g, d: d / g };
  }
  const QQ = {
    name: "Q",
    texName: "\\mathbb{Q}",
    zero: makeQ(0n, 1n),
    one: makeQ(1n, 1n),
    make: makeQ,
    add: (a, b) => makeQ(a.n * b.d + b.n * a.d, a.d * b.d),
    sub: (a, b) => makeQ(a.n * b.d - b.n * a.d, a.d * b.d),
    mul: (a, b) => makeQ(a.n * b.n, a.d * b.d),
    div: (a, b) => {
      if (b.n === 0n) throw new Error("Division by zero");
      return makeQ(a.n * b.d, a.d * b.n);
    },
    neg: (a) => ({ n: -a.n, d: a.d }),
    inv: (a) => makeQ(a.d, a.n),
    isZero: (a) => a.n === 0n,
    eq: (a, b) => a.n === b.n && a.d === b.d,
    fromQ: (q) => makeQ(q.n, q.d),
    isNeg: (a) => a.n < 0n,
    texAbs(a) {
      const n = babs(a.n);
      return a.d === 1n ? n.toString() : `\\tfrac{${n}}{${a.d}}`;
    },
    tex(a) { return (a.n < 0n ? "-" : "") + this.texAbs(a); },
    str(a) { return a.d === 1n ? a.n.toString() : `${a.n}/${a.d}`; },
  };
  Alg.QQ = QQ;

  function isPrimeNum(n) {
    if (!Number.isInteger(n) || n < 2) return false;
    if (n < 4) return true;
    if (n % 2 === 0 || n % 3 === 0) return false;
    for (let k = 5; k * k <= n; k += 6) if (n % k === 0 || n % (k + 2) === 0) return false;
    return true;
  }
  Alg.isPrime = isPrimeNum;

  function modInv(a, p) {
    // extended Euclid on Numbers, p < 2^26 so products stay exact
    let [r0, r1] = [p, ((a % p) + p) % p];
    let [t0, t1] = [0, 1];
    while (r1 !== 0) {
      const q = Math.floor(r0 / r1);
      [r0, r1] = [r1, r0 - q * r1];
      [t0, t1] = [t1, t0 - q * t1];
    }
    if (r0 !== 1) throw new Error(`${a} is not invertible mod ${p}`);
    return ((t0 % p) + p) % p;
  }
  Alg.modInv = modInv;

  const fpCache = new Map();
  function makeFp(p) {
    if (!isPrimeNum(p)) throw new Error(`${p} is not prime`);
    if (fpCache.has(p)) return fpCache.get(p);
    const m = (x) => ((x % p) + p) % p;
    const F = {
      name: `F_${p}`,
      texName: `\\mathbb{F}_{${p}}`,
      p,
      zero: 0,
      one: 1,
      add: (a, b) => m(a + b),
      sub: (a, b) => m(a - b),
      mul: (a, b) => m(a * b),
      inv: (a) => modInv(a, p),
      div: (a, b) => {
        if (b === 0) throw new Error("Division by zero");
        return m(a * modInv(b, p));
      },
      neg: (a) => m(-a),
      isZero: (a) => a === 0,
      eq: (a, b) => a === b,
      fromQ(q) {
        const P = BigInt(p);
        const n = Number(((q.n % P) + P) % P);
        const d = Number(((q.d % P) + P) % P);
        if (d === 0) throw new Error(`The denominator ${q.d} is divisible by ${p}`);
        return m(n * modInv(d, p));
      },
      isNeg: () => false,
      texAbs: (a) => String(a),
      tex: (a) => String(a),
      str: (a) => String(a),
    };
    fpCache.set(p, F);
    return F;
  }
  Alg.makeFp = makeFp;

  /* ---------------- Polynomials over a field F ----------------
   * Represented as arrays of coefficients, lowest degree first, no trailing zeros.
   * The zero polynomial is []. */
  function Poly(F) {
    const P = { F };
    P.trim = (a) => {
      let n = a.length;
      while (n > 0 && F.isZero(a[n - 1])) n--;
      return a.slice(0, n);
    };
    P.zero = [];
    P.one = [F.one];
    P.isZero = (a) => a.length === 0;
    P.deg = (a) => a.length - 1; // -1 encodes deg 0 = -infinity
    P.lc = (a) => a[a.length - 1];
    P.eq = (a, b) => a.length === b.length && a.every((c, i) => F.eq(c, b[i]));
    P.add = (a, b) => {
      const n = Math.max(a.length, b.length), out = [];
      for (let i = 0; i < n; i++) out.push(F.add(a[i] ?? F.zero, b[i] ?? F.zero));
      return P.trim(out);
    };
    P.neg = (a) => a.map(F.neg);
    P.sub = (a, b) => P.add(a, P.neg(b));
    P.scale = (c, a) => P.trim(a.map((x) => F.mul(c, x)));
    P.monomial = (c, e) => {
      if (F.isZero(c)) return [];
      const out = new Array(e + 1).fill(F.zero);
      out[e] = c;
      return out;
    };
    P.mul = (a, b) => {
      if (!a.length || !b.length) return [];
      const out = new Array(a.length + b.length - 1).fill(F.zero);
      for (let i = 0; i < a.length; i++) {
        if (F.isZero(a[i])) continue;
        for (let j = 0; j < b.length; j++) out[i + j] = F.add(out[i + j], F.mul(a[i], b[j]));
      }
      return P.trim(out);
    };
    P.pow = (a, e) => {
      let r = P.one;
      for (let i = 0; i < e; i++) r = P.mul(r, a);
      return r;
    };
    /* Long division; records every cancellation of a leading term. */
    P.divmod = (a, b) => {
      if (P.isZero(b)) throw new Error("Division by the zero polynomial");
      const db = P.deg(b), lcb = P.lc(b), lcbInv = F.inv(lcb);
      let q = [], r = a.slice();
      const steps = [];
      while (!P.isZero(r) && P.deg(r) >= db) {
        const c = F.mul(P.lc(r), lcbInv), e = P.deg(r) - db;
        const term = P.monomial(c, e);
        const sub = P.mul(term, b);
        const before = r;
        r = P.sub(r, sub);
        q = P.add(q, term);
        steps.push({ before, term, sub, after: r });
      }
      return { q, r, steps, lcb, lcbInv };
    };
    P.monic = (a) => (P.isZero(a) ? a : P.scale(F.inv(P.lc(a)), a));
    P.evalAt = (a, x) => {
      let acc = F.zero;
      for (let i = a.length - 1; i >= 0; i--) acc = F.add(F.mul(acc, x), a[i]);
      return acc;
    };
    /* TeX, highest degree first */
    P.tex = (a, v = "X") => {
      if (P.isZero(a)) return "0";
      let s = "";
      for (let e = a.length - 1; e >= 0; e--) {
        const c = a[e];
        if (F.isZero(c)) continue;
        const neg = F.isNeg(c);
        const abs = neg ? F.neg(c) : c;
        const absTex = F.texAbs(abs);
        const isOne = F.eq(abs, F.one);
        let body;
        const xp = e === 0 ? "" : e === 1 ? v : `${v}^{${e}}`;
        if (e === 0) body = absTex;
        else body = (isOne ? "" : absTex) + xp;
        if (s === "") s = (neg ? "-" : "") + body;
        else s += (neg ? " - " : " + ") + body;
      }
      return s;
    };
    P.texParen = (a, v) => {
      const t = P.tex(a, v);
      return a.filter((c) => !F.isZero(c)).length > 1 || /^-/.test(t) ? `\\left(${t}\\right)` : t;
    };
    return P;
  }
  Alg.Poly = Poly;

  /* ---------------- Parser ----------------
   * Parses expressions such as  x^4 - 3x^2 + 1/2 x - 7,  (x-1)^2 (x+3),  2*x^3 + x
   * into a polynomial over Q (array of {n,d}).  Returns { coeffs, variable }. */
  function parsePolyQ(input) {
    const src = String(input)
      .replace(/[−–]/g, "-")
      .replace(/[·×]/g, "*")
      .replace(/\*\*/g, "^")
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => "^" + [...m].map((ch) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(ch)).join(""));
    const tokens = [];
    const re = /\s*(?:(\d+(?:\.\d+)?)|([a-zA-Z])|([-+*/^()]))/y;
    let pos = 0;
    while (pos < src.length) {
      if (/^\s*$/.test(src.slice(pos))) break;
      re.lastIndex = pos;
      const m = re.exec(src);
      if (!m) throw new Error(`Unexpected character "${src.slice(pos).trim()[0]}"`);
      pos = re.lastIndex;
      if (m[1] !== undefined) tokens.push({ t: "num", v: m[1] });
      else if (m[2] !== undefined) tokens.push({ t: "var", v: m[2] });
      else tokens.push({ t: m[3] });
    }
    if (!tokens.length) throw new Error("Empty input");
    const P = Poly(QQ);
    let i = 0, variable = null;
    const peek = () => tokens[i];
    const take = (t) => {
      const tok = tokens[i];
      if (!tok || (t && tok.t !== t)) throw new Error(t ? `Expected "${t}"` : "Unexpected end of input");
      i++;
      return tok;
    };
    function num(s) {
      if (s.includes(".")) {
        const [a, b] = s.split(".");
        return makeQ(BigInt(a + b), 10n ** BigInt(b.length));
      }
      return makeQ(BigInt(s), 1n);
    }
    function expr() {
      let v = term();
      while (peek() && (peek().t === "+" || peek().t === "-")) {
        const op = take().t;
        const w = term();
        v = op === "+" ? P.add(v, w) : P.sub(v, w);
      }
      return v;
    }
    const startsAtom = (tok) => tok && (tok.t === "num" || tok.t === "var" || tok.t === "(");
    function term() {
      let v = unary();
      for (;;) {
        const tok = peek();
        if (tok && tok.t === "*") { take(); v = P.mul(v, unary()); }
        else if (tok && tok.t === "/") {
          take();
          const w = unary();
          if (P.deg(w) > 0) throw new Error("Can only divide by constants");
          if (P.isZero(w)) throw new Error("Division by zero");
          v = P.scale(QQ.inv(w[0]), v);
        } else if (startsAtom(tok)) v = P.mul(v, power());
        else break;
      }
      return v;
    }
    function unary() {
      const tok = peek();
      if (tok && tok.t === "-") { take(); return P.neg(unary()); }
      if (tok && tok.t === "+") { take(); return unary(); }
      return power();
    }
    function power() {
      const base = atom();
      if (peek() && peek().t === "^") {
        take();
        const e = take("num").v;
        if (e.includes(".")) throw new Error("Exponents must be whole numbers");
        const n = Number(e);
        if (n > 1000) throw new Error("Exponent too large (max 1000)");
        return P.pow(base, n);
      }
      return base;
    }
    function atom() {
      const tok = take();
      if (tok.t === "num") return P.trim([num(tok.v)]);
      if (tok.t === "var") {
        const name = tok.v.toUpperCase(); // ring variables are written as capitals
        if (variable && variable !== name) throw new Error(`Use a single variable (found ${variable} and ${name})`);
        variable = name;
        return [QQ.zero, QQ.one];
      }
      if (tok.t === "(") {
        const v = expr();
        take(")");
        return v;
      }
      throw new Error(`Unexpected "${tok.t}"`);
    }
    const result = expr();
    if (i < tokens.length) throw new Error(`Unexpected "${tokens[i].v ?? tokens[i].t}"`);
    return { coeffs: result, variable: variable || "X" };
  }
  Alg.parsePolyQ = parsePolyQ;

  function parsePoly(input, F) {
    const { coeffs, variable } = parsePolyQ(input);
    return { poly: Poly(F).trim(coeffs.map((c) => F.fromQ(c))), variable };
  }
  Alg.parsePoly = parsePoly;

  /* ---------------- Euclidean domains ----------------
   * D = { isZero, divmod(a,b) -> {q, r, ...extra}, mul, sub, zero, one,
   *       normalise(x) -> { value, unitInv }  (value = unitInv * x is the
   *       preferred associate: positive integer, monic polynomial) } */
  const ZZ = {
    name: "Z",
    zero: 0n,
    one: 1n,
    isZero: (a) => a === 0n,
    divmod: (a, b) => {
      // remainder 0 <= r < |b|
      let q = a / b, r = a % b;
      if (r < 0n) { r += babs(b); q = b > 0n ? q - 1n : q + 1n; }
      return { q, r };
    },
    mul: (a, b) => a * b,
    sub: (a, b) => a - b,
    add: (a, b) => a + b,
    normalise: (a) => (a < 0n ? { value: -a, unitInv: -1n } : { value: a, unitInv: 1n }),
    tex: (a) => a.toString(),
    texParen: (a) => (a < 0n ? `(${a})` : a.toString()),
  };
  Alg.ZZ = ZZ;

  function PolyDomain(F, v = "X") {
    const P = Poly(F);
    return {
      name: `${F.name}[${v}]`,
      P, F, v,
      zero: P.zero,
      one: P.one,
      isZero: P.isZero,
      divmod: P.divmod,
      mul: P.mul,
      sub: P.sub,
      add: P.add,
      normalise: (a) => {
        if (P.isZero(a)) return { value: a, unitInv: P.one };
        const u = F.inv(P.lc(a));
        return { value: P.scale(u, a), unitInv: [u] };
      },
      tex: (a) => P.tex(a, v),
      texParen: (a) => P.texParen(a, v),
    };
  }
  Alg.PolyDomain = PolyDomain;

  /* Extended Euclidean algorithm.
   * rows[k] = { r, s, t, q } with r_k = s_k a + t_k b;
   * q_k (for k >= 1) is the quotient of r_{k-1} by r_k and r_{k+1} = r_{k-1} - q_k r_k.
   * Integers: the algorithm starts from |a|, |b| (signs absorbed into s_0, t_1). */
  function extendedEuclid(D, a, b) {
    // For integers we run the algorithm on |a|, |b|; polynomials are used as given.
    const start = (x) => (D === ZZ ? D.normalise(x) : { value: x, unitInv: D.one });
    const na = start(a), nb = start(b);
    const rows = [
      { r: na.value, s: na.unitInv, t: D.zero },
      { r: nb.value, s: D.zero, t: nb.unitInv },
    ];
    const divisions = []; // divisions[k] describes r_{k-1} = q_k r_k + r_{k+1}, stored at index k
    if (D.isZero(rows[1].r)) {
      return finish(D, rows, divisions, a, b);
    }
    let guard = 0;
    for (let k = 1; ; k++) {
      if (++guard > 10000) throw new Error("Too many steps");
      const prev = rows[k - 1], cur = rows[k];
      const dm = D.divmod(prev.r, cur.r);
      cur.q = dm.q;
      divisions[k] = dm;
      const next = {
        r: dm.r,
        s: D.sub(prev.s, D.mul(dm.q, cur.s)),
        t: D.sub(prev.t, D.mul(dm.q, cur.t)),
      };
      rows.push(next);
      if (D.isZero(dm.r)) break;
    }
    return finish(D, rows, divisions, a, b);
  }
  function finish(D, rows, divisions, a, b) {
    // last nonzero remainder
    let n = rows.length - 1;
    while (n > 0 && D.isZero(rows[n].r)) n--;
    const last = rows[n];
    const nz = D.normalise(last.r);
    const g = nz.value;
    const s = D.mul(nz.unitInv, last.s);
    const t = D.mul(nz.unitInv, last.t);
    return { a, b, rows, divisions, n, gcd: g, s, t, unitInv: nz.unitInv, raw: last };
  }
  Alg.extendedEuclid = extendedEuclid;

  /* Back-substitution: list of pairs (j, u, v) meaning gcd-row r_n = u r_{j-1} + v r_j,
   * starting at j = n-1 and finishing at j = 1. */
  function backSubstitution(D, res) {
    const { rows, n } = res;
    const out = [];
    if (n < 2) return out;
    // r_n = r_{n-2} - q_{n-1} r_{n-1}
    let u = D.one, v = D.sub(D.zero, rows[n - 1].q);
    let j = n - 1;
    out.push({ j, u, v });
    while (j > 1) {
      // substitute r_j = r_{j-2} - q_{j-1} r_{j-1}
      const nu = v;
      const nv = D.sub(u, D.mul(v, rows[j - 1].q));
      u = nu; v = nv; j = j - 1;
      out.push({ j, u, v });
    }
    return out;
  }
  Alg.backSubstitution = backSubstitution;
})(typeof window !== "undefined" ? window : globalThis);
