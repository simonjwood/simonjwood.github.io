/* Gaussian integers Z[i]. Elements are [re, im] with ordinary Numbers
 * (inputs are capped so that every intermediate value is an exact integer). */
(function (root) {
  "use strict";
  const G = (root.Gauss = root.Gauss || {});
  const isPrime = (n) => root.Alg.isPrime(n);

  G.add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  G.sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  G.mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  G.conj = (a) => [a[0], -a[1]];
  G.norm = (a) => a[0] * a[0] + a[1] * a[1];
  G.eq = (a, b) => a[0] === b[0] && a[1] === b[1];
  G.isZero = (a) => a[0] === 0 && a[1] === 0;
  G.units = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  G.isUnit = (a) => G.norm(a) === 1;
  const z0 = (x) => (x === 0 ? 0 : x); // avoid -0

  /* exact quotient a/b if b | a, otherwise null */
  G.exactDiv = (a, b) => {
    const N = G.norm(b);
    const [x, y] = G.mul(a, G.conj(b));
    if (x % N !== 0 || y % N !== 0) return null;
    return [z0(x / N), z0(y / N)];
  };

  /* round half away from zero... we use "nearest, ties towards -infinity+1/2" consistently */
  const roundHalf = (num, den) => {
    // nearest integer to num/den (den > 0); ties round up
    return Math.floor((2 * num + den) / (2 * den));
  };

  /* Division with remainder: a = q b + r with N(r) <= N(b)/2 */
  G.divmod = (a, b) => {
    const N = G.norm(b);
    if (N === 0) throw new Error("Division by zero");
    const [x, y] = G.mul(a, G.conj(b)); // a/b = (x + y i)/N
    const q = [z0(roundHalf(x, N)), z0(roundHalf(y, N))];
    const r = G.sub(a, G.mul(q, b));
    return { q, r, exact: { x, y, N } };
  };

  /* All quotients q with N(a - q b) < N(b) (the valid choices) */
  G.allQuotients = (a, b) => {
    const N = G.norm(b);
    const [x, y] = G.mul(a, G.conj(b));
    const cx = x / N, cy = y / N;
    const out = [];
    for (let qx = Math.floor(cx) - 1; qx <= Math.ceil(cx) + 1; qx++)
      for (let qy = Math.floor(cy) - 1; qy <= Math.ceil(cy) + 1; qy++) {
        const r = G.sub(a, G.mul([qx, qy], b));
        if (G.norm(r) < N) out.push({ q: [z0(qx), z0(qy)], r });
      }
    return out;
  };

  /* Associate in the "first quadrant": re > 0, im >= 0. Returns {value, unit} with a = unit*value */
  G.normalise = (a) => {
    if (G.isZero(a)) return { value: [0, 0], unit: [1, 0] };
    for (const u of G.units) {
      const v = G.mul(a, u); // a*u
      if (v[0] > 0 && v[1] >= 0) {
        // a = v * u^{-1};  u^{-1} = conj(u)
        return { value: v.map(z0), unit: G.conj(u).map(z0) };
      }
    }
    throw new Error("unreachable");
  };

  G.isGaussianPrime = (a) => {
    const [x, y] = [Math.abs(a[0]), Math.abs(a[1])];
    if (x === 0) return isPrime(y) && y % 4 === 3;
    if (y === 0) return isPrime(x) && x % 4 === 3;
    return isPrime(x * x + y * y);
  };

  function factorInt(n) {
    const out = [];
    for (let p = 2; p * p <= n; p += p === 2 ? 1 : 2) {
      let e = 0;
      while (n % p === 0) { n /= p; e++; }
      if (e) out.push([p, e]);
    }
    if (n > 1) out.push([n, 1]);
    return out;
  }
  G.factorInt = factorInt;

  /* p = a^2 + b^2 for a prime p = 2 or p ≡ 1 mod 4; returns [a, b] with a > b >= 0... */
  G.twoSquares = (p) => {
    for (let a = 1; a * a <= p; a++) {
      const b2 = p - a * a, b = Math.round(Math.sqrt(b2));
      if (b * b === b2) return a >= b ? [a, b] : [b, a];
    }
    return null;
  };

  /* Factorisation into Gaussian primes (first-quadrant normalised).
   * Returns { unit, factors: [{prime, exp, p, kind}], normFactors } */
  G.factor = (z) => {
    if (G.isZero(z)) throw new Error("0 has no factorisation");
    const N = G.norm(z);
    const normFactors = factorInt(N);
    let rem = z.slice();
    const factors = [];
    const divideOut = (pi, p, kind) => {
      let e = 0, q;
      while ((q = G.exactDiv(rem, pi))) { rem = q; e++; }
      if (e) factors.push({ prime: pi, exp: e, p, kind });
    };
    for (const [p] of normFactors) {
      if (p === 2) divideOut([1, 1], 2, "ramified");
      else if (p % 4 === 3) divideOut([p, 0], p, "inert");
      else {
        const [a, b] = G.twoSquares(p);
        const pi1 = G.normalise([a, b]).value, pi2 = G.normalise([a, -b]).value;
        divideOut(pi1, p, "split");
        divideOut(pi2, p, "split");
      }
    }
    if (!G.isUnit(rem)) throw new Error("factorisation failed");
    return { unit: rem.map(z0), factors, normFactors };
  };

  /* TeX for a + bi */
  G.tex = (a) => {
    const [x, y] = a;
    if (y === 0) return String(x);
    const yi = y === 1 ? "i" : y === -1 ? "-i" : `${y}i`;
    if (x === 0) return yi;
    return `${x} ${y < 0 ? "-" : "+"} ${Math.abs(y) === 1 ? "" : Math.abs(y)}i`;
  };
  G.texParen = (a) => (a[0] !== 0 && a[1] !== 0) || a[0] < 0 || a[1] < 0 ? `(${G.tex(a)})` : G.tex(a);
  G.str = (a) => G.tex(a).replace(/\s+/g, "");

  /* Parse "3+4i", "-2i", "5", "i", "3 - i", "(1+i)" */
  G.parse = (s) => {
    const t = String(s).replace(/[−–]/g, "-").replace(/[\s()]/g, "").replace(/j/g, "i");
    if (!t) throw new Error("Empty input");
    const m = /^([+-]?\d+)?(?:([+-])(\d*)i|([+-]?\d*)i)?$/.exec(t);
    if (!m || (m[1] === undefined && m[2] === undefined && m[4] === undefined)) throw new Error(`Could not read "${s}" as a + bi`);
    let re = 0, im = 0;
    if (m[2] !== undefined) {
      re = Number(m[1] ?? 0);
      im = (m[2] === "-" ? -1 : 1) * (m[3] === "" ? 1 : Number(m[3]));
    } else if (m[4] !== undefined) {
      // only imaginary part, possibly preceded by nothing in m[1]
      if (m[1] !== undefined) {
        // e.g. "3i" was captured as re digits? handle "3" + "i"
        im = Number(m[1]);
      } else im = m[4] === "" || m[4] === "+" ? 1 : m[4] === "-" ? -1 : Number(m[4]);
    } else re = Number(m[1]);
    return [z0(re), z0(im)];
  };
})(typeof window !== "undefined" ? window : globalThis);
