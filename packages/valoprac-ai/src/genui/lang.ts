import { componentMap, ROOT_COMPONENT, type ComponentDef, type PropType } from './catalog.ts';

/**
 * A dependency-free reader for the part of OpenUI Lang the coach uses:
 *
 *   root = Report("오늘의 진단", [s1, f1])
 *   s1 = Stats([Stat("헤드샷", "38%"), Stat("첫 발", "41%")])
 *   f1 = Finding("헤드샷 정밀도", "목표보다 낮아요.")
 *
 * One `name = Expression` statement per line, positional arguments, strings,
 * numbers, booleans, null, arrays, component calls and references (which may
 * be used before they are defined). The tree has the shape of OpenUI's
 * `ElementNode`, so either renderer can draw it.
 *
 * Unlike a renderer, this is also a gate: anything not in the catalog, of the
 * wrong type, or over a size limit is dropped and reported, never rendered.
 */
export interface ElementNode {
  type: 'element';
  typeName: string;
  props: Record<string, unknown>;
  statementId?: string;
  /** True while the statement that holds it is still streaming in. */
  partial: boolean;
}

export type LangErrorCode =
  | 'syntax' | 'unknown-component' | 'missing-required' | 'type-mismatch' | 'excess-args'
  | 'unresolved' | 'cycle' | 'no-root' | 'root-type' | 'limit';

export interface LangError {
  code: LangErrorCode;
  message: string;
  statementId?: string;
  component?: string;
  path?: string;
}

export interface ParseResult {
  root: ElementNode | null;
  meta: {
    /** The input ended mid-statement (streaming); the last statement was closed provisionally. */
    incomplete: boolean;
    unresolved: string[];
    orphaned: string[];
    statementCount: number;
    errors: LangError[];
  };
}

export interface ParseOptions {
  /** Close an unfinished last statement instead of reporting it (default false). */
  streaming?: boolean;
}

export const LANG_LIMITS = { source: 24_000, statements: 80, depth: 8 } as const;

type Tok =
  | { t: 'id'; v: string } | { t: 'str'; v: string } | { t: 'num'; v: number }
  | { t: 'p'; v: string } | { t: 'nl' };

type Expr =
  | { k: 'lit'; v: string | number | boolean | null }
  | { k: 'arr'; items: Expr[] }
  | { k: 'obj' }
  | { k: 'call'; name: string; args: Expr[] }
  | { k: 'ref'; name: string };

class SyntaxErr extends Error {}

const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f' };

/** Returns tokens, plus whether the input stopped inside a string. */
function tokenize(src: string): { toks: Tok[]; openString: boolean } {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === '\n') { toks.push({ t: 'nl' }); i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '"') {
      let v = '';
      i++;
      for (;;) {
        if (i >= src.length) { toks.push({ t: 'str', v }); return { toks, openString: true }; }
        const d = src[i]!;
        if (d === '"') { i++; break; }
        if (d === '\\') {
          const e = src[i + 1];
          if (e === undefined) { i++; continue; }
          if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) { v += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16)); i += 6; continue; }
          v += ESC[e] ?? e;
          i += 2;
          continue;
        }
        if (d === '\n') throw new SyntaxErr('줄바꿈은 문자열 안에서 \\n으로 써야 해요');
        v += d;
        i++;
      }
      toks.push({ t: 'str', v });
      continue;
    }
    const num = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(src.slice(i, i + 40));
    if (num && (c === '-' || /\d/.test(c))) { toks.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_$][A-Za-z0-9_]*/.exec(src.slice(i, i + 80));
    if (id) { toks.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
    if ('()[]{},=:'.includes(c)) { toks.push({ t: 'p', v: c }); i++; continue; }
    throw new SyntaxErr(`알 수 없는 문자 ${JSON.stringify(c)}`);
  }
  return { toks, openString: false };
}

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** Splits tokens into statements at line breaks outside brackets. */
function statements(toks: Tok[]): Tok[][] {
  const out: Tok[][] = [];
  let cur: Tok[] = [];
  let depth = 0;
  for (const tk of toks) {
    if (tk.t === 'nl' && depth === 0) { if (cur.length) out.push(cur); cur = []; continue; }
    if (tk.t === 'nl') continue;
    if (tk.t === 'p' && OPEN[tk.v]) depth++;
    if (tk.t === 'p' && (tk.v === ')' || tk.v === ']' || tk.v === '}')) depth = Math.max(0, depth - 1);
    cur.push(tk);
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Appends the closers an unfinished statement is missing. */
function autoClose(stmt: Tok[]): Tok[] {
  const stack: string[] = [];
  for (const tk of stmt) {
    if (tk.t !== 'p') continue;
    if (OPEN[tk.v]) stack.push(OPEN[tk.v]!);
    else if (tk.v === stack[stack.length - 1]) stack.pop();
  }
  const out = [...stmt];
  // A trailing comma or `=` would leave an empty slot; drop it before closing.
  while (out.length > 2 && out[out.length - 1]!.t === 'p' && (out[out.length - 1] as { v: string }).v === ',') out.pop();
  for (let i = stack.length - 1; i >= 0; i--) out.push({ t: 'p', v: stack[i]! });
  return out;
}

function unclosed(stmt: Tok[]): boolean {
  let depth = 0;
  for (const tk of stmt) if (tk.t === 'p') { if (OPEN[tk.v]) depth++; else if (')]}'.includes(tk.v)) depth--; }
  return depth > 0;
}

function parseStatement(toks: Tok[]): { name: string; expr: Expr } {
  let i = 0;
  const peek = () => toks[i];
  const take = () => toks[i++];
  const list = (close: string): Expr[] => {
    const items: Expr[] = [];
    for (;;) {
      const tk = peek();
      if (tk?.t === 'p' && tk.v === close) { i++; return items; }
      items.push(expr());
      const sep = take();
      if (sep?.t === 'p' && sep.v === close) return items;
      if (!(sep?.t === 'p' && sep.v === ',')) throw new SyntaxErr(`',' 또는 '${close}'가 와야 할 자리예요`);
    }
  };
  const expr = (): Expr => {
    const tk = take();
    if (!tk) throw new SyntaxErr('값이 비어 있어요');
    if (tk.t === 'str' || tk.t === 'num') return { k: 'lit', v: tk.v };
    if (tk.t === 'p' && tk.v === '[') return { k: 'arr', items: list(']') };
    if (tk.t === 'p' && tk.v === '{') {
      // Objects (OpenUI action arguments) are parsed but no coach prop takes one.
      let depth = 1;
      while (depth > 0) { const n = take(); if (!n) throw new SyntaxErr("'}'가 없어요"); if (n.t === 'p') { if (n.v === '{') depth++; if (n.v === '}') depth--; } }
      return { k: 'obj' };
    }
    if (tk.t === 'id') {
      if (tk.v === 'true' || tk.v === 'false') return { k: 'lit', v: tk.v === 'true' };
      if (tk.v === 'null') return { k: 'lit', v: null };
      const nx = peek();
      if (nx?.t === 'p' && nx.v === '(') { i++; return { k: 'call', name: tk.v, args: list(')') }; }
      return { k: 'ref', name: tk.v };
    }
    throw new SyntaxErr('값이 와야 할 자리예요');
  };
  const head = take(), eq = take();
  if (head?.t !== 'id' || eq?.t !== 'p' || eq.v !== '=') throw new SyntaxErr('문장은 `이름 = 값` 꼴이어야 해요');
  const value = expr();
  if (i < toks.length) throw new SyntaxErr('문장 끝에 남는 내용이 있어요');
  return { name: head.v, expr: value };
}

/** Removes a ```openui fence or surrounding prose a model may add. */
export function extractProgram(text: string): string {
  const fence = /```[a-zA-Z-]*\n([\s\S]*?)(?:```|$)/.exec(text);
  return (fence ? fence[1]! : text).trim();
}

interface Ctx {
  defs: Map<string, { expr: Expr; partial: boolean }>;
  errors: LangError[];
  unresolved: Set<string>;
  reached: Set<string>;
  memo: Map<string, unknown>;
  stack: string[];
}

function err(ctx: Ctx, e: LangError) {
  if (ctx.errors.length < 50) ctx.errors.push(e);
}

function checkValue(ctx: Ctx, comp: ComponentDef, prop: string, t: PropType, v: unknown, sid: string | undefined): { ok: true; v: unknown } | { ok: false } {
  const mismatch = (want: string): { ok: false } => {
    err(ctx, { code: 'type-mismatch', component: comp.name, path: `/${prop}`, statementId: sid, message: `${comp.name}.${prop}에는 ${want}이(가) 와야 해요` });
    return { ok: false };
  };
  switch (t.kind) {
    case 'string': {
      const s = typeof v === 'number' && Number.isFinite(v) ? String(v) : v;
      if (typeof s !== 'string') return mismatch('문자열');
      if (s.length > t.max) {
        err(ctx, { code: 'limit', component: comp.name, path: `/${prop}`, statementId: sid, message: `${comp.name}.${prop}가 ${t.max}자를 넘어 잘랐어요` });
        return { ok: true, v: `${s.slice(0, t.max - 1)}…` };
      }
      return { ok: true, v: s };
    }
    case 'number':
      if (typeof v !== 'number' || !Number.isFinite(v)) return mismatch('숫자');
      if (v < t.min || v > t.max || (t.integer && !Number.isInteger(v))) return mismatch(`${t.min}~${t.max} 범위의 ${t.integer ? '정수' : '숫자'}`);
      return { ok: true, v };
    case 'boolean':
      return typeof v === 'boolean' ? { ok: true, v } : mismatch('true/false');
    case 'enum':
      return typeof v === 'string' && t.values.includes(v) ? { ok: true, v } : mismatch(`정해진 값 중 하나`);
    case 'strings': {
      if (!Array.isArray(v)) return mismatch('문자열 배열');
      const items = v.filter((x): x is string => typeof x === 'string').map((s) => (s.length > t.max ? `${s.slice(0, t.max - 1)}…` : s));
      if (items.length !== v.length) mismatch('문자열 배열');
      return { ok: true, v: items.slice(0, t.maxItems) };
    }
    case 'children': {
      if (!Array.isArray(v)) return mismatch(`${t.of.join('/')} 배열`);
      const kids: ElementNode[] = [];
      for (const item of v) {
        if (item === null || item === undefined) continue; // unresolved or dropped: already reported
        if (!isElement(item) || !t.of.includes(item.typeName)) {
          err(ctx, { code: 'type-mismatch', component: comp.name, path: `/${prop}`, statementId: sid, message: `${comp.name}.${prop}에는 ${t.of.join(', ')}만 넣을 수 있어요` });
          continue;
        }
        kids.push(item);
      }
      if (kids.length > t.maxItems) err(ctx, { code: 'limit', component: comp.name, path: `/${prop}`, statementId: sid, message: `${comp.name}.${prop}는 ${t.maxItems}개까지만 보여요` });
      return { ok: true, v: kids.slice(0, t.maxItems) };
    }
  }
}

export const isElement = (v: unknown): v is ElementNode =>
  typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'element' && typeof (v as { typeName?: unknown }).typeName === 'string';

function evaluate(ctx: Ctx, e: Expr, sid: string | undefined, partial: boolean, depth: number): unknown {
  if (depth > LANG_LIMITS.depth) {
    err(ctx, { code: 'limit', statementId: sid, message: `${LANG_LIMITS.depth}단계보다 깊게 겹칠 수 없어요` });
    return null;
  }
  switch (e.k) {
    case 'lit': return e.v;
    case 'obj': return null;
    case 'arr': return e.items.map((x) => evaluate(ctx, x, sid, partial, depth + 1));
    case 'ref': return resolve(ctx, e.name, depth + 1);
    case 'call': {
      const comp = componentMap().get(e.name);
      if (!comp) {
        err(ctx, { code: 'unknown-component', component: e.name, statementId: sid, message: `${e.name}는 쓸 수 있는 컴포넌트가 아니에요` });
        return null;
      }
      if (e.args.length > comp.props.length)
        err(ctx, { code: 'excess-args', component: comp.name, statementId: sid, message: `${comp.name}는 인자를 ${comp.props.length}개까지 받아요` });
      const props: Record<string, unknown> = {};
      for (const [i, p] of comp.props.entries()) {
        const arg = e.args[i];
        const v = arg === undefined ? undefined : evaluate(ctx, arg, sid, partial, depth + 1);
        if (v === undefined || v === null) {
          if (p.required) {
            if (!partial) err(ctx, { code: 'missing-required', component: comp.name, path: `/${p.name}`, statementId: sid, message: `${comp.name}에 ${p.name}가 없어요` });
            return null;
          }
          continue;
        }
        const r = checkValue(ctx, comp, p.name, p.type, v, sid);
        if (r.ok) props[p.name] = r.v;
        else if (p.required) return null;
      }
      const node: ElementNode = { type: 'element', typeName: comp.name, props, partial };
      if (sid !== undefined) node.statementId = sid;
      return node;
    }
  }
}

function resolve(ctx: Ctx, name: string, depth: number): unknown {
  if (ctx.memo.has(name)) return ctx.memo.get(name);
  const def = ctx.defs.get(name);
  if (!def) {
    ctx.unresolved.add(name);
    return null;
  }
  if (ctx.stack.includes(name)) {
    err(ctx, { code: 'cycle', statementId: name, message: `${[...ctx.stack, name].join(' → ')}: 자기 자신을 가리켜요` });
    return null;
  }
  ctx.stack.push(name);
  ctx.reached.add(name);
  // A statement still streaming in may end mid-value ("f" of "flat"): drop what does not fit yet, without reporting it.
  const reported = ctx.errors;
  if (def.partial) ctx.errors = [];
  const v = evaluate(ctx, def.expr, name, def.partial, depth);
  ctx.errors = reported;
  ctx.stack.pop();
  ctx.memo.set(name, v);
  return v;
}

/** Parses and validates a program against the coach catalog. */
export function parse(input: string, options: ParseOptions = {}): ParseResult {
  const errors: LangError[] = [];
  const meta = { incomplete: false, unresolved: [] as string[], orphaned: [] as string[], statementCount: 0, errors };
  let src = extractProgram(input);
  const growing = options.streaming === true && !/(\n|```)\s*$/.test(input);
  if (src.length > LANG_LIMITS.source) {
    errors.push({ code: 'limit', message: `프로그램이 ${LANG_LIMITS.source}자를 넘어요` });
    return { root: null, meta };
  }

  let toks: Tok[];
  let openString = false;
  try {
    ({ toks, openString } = tokenize(src));
  } catch (e) {
    // A bad character poisons only its own line: retry without it so the rest still renders.
    const lines = src.split('\n');
    const kept: string[] = [];
    for (const line of lines) {
      try { tokenize(line); kept.push(line); } catch (le) { errors.push({ code: 'syntax', message: (le as Error).message }); }
    }
    if (kept.length === lines.length) { errors.push({ code: 'syntax', message: (e as Error).message }); return { root: null, meta }; }
    src = kept.join('\n');
    ({ toks, openString } = tokenize(src));
  }

  const stmts = statements(toks);
  const ctx: Ctx = { defs: new Map(), errors, unresolved: new Set(), reached: new Set(), memo: new Map(), stack: [] };
  for (const [idx, raw] of stmts.entries()) {
    const last = idx === stmts.length - 1;
    // While streaming, a last line without its line break may still grow (`root = Rep…`).
    const cut = last && (openString || unclosed(raw) || growing);
    if (cut && !options.streaming) {
      errors.push({ code: 'syntax', message: '마지막 문장이 끝나지 않았어요' });
      continue;
    }
    if (cut) meta.incomplete = true;
    if (ctx.defs.size >= LANG_LIMITS.statements) {
      errors.push({ code: 'limit', message: `문장은 ${LANG_LIMITS.statements}개까지만 읽어요` });
      break;
    }
    try {
      const { name, expr } = parseStatement(cut ? autoClose(raw) : raw);
      // Later definitions win, as in OpenUI's patch merge.
      ctx.defs.set(name, { expr, partial: cut });
    } catch (e) {
      if (!cut) errors.push({ code: 'syntax', message: (e as Error).message });
    }
  }
  meta.statementCount = ctx.defs.size;

  if (!ctx.defs.has('root')) {
    if (!meta.incomplete || ctx.defs.size > 0) errors.push({ code: 'no-root', message: '`root = Report(...)` 문장이 없어요' });
    return { root: null, meta };
  }
  const root = resolve(ctx, 'root', 0);
  let rootNode: ElementNode | null = null;
  if (isElement(root) && root.typeName === ROOT_COMPONENT) rootNode = root;
  else if (root !== null) errors.push({ code: 'root-type', statementId: 'root', message: `root는 ${ROOT_COMPONENT}(...)여야 해요` });

  if (!meta.incomplete) for (const n of ctx.unresolved) errors.push({ code: 'unresolved', statementId: n, message: `${n}가 정의되지 않았어요` });
  meta.unresolved = [...ctx.unresolved];
  meta.orphaned = [...ctx.defs.keys()].filter((n) => !ctx.reached.has(n));
  return { root: rootNode, meta };
}

/** Walks every element in a tree, parents first. */
export function* walk(node: ElementNode): Generator<ElementNode> {
  yield node;
  for (const v of Object.values(node.props))
    if (Array.isArray(v)) for (const x of v) if (isElement(x)) yield* walk(x);
}

const ident = (base: string, n: number) => `${base.charAt(0).toLowerCase()}${base.slice(1)}${n}`;

/**
 * Writes a tree back as canonical OpenUI Lang: `root` first (so a streaming
 * renderer shows the frame at once), then one statement per container, in
 * reading order. Leaves with no children stay inline.
 */
export function serialize(root: ElementNode): string {
  const lines: string[] = [];
  const counts = new Map<string, number>();
  const comps = componentMap();
  const value = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(value).join(', ')}]`;
    if (isElement(v)) return call(v, false);
    if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : 'null';
    if (typeof v === 'string' || typeof v === 'boolean' || v === null) return JSON.stringify(v);
    return 'null';
  };
  const call = (node: ElementNode, top: boolean): string => {
    const def = comps.get(node.typeName);
    const names = def ? def.props.map((p) => p.name) : Object.keys(node.props);
    const hasKids = names.some((n) => Array.isArray(node.props[n]) && (node.props[n] as unknown[]).some(isElement));
    if (!top && hasKids) {
      const n = (counts.get(node.typeName) ?? 0) + 1;
      counts.set(node.typeName, n);
      const id = ident(node.typeName, n);
      const slot = lines.length;
      lines.push('');
      lines[slot] = `${id} = ${call(node, true)}`;
      return id;
    }
    const args = names.map((n) => node.props[n]);
    while (args.length && args[args.length - 1] === undefined) args.pop();
    return `${node.typeName}(${args.map((a) => (a === undefined ? 'null' : value(a))).join(', ')})`;
  };
  lines.push('');
  lines[0] = `root = ${call(root, true)}`;
  return lines.join('\n');
}
