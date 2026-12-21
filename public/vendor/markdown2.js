const ke = Object.freeze({
  maxDepth: 16,
  maxResources: 1e4,
  maxDecodedBytes: 67108864,
});
function B(t) {
  let e = '';
  for (let n = 0; n < t.length; n += 32768) e += String.fromCharCode(...t.subarray(n, n + 32768));
  return btoa(e);
}
const jo = /^<<<([A-Za-z_][A-Za-z0-9_.-]*)(?=[ \t]|$)/,
  Uo = /^([A-Za-z][A-Za-z0-9-]*)=(?:"([^"]*)"|'([^']*)')/;
function xt(t) {
  const e = jo.exec(t),
    n = e?.[1];
  if (e === null || n === void 0) return null;
  const r = /* @__PURE__ */ new Map();
  let o = e[0].length;
  for (; o < t.length;) {
    const s = /^[ \t]+/.exec(t.slice(o));
    if (!s) return { token: n, attributes: r, error: 'malformed-opener' };
    if (((o += s[0].length), o >= t.length)) break;
    const i = Uo.exec(t.slice(o)),
      a = i?.[1];
    if (i === null || a === void 0) return { token: n, attributes: r, error: 'malformed-opener' };
    const c = a.toLowerCase();
    if (r.has(c)) return { token: n, attributes: r, error: 'duplicate-attribute' };
    (r.set(c, i[2] ?? i[3] ?? ''), (o += i[0].length));
  }
  return r.has('type')
    ? { token: n, attributes: r }
    : { token: n, attributes: r, error: 'missing-type' };
}
function $t(t) {
  const e = t.get('encoding');
  return e === void 0
    ? ['utf-8']
    : e
        .split(/[ \t]+/)
        .filter((n) => n.length > 0)
        .map((n) => n.toLowerCase());
}
function mr(t, e) {
  return t.replace(/[ \t]+$/, '') === e;
}
const No = new TextEncoder();
function ut(t, e) {
  const n = t[e];
  if (n === void 0) throw new RangeError(`line index ${e} out of range`);
  return n;
}
function zo(t) {
  const e = [],
    n = /\r\n|\n/g;
  let r = 0,
    o;
  for (; (o = n.exec(t));)
    (e.push({ text: t.slice(r, o.index), eol: o[0] }), (r = o.index + o[0].length));
  return (r < t.length && e.push({ text: t.slice(r), eol: '' }), e);
}
function fr(t, e) {
  let n = t,
    r = 0;
  for (; r < e;) {
    const o = /^ {0,3}> ?/.exec(n);
    if (!o) break;
    ((n = n.slice(o[0].length)), r++);
  }
  return [r, n];
}
function Le(t, e) {
  const [n, r] = fr(t, e.quotes);
  return n < e.quotes
    ? null
    : e.indent === 0
      ? r
      : r.startsWith(' '.repeat(e.indent))
        ? r.slice(e.indent)
        : /^[ \t]*$/.test(r)
          ? ''
          : null;
}
function Cn(t) {
  const e = t.map((n, r) => (r < t.length - 1 ? n.text + n.eol : n.text)).join('');
  return No.encode(e);
}
const Po = /^( {0,3})([-+*]|\d{1,9}[.)])( {1,4})/,
  Fo = /^ {0,3}(`{3,}|~{3,})/,
  _o = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
function G(t, e = {}) {
  const n = { ...ke, ...e.limits },
    r = e.counter ?? { resources: 0 },
    o = e.idPrefix ?? '',
    s = zo(t.startsWith('\uFEFF') ? t.slice(1) : t),
    i = [],
    a = [];
  let c = [],
    l = 0;
  const d = () => {
      c.length > 0 &&
        (i.push({ kind: 'prose', text: c.map((m) => m.text + m.eol).join(''), startLine: l }),
        (c = []));
    },
    f = (m) => {
      (c.length === 0 && (l = m), c.push(ut(s, m)));
    },
    u = () => `${o}${i.length}`,
    h = (m) => {
      (d(), r.resources++);
      const v = { kind: 'resource', id: u(), ...m };
      (r.resources > n.maxResources && !v.structuralError && (v.structuralError = 'limit-exceeded'),
        v.structuralError &&
          a.push({
            code: v.structuralError,
            message: `Resource ${v.token ?? '(frontmatter)'}: ${v.structuralError}`,
            line: v.startLine,
            nodeId: v.id,
          }),
        i.push(v));
    };
  let w = 0;
  if (s[0]?.text === '---') {
    const m = s.findIndex((E, L) => L > 0 && (E.text === '---' || E.text === '...')),
      v = m !== -1,
      x = v ? m : s.length,
      A = s.slice(1, x),
      S = {
        rel: 'metadata',
        resource: {
          type: 'application/yaml',
          encoding: ['utf-8'],
          payload: Cn(A),
          attributes: /* @__PURE__ */ new Map([
            ['type', 'application/yaml'],
            ['rel', 'metadata'],
          ]),
        },
        token: null,
        syntax: 'frontmatter',
        startLine: 0,
        endLine: v ? x : s.length - 1,
      };
    (v || (S.structuralError = 'unterminated-frontmatter'), h(S), (w = v ? x + 1 : s.length));
  }
  const b = [];
  let p = null,
    g = !1;
  const y = (m, v, x, A) => {
    const S = [];
    let E = m + 1,
      L = !1;
    for (; E < s.length; E++) {
      const O = ut(s, E),
        j = Le(O.text, x);
      if (j === null) break;
      if (mr(j, v.token)) {
        L = !0;
        break;
      }
      S.push({ text: j, eol: O.eol });
    }
    let T = v.error;
    (L || (T = 'unterminated-resource'),
      T || ($t(v.attributes).indexOf('uri') > 0 && (T = 'uri-not-first')));
    const I = {
      rel: v.attributes.get('rel') ?? 'inline',
      resource: {
        type: v.attributes.get('type'),
        encoding: $t(v.attributes),
        payload: Cn(S),
        attributes: v.attributes,
      },
      token: v.token,
      syntax: A,
      startLine: m,
      endLine: L ? E : E - 1,
    };
    return (T && (I.structuralError = T), h(I), L ? E + 1 : E);
  };
  for (; w < s.length;) {
    const m = ut(s, w).text;
    if (p) {
      const j = Le(m, p.prefix),
        H = j === null ? void 0 : _o.exec(j)?.[1];
      ((j === null || (H?.startsWith(p.char) && H.length >= p.len)) && (p = null), f(w++));
      continue;
    }
    if (g) {
      (m.includes('-->') && (g = !1), f(w++));
      continue;
    }
    const [v, x] = fr(m, 1 / 0);
    if (/^[ \t]*$/.test(x)) {
      f(w++);
      continue;
    }
    const A = x.search(/[^ ]/);
    for (; (b.at(-1) ?? -1) > A;) b.pop();
    let S = A,
      E = x.slice(A);
    const L = Po.exec(x);
    if (L && A === (b.at(-1) ?? 0)) ((S = L[0].length), b.push(S), (E = x.slice(S)));
    else if (A !== 0 && A !== b.at(-1)) {
      f(w++);
      continue;
    }
    const T = { quotes: v, indent: S },
      I = Fo.exec(E)?.[1];
    if (I !== void 0) {
      ((p = { char: I.charAt(0), len: I.length, prefix: T }), f(w++));
      continue;
    }
    if (E === '<!--') {
      const j = s[w + 1],
        H = j ? Le(j.text, T) : null,
        Ae = H === null ? null : xt(H);
      if (Ae) {
        let te = y(w + 1, Ae, T, 'wrapped');
        const Ee = s[te];
        (Ee && Le(Ee.text, T) === '-->'
          ? te++
          : a.push({
              code: 'wrapper-unclosed',
              message: 'Expected "-->" after wrapped resource',
              line: te,
            }),
          (w = te));
        continue;
      }
    }
    if (E.startsWith('<!--')) {
      (E.includes('-->', 4) || (g = !0), f(w++));
      continue;
    }
    const O = xt(E);
    if (O) {
      w = y(w, O, T, 'block');
      continue;
    }
    f(w++);
  }
  return (d(), { children: i, diagnostics: a });
}
function Ho(t) {
  return (typeof t == 'string' ? G(t) : t).children.some(
    (n) => n.kind === 'resource' && n.syntax !== 'frontmatter'
  );
}
class ee extends Error {}
class R extends Error {
  constructor(e, n = 'decode-error') {
    (super(e), (this.code = n));
  }
}
class Z extends Error {}
class be {
  constructor(e) {
    this.limit = e;
  }
  used = 0;
  charge(e) {
    if (((this.used += e), this.used > this.limit))
      throw new ee(`quota of ${this.limit} bytes exceeded`);
  }
}
const mt = () => {};
function Do(t) {
  try {
    new TextDecoder('utf-8', { fatal: !0 }).decode(t);
  } catch {
    throw new R('invalid UTF-8', 'invalid-utf-8');
  }
  return t;
}
const hr = {
    id: 'utf-8',
    position: 'any',
    decode(t) {
      return new Promise((e) => {
        e(Do(t));
      });
    },
  },
  Mn = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
  pr = new Int16Array(256).fill(-1);
for (let t = 0; t < Mn.length; t++) pr[Mn.charCodeAt(t)] = t;
const Rn = 61;
function Wo(t) {
  return t === 32 || t === 9 || t === 10 || t === 13 || t === 12;
}
function Bo(t, e) {
  const n = t.filter((l) => !Wo(l));
  if (n.length % 4 !== 0) throw new R('base64 length is not a multiple of 4');
  const r = n.at(-1) === Rn ? (n.at(-2) === Rn ? 2 : 1) : 0,
    o = (n.length / 4) * 3 - r;
  e.charge(o);
  const s = new Uint8Array(o);
  let i = 0,
    a = 0,
    c = 0;
  for (const l of n.subarray(0, n.length - r)) {
    const d = pr[l] ?? -1;
    if (d < 0) throw new R('invalid base64 character');
    ((i = (i << 6) | d),
      (a += 6),
      a >= 8 && ((a -= 8), (s[c++] = (i >> a) & 255), (i &= (1 << a) - 1)));
  }
  return s;
}
const gr = {
    id: 'base64',
    position: 'any',
    decode(t, e) {
      return new Promise((n) => {
        n(Bo(t, e.quota));
      });
    },
  },
  br = {
    id: 'gzip',
    position: 'any',
    async decode(t, e) {
      const n = new DecompressionStream('gzip'),
        r = n.writable.getWriter();
      (r.write(new Uint8Array(t)).catch(mt), r.close().catch(mt));
      const o = n.readable.getReader(),
        s = [];
      let i = 0;
      try {
        for (;;) {
          if (e.signal?.aborted) throw new R('aborted');
          const { done: l, value: d } = await o.read();
          if (l) break;
          (e.quota.charge(d.length), s.push(d), (i += d.length));
        }
      } catch (l) {
        throw (
          await o.cancel().catch(mt),
          l instanceof ee || l instanceof R ? l : new R('corrupt gzip data')
        );
      }
      const a = new Uint8Array(i);
      let c = 0;
      for (const l of s) (a.set(l, c), (c += l.length));
      return a;
    },
  },
  yr = {
    id: 'uri',
    position: 'first',
    capability: 'network',
    async decode(t, e) {
      const n = new TextDecoder().decode(t).trim(),
        r = n.indexOf('#'),
        o = r >= 0 ? n.slice(0, r) : n,
        s = e.uriPolicy;
      if (s === void 0 || (e.grant === void 0 && !s.allows(o, e.baseUri)))
        throw new R('uri not permitted');
      let i, a;
      if (s.resolveWithUri) {
        const c = await s.resolveWithUri(o, e.signal, e.baseUri);
        ((i = c.bytes), (a = c.finalUri));
      } else {
        i = await s.resolve(o, e.signal, e.baseUri);
        try {
          a = e.baseUri !== void 0 ? new URL(o, e.baseUri).href : new URL(o).href;
        } catch {
          a = o;
        }
      }
      return (
        e.resolvedUri && a !== void 0 && (e.resolvedUri.value = a),
        e.quota.charge(i.length),
        i
      );
    },
  },
  qo = () => ({
    allows: () => !1,
    resolve: () => Promise.reject(new R('uri resolution disabled')),
  });
class Ht {
  map = /* @__PURE__ */ new Map();
  constructor(e = [hr, gr, br, yr]) {
    for (const n of e) this.register(n);
  }
  register(e) {
    this.map.set(e.id.toLowerCase(), e);
  }
  get(e) {
    return this.map.get(e.toLowerCase());
  }
}
function Go(t) {
  let e = 2166136261;
  for (const n of t) e = Math.imul(e ^ n, 16777619) >>> 0;
  return `${t.length}:${e.toString(16)}`;
}
class K {
  grants = /* @__PURE__ */ new Map();
  key(e) {
    return `${e.id}#${Go(e.resource.payload)}`;
  }
  grant(e, n, r = !0) {
    const o = this.key(e);
    let s = this.grants.get(o);
    (s || ((s = /* @__PURE__ */ new Map()), this.grants.set(o, s)), s.set(n, r));
  }
  revoke(e, n) {
    this.grants.get(this.key(e))?.delete(n);
  }
  get(e, n) {
    return this.grants.get(this.key(e))?.get(n);
  }
  has(e, n) {
    return this.grants.get(this.key(e))?.has(n) ?? !1;
  }
}
function wr(t, e, n) {
  const r = e.toLowerCase(),
    o = [];
  for (const s of t)
    s.structuralError ||
      s.resource.encoding.forEach((i, a) => {
        i === r && !n.has(s, a) && o.push({ node: s, stage: a });
      });
  return o;
}
function vr(t, e, n = !0) {
  for (const r of e) t.grant(r.node, r.stage, n);
}
function kr(t, e) {
  const n = [];
  for (const r of e) {
    const o = t.get(r);
    if (!o) return null;
    n.push(o);
  }
  return n;
}
function Dt(t, e) {
  if (t.structuralError) return { state: 'failed', error: t.structuralError };
  const n = t.resource.encoding;
  if (n.indexOf('uri') > 0) return { state: 'failed', error: 'uri-not-first' };
  const r = kr(e.registry, n);
  if (!r) return { state: 'unsupported' };
  for (const [o, s] of r.entries())
    if (s.capability && !e.grants.has(t, o)) {
      if (s.id === 'uri' && e.uriPolicy) {
        const i = new TextDecoder().decode(t.resource.payload).trim(),
          a = i.indexOf('#'),
          c = a >= 0 ? i.slice(0, a) : i;
        if (e.uriPolicy.allows(c, e.baseUri)) continue;
      }
      if (!(s.capability === 'key' && e.resolveKeys && e.resolveKeys(t, o, s.id).length > 0))
        return { state: 'locked' };
    }
  return 'runnable';
}
async function xr(t, e) {
  const n = Dt(t, e);
  if (n !== 'runnable') return n;
  const r = kr(e.registry, t.resource.encoding);
  if (!r) return { state: 'unsupported' };
  let o = t.resource.payload;
  const s = {};
  try {
    for (const [i, a] of r.entries()) {
      if (a.capability === 'key' && !e.grants.has(t, i) && e.resolveKeys) {
        const l = e.resolveKeys(t, i, a.id);
        let d, f;
        for (const u of l)
          try {
            d = await a.decode(o, {
              quota: e.quota,
              ...(e.signal ? { signal: e.signal } : {}),
              ...(e.uriPolicy ? { uriPolicy: e.uriPolicy } : {}),
              ...(e.baseUri !== void 0 ? { baseUri: e.baseUri } : {}),
              ...(e.resolveCodec ? { resolveCodec: e.resolveCodec } : {}),
              resolvedUri: s,
              grant: u,
            });
            break;
          } catch (h) {
            if (h instanceof Z) {
              f = h;
              continue;
            }
            throw h;
          }
        if (d === void 0)
          throw f instanceof Z ? f : new Z('none of the provided keys decrypted this resource');
        o = d;
        continue;
      }
      const c = {
        quota: e.quota,
        ...(e.signal ? { signal: e.signal } : {}),
        ...(e.uriPolicy ? { uriPolicy: e.uriPolicy } : {}),
        ...(e.baseUri !== void 0 ? { baseUri: e.baseUri } : {}),
        ...(e.resolveCodec ? { resolveCodec: e.resolveCodec } : {}),
        resolvedUri: s,
        ...(e.grants.has(t, i) ? { grant: e.grants.get(t, i) } : {}),
      };
      o = await a.decode(o, c);
    }
  } catch (i) {
    const a = i instanceof Error ? i.message : String(i);
    return i instanceof ee
      ? { state: 'failed', error: 'limit-exceeded', detail: a }
      : i instanceof Z
        ? { state: 'locked', error: 'key-rejected', detail: a }
        : i instanceof R
          ? { state: 'failed', error: i.code, detail: a }
          : { state: 'failed', error: 'decode-error', detail: a };
  }
  return {
    state: 'decoded',
    bytes: o,
    ...(s.value !== void 0 ? { resolvedUri: s.value } : {}),
  };
}
function Wt(t) {
  const e = t.trim(),
    n = e.indexOf('#');
  if (n < 0) return { uri: e };
  const r = e.slice(0, n),
    o = e.slice(n + 1);
  return o === '' ? { uri: r } : { uri: r, fragment: o };
}
function Ue(t, e) {
  const { uri: n } = Wt(t);
  try {
    const r = e !== void 0 ? new URL(n, e) : new URL(n);
    return ((r.hash = ''), r.href);
  } catch {
    return n;
  }
}
function Ne(t) {
  return t
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
const Jo = /^<<<([A-Za-z_][A-Za-z0-9_.-]*)(?:[ \t]|$)/,
  Vo = /^ {0,3}(`{3,}|~{3,})/,
  Ye = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*#*[ \t]*$/,
  Qe = /^ {0,3}(=+|-+)[ \t]*$/;
function et(t, e) {
  if (e.inResource !== null) return (t.trimEnd() === e.inResource && (e.inResource = null), !0);
  if (e.inFence !== null) {
    const o = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(t);
    return (
      o && o[1]?.[0] === e.inFence.char && o[1].length >= e.inFence.len && (e.inFence = null),
      !0
    );
  }
  const n = Jo.exec(t);
  if (n?.[1] !== void 0) return ((e.inResource = n[1]), !0);
  const r = Vo.exec(t);
  return r?.[1] !== void 0 ? ((e.inFence = { char: r[1][0] ?? '`', len: r[1].length }), !0) : !1;
}
function $r(t, e) {
  const n = decodeURIComponent(e).trim();
  if (n === '') return null;
  if (n.toLowerCase().startsWith('res:')) {
    const c = n.slice(4).trim();
    if (c === '') return null;
    const l = G(t),
      d = t.split(/\r?\n/);
    for (const f of l.children) {
      if (f.kind !== 'resource') continue;
      if (
        f.token === c ||
        f.id === c ||
        f.resource.attributes.get('id') === c ||
        f.resource.attributes.get('title') === c
      )
        return d.slice(f.startLine, f.endLine + 1).join(`
`);
    }
    return null;
  }
  const r = Ne(n);
  if (r === '') return null;
  const o = t.split(/\r?\n/),
    s = { inFence: null, inResource: null };
  let i = -1,
    a = 0;
  for (let c = 0; c < o.length; c++) {
    const l = o[c] ?? '';
    if (et(l, s)) continue;
    const d = Ye.exec(l);
    if (d?.[1] !== void 0) {
      const u = d[1].length,
        h = d[2] ?? '';
      if (i >= 0) {
        if (u <= a)
          return o
            .slice(i, c)
            .join(
              `
`
            )
            .trimEnd();
      } else Ne(h) === r && ((i = c), (a = u));
      continue;
    }
    const f = o[c + 1];
    if (f !== void 0 && l.trim() !== '' && Qe.test(f)) {
      const u = f.trim().startsWith('=') ? 1 : 2;
      if (i >= 0) {
        if (u <= a)
          return o
            .slice(i, c)
            .join(
              `
`
            )
            .trimEnd();
      } else Ne(l) === r && ((i = c), (a = u));
      c++;
    }
  }
  return i >= 0
    ? o
        .slice(i)
        .join(
          `
`
        )
        .trimEnd()
    : null;
}
function Sr(t) {
  const e = t.split(/\r?\n/),
    n = { inFence: null, inResource: null };
  let r = null;
  for (let o = 0; o < e.length; o++) {
    const s = e[o] ?? '';
    if (et(s, n)) continue;
    const i = Ye.exec(s);
    if (i?.[1] !== void 0) {
      const c = i[1].length;
      (r === null || c < r) && (r = c);
      continue;
    }
    const a = e[o + 1];
    if (a !== void 0 && s.trim() !== '' && Qe.test(a)) {
      const c = a.trim().startsWith('=') ? 1 : 2;
      ((r === null || c < r) && (r = c), o++);
    }
  }
  return r;
}
function Ar(t) {
  let e = 0;
  for (const n of t) {
    if (n.kind !== 'prose') continue;
    const r = n.text.split(/\r?\n/),
      o = { inFence: null, inResource: null };
    for (let s = 0; s < r.length; s++) {
      const i = r[s] ?? '';
      if (et(i, o)) continue;
      const a = Ye.exec(i);
      if (a?.[1] !== void 0) {
        e = a[1].length;
        continue;
      }
      const c = r[s + 1];
      c !== void 0 &&
        i.trim() !== '' &&
        Qe.test(c) &&
        ((e = c.trim().startsWith('=') ? 1 : 2), s++);
    }
  }
  return e;
}
function Er(t, e) {
  if (e === 0) return t;
  const n = t.split(/\r?\n/),
    r = [],
    o = { inFence: null, inResource: null };
  for (let s = 0; s < n.length; s++) {
    const i = n[s] ?? '';
    if (et(i, o)) {
      r.push(i);
      continue;
    }
    const a = Ye.exec(i);
    if (a?.[1] !== void 0) {
      const l = Math.max(1, Math.min(6, a[1].length + e)),
        d = a[2] ?? '';
      r.push(`${'#'.repeat(l)}${d === '' ? '' : ` ${d}`}`);
      continue;
    }
    const c = n[s + 1];
    if (c !== void 0 && i.trim() !== '' && Qe.test(c)) {
      const l = c.trim().startsWith('=') ? 1 : 2,
        d = Math.max(1, Math.min(6, l + e));
      (r.push(`${'#'.repeat(d)} ${i.trim()}`), s++);
      continue;
    }
    r.push(i);
  }
  return r.join(`
`);
}
const Lr = ['inline', 'metadata', 'attachment', 'alternate', 'describedby'],
  Bt = [...Lr, 'stylesheet', 'codec', 'review'];
function _(t) {
  const e = t.toLowerCase();
  return Bt.find((n) => n === e) ?? 'inline';
}
function qt(t) {
  const e = t.toLowerCase();
  return Bt.find((n) => n === e) ?? t;
}
function Gt(t) {
  const e = [],
    n = [];
  let r = null;
  for (const o of t) {
    if (o.kind === 'prose') {
      /\S/.test(o.text) && (r = null);
      continue;
    }
    const s = _(o.rel);
    if (!(s === 'stylesheet' || s === 'codec' || s === 'review')) {
      if (s === 'alternate' || s === 'describedby') {
        r ? e.push({ kind: s, nodeId: o.id, targetId: r.id }) : n.push(o.id);
        continue;
      }
      r = s === 'metadata' ? null : o;
    }
  }
  return { associations: e, orphans: n };
}
const Q = {
  'image/jpg': 'image/jpeg',
  'text/json': 'application/json',
  'image/svg': 'image/svg+xml',
  'text/yaml': 'application/yaml',
  'application/x-yaml': 'application/yaml',
  'text/x-markdown': 'text/markdown',
  'text/mermaid': 'text/vnd.mermaid',
  'text/x-graphviz': 'text/vnd.graphviz',
  'text/graphviz': 'text/vnd.graphviz',
  'application/geojson': 'application/geo+json',
  'application/vnd.geo+json': 'application/geo+json',
  'text/tartlet': 'text/vnd.tartlet',
  'text/x-tartlet': 'text/vnd.tartlet',
  'text/datacalc': 'text/vnd.datacalc',
  'text/x-datacalc': 'text/vnd.datacalc',
  'application/datacalc+json': 'application/vnd.datacalc+json',
  'text/rts': 'text/vnd.rts',
  'text/x-rts': 'text/vnd.rts',
  'text/observatory': 'text/vnd.rts',
  'text/r': 'text/vnd.rts',
  'text/x-r': 'text/vnd.rts',
  'text/interview': 'text/vnd.interview',
  'text/x-interview': 'text/vnd.interview',
  'application/interview+json': 'application/vnd.cognotik.interview+json',
};
function C(t) {
  return t?.split(';')[0]?.trim().toLowerCase();
}
function tt(t, e) {
  const n = C(e);
  if (n === void 0) return !1;
  for (const r of t) if (C(r) === n) return !0;
  return !1;
}
function ae(t, e) {
  const n = C(t.resource.type),
    r = n !== void 0 && Object.hasOwn(Q, n) ? Q[n] : void 0;
  return {
    label: t.resource.attributes.get('title') ?? t.resource.attributes.get('filename'),
    type: t.resource.type,
    encoding: t.resource.encoding.join(' '),
    state: e.state,
    ...(e.error ? { error: e.error } : {}),
    size: e.bytes?.length ?? t.resource.payload.length,
    ...(r ? { suggestion: r } : {}),
  };
}
async function Jt(t, e = {}) {
  const n = { ...ke, ...e.limits },
    r = {
      registry: e.registry ?? new Ht(),
      grants: e.grants ?? new K(),
      quota: e.quota ?? new be(n.maxDecodedBytes),
      counter: { resources: t.children.filter((u) => u.kind === 'resource').length },
    },
    o = e.handledTypes ?? /* @__PURE__ */ new Set(['text/markdown']),
    s = e.diagnostics,
    i = (u, h, w) => s?.push({ code: h, message: w, line: u.startLine, nodeId: u.id }),
    a = /* @__PURE__ */ new Map(),
    c = (u) => {
      const h = u.startsWith('res:') ? u.slice(4) : u;
      return Promise.resolve(a.get(h));
    },
    l = (u, h, w) => {
      if (u === void 0) return 0;
      const b = u.trim().toLowerCase();
      if (b === 'auto') {
        const g = Ar(w),
          y = Sr(h);
        return g === 0 || y === null ? 0 : Math.max(0, g + 1 - y);
      }
      const p = Number.parseInt(b, 10);
      return Number.isFinite(p) ? Math.max(-5, Math.min(5, p)) : 0;
    },
    d = async (u, h, w, b) => {
      const p = [];
      for (const g of u.children) {
        if (g.kind === 'prose') {
          p.push(g);
          continue;
        }
        const y = g.resource.encoding[0] === 'uri',
          m = y ? new TextDecoder().decode(g.resource.payload).trim() : void 0;
        let v;
        if (y && m !== void 0 && !g.structuralError) {
          const A = Ue(m, w);
          if (A !== '' && b.has(A)) {
            ((v = {
              state: 'failed',
              error: 'include-cycle',
              detail: `Inclusion cycle detected for ${A}`,
            }),
              i(g, 'include-cycle', v.detail ?? 'Inclusion cycle detected'));
            const S = {
              kind: 'resource',
              node: g,
              result: v,
              fallback: ae(g, v),
            };
            p.push(S);
            continue;
          }
        }
        v = await xr(g, {
          ...r,
          ...(e.uriPolicy ? { uriPolicy: e.uriPolicy } : {}),
          ...(w !== void 0 ? { baseUri: w } : {}),
          resolveCodec: c,
          ...(e.resolveKeys ? { resolveKeys: e.resolveKeys } : {}),
          ...(e.signal ? { signal: e.signal } : {}),
        });
        const x = {
          kind: 'resource',
          node: g,
          result: v,
          ...(v.resolvedUri !== void 0 ? { originUri: v.resolvedUri } : {}),
        };
        if (
          (v.error === 'key-rejected'
            ? i(
                g,
                'key-rejected',
                v.detail
                  ? `Key rejected (${v.detail}); resource remains locked`
                  : 'Key rejected; resource remains locked'
              )
            : v.state === 'failed' &&
              !g.structuralError &&
              v.error &&
              i(
                g,
                v.error,
                v.detail
                  ? `Decoding failed (${v.error}): ${v.detail}`
                  : `Decoding failed: ${v.error}`
              ),
          v.state === 'decoded' &&
            v.bytes !== void 0 &&
            _(g.rel) === 'codec' &&
            (a.set(g.id, v.bytes), g.token !== null && a.set(g.token, v.bytes)),
          v.state === 'decoded' && C(g.resource.type) === 'text/markdown')
        ) {
          const A = v.resolvedUri !== void 0 ? Ue(v.resolvedUri, w) : void 0;
          if (A !== void 0 && b.has(A))
            ((v = {
              state: 'failed',
              error: 'include-cycle',
              detail: `Inclusion cycle detected after redirect to ${A}`,
            }),
              (x.result = v),
              i(g, 'include-cycle', v.detail ?? 'Inclusion cycle detected'));
          else if (h + 1 > n.maxDepth)
            ((v = { state: 'failed', error: 'limit-exceeded' }),
              (x.result = v),
              i(g, 'limit-exceeded', 'Nesting depth limit exceeded'));
          else {
            let S;
            try {
              S = new TextDecoder('utf-8', { fatal: !0 }).decode(v.bytes);
            } catch {
              ((x.result = { state: 'failed', error: 'invalid-utf-8' }),
                i(g, 'invalid-utf-8', 'Nested text/markdown is not valid UTF-8'));
            }
            if (S !== void 0) {
              const E = g.resource.attributes.get('md2-fragment'),
                L = m !== void 0 ? Wt(m).fragment : void 0,
                T = E ?? L;
              if (T !== void 0 && T !== '') {
                const I = $r(S, T);
                I === null
                  ? ((x.result = {
                      state: 'failed',
                      error: 'fragment-not-found',
                      detail: `Fragment "#${T}" not found in included document`,
                    }),
                    i(g, 'fragment-not-found', x.result.detail ?? 'Fragment not found'),
                    (S = void 0))
                  : (S = I);
              }
            }
            if (S !== void 0) {
              const E = l(g.resource.attributes.get('md2-heading-offset'), S, p);
              E !== 0 && (S = Er(S, E));
              const L = G(S, { idPrefix: `${g.id}/`, limits: n, counter: r.counter });
              s?.push(...L.diagnostics);
              const T = new Set(b);
              (A !== void 0 && A !== '' && T.add(A),
                (x.children = await d(L, h + 1, v.resolvedUri ?? w, T)));
            }
          }
        }
        ((x.result.state !== 'decoded' || !tt(o, g.resource.type)) &&
          (x.fallback = ae(g, x.result)),
          p.push(x));
      }
      return p;
    },
    f = /* @__PURE__ */ new Set();
  return (e.baseUri !== void 0 && e.baseUri !== '' && f.add(Ue(e.baseUri)), d(t, 0, e.baseUri, f));
}
function fe(t) {
  const e = [];
  for (const n of t) n.kind === 'resource' && (e.push(n), n.children && e.push(...fe(n.children)));
  return e;
}
function Tr(t) {
  const e = {},
    n = [...t.resource.attributes].sort(([o], [s]) => (o < s ? -1 : o > s ? 1 : 0));
  for (const [o, s] of n) e[o] = s;
  const r = {
    kind: 'resource',
    id: t.id,
    rel: t.rel,
    type: t.resource.type ?? null,
    encoding: [...t.resource.encoding],
    attributes: e,
    token: t.token,
    syntax: t.syntax,
  };
  try {
    r.payload = new TextDecoder('utf-8', { fatal: !0 }).decode(t.resource.payload);
  } catch {
    r.payloadBase64 = B(t.resource.payload);
  }
  return (t.structuralError && (r.error = t.structuralError), r);
}
function Ir(t) {
  return { kind: 'prose', text: t.text };
}
function Zo(t) {
  return t.children.map((e) => (e.kind === 'prose' ? Ir(e) : Tr(e)));
}
function Or(t) {
  return t.map((e) => {
    if (e.kind === 'prose') return Ir(e);
    const n = Tr(e.node);
    return (
      (n.state = e.result.state),
      e.result.error && (n.error = e.result.error),
      e.children && (n.children = Or(e.children)),
      n
    );
  });
}
function Ko(t) {
  return (
    JSON.stringify(t, null, 2) +
    `
`
  );
}
const Xo = /^(0|[1-9]\d{0,2})$/,
  Yo = /^[0-9a-f]{1,4}$/;
function Cr(t) {
  const e = t.split('.');
  if (e.length !== 4) return null;
  const n = [];
  for (const a of e) {
    if (!Xo.test(a)) return null;
    const c = Number(a);
    if (c > 255) return null;
    n.push(c);
  }
  const [r = 0, o = 0, s = 0, i = 0] = n;
  return [r, o, s, i];
}
function ze([t, e, n]) {
  return (
    t === 0 || // "this" network
    t === 10 || // private
    t === 127 || // loopback
    t >= 224 || // multicast, reserved, broadcast
    (t === 100 && e >= 64 && e <= 127) || // carrier-grade NAT
    (t === 169 && e === 254) || // link-local
    (t === 172 && e >= 16 && e <= 31) || // private
    (t === 192 && e === 168) || // private
    (t === 192 && e === 0 && n === 0) || // IETF protocol assignments
    (t === 198 && (e === 18 || e === 19))
  );
}
function jn(t) {
  if (t === '') return [];
  const e = [];
  for (const n of t.split(':')) {
    if (!Yo.test(n)) return null;
    e.push(Number.parseInt(n, 16));
  }
  return e;
}
function Qo(t) {
  let e = t.toLowerCase();
  e.startsWith('[') && e.endsWith(']') && (e = e.slice(1, -1));
  const n = e.indexOf('%');
  n !== -1 && (e = e.slice(0, n));
  const r = /^(.*:)([^:]*\.[^:]*)$/.exec(e);
  if (r) {
    const c = Cr(r[2] ?? '');
    if (!c) return null;
    const l = ((c[0] << 8) | c[1]).toString(16),
      d = ((c[2] << 8) | c[3]).toString(16);
    e = `${r[1] ?? ''}${l}:${d}`;
  }
  const o = e.split('::');
  if (o.length > 2) return null;
  const s = jn(o[0] ?? ''),
    i = o.length === 2 ? jn(o[1] ?? '') : [];
  if (!s || !i) return null;
  if (o.length === 1) return s.length === 8 ? s : null;
  const a = 8 - s.length - i.length;
  return a < 1 ? null : [...s, ...new Array(a).fill(0), ...i];
}
function es(t) {
  const e = (s) => t[s] ?? 0,
    n = (s) => [e(s) >> 8, e(s) & 255, e(s + 1) >> 8, e(s + 1) & 255],
    r = (s, i) => t.slice(s, i).every((a) => a === 0);
  if (r(0, 6)) return !0;
  if ((r(0, 5) && e(5) === 65535) || (e(0) === 100 && e(1) === 65435 && r(2, 6))) return ze(n(6));
  if (e(0) === 8194) return ze(n(1));
  const o = e(0);
  return (
    (o & 65024) === 64512 || // unique local fc00::/7
    (o & 65472) === 65152 || // link-local fe80::/10
    (o & 65472) === 65216 || // deprecated site-local fec0::/10
    (o & 65280) === 65280 || // multicast ff00::/8
    (o === 8193 && (e(1) === 0 || e(1) === 3512))
  );
}
function ts(t) {
  const e = t.trim();
  if (e.includes(':')) {
    const r = Qo(e);
    return r === null || es(r);
  }
  const n = Cr(e);
  return n === null || ze(n);
}
const ns = /* @__PURE__ */ new Set([
    'png',
    'jpg',
    'jpeg',
    'gif',
    'webp',
    'avif',
    'bmp',
    'txt',
    'md',
    'md2',
    'markdown',
    'json',
    'yaml',
    'yml',
    'geojson',
    'csv',
    'tsv',
    'pdf',
    'gz',
    'zip',
    'tar',
    'mp3',
    'mp4',
    'wav',
    'ogg',
    'webm',
    'flac',
  ]),
  Un = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'text/plain': 'txt',
    'text/markdown': 'md',
    'text/csv': 'csv',
    'text/tab-separated-values': 'tsv',
    'application/json': 'json',
    'application/yaml': 'yaml',
    'application/geo+json': 'geojson',
    'application/pdf': 'pdf',
    'application/gzip': 'gz',
    'application/zip': 'zip',
  },
  rs = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
  os = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
function ss(t) {
  return (t.split(/[/\\]/).pop() ?? '')
    .replace(rs, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .slice(0, 200);
}
function nt(t, e) {
  const n = `resource-${t.id.replace(/\//g, '-')}`,
    r = t.resource.attributes.get('filename'),
    o = r === void 0 ? '' : ss(r),
    s = o.lastIndexOf('.'),
    i = s > 0 ? o.slice(s + 1).toLowerCase() : '';
  let a = (s > 0 ? o.slice(0, s) : o).replace(/\./g, '_');
  if ((a === '' && (a = n), os.test(a) && (a = `_${a}`), e === 'raw')) return { name: `${a}.txt` };
  if (i !== '' && ns.has(i)) return { name: `${a}.${i}` };
  const c = C(t.resource.type) ?? '',
    l = Object.hasOwn(Un, c) ? Un[c] : void 0,
    d = `${a}.${l ?? 'bin'}`;
  return i !== '' ? { name: d, requested: o } : { name: d };
}
const is = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
function k(t) {
  return t.replace(/[&<>"']/g, (e) => is[e] ?? e);
}
const as =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:";
function rt(t, e) {
  const n = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${as}">${t}`;
  return `<iframe class="m2-sandbox" sandbox="allow-scripts" referrerpolicy="no-referrer" title="${k(e)}" srcdoc="${k(n)}"></iframe>`;
}
const Vt = 8 * 1024 * 1024,
  St = 1e4,
  At = 256;
function Zt(t) {
  const e = [];
  let n = [],
    r = '',
    o = !1,
    s = !0;
  const i = () => {
    (n.push(r), (r = ''), (s = !0));
  };
  for (let a = 0; a < t.length; a++) {
    const c = t.charAt(a);
    if (o) {
      c !== '"' ? (r += c) : t.charAt(a + 1) === '"' ? ((r += '"'), a++) : (o = !1);
      continue;
    }
    if (c === '"' && s) {
      ((o = !0), (s = !1));
      continue;
    }
    if (c === ',') {
      i();
      continue;
    }
    if (
      c ===
        `
` ||
      c === '\r'
    ) {
      (c === '\r' &&
        t.charAt(a + 1) ===
          `
` &&
        a++,
        i(),
        e.push(n),
        (n = []));
      continue;
    }
    ((r += c), (s = !1));
  }
  return (
    (!s || n.length > 0) && (i(), e.push(n)),
    e.filter((a) => !(a.length === 1 && a[0] === ''))
  );
}
function Kt(t) {
  return t
    .split(/\r\n|\n|\r/)
    .filter((e) => e !== '')
    .map((e) => e.split('	'));
}
function Xt(t) {
  return /;\s*header\s*=\s*"?([A-Za-z]+)"?/i.exec(t ?? '')?.[1]?.toLowerCase() !== 'absent';
}
const cs = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?%?$/;
function Mr(t) {
  const e = t.trim();
  return e !== '' && /\d/.test(e) && cs.test(e);
}
function Yt(t, e) {
  const n = t.reduce((l, d) => Math.max(l, d.length), 0);
  if (n > At) throw new Error(`more than ${At} columns`);
  const r = (l) => Array.from({ length: n }, (d, f) => l[f] ?? ''),
    o = t[0],
    s = e && o !== void 0 ? r(o) : Array.from({ length: n }, (l, d) => `Column ${d + 1}`),
    i = e ? t.slice(1) : t,
    a = i.slice(0, St).map(r),
    c = s.map((l, d) => {
      let f = !1;
      for (const u of a) {
        const h = u[d] ?? '';
        if (h.trim() !== '') {
          if (!Mr(h)) return !1;
          f = !0;
        }
      }
      return f;
    });
  return { head: s, rows: a, numeric: c, omitted: Math.max(0, i.length - St) };
}
function Qt(t, e) {
  if (t.head.length === 0) return '<p class="m2-grid-note">This table is empty.</p>';
  const n = (i) => (t.numeric[i] === !0 ? ' align="right"' : ''),
    r = t.head
      .map(
        (i, a) => `<th${n(a)}${t.numeric[a] === !0 ? ' data-m2-type="number"' : ''}>${k(i)}</th>`
      )
      .join(''),
    o = t.rows.map((i) => `<tr>${i.map((a, c) => `<td${n(c)}>${k(a)}</td>`).join('')}</tr>`),
    s =
      t.omitted > 0
        ? `
<p class="m2-grid-note">Showing the first ${t.rows.length} rows; ${t.omitted} more are not shown.</p>`
        : '';
  return `<table class="m2-grid" data-m2-source="${e}">
<thead>
<tr>${r}</tr>
</thead>
<tbody>
${o.join(`
`)}
</tbody>
</table>${s}`;
}
class ce {
  map = /* @__PURE__ */ new Map();
  constructor(e = []) {
    for (const n of e) this.register(n);
  }
  static key(e, n) {
    return `${e} ${n}`;
  }
  register(e) {
    for (const n of e.types) {
      const r = C(n);
      if (!(r === void 0 || r === ''))
        for (const o of e.capabilities) this.map.set(ce.key(o, r), e);
    }
  }
  get(e, n) {
    const r = C(n);
    return r === void 0 ? void 0 : this.map.get(ce.key(e, r));
  }
  can(e, n) {
    return this.get(e, n) !== void 0;
  }
  /** Type essences that have a handler for `cap`. */
  types(e) {
    const n = /* @__PURE__ */ new Set();
    for (const r of this.map.keys()) {
      const o = r.indexOf(' ');
      r.slice(0, o) === e && n.add(r.slice(o + 1));
    }
    return n;
  }
}
const Rr = new TextDecoder('utf-8'),
  ls = 256 * 1024,
  ds = 256 * 1024;
function jr(t) {
  return new TextDecoder('utf-8', { fatal: !0 }).decode(t);
}
function us(t, e, n, r) {
  const o = r === void 0 ? '' : ` data-m2-engine="${k(r)}"`;
  return `<iframe class="m2-frame" sandbox="allow-scripts" referrerpolicy="no-referrer" src="/sandbox/${k(t)}.html" title="${k(n)}" data-m2-frame="${k(t)}" data-m2-source="${k(e)}"${o}></iframe>`;
}
const Ur = {
    types: ['text/plain'],
    capabilities: ['view'],
    render: (t) => Promise.resolve(`<pre class="m2-text">${k(Rr.decode(t))}</pre>`),
  },
  en = {
    types: ['text/markdown'],
    capabilities: ['view'],
    render: (t, e) => e.children(),
  },
  Nr = {
    types: ['application/json'],
    capabilities: ['view', 'validate'],
    render: (t) =>
      new Promise((e) => {
        const n = JSON.parse(new TextDecoder('utf-8', { fatal: !0 }).decode(t));
        e(`<pre class="m2-json">${k(JSON.stringify(n, null, 2))}</pre>`);
      }),
  },
  zr = {
    types: ['application/yaml'],
    capabilities: ['view'],
    render: (t) => Promise.resolve(`<pre class="m2-yaml">${k(Rr.decode(t))}</pre>`),
  },
  Pr = {
    types: ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml'],
    capabilities: ['view', 'thumbnail'],
    render: (t, e) => {
      const n = e.node?.resource.attributes,
        r = n?.get('title') ?? n?.get('filename') ?? '';
      return Promise.resolve(
        `<img class="m2-image" alt="${k(r)}" src="data:${k(e.type)};base64,${B(t)}">`
      );
    },
  },
  ms = /* @__PURE__ */ new Set([
    'dot',
    'neato',
    'fdp',
    'sfdp',
    'circo',
    'twopi',
    'osage',
    'patchwork',
  ]),
  fs = {
    types: ['text/vnd.graphviz'],
    capabilities: ['view'],
    render: (t, e) =>
      new Promise((n) => {
        const r = jr(t);
        if (r.length > ls) throw new Error('graph too large');
        const o = e.node?.resource.attributes.get('layout'),
          s = o !== void 0 && ms.has(o) ? o : 'dot',
          i = e.node?.resource.attributes.get('title') ?? 'Graphviz graph';
        n(
          `<div class="m2-frame-host m2-diagram m2-graphviz"><pre class="m2-frame-fallback"><code class="language-dot">${k(r)}</code></pre>${us('graphviz', r, i, s)}</div>`
        );
      }),
  },
  hs = {
    types: ['text/vnd.wavedrom'],
    capabilities: ['view'],
    async render(t, e) {
      const n = jr(t);
      if (n.length > ds) throw new Error('diagram too large');
      const { waveToSvg: r } = await Promise.resolve().then(() => Zi),
        o = r(n),
        s = B(new TextEncoder().encode(o)),
        i = e.node?.resource.attributes.get('title') ?? 'WaveDrom diagram';
      return `<div class="m2-wave-block"><img class="m2-wavedrom" alt="${k(i)}" src="data:image/svg+xml;base64,${s}"></div>`;
    },
  },
  Fr = {
    types: ['text/csv', 'text/tab-separated-values'],
    capabilities: ['view', 'validate'],
    render: (t, e) =>
      new Promise((n) => {
        if (t.length > Vt) throw new Error('table too large');
        const r = new TextDecoder('utf-8', { fatal: !0 }).decode(t),
          o = e.type === 'text/tab-separated-values' ? 'tsv' : 'csv',
          s = o === 'tsv' ? Kt(r) : Zt(r);
        n(Qt(Yt(s, Xt(e.node?.resource.type)), o));
      }),
  };
function _r() {
  return new ce([Ur, en, Nr, zr, Pr, Fr]);
}
const Et = {
  mermaid: 'text/vnd.mermaid',
  dot: 'text/vnd.graphviz',
  graphviz: 'text/vnd.graphviz',
  wavedrom: 'text/vnd.wavedrom',
  json: 'application/json',
  math: 'application/x-tex',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  x3d: 'model/x3d+xml',
  geojson: 'application/geo+json',
  plotly: 'application/vnd.plotly.v1+json',
  'vega-lite': 'application/vnd.vegalite.v5+json',
  vegalite: 'application/vnd.vegalite.v5+json',
  tartlet: 'text/vnd.tartlet',
  datacalc: 'text/vnd.datacalc',
  rts: 'text/vnd.rts',
  observatory: 'text/vnd.rts',
  'r-live': 'text/vnd.rts',
  interview: 'text/vnd.interview',
  'interview-json': 'application/vnd.cognotik.interview+json',
};
function tn(t) {
  const e = t.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return Object.hasOwn(Et, e) ? Et[e] : void 0;
}
const Hr = 32,
  ps = 2e3,
  gs = 32,
  bs = 128,
  Be = 4096,
  qe = 'noopener noreferrer nofollow',
  D = /^[ \t]*$/,
  ys = /^( {0,3})(`{3,}|~{3,})(.*)$/,
  ws = /^ {0,3}(`{3,}|~{3,})[ \t]*$/,
  Lt = /^ {0,3}\$\$[ \t]*$/,
  vs = /^ {0,3}\$\$(.+)\$\$[ \t]*$/,
  Dr = /^ {0,3}(#{1,6})(?=[ \t]|$)(.*)$/,
  nn = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/,
  Pe = /^ {0,3}> ?/,
  ks = /^( {0,3})([-+*]|\d{1,9}[.)])(?:( +)(.*))?$/,
  xs = /^ {0,3}(=+|-+)[ \t]*$/,
  $s = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
function Ss(t) {
  const e = /^[ \t]*/.exec(t)?.[0] ?? '';
  if (!e.includes('	')) return t;
  let n = '';
  for (const r of e) n += r === '	' ? ' '.repeat(4 - (n.length % 4)) : ' ';
  return n + t.slice(e.length);
}
function le(t) {
  return /^ */.exec(t)?.[0].length ?? 0;
}
function Nn(t, e) {
  return t.slice(Math.min(e, le(t)));
}
function rn(t) {
  const e = ys.exec(t);
  if (!e) return null;
  const n = e[2] ?? '',
    r = (e[3] ?? '').trim();
  return n.startsWith('`') && r.includes('`')
    ? null
    : { indent: (e[1] ?? '').length, run: n, info: r };
}
function Wr(t, e) {
  const n = ws.exec(t)?.[1];
  return n !== void 0 && n.startsWith(e.charAt(0)) && n.length >= e.length;
}
function As(t) {
  const e = vs.exec(t);
  if (!e) return null;
  const n = (e[1] ?? '').trim();
  return n === '' || n.includes('$$') ? null : n;
}
function on(t) {
  const e = ks.exec(t);
  if (!e) return null;
  const n = (e[1] ?? '').length,
    r = e[2] ?? '';
  let o = (e[3] ?? '').length,
    s = e[4] ?? '';
  s === '' ? (o = 1) : o > 4 && ((s = ' '.repeat(o - 1) + s), (o = 1));
  const i = /\d/.test(r.charAt(0));
  return {
    ordered: i,
    bullet: i ? r.slice(-1) : r,
    start: i ? Number.parseInt(r, 10) : 1,
    col: n + r.length + o,
    content: s,
  };
}
function Fe(t) {
  if (rn(t) !== null || Lt.test(t) || Dr.test(t) || nn.test(t) || Pe.test(t)) return !0;
  const e = on(t);
  return e !== null && e.content.trim() !== '' && (!e.ordered || e.start === 1);
}
function Tt(t) {
  let e = t.trim();
  (e.startsWith('|') && (e = e.slice(1)),
    e.endsWith('|') && !e.endsWith('\\|') && (e = e.slice(0, -1)));
  const n = [];
  let r = '';
  for (let o = 0; o < e.length; o++) {
    const s = e.charAt(o);
    if (s === '\\' && e.charAt(o + 1) === '|') {
      ((r += '|'), o++);
      continue;
    }
    if (s === '|') {
      (n.push(r.trim()), (r = ''));
      continue;
    }
    r += s;
  }
  return (n.push(r.trim()), n);
}
function Es(t) {
  const e = t.startsWith(':'),
    n = t.endsWith(':');
  return e && n ? 'center' : n ? 'right' : e ? 'left' : '';
}
function zn(t, e) {
  if (!t.includes('|') || !e.includes('|') || le(t) >= 4 || !$s.test(e)) return null;
  const n = Tt(t),
    r = Tt(e).map(Es);
  return n.length !== r.length || n.length > bs ? null : { head: n, align: r };
}
function Ls(t, e) {
  const n = t.slice(0, e);
  for (; n.length < e;) n.push('');
  return n;
}
function Br(t, e) {
  return e >= Hr
    ? [
        {
          t: 'p',
          text: t
            .join(
              `
`
            )
            .trim(),
        },
      ]
    : sn(t, e + 1);
}
function Ts(t) {
  let e = null,
    n = !1,
    r = !1;
  for (const o of t) {
    if (e !== null) {
      Wr(o, e) && (e = null);
      continue;
    }
    if (D.test(o)) {
      r && (n = !0);
      continue;
    }
    if (n && le(o) === 0) return !0;
    ((n = !1), (r = !0));
    const s = rn(o);
    s && (e = s.run);
  }
  return !1;
}
function Is(t, e, n, r) {
  const o = [];
  let s = [n.content],
    i = n.col,
    a = !1,
    c = !1,
    l = e + 1;
  for (; l < t.length;) {
    const u = t[l] ?? '';
    if (D.test(u)) {
      (s.push(''), (a = !0), l++);
      continue;
    }
    if (le(u) >= i) {
      (s.push(u.slice(i)), (a = !1), l++);
      continue;
    }
    const h = nn.test(u) ? null : on(u);
    if (h?.ordered === n.ordered && h.bullet === n.bullet) {
      (a && (c = !0), o.push(s), (s = [h.content]), (i = h.col), (a = !1), l++);
      continue;
    }
    const w = s.at(-1);
    if (!a && w !== void 0 && !D.test(w) && !Fe(u)) {
      (s.push(u), l++);
      continue;
    }
    break;
  }
  o.push(s);
  const d = o.map((u) => {
      const h = [...u];
      for (; h.length > 0 && D.test(h.at(-1) ?? '');) h.pop();
      return h;
    }),
    f = !c && !d.some(Ts);
  return {
    block: {
      t: 'list',
      ordered: n.ordered,
      start: n.start,
      tight: f,
      items: d.map((u) => Br(u, r)),
    },
    next: l,
  };
}
function sn(t, e) {
  const n = [],
    r = (s) => t[s] ?? '';
  let o = 0;
  for (; o < t.length;) {
    const s = r(o);
    if (D.test(s)) {
      o++;
      continue;
    }
    const i = o,
      a = rn(s);
    if (a) {
      const b = [];
      for (o++; o < t.length && !Wr(r(o), a.run);) (b.push(Nn(r(o), a.indent)), o++);
      (o++,
        n.push({
          t: 'code',
          info: a.info,
          body: b.join(`
`),
          fenced: !0,
          line: i,
        }));
      continue;
    }
    if (Lt.test(s)) {
      const b = [];
      for (o++; o < t.length && !Lt.test(r(o));) (b.push(r(o)), o++);
      (o++,
        n.push({
          t: 'math',
          body: b.join(`
`),
          line: i,
        }));
      continue;
    }
    const c = As(s);
    if (c !== null) {
      (n.push({ t: 'math', body: c, line: i }), o++);
      continue;
    }
    if (le(s) >= 4) {
      const b = [];
      for (; o < t.length && (le(r(o)) >= 4 || D.test(r(o)));) (b.push(Nn(r(o), 4)), o++);
      for (; b.length > 0 && D.test(b.at(-1) ?? '');) b.pop();
      n.push({
        t: 'code',
        info: '',
        body: b.join(`
`),
        fenced: !1,
        line: i,
      });
      continue;
    }
    const l = Dr.exec(s);
    if (l) {
      const b = (l[2] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim();
      (n.push({ t: 'h', level: (l[1] ?? '#').length, text: b, line: i }), o++);
      continue;
    }
    if (nn.test(s)) {
      (n.push({ t: 'hr', line: i }), o++);
      continue;
    }
    if (Pe.test(s)) {
      const b = [];
      for (; o < t.length;) {
        const p = r(o);
        if (Pe.test(p)) {
          (b.push(p.replace(Pe, '')), o++);
          continue;
        }
        const g = b.at(-1);
        if (g !== void 0 && !D.test(g) && !D.test(p) && !Fe(p)) {
          (b.push(p), o++);
          continue;
        }
        break;
      }
      n.push({ t: 'quote', children: Br(b, e), line: i });
      continue;
    }
    const d = on(s);
    if (d) {
      const b = Is(t, o, d, e);
      (n.push({ ...b.block, line: i }), (o = b.next));
      continue;
    }
    const f = zn(s, r(o + 1));
    if (f) {
      o += 2;
      const b = [];
      for (; o < t.length;) {
        const p = r(o);
        if (D.test(p) || Fe(p)) break;
        (b.push(Ls(Tt(p), f.head.length)), o++);
      }
      n.push({ t: 'table', align: f.align, head: f.head, rows: b, line: i });
      continue;
    }
    const u = [s.replace(/^[ \t]+/, '')];
    let h = null;
    for (o++; o < t.length;) {
      const b = r(o);
      if (D.test(b)) break;
      const p = xs.exec(b);
      if (p) {
        ((h = (p[1] ?? '=').startsWith('=') ? 1 : 2), o++);
        break;
      }
      if (zn(b, r(o + 1)) !== null || Fe(b)) break;
      (u.push(b.replace(/^[ \t]+/, '')), o++);
    }
    const w = u
      .join(
        `
`
      )
      .replace(/[ \t]+$/, '');
    n.push(h === null ? { t: 'p', text: w, line: i } : { t: 'h', level: h, text: w, line: i });
  }
  return n;
}
const Os = /[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/,
  Cs = /\\([\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e])/g,
  Pn = /[\\`<&!\x5b*_~$\n]/g,
  Fn = /<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*)>/y,
  _n =
    /<([A-Za-z0-9.!#$%&'*+\x2f=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)>/y,
  Hn = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,31}));/y,
  Ge = /\s/,
  Ms = /[\p{P}\p{S}]/u,
  Rs = /* @__PURE__ */ new Map([
    ['amp', '&'],
    ['lt', '<'],
    ['gt', '>'],
    ['quot', '"'],
    ['apos', "'"],
    ['nbsp', ' '],
    ['copy', '©'],
    ['reg', '®'],
    ['hellip', '…'],
    ['mdash', '—'],
    ['ndash', '–'],
  ]),
  js = /* @__PURE__ */ new Set(['http', 'https', 'mailto']);
function ye(t) {
  const e = t.trim();
  if (/[\u0000-\u001f\u007f]/.test(e)) return null;
  const n = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(e)?.[1];
  return n !== void 0 && !js.has(n.toLowerCase()) ? null : e.replace(/ /g, '%20');
}
function Dn(t) {
  return t.replace(Cs, '$1');
}
function _e(t, e, n) {
  let r = e;
  for (; t.charAt(r) === n;) r++;
  return r - e;
}
function Wn(t) {
  return t === '' || Ge.test(t) ? 'ws' : Ms.test(t) ? 'punct' : 'other';
}
function Us(t) {
  const [, e, n, r] = t;
  if (r !== void 0) return Rs.get(r) ?? null;
  const o = e !== void 0 ? Number.parseInt(e, 10) : Number.parseInt(n ?? '', 16);
  return o === 0 || o > 1114111 || (o >= 55296 && o <= 57343) ? '�' : String.fromCodePoint(o);
}
function Ns(t) {
  const e = /* @__PURE__ */ new Map();
  for (let r = 0; r < t.length;) {
    if (t.charAt(r) !== '`') {
      r++;
      continue;
    }
    const o = _e(t, r, '`'),
      s = e.get(o);
    (s ? s.push(r) : e.set(o, [r]), (r += o));
  }
  const n = /* @__PURE__ */ new Map();
  return (r, o) => {
    const s = e.get(r);
    if (!s) return -1;
    let i = n.get(r) ?? 0;
    for (; i < s.length && (s[i] ?? 1 / 0) < o;) i++;
    return (n.set(r, i), s[i] ?? -1);
  };
}
function zs(t) {
  const e = /* @__PURE__ */ new Map(),
    n = [];
  for (let r = 0; r < t.length; r++) {
    const o = t.charAt(r);
    if (o === '\\') {
      r++;
      continue;
    }
    if (o === '[') n.push(r);
    else if (o === ']') {
      const s = n.pop();
      s !== void 0 && e.set(s, r);
    }
  }
  return e;
}
function ft(t, e) {
  let n = e;
  for (
    ;
    n < t.length &&
    ` 	
`.includes(t.charAt(n));
  )
    n++;
  return n;
}
function Ps(t, e) {
  let n = ft(t, e + 1),
    r;
  if (t.charAt(n) === '<') {
    const a = Math.min(t.length, n + 1 + Be);
    let c = n + 1;
    for (; c < a && t.charAt(c) !== '>';) {
      const l = t.charAt(c);
      if (
        l ===
          `
` ||
        l === '<'
      )
        return null;
      c += l === '\\' ? 2 : 1;
    }
    if (c >= a) return null;
    ((r = t.slice(n + 1, c)), (n = c + 1));
  } else {
    const a = n;
    let c = 0;
    for (; n < t.length;) {
      const l = t.charAt(n);
      if (l === '\\' && n + 1 < t.length) {
        n += 2;
        continue;
      }
      if (Ge.test(l)) break;
      if (l === '(') {
        if ((c++, c > gs)) return null;
      } else if (l === ')') {
        if (c === 0) break;
        c--;
      }
      n++;
    }
    if (c !== 0) return null;
    r = t.slice(a, n);
  }
  const o = n;
  n = ft(t, n);
  let s;
  const i = t.charAt(n);
  if (n > o && (i === '"' || i === "'" || i === '(')) {
    const a = i === '(' ? ')' : i,
      c = Math.min(t.length, n + 1 + Be);
    let l = n + 1;
    for (; l < c && t.charAt(l) !== a;) l += t.charAt(l) === '\\' ? 2 : 1;
    if (l >= c) return null;
    ((s = Dn(t.slice(n + 1, l))), (n = ft(t, l + 1)));
  }
  return t.charAt(n) !== ')' ? null : { dest: Dn(r), title: s, end: n + 1 };
}
function It(t) {
  return t === void 0 ? '' : ` title="${k(t)}"`;
}
function Fs(t, e) {
  if (t.charAt(e + 1) === '$') {
    const i = e + 2,
      a = Math.min(t.length, i + Be);
    let c = i;
    for (; c < a;) {
      const l = t.charAt(c);
      if (l === '\\' && c + 1 < a) {
        c += 2;
        continue;
      }
      if (l === '$' && t.charAt(c + 1) === '$') {
        const d = t.slice(i, c).trim();
        return d === '' ? null : { tex: d, display: !0, end: c + 2 };
      }
      c++;
    }
    return null;
  }
  const n = t.charAt(e + 1);
  if (n === '' || Ge.test(n)) return null;
  const r = e + 1,
    o = Math.min(t.length, r + Be);
  let s = r;
  for (; s < o;) {
    const i = t.charAt(s);
    if (i === '\\' && s + 1 < o) {
      s += 2;
      continue;
    }
    if (i === '$') {
      const a = t.charAt(s - 1),
        c = t.charAt(s + 1);
      return a !== '' && !Ge.test(a) && c !== '$' && !/[0-9]/.test(c)
        ? { tex: t.slice(r, s), display: !1, end: s + 1 }
        : null;
    }
    s++;
  }
  return null;
}
function _s(t, e, n, r, o) {
  const s = se(t, n + 1, !1, r, o),
    i = ye(e.dest);
  return i === null ? s : `<a href="${k(i)}"${It(e.title)} rel="${qe}">${s}</a>`;
}
function Hs(t, e, n, r, o) {
  const s = se(t, n + 1, !1, r).replace(/<[^>]*>/g, ''),
    i = s === '' ? k(e.dest) : s,
    a = ye(e.dest);
  if (a === null) return `<span class="m2-prose-image">${i}</span>`;
  if (o !== void 0) {
    const c = o(a);
    if (c !== null && ye(c) !== null)
      return `<img class="m2-image" src="${k(c)}" alt="${s}"${It(e.title)} loading="lazy">`;
  }
  return `<a class="m2-prose-image" href="${k(a)}"${It(e.title)} rel="${qe}">${i}</a>`;
}
function Ds(t) {
  let e = 0;
  for (; e < t.length;) {
    const n = t[e];
    if (n?.k !== 'delim' || !n.close || n.n === 0) {
      e++;
      continue;
    }
    let r = e - 1,
      o;
    for (; r >= 0; r--) {
      const c = t[r];
      if (
        !(c?.k !== 'delim' || c.ch !== n.ch || !c.open || c.n === 0) &&
        !(
          n.ch !== '~' &&
          (c.close || n.open) &&
          (c.orig + n.orig) % 3 === 0 &&
          !(c.orig % 3 === 0 && n.orig % 3 === 0)
        )
      ) {
        o = c;
        break;
      }
    }
    if (!o) {
      e++;
      continue;
    }
    const s = n.ch === '~',
      i = s || (o.n >= 2 && n.n >= 2) ? 2 : 1;
    ((o.n -= i), (n.n -= i));
    const a = s ? 'del' : i === 2 ? 'strong' : 'em';
    for (let c = r + 1; c < e; c++) {
      const l = t[c];
      l?.k === 'delim' && (t[c] = { k: 'text', s: l.ch.repeat(l.n) });
    }
    (t.splice(e, 0, { k: 'html', s: `</${a}>` }),
      t.splice(r + 1, 0, { k: 'html', s: `<${a}>` }),
      (e += 2),
      o.n === 0 && (t.splice(r, 1), e--),
      n.n === 0 && t.splice(e, 1));
  }
}
function se(t, e, n, r, o) {
  const s = [];
  let i = '';
  const a = () => {
      i !== '' && (s.push({ k: 'text', s: i }), (i = ''));
    },
    c = (h) => {
      (a(), s.push({ k: 'html', s: h }));
    },
    l = Ns(t),
    d = e < Hr ? zs(t) : /* @__PURE__ */ new Map();
  let f = 0,
    u = 0;
  for (; u < t.length;) {
    const h = t.charAt(u);
    if (h === '\\') {
      const p = t.charAt(u + 1);
      if (
        p ===
        `
`
      ) {
        ((i = i.replace(/ +$/, '')),
          c(`<br>
`),
          (u += 2));
        continue;
      }
      if (p !== '' && Os.test(p)) {
        ((i += p), (u += 2));
        continue;
      }
      ((i += h), u++);
      continue;
    }
    if (h === '`') {
      const p = _e(t, u, '`'),
        g = l(p, u + p);
      if (g !== -1) {
        let y = t.slice(u + p, g).replace(/\n/g, ' ');
        (y.length >= 2 &&
          y.startsWith(' ') &&
          y.endsWith(' ') &&
          y.trim() !== '' &&
          (y = y.slice(1, -1)),
          c(`<code>${k(y)}</code>`),
          (u = g + p));
        continue;
      }
      ((i += '`'.repeat(p)), (u += p));
      continue;
    }
    if (h === '$') {
      const p = Fs(t, u);
      if (p) {
        (c(r(p.tex, p.display)), (u = p.end));
        continue;
      }
      const g = _e(t, u, '$');
      ((i += '$'.repeat(g)), (u += g));
      continue;
    }
    if (h === '<') {
      Fn.lastIndex = u;
      const p = Fn.exec(t);
      if (p) {
        const y = p[1] ?? '',
          m = ye(y);
        (m === null ? (i += p[0]) : c(`<a href="${k(m)}" rel="${qe}">${k(y)}</a>`),
          (u += p[0].length));
        continue;
      }
      _n.lastIndex = u;
      const g = _n.exec(t);
      if (g) {
        const y = g[1] ?? '';
        (c(`<a href="mailto:${k(y)}" rel="${qe}">${k(y)}</a>`), (u += g[0].length));
        continue;
      }
      ((i += h), u++);
      continue;
    }
    if (h === '&') {
      Hn.lastIndex = u;
      const p = Hn.exec(t),
        g = p ? Us(p) : null;
      if (p && g !== null) {
        ((i += g), (u += p[0].length));
        continue;
      }
      ((i += h), u++);
      continue;
    }
    if (h === '[' || (h === '!' && t.charAt(u + 1) === '[')) {
      const p = h === '!',
        g = p ? u + 1 : u,
        y = d.get(g);
      if ((p || n) && y !== void 0 && t.charAt(y + 1) === '(') {
        const m = Ps(t, y + 1);
        if (m) {
          const v = t.slice(g + 1, y);
          (c(p ? Hs(v, m, e, r, o) : _s(v, m, e, r, o)), (u = m.end));
          continue;
        }
      }
      ((i += h), u++);
      continue;
    }
    if (h === '*' || h === '_' || h === '~') {
      const p = _e(t, u, h);
      if (h === '~' && p !== 2) {
        ((i += h.repeat(p)), (u += p));
        continue;
      }
      const g = Wn(u === 0 ? '' : t.charAt(u - 1)),
        y = Wn(t.charAt(u + p)),
        m = y !== 'ws' && (y !== 'punct' || g !== 'other'),
        v = g !== 'ws' && (g !== 'punct' || y !== 'other'),
        x = h === '*' ? '*' : h === '_' ? '_' : '~',
        A = x === '_' ? m && (!v || g === 'punct') : m,
        S = x === '_' ? v && (!m || y === 'punct') : v;
      (a(), s.push({ k: 'delim', ch: x, n: p, orig: p, open: A, close: S }), f++, (u += p));
      continue;
    }
    if (
      h ===
      `
`
    ) {
      const p = / {2,}$/.test(i);
      ((i = i.replace(/ +$/, '')),
        p
          ? c(`<br>
`)
          : (i += `
`),
        u++);
      continue;
    }
    Pn.lastIndex = u + 1;
    const w = Pn.exec(t),
      b = w ? w.index : t.length;
    ((i += t.slice(u, b)), (u = b));
  }
  return (
    a(),
    f <= ps && Ds(s),
    s.map((h) => (h.k === 'html' ? h.s : h.k === 'text' ? k(h.s) : k(h.ch.repeat(h.n)))).join('')
  );
}
function xe(t, e) {
  const n = t.split(/\s+/)[0] ?? '';
  return `<pre><code${n === '' ? '' : ` class="language-${k(n)}"`}>${k(e)}</code></pre>`;
}
function q(t, e) {
  return e
    ? `<pre><code class="language-math">${k(t)}</code></pre>`
    : `<code class="language-math m2-math-inline">${k(t)}</code>`;
}
const Ws = (t, e) => Promise.resolve(xe(t, e));
function qr(t, e, n, r, o) {
  switch (t.t) {
    case 'p': {
      const s = se(t.text, 0, !0, n, o);
      return r ? s : `<p>${s}</p>`;
    }
    case 'h':
      return `<h${t.level}>${se(t.text, 0, !0, n, o)}</h${t.level}>`;
    case 'hr':
      return '<hr>';
    case 'code':
      return t.fenced ? e(t) : `<pre><code>${k(t.body)}</code></pre>`;
    case 'math':
      return n(t.body, !0);
    case 'quote':
      return `<blockquote>
${Bn(t.children, e, n, !1, o)}
</blockquote>`;
    case 'list': {
      const s = t.ordered ? 'ol' : 'ul',
        i = t.ordered && t.start !== 1 ? ` start="${t.start}"` : '',
        a = t.items.map((c) => `<li>${Bn(c, e, n, t.tight, o)}</li>`);
      return `<${s}${i}>
${a.join(`
`)}
</${s}>`;
    }
    case 'table': {
      const s = (l, d, f) => `<${l}${f ? ` align="${f}"` : ''}>${se(d, 0, !0, n, o)}</${l}>`,
        i = (l, d) => `<tr>
${l.map((f, u) => s(d, f, t.align[u])).join(`
`)}
</tr>`,
        a = `<thead>
${i(t.head, 'th')}
</thead>`,
        c =
          t.rows.length === 0
            ? ''
            : `
<tbody>
${t.rows.map((l) => i(l, 'td')).join(`
`)}
</tbody>`;
      return `<table>
${a}${c}
</table>`;
    }
  }
}
function Bn(t, e, n, r, o) {
  return t.map((s) => qr(s, e, n, r, o)).join(`
`);
}
function Ot(t, e = []) {
  for (const n of t)
    if (n.t === 'code') n.fenced && e.push(n);
    else if (n.t === 'quote') Ot(n.children, e);
    else if (n.t === 'list') for (const r of n.items) Ot(r, e);
  return e;
}
function Gr(t) {
  return t.split(/\r?\n/).map(Ss);
}
function He(t, e, n, r) {
  return t.map((o) => {
    const s = qr(o, e, n, !1, r),
      i = o.line === void 0 ? {} : { line: o.line };
    return o.t === 'h' ? { html: s, heading: o.level, ...i } : { html: s, ...i };
  });
}
function qn(t, e) {
  return `${e ? 'D' : 'I'}:${t}`;
}
async function an(t, e = {}) {
  const n = sn(Gr(t), 0),
    r = e.fence ?? Ws,
    o = /* @__PURE__ */ new Map();
  for (const i of Ot(n)) o.set(i, await r(i.info, i.body));
  const s = (i) => o.get(i) ?? xe(i.info, i.body);
  if (e.math !== void 0 && t.includes('$')) {
    const i = /* @__PURE__ */ new Map(),
      a = He(
        n,
        s,
        (l, d) => {
          const f = qn(l, d);
          return (i.has(f) || i.set(f, { tex: l, display: d }), q(l, d));
        },
        e.resolveImage
      );
    if (i.size === 0) return a;
    const c = /* @__PURE__ */ new Map();
    for (const [l, { tex: d, display: f }] of i) c.set(l, await e.math(d, f));
    return He(n, s, (l, d) => c.get(qn(l, d)) ?? q(l, d), e.resolveImage);
  }
  return He(n, s, q, e.resolveImage);
}
function cn(t, e = {}) {
  const n = e.fence ?? xe,
    r = e.math ?? q;
  return He(sn(Gr(t), 0), (o) => n(o.info, o.body), r, e.resolveImage);
}
async function Bs(t, e = {}) {
  return (await an(t, e)).map((n) => n.html).join(`
`);
}
function qs(t, e = {}) {
  return cn(t, e).map((n) => n.html).join(`
`);
}
function Ct(t, e = {}) {
  return se(t, 0, !0, e.math ?? q, e.resolveImage);
}
const Gs = /* @__PURE__ */ new Set(['', 'true', 'sections', 'headings']);
function $e(t) {
  const e = t.get('md2-tabs');
  if (e === void 0) return null;
  const n = e.trim();
  return n.toLowerCase() === 'false' || n.toLowerCase() === 'off' ? null : n;
}
function Jr(t) {
  return !Gs.has(t.toLowerCase());
}
function Js(t) {
  return t
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
function Vr(t, e) {
  const n = Js(t.replace(/<[^>]*>/g, '')).trim();
  return n === '' ? e : n;
}
function ln(t) {
  const e = /* @__PURE__ */ new Map(),
    n = /* @__PURE__ */ new Set();
  let r = null,
    o = [];
  const s = () => {
    if (r !== null && o.length >= 2) {
      const i = o[0];
      if (i !== void 0) {
        e.set(i, { group: r, ids: o });
        for (const a of o) n.add(a);
      }
    }
    ((r = null), (o = []));
  };
  for (const i of t) {
    if (i.kind === 'prose') {
      i.nonBlank === !0 && s();
      continue;
    }
    if (i.suppressed === !0 || i.rel === 'stylesheet' || i.rel === 'metadata') continue;
    const a = i.tabs ?? null;
    a !== null && Jr(a) && i.id !== void 0
      ? r === a
        ? o.push(i.id)
        : (s(), (r = a), (o = [i.id]))
      : s();
  }
  return (s(), { runsByFirstId: e, memberIds: n });
}
function dn(t, e, n) {
  return t.get('title') ?? t.get('filename') ?? e ?? `Tab ${n + 1}`;
}
function ot(t, e = {}) {
  if (t.length === 0) return '';
  let n = e.activeIndex;
  if (n === void 0 || n < 0 || n >= t.length) {
    const a = t.findIndex((c) => c.defaultOn === !0);
    n = a >= 0 ? a : 0;
  }
  const r =
      e.group !== void 0 && e.group !== ''
        ? ` group="${k(e.group)}" data-m2-tabs="${k(e.group)}"`
        : ' data-m2-tabs=""',
    o = e.label ?? (e.group !== void 0 && e.group !== '' ? e.group : 'Tabs'),
    s = t
      .map((a, c) => {
        const l = c === n,
          d = `m2-tab-${a.id}`,
          f = `m2-panel-${a.id}`,
          u = a.state !== void 0 ? ` data-state="${k(a.state)}"` : '';
        return `<button type="button" class="m2-tab" role="tab" id="${k(d)}" aria-selected="${l ? 'true' : 'false'}" aria-controls="${k(f)}" tabindex="${l ? '0' : '-1'}" data-m2-tab-index="${c}"${u}>${k(a.label)}</button>`;
      })
      .join(''),
    i = t.map((a, c) => {
      const l = c === n,
        d = `m2-tab-${a.id}`,
        f = `m2-panel-${a.id}`,
        u = l ? ' data-m2-active="true"' : ' hidden';
      return `<md2-tabpanel role="tabpanel" id="${k(f)}" aria-labelledby="${k(d)}" tabindex="0"${u}>${a.html}</md2-tabpanel>`;
    }).join(`
`);
  return `<md2-tabs${r}>
<md2-tablist role="tablist" aria-label="${k(o)}">${s}</md2-tablist>
${i}
</md2-tabs>`;
}
function X(t) {
  const e = [],
    n = [];
  for (const r of t) {
    if (r.heading !== void 0) {
      for (; (n.at(-1) ?? 0) >= r.heading;) (e.push('</md2-section>'), n.pop());
      (e.push(`<md2-section level="${r.heading}">`), n.push(r.heading));
    }
    e.push(r.html);
  }
  return (
    e.push(...n.map(() => '</md2-section>')),
    e.join(`
`)
  );
}
function un(t, e) {
  let n = 1 / 0;
  for (const c of t) c.heading !== void 0 && c.heading < n && (n = c.heading);
  if (!Number.isFinite(n)) return X(t);
  const r = [],
    o = [];
  for (const c of t) c.heading === n ? o.push([c]) : o.length === 0 ? r.push(c) : o.at(-1)?.push(c);
  if (o.length < 2) return X(t);
  const s = o.map((c, l) => {
    const d = c[0],
      f = d ? Vr(d.html, `Tab ${l + 1}`) : `Tab ${l + 1}`,
      u = X(c).replace(/^<md2-section /, '<md2-section data-m2-tab-heading ');
    return { id: `${e.idPrefix}-s${l}`, label: f, html: u };
  });
  let i;
  if (e.defaultTab !== void 0 && e.defaultTab !== '') {
    const c = e.defaultTab.trim(),
      l = /^\d+$/.test(c) ? Number.parseInt(c, 10) - 1 : -1;
    if (l >= 0 && l < s.length) i = l;
    else {
      const d = c.toLowerCase(),
        f = s.findIndex((u) => u.label.toLowerCase() === d);
      f >= 0 && (i = f);
    }
  }
  const a = ot(s, {
    ...(e.group !== void 0 ? { group: e.group } : {}),
    ...(e.label !== void 0 ? { label: e.label } : {}),
    ...(i !== void 0 ? { activeIndex: i } : {}),
  });
  return r.length === 0
    ? a
    : `${X(r)}
${a}`;
}
const Zr = new TextEncoder();
function Vs(t, e) {
  return t.replace(/^<([A-Za-z][A-Za-z0-9-]*)/, `<$1 data-m2-line="${e}"`);
}
function mn(t) {
  const e = t.state === 'locked' ? '🔒' : t.state === 'decoded' ? '📄' : '⚠️',
    n = t.error === void 0 ? t.state : `${t.state}: ${t.error}`,
    r = [t.type ?? '(no type)', t.encoding, n, `${t.size} bytes`]
      .filter((i) => i !== '')
      .join(' · '),
    o = [t.label, r].filter((i) => i !== void 0 && i !== '').join(' · '),
    s =
      t.suggestion === void 0
        ? ''
        : ` <span class="m2-hint">Did you mean <code>${k(t.suggestion)}</code>?</span>`;
  return `<md2-fallback role="group" aria-label="${k(o)}"><md2-label>${k(t.label ?? '')}</md2-label><md2-detail><span aria-hidden="true">${e}</span> ${k(r)}${s}</md2-detail></md2-fallback>`;
}
function Zs(t, e) {
  return t.result.state === 'decoded' && e.can('view', t.node.resource.type);
}
function De(t, e) {
  const n = ae(t.node, t.result),
    r = e ?? n.error;
  return { html: mn(r === void 0 ? n : { ...n, error: r }), ...(r === void 0 ? {} : { error: r }) };
}
function Ks(t) {
  const e = ae(t.node, t.result);
  if (e.state !== 'decoded') return De(t);
  const n = nt(t.node, 'decoded').name;
  return {
    html: `<md2-view><div class="m2-attachment" data-m2-save-name="${k(n)}">📎 ${k(e.label ?? n)} · ${k(e.type ?? '(no type)')} · ${e.size} bytes</div></md2-view>`,
  };
}
async function Xs(t, e, n, r, o) {
  const { node: s, result: i } = t;
  if (n === 'metadata' || n === 'stylesheet' || n === 'codec' || n === 'review')
    return i.state === 'decoded' ? { html: '<md2-view></md2-view>' } : De(t);
  if (n === 'attachment') return Ks(t);
  const a = C(s.resource.type),
    c = i.state === 'decoded' ? e.handlers.get('view', s.resource.type) : void 0;
  if (c === void 0 || i.bytes === void 0 || a === void 0) return De(t);
  const l = s.resource.attributes,
    d = o ? null : $e(l),
    f = l.get('title'),
    u = l.get('md2-default'),
    h =
      d !== null
        ? {
            idPrefix: s.id,
            ...(d !== '' &&
            d.toLowerCase() !== 'true' &&
            d.toLowerCase() !== 'sections' &&
            d.toLowerCase() !== 'headings'
              ? { group: d }
              : {}),
            ...(f !== void 0 ? { label: f } : {}),
            ...(u !== void 0 ? { defaultTab: u } : {}),
          }
        : void 0,
    w = t.originUri,
    b = () =>
      Kr(
        t.children ?? [],
        e,
        w !== void 0 ? ` data-m2-source-uri="${k(w)}"` : '',
        w !== void 0 ? 0 : r + s.startLine + 1,
        h,
        w
      );
  if (a === 'text/markdown' && t.children !== void 0) return { html: await b() };
  try {
    const p = await c.render(i.bytes, { type: a, node: s, children: b });
    return {
      html: `<md2-view>${c.sandbox === !0 ? rt(p, s.resource.attributes.get('title') ?? a) : p}</md2-view>`,
    };
  } catch (p) {
    return (e.onHandlerError?.({ node: s, type: a, error: p }), De(t, 'handler-error'));
  }
}
async function Ys(t, e, n) {
  const r = t.split(/\s+/)[0] ?? '',
    o = tn(r),
    s = o === void 0 ? void 0 : n.handlers.get('view', o);
  if (s !== void 0 && o !== void 0)
    try {
      const a = await s.render(Zr.encode(e), { type: o, children: () => Promise.resolve('') });
      return s.sandbox === !0 ? rt(a, r) : a;
    } catch (a) {
      n.onHandlerError?.({ type: o, error: a, fence: !0 });
    }
  if (n.codeFence !== void 0 && r !== '')
    try {
      const a = await n.codeFence(r, e, t);
      if (a !== null) return a;
    } catch {}
  return `<pre><code${r === '' ? '' : ` class="language-${k(r)}"`}>${k(e)}</code></pre>`;
}
async function Qs(t, e, n) {
  const r = 'application/x-tex',
    o = n.handlers.get('view', r);
  if (o !== void 0)
    try {
      const s = await o.render(Zr.encode(t), {
        type: r,
        inline: !e,
        children: () => Promise.resolve(''),
      });
      return o.sandbox === !0 ? rt(s, 'math') : s;
    } catch (s) {
      n.onHandlerError?.({ type: r, error: s, fence: !0 });
    }
  return q(t, e);
}
function ei(t) {
  return t.map(([e, n]) => ` ${e}="${k(n)}"`).join('');
}
function ti(t, e, n, r) {
  const o = e.node.resource,
    s = o.attributes,
    i = [
      ['id', `m2-${t.node.id}`],
      ['data-m2-id', t.node.id],
    ];
  o.type !== void 0 && i.push(['type', o.type]);
  const a = C(o.type);
  a !== void 0 && a !== '' && i.push(['essence', a]);
  const c = s.get('encoding');
  (c !== void 0 && i.push(['encoding', c]),
    i.push(['rel', qt(t.node.rel)]),
    i.push(['state', e.result.state]),
    r !== void 0 && i.push(['error', r]));
  for (const d of ['title', 'filename']) {
    const f = s.get(d);
    f !== void 0 && i.push([d, f]);
  }
  const l = s.get('md2-class');
  return (l !== void 0 && i.push(['class', l]), i.push(['data-m2-rel', n]), i);
}
async function ni(t, e, n, r) {
  const { associations: o, orphans: s } = Gt(t.map((m) => (m.kind === 'prose' ? m : m.node))),
    i = new Set(s),
    a = /* @__PURE__ */ new Map();
  for (const m of t) m.kind === 'resource' && a.set(m.node.id, m);
  const c = /* @__PURE__ */ new Map(),
    l = /* @__PURE__ */ new Map(),
    d = /* @__PURE__ */ new Map(),
    f = /* @__PURE__ */ new Set();
  for (const m of o)
    if (m.kind === 'alternate') {
      const v = a.get(m.nodeId);
      v && (c.set(m.targetId, [...(c.get(m.targetId) ?? []), v]), f.add(m.nodeId));
    } else
      (l.set(m.targetId, [...(l.get(m.targetId) ?? []), m.nodeId]), d.set(m.nodeId, m.targetId));
  const u = t.map((m) => {
      if (m.kind === 'prose') return { kind: 'prose', nonBlank: /\S/.test(m.text) };
      const v = m.node.id,
        x = i.has(v) ? 'inline' : _(m.node.rel);
      return {
        kind: 'resource',
        id: v,
        rel: x,
        suppressed: f.has(v),
        tabs: $e(m.node.resource.attributes),
      };
    }),
    { runsByFirstId: h, memberIds: w } = ln(u),
    b = async (m, v) => {
      const x = m.node.id,
        A = i.has(x) ? 'inline' : _(m.node.rel),
        E =
          (A === 'metadata' || A === 'stylesheet' || A === 'codec' || A === 'review'
            ? [m]
            : [m, ...(c.get(x) ?? [])]
          ).find((j) => Zs(j, e.handlers)) ?? m,
        L = await Xs(E, e, A, n, v),
        T = ti(m, E, A, L.error);
      (e.sourceLines &&
        (r !== void 0
          ? (T.push(['data-m2-source-uri', r]),
            T.push(['data-m2-source-line', String(m.node.startLine)]))
          : T.push(['data-m2-line', String(n + m.node.startLine)])),
        E !== m && T.push(['data-m2-shown', E.node.id]));
      const I = d.get(x);
      I !== void 0 && (T.push(['role', 'note']), T.push(['data-m2-describes', I]));
      const O = l.get(x);
      return (
        O && T.push(['aria-describedby', O.map((j) => `m2-${j}`).join(' ')]),
        { html: `<md2-resource${ei(T)}>${L.html}</md2-resource>`, shown: E }
      );
    },
    p = (m, v) => Ys(m, v, e),
    g = (m, v) => Qs(m, v, e),
    y = [];
  for (const m of t) {
    if (m.kind === 'prose') {
      if (!/\S/.test(m.text)) continue;
      for (const S of await an(m.text, {
        fence: p,
        math: g,
        ...(e.resolveImage ? { resolveImage: e.resolveImage } : {}),
      }))
        if (e.sourceLines && S.line !== void 0)
          if (r !== void 0) {
            const E = ` data-m2-source-uri="${k(r)}" data-m2-source-line="${m.startLine + S.line}"`;
            y.push({ ...S, html: S.html.replace(/^<([A-Za-z][A-Za-z0-9-]*)/, `<$1${E}`) });
          } else y.push({ ...S, html: Vs(S.html, n + m.startLine + S.line) });
        else y.push(S);
      continue;
    }
    const v = m.node.id;
    if (f.has(v)) continue;
    const x = h.get(v);
    if (x) {
      const S = [];
      for (let E = 0; E < x.ids.length; E++) {
        const L = x.ids[E],
          T = L === void 0 ? void 0 : a.get(L);
        if (!T) continue;
        const { html: I, shown: O } = await b(T, !0),
          j = T.node.resource.attributes;
        S.push({
          id: T.node.id,
          label: dn(j, C(O.node.resource.type), E),
          html: I,
          defaultOn: j.get('md2-default')?.toLowerCase() === 'on',
          state: O.result.state,
        });
      }
      y.push({ html: ot(S, { group: x.group }) });
      continue;
    }
    if (w.has(v)) continue;
    const { html: A } = await b(m, !1);
    y.push({ html: A });
  }
  return y;
}
async function Kr(t, e, n, r, o, s) {
  const i = await ni(t, e, r, s),
    a = o ? un(i, o) : X(i);
  return `<md2-document${n}>${a}</md2-document>`;
}
function st(t, e = {}) {
  const n = {
    handlers: e.handlers ?? _r(),
    sourceLines: e.sourceLines === !0,
    ...(e.codeFence ? { codeFence: e.codeFence } : {}),
    ...(e.resolveImage ? { resolveImage: e.resolveImage } : {}),
    ...(e.onHandlerError ? { onHandlerError: e.onHandlerError } : {}),
  };
  return Kr(t, n, ' data-m2-root', 0);
}
const fn = `md2-document,
md2-section,
md2-resource,
md2-view,
md2-fallback,
md2-tabs,
md2-tabpanel { display: block; }

md2-tablist { display: flex; flex-wrap: wrap; }
md2-tabpanel[hidden] { display: none; }

@media print {
  md2-tabpanel[hidden] { display: block !important; }
}

md2-resource[rel="metadata"],
md2-resource[rel="stylesheet"] { display: none; }

md2-fallback {
  display: block !important;
  visibility: visible !important;
  opacity: 1 !important;
  border: 1px solid;
  padding: 0.5em 0.75em;
}

md2-label  { display: inline; font-weight: bold; }
md2-detail { display: block; font-size: 0.875em; }

md2-document[data-m2-root] {
  display: block !important;
  position: relative !important;
  contain: layout paint !important;
  overflow: clip !important;
}`,
  Xr = /^[A-Za-z0-9\s(),:./<>=-]+$/;
function ri(t) {
  const e = t.node.resource.attributes;
  return e.get('title') ?? e.get('filename') ?? t.node.id;
}
function oi(t, e, n, r) {
  const { node: o, result: s } = t,
    i = o.resource.attributes,
    a = (w, b) => {
      r.push({ code: w, message: b, line: o.startLine, nodeId: o.id });
    };
  let c = null;
  if (C(o.resource.type) !== 'text/css')
    a(
      'stylesheet-not-css',
      `Stylesheet has type ${o.resource.type ?? '(none)'}, not text/css; not applied`
    );
  else if (s.state === 'decoded' && s.bytes !== void 0)
    try {
      c = new TextDecoder('utf-8', { fatal: !0 }).decode(s.bytes);
    } catch {
      a('invalid-utf-8', 'Stylesheet is not valid UTF-8; not applied');
    }
  let l;
  const d = i.get('md2-default');
  d === 'on'
    ? (l = !0)
    : d === 'off'
      ? (l = !1)
      : d !== void 0 &&
        a('stylesheet-bad-default', `md2-default="${d}" ignored; use "on" or "off"`);
  const f = i.get('md2-media');
  f !== void 0 &&
    !Xr.test(f) &&
    (a('stylesheet-bad-media', 'md2-media is not a plain media query list; stylesheet not applied'),
    (c = null));
  const u = i.get('md2-group'),
    h = i.get('title');
  return (
    u !== void 0 &&
      h === void 0 &&
      a('stylesheet-missing-title', `Member of group "${u}" has no title`),
    {
      id: o.id,
      scope: e,
      state: s.state,
      css: c,
      ...(n !== void 0 ? { scopeLabel: n } : {}),
      ...(h !== void 0 ? { title: h } : {}),
      ...(u !== void 0 ? { group: u } : {}),
      ...(l !== void 0 ? { defaultOn: l } : {}),
      ...(f !== void 0 ? { media: f } : {}),
    }
  );
}
function hn(t) {
  const e = [],
    n = [],
    r = (i, a, c) => {
      for (const l of i)
        l.kind === 'resource' &&
          (_(l.node.rel) === 'stylesheet' && e.push(oi(l, a, c, n)),
          l.children && r(l.children, l.node.id, ri(l)));
    };
  r(t, '', void 0);
  const o = /* @__PURE__ */ new Map();
  for (const i of e) {
    if (i.group === void 0) continue;
    const a = JSON.stringify([i.scope, i.group]);
    let c = o.get(a);
    (c ||
      ((c = {
        key: a,
        scope: i.scope,
        name: i.group,
        kind: 'toggle',
        members: [],
        ...(i.scopeLabel !== void 0 ? { scopeLabel: i.scopeLabel } : {}),
      }),
      o.set(a, c)),
      c.members.push(i));
  }
  const s = [...o.values()];
  for (const i of s) i.kind = i.members.length === 1 ? 'toggle' : 'alternatives';
  return { sheets: e, groups: s, diagnostics: n };
}
function pn(t) {
  return t.kind === 'toggle'
    ? t.members[0]?.defaultOn !== !1
    : ((t.members.find((e) => e.defaultOn === !0) ?? t.members[0])?.id ?? '');
}
function gn(t, e) {
  const n = /* @__PURE__ */ new Map();
  for (const r of t.groups)
    if ((n.set(r.key, pn(r)), !!e))
      if (r.kind === 'toggle') {
        const o = e.toggles.get(r.name);
        o !== void 0 && n.set(r.key, o);
      } else {
        const o = e.choices.get(r.name),
          s = o === void 0 ? void 0 : r.members.find((i) => i.title === o);
        s && n.set(r.key, s.id);
      }
  return n;
}
function bn(t, e) {
  const n = /* @__PURE__ */ new Map();
  for (const r of t.groups) for (const o of r.members) n.set(o.id, r);
  return t.sheets.filter((r) => {
    if (r.css === null) return !1;
    const o = n.get(r.id);
    if (o === void 0) return !0;
    const s = e.get(o.key) ?? pn(o);
    return o.kind === 'toggle' ? s === !0 : s === r.id;
  });
}
function Yr(t) {
  return t === ''
    ? 'md2-document[data-m2-root]'
    : `md2-resource[data-m2-id="${t.replace(/["\\]/g, '\\$&')}"] > md2-document`;
}
const si = /* @__PURE__ */ new Set(['import', 'namespace', 'charset', 'scope']),
  ii = /* @__PURE__ */ new Set([
    'image-set',
    '-webkit-image-set',
    'image',
    'cross-fade',
    '-webkit-cross-fade',
    'src',
    'element',
    '-moz-element',
    'expression',
    'paint',
  ]),
  ai = /* @__PURE__ */ new Set(['behavior', '-moz-binding']),
  Gn = (t) => /^[0-9a-fA-F]$/.test(t),
  pe = (t) =>
    t === ' ' ||
    t === '	' ||
    t ===
      `
`,
  Mt = (t) => t !== '' && (/[A-Za-z_]/.test(t) || t.charCodeAt(0) >= 128),
  ci = (t) => Mt(t) || /[0-9-]/.test(t),
  de = (t, e) =>
    t.charAt(e) === '\\' &&
    e + 1 < t.length &&
    t.charAt(e + 1) !==
      `
`,
  Qr = (t) => (t === ')' ? '(' : t === ']' ? '[' : '{'),
  li = (t) => (t === '(' ? ')' : t === '[' ? ']' : '}');
function Jn(t, e) {
  const n = t.charAt(e);
  if (n === '-') {
    const r = t.charAt(e + 1);
    return Mt(r) || r === '-' || de(t, e + 1);
  }
  return Mt(n) || de(t, e);
}
function Je(t, e) {
  let n = e + 1;
  if (Gn(t.charAt(n))) {
    let r = '';
    for (; r.length < 6 && Gn(t.charAt(n));) ((r += t.charAt(n)), n++);
    pe(t.charAt(n)) && n++;
    const o = Number.parseInt(r, 16);
    return [
      o === 0 || o > 1114111 || (o >= 55296 && o <= 57343) ? '�' : String.fromCodePoint(o),
      n,
    ];
  }
  return [t.charAt(n), n + 1];
}
function Vn(t, e) {
  let n = '',
    r = e;
  for (;;) {
    const o = t.charAt(r);
    if (ci(o)) ((n += o), r++);
    else if (de(t, r)) {
      const [s, i] = Je(t, r);
      ((n += s), (r = i));
    } else return { value: n, end: r };
  }
}
function it(t, e) {
  const n = t.charAt(e);
  let r = e + 1,
    o = n,
    s = '';
  for (; r < t.length;) {
    const i = t.charAt(r);
    if (i === n) {
      r++;
      break;
    }
    if (
      i ===
      `
`
    )
      break;
    if (i === '\\') {
      if (r + 1 >= t.length) {
        r++;
        break;
      }
      if (
        t.charAt(r + 1) ===
        `
`
      ) {
        r += 2;
        continue;
      }
      const [a, c] = Je(t, r);
      ((o += t.slice(r, c)), (s += a), (r = c));
      continue;
    }
    ((o += i), (s += i), r++);
  }
  return { raw: o + n, value: s, end: r };
}
function yn(t, e) {
  const n = t.indexOf('*/', e + 2);
  return n < 0 ? t.length : n + 2;
}
function eo(t, e) {
  let n = 0,
    r = e;
  for (; r < t.length;) {
    const o = t.charAt(r);
    if (o === '/' && t.charAt(r + 1) === '*') {
      r = yn(t, r);
      continue;
    }
    if (o === '"' || o === "'") {
      r = it(t, r).end;
      continue;
    }
    if (o === '\\') {
      r += 2;
      continue;
    }
    if (o === '(') n++;
    else if (o === ')' && (n--, n === 0)) return r + 1;
    r++;
  }
  return t.length;
}
function di(t, e) {
  const n = [];
  let r = e;
  for (; r < t.length;) {
    const o = t.charAt(r);
    if (o === '/' && t.charAt(r + 1) === '*') {
      r = yn(t, r);
      continue;
    }
    if (o === '"' || o === "'") {
      r = it(t, r).end;
      continue;
    }
    if (o === '\\') {
      r += 2;
      continue;
    }
    if (o === '{' || o === '(' || o === '[') n.push(o);
    else if (o === '}' || o === ')' || o === ']') {
      if (n.length === 0) {
        if (o === '}') return r;
      } else if (n.at(-1) === Qr(o) && (n.pop(), o === '}' && n.length === 0)) return r + 1;
    } else if (o === ';' && n.length === 0) return r + 1;
    r++;
  }
  return t.length;
}
function ui(t, e) {
  let n = e;
  for (; pe(t.charAt(n));) n++;
  const r = t.charAt(n);
  if (r === '"' || r === "'") {
    const s = it(t, n);
    let i = s.end;
    for (; pe(t.charAt(i));) i++;
    return t.charAt(i) === ')'
      ? { value: s.value, end: i + 1 }
      : { value: null, end: eo(t, e - 1) };
  }
  let o = '';
  for (; n < t.length;) {
    const s = t.charAt(n);
    if (s === ')') return { value: o, end: n + 1 };
    if (pe(s)) {
      let c = n;
      for (; pe(t.charAt(c));) c++;
      if (t.charAt(c) === ')') return { value: o, end: c + 1 };
      break;
    }
    const i = s.charCodeAt(0),
      a = i <= 8 || i === 11 || (i >= 14 && i <= 31) || i === 127;
    if (s === '"' || s === "'" || s === '(' || a) break;
    if (s === '\\') {
      if (!de(t, n)) break;
      const [c, l] = Je(t, n);
      ((o += c), (n = l));
      continue;
    }
    ((o += s), n++);
  }
  for (; n < t.length;) {
    if (t.charAt(n) === ')') return { value: null, end: n + 1 };
    n = de(t, n) ? Je(t, n)[1] : n + 1;
  }
  return { value: null, end: t.length };
}
function Zn(t) {
  return `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\a ')}"`;
}
function to(t, e = {}) {
  const n = t
      .replace(
        /\r\n?|\f/g,
        `
`
      )
      .split('\0')
      .join('�'),
    r = [],
    o = [],
    s = (c) => {
      if (!e.quota) return !0;
      try {
        return (e.quota.charge(c), !0);
      } catch (l) {
        if (l instanceof ee) return !1;
        throw l;
      }
    };
  let i = '',
    a = 0;
  for (; a < n.length;) {
    const c = n.charAt(a);
    if (c === '/' && n.charAt(a + 1) === '*') {
      ((a = yn(n, a)), (i += ' '));
      continue;
    }
    if (c === '"' || c === "'") {
      const l = it(n, a);
      ((i += l.raw), (a = l.end));
      continue;
    }
    if (c === '{' || c === '(' || c === '[') {
      (o.push(c), (i += c), a++);
      continue;
    }
    if (c === '}' || c === ')' || c === ']') {
      (o.at(-1) === Qr(c) ? (o.pop(), (i += c)) : r.push(`unbalanced ${c}`), a++);
      continue;
    }
    if (c === '@' && Jn(n, a + 1)) {
      const l = Vn(n, a + 1),
        d = l.value.toLowerCase();
      if (si.has(d)) {
        (r.push(`@${d}`), (a = di(n, l.end)));
        continue;
      }
      ((i += n.slice(a, l.end)), (a = l.end));
      continue;
    }
    if (c === '\\' && !de(n, a)) {
      a++;
      continue;
    }
    if (Jn(n, a)) {
      const l = Vn(n, a),
        d = l.value.toLowerCase(),
        f = n.slice(a, l.end);
      if (n.charAt(l.end) === '(') {
        if (d === 'url') {
          const u = ui(n, l.end + 1);
          a = u.end;
          const h = u.value?.trim();
          h !== void 0 && /^data:/i.test(h) && s(h.length)
            ? (i += `url(${Zn(h)})`)
            : h !== void 0 && !/^data:/i.test(h) && e.allowRemoteUrls === !0
              ? (i += `url(${Zn(h)})`)
              : (r.push('url()'), (i += 'none'));
          continue;
        }
        if (ii.has(d)) {
          (r.push(`${d}()`), (i += 'none'), (a = eo(n, l.end)));
          continue;
        }
        ((i += f), (a = l.end));
        continue;
      }
      if (d === 'root' && e.rootToScope === !0 && i.endsWith(':') && !i.endsWith('::')) {
        ((i += 'scope'), (a = l.end));
        continue;
      }
      if (ai.has(d) && /^[ \t\n]*:/.test(n.slice(l.end, l.end + 64))) {
        (r.push(d), (i += `--m2-blocked-${d.replace(/^-+/, '')}`), (a = l.end));
        continue;
      }
      ((i += f), (a = l.end));
      continue;
    }
    ((i += c), a++);
  }
  for (let c = o.length - 1; c >= 0; c--) i += li(o[c] ?? '{');
  return { css: i, removed: r };
}
function Rt(t, e, n, r) {
  const o = to(t, { rootToScope: e === '', ...(r ? { quota: r } : {}) }).css,
    s = `@scope (${Yr(e)}) {
${o}
}`;
  return n === void 0 || !Xr.test(n)
    ? s
    : `@media ${n} {
${s}
}`;
}
const no = {
    editorial: {
      fontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
      headingFontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
      fontSize: '1.05rem',
      lineHeight: 1.72,
      measure: '68ch',
      hyphens: 'auto',
      headings: {
        h1: { fontSize: '2.15em', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15 },
        h2: {
          fontSize: '1.55em',
          fontWeight: 650,
          letterSpacing: '-0.012em',
          borderBottom: '1px solid var(--md2-rule)',
          paddingBottom: '0.25em',
        },
        h3: { fontSize: '1.25em', fontWeight: 620 },
        h4: { fontSize: '1.06em', fontWeight: 600 },
        h5: {
          fontSize: '0.94em',
          fontWeight: 600,
          fontVariant: 'small-caps',
          letterSpacing: '0.05em',
        },
        h6: {
          fontSize: '0.85em',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
          color: 'var(--md2-muted)',
        },
      },
    },
    technical: {
      fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
      headingFontFamily:
        "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
      fontSize: '0.98rem',
      lineHeight: 1.62,
      measure: '76ch',
      hyphens: 'none',
      headings: {
        h1: {
          fontSize: '2em',
          fontWeight: 700,
          letterSpacing: '-0.025em',
          borderBottom: '2px solid var(--md2-rule)',
          paddingBottom: '0.3em',
        },
        h2: {
          fontSize: '1.45em',
          fontWeight: 650,
          letterSpacing: '-0.015em',
          borderBottom: '1px solid var(--md2-rule)',
          paddingBottom: '0.2em',
        },
        h3: { fontSize: '1.2em', fontWeight: 600 },
        h4: { fontSize: '1.05em', fontWeight: 600 },
        h5: { fontSize: '0.92em', fontWeight: 600, color: 'var(--md2-muted)' },
        h6: {
          fontSize: '0.84em',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: 'var(--md2-muted)',
        },
      },
      blockquote: { fontStyle: 'normal' },
    },
    compact: {
      fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      headingFontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      fontSize: '0.92rem',
      lineHeight: 1.5,
      measure: '82ch',
      hyphens: 'none',
      headings: {
        h1: { fontSize: '1.65em', fontWeight: 700, marginTop: '0.4em', marginBottom: '0.4em' },
        h2: { fontSize: '1.35em', fontWeight: 650, marginTop: '1.2em', marginBottom: '0.35em' },
        h3: { fontSize: '1.15em', fontWeight: 600, marginTop: '1em', marginBottom: '0.3em' },
        h4: { fontSize: '1em', fontWeight: 600, marginTop: '0.9em', marginBottom: '0.25em' },
        h5: { fontSize: '0.9em', fontWeight: 600, marginTop: '0.8em', marginBottom: '0.2em' },
        h6: {
          fontSize: '0.82em',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: 'var(--md2-muted)',
        },
      },
      paragraph: { marginBottom: '0.7em' },
      list: { itemGap: '0.15em' },
      table: { cellPadding: '0.28em 0.55em' },
    },
    academic: {
      fontFamily: "'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', Georgia, serif",
      headingFontFamily:
        "'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', Georgia, serif",
      fontSize: '1.06rem',
      lineHeight: 1.75,
      measure: '65ch',
      hyphens: 'auto',
      headings: {
        h1: { fontSize: '1.95em', fontWeight: 700, letterSpacing: '-0.01em' },
        h2: { fontSize: '1.45em', fontWeight: 650 },
        h3: {
          fontSize: '1.2em',
          fontWeight: 600,
          fontVariant: 'small-caps',
          letterSpacing: '0.03em',
        },
        h4: { fontSize: '1.05em', fontWeight: 600 },
        h5: { fontSize: '0.95em', fontWeight: 600, color: 'var(--md2-muted)' },
        h6: {
          fontSize: '0.88em',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.07em',
          color: 'var(--md2-muted)',
        },
      },
      paragraph: { marginBottom: '0.9em', textAlign: 'justify' },
    },
  },
  at = `md2-document {
  font-family: var(--md2-font, Georgia, 'Iowan Old Style', 'Palatino Linotype', serif);
  font-size: var(--md2-font-size, 1rem);
  line-height: var(--md2-line-height, 1.68);
  font-kerning: normal;
  font-variant-ligatures: common-ligatures;
  text-rendering: optimizeLegibility;
  overflow-wrap: break-word;
}

/* Specific header levels h1–h6 */
md2-document :is(h1, h2, h3, h4, h5, h6) {
  font-family: var(--md2-heading-font, var(--md2-font, inherit));
  color: var(--md2-heading-color, inherit);
  line-height: 1.24;
  text-wrap: balance;
  scroll-margin-top: 1.5rem;
}
md2-document h1 {
  font-size: var(--md2-h1-size, 2.1em);
  font-weight: var(--md2-h1-weight, 700);
  line-height: var(--md2-h1-line-height, 1.15);
  letter-spacing: var(--md2-h1-letter-spacing, -0.02em);
  color: var(--md2-h1-color, var(--md2-heading-color, inherit));
  margin: var(--md2-h1-margin-top, 0.35em) 0 var(--md2-h1-margin-bottom, 0.55em);
  padding-bottom: var(--md2-h1-padding-bottom, 0);
  border-bottom: var(--md2-h1-border-bottom, none);
}
md2-document h2 {
  font-size: var(--md2-h2-size, 1.55em);
  font-weight: var(--md2-h2-weight, 650);
  line-height: var(--md2-h2-line-height, 1.22);
  letter-spacing: var(--md2-h2-letter-spacing, -0.012em);
  color: var(--md2-h2-color, var(--md2-heading-color, inherit));
  margin: var(--md2-h2-margin-top, 1.65em) 0 var(--md2-h2-margin-bottom, 0.5em);
  padding-bottom: var(--md2-h2-padding-bottom, 0.22em);
  border-bottom: var(--md2-h2-border-bottom, 1px solid var(--md2-rule, currentColor));
}
md2-document h3 {
  font-size: var(--md2-h3-size, 1.25em);
  font-weight: var(--md2-h3-weight, 620);
  line-height: var(--md2-h3-line-height, 1.28);
  letter-spacing: var(--md2-h3-letter-spacing, -0.005em);
  color: var(--md2-h3-color, var(--md2-heading-color, inherit));
  margin: var(--md2-h3-margin-top, 1.45em) 0 var(--md2-h3-margin-bottom, 0.42em);
}
md2-document h4 {
  font-size: var(--md2-h4-size, 1.06em);
  font-weight: var(--md2-h4-weight, 600);
  line-height: var(--md2-h4-line-height, 1.32);
  letter-spacing: var(--md2-h4-letter-spacing, 0.005em);
  color: var(--md2-h4-color, var(--md2-heading-color, inherit));
  margin: var(--md2-h4-margin-top, 1.25em) 0 var(--md2-h4-margin-bottom, 0.35em);
}
md2-document h5 {
  font-size: var(--md2-h5-size, 0.94em);
  font-weight: var(--md2-h5-weight, 600);
  line-height: var(--md2-h5-line-height, 1.35);
  font-variant: var(--md2-h5-variant, small-caps);
  letter-spacing: var(--md2-h5-letter-spacing, 0.05em);
  color: var(--md2-h5-color, var(--md2-heading-color, inherit));
  margin: var(--md2-h5-margin-top, 1.15em) 0 var(--md2-h5-margin-bottom, 0.3em);
}
md2-document h6 {
  font-size: var(--md2-h6-size, 0.84em);
  font-weight: var(--md2-h6-weight, 600);
  line-height: var(--md2-h6-line-height, 1.38);
  text-transform: var(--md2-h6-transform, uppercase);
  letter-spacing: var(--md2-h6-letter-spacing, 0.08em);
  color: var(--md2-h6-color, var(--md2-muted, inherit));
  margin: var(--md2-h6-margin-top, 1.1em) 0 var(--md2-h6-margin-bottom, 0.28em);
}
md2-document :is(h1, h2, h3, h4, h5) + :is(h2, h3, h4, h5, h6) { margin-top: 0.65em; }
md2-section[level='1'] + md2-section[level='1'] { margin-top: 2.2em; }
md2-section[level='2'] + md2-section[level='2'] { margin-top: 1.6em; }

/* Paragraphs and inline formatting */
md2-document p {
  margin: 0 0 var(--md2-p-margin-bottom, 1em);
  text-wrap: pretty;
}
md2-document strong {
  font-weight: var(--md2-strong-weight, 650);
  color: var(--md2-strong-color, inherit);
}
md2-document em {
  font-style: var(--md2-em-style, italic);
  color: var(--md2-em-color, inherit);
}
md2-document del {
  color: var(--md2-del-color, var(--md2-muted, inherit));
  text-decoration-thickness: 1px;
  text-decoration-color: var(--md2-del-decoration, currentColor);
}
md2-document a {
  color: var(--md2-link, #0f6b5f);
  text-decoration-thickness: var(--md2-link-thickness, 1px);
  text-underline-offset: var(--md2-link-offset, 0.18em);
  text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
}
md2-document a:hover { text-decoration-color: currentColor; }

/* Inline code and code blocks */
md2-document code {
  font-family: var(--md2-mono, ui-monospace, 'SF Mono', Menlo, Consolas, monospace);
  font-size: var(--md2-code-size, 0.87em);
}
md2-document :not(pre) > code {
  background: var(--md2-code, #f3eee4);
  color: var(--md2-code-color, inherit);
  padding: 0.12em 0.38em;
  border-radius: var(--md2-code-radius, 4px);
  border: 1px solid color-mix(in srgb, var(--md2-rule, currentColor) 55%, transparent);
}
md2-document pre {
  font-family: var(--md2-mono, ui-monospace, 'SF Mono', Menlo, Consolas, monospace);
  font-size: var(--md2-pre-size, 0.85rem);
  line-height: var(--md2-pre-line-height, 1.58);
  background: var(--md2-pre-bg, var(--md2-code, #f3eee4));
  padding: var(--md2-pre-padding, 0.85em 1.05em);
  margin: 0 0 1.15em;
  border-radius: var(--md2-pre-radius, 8px);
  border-left: var(--md2-pre-border-left, 3px solid var(--md2-accent, #b0802a));
  overflow-x: auto;
  tab-size: var(--md2-pre-tab-size, 2);
  hyphens: none;
}
md2-document pre > code {
  background: none;
  border: 0;
  padding: 0;
  font-size: inherit;
}

/* Block quotes */
md2-document blockquote {
  margin: 1.15em 0;
  padding: var(--md2-quote-padding, 0.45em 1.1em);
  border-left: var(--md2-quote-border, 3px solid var(--md2-accent, #b0802a));
  background: var(--md2-quote-bg, color-mix(in srgb, var(--md2-card, transparent) 55%, transparent));
  border-radius: 0 6px 6px 0;
  color: var(--md2-quote-color, var(--md2-muted, inherit));
  font-style: var(--md2-quote-style, italic);
}
md2-document blockquote > :last-child { margin-bottom: 0; }
md2-document blockquote blockquote { margin-top: 0.7em; margin-bottom: 0.4em; }

/* Lists (unordered, ordered, nested, tight & loose) */
md2-document :is(ul, ol) {
  padding-left: var(--md2-list-indent, 1.5em);
  margin: 0 0 1em;
}
md2-document ul { list-style-type: disc; }
md2-document ul ul { list-style-type: circle; margin-top: 0.25em; margin-bottom: 0.25em; }
md2-document ul ul ul { list-style-type: square; }
md2-document ol { list-style-type: decimal; }
md2-document ol ol { list-style-type: lower-alpha; margin-top: 0.25em; margin-bottom: 0.25em; }
md2-document ol ol ol { list-style-type: lower-roman; }
md2-document li + li { margin-top: var(--md2-list-gap, 0.25em); }
md2-document li > p { margin-bottom: 0.5em; }
md2-document li > p:last-child { margin-bottom: 0; }
md2-document li::marker { color: var(--md2-list-marker, var(--md2-accent, currentColor)); }

/* Thematic breaks */
md2-document hr {
  border: 0;
  border-top: 1px solid var(--md2-hr-color, var(--md2-rule, currentColor));
  margin: var(--md2-hr-margin, 2em 0);
}

/* Tables (GFM) */
md2-document table {
  display: block;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
  margin: 0 0 1.15em;
  font: var(--md2-table-size, 0.92em)/1.48 var(--md2-ui, system-ui, sans-serif);
  font-variant-numeric: tabular-nums;
  hyphens: none;
}
md2-document :is(th, td) {
  border: 1px solid var(--md2-table-border, var(--md2-rule, currentColor));
  padding: var(--md2-table-padding, 0.4em 0.75em);
  vertical-align: top;
}
md2-document th {
  background: var(--md2-table-head-bg, var(--md2-card, transparent));
  font-weight: 600;
}
md2-document th:not([align]) { text-align: left; }
md2-document :is(th, td)[align='left'] { text-align: left; }
md2-document :is(th, td)[align='center'] { text-align: center; }
md2-document :is(th, td)[align='right'] { text-align: right; }
md2-document tbody tr:nth-child(even) {
  background: var(--md2-table-stripe, color-mix(in srgb, var(--md2-card, transparent) 55%, transparent));
}

/* Tabbed elements */
md2-tabs {
  margin: 1.25em 0;
  border: 1px solid var(--md2-tabs-border, var(--md2-rule, #e0d7c7));
  border-radius: var(--md2-tabs-radius, 10px);
  background: var(--md2-bg, transparent);
  overflow: hidden;
}
md2-tablist {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem;
  padding: 0.35rem 0.45rem 0;
  background: var(--md2-tabs-bar-bg, var(--md2-card, #faf6ee));
  border-bottom: 1px solid var(--md2-tabs-border, var(--md2-rule, #e0d7c7));
}
md2-tablist .m2-tab {
  appearance: none;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--md2-muted, #6c6575);
  font: 600 0.82rem/1.3 var(--md2-ui, system-ui, sans-serif);
  padding: 0.5rem 0.85rem 0.48rem;
  margin-bottom: -1px;
  border-radius: 6px 6px 0 0;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}
md2-tablist .m2-tab:hover {
  color: var(--md2-ink, inherit);
  background: color-mix(in srgb, var(--md2-bg, #fff) 55%, transparent);
}
md2-tablist .m2-tab[aria-selected='true'] {
  color: var(--md2-tabs-active-color, var(--md2-ink, inherit));
  background: var(--md2-tabs-active-bg, var(--md2-bg, transparent));
  border-bottom-color: var(--md2-accent, #b0802a);
}
md2-tablist .m2-tab:focus-visible {
  outline: 2px solid var(--md2-accent, #b0802a);
  outline-offset: -2px;
}
md2-tablist .m2-tab[data-state='locked']::before { content: '🔒 '; }
md2-tablist .m2-tab[data-state='failed']::before { content: '⚠️ '; }
md2-tabpanel {
  padding: 1rem 1.15rem;
}
md2-tabpanel:focus-visible {
  outline: 2px solid var(--md2-accent, #b0802a);
  outline-offset: -2px;
}
md2-tabpanel > md2-resource {
  margin: 0;
  border: 0;
  padding: 0;
  background: transparent;
}
md2-tabpanel > md2-resource::before { content: none; }
md2-tabpanel > md2-section[data-m2-tab-heading] > :is(h1, h2, h3, h4, h5, h6):first-child {
  display: none;
}
md2-tabpanel > :first-child,
md2-tabpanel > md2-section[data-m2-tab-heading] > :nth-child(2) {
  margin-top: 0;
}
md2-tabpanel > :last-child,
md2-tabpanel > md2-section > :last-child {
  margin-bottom: 0;
}
@media print {
  md2-tablist { display: none; }
  md2-tabpanel { padding: 0.5rem 0; border-top: 1px solid var(--md2-rule, #ccc); }
  md2-tabpanel > md2-section[data-m2-tab-heading] > :is(h1, h2, h3, h4, h5, h6):first-child {
    display: block;
  }
}`;
function mi(t) {
  return String(t)
    .replace(/[{};<>\\\r\n]/g, '')
    .trim();
}
function $(t, e) {
  if (e === void 0) return '';
  const n = mi(e);
  return n === ''
    ? ''
    : `  ${t}: ${n};
`;
}
function U(t, e) {
  return e === ''
    ? ''
    : `${t} {
${e}}
`;
}
const fi = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
function ro(t) {
  if (t === void 0) return at;
  const e = typeof t == 'string' ? no[t] : t,
    n = [],
    r =
      $('--md2-font', e.fontFamily) +
      $('--md2-heading-font', e.headingFontFamily) +
      $('--md2-ui', e.uiFontFamily) +
      $('--md2-mono', e.monoFontFamily) +
      $('--md2-font-size', e.fontSize) +
      $('--md2-line-height', e.lineHeight) +
      $('max-width', e.measure) +
      $('hyphens', e.hyphens);
  if ((n.push(U('md2-document', r)), e.headings))
    for (const o of fi) {
      const s = e.headings[o];
      if (!s) continue;
      const i =
        $('font-family', s.fontFamily) +
        $('font-size', s.fontSize) +
        $('font-weight', s.fontWeight) +
        $('line-height', s.lineHeight) +
        $('letter-spacing', s.letterSpacing) +
        $('color', s.color) +
        $('margin-top', s.marginTop) +
        $('margin-bottom', s.marginBottom) +
        $('text-transform', s.textTransform) +
        $('font-variant', s.fontVariant) +
        $('border-bottom', s.borderBottom) +
        $('padding-bottom', s.paddingBottom);
      n.push(U(`md2-document ${o}`, i));
    }
  return (
    e.paragraph &&
      n.push(
        U(
          'md2-document p',
          $('margin-bottom', e.paragraph.marginBottom) +
            $('text-indent', e.paragraph.indent) +
            $('text-align', e.paragraph.textAlign)
        )
      ),
    e.link &&
      n.push(
        U(
          'md2-document a',
          $('color', e.link.color) +
            $('text-underline-offset', e.link.underlineOffset) +
            $('text-decoration-thickness', e.link.underlineThickness)
        )
      ),
    e.strong &&
      n.push(
        U('md2-document strong', $('font-weight', e.strong.fontWeight) + $('color', e.strong.color))
      ),
    e.em && n.push(U('md2-document em', $('font-style', e.em.fontStyle) + $('color', e.em.color))),
    e.del &&
      n.push(
        U(
          'md2-document del',
          $('color', e.del.color) + $('text-decoration-color', e.del.decorationColor)
        )
      ),
    e.code &&
      n.push(
        U(
          'md2-document :not(pre) > code',
          $('font-size', e.code.fontSize) +
            $('background', e.code.background) +
            $('color', e.code.color) +
            $('border-radius', e.code.borderRadius)
        )
      ),
    e.pre &&
      n.push(
        U(
          'md2-document pre',
          $('font-size', e.pre.fontSize) +
            $('line-height', e.pre.lineHeight) +
            $('background', e.pre.background) +
            $('border-left', e.pre.borderLeft) +
            $('border-radius', e.pre.borderRadius) +
            $('padding', e.pre.padding) +
            $('tab-size', e.pre.tabSize)
        )
      ),
    e.blockquote &&
      n.push(
        U(
          'md2-document blockquote',
          $('border-left', e.blockquote.borderLeft) +
            $('background', e.blockquote.background) +
            $('color', e.blockquote.color) +
            $('font-style', e.blockquote.fontStyle) +
            $('padding', e.blockquote.padding)
        )
      ),
    e.list &&
      (n.push(U('md2-document :is(ul, ol)', $('padding-left', e.list.paddingLeft))),
      n.push(U('md2-document li + li', $('margin-top', e.list.itemGap))),
      n.push(U('md2-document li::marker', $('color', e.list.markerColor)))),
    e.hr &&
      n.push(U('md2-document hr', $('border-top-color', e.hr.color) + $('margin', e.hr.margin))),
    e.table &&
      (n.push(U('md2-document table', $('font-size', e.table.fontSize))),
      n.push(
        U(
          'md2-document :is(th, td)',
          $('border-color', e.table.borderColor) + $('padding', e.table.cellPadding)
        )
      ),
      n.push(U('md2-document th', $('background', e.table.headerBackground))),
      n.push(
        U('md2-document tbody tr:nth-child(even)', $('background', e.table.stripeBackground))
      )),
    e.tabs &&
      n.push(
        U(
          'md2-tabs',
          $('--md2-tabs-border', e.tabs.borderColor) +
            $('--md2-tabs-bar-bg', e.tabs.tabBackground) +
            $('--md2-tabs-active-color', e.tabs.activeColor) +
            $('--md2-tabs-active-bg', e.tabs.activeBackground) +
            $('--md2-tabs-radius', e.tabs.radius)
        )
      ),
    n.filter((o) => o !== '').join(`
`)
  );
}
function wn(t = {}) {
  const e = (t.author ?? []).map((s) => Rt(s.css ?? '', s.scope, s.media, t.quota)),
    n = [];
  if (t.typography !== void 0 && t.typography !== !1 && t.typography !== !0) {
    const s = ro(t.typography);
    s !== '' && n.push(s);
  }
  t.user && n.push(...t.user);
  const r = n.map((s) => Rt(s, '')),
    o =
      t.typography !== void 0 && t.typography !== !1
        ? `
${at}`
        : '';
  return [
    '@layer m2-ua, m2-user, m2-author;',
    `@layer m2-ua {
${fn}${o}
}`,
    `@layer m2-user {
${r.join(`
`)}
}`,
    `@layer m2-author {
${e.join(`
`)}
}`,
  ].join(`
`);
}
const oo = `
html {
  box-sizing: border-box;
  -webkit-text-size-adjust: 100%;
}
*, *::before, *::after { box-sizing: inherit; }
body {
  margin: 0;
  padding: clamp(1rem, 3vw, 2.5rem) clamp(1rem, 4vw, 2rem);
  background: var(--md2-page-bg, #f7f3ea);
  color: var(--md2-ink, #25222c);
  font-family: var(--md2-font, Georgia, 'Iowan Old Style', 'Palatino Linotype', serif);
}
main.md2-surface {
  max-width: 54rem;
  margin: 0 auto;
}
md2-document[data-m2-root] {
  --md2-bg: #fffdf8; --md2-page-bg: #f7f3ea; --md2-ink: #25222c; --md2-muted: #6c6575; --md2-rule: #e0d7c7;
  --md2-card: #faf6ee; --md2-code: #f3eee4; --md2-accent: #b0802a; --md2-link: #0f6b5f;
  --md2-bad: #b4441c; --md2-warn: #946500;
  --md2-font: Georgia, 'Iowan Old Style', 'Palatino Linotype', serif;
  --md2-heading-font: var(--md2-font);
  --md2-ui: system-ui, -apple-system, 'Segoe UI', sans-serif;
  --md2-mono: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  color: var(--md2-ink);
  background: var(--md2-bg);
  padding: clamp(1.25rem, 3vw, 2.5rem);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}
:where([data-md2-theme='dark']) body {
  --md2-page-bg: #16141c;
  --md2-ink: #e6e0d3;
}
:where([data-md2-theme='dark']) md2-document[data-m2-root] {
  --md2-bg: #1f1d26; --md2-page-bg: #16141c; --md2-ink: #e6e0d3; --md2-muted: #9c94a5; --md2-rule: #3a3644;
  --md2-card: #26232d; --md2-code: #2c2934; --md2-accent: #d9a84e; --md2-link: #57c0ac;
  --md2-bad: #ef7c55; --md2-warn: #e2b24c;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}
@media (prefers-color-scheme: dark) {
  :where(html:not([data-md2-theme])) body {
    --md2-page-bg: #16141c;
    --md2-ink: #e6e0d3;
  }
  :where(html:not([data-md2-theme])) md2-document[data-m2-root] {
    --md2-bg: #1f1d26; --md2-page-bg: #16141c; --md2-ink: #e6e0d3; --md2-muted: #9c94a5; --md2-rule: #3a3644;
    --md2-card: #26232d; --md2-code: #2c2934; --md2-accent: #d9a84e; --md2-link: #57c0ac;
    --md2-bad: #ef7c55; --md2-warn: #e2b24c;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
  }
}
md2-resource { margin: 1.2em 0; padding: 0.8em 1em; border: 1px solid var(--md2-rule); border-radius: 10px; background: var(--md2-card); }
md2-resource[title]::before, md2-resource[essence]::before {
  display: block; margin-bottom: 0.6rem; font: 600 0.66rem/1.2 var(--md2-ui); letter-spacing: 0.1em;
  text-transform: uppercase; color: var(--md2-muted);
}
md2-resource[essence]::before { content: attr(essence); }
md2-resource[title]::before { content: attr(title) '  ·  ' attr(essence); }
md2-resource:is(:not([state='decoded']), [error])::before { content: none; }
md2-resource[state='locked'] { border-style: dashed; border-color: var(--md2-accent); }
md2-resource[state='failed'] { border-color: var(--md2-bad); }
md2-resource > md2-document { background: transparent; padding: 0; box-shadow: none; }
md2-fallback { border-radius: 8px; background: var(--md2-bg); color: var(--md2-muted); font: 0.85rem/1.5 var(--md2-ui); }
md2-label { font-style: italic; color: var(--md2-ink); }
md2-detail { margin-top: 0.2rem; font: 0.75rem/1.5 var(--md2-mono); }
.m2-hint { color: var(--md2-warn); }
.m2-text, .m2-json, .m2-yaml { margin: 0; }
.m2-image, .m2-wavedrom { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.m2-math-block { text-align: center; overflow-x: auto; margin: 0 0 1.2em; }
.m2-math { max-width: 100%; }
img.m2-math-inline { display: inline; vertical-align: -0.15em; margin: 0; }
:where([data-md2-theme='dark']) .m2-math { filter: invert(0.9); }
@media (prefers-color-scheme: dark) { :where(html:not([data-md2-theme])) .m2-math { filter: invert(0.9); } }
.m2-wave-block { overflow-x: auto; background: #fff; border-radius: 6px; padding: 0.25rem; }
.m2-attachment { display: inline-flex; gap: 0.5em; padding: 0.45em 0.9em; border-radius: 99px; background: var(--md2-code); font: 0.85rem var(--md2-ui); }
@media print {
  body { background: #fff; padding: 0; }
  md2-document[data-m2-root] { box-shadow: none; padding: 0; }
}
`.trim(),
  so = `(() => {
  const directTabs = (c) => {
    const list = c.querySelector(':scope > md2-tablist');
    return list ? [...list.querySelectorAll(':scope > button[role="tab"]')] : [];
  };
  const directPanels = (c) => [...c.querySelectorAll(':scope > md2-tabpanel')];
  const activate = (tab, focus, sync) => {
    const c = tab.closest('md2-tabs');
    if (!c) return;
    const tabs = directTabs(c);
    const idx = tabs.indexOf(tab);
    if (idx < 0) return;
    const panels = directPanels(c);
    tabs.forEach((t, i) => {
      const on = i === idx;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      const p = panels[i];
      if (p) {
        p.hidden = !on;
        if (on) p.setAttribute('data-m2-active', 'true');
        else p.removeAttribute('data-m2-active');
      }
    });
    if (focus) tab.focus();
    const group = c.getAttribute('group');
    if (sync && group) {
      const label = (tab.textContent || '').trim();
      if (label) {
        document.querySelectorAll('md2-tabs[group]').forEach((other) => {
          if (other === c || other.getAttribute('group') !== group) return;
          const match = directTabs(other).find((t) => (t.textContent || '').trim() === label);
          if (match && match.getAttribute('aria-selected') !== 'true') activate(match, false, false);
        });
      }
    }
  };
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest('md2-tablist > button[role="tab"]') : null;
    if (t) activate(t, false, true);
  });
  document.addEventListener('keydown', (e) => {
    const t = e.target instanceof Element ? e.target.closest('md2-tablist > button[role="tab"]') : null;
    if (!t) return;
    const c = t.closest('md2-tabs');
    if (!c) return;
    const tabs = directTabs(c);
    const idx = tabs.indexOf(t);
    if (idx < 0 || tabs.length < 2) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    if (tabs[next]) activate(tabs[next], true, true);
  });
})();`,
  hi = new TextDecoder('utf-8');
function pi(t) {
  for (const e of t) {
    if (
      e.kind !== 'resource' ||
      _(e.node.rel) !== 'metadata' ||
      e.result.state !== 'decoded' ||
      e.result.bytes === void 0
    )
      continue;
    const n = C(e.node.resource.type),
      r = hi.decode(e.result.bytes);
    if (n === 'application/json')
      try {
        const o = JSON.parse(r);
        if (typeof o == 'object' && o !== null && 'title' in o) {
          const s = o.title;
          if (typeof s == 'string' && s.trim() !== '') return s.trim();
        }
      } catch {}
    else if (n === 'application/yaml' || n === 'text/yaml' || n === void 0) {
      const o = /^\s*title\s*:\s*(.+?)\s*$/m.exec(r);
      if (o?.[1] !== void 0) {
        const s = o[1].trim(),
          i =
            (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))
              ? s.slice(1, -1).trim()
              : s;
        if (i !== '') return i;
      }
    }
  }
}
function gi(t) {
  const e = /<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>/i.exec(t);
  if (e?.[1] === void 0) return;
  const n = e[1]
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  return n === '' ? void 0 : n;
}
function bi(t) {
  return t.replace(/<\/style/gi, '<\\/style');
}
function io(t, e, n = {}) {
  if (n.title !== void 0 && n.title.trim() !== '') return n.title.trim();
  const r = pi(t);
  if (r !== void 0) return r;
  const o = gi(e);
  return o !== void 0
    ? o
    : n.fallbackTitle !== void 0 && n.fallbackTitle.trim() !== ''
      ? n.fallbackTitle.trim()
      : 'Markdown2 Document';
}
async function yi(t, e = {}) {
  const n = await st(t, e),
    r = io(t, n, {
      ...(e.title !== void 0 ? { title: e.title } : {}),
      ...(e.fallbackTitle !== void 0 ? { fallbackTitle: e.fallbackTitle } : {}),
    }),
    s =
      e.includeDocumentStyles !== !1
        ? (() => {
            const h = hn(t);
            return bn(h, gn(h, e.stylePreferences));
          })()
        : [],
    i = wn({
      author: s,
      typography: e.typography ?? !0,
      ...(e.userCss !== void 0 ? { user: e.userCss } : {}),
      ...(e.styleQuota !== void 0 ? { quota: e.styleQuota } : {}),
    }),
    a = bi(`${i}
@layer m2-ua {
${oo}
}`),
    c = e.lang ?? 'en',
    l = e.theme ?? 'auto',
    d = l === 'light' || l === 'dark' ? ` data-md2-theme="${l}"` : '',
    u =
      e.includeScripts !== !1 && n.includes('<md2-tabs')
        ? `
<script>
${so}
<\/script>`
        : '';
  return `<!DOCTYPE html>
<html lang="${k(c)}"${d}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${k(r)}</title>
<style>
${a}
</style>
</head>
<body>
<main class="md2-surface">
${n}
</main>${u}
</body>
</html>
`;
}
const wi = /^(https?):\/\/\*\.([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)(?::(\d+))?\/?$/i;
function jt(t) {
  const e = t.trim();
  if (e === '') return { ok: !1, raw: t, warning: 'Empty origin rule ignored.' };
  const n = e.toLowerCase();
  if (n === '*') return { ok: !0, rule: { kind: 'all', raw: '*' }, normalized: '*' };
  if (n === 'self' || n === "'self'")
    return { ok: !0, rule: { kind: 'self', raw: 'self' }, normalized: 'self' };
  if (n === 'https:' || n === 'https://*')
    return {
      ok: !0,
      rule: { kind: 'scheme', scheme: 'https:', raw: 'https:' },
      normalized: 'https:',
    };
  if (n === 'http:' || n === 'http://*')
    return { ok: !0, rule: { kind: 'scheme', scheme: 'http:', raw: 'http:' }, normalized: 'http:' };
  const r = wi.exec(e);
  if (r?.[1] !== void 0 && r[2] !== void 0) {
    const o = `${r[1].toLowerCase()}:`,
      s = r[2].toLowerCase(),
      i = r[3] ?? '',
      a = `${o}//*.${s}${i === '' ? '' : `:${i}`}`;
    return {
      ok: !0,
      rule: { kind: 'wildcard', scheme: o, suffix: `.${s}`, port: i, raw: a },
      normalized: a,
    };
  }
  try {
    const o = new URL(e);
    return o.protocol !== 'https:' && o.protocol !== 'http:'
      ? {
          ok: !1,
          raw: e,
          warning: `Ignored origin rule "${e}": only https: and http: origins are supported (got "${o.protocol}").`,
        }
      : {
          ok: !0,
          rule: { kind: 'exact', origin: o.origin, scheme: o.protocol, raw: o.origin },
          normalized: o.origin,
        };
  } catch {
    return {
      ok: !1,
      raw: e,
      warning: `Ignored invalid origin rule "${e}". Include the scheme (e.g. "https://${e.replace(/^\/+/, '')}"), use a subdomain wildcard ("https://*.example.com"), "self", or "*".`,
    };
  }
}
function ht(t, e, n, r) {
  if (e.protocol !== 'https:' && e.protocol !== 'http:') return !1;
  switch (t.kind) {
    case 'all':
      return e.protocol === 'https:' || r;
    case 'scheme':
      return e.protocol === t.scheme;
    case 'self':
      return n !== null && e.origin === n;
    case 'exact':
      return e.origin === t.origin;
    case 'wildcard': {
      if (
        e.protocol !== t.scheme ||
        (t.port !== '' && e.port !== t.port) ||
        (t.port === '' && e.port !== '')
      )
        return !1;
      const o = e.hostname.toLowerCase();
      return o.endsWith(t.suffix) && o.length > t.suffix.length;
    }
  }
}
function vi(t) {
  return typeof t != 'object' || t === null ? !1 : 'grant' in t && t.grant !== void 0;
}
function ki(t) {
  const e = t.resource.attributes;
  return e.get('title') ?? e.get('filename') ?? t.resource.type ?? `(resource #${t.id})`;
}
function re(t, e, n) {
  let r;
  try {
    const o = n ?? (typeof location < 'u' && location.href ? new URL(location.href) : null);
    r = o !== null ? new URL(t, o) : new URL(t);
  } catch {
    return null;
  }
  return (r.protocol !== 'https:' && r.protocol !== 'http:') || !e.allowsFetch(r) ? null : r.href;
}
function vn(t = {}, e = {}) {
  const n = t.logLevel ?? 'warn',
    r = t.allowHttp === !0,
    o = t.allowSameOriginEmbed === !0,
    s = t.documentStyles !== !1,
    i = t.unlockNested !== !1,
    a =
      e.selfOrigin !== void 0
        ? e.selfOrigin
        : typeof location < 'u' && location.origin !== 'null'
          ? location.origin
          : null,
    c = e.logger ?? console,
    l = (m) => {
      n !== 'silent' && c.warn(`[Markdown2] ${m}`);
    },
    d = (m) => {
      n !== 'silent' && c.error(`[Markdown2] ${m}`);
    },
    f = (m) => {
      n === 'debug' && c.debug(`[Markdown2] ${m}`);
    },
    u = /* @__PURE__ */ new Map(),
    h = /* @__PURE__ */ new Map(),
    w = /* @__PURE__ */ new Map(),
    b = (m, v) => {
      const x = jt(v);
      return x.ok
        ? (m.set(x.normalized, x.rule), { ok: !0, normalized: x.normalized })
        : (l(x.warning), { ok: !1, warning: x.warning });
    };
  for (const m of t.allowOrigins ?? []) b(u, m);
  for (const m of t.allowFetch ?? []) b(h, m);
  for (const m of t.allowEmbed ?? []) b(w, m);
  const p = [];
  for (const m of t.keys ?? []) m != null && p.push(vi(m) ? m : { grant: m });
  const g = (m) => [...u.values(), ...(m === 'fetch' ? h.values() : w.values())],
    y = (m) => {
      if (m instanceof URL) return m;
      try {
        return new URL(m);
      } catch {
        return null;
      }
    };
  return {
    logLevel: n,
    allowHttp: r,
    allowSameOriginEmbed: o,
    documentStyles: s,
    unlockNested: i,
    selfOrigin: a,
    allowsFetch(m, v) {
      if (t.canFetch?.(m, v) === !0) return !0;
      for (const x of g('fetch')) if (ht(x, m, a, r)) return !0;
      return !1;
    },
    allowsEmbed(m, v) {
      const x = y(m);
      if (x === null) return !1;
      if (t.canEmbed?.(x.origin, v) === !0) return !0;
      for (const A of g('embed')) if (ht(A, x, a, r)) return !0;
      return !1;
    },
    allowsHttpUrl(m, v) {
      if (m.protocol !== 'http:') return !1;
      if (r) return !0;
      for (const x of g(v))
        if (
          (x.kind === 'exact' && x.scheme === 'http:' && x.origin === m.origin) ||
          (x.kind === 'scheme' && x.scheme === 'http:') ||
          (x.kind === 'wildcard' && x.scheme === 'http:' && ht(x, m, a, !0)) ||
          (x.kind === 'self' && a === m.origin)
        )
          return !0;
      return !1;
    },
    keysFor(m, v) {
      if (p.length === 0) return [];
      if (!i && m.id.includes('/')) return [];
      const x = v.toLowerCase(),
        A = m.resource.attributes.get('title'),
        S = m.resource.attributes.get('filename'),
        E = [];
      for (const L of p)
        (L.decoder !== void 0 && L.decoder.toLowerCase() !== x) ||
          (L.resource !== void 0 && L.resource !== m.id && L.resource !== A && L.resource !== S) ||
          E.push(L.grant);
      return E;
    },
    allowOrigin(m) {
      return b(u, m);
    },
    revokeOrigin(m) {
      const v = jt(m),
        x = v.ok ? v.normalized : m.trim();
      (u.delete(x), h.delete(x), w.delete(x));
    },
    allowedOrigins() {
      return [.../* @__PURE__ */ new Set([...u.keys(), ...h.keys(), ...w.keys()])];
    },
    warn: l,
    error: d,
    debug: f,
  };
}
function kn(t) {
  const e = t.trim();
  if (e === '') return {};
  if (e.startsWith('{'))
    try {
      const i = JSON.parse(e);
      if (typeof i != 'object' || i === null || Array.isArray(i)) return {};
      const a = i,
        c = (h) => (Array.isArray(h) ? h.filter((w) => typeof w == 'string') : void 0),
        l = c(a.allowOrigins),
        d = c(a.allowFetch),
        f = c(a.allowEmbed),
        u =
          a.logLevel === 'silent' || a.logLevel === 'warn' || a.logLevel === 'debug'
            ? a.logLevel
            : void 0;
      return {
        ...(l ? { allowOrigins: l } : {}),
        ...(d ? { allowFetch: d } : {}),
        ...(f ? { allowEmbed: f } : {}),
        ...(typeof a.allowHttp == 'boolean' ? { allowHttp: a.allowHttp } : {}),
        ...(typeof a.allowSameOriginEmbed == 'boolean'
          ? { allowSameOriginEmbed: a.allowSameOriginEmbed }
          : {}),
        ...(typeof a.documentStyles == 'boolean' ? { documentStyles: a.documentStyles } : {}),
        ...(u ? { logLevel: u } : {}),
      };
    } catch {
      return {};
    }
  const n = [],
    r = [],
    o = [],
    s = {};
  for (const i of e.split(';')) {
    const a = i.trim().split(/\s+/).filter(Boolean),
      c = a[0]?.toLowerCase();
    if (!c) continue;
    const l = a.slice(1);
    switch (c) {
      case 'allow-origins':
        n.push(...l);
        break;
      case 'allow-fetch':
        r.push(...l);
        break;
      case 'allow-embed':
        o.push(...l);
        break;
      case 'allow-http':
        s.allowHttp = l[0]?.toLowerCase() !== 'false';
        break;
      case 'allow-same-origin-embed':
        s.allowSameOriginEmbed = l[0]?.toLowerCase() !== 'false';
        break;
      case 'document-styles':
        s.documentStyles = l[0]?.toLowerCase() !== 'false';
        break;
      case 'log-level': {
        const d = l[0]?.toLowerCase();
        (d === 'silent' || d === 'warn' || d === 'debug') && (s.logLevel = d);
        break;
      }
    }
  }
  return (
    n.length > 0 && (s.allowOrigins = n),
    r.length > 0 && (s.allowFetch = r),
    o.length > 0 && (s.allowEmbed = o),
    s
  );
}
function xn(t) {
  const e = t ?? (typeof document < 'u' ? document : void 0);
  if (!e) return null;
  const n = Array.from(e.querySelectorAll('meta[name="markdown2-permissions"]'));
  if (n.length === 0) return null;
  const r = n
    .map((o) => o.getAttribute('content'))
    .filter((o) => o !== null && o.trim() !== '')
    .map(kn);
  return r.length === 0 ? null : Se(...r);
}
function Se(...t) {
  const e = [],
    n = [],
    r = [],
    o = [],
    s = [],
    i = [],
    a = {};
  for (const d of t)
    d &&
      (d.allowOrigins && e.push(...d.allowOrigins),
      d.allowFetch && n.push(...d.allowFetch),
      d.allowEmbed && r.push(...d.allowEmbed),
      d.keys && o.push(...d.keys),
      d.allowHttp !== void 0 && (a.allowHttp = d.allowHttp),
      d.allowSameOriginEmbed !== void 0 && (a.allowSameOriginEmbed = d.allowSameOriginEmbed),
      d.unlockNested !== void 0 && (a.unlockNested = d.unlockNested),
      d.documentStyles !== void 0 && (a.documentStyles = d.documentStyles),
      d.logLevel !== void 0 && (a.logLevel = d.logLevel),
      d.canFetch && s.push(d.canFetch),
      d.canEmbed && i.push(d.canEmbed));
  (e.length > 0 && (a.allowOrigins = e),
    n.length > 0 && (a.allowFetch = n),
    r.length > 0 && (a.allowEmbed = r),
    o.length > 0 && (a.keys = o));
  const c = s[0];
  s.length === 1 && c
    ? (a.canFetch = c)
    : s.length > 1 && (a.canFetch = (d, f) => s.some((u) => u(d, f)));
  const l = i[0];
  return (
    i.length === 1 && l
      ? (a.canEmbed = l)
      : i.length > 1 && (a.canEmbed = (d, f) => i.some((u) => u(d, f))),
    a
  );
}
function J(t) {
  const e = ki(t),
    n = t.resource.type ?? 'untyped';
  return `resource #${t.id} ("${e}", type="${n}", line ${t.startLine + 1})`;
}
function $n(t, e, n, r, o) {
  const s = J(e);
  if (r !== null) {
    const a = r.startsWith('http://')
      ? `Whitelist it upfront with permissions: { allowOrigins: ['${r}'] } (or allowFetch: ['${r}']), or on <markdown2-view allow-origins="${r}">, or <meta name="markdown2-permissions" content="allow-origins ${r}">.`
      : `Whitelist it upfront with permissions: { allowOrigins: ['${r}'] } (or allowFetch: ['${r}']), or on <markdown2-view allow-origins="${r}">, or <meta name="markdown2-permissions" content="allow-origins ${r}">.`;
    t.warn(`Blocked remote fetch for ${s}: "${n}" (origin "${r}" is not whitelisted). ${a}`);
  } else
    t.warn(
      `Blocked remote fetch for ${s}: "${n}". ${o ?? 'URI could not be resolved.'} If this is a relative URI, pass baseUrl (e.g. baseUrl: location.href) and whitelist 'self' in permissions.allowOrigins.`
    );
}
function ge(t, e, n, r) {
  const o = e ? J(e) : `fenced block (${r})`;
  t.warn(
    `Blocked remote view/embed for ${o}: requires origin "${n}" (${r}), which is not whitelisted. Whitelist it upfront with permissions: { allowOrigins: ['${n}'] } (or allowEmbed: ['${n}']), or on <markdown2-view allow-origins="${n}">, or <meta name="markdown2-permissions" content="allow-origins ${n}">.`
  );
}
function Sn(t, e, n, r = !1) {
  const o = J(e),
    s = r
      ? `Key was rejected for ${o} (encoding="${n}").`
      : `${o.charAt(0).toUpperCase()}${o.slice(1)} is encrypted (encoding="${n}") and locked.`;
  t.warn(
    `${s} To unlock upfront, pass permissions: { keys: [{ kind: 'passphrase', value: '...' }] } (or { kind: 'identity', value: 'AGE-SECRET-KEY-1...' }) to mount()/marked.parse({ async: true }), or call view.unlock('${e.id}', key).`
  );
}
function An(t, e, n, r) {
  const o = J(e),
    s = r ? `${n}: ${r}` : n;
  t.warn(`Failed to decode ${o} (${s}).`);
}
function Ve(t, e) {
  const n = e.node ? J(e.node) : `fenced block (type="${e.type}")`,
    r = e.error instanceof Error ? e.error.message : String(e.error);
  t.warn(`Handler for "${e.type}" failed on ${n}: ${r}`);
}
function ao(t, e) {
  const n = J(e),
    r = e.resource.encoding.join(' ');
  t.warn(
    `Cannot decode/render ${n} (encoding="${r}") in synchronous marked.parse(). Use await marked.parse(src, { async: true }) or mount(el, src).`
  );
}
function we(t, e, n, r) {
  const o = J(e);
  if (n === 'encoding')
    t.warn(
      `Unsupported encoding "${e.resource.encoding.join(' ')}" on ${o}. Register a decoder for it via decoders: [{ id: '...', position: 'any', decode: ... }].`
    );
  else {
    const s = r ? ` Did you mean "${r}"?` : '';
    t.warn(
      `No handler registered for media type "${e.resource.type ?? '(none)'}" on ${o}.${s} Register one via handlers: [{ types: ['${e.resource.type ?? '...'}'], render: ... }].`
    );
  }
}
const En = new Uint8Array([77, 50, 69, 67]),
  Ln = 1,
  Tn = 1,
  In = 2,
  co = 256,
  xi = (() => {
    const t = new Uint32Array(256);
    for (let e = 0; e < 256; e++) {
      let n = e;
      for (let r = 0; r < 8; r++) n = n & 1 ? 3988292384 ^ (n >>> 1) : n >>> 1;
      t[e] = n >>> 0;
    }
    return t;
  })();
function $i(t) {
  let e = 4294967295;
  for (const n of t) e = (xi[(e ^ n) & 255] ?? 0) ^ (e >>> 8);
  return (e ^ 4294967295) >>> 0;
}
function Si(t) {
  const e = new TextEncoder().encode(t.modelRef);
  if (e.length === 0 || e.length > co) throw new R(`invalid ecdc modelRef length (${e.length})`);
  if (!Number.isInteger(t.expectedLen) || t.expectedLen < 0 || t.expectedLen > 4294967295)
    throw new R(`invalid ecdc expectedLen (${t.expectedLen})`);
  const n = 16 + e.length,
    r = new Uint8Array(n + t.bitstream.length);
  (r.set(En, 0), (r[4] = Ln), (r[5] = Tn | In));
  const o = new DataView(r.buffer, r.byteOffset, r.byteLength);
  return (
    o.setUint16(6, e.length, !0),
    r.set(e, 8),
    o.setUint32(8 + e.length, t.expectedLen >>> 0, !0),
    o.setUint32(12 + e.length, t.uncompressedCrc32 >>> 0, !0),
    r.set(t.bitstream, n),
    r
  );
}
function Ai(t) {
  if (t.length < 16) throw new R('ecdc envelope truncated');
  for (let l = 0; l < 4; l++)
    if (t[l] !== En[l]) throw new R('invalid ecdc envelope magic (expected M2EC)');
  const e = t[4] ?? 0;
  if (e !== Ln) throw new R(`unsupported ecdc envelope version ${e}`);
  const n = t[5] ?? 0;
  if (n & -4) throw new R(`unsupported ecdc envelope flags 0x${n.toString(16)}`);
  if (!(n & Tn))
    throw new R('ecdc EOS mode is disallowed for untrusted decoding (LENGTH_DECLARED required)');
  if (!(n & In)) throw new R('ecdc envelope missing required CRC-32 flag');
  const r = new DataView(t.buffer, t.byteOffset, t.byteLength),
    o = r.getUint16(6, !0);
  if (o === 0 || o > co || t.length < 16 + o) throw new R('ecdc envelope modelRef out of bounds');
  let s;
  try {
    s = new TextDecoder('utf-8', { fatal: !0 }).decode(t.subarray(8, 8 + o));
  } catch {
    throw new R('ecdc envelope modelRef is not valid UTF-8', 'invalid-utf-8');
  }
  const i = r.getUint32(8 + o, !0),
    a = r.getUint32(12 + o, !0),
    c = t.subarray(16 + o);
  return { version: e, flags: n, modelRef: s, expectedLen: i, uncompressedCrc32: a, bitstream: c };
}
function Ei(t) {
  const e = [];
  for (const n of fe(t)) {
    if (_(n.node.rel) !== 'codec' || n.result.state !== 'decoded' || n.result.bytes === void 0)
      continue;
    const r = C(n.node.resource.type);
    if (r !== 'application/vnd.ecdc' && r !== 'application/octet-stream') continue;
    const o = n.node.resource.attributes.get('title');
    e.push({
      nodeId: n.node.id,
      token: n.node.token,
      ...(o !== void 0 ? { title: o } : {}),
      bytes: n.result.bytes,
    });
  }
  return e;
}
const Ut = 'markdown2.review/1',
  lo = 'markdown2.review-bundle/1',
  uo = 'application/vnd.markdown2.review+json',
  Nt = 4 * 1024 * 1024,
  Li = /* @__PURE__ */ new Set(['approved', 'changes-requested', 'commented']),
  Ti = /* @__PURE__ */ new Set(['open', 'resolved', 'wontfix']),
  Ii = /* @__PURE__ */ new Set(['comment', 'suggestion', 'issue']);
function ue(t) {
  return typeof t == 'object' && t !== null && !Array.isArray(t);
}
function N(t, e) {
  if (typeof t != 'string') throw new Error(`review field "${e}" must be a string`);
  return t;
}
function Oi(t, e) {
  if (!ue(t)) throw new Error(`comment[${e}] must be an object`);
  return {
    id: N(t.id, `comment[${e}].id`),
    author: N(t.author, `comment[${e}].author`),
    createdAt: N(t.createdAt, `comment[${e}].createdAt`),
    body: N(t.body, `comment[${e}].body`),
  };
}
function Ci(t) {
  if (!ue(t)) throw new Error('thread.anchor must be an object');
  const e = {};
  if (t.nodeId !== void 0) {
    if (t.nodeId !== null && typeof t.nodeId != 'string')
      throw new Error('anchor.nodeId must be string or null');
    e.nodeId = t.nodeId;
  }
  if (
    (t.resourceHash !== void 0 && (e.resourceHash = N(t.resourceHash, 'anchor.resourceHash')),
    t.lineStart !== void 0)
  ) {
    if (typeof t.lineStart != 'number' || !Number.isInteger(t.lineStart))
      throw new Error('anchor.lineStart must be int');
    e.lineStart = t.lineStart;
  }
  if (t.lineEnd !== void 0) {
    if (typeof t.lineEnd != 'number' || !Number.isInteger(t.lineEnd))
      throw new Error('anchor.lineEnd must be int');
    e.lineEnd = t.lineEnd;
  }
  if (t.quote !== void 0) {
    if (!ue(t.quote)) throw new Error('anchor.quote must be an object');
    e.quote = {
      exact: N(t.quote.exact, 'anchor.quote.exact'),
      ...(t.quote.prefix !== void 0 ? { prefix: N(t.quote.prefix, 'anchor.quote.prefix') } : {}),
      ...(t.quote.suffix !== void 0 ? { suffix: N(t.quote.suffix, 'anchor.quote.suffix') } : {}),
    };
  }
  return e;
}
function Mi(t, e) {
  if (!ue(t)) throw new Error(`thread[${e}] must be an object`);
  const n = N(t.kind, `thread[${e}].kind`);
  if (!Ii.has(n)) throw new Error(`invalid thread kind "${n}"`);
  const r = N(t.status, `thread[${e}].status`);
  if (!Ti.has(r)) throw new Error(`invalid thread status "${r}"`);
  if (!Array.isArray(t.comments)) throw new Error(`thread[${e}].comments must be an array`);
  return {
    id: N(t.id, `thread[${e}].id`),
    kind: n,
    status: r,
    anchor: Ci(t.anchor),
    ...(t.suggestion !== void 0 ? { suggestion: N(t.suggestion, `thread[${e}].suggestion`) } : {}),
    comments: t.comments.map((o, s) => Oi(o, s)),
  };
}
function zt(t) {
  if (!ue(t)) throw new Error('review must be a JSON object');
  if (t.schema !== Ut) throw new Error(`unsupported review schema "${String(t.schema)}"`);
  const e = N(t.verdict, 'verdict');
  if (!Li.has(e)) throw new Error(`invalid verdict "${e}"`);
  if (!Array.isArray(t.threads)) throw new Error('threads must be an array');
  const n =
    typeof t.reviewId == 'string' && t.reviewId !== ''
      ? t.reviewId
      : `${N(t.reviewer, 'reviewer')}:${N(t.createdAt, 'createdAt')}`;
  return {
    schema: Ut,
    reviewId: n,
    reviewer: N(t.reviewer, 'reviewer'),
    createdAt: N(t.createdAt, 'createdAt'),
    ...(t.updatedAt !== void 0 ? { updatedAt: N(t.updatedAt, 'updatedAt') } : {}),
    documentSha256: N(t.documentSha256, 'documentSha256'),
    verdict: e,
    threads: t.threads.map((r, o) => Mi(r, o)),
  };
}
function mo(t) {
  if (new TextEncoder().encode(t).length > Nt)
    throw new Error(`review JSON exceeds ${Nt} byte limit`);
  const e = JSON.parse(t);
  if (!ue(e)) throw new Error('review JSON root must be an object');
  if (e.schema === lo) {
    if (!Array.isArray(e.reviews)) throw new Error('review bundle "reviews" must be an array');
    return e.reviews.map((n) => zt(n));
  }
  return [zt(e)];
}
function Ri(t) {
  const e = G(t),
    n = t.split(/\r?\n/),
    r = /* @__PURE__ */ new Set();
  for (const o of e.children) {
    if (o.kind !== 'resource' || _(o.rel) !== 'review') continue;
    let s = o.startLine,
      i = o.endLine;
    o.syntax === 'wrapped' &&
      (s > 0 && n[s - 1]?.trim() === '<!--' && s--,
      i + 1 < n.length && n[i + 1]?.trim() === '-->' && i++);
    for (let a = s; a <= i; a++) r.add(a);
  }
  return r.size === 0
    ? t
    : n
        .filter((o, s) => !r.has(s))
        .join(
          `
`
        )
        .trimEnd() +
        `
`;
}
async function ji(t) {
  const e = new TextEncoder().encode(t),
    n = await globalThis.crypto.subtle.digest('SHA-256', e);
  return Array.from(new Uint8Array(n), (r) => r.toString(16).padStart(2, '0')).join('');
}
function Ui(t, e) {
  const n = e.quote;
  if (!n || n.exact === '') return null;
  const r = n.exact,
    o = [];
  let s = 0;
  for (; (s = t.indexOf(r, s)) !== -1;) (o.push(s), (s += Math.max(1, r.length)));
  const i = o[0];
  if (i === void 0) return null;
  if (o.length === 1) return { start: i, end: i + r.length, exact: !0 };
  const a = [0];
  for (let f = 0; f < t.length; f++)
    t[f] ===
      `
` && a.push(f + 1);
  const c = (f) => {
    let u = 0,
      h = a.length - 1;
    for (; u < h;) {
      const w = (u + h + 1) >> 1;
      (a[w] ?? 0) <= f ? (u = w) : (h = w - 1);
    }
    return u;
  };
  let l = i,
    d = -1;
  for (const f of o) {
    let u = 0;
    if (n.prefix) {
      const h = t.slice(Math.max(0, f - n.prefix.length), f);
      h === n.prefix ? (u += 100) : h.endsWith(n.prefix.slice(-12)) && (u += 40);
    }
    if (n.suffix) {
      const h = t.slice(f + r.length, f + r.length + n.suffix.length);
      h === n.suffix ? (u += 100) : h.startsWith(n.suffix.slice(0, 12)) && (u += 40);
    }
    if (e.lineStart !== void 0) {
      const h = Math.abs(c(f) - e.lineStart);
      h === 0 ? (u += 80) : h <= 50 && (u += Math.max(0, 50 - h));
    }
    u > d && ((d = u), (l = f));
  }
  return { start: l, end: l + r.length, exact: d >= 80 };
}
function Ni(t, e) {
  const n = /* @__PURE__ */ new Map();
  for (const r of t)
    n.set(r.reviewId, {
      ...r,
      threads: r.threads.map((o) => ({ ...o, comments: [...o.comments] })),
    });
  for (const r of e) {
    const o = n.get(r.reviewId);
    if (!o) {
      n.set(r.reviewId, {
        ...r,
        threads: r.threads.map((c) => ({ ...c, comments: [...c.comments] })),
      });
      continue;
    }
    const s = o.updatedAt ?? o.createdAt,
      i = r.updatedAt ?? r.createdAt;
    i >= s && ((o.verdict = r.verdict), (o.updatedAt = i));
    const a = new Map(o.threads.map((c) => [c.id, c]));
    for (const c of r.threads) {
      const l = a.get(c.id);
      if (!l) {
        const f = { ...c, comments: [...c.comments] };
        (o.threads.push(f), a.set(c.id, f));
        continue;
      }
      i >= s && ((l.status = c.status), c.suggestion !== void 0 && (l.suggestion = c.suggestion));
      const d = new Set(l.comments.map((f) => f.id));
      for (const f of c.comments) d.has(f.id) || (l.comments.push(f), d.add(f.id));
      l.comments.sort((f, u) => f.createdAt.localeCompare(u.createdAt));
    }
  }
  return [...n.values()];
}
function zi(t) {
  const e = [];
  for (const n of fe(t)) {
    if (_(n.node.rel) !== 'review' || n.result.state !== 'decoded' || n.result.bytes === void 0)
      continue;
    const r = C(n.node.resource.type);
    if (!(r !== uo && r !== 'application/json'))
      try {
        const o = new TextDecoder('utf-8', { fatal: !0 }).decode(n.result.bytes);
        for (const s of mo(o))
          e.push({
            review: s,
            source: 'embedded',
            sourceLabel: n.node.token ?? n.node.id,
          });
      } catch {}
  }
  return e;
}
function Pi(t) {
  const e = ['# Document Review Summary', ''];
  for (const n of t) {
    if (
      (e.push(`## Review by ${n.reviewer} — \`${n.verdict}\``),
      e.push(`_Created: ${n.createdAt}_`),
      e.push(''),
      n.threads.length === 0)
    ) {
      e.push('_No threads._', '');
      continue;
    }
    for (const r of n.threads) {
      const o =
        r.anchor.lineStart !== void 0
          ? `line ${r.anchor.lineStart + 1}`
          : r.anchor.nodeId
            ? `resource #${r.anchor.nodeId}`
            : 'document';
      (e.push(`### [${r.status.toUpperCase()}] ${r.kind} (${o})`),
        r.anchor.quote?.exact && e.push(`> ${r.anchor.quote.exact}`),
        r.suggestion !== void 0 &&
          e.push('', 'Suggested replacement:', '```markdown', r.suggestion, '```'));
      for (const s of r.comments) e.push('', `- **${s.author}** (${s.createdAt}): ${s.body}`);
      e.push('');
    }
  }
  return e.join(`
`);
}
const Xa = /* @__PURE__ */ Object.freeze(
  /* @__PURE__ */ Object.defineProperty(
    {
      __proto__: null,
      BASELINE_RELS: Lr,
      ByteQuota: be,
      DEFAULT_DOCUMENT_THEME_CSS: oo,
      DEFAULT_LIMITS: ke,
      DID_YOU_MEAN: Q,
      DecodeError: R,
      DecoderRegistry: Ht,
      FENCE_ALIASES: Et,
      GrantSet: K,
      HandlerRegistry: ce,
      KNOWN_RELS: Bt,
      KeyRejected: Z,
      LimitExceeded: ee,
      M2EC_FLAG_HAS_CRC32: In,
      M2EC_FLAG_LENGTH_DECLARED: Tn,
      M2EC_MAGIC: En,
      M2EC_VERSION: Ln,
      MAX_REVIEW_JSON_BYTES: Nt,
      MAX_TABLE_BYTES: Vt,
      MAX_TABLE_COLUMNS: At,
      MAX_TABLE_ROWS: St,
      REVIEW_BUNDLE_SCHEMA: lo,
      REVIEW_MEDIA_TYPE: uo,
      REVIEW_SCHEMA: Ut,
      TABS_RUNTIME_SCRIPT: so,
      TYPOGRAPHY_PRESETS: no,
      TYPOGRAPHY_STYLESHEET: at,
      UA_STYLESHEET: fn,
      analyseRels: Gt,
      anchorQuoteInText: Ui,
      appliedSheets: bn,
      applyBatchGrant: vr,
      base64Decoder: gr,
      batchScope: wr,
      buildTable: Yt,
      canonicalReviewDocumentSource: Ri,
      canonicalizeUri: Ue,
      collectCodecs: Ei,
      collectResources: fe,
      collectReviews: zi,
      collectStyles: hn,
      composeCascade: wn,
      crc32: $i,
      createPermissionPolicy: vn,
      decodeM2ecEnvelope: Ai,
      decodeResource: xr,
      defaultFenceHtml: xe,
      defaultHandlers: _r,
      defaultMathHtml: q,
      effectiveRel: _,
      encodeBase64: B,
      encodeM2ecEnvelope: Si,
      escapeHtml: k,
      extractDocumentTitle: io,
      extractMarkdownFragment: $r,
      fallbackFor: ae,
      fallbackHtml: mn,
      fenceAliasType: tn,
      findSiblingTabRuns: ln,
      formatResourceRef: J,
      formatReviewMarkdownSummary: Pi,
      graphvizHandler: fs,
      groupDefault: pn,
      gzipDecoder: br,
      hasHandler: tt,
      headerPresent: Xt,
      headingLabel: Vr,
      headingSlug: Ne,
      imageHandler: Pr,
      isCloser: mr,
      isForbiddenAddress: ts,
      isNumericCell: Mr,
      isSiblingTabGroup: Jr,
      jsonHandler: Nr,
      lastHeadingLevel: Ar,
      lockedUriPolicy: qo,
      logBlockedEmbed: ge,
      logBlockedFetch: $n,
      logDecodeFailure: An,
      logHandlerError: Ve,
      logLockedKey: Sn,
      logRequiresAsync: ao,
      logUnsupportedResource: we,
      markdownHandler: en,
      mergePermissions: Se,
      mergeReviews: Ni,
      minHeadingLevel: Sr,
      normaliseDocument: Zo,
      normaliseResolved: Or,
      parse: G,
      parseCsv: Zt,
      parseEncoding: $t,
      parseOpener: xt,
      parseOriginRule: jt,
      parsePermissionsMeta: kn,
      parseReviewJson: mo,
      parseTsv: Kt,
      readPagePermissions: xn,
      relToken: qt,
      renderHtml: st,
      renderHtmlDocument: yi,
      renderMarkdown: Bs,
      renderMarkdownBlocks: an,
      renderMarkdownBlocksSync: cn,
      renderMarkdownInline: Ct,
      renderMarkdownSync: qs,
      renderTabsHtml: ot,
      resolveAllowedImageUrl: re,
      resolveDocument: Jt,
      resourceTabLabel: dn,
      safeHref: ye,
      safeSaveName: nt,
      sandboxFrame: rt,
      sanitizeCss: to,
      scopeSelector: Yr,
      scopedCss: Rt,
      sectionize: X,
      sectionizeTabs: un,
      selectionFor: gn,
      sha256Hex: ji,
      shiftMarkdownHeadings: Er,
      splitUriFragment: Wt,
      staticState: Dt,
      tableHandler: Fr,
      tableHtml: Qt,
      tabsAttr: $e,
      textHandler: Ur,
      toFixtureJson: Ko,
      typeEssence: C,
      typographyCss: ro,
      uriDecoder: yr,
      usesMarkdown2Features: Ho,
      utf8Decoder: hr,
      validateReviewDocument: zt,
      wavedromHandler: hs,
      yamlHandler: zr,
    },
    Symbol.toStringTag,
    { value: 'Module' }
  )
);
function fo(t) {
  if (typeof t != 'object' || t === null) return !1;
  const e = t;
  return (e.kind === 'passphrase' || e.kind === 'identity') && typeof e.value == 'string';
}
const Fi = {
  id: 'age',
  position: 'any',
  capability: 'key',
  async decode(t, e) {
    const n = e.grant;
    if (!fo(n)) throw new Z('no key granted');
    const { Decrypter: r } = await import('./chunks/dist-D_tb25WP.js'),
      o = new r();
    n.kind === 'passphrase' ? o.addPassphrase(n.value) : o.addIdentity(n.value);
    let s;
    try {
      s = await o.decrypt(new Uint8Array(t));
    } catch {
      throw new Z('key rejected');
    }
    return (e.quota.charge(s.length), s);
  },
};
function Pt(t = []) {
  const e = new Ht();
  e.register(Fi);
  for (const n of t) e.register(n);
  return e;
}
function ve(t, e, n = {}) {
  let r;
  try {
    r = new URL(t);
  } catch {
    if (e === null)
      return {
        url: null,
        reason: `Relative URI "${t}" cannot be resolved without baseUrl. Pass baseUrl (e.g. baseUrl: location.href) and whitelist 'self'.`,
      };
    try {
      r = new URL(t, e);
    } catch {
      return { url: null, reason: `Malformed URI "${t}".` };
    }
    if (r.origin !== e.origin)
      return {
        url: null,
        reason: `Relative URI "${t}" resolved to a different origin ("${r.origin}") than baseUrl ("${e.origin}").`,
      };
  }
  return r.username !== '' || r.password !== ''
    ? { url: null, reason: `URI "${t}" contains embedded credentials, which are not permitted.` }
    : r.protocol === 'https:'
      ? { url: r }
      : r.protocol === 'http:'
        ? n.allowHttp === !0 ||
          n.policy?.allowsHttpUrl(r, 'fetch') === !0 ||
          (e !== null && r.origin === e.origin)
          ? { url: r }
          : {
              url: null,
              reason: `Plain http: URI "${r.href}" is blocked by default. To allow it, explicitly whitelist "${r.origin}" in permissions.allowOrigins (or set permissions.allowHttp: true).`,
            }
        : {
            url: null,
            reason: `Unsupported URI scheme "${r.protocol}" in "${t}". Only https: (or explicitly whitelisted http:) URIs can be fetched.`,
          };
}
function Ya(t, e, n = {}) {
  return ve(t, e, n).url;
}
function ho(t) {
  const e = t.maxBytes ?? 16777216,
    n = t.policy ? { policy: t.policy } : {},
    r = (o) => ve(o, t.base?.() ?? null, n);
  return {
    allows(o) {
      const { url: s } = r(o);
      return s === null
        ? !1
        : t.policy?.allowsFetch(s) === !0
          ? !0
          : t.origins?.().has(s.origin) === !0;
    },
    async resolve(o, s) {
      const i = r(o),
        a = i.url;
      if (a === null)
        throw new R(
          i.reason ?? 'only https: URIs, or references relative to the document, can be fetched'
        );
      let c;
      try {
        c = await fetch(a, {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          redirect: 'follow',
          ...(s ? { signal: s } : {}),
        });
      } catch (w) {
        const b = w instanceof Error ? w.message : String(w);
        throw new R(
          `Network error fetching "${a.href}": ${b}. Check CORS (Access-Control-Allow-Origin) on "${a.origin}" and your page's Content-Security-Policy (connect-src).`
        );
      }
      if (!c.ok)
        throw new R(
          `HTTP ${c.status}${c.statusText ? ` ${c.statusText}` : ''} fetching "${a.href}"`
        );
      if (c.body === null) return new Uint8Array(0);
      const l = c.body.getReader(),
        d = [];
      let f = 0;
      try {
        for (;;) {
          const { done: w, value: b } = await l.read();
          if (w) break;
          if (((f += b.length), f > e))
            throw new ee(`response from "${a.href}" exceeds ${e} bytes`);
          d.push(b);
        }
      } catch (w) {
        throw (await l.cancel().catch(() => {}), w);
      }
      const u = new Uint8Array(f);
      let h = 0;
      for (const w of d) (u.set(w, h), (h += w.length));
      return u;
    },
  };
}
const _i = 32,
  Kn = 256,
  Xn = 512,
  Yn = 256,
  pt = 1024,
  Y = (t) => typeof t == 'object' && t !== null && !Array.isArray(t),
  Ft = (t, e, n) => Math.min(n, Math.max(e, t)),
  We = (t) => (typeof t == 'number' && Number.isInteger(t) ? t : void 0),
  oe = (t) => (typeof t == 'string' ? t : typeof t == 'number' ? String(t) : ''),
  Qn = /[-+]?(?:Infinity|0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/y,
  Te = /[A-Za-z_$][\w$]*/y;
class Hi {
  constructor(e) {
    this.s = e;
  }
  i = 0;
  read() {
    const e = this.value(0);
    return (this.ws(), this.i < this.s.length && this.fail('unexpected text after the value'), e);
  }
  fail(e) {
    throw new Error(`WaveJSON: ${e} at offset ${this.i}`);
  }
  peek() {
    return this.s.charAt(this.i);
  }
  ws() {
    for (;;) {
      const e = this.peek();
      if (e === '') return;
      if (/\s/.test(e) || e === '\uFEFF') {
        this.i++;
        continue;
      }
      if (e === '/' && this.s.charAt(this.i + 1) === '/') {
        const n = this.s.indexOf(
          `
`,
          this.i
        );
        this.i = n < 0 ? this.s.length : n + 1;
        continue;
      }
      if (e === '/' && this.s.charAt(this.i + 1) === '*') {
        const n = this.s.indexOf('*/', this.i + 2);
        (n < 0 && this.fail('unterminated comment'), (this.i = n + 2));
        continue;
      }
      return;
    }
  }
  value(e) {
    (e > _i && this.fail('nested too deeply'), this.ws());
    const n = this.peek();
    return n === '{'
      ? this.object(e)
      : n === '['
        ? this.array(e)
        : n === '"' || n === "'"
          ? this.string()
          : this.scalar();
  }
  object(e) {
    this.i++;
    const n = [];
    for (;;) {
      if ((this.ws(), this.peek() === '}')) {
        this.i++;
        break;
      }
      const r = this.key();
      (this.ws(),
        this.peek() !== ':' && this.fail('expected ":"'),
        this.i++,
        n.push([r, this.value(e + 1)]),
        this.ws());
      const o = this.peek();
      if (o === ',') {
        this.i++;
        continue;
      }
      if (o === '}') {
        this.i++;
        break;
      }
      this.fail('expected "," or "}"');
    }
    return Object.fromEntries(n);
  }
  array(e) {
    this.i++;
    const n = [];
    for (;;) {
      if ((this.ws(), this.peek() === ']')) {
        this.i++;
        break;
      }
      (n.push(this.value(e + 1)), this.ws());
      const r = this.peek();
      if (r === ',') {
        this.i++;
        continue;
      }
      if (r === ']') {
        this.i++;
        break;
      }
      this.fail('expected "," or "]"');
    }
    return n;
  }
  key() {
    const e = this.peek();
    if (e === '"' || e === "'") return this.string();
    Te.lastIndex = this.i;
    const n = Te.exec(this.s);
    return (n || this.fail('expected a property name'), (this.i += n[0].length), n[0]);
  }
  hex(e) {
    const n = this.s.slice(this.i, this.i + e);
    return (
      (n.length !== e || !/^[0-9a-fA-F]+$/.test(n)) && this.fail('bad escape sequence'),
      (this.i += e),
      String.fromCharCode(Number.parseInt(n, 16))
    );
  }
  string() {
    const e = this.peek();
    this.i++;
    let n = '';
    for (;;) {
      this.i >= this.s.length && this.fail('unterminated string');
      const r = this.s.charAt(this.i++);
      if (r === e) return n;
      if (
        (r ===
          `
` && this.fail('newline in string'),
        r !== '\\')
      ) {
        n += r;
        continue;
      }
      const o = this.s.charAt(this.i++);
      switch (o) {
        case 'n':
          n += `
`;
          break;
        case 'r':
          n += '\r';
          break;
        case 't':
          n += '	';
          break;
        case 'b':
          n += '\b';
          break;
        case 'f':
          n += '\f';
          break;
        case 'v':
          n += '\v';
          break;
        case '0':
          n += '\0';
          break;
        case 'u':
          n += this.hex(4);
          break;
        case 'x':
          n += this.hex(2);
          break;
        case `
`:
          break;
        case '':
          this.fail('unterminated string');
          break;
        default:
          n += o;
      }
    }
  }
  scalar() {
    Qn.lastIndex = this.i;
    const e = Qn.exec(this.s);
    if (e) {
      this.i += e[0].length;
      const r = e[0].startsWith('-'),
        o = e[0].replace(/^[-+]/, ''),
        s = o === 'Infinity' ? 1 / 0 : Number(o);
      return r ? -s : s;
    }
    Te.lastIndex = this.i;
    const n = Te.exec(this.s)?.[0];
    return n === 'true' || n === 'false' || n === 'null' || n === 'NaN'
      ? ((this.i += n.length),
        n === 'true' ? !0 : n === 'false' ? !1 : n === 'null' ? null : Number.NaN)
      : this.fail('unexpected character');
  }
}
const ie = '#25222c',
  er = 30,
  Di = 7,
  Wi = 25,
  po = 16,
  Ie = 4,
  Bi = {
    '=': '#ffffff',
    2: '#ffffb4',
    3: '#ffe0b9',
    4: '#b9e0ff',
    5: '#ccfdfe',
    6: '#cdfdc5',
    7: '#f0c1fb',
    8: '#f5c2c0',
    9: '#d3d3d3',
  };
function go(t, e, n) {
  const r = Math.ceil(t),
    o = Math.ceil(e);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${r}" height="${o}" viewBox="0 0 ${r} ${o}" font-family="Helvetica, Arial, sans-serif" font-size="11" fill="${ie}">${n}</svg>`;
}
function qi(t) {
  const e = [],
    n = [];
  let r;
  for (let o = 0; o < t.length; o++) {
    const s = t.charAt(o);
    s === '|' && n.push(o);
    let i;
    if (s === '.' || s === '|') {
      if (r && !/[pnPN]/.test(r.ch)) {
        r.len++;
        continue;
      }
      i = { ch: r?.ch ?? 'x', start: o, len: 1 };
    } else i = { ch: /^[01lhpnPNzx=2-9]$/.test(s) ? s : 'x', start: o, len: 1 };
    (e.push(i), (r = i));
  }
  return { segs: e, gaps: n };
}
function Gi(t, e, n, r, o) {
  const { segs: s, gaps: i } = qi(t),
    a = r + Di,
    c = r + Wi,
    l = r + po,
    d = [],
    f = [],
    u = [];
  let h = null,
    w = 0;
  for (const p of s) {
    const g = n + p.start * o,
      y = g + p.len * o,
      m = g + o / 2;
    let v = l,
      x = l;
    switch (p.ch) {
      case '0':
      case 'l':
        ((v = c), (x = c), d.push(`M${g} ${c}H${y}`));
        break;
      case '1':
      case 'h':
        ((v = a), (x = a), d.push(`M${g} ${a}H${y}`));
        break;
      case 'z':
        d.push(`M${g} ${l}H${y}`);
        break;
      case 'p':
      case 'P':
        ((v = c), (x = c), d.push(`M${g} ${c}V${a}H${m}V${c}H${y}`));
        break;
      case 'n':
      case 'N':
        ((v = a), (x = a), d.push(`M${g} ${a}V${c}H${m}V${a}H${y}`));
        break;
      case 'x':
        f.push(`<path d="M${g} ${a}H${y}V${c}H${g}Z" fill="#e6e1d6" stroke="${ie}"/>`);
        break;
      default: {
        const A = Bi[p.ch] ?? '#ffffff';
        f.push(
          `<path d="M${g} ${l}L${g + Ie} ${a}H${y - Ie}L${y} ${l}L${y - Ie} ${c}H${g + Ie}Z" fill="${A}" stroke="${ie}"/>`
        );
        const S = e[w++] ?? '';
        S !== '' &&
          u.push(`<text x="${(g + y) / 2}" y="${l + 4}" text-anchor="middle">${k(S)}</text>`);
      }
    }
    (h !== null && h !== v && d.push(`M${g} ${h}V${v}`), (h = x));
  }
  for (const p of i) {
    const g = n + p * o + o / 2;
    d.push(`M${g - 4} ${l + 7}L${g} ${l - 7}M${g} ${l + 7}L${g + 4} ${l - 7}`);
  }
  return (
    (d.length === 0 ? '' : `<path d="${d.join('')}" fill="none" stroke="${ie}"/>`) +
    f.join('') +
    u.join('')
  );
}
function bo(t, e, n) {
  if (n > 8) throw new Error('WaveJSON: groups are nested too deeply');
  for (const r of t)
    if ((Array.isArray(r) ? bo(r, e, n + 1) : Y(r) && e.push(r), e.length > Kn))
      throw new Error(`WaveJSON: more than ${Kn} signals`);
}
function Ji(t, e) {
  const n = [];
  bo(e, n, 0);
  const r = Y(t.config) ? t.config : {},
    o = 40 * Ft(We(r.hscale) ?? 1, 1, 4),
    s = n.map((b) => oe(b.name));
  let i = 1;
  for (const b of n)
    if (typeof b.wave == 'string') {
      if (b.wave.length > Xn) throw new Error(`WaveJSON: a wave is limited to ${Xn} steps`);
      i = Math.max(i, b.wave.length);
    }
  const a = s.reduce((b, p) => Math.max(b, p.length), 0),
    c = a === 0 ? 10 : Math.min(240, a * 7) + 20,
    l = Y(t.head) ? oe(t.head.text) : '',
    d = Y(t.foot) ? oe(t.foot.text) : '',
    f = l === '' ? 8 : 30,
    u = c + i * o + 14,
    h = f + n.length * er + (d === '' ? 8 : 28);
  let w = '';
  return (
    l !== '' &&
      (w += `<text x="${u / 2}" y="19" text-anchor="middle" font-size="14" font-weight="bold">${k(l)}</text>`),
    n.forEach((b, p) => {
      const g = f + p * er,
        y = s[p] ?? '';
      if (
        (y !== '' && (w += `<text x="${c - 8}" y="${g + po + 4}" text-anchor="end">${k(y)}</text>`),
        typeof b.wave != 'string')
      )
        return;
      const m = Array.isArray(b.data)
        ? b.data.map(oe)
        : typeof b.data == 'string'
          ? b.data.split(/\s+/).filter((v) => v !== '')
          : [];
      w += Gi(b.wave, m, c, g, o);
    }),
    d !== '' &&
      (w += `<text x="${u / 2}" y="${h - 10}" text-anchor="middle" font-size="12">${k(d)}</text>`),
    go(u, h, w)
  );
}
const tr = 78,
  Oe = 40;
function Vi(t, e) {
  if (e.length > Yn) throw new Error(`WaveJSON: more than ${Yn} register fields`);
  const n = [];
  let r = 0;
  for (const h of e) {
    if (!Y(h)) throw new Error('WaveJSON: a register field is an object');
    const w = We(h.bits);
    if (w === void 0 || w < 1 || w > pt)
      throw new Error('WaveJSON: a field needs "bits" of 1 or more');
    if ((n.push({ lo: r, bits: w, name: oe(h.name), attr: oe(h.attr) }), (r += w), r > pt))
      throw new Error(`WaveJSON: more than ${pt} bits`);
  }
  const o = Y(t.config) ? t.config : {},
    s = We(o.bits),
    i = s !== void 0 && s >= r ? s : Math.max(1, r),
    a = Ft(We(o.lanes) ?? 1, 1, 16),
    c = Math.ceil(i / a),
    l = Ft(typeof o.hspace == 'number' && Number.isFinite(o.hspace) ? o.hspace : 640, 200, 2e3),
    d = l / c,
    f = 10;
  let u = '';
  for (let h = 0; h < a; h++) {
    const w = (a - 1 - h) * c,
      b = w + c,
      g = h * tr + 4 + 16;
    u += `<rect x="${f}" y="${g}" width="${l}" height="${Oe}" fill="none" stroke="${ie}"/>`;
    for (const y of n) {
      const m = Math.max(y.lo, w),
        v = Math.min(y.lo + y.bits, b);
      if (m >= v) continue;
      const x = f + (b - v) * d,
        A = (v - m) * d;
      ((u += `<rect x="${x}" y="${g}" width="${A}" height="${Oe}" fill="none" stroke="${ie}"/>`),
        y.name !== '' &&
          (u += `<text x="${x + A / 2}" y="${g + Oe / 2 + 4}" text-anchor="middle" font-size="12">${k(y.name)}</text>`));
      const S = v === y.lo + y.bits,
        E = m === y.lo;
      (S && (u += `<text x="${x + 2}" y="${g - 4}" font-size="9">${v - 1}</text>`),
        E &&
          !(S && y.bits === 1) &&
          (u += `<text x="${x + A - 2}" y="${g - 4}" font-size="9" text-anchor="end">${m}</text>`),
        E &&
          y.attr !== '' &&
          (u += `<text x="${x + A / 2}" y="${g + Oe + 14}" text-anchor="middle" font-size="10">${k(y.attr)}</text>`));
    }
  }
  return go(l + 2 * f, a * tr + 8, u);
}
function yo(t) {
  const e = new Hi(t).read();
  if (!Y(e)) throw new Error('WaveJSON: expected an object');
  if (Array.isArray(e.signal)) return Ji(e, e.signal);
  if (Array.isArray(e.reg)) return Vi(e, e.reg);
  throw new Error('WaveJSON: expected "signal" or "reg"');
}
const Zi = /* @__PURE__ */ Object.freeze(
    /* @__PURE__ */ Object.defineProperty(
      {
        __proto__: null,
        waveToSvg: yo,
      },
      Symbol.toStringTag,
      { value: 'Module' }
    )
  ),
  wo = new TextDecoder('utf-8'),
  z = (t) => new TextDecoder('utf-8', { fatal: !0 }).decode(t),
  Ki = 256 * 1024,
  Xi = {
    types: ['text/plain'],
    render: (t) => `<pre class="m2-text">${k(wo.decode(t))}</pre>`,
  },
  Yi = {
    types: ['application/json'],
    render: (t) => {
      const e = JSON.parse(z(t));
      return `<pre class="m2-json">${k(JSON.stringify(e, null, 2))}</pre>`;
    },
  },
  Qi = {
    types: ['application/yaml'],
    render: (t) => `<pre class="m2-yaml">${k(wo.decode(t))}</pre>`,
  },
  ea = {
    types: ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml'],
    render: (t, e) => {
      const n = e.node?.resource.attributes,
        r = n?.get('title') ?? n?.get('filename') ?? '';
      return `<img class="m2-image" alt="${k(r)}" src="data:${k(e.type)};base64,${B(t)}">`;
    },
  },
  ta = {
    types: ['text/csv', 'text/tab-separated-values'],
    render: (t, e) => {
      if (t.length > Vt) throw new Error('table too large');
      const n = z(t),
        r = e.type === 'text/tab-separated-values' ? 'tsv' : 'csv',
        o = r === 'tsv' ? Kt(n) : Zt(n);
      return Qt(Yt(o, Xt(e.node?.resource.type)), r);
    },
  },
  na = {
    types: ['text/vnd.wavedrom'],
    render: (t, e) => {
      const n = z(t);
      if (n.length > Ki) throw new Error('diagram too large');
      const r = yo(n),
        o = e.node?.resource.attributes.get('title') ?? 'WaveDrom diagram';
      return `<div class="m2-wave-block"><img class="m2-wavedrom" alt="${k(o)}" src="data:image/svg+xml;base64,${B(new TextEncoder().encode(r))}"></div>`;
    },
  },
  ra = 'text/uri-list',
  oa = 'allow-scripts allow-same-origin allow-popups allow-presentation';
function sa() {
  return typeof location > 'u' ? void 0 : location.origin;
}
function vo(t, e = {}) {
  const n = e.appOrigin !== void 0 ? e.appOrigin : sa();
  let r;
  try {
    r = z(t);
  } catch {
    return { url: null, reason: 'Embedded page payload is not valid UTF-8.' };
  }
  const o = r
    .split(/\r?\n/)
    .map((c) => c.trim())
    .find((c) => c !== '' && !c.startsWith('#'));
  if (o === void 0) return { url: null, reason: 'No URL found in text/uri-list payload.' };
  let s;
  try {
    s = new URL(o);
  } catch {
    return { url: null, reason: `Malformed URL "${o}" in text/uri-list.` };
  }
  if (s.username !== '' || s.password !== '')
    return {
      url: null,
      reason: `Embedded page URL "${o}" contains credentials, which are not permitted.`,
    };
  const i = s.protocol === 'https:',
    a = s.protocol === 'http:' && e.policy?.allowsHttpUrl(s, 'embed') === !0;
  return !i && !a
    ? {
        url: null,
        reason:
          s.protocol === 'http:'
            ? `Plain http: embedded page "${s.href}" is blocked by default. To allow it, explicitly whitelist "${s.origin}" in permissions.allowOrigins (or allowEmbed) or set permissions.allowHttp: true.`
            : `Unsupported scheme "${s.protocol}" for embedded page "${o}". Only https: (or explicitly whitelisted http:) pages can be embedded.`,
      }
    : n !== void 0 && s.origin === n && e.policy?.allowSameOriginEmbed !== !0
      ? {
          url: null,
          reason: `Same-origin embedded page "${s.href}" is blocked by default to prevent embedded frames from reaching host page state. To allow it, set permissions: { allowOrigins: ['self'], allowSameOriginEmbed: true }.`,
        }
      : { url: s };
}
function ia(t, e) {
  return vo(t, typeof e == 'string' ? { appOrigin: e } : (e ?? {})).url;
}
const aa = {
  types: [ra],
  remote: (t, e, n) => {
    const r = ia(t, n ? { policy: n } : void 0);
    return r === null ? null : { origin: r.origin, label: r.host };
  },
  render: (t, e) => {
    const n = vo(t, e.policy ? { policy: e.policy } : void 0),
      r = n.url;
    if (r === null) throw new Error(n.reason ?? 'not an https: page on another site');
    const o = k(r.href);
    if (!e.remoteAllowed(r.origin))
      return (
        e.policy && ge(e.policy, e.node, r.origin, r.host),
        `<div class="m2-embed m2-embed-pending"><span class="m2-embed-host">🌐 ${k(r.host)}</span><span>Embedded page, not loaded.</span><a href="${o}" target="_blank" rel="noopener noreferrer nofollow">${o}</a><span class="m2-load-slot"></span></div>`
      );
    const s = e.node?.resource.attributes.get('title') ?? r.host;
    return `<div class="m2-embed"><iframe class="m2-embed-frame" src="${o}" title="${k(s)}" sandbox="${oa}" allow="fullscreen; picture-in-picture" allowfullscreen referrerpolicy="no-referrer" credentialless loading="lazy"></iframe></div>`;
  },
};
function ko() {
  return [Xi, Yi, Qi, ea, ta, na, aa];
}
const ca = /* @__PURE__ */ new Set([
    'dot',
    'neato',
    'fdp',
    'sfdp',
    'circo',
    'twopi',
    'osage',
    'patchwork',
  ]),
  la = /^[\w.-]{1,64}$/,
  da = /* @__PURE__ */ new Set(['liberty', 'bright', 'positron']),
  gt = {
    'text/javascript': 'javascript',
    'text/css': 'css',
    'application/sql': 'sql',
    'application/xml': 'xml',
    'text/x-python': 'python',
    'application/x-sh': 'shell',
  },
  bt = 'https://www.gstatic.com',
  yt = 'https://tiles.openfreemap.org',
  wt = 'https://webr.r-wasm.org',
  ua = /^[\w.+-]{1,32}$/;
function ma() {
  try {
    return new URL(
      /* @vite-ignore */
      '../sandbox/',
      import.meta.url
    ).href;
  } catch {
    return '/sandbox/';
  }
}
function P(t, e, n, r, o) {
  const i = `${t.endsWith('/') ? t : `${t}/`}${e}.html`,
    a = B(new TextEncoder().encode(n)),
    c = o === void 0 ? '' : ` data-m2-lang="${k(o)}"`;
  return `<iframe class="m2-frame" data-m2-frame="${e}" sandbox="allow-scripts" referrerpolicy="no-referrer" src="${k(i)}" title="${k(r)}" data-m2-payload="${a}"${c}></iframe>`;
}
function xo(t) {
  if (t == null) return '';
  if (typeof t == 'object') {
    const e = t;
    return typeof e.f == 'string'
      ? e.f
      : typeof e.label == 'string'
        ? e.label
        : 'v' in e
          ? xo(e.v)
          : JSON.stringify(t);
  }
  return String(t);
}
function fa(t) {
  const [e = [], ...n] = t,
    r = (o, s) => `<tr>${o.map((i) => `<${s}>${k(xo(i))}</${s}>`).join('')}</tr>`;
  return `<table class="m2-chart-data"><thead>${r(e, 'th')}</thead><tbody>${n
    .slice(0, 50)
    .map((o) => r(o, 'td'))
    .join('')}</tbody></table>`;
}
function nr(t) {
  const e = JSON.parse(z(t));
  if (typeof e != 'object' || e === null || Array.isArray(e))
    throw new Error('a chart is a JSON object');
  const n = e,
    r = n.chartType;
  if (typeof r != 'string' || !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(r))
    throw new Error('chartType must be a chart name such as "PieChart"');
  const o = n.data;
  if (!Array.isArray(o) || o.length === 0 || !o.every(Array.isArray))
    throw new Error('data must be a non-empty array of rows');
  const s = n.options ?? {};
  if (typeof s != 'object' || s === null || Array.isArray(s))
    throw new Error('options must be an object');
  return { chartType: r, data: o, options: s };
}
function rr(t) {
  const e = JSON.parse(z(t));
  if (typeof e != 'object' || e === null || Array.isArray(e))
    throw new Error('GeoJSON must be an object');
  const n = e,
    r =
      n.type === 'FeatureCollection' && Array.isArray(n.features)
        ? n.features
        : n.type === 'Feature'
          ? [n]
          : typeof n.type == 'string'
            ? [{ type: 'Feature', properties: {}, geometry: n }]
            : null;
  if (r === null) throw new Error('not a valid GeoJSON object');
  const o = r.map((s, i) => {
    const a = typeof s.properties == 'object' && s.properties !== null ? s.properties : {},
      c = typeof s.geometry == 'object' && s.geometry !== null ? s.geometry : {},
      l =
        typeof a.name == 'string'
          ? a.name
          : typeof a.title == 'string'
            ? a.title
            : `Feature ${i + 1}`,
      d = typeof c.type == 'string' ? c.type : 'Unknown';
    return { name: l, geometry: d };
  });
  return { json: n, features: o };
}
function Qa(t = {}) {
  const e = t.baseUrl ?? ma(),
    n = {
      types: ['text/vnd.mermaid'],
      render: (w, b) => {
        const p = z(w),
          g = b.node?.resource.attributes.get('title') ?? 'Mermaid diagram';
        return `<div class="m2-frame-host m2-diagram"><pre class="m2-frame-fallback"><code class="language-mermaid">${k(p)}</code></pre>${P(e, 'mermaid', p, g)}</div>`;
      },
    },
    r = {
      types: ['text/vnd.graphviz'],
      render: (w, b) => {
        const p = z(w),
          g = b.node?.resource.attributes.get('layout'),
          y = g !== void 0 && ca.has(g) ? g : 'dot',
          m = b.node?.resource.attributes.get('title') ?? 'Graphviz graph';
        return `<div class="m2-frame-host m2-diagram m2-graphviz"><pre class="m2-frame-fallback"><code class="language-dot">${k(p)}</code></pre>${P(e, 'graphviz', p, m, y)}</div>`;
      },
    },
    o = {
      types: ['application/x-tex', 'application/mathml+xml'],
      render: (w, b) => {
        const p = z(w);
        if (b.inline === !0 && b.type !== 'application/mathml+xml')
          return `<span class="m2-frame-host m2-math-inline-host"><code class="m2-frame-fallback language-math m2-math-inline">${k(p)}</code>${P(e, 'math', p, 'Mathematics', 'tex-inline')}</span>`;
        const g = b.type === 'application/mathml+xml' ? 'mathml' : 'tex',
          y = b.node?.resource.attributes.get('title') ?? 'Mathematics';
        return `<div class="m2-frame-host m2-math-block"><pre class="m2-frame-fallback"><code class="language-${g}">${k(p)}</code></pre>${P(e, 'math', p, y, g)}</div>`;
      },
    },
    s = {
      types: ['text/vnd.tartlet'],
      render: (w, b) => {
        const p = z(w),
          g = b.node?.resource.attributes,
          y = g?.get('title') ?? 'Tartlet sketch',
          m = g?.get('tartlet-seed'),
          v = m !== void 0 && la.test(m) ? m : void 0;
        return `<div class="m2-frame-host m2-diagram m2-tartlet"><pre class="m2-frame-fallback"><code class="language-tartlet">${k(p)}</code></pre>${P(e, 'tartlet', p, y, v)}</div>`;
      },
    },
    i = {
      types: ['text/vnd.datacalc', 'application/vnd.datacalc+json'],
      render: (w, b) => {
        const p = z(w),
          g = b.type === 'application/vnd.datacalc+json';
        if (g) {
          const m = JSON.parse(p);
          if (typeof m != 'object' || m === null || Array.isArray(m))
            throw new Error('a DataCalculator JSON workbook is an object');
        }
        const y = b.node?.resource.attributes.get('title') ?? 'Calculator';
        return `<div class="m2-frame-host m2-calc"><pre class="m2-frame-fallback"><code class="language-${g ? 'json' : 'datacalc'}">${k(p)}</code></pre>${P(e, 'datacalc', p, y, g ? 'json' : 'text')}</div>`;
      },
    },
    a = {
      types: ['application/vnd.plotly.v1+json'],
      render: (w, b) => {
        const p = JSON.parse(z(w));
        if (typeof p != 'object' || p === null || Array.isArray(p) || !Array.isArray(p.data))
          throw new Error('a Plotly figure is a JSON object with a data array');
        const g = b.node?.resource.attributes.get('title') ?? 'Plotly chart',
          y = JSON.stringify(p, null, 2),
          m =
            y.length > 4e3
              ? `${y.slice(0, 4e3)}
…`
              : y;
        return `<div class="m2-frame-host m2-diagram m2-chart m2-plotly"><pre class="m2-frame-fallback"><code class="language-json">${k(m)}</code></pre>${P(e, 'plotly', JSON.stringify(p), g)}</div>`;
      },
    },
    c = {
      types: ['application/vnd.vegalite.v5+json'],
      render: (w, b) => {
        const p = JSON.parse(z(w));
        if (typeof p != 'object' || p === null || Array.isArray(p))
          throw new Error('a Vega-Lite spec is a JSON object');
        const g = b.node?.resource.attributes.get('title') ?? 'Vega-Lite chart',
          y = JSON.stringify(p, null, 2),
          m =
            y.length > 4e3
              ? `${y.slice(0, 4e3)}
…`
              : y;
        return `<div class="m2-frame-host m2-diagram m2-chart m2-vega"><pre class="m2-frame-fallback"><code class="language-json">${k(m)}</code></pre>${P(e, 'vega', JSON.stringify(p), g)}</div>`;
      },
    },
    l = {
      types: ['application/vnd.google.charts+json'],
      remote: (w) => {
        try {
          return (nr(w), { origin: bt, label: 'Google Charts (www.gstatic.com)' });
        } catch {
          return null;
        }
      },
      render: (w, b) => {
        const p = nr(w),
          g = b.node?.resource.attributes.get('title') ?? p.chartType,
          y = b.remoteAllowed(bt);
        !y && b.policy && ge(b.policy, b.node, bt, 'Google Charts (www.gstatic.com)');
        const m = y
            ? 'Drawing with Google Charts…'
            : 'Google Chart, not loaded. Its data is shown below.',
          v = y ? P(e, 'gchart', JSON.stringify(p), g) : '',
          x = y ? '' : '<span class="m2-load-slot"></span>';
        return `<div class="m2-frame-host m2-gchart"><div class="m2-frame-fallback"><p class="m2-chart-note">${k(m)}</p>${x}${fa(p.data)}</div>${v}</div>`;
      },
    },
    d = {
      types: ['application/geo+json'],
      remote: (w) => {
        try {
          return (rr(w), { origin: yt, label: 'OpenFreeMap (tiles.openfreemap.org)' });
        } catch {
          return null;
        }
      },
      render: (w, b) => {
        const p = rr(w),
          g = b.node?.resource.attributes,
          y = g?.get('title') ?? 'Map',
          m = g?.get('basemap'),
          v = m !== void 0 && da.has(m) ? m : 'liberty',
          x = b.remoteAllowed(yt);
        !x && b.policy && ge(b.policy, b.node, yt, 'OpenFreeMap (tiles.openfreemap.org)');
        const A = x ? 'Drawing the map…' : 'Map, not loaded. Its features are listed below.',
          S = x ? P(e, 'map', JSON.stringify(p.json), y, v) : '',
          E = x ? '' : '<span class="m2-load-slot"></span>',
          L = p.features
            .slice(0, 50)
            .map(
              (I, O) => `<tr><td>${O + 1}</td><td>${k(I.name)}</td><td>${k(I.geometry)}</td></tr>`
            )
            .join(''),
          T = `<p class="m2-geo-bounds">${p.features.length} feature${p.features.length === 1 ? '' : 's'}</p><table class="m2-geo-data"><thead><tr><th>#</th><th>Name</th><th>Geometry</th></tr></thead><tbody>${L}</tbody></table>`;
        return `<div class="m2-frame-host m2-geo"><div class="m2-frame-fallback"><p class="m2-chart-note">${k(A)}</p>${E}${T}</div>${S}</div>`;
      },
    },
    f = {
      types: ['model/x3d+xml', 'model/x3d-vrml', 'model/vrml'],
      render: (w, b) => {
        const p = z(w),
          g = b.type === 'model/x3d+xml' ? 'xml' : 'vrml',
          y = b.node?.resource.attributes.get('title') ?? 'X3D scene';
        return `<div class="m2-frame-host m2-x3d"><pre class="m2-frame-fallback"><code class="language-${g}">${k(p)}</code></pre>${P(e, 'x3d', p, y, g)}</div>`;
      },
    },
    u = {
      types: Object.keys(gt),
      render: (w, b) => {
        const p = z(w),
          g = Object.hasOwn(gt, b.type) ? (gt[b.type] ?? 'plaintext') : 'plaintext';
        return `<pre class="m2-frame-host m2-code"><code class="language-${k(g)}"><span class="m2-frame-fallback">${k(p)}</span>${P(e, 'code', p, `${g} code`, g)}</code></pre>`;
      },
    };
  return [
    n,
    r,
    o,
    s,
    i,
    {
      types: ['text/vnd.rts', 'text/vnd.observatory.r'],
      remote: (w) => {
        try {
          return (z(w), { origin: wt, label: 'WebR runtime (webr.r-wasm.org)' });
        } catch {
          return null;
        }
      },
      render: (w, b) => {
        const p = z(w),
          g = b.node?.resource.attributes,
          y = g?.get('title') ?? 'R Component',
          v = g?.get('rts-mode') === 'manual' ? 'manual' : 'auto',
          x = g?.get('rts-window'),
          A = x !== void 0 && ua.test(x) ? x : void 0,
          S = g?.get('rts-code'),
          E = S === 'show' ? !0 : S === 'hide' ? !1 : void 0,
          T = g?.get('rts-editable') === 'false' ? !1 : void 0,
          O = g?.get('rts-network') === 'false' ? !1 : void 0,
          j = b.remoteAllowed(wt);
        !j && b.policy && ge(b.policy, b.node, wt, 'WebR runtime (webr.r-wasm.org)');
        const H = { title: y, mode: v };
        (A !== void 0 && (H.start = A),
          E !== void 0 && (H.showCode = E),
          T !== void 0 && (H.editable = T),
          O !== void 0 && (H.allowNetwork = O));
        const Ae = j
            ? 'Loading R component (WebR)…'
            : 'Live R component, not loaded (requires webr.r-wasm.org). Its source is shown below.',
          te = j ? P(e, 'rts', p, y, JSON.stringify(H)) : '',
          Ee = j ? '' : '<span class="m2-load-slot"></span>';
        return `<div class="m2-frame-host m2-rts"><div class="m2-frame-fallback"><p class="m2-chart-note">${k(Ae)}</p>${Ee}<pre><code class="language-r">${k(p)}</code></pre></div>${te}</div>`;
      },
    },
    a,
    c,
    l,
    d,
    f,
    u,
  ];
}
function $o(t) {
  const e = /* @__PURE__ */ new Map();
  for (const n of t)
    for (const r of n.types) {
      const o = C(r);
      o !== void 0 && o !== '' && e.set(o, n);
    }
  return e;
}
function So(t, e, n) {
  const r = new ce([en]);
  for (const o of t)
    r.register({
      types: o.types,
      capabilities: ['view'],
      render: (s, i) =>
        new Promise((a) => {
          a(
            o.render(s, {
              type: i.type,
              ...(i.node ? { node: i.node } : {}),
              ...(i.inline !== void 0 ? { inline: i.inline } : {}),
              remoteAllowed: (c) => e(i.node, c),
              ...(n ? { policy: n } : {}),
            })
          );
        }),
    });
  return r;
}
const On = 'requires-async',
  Ao = new TextEncoder(),
  me = () => {},
  ha = /^[A-Za-z0-9+/]*={0,2}$/;
function pa(t) {
  const e = new TextDecoder().decode(t).replace(/[ \t\n\r\f]/g, '');
  if (e.length % 4 !== 0 || !ha.test(e)) throw new Error('invalid base64');
  const n = atob(e);
  return Uint8Array.from(n, (r) => r.charCodeAt(0));
}
function ga(t, e) {
  let n = t.resource.payload;
  for (const r of t.resource.encoding)
    if (r === 'utf-8')
      try {
        new TextDecoder('utf-8', { fatal: !0 }).decode(n);
      } catch {
        return { state: 'failed', error: 'invalid-utf-8' };
      }
    else if (r === 'base64') {
      try {
        n = pa(n);
      } catch {
        return { state: 'failed', error: 'decode-error' };
      }
      try {
        e.charge(n.length);
      } catch (o) {
        if (o instanceof ee) return { state: 'failed', error: 'limit-exceeded' };
        throw o;
      }
    } else return null;
  return { bytes: n };
}
function ba(t, e) {
  const n = new be(e.limits.maxDecodedBytes),
    r = { resources: t.children.filter((i) => i.kind === 'resource').length },
    o = (i, a, c) => {
      e.diagnostics.push({ code: a, message: c, line: i.startLine, nodeId: i.id });
    },
    s = (i, a) => {
      const c = [];
      for (const l of i.children) {
        if (l.kind === 'prose') {
          c.push(l);
          continue;
        }
        const d = { kind: 'resource', node: l };
        let f;
        const u = Dt(l, { registry: e.registry, grants: e.grants });
        if (u !== 'runnable') f = { ...d, state: u.state, ...(u.error ? { error: u.error } : {}) };
        else {
          const h = ga(l, n);
          h === null
            ? (f = { ...d, state: 'unsupported', error: On })
            : 'bytes' in h
              ? (f = { ...d, state: 'decoded', bytes: h.bytes })
              : ((f = { ...d, state: h.state, error: h.error }),
                o(l, h.error, `Decoding failed: ${h.error}`));
        }
        if (f.state === 'decoded' && f.bytes && C(l.resource.type) === 'text/markdown')
          if (a + 1 > e.limits.maxDepth)
            ((f = { ...d, state: 'failed', error: 'limit-exceeded' }),
              o(l, 'limit-exceeded', 'Nesting depth limit exceeded'));
          else {
            let h;
            try {
              h = new TextDecoder('utf-8', { fatal: !0 }).decode(f.bytes);
            } catch {
              ((f = { ...d, state: 'failed', error: 'invalid-utf-8' }),
                o(l, 'invalid-utf-8', 'Nested text/markdown is not valid UTF-8'));
            }
            if (h !== void 0) {
              const w = G(h, { idPrefix: `${l.id}/`, limits: e.limits, counter: r });
              (e.diagnostics.push(...w.diagnostics), (f.children = s(w, a + 1)));
            }
          }
        c.push(f);
      }
      return c;
    };
  return s(t, 0);
}
function ya(t, e) {
  return t.replace(/^<([A-Za-z][A-Za-z0-9-]*)/, `<$1 data-m2-line="${e}"`);
}
function Eo(t, e) {
  const n = ae(t.node, t.bytes ? { state: t.state, bytes: t.bytes } : { state: t.state }),
    r = e ?? t.error;
  return r === void 0 ? n : { ...n, error: r };
}
function V(t, e) {
  const n = Eo(t, e);
  return { html: mn(n), ...(n.error === void 0 ? {} : { error: n.error }) };
}
function wa(t) {
  if (t.state !== 'decoded') return V(t);
  const e = Eo(t),
    n = nt(t.node, 'decoded').name;
  return {
    html: `<md2-view><div class="m2-attachment" data-m2-save-name="${k(n)}">📎 ${k(e.label ?? n)} · ${k(e.type ?? '(no type)')} · ${e.size} bytes</div></md2-view>`,
  };
}
function va(t, e) {
  if (t.state !== 'decoded') return !1;
  const n = C(t.node.resource.type);
  return n === void 0 ? !1 : n === 'text/markdown' ? t.children !== void 0 : e.handlers.has(n);
}
function ka(t, e, n, r, o) {
  if (n === 'metadata' || n === 'stylesheet')
    return t.state === 'decoded' ? { html: '<md2-view></md2-view>' } : V(t);
  if (n === 'attachment') return wa(t);
  if (t.state !== 'decoded' || t.bytes === void 0) return V(t);
  const s = C(t.node.resource.type);
  if (s === void 0) return V(t);
  if (s === 'text/markdown' && t.children !== void 0) {
    const a = t.node.resource.attributes,
      c = o ? null : $e(a),
      l = a.get('title'),
      d = a.get('md2-default'),
      f =
        c !== null
          ? {
              idPrefix: t.node.id,
              ...(c !== '' &&
              c.toLowerCase() !== 'true' &&
              c.toLowerCase() !== 'sections' &&
              c.toLowerCase() !== 'headings'
                ? { group: c }
                : {}),
              ...(l !== void 0 ? { label: l } : {}),
              ...(d !== void 0 ? { defaultTab: d } : {}),
            }
          : void 0;
    return { html: Lo(t.children, e, '', r + t.node.startLine + 1, f) };
  }
  const i = e.handlers.get(s);
  if (i === void 0) return V(t);
  try {
    const a = i.render(t.bytes, {
      type: s,
      node: t.node,
      remoteAllowed: (c) => e.remoteAllowed(t.node, c),
      ...(e.policy ? { policy: e.policy } : {}),
    });
    return typeof a != 'string'
      ? (a.then(me, me), V(t, On))
      : { html: `<md2-view>${a}</md2-view>` };
  } catch (a) {
    return (e.onHandlerError?.({ node: t.node, type: s, error: a }), V(t, 'handler-error'));
  }
}
function xa(t) {
  return (e, n) => {
    const r = e.split(/\s+/)[0] ?? '',
      o = tn(r),
      s = o === void 0 ? void 0 : t.handlers.get(o);
    if (s !== void 0 && o !== void 0)
      try {
        const i = s.render(Ao.encode(n), {
          type: o,
          remoteAllowed: (a) => t.remoteAllowed(void 0, a),
          ...(t.policy ? { policy: t.policy } : {}),
        });
        if (typeof i == 'string') return i;
        i.then(me, me);
      } catch (i) {
        t.onHandlerError?.({ type: o, error: i, fence: !0 });
      }
    return xe(e, n);
  };
}
function $a(t) {
  return (e, n) => {
    const r = 'application/x-tex',
      o = t.handlers.get(r);
    if (o !== void 0)
      try {
        const s = o.render(Ao.encode(e), {
          type: r,
          inline: !n,
          remoteAllowed: (i) => t.remoteAllowed(void 0, i),
          ...(t.policy ? { policy: t.policy } : {}),
        });
        if (typeof s == 'string') return s;
        s.then(me, me);
      } catch (s) {
        t.onHandlerError?.({ type: r, error: s, fence: !0 });
      }
    return q(e, n);
  };
}
function Sa(t, e, n, r) {
  const o = e.node.resource,
    s = o.attributes,
    i = [
      ['id', `m2-${t.node.id}`],
      ['data-m2-id', t.node.id],
    ];
  o.type !== void 0 && i.push(['type', o.type]);
  const a = C(o.type);
  a !== void 0 && a !== '' && i.push(['essence', a]);
  const c = s.get('encoding');
  (c !== void 0 && i.push(['encoding', c]),
    i.push(['rel', qt(t.node.rel)]),
    i.push(['state', e.state]),
    r !== void 0 && i.push(['error', r]));
  for (const d of ['title', 'filename']) {
    const f = s.get(d);
    f !== void 0 && i.push([d, f]);
  }
  const l = s.get('md2-class');
  return (l !== void 0 && i.push(['class', l]), i.push(['data-m2-rel', n]), i);
}
function Aa(t) {
  return t.map(([e, n]) => ` ${e}="${k(n)}"`).join('');
}
function Ea(t, e, n) {
  const { associations: r, orphans: o } = Gt(t.map((y) => (y.kind === 'prose' ? y : y.node))),
    s = new Set(o),
    i = /* @__PURE__ */ new Map();
  for (const y of t) y.kind === 'resource' && i.set(y.node.id, y);
  const a = /* @__PURE__ */ new Map(),
    c = /* @__PURE__ */ new Map(),
    l = /* @__PURE__ */ new Map(),
    d = /* @__PURE__ */ new Set();
  for (const y of r)
    if (y.kind === 'alternate') {
      const m = i.get(y.nodeId);
      m && (a.set(y.targetId, [...(a.get(y.targetId) ?? []), m]), d.add(y.nodeId));
    } else
      (c.set(y.targetId, [...(c.get(y.targetId) ?? []), y.nodeId]), l.set(y.nodeId, y.targetId));
  const f = t.map((y) => {
      if (y.kind === 'prose') return { kind: 'prose', nonBlank: /\S/.test(y.text) };
      const m = y.node.id,
        v = s.has(m) ? 'inline' : _(y.node.rel);
      return {
        kind: 'resource',
        id: m,
        rel: v,
        suppressed: d.has(m),
        tabs: $e(y.node.resource.attributes),
      };
    }),
    { runsByFirstId: u, memberIds: h } = ln(f),
    w = (y, m) => {
      const v = y.node.id,
        x = s.has(v) ? 'inline' : _(y.node.rel),
        S =
          (x === 'metadata' || x === 'stylesheet' ? [y] : [y, ...(a.get(v) ?? [])]).find((O) =>
            va(O, e)
          ) ?? y,
        E = ka(S, e, x, n, m),
        L = Sa(y, S, x, E.error);
      (e.sourceLines && L.push(['data-m2-line', String(n + y.node.startLine)]),
        S !== y && L.push(['data-m2-shown', S.node.id]));
      const T = l.get(v);
      T !== void 0 && (L.push(['role', 'note']), L.push(['data-m2-describes', T]));
      const I = c.get(v);
      return (
        I && L.push(['aria-describedby', I.map((O) => `m2-${O}`).join(' ')]),
        { html: `<md2-resource${Aa(L)}>${E.html}</md2-resource>`, shown: S }
      );
    },
    b = xa(e),
    p = $a(e),
    g = [];
  for (const y of t) {
    if (y.kind === 'prose') {
      if (!/\S/.test(y.text)) continue;
      for (const A of cn(y.text, {
        fence: b,
        math: p,
        ...(e.resolveImage ? { resolveImage: e.resolveImage } : {}),
      }))
        g.push(
          e.sourceLines && A.line !== void 0
            ? { ...A, html: ya(A.html, n + y.startLine + A.line) }
            : A
        );
      continue;
    }
    const m = y.node.id;
    if (d.has(m)) continue;
    const v = u.get(m);
    if (v) {
      const A = [];
      for (let S = 0; S < v.ids.length; S++) {
        const E = v.ids[S],
          L = E === void 0 ? void 0 : i.get(E);
        if (!L) continue;
        const { html: T, shown: I } = w(L, !0),
          O = L.node.resource.attributes;
        A.push({
          id: L.node.id,
          label: dn(O, C(I.node.resource.type), S),
          html: T,
          defaultOn: O.get('md2-default')?.toLowerCase() === 'on',
          state: I.state,
        });
      }
      g.push({ html: ot(A, { group: v.group }) });
      continue;
    }
    if (h.has(m)) continue;
    const { html: x } = w(y, !1);
    g.push({ html: x });
  }
  return g;
}
function Lo(t, e, n, r, o) {
  const s = Ea(t, e, r),
    i = o ? un(s, o) : X(s);
  return `<md2-document${n}>${i}</md2-document>`;
}
function La(t, e) {
  return Lo(t, e, ' data-m2-root', 0);
}
function To() {
  return {
    async: !1,
    breaks: !1,
    extensions: null,
    gfm: !0,
    hooks: null,
    pedantic: !1,
    renderer: null,
    silent: !1,
    tokenizer: null,
    walkTokens: null,
    sourceLines: !1,
    idPrefix: '',
  };
}
const _t = `
Please report this to https://github.com/SimiaCryptus/Markdown2.`,
  or = () => {};
function sr(t, e) {
  if (t === void 0) return null;
  try {
    return new URL(String(t));
  } catch {
    return (
      e?.warn(
        `Ignored invalid baseUrl "${String(t)}". Pass a full URL such as location.href or "https://example.com/".`
      ),
      null
    );
  }
}
function ir(t, e, n, r, o, s, i, a) {
  if (e === 'locked') {
    const c = t.resource.encoding.find((l) => o.get(l)?.capability !== void 0);
    if (c === 'uri') {
      const l = new TextDecoder().decode(t.resource.payload).trim(),
        d = ve(l, a, { policy: i });
      $n(i, t, l, d.url?.origin ?? null, d.reason);
    } else c !== void 0 && Sn(i, t, c, n === 'key-rejected');
    return;
  }
  if (e === 'unsupported') {
    n === On ? ao(i, t) : we(i, t, 'encoding');
    return;
  }
  if (e === 'failed') {
    An(i, t, n ?? 'decode-error', r);
    return;
  }
  if (
    e === 'decoded' &&
    t.rel !== 'metadata' &&
    t.rel !== 'stylesheet' &&
    t.rel !== 'attachment' &&
    !tt(s, t.resource.type)
  ) {
    const c = C(t.resource.type),
      l = c !== void 0 && Object.hasOwn(Q, c) ? Q[c] : void 0;
    we(i, t, 'type', l);
  }
}
function Io(t, e) {
  for (const n of t) n.kind === 'resource' && (e(n), n.children && Io(n.children, e));
}
function Ce(t, e) {
  if (t instanceof Promise)
    throw (t.then(or, or), new Error(`${e} returned a Promise; set async: true`));
  return t;
}
function ar(t, e) {
  return Object.assign(t, {
    links: e.links,
    ...(e.diagnostics ? { diagnostics: e.diagnostics } : {}),
  });
}
function Ta(t, e) {
  return t.kind === 'prose'
    ? { type: 'markdown', raw: t.text, text: t.text, line: t.startLine }
    : {
        type: 'resource',
        raw: e.slice(t.startLine, t.endLine + 1).join(`
`),
        id: t.id,
        token: t.token,
        syntax: t.syntax,
        mediaType: t.resource.type,
        encoding: [...t.resource.encoding],
        rel: t.rel,
        attributes: Object.fromEntries(t.resource.attributes),
        payload: t.resource.payload,
        ...(t.structuralError ? { error: t.structuralError } : {}),
        line: t.startLine,
        endLine: t.endLine,
        node: t,
      };
}
function cr(t) {
  return {
    children: t.map((e) =>
      e.type === 'markdown' ? { kind: 'prose', text: e.text, startLine: e.line } : e.node
    ),
    diagnostics: t.diagnostics ?? [],
  };
}
function Me(t) {
  const e = t instanceof Error ? t.message : String(t);
  return `<p>An error occurred:</p><pre>${k(e + _t)}</pre>`;
}
function he(t) {
  const e = t instanceof Error ? t : new Error(String(t));
  return (e.message.endsWith(_t) || (e.message += _t), e);
}
class ct {
  constructor(e) {
    this.options = e;
  }
  static lex(e, n) {
    return (n ? new dt(n) : F).lexer(e);
  }
  lex(e) {
    return ct.lex(e, this.options);
  }
}
class lt {
  constructor(e) {
    this.options = e;
  }
  static parse(e, n) {
    return (n ? new dt(n) : F).parser(e);
  }
  parse(e) {
    return lt.parse(e, this.options);
  }
}
class dt {
  defaults = To();
  parse;
  parseInline;
  Lexer = ct;
  Parser = lt;
  chain = {
    preprocess: [],
    postprocess: [],
    processAllTokens: [],
    walkTokens: [],
    handlers: [],
    decoders: [],
    allowOrigins: [],
    permissions: [],
  };
  constructor(...e) {
    ((this.parse = (n, r) => this.run(n, r, !1)),
      (this.parseInline = (n, r) => this.run(n, r, !0)),
      (this.use = this.use.bind(this)),
      (this.setOptions = this.setOptions.bind(this)),
      (this.lexer = this.lexer.bind(this)),
      (this.parser = this.parser.bind(this)),
      (this.walkTokens = this.walkTokens.bind(this)),
      this.use(...e));
  }
  /** Add extensions. Hooks and walkTokens chain (newest first); handlers, decoders and origins accumulate. */
  use(...e) {
    for (const n of e) {
      const {
        hooks: r,
        walkTokens: o,
        handlers: s,
        decoders: i,
        allowOrigins: a,
        permissions: c,
        renderer: l,
        tokenizer: d,
        extensions: f,
        ...u
      } = n;
      if (((this.defaults = { ...this.defaults, ...u }), r)) {
        const h = r,
          w = h.preprocess;
        w && this.chain.preprocess.unshift((g) => w.call(h, g));
        const b = h.postprocess;
        b && this.chain.postprocess.unshift((g) => b.call(h, g));
        const p = h.processAllTokens;
        p && this.chain.processAllTokens.unshift((g) => p.call(h, g));
      }
      (o && this.chain.walkTokens.unshift(o),
        s && this.chain.handlers.push(...s),
        i && this.chain.decoders.push(...i),
        a && this.chain.allowOrigins.push(...a),
        c && this.chain.permissions.push(c));
    }
    return this;
  }
  setOptions(e) {
    return ((this.defaults = { ...this.defaults, ...e }), this);
  }
  lexer(e, n) {
    return this.lex(e, this.effective(n));
  }
  parser(e, n) {
    return this.renderTokens(e, this.effective(n));
  }
  walkTokens(e, n) {
    return e.map((r) => n(r));
  }
  // ---------------------------------------------------------------- internals
  effective(e) {
    const n = { ...this.defaults, ...(e ?? {}) },
      r = [...this.chain.preprocess],
      o = [...this.chain.postprocess],
      s = [...this.chain.processAllTokens],
      i = [...this.chain.walkTokens],
      a = n.hooks;
    if (a) {
      const h = a.preprocess;
      h && r.unshift((p) => h.call(a, p));
      const w = a.postprocess;
      w && o.unshift((p) => w.call(a, p));
      const b = a.processAllTokens;
      b && s.unshift((p) => b.call(a, p));
    }
    n.walkTokens && i.unshift(n.walkTokens);
    const c = Se(xn(), ...this.chain.permissions, this.defaults.permissions, e?.permissions, {
        ...(this.chain.allowOrigins.length > 0 || (n.allowOrigins?.length ?? 0) > 0
          ? { allowOrigins: [...this.chain.allowOrigins, ...(n.allowOrigins ?? [])] }
          : {}),
        ...(n.logLevel !== void 0 ? { logLevel: n.logLevel } : {}),
      }),
      l = sr(n.baseUrl),
      d = vn(c, {
        ...(l !== null ? { selfOrigin: l.origin } : {}),
      }),
      f = sr(n.baseUrl, d),
      u = n.uriPolicy ?? (typeof fetch == 'function' ? ho({ policy: d, base: () => f }) : void 0);
    return {
      async: n.async === !0,
      silent: n.silent === !0,
      preprocess: r,
      postprocess: o,
      processAllTokens: s,
      walkTokens: i,
      handlers: [...ko(), ...this.chain.handlers, ...(n.handlers ?? [])],
      decoders: [...this.chain.decoders, ...(n.decoders ?? [])],
      policy: d,
      grants: n.grants ?? new K(),
      ...(u ? { uriPolicy: u } : {}),
      baseUrl: f,
      limits: { ...ke, ...n.limits },
      sourceLines: n.sourceLines === !0,
      idPrefix: n.idPrefix ?? '',
      ...(n.onDiagnostics ? { onDiagnostics: n.onDiagnostics } : {}),
    };
  }
  lex(e, n) {
    const r = G(e, { limits: n.limits, idPrefix: n.idPrefix }),
      o = (e.startsWith('\uFEFF') ? e.slice(1) : e).split(/\r?\n/),
      s = r.children.map((i) => Ta(i, o));
    return Object.assign(s, { links: {}, diagnostics: r.diagnostics });
  }
  syncOptions(e, n) {
    return {
      handlers: $o(e.handlers),
      registry: Pt(e.decoders),
      grants: e.grants,
      limits: e.limits,
      remoteAllowed: (r, o) => e.policy.allowsEmbed(o, r),
      policy: e.policy,
      resolveImage: (r) => re(r, e.policy, e.baseUrl),
      onHandlerError: (r) => {
        Ve(e.policy, r);
      },
      sourceLines: e.sourceLines,
      diagnostics: n,
    };
  }
  renderTokens(e, n) {
    const r = cr(e),
      o = [...r.diagnostics],
      s = this.syncOptions(n, o),
      i = ba(r, s),
      a = /* @__PURE__ */ new Set(['text/markdown', ...s.handlers.keys()]);
    Io(i, (l) => {
      ir(l.node, l.state, l.error, void 0, s.registry, a, n.policy, n.baseUrl);
    });
    const c = La(i, s);
    return (n.onDiagnostics?.(o), c);
  }
  async renderTokensAsync(e, n) {
    const r = cr(e),
      o = [...r.diagnostics],
      s = Pt(n.decoders),
      i = So(n.handlers, (d, f) => n.policy.allowsEmbed(f, d), n.policy),
      a = i.types('view'),
      c = await Jt(r, {
        registry: s,
        grants: n.grants,
        limits: n.limits,
        handledTypes: a,
        diagnostics: o,
        resolveKeys: (d, f, u) => n.policy.keysFor(d, u),
        ...(n.uriPolicy ? { uriPolicy: n.uriPolicy } : {}),
      });
    for (const d of fe(c))
      ir(d.node, d.result.state, d.result.error, d.result.detail, s, a, n.policy, n.baseUrl);
    const l = await st(c, {
      handlers: i,
      sourceLines: n.sourceLines,
      resolveImage: (d) => re(d, n.policy, n.baseUrl),
      onHandlerError: (d) => {
        Ve(n.policy, d);
      },
    });
    return (n.onDiagnostics?.(o), l);
  }
  run(e, n, r) {
    let o;
    try {
      o = this.effective(n);
    } catch (s) {
      throw he(s);
    }
    if (typeof e != 'string') {
      const s = new Error(
        `marked(): input parameter is of type ${Object.prototype.toString.call(e)}, string expected`
      );
      if (o.silent) return o.async ? Promise.resolve(Me(s)) : Me(s);
      if (o.async) return Promise.reject(he(s));
      throw he(s);
    }
    if (o.async)
      return this.runAsync(e, o, r).catch((s) => {
        if (o.silent) return Me(s);
        throw he(s);
      });
    try {
      return this.runSync(e, o, r);
    } catch (s) {
      if (o.silent) return Me(s);
      throw he(s);
    }
  }
  runSync(e, n, r) {
    let o = e;
    for (const i of n.preprocess) o = Ce(i(o), 'a preprocess hook');
    let s;
    if (r)
      s = Ct(o, {
        resolveImage: (i) => re(i, n.policy, n.baseUrl),
      });
    else {
      let i = this.lex(o, n);
      for (const a of n.processAllTokens) i = ar(Ce(a(i), 'processAllTokens'), i);
      for (const a of i) for (const c of n.walkTokens) Ce(c(a), 'walkTokens');
      s = this.renderTokens(i, n);
    }
    for (const i of n.postprocess) s = Ce(i(s), 'a postprocess hook');
    return s;
  }
  async runAsync(e, n, r) {
    let o = e;
    for (const i of n.preprocess) o = await i(o);
    let s;
    if (r)
      s = Ct(o, {
        resolveImage: (i) => re(i, n.policy, n.baseUrl),
      });
    else {
      let i = this.lex(o, n);
      for (const a of n.processAllTokens) i = ar(await a(i), i);
      for (const a of i) for (const c of n.walkTokens) await c(a);
      s = await this.renderTokensAsync(i, n);
    }
    for (const i of n.postprocess) s = await i(s);
    return s;
  }
}
const F = new dt();
let Oo = F.defaults;
function lr(t, e) {
  return F.parse(t, e);
}
function dr(t) {
  return (F.setOptions(t), (Oo = F.defaults), W);
}
const Co = Object.assign(lr, {
  parse: lr,
  parseInline: F.parseInline,
  options: dr,
  setOptions: dr,
  use: (...t) => (F.use(...t), (Oo = F.defaults), W),
  getDefaults: To,
  walkTokens: F.walkTokens,
  lexer: (t, e) => F.lexer(t, e),
  parser: (t, e) => F.parser(t, e),
  Marked: dt,
  Lexer: ct,
  Parser: lt,
});
Object.defineProperty(Co, 'defaults', { get: () => F.defaults, enumerable: !0 });
const W = Co,
  ec = W.parse,
  tc = W.parseInline,
  nc = W.options,
  rc = W.setOptions,
  oc = W.use,
  sc = W.walkTokens,
  ic = W.lexer,
  ac = W.parser,
  Ia = `
md2-document[data-m2-root] {
  --md2-bg: #fffdf8; --md2-ink: #25222c; --md2-muted: #6c6575; --md2-rule: #e0d7c7;
  --md2-card: #faf6ee; --md2-code: #f3eee4; --md2-accent: #b0802a; --md2-link: #0f6b5f;
  --md2-bad: #b4441c; --md2-warn: #946500;
  --md2-font: Georgia, 'Iowan Old Style', 'Palatino Linotype', serif;
  --md2-heading-font: var(--md2-font);
  --md2-ui: system-ui, -apple-system, 'Segoe UI', sans-serif;
  --md2-mono: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  color: var(--md2-ink);
  background: var(--md2-bg);
}
:where([data-md2-theme='dark']) md2-document[data-m2-root] {
  --md2-bg: #1f1d26; --md2-ink: #e6e0d3; --md2-muted: #9c94a5; --md2-rule: #3a3644;
  --md2-card: #26232d; --md2-code: #2c2934; --md2-accent: #d9a84e; --md2-link: #57c0ac;
  --md2-bad: #ef7c55; --md2-warn: #e2b24c;
}
@media (prefers-color-scheme: dark) {
  :where(.md2-surface:not([data-md2-theme])) md2-document[data-m2-root] {
    --md2-bg: #1f1d26; --md2-ink: #e6e0d3; --md2-muted: #9c94a5; --md2-rule: #3a3644;
    --md2-card: #26232d; --md2-code: #2c2934; --md2-accent: #d9a84e; --md2-link: #57c0ac;
    --md2-bad: #ef7c55; --md2-warn: #e2b24c;
  }
}
.md2-surface md2-document[data-m2-root] { padding: 1.25rem 1.5rem; border-radius: 12px; }
md2-resource { margin: 1.2em 0; padding: 0.8em 1em; border: 1px solid var(--md2-rule); border-radius: 10px; background: var(--md2-card); }
md2-resource[title]::before, md2-resource[essence]::before {
  display: block; margin-bottom: 0.6rem; font: 600 0.66rem/1.2 var(--md2-ui); letter-spacing: 0.1em;
  text-transform: uppercase; color: var(--md2-muted);
}
md2-resource[essence]::before { content: attr(essence); }
md2-resource[title]::before { content: attr(title) '  ·  ' attr(essence); }
md2-resource:is(:not([state='decoded']), [error])::before { content: none; }
md2-resource[state='locked'] { border-style: dashed; border-color: var(--md2-accent); }
md2-resource[state='failed'] { border-color: var(--md2-bad); }
md2-resource > md2-document { background: transparent; }
md2-fallback { border-radius: 8px; background: var(--md2-bg); color: var(--md2-muted); font: 0.85rem/1.5 var(--md2-ui); }
md2-label { font-style: italic; color: var(--md2-ink); }
md2-detail { margin-top: 0.2rem; font: 0.75rem/1.5 var(--md2-mono); }
.m2-hint { color: var(--md2-warn); }
.m2-text, .m2-json, .m2-yaml { margin: 0; }
.m2-image, .m2-wavedrom { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.m2-wave-block { overflow-x: auto; background: #fff; border-radius: 6px; padding: 0.25rem; }
.m2-attachment { display: inline-flex; gap: 0.5em; padding: 0.45em 0.9em; border-radius: 99px; background: var(--md2-code); font: 0.85rem var(--md2-ui); }
.m2-embed-frame { display: block; width: 100%; aspect-ratio: 16 / 9; border: 0; border-radius: 8px; background: var(--md2-bg); }
.m2-embed-pending { display: grid; gap: 0.3em; color: var(--md2-muted); font: 0.85rem/1.5 var(--md2-ui); overflow-wrap: anywhere; }
.m2-embed-host { font-weight: 600; color: var(--md2-ink); }
.m2-load-slot:empty { display: none; }
.m2-prose-image::before { content: '🖼 '; }
.m2-grid-note { font-style: italic; color: var(--md2-muted); }
/* sandboxed frames: diagrams, maths, music, charts, maps, 3D, calculators, code */
.m2-frame { display: block; width: 100%; height: 0; border: 0; background: transparent; }
.m2-frame-host[data-m2-ready] .m2-frame-fallback { display: none; }
pre.m2-code[data-m2-ready] { padding: 0; overflow: hidden; }
pre.m2-code[data-m2-ready] > code { display: block; }
.m2-diagram .m2-frame-fallback, .m2-math-block .m2-frame-fallback, .m2-calc .m2-frame-fallback { margin: 0; }
.m2-x3d .m2-frame-fallback, .m2-chart .m2-frame-fallback { margin: 0; max-height: 16em; overflow: auto; }
.m2-x3d .m2-frame, .m2-geo .m2-frame, .m2-chart .m2-frame { border-radius: 8px; }
.m2-frame-host[data-m2-error]::after {
  content: '⚠ ' attr(data-m2-error);
  display: block; margin-top: 0.4rem; font: 0.74rem/1.4 var(--md2-ui); color: var(--md2-bad);
}
.m2-chart-note { margin: 0 0 0.6rem; font: 0.78rem/1.4 var(--md2-ui); color: var(--md2-muted); }
.m2-geo-bounds { margin: 0 0 0.6rem; font: 0.74rem/1.4 var(--md2-mono); color: var(--md2-muted); }
.m2-geo-data td:first-child { color: var(--md2-muted); font-variant-numeric: tabular-nums; }
.m2-math { display: block; max-width: 100%; height: auto; margin: 0 auto; }
img.m2-math-inline { display: inline; margin: 0; vertical-align: -0.15em; }
.m2-math-inline-host { display: inline; }
.m2-math-inline-host > iframe.m2-frame { display: inline; width: 0; height: 0; overflow: hidden; }
@media (prefers-color-scheme: dark) { .md2-surface:not([data-md2-theme='light']) .m2-math { filter: invert(0.9); } }
.md2-surface[data-md2-theme='dark'] .m2-math { filter: invert(0.9); }
`,
  Oa = `@layer m2-ua, m2-user, m2-author;
@layer m2-ua {
${fn}
${at}
${Ia}
}
`;
function Ze(t) {
  const e = t.querySelector(':scope > md2-tablist');
  return e ? [...e.querySelectorAll(':scope > button[role="tab"]')] : [];
}
function Mo(t) {
  return [...t.querySelectorAll(':scope > md2-tabpanel')];
}
function Ke(t, e = {}) {
  const n = t.closest('md2-tabs');
  if (!n) return;
  const r = Ze(n),
    o = r.indexOf(t);
  if (o < 0) return;
  const s = Mo(n);
  for (let a = 0; a < r.length; a++) {
    const c = r[a],
      l = a === o;
    c && (c.setAttribute('aria-selected', l ? 'true' : 'false'), (c.tabIndex = l ? 0 : -1));
    const d = s[a];
    d &&
      (l
        ? ((d.hidden = !1), d.setAttribute('data-m2-active', 'true'))
        : ((d.hidden = !0), d.removeAttribute('data-m2-active')));
  }
  e.focus === !0 && t.focus();
  const i = n.getAttribute('group');
  if (e.syncRoot && i !== null && i !== '') {
    const a = t.textContent?.trim() ?? '';
    if (a !== '')
      for (const c of e.syncRoot.querySelectorAll('md2-tabs[group]')) {
        if (c === n || c.getAttribute('group') !== i) continue;
        const l = Ze(c).find((d) => (d.textContent?.trim() ?? '') === a);
        l && l.getAttribute('aria-selected') !== 'true' && Ke(l);
      }
  }
}
function cc(t) {
  const e = [];
  let n = t.closest('md2-tabpanel');
  for (; n instanceof HTMLElement;)
    (e.push(n), (n = n.parentElement?.closest('md2-tabpanel') ?? null));
  for (let r = e.length - 1; r >= 0; r--) {
    const o = e[r];
    if (!o) continue;
    const s = o.parentElement;
    if (!s || s.tagName.toLowerCase() !== 'md2-tabs') continue;
    const a = Mo(s).indexOf(o),
      c = Ze(s)[a];
    c && Ke(c);
  }
}
function Ca(t = document) {
  const e = (r) => {
      const o = r.target;
      if (!(o instanceof Element)) return;
      const s = o.closest('md2-tablist > button[role="tab"]');
      s && Ke(s, { syncRoot: t });
    },
    n = (r) => {
      if (!(r instanceof KeyboardEvent)) return;
      const o = r.target;
      if (!(o instanceof Element)) return;
      const s = o.closest('md2-tablist > button[role="tab"]');
      if (!s) return;
      const i = s.closest('md2-tabs');
      if (!i) return;
      const a = Ze(i),
        c = a.indexOf(s);
      if (c < 0 || a.length < 2) return;
      let l = -1;
      if (r.key === 'ArrowRight') l = (c + 1) % a.length;
      else if (r.key === 'ArrowLeft') l = (c - 1 + a.length) % a.length;
      else if (r.key === 'Home') l = 0;
      else if (r.key === 'End') l = a.length - 1;
      else return;
      r.preventDefault();
      const d = a[l];
      d && Ke(d, { focus: !0, syncRoot: t });
    };
  return (
    t.addEventListener('click', e),
    t.addEventListener('keydown', n),
    () => {
      (t.removeEventListener('click', e), t.removeEventListener('keydown', n));
    }
  );
}
function Xe(t, e, n) {
  const r = [];
  return (
    t.resource.encoding.forEach((o, s) => {
      const i = e.get(o);
      i?.capability !== void 0 && !n.has(t, s) && r.push({ stage: s, decoder: i });
    }),
    r
  );
}
function Ma(t, e, n) {
  const r = Xe(t, e, n);
  return r[0]
    ? r[0]
    : (t.resource.encoding.forEach((o, s) => {
        e.get(o)?.capability !== void 0 && n.revoke(t, s);
      }),
      Xe(t, e, n)[0] ?? null);
}
function ur(t, e) {
  for (const [n, r] of t.resource.encoding.entries()) {
    const o = e.get(r);
    if (o?.capability !== void 0) return { stage: n, decoder: o };
  }
  return null;
}
function Ra(t) {
  const e = t.resource.attributes;
  return e.get('title') ?? e.get('filename') ?? t.resource.type ?? '(untyped resource)';
}
function M(t, e, n) {
  const r = document.createElement(t);
  return (e !== void 0 && (r.className = e), n !== void 0 && (r.textContent = n), r);
}
const vt = (t) => (t instanceof Error ? t.message : String(t));
function ja(t, e) {
  const n = URL.createObjectURL(
      new Blob([new Uint8Array(t)], { type: 'application/octet-stream' })
    ),
    r = M('a');
  ((r.href = n),
    (r.download = e),
    (r.rel = 'noopener'),
    document.body.append(r),
    r.click(),
    r.remove(),
    setTimeout(() => {
      URL.revokeObjectURL(n);
    }, 1e3));
}
let Re = null;
function Ua() {
  return (Re || ((Re = new CSSStyleSheet()), Re.replaceSync(Oa)), Re);
}
const Na = `
:host { all: initial; display: flex; flex-wrap: wrap; gap: 0.45rem; margin-top: 0.6rem; }
button { font: 600 0.78rem/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif; padding: 0.45rem 0.85rem; border-radius: 7px;
  border: 1px solid #0f6b5f; background: #0f6b5f; color: #fff; cursor: pointer; }
button:hover { filter: brightness(1.1); }
button:focus-visible { outline: 2px solid #b0802a; outline-offset: 2px; }
@media print { :host { display: none; } }
`;
let je = null;
function za() {
  return (je || ((je = new CSSStyleSheet()), je.replaceSync(Na)), je);
}
function Pa(t) {
  const e = document.createElement('m2-actions'),
    n = e.attachShadow({ mode: 'closed' });
  n.adoptedStyleSheets = [za()];
  for (const r of t) {
    const o = M('button', void 0, r.text);
    ((o.type = 'button'),
      o.setAttribute('aria-label', r.label),
      o.addEventListener('click', () => {
        r.run();
      }),
      n.append(o));
  }
  return e;
}
const Fa = `
:host { all: initial; }
dialog { box-sizing: border-box; width: min(30rem, 92vw); border: 1px solid #d9cfbd; border-radius: 14px; padding: 1.4rem 1.6rem;
  background: #fbf8f2; color: #25222c; font: 14px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif;
  box-shadow: 0 30px 80px -20px rgb(0 0 0 / 0.45); }
dialog::backdrop { background: rgb(18 16 24 / 0.5); }
h2 { margin: 0 0 0.45rem; font: 600 1.2rem/1.3 Georgia, serif; }
p { margin: 0 0 0.8rem; color: #5d5766; }
ul { margin: 0 0 0.8rem; padding-left: 1.2rem; }
label { display: flex; gap: 0.5rem; align-items: center; margin: 0.35rem 0; }
input[type='password'] { flex: 1; font: 14px ui-monospace, Menlo, monospace; padding: 0.5rem 0.6rem; border-radius: 8px; border: 1px solid #cbbfa9; background: #fff; color: inherit; }
.row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem; }
button { font: 600 13px system-ui, sans-serif; padding: 0.5rem 0.9rem; border-radius: 8px; border: 1px solid #cbbfa9; background: #fff; color: inherit; cursor: pointer; }
button.primary { background: #0f6b5f; border-color: #0f6b5f; color: #fff; }
:is(button, input):focus-visible { outline: 2px solid #b0802a; outline-offset: 2px; }
small { color: #706979; }
@media (prefers-color-scheme: dark) {
  dialog { background: #1b1a22; color: #e6e0d3; border-color: #443f4f; }
  p, small { color: #9c94a5; }
  button, input[type='password'] { background: #22202a; border-color: #443f4f; }
  button.primary { background: #57c0ac; border-color: #57c0ac; color: #10201d; }
}
`;
let kt = null;
function _a() {
  if (kt?.host.isConnected === !0) return kt;
  const t = document.createElement('markdown2-consent'),
    e = t.attachShadow({ mode: 'closed' }),
    n = new CSSStyleSheet();
  return (n.replaceSync(Fa), (e.adoptedStyleSheets = [n]), document.body.append(t), (kt = e), e);
}
function Ha(t) {
  if (typeof document > 'u') return Promise.resolve(null);
  const e = _a(),
    n = M('dialog'),
    r = M('form');
  r.method = 'dialog';
  const o = M('div', 'row'),
    s = (a, c, l = !1) => {
      const d = M('button', l ? 'primary' : void 0, a);
      ((d.value = c), c === 'cancel' && (d.formNoValidate = !0), o.append(d));
    };
  let i = () => null;
  switch (t.kind) {
    case 'key': {
      r.append(
        M('h2', void 0, `Unlock “${t.resource.label}”?`),
        M(
          'p',
          void 0,
          `Layer ${t.layer} of ${t.layers} is encrypted (${t.decoder}). The key stays in this page's memory and is never stored.`
        )
      );
      const a = (f, u, h) => {
        const w = M('label'),
          b = M('input');
        return (
          (b.type = 'radio'),
          (b.name = 'kind'),
          (b.value = f),
          (b.checked = h),
          w.append(b, M('span', void 0, u)),
          r.append(w),
          b
        );
      };
      a('passphrase', 'Passphrase', !0);
      const c = a('identity', 'age identity (AGE-SECRET-KEY-1…)', !1),
        l = M('label'),
        d = M('input');
      ((d.type = 'password'),
        (d.autocomplete = 'off'),
        (d.required = !0),
        d.setAttribute('aria-label', 'Key'),
        l.append(d),
        r.append(l),
        s('Cancel', 'cancel'),
        s('Unlock', 'ok', !0),
        (i = (f) => {
          const u = c.checked ? 'identity' : 'passphrase',
            h = u === 'identity' ? d.value.trim() : d.value;
          return ((d.value = ''), f === 'ok' && h !== '' ? { kind: u, value: h } : null);
        }));
      break;
    }
    case 'remote': {
      const a =
        t.reason === 'fetch' ? 'wants to fetch its content from' : 'wants to show content from';
      (r.append(
        M('h2', void 0, `Load content from ${t.host}?`),
        M(
          'p',
          void 0,
          `“${t.resource.label}” ${a} ${t.host}. That site will learn that you opened this page. ${t.reason === 'fetch' ? 'Whatever it sends is treated as the declared type, nothing else.' : 'It runs in a sandboxed frame and cannot reach this page.'}`
        )
      ),
        s('Not now', 'cancel'),
        t.origin !== null && s(`Always allow ${t.host}`, 'always'),
        s('Load this one', 'once', !0),
        (i = (c) =>
          c === 'once' ? 'once' : c === 'always' && t.origin !== null ? 'always' : null));
      break;
    }
    case 'batch': {
      r.append(
        M('h2', void 0, `Try the same key on ${t.resources.length} more?`),
        M(
          'p',
          void 0,
          'These locked resources accept the same kind of key. Resources revealed later are not included.'
        )
      );
      const a = M('ul');
      for (const c of t.resources) a.append(M('li', void 0, c.label));
      (r.append(a), s('No', 'cancel'), s('Use the key', 'ok', !0), (i = (c) => c === 'ok'));
      break;
    }
    case 'save-name': {
      (r.append(
        M('h2', void 0, 'Use the name the document asks for?'),
        M(
          'p',
          void 0,
          `The document asks to save this as “${t.requested}”. That extension may run or render actively when opened. The safe name is “${t.safeName}”.`
        )
      ),
        s(`Save as ${t.safeName}`, 'cancel', !0),
        s(`Use ${t.requested}`, 'ok'),
        (i = (a) => a === 'ok'));
      break;
    }
  }
  return (
    r.append(o),
    n.append(r),
    new Promise((a) => {
      (n.addEventListener(
        'close',
        () => {
          const c = i(n.returnValue);
          (n.remove(), a(c));
        },
        { once: !0 }
      ),
        e.append(n),
        n.showModal());
    })
  );
}
const Da = 4e3;
function Wa(t) {
  const e = atob(t);
  return new TextDecoder().decode(Uint8Array.from(e, (n) => n.charCodeAt(0)));
}
function Ba(t) {
  if (t instanceof HTMLElement) {
    const e = t.dataset.md2Theme;
    if (e === 'dark') return !0;
    if (e === 'light') return !1;
  }
  return typeof matchMedia == 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}
function qa(t = document, e) {
  if (typeof window > 'u') return () => {};
  const n = e ?? (() => Ba(t)),
    r = (o) => {
      if (o.source === null || typeof o.data != 'object' || o.data === null) return;
      let s = null;
      for (const c of t.querySelectorAll('iframe.m2-frame'))
        if (c.contentWindow === o.source) {
          s = c;
          break;
        }
      if (!s) return;
      const i = o.data,
        a = s.closest('.m2-frame-host');
      if (i.type === 'm2-ready') {
        if (s.dataset.m2Sent !== void 0) return;
        ((s.dataset.m2Sent = ''),
          s.contentWindow?.postMessage(
            {
              type: 'm2-render',
              source: Wa(s.dataset.m2Payload ?? ''),
              lang: s.dataset.m2Lang,
              dark: n(),
            },
            '*'
          ));
      } else if (
        i.type === 'm2-math-inline' &&
        s.dataset.m2Frame === 'math' &&
        a?.classList.contains('m2-math-inline-host') === !0 &&
        typeof i.src == 'string' &&
        i.src.startsWith('data:image/svg+xml;base64,')
      ) {
        const c = document.createElement('img');
        ((c.className = 'm2-math m2-math-inline'),
          (c.alt = typeof i.alt == 'string' ? i.alt : ''),
          (c.src = i.src));
        const l = /^-?\d+(?:\.\d+)?ex$/;
        (typeof i.width == 'string' && l.test(i.width) && (c.style.width = i.width),
          typeof i.height == 'string' && l.test(i.height) && (c.style.height = i.height),
          typeof i.verticalAlign == 'string' &&
            l.test(i.verticalAlign) &&
            (c.style.verticalAlign = i.verticalAlign),
          s.replaceWith(c),
          a.setAttribute('data-m2-ready', ''));
      } else if (i.type === 'm2-size' && typeof i.height == 'number' && Number.isFinite(i.height))
        ((s.style.height = `${Math.max(16, Math.min(Da, Math.ceil(i.height)))}px`),
          a?.setAttribute('data-m2-ready', ''));
      else if (i.type === 'm2-error') {
        const c = typeof i.message == 'string' ? i.message.slice(0, 300) : 'could not render';
        a?.setAttribute('data-m2-error', c);
      }
    };
  return (
    window.addEventListener('message', r),
    () => {
      window.removeEventListener('message', r);
    }
  );
}
class Ga {
  constructor(e, n, r) {
    ((this.target = e), (this.src = n), (this.opts = r));
    let o = null;
    if (r.baseUrl !== void 0)
      try {
        o = new URL(String(r.baseUrl));
      } catch {
        o = null;
      }
    const s = Se(xn(), r.permissions, {
      ...(r.allowOrigins !== void 0 ? { allowOrigins: r.allowOrigins } : {}),
      ...(r.documentStyles !== void 0 ? { documentStyles: r.documentStyles } : {}),
      ...(r.logLevel !== void 0 ? { logLevel: r.logLevel } : {}),
    });
    if (
      ((this.policy = vn(s, {
        ...(o !== null ? { selfOrigin: o.origin } : {}),
      })),
      r.baseUrl !== void 0 &&
        o === null &&
        this.policy.warn(
          `Ignored invalid baseUrl "${String(r.baseUrl)}". Pass a full URL such as location.href or "https://example.com/".`
        ),
      (this.handlerList = [...ko(), ...(r.handlers ?? [])]),
      (this.handlerByType = $o(this.handlerList)),
      (this.registry = Pt(r.decoders ?? [])),
      (this.limits = { ...ke, ...r.limits }),
      (this.baseUrl = o),
      (this.uriPolicy = ho({ policy: this.policy, base: () => this.baseUrl })),
      (this.consent = r.consent ?? Ha),
      (this.inline = r.inlineControls !== !1),
      (this.docStyles = this.policy.documentStyles),
      (this.host = M('div', 'markdown2-host')),
      e.replaceChildren(this.host),
      r.shadow === !1)
    )
      ((this.root = this.host), (this.cascade = null));
    else {
      const i = this.host.attachShadow({ mode: 'open' });
      ((this.cascade = new CSSStyleSheet()),
        (i.adoptedStyleSheets = [Ua(), this.cascade]),
        (this.root = i));
    }
    ((this.surface = M('div', 'md2-surface')),
      this.surface.setAttribute('part', 'surface'),
      (r.theme === 'light' || r.theme === 'dark') && (this.surface.dataset.md2Theme = r.theme),
      this.root.append(this.surface),
      (this.stopFrames = qa(this.surface)),
      (this.stopTabs = Ca(this.surface)),
      (this.ready = this.render()));
  }
  root;
  ready;
  host;
  surface;
  cascade;
  stopFrames;
  stopTabs;
  registry;
  handlerList;
  handlerByType;
  policy;
  uriPolicy;
  limits;
  baseUrl;
  consent;
  inline;
  grants = new K();
  embeds = new K();
  entries = /* @__PURE__ */ new Map();
  diagnostics = [];
  styles = null;
  quotaLeft = 0;
  docStyles;
  seq = 0;
  ctl = null;
  destroyed = !1;
  // ---------------------------------------------------------------- rendering
  remoteAllowed(e, n) {
    return (e !== void 0 && this.embeds.has(e, 0)) || this.policy.allowsEmbed(n, e);
  }
  logUnloaded(e, n) {
    for (const r of e) {
      const { node: o, result: s } = r;
      if (s.state === 'locked') {
        const i = Xe(o, this.registry, this.grants)[0] ?? ur(o, this.registry);
        if (i?.decoder.id === 'uri') {
          const a = new TextDecoder().decode(o.resource.payload).trim(),
            c = ve(a, this.baseUrl, { policy: this.policy });
          $n(this.policy, o, a, c.url?.origin ?? null, c.reason);
        } else i !== null && Sn(this.policy, o, i.decoder.id, s.error === 'key-rejected');
      } else if (s.state === 'unsupported') we(this.policy, o, 'encoding');
      else if (s.state === 'failed') An(this.policy, o, s.error ?? 'decode-error', s.detail);
      else if (
        s.state === 'decoded' &&
        o.rel !== 'metadata' &&
        o.rel !== 'stylesheet' &&
        o.rel !== 'attachment' &&
        !tt(n, o.resource.type)
      ) {
        const i = C(o.resource.type),
          a = i !== void 0 && Object.hasOwn(Q, i) ? Q[i] : void 0;
        we(this.policy, o, 'type', a);
      }
    }
  }
  async render() {
    if (this.destroyed) return;
    this.ctl?.abort();
    const e = new AbortController();
    this.ctl = e;
    const n = ++this.seq;
    try {
      const r = G(this.src, { limits: this.limits }),
        o = [...r.diagnostics],
        s = new be(this.limits.maxDecodedBytes),
        i = So(this.handlerList, (u, h) => this.remoteAllowed(u, h), this.policy),
        a = i.types('view'),
        c = await Jt(r, {
          registry: this.registry,
          grants: this.grants,
          uriPolicy: this.uriPolicy,
          resolveKeys: (u, h, w) => this.policy.keysFor(u, w),
          limits: this.limits,
          handledTypes: a,
          diagnostics: o,
          quota: s,
          signal: e.signal,
        }),
        l = await st(c, {
          handlers: i,
          resolveImage: (u) => re(u, this.policy, this.baseUrl),
          onHandlerError: (u) => {
            Ve(this.policy, u);
          },
        });
      if (n !== this.seq || this.destroyed) return;
      const d = hn(c);
      o.push(...d.diagnostics);
      const f = fe(c);
      (this.logUnloaded(f, a),
        (this.entries = new Map(f.map((u) => [u.node.id, u]))),
        (this.diagnostics = o),
        (this.styles = d),
        (this.quotaLeft = Math.max(0, s.limit - s.used)),
        (this.surface.innerHTML = l),
        this.applyStyles(),
        this.decorate(),
        this.emit());
    } catch (r) {
      if (n !== this.seq || this.destroyed) return;
      (this.policy.error(`Document render failed: ${vt(r)}`),
        (this.surface.textContent = `Markdown2 could not render this document: ${vt(r)}`));
    }
  }
  applyStyles() {
    if (!this.cascade || !this.styles) return;
    const e = this.docStyles ? bn(this.styles, gn(this.styles)) : [];
    try {
      this.cascade.replaceSync(
        wn({
          author: e,
          ...(this.opts.typography !== void 0 ? { typography: this.opts.typography } : {}),
          quota: new be(this.quotaLeft),
        })
      );
    } catch (n) {
      (this.policy.warn(`Document stylesheets could not be applied: ${vt(n)}`),
        this.cascade.replaceSync(''));
    }
  }
  remoteNeed(e) {
    if (e.result.state !== 'decoded' || e.result.bytes === void 0) return null;
    const n = C(e.node.resource.type);
    return n === void 0
      ? null
      : (this.handlerByType.get(n)?.remote?.(e.result.bytes, n, this.policy) ?? null);
  }
  uriTarget(e) {
    const n = new TextDecoder().decode(e.resource.payload).trim(),
      r = ve(n, this.baseUrl, { policy: this.policy }).url;
    return r === null ? { origin: null, host: n } : { origin: r.origin, host: r.host };
  }
  info(e) {
    const { node: n, result: r } = e,
      s = n.resource.attributes.get('title');
    let i = null,
      a;
    if (r.state === 'locked')
      (Xe(n, this.registry, this.grants)[0] ?? ur(n, this.registry))?.decoder.id === 'uri'
        ? ((i = 'remote'), (a = this.uriTarget(n)))
        : (i = 'key');
    else {
      const c = this.remoteNeed(e);
      c !== null &&
        !this.remoteAllowed(n, c.origin) &&
        ((i = 'remote'), (a = { origin: c.origin, host: new URL(c.origin).host }));
    }
    return {
      id: n.id,
      label: Ra(n),
      ...(s !== void 0 ? { title: s } : {}),
      ...(n.resource.type !== void 0 ? { type: n.resource.type } : {}),
      encoding: [...n.resource.encoding],
      rel: n.rel,
      state: r.state,
      ...(r.error !== void 0 ? { error: r.error } : {}),
      size: r.bytes?.length ?? n.resource.payload.length,
      needs: i,
      ...(a !== void 0 ? { remote: a } : {}),
      line: n.startLine,
      nested: n.id.includes('/'),
    };
  }
  actionsFor(e) {
    const n = this.info(e);
    if (n.needs === 'key')
      return [{ text: '🔒 Unlock…', label: `Unlock ${n.label}`, run: () => this.unlock(n.id) }];
    if (n.needs === 'remote' && n.remote) {
      const r = n.remote.host,
        o = e.result.state === 'locked' ? () => this.unlock(n.id) : () => this.load(n.id);
      return [{ text: `Load from ${r}…`, label: `Load ${n.label} from ${r}`, run: o }];
    }
    return [];
  }
  decorate() {
    if (this.inline)
      for (const e of this.entries.values()) {
        const n = this.actionsFor(e);
        if (n.length === 0) continue;
        const r = this.surface.querySelector(`md2-resource[data-m2-id="${CSS.escape(e.node.id)}"]`);
        if (!r || r.dataset.m2Shown !== void 0) continue;
        (
          r.querySelector(':scope > md2-view .m2-load-slot') ??
          r.querySelector(':scope > md2-fallback')
        )?.append(Pa(n));
      }
  }
  emit() {
    const e = this.state();
    (this.opts.onChange?.(e),
      this.target.dispatchEvent(new CustomEvent('markdown2:change', { detail: e })));
  }
  // ---------------------------------------------------------------- public API
  state() {
    return {
      resources: [...this.entries.values()].map((e) => this.info(e)),
      diagnostics: [...this.diagnostics],
      origins: this.policy.allowedOrigins(),
    };
  }
  update(e) {
    return ((this.src = e), this.render());
  }
  refresh() {
    return this.render();
  }
  async unlock(e, n) {
    const r = this.entries.get(e);
    if (r?.result.state !== 'locked') return !1;
    const { node: o } = r,
      s = Ma(o, this.registry, this.grants);
    if (!s) return !1;
    if (s.decoder.id === 'uri') {
      const l = this.uriTarget(o),
        d = await this.consent({
          kind: 'remote',
          resource: this.info(r),
          origin: l.origin,
          host: l.host,
          reason: 'fetch',
        });
      if (d === 'always' && l.origin !== null) this.policy.allowOrigin(l.origin);
      else if (d === 'once' || d === 'always') this.grants.grant(o, s.stage);
      else return !1;
      return (await this.render(), this.entries.get(e)?.result.state === 'decoded');
    }
    const i = o.resource.encoding
        .map((l, d) => ({ d: l, stage: d }))
        .filter(({ d: l }) => this.registry.get(l)?.capability === 'key'),
      a = i.findIndex((l) => l.stage === s.stage) + 1,
      c =
        n ??
        (await this.consent({
          kind: 'key',
          resource: this.info(r),
          layer: a,
          layers: i.length,
          decoder: s.decoder.id,
        }));
    return !fo(c) ||
      (this.grants.grant(o, s.stage, c),
      await this.render(),
      this.entries.get(e)?.result.error === 'key-rejected')
      ? !1
      : (n === void 0 && (await this.offerBatch(e, s.decoder.id, c)), !0);
  }
  async offerBatch(e, n, r) {
    const o = [...this.entries.values()].filter(
        (l) => l.result.state === 'locked' && l.node.id !== e
      ),
      s = wr(
        o.map((l) => l.node),
        n,
        this.grants
      );
    if (s.length === 0) return;
    const i = new Set(s.map((l) => l.node.id)),
      a = o.filter((l) => i.has(l.node.id)).map((l) => this.info(l));
    (await this.consent({ kind: 'batch', resources: a, decoder: n })) === !0 &&
      (vr(this.grants, s, r), await this.render());
  }
  async load(e, n) {
    const r = this.entries.get(e);
    if (!r) return !1;
    const o = this.remoteNeed(r);
    if (o === null) return !1;
    if (this.remoteAllowed(r.node, o.origin)) return !0;
    const s =
      n ??
      (await this.consent({
        kind: 'remote',
        resource: this.info(r),
        origin: o.origin,
        host: new URL(o.origin).host,
        reason: 'view',
      }));
    if (s === 'always') this.policy.allowOrigin(o.origin);
    else if (s === 'once') this.embeds.grant(r.node, 0);
    else return !1;
    return (await this.render(), !0);
  }
  async allowOrigin(e) {
    const n = this.policy.allowOrigin(e);
    if (!n.ok) throw new Error(n.warning ?? `invalid origin rule: ${e}`);
    await this.render();
  }
  async revokeOrigin(e) {
    (this.policy.revokeOrigin(e), await this.render());
  }
  async forget() {
    ((this.grants = new K()), (this.embeds = new K()), await this.render());
  }
  async download(e, n) {
    const r = this.entries.get(e);
    if (!r) return;
    const { name: o, requested: s } = nt(r.node, n);
    let i;
    if (n === 'raw') i = r.node.resource.payload;
    else {
      if (r.result.state !== 'decoded' || r.result.bytes === void 0) return;
      i = r.result.bytes;
    }
    let a = o;
    (s !== void 0 &&
      (await this.consent({
        kind: 'save-name',
        resource: this.info(r),
        safeName: o,
        requested: s,
      })) === !0 &&
      (a = s),
      ja(i, a));
  }
  setDocumentStyles(e) {
    ((this.docStyles = e), this.applyStyles());
  }
  destroy() {
    ((this.destroyed = !0),
      this.ctl?.abort(),
      this.stopFrames(),
      this.stopTabs(),
      this.host.remove());
  }
}
function Ja(t, e, n = {}) {
  return new Ga(t, e, n);
}
function Va(t) {
  const e = t.replace(
    /\r\n?/g,
    `
`
  ).split(`
`);
  for (; e.length > 0 && (e[0] ?? '').trim() === '';) e.shift();
  for (; e.length > 0 && (e.at(-1) ?? '').trim() === '';) e.pop();
  const n = e.filter((o) => o.trim() !== '').map((o) => /^[ \t]*/.exec(o)?.[0].length ?? 0),
    r = n.length === 0 ? 0 : Math.min(...n);
  return (
    e.map((o) => o.slice(r)).join(`
`) +
    `
`
  );
}
function lc(t = 'markdown2-view', e = {}) {
  if (typeof customElements > 'u' || customElements.get(t) !== void 0) return;
  const n = (o) => (o ?? '').split(/\s+/).filter((s) => s !== '');
  class r extends HTMLElement {
    #e = null;
    #t = '';
    get view() {
      return this.#e;
    }
    get source() {
      return this.#t;
    }
    set source(s) {
      ((this.#t = s), this.#e?.update(s));
    }
    connectedCallback() {
      if (this.#e) return;
      const s = this.querySelector('script[type="text/markdown"], script[type="text/markdown2"]');
      s && (this.#t = Va(s.textContent ?? ''));
      const i = this.getAttribute('theme'),
        a = this.getAttribute('typography'),
        c =
          a === 'editorial' || a === 'technical' || a === 'compact' || a === 'academic'
            ? a
            : void 0,
        l = n(this.getAttribute('allow-origins')),
        d = n(this.getAttribute('allow-fetch')),
        f = n(this.getAttribute('allow-embed')),
        u = this.getAttribute('permissions'),
        h = this.getAttribute('log-level'),
        w = h === 'silent' || h === 'warn' || h === 'debug' ? h : void 0,
        b = this.getAttribute('base-url'),
        p =
          b !== null && b.trim() !== ''
            ? b.trim()
            : (e.baseUrl ??
              (typeof document < 'u' && document.baseURI ? document.baseURI : void 0)),
        g = Se(e.permissions, u ? kn(u) : null, {
          ...(l.length > 0 ? { allowOrigins: l } : {}),
          ...(d.length > 0 ? { allowFetch: d } : {}),
          ...(f.length > 0 ? { allowEmbed: f } : {}),
          ...(this.hasAttribute('allow-http')
            ? { allowHttp: this.getAttribute('allow-http') !== 'false' }
            : {}),
          ...(this.hasAttribute('allow-same-origin-embed')
            ? { allowSameOriginEmbed: this.getAttribute('allow-same-origin-embed') !== 'false' }
            : {}),
          ...(w !== void 0 ? { logLevel: w } : {}),
        }),
        y = document.createElement('div');
      (this.replaceChildren(y),
        (this.#e = Ja(y, this.#t, {
          ...e,
          ...(i === 'light' || i === 'dark' || i === 'auto' ? { theme: i } : {}),
          ...(c !== void 0 ? { typography: c } : {}),
          ...(p !== void 0 ? { baseUrl: p } : {}),
          permissions: g,
          ...(this.getAttribute('inline-controls') === 'false' ? { inlineControls: !1 } : {}),
          ...(this.getAttribute('document-styles') === 'false' ? { documentStyles: !1 } : {}),
        })));
    }
    disconnectedCallback() {
      (this.#e?.destroy(), (this.#e = null));
    }
  }
  customElements.define(t, r);
}
const Za = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
function Ro(t) {
  return t
    .replace(
      /.{76}/g,
      `$&
`
    )
    .replace(/\n$/, '');
}
async function dc(t) {
  const e = typeof t == 'string' ? new TextEncoder().encode(t) : t,
    n = new CompressionStream('gzip'),
    r = n.writable.getWriter();
  (r.write(new Uint8Array(e)).catch(() => {}), r.close().catch(() => {}));
  const o = await new Response(n.readable).arrayBuffer();
  return Ro(B(new Uint8Array(o)));
}
async function uc(t, e, n = {}) {
  const { Encrypter: r } = await import('./chunks/dist-D_tb25WP.js'),
    o = new r();
  (o.setPassphrase(e), n.workFactor !== void 0 && o.setScryptWorkFactor?.(n.workFactor));
  const s = await o.encrypt(typeof t == 'string' ? t : new Uint8Array(t));
  return Ro(B(s));
}
function Ka(t, e = 'RES') {
  if (!Za.test(e)) throw new Error(`invalid token: ${e}`);
  const n = new Set(t.split(/\r?\n/).map((o) => o.replace(/[ \t]+$/, '')));
  let r = e;
  for (let o = 2; n.has(r); o++) r = `${e}${o}`;
  return r;
}
function ne(t, e) {
  if (/[\r\n]/.test(e)) throw new Error(`attribute ${t} cannot contain a line break`);
  if (!e.includes('"')) return ` ${t}="${e}"`;
  if (!e.includes("'")) return ` ${t}='${e}'`;
  throw new Error(`attribute ${t} cannot contain both quote characters`);
}
function mc(t) {
  const e = Ka(t.payload, t.token ?? 'RES');
  let n = ne('type', t.type);
  (t.encoding !== void 0 && (n += ne('encoding', t.encoding)),
    t.rel !== void 0 && (n += ne('rel', t.rel)),
    t.title !== void 0 && (n += ne('title', t.title)),
    t.filename !== void 0 && (n += ne('filename', t.filename)));
  for (const [o, s] of Object.entries(t.attributes ?? {})) n += ne(o, s);
  const r = `<<<${e}${n}
${t.payload}
${e}`;
  return t.wrap === !0
    ? `<!--
${r}
-->`
    : r;
}
const fc = '0.2.0';
export {
  ct as Lexer,
  dt as Marked,
  lt as Parser,
  On as REQUIRES_ASYNC,
  no as TYPOGRAPHY_PRESETS,
  at as TYPOGRAPHY_STYLESHEET,
  Ke as activateTab,
  Fi as ageDecoder,
  ko as builtinHandlers,
  Xa as core,
  ho as createBrowserUriPolicy,
  vn as createPermissionPolicy,
  Pt as createRegistry,
  Va as dedent,
  Ha as defaultConsent,
  Oa as defaultCss,
  Oo as defaults,
  lc as defineElement,
  ve as diagnoseRemoteUri,
  ja as downloadBytes,
  uc as encryptAge,
  To as getDefaults,
  dc as gzipBase64,
  ea as imageHandler,
  qa as installFrameHost,
  Ca as installTabs,
  fo as isKeyGrant,
  Yi as jsonHandler,
  ic as lexer,
  W as marked,
  Se as mergePermissions,
  Ja as mount,
  nc as options,
  aa as pageHandler,
  ec as parse,
  tc as parseInline,
  jt as parseOriginRule,
  kn as parsePermissionsMeta,
  ac as parser,
  Ka as pickToken,
  xn as readPagePermissions,
  Ya as resolveRemoteUri,
  mc as resource,
  cc as revealTabPanel,
  Qa as sandboxHandlers,
  rc as setOptions,
  ta as tableHandler,
  Xi as textHandler,
  Ia as themeCss,
  ro as typographyCss,
  oc as use,
  fc as version,
  sc as walkTokens,
  na as wavedromHandler,
  Ro as wrap76,
  Qi as yamlHandler,
};
//# sourceMappingURL=markdown2.js.map
