/* ---------- 규칙: 한 줄이 출력 하나. "이름 = 고르기 계산"을 읽어 굴린 결과에서 값을 구함 ---------- */
const bad = why => { throw new Error(why); };
/* 낱말: [종류, 모양]. 위에서부터 맞춰 보므로 긴 말이 먼저. 여기 없는 말은 틀린 것으로 봄 */
const WORDS = [
  ['kind', 'D\\s*(\\d+)'], ['eq', '(\\d+)\\s*인'], ['num', '(\\d+)'], ['(', '\\('], [')', '\\)'], ['+', '\\+'], ['-', '-'], ['~', '~'],
  ['합', '합계|총합|합'], ['개수', '개수|갯수'], ['각각', '각각|하나씩|따로'],
  ['count', '(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*개'], ['개', '개'],
  ['not', '아닌\\s*(?:것|주사위|결과)|제외하고|제외한|제외|빼고|뺀|말고|이외|외'],
  ['중', '가운데서|가운데|중에서|중에|중의|중'], ['에서', '에서'], ['부터', '부터'], ['까지', '까지'],
  ['rest', '나머지'], ['all', '모두|모든|전부|전체'], ['most', '가장|제일'], ['than', '보다'],
  ['이상', '이상'], ['이하', '이하'], ['초과', '초과'], ['미만', '미만'], ['high', '높은|큰|상위'], ['low', '낮은|작은|하위'],
  ['and', ',|/|·|와|과|하고|이랑|랑|및|또는|이나|나'], ['', '것|주사위|결과'], ['josa', '이|가|을|를|의|인']
].map(([type, shape]) => [type, new RegExp('(?:' + shape + ')', 'iy')]);
const TENS = '한두세네', MORE = ['다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const words = src => {
  const out = []; let at = 0, prev = null;
  while (at < src.length) {
    if (/\s/.test(src[at])) { at++; continue; }
    let hit = null; for (const [type, re] of WORDS) { re.lastIndex = at; const m = re.exec(src); if (m) { hit = [type, m]; break; } }
    const gap = at && /\s/.test(src[at - 1]); if (!hit || hit[0] === 'josa' && (gap || prev === null || ['(', '+', '-', '~', 'and', 'high', 'low', 'most'].includes(prev))) bad(`모르는 말입니다: ${src.slice(at).split(/\s/)[0].slice(0, 12)}`);
    const [type, m] = hit; at += m[0].length; prev = type; if (!type || type === 'josa') continue; // 것, 주사위, 결과와 조사는 뜻에 영향을 주지 않음
    if (type === 'kind') { const k = 'D' + +m[1]; if (!KINDS.includes(k)) bad(`없는 주사위입니다: D${m[1]}`); out.push({type, k, s: k}); }
    else if (type === 'count') out.push({type: 'num', n: TENS.includes(m[1]) ? TENS.indexOf(m[1]) + 1 : MORE.indexOf(m[1]) + 5, s: m[0]}, {type: '개', s: '개'});
    else out.push({type, s: m[0], n: m[1] ? Math.min(+m[1], 99999) : undefined});
  }
  return out;
};
const ALL = () => new Set(KINDS), ENDS = [')', '+', '-', '합', '개수', '각각'];
/* 고르기 하나는 {f, dom, pure, say}. say는 대표 표현으로 바꾼 글, simple은 괄호 없이 이을 수 있는 것. f(주사위들, 상황)은 고른 것만 남김. dom은 나올 수 있는 종류, pure는 종류만으로 고른 것 */
const readRule = line => { // 규칙 한 줄을 풀어 놓음. 잘못 적었으면 까닭을 담아 던짐
  const eq = line.search(/[=＝:：]/), src = line.slice(eq + 1).normalize('NFKC').replace(/[−–—]/g, '-').replace(/[∼〜～]/g, '~').replace(/、/g, ','), t = words(src); let i = 0;
  if (!t.length) bad('= 뒤에 계산할 것을 적으십시오');
  let deep = 0; for (const w of t) { if (w.type === '(') deep++; if (w.type === ')' && --deep < 0) bad('여는 괄호가 없습니다'); } if (deep) bad('괄호를 닫으십시오');
  const is = (...a) => i < t.length && a.includes(t[i].type), end = () => i >= t.length || ENDS.includes(t[i].type);
  const numeric = () => { // 괄호 안이 고르기인지, 셈인지
    let d = 0; for (let j = i + 1; j < t.length; j++) { const y = t[j].type; if (y === '(') d++; else if (y === ')') { if (!d--) return j === i + 2 && t[i + 1].type === 'num'; } else if (!d && ['+', '-', '합', '개수', '각각'].includes(y)) return true; }
  };
  const not = a => { // 앞에서 고른 것을 뺀 나머지
    const dom = a.pure ? new Set(KINDS.filter(k => !a.dom.has(k))) : ALL(); if (!dom.size) bad('고를 주사위가 남지 않습니다');
    return {f: (p, x) => { const s = new Set(a.f(p, x)); return p.filter(d => !s.has(d)); }, dom, pure: a.pure, say: (a.simple ? a.say : `(${a.say})`) + ' 아닌 것'};
  };
  const atom = () => {
    const w = t[i++];
    if (w.type === 'kind') return {f: p => p.filter(d => d.k === w.k), dom: new Set([w.k]), pure: true, say: w.k, simple: true};
    if (w.type === 'rest') return {f: (p, x) => p.filter(d => !x.has(d.i)), dom: ALL(), pure: false, say: '나머지', simple: true};
    i--; if (numeric()) bad('종류를 이을 때는 +가 아니라 쉼표나 와를 쓰십시오'); i++;
    if (is(')')) bad('괄호 안이 비어 있습니다'); const s = pick(); if (!is(')')) bad('괄호를 닫으십시오'); i++; return s.simple ? s : {...s, say: `(${s.say})`, simple: true, wrap: s.say};
  };
  const group = () => { // 종류나 괄호를 이은 것. 뒤에 '아닌 것'이 오면 이은 것 전체를 뺌
    const first = t[i].type, list = [atom()];
    for (;;) {
      if (is('and')) { const c = t[i++].s, w = c === ',' ? '쉼표' : c; if (!is('kind', 'rest', '(')) bad(end() ? `${w} 뒤에 주사위를 적으십시오. 예: D6, D8` : `${w} 뒤의 조건은 괄호로 묶으십시오. 예: D4와 (6 이상)`); list.push(atom()); }
      else if (is('kind') && t[i - 1].type === 'kind') list.push(atom());
      else if (is('(') || is('kind', 'rest') && t[i - 1].type === ')') bad('괄호 앞뒤를 와나 중으로 이으십시오. 예: (6 이상) 중 D6'); else break;
    }
    let a = list.length === 1 ? list[0] : {f: (p, x) => { const s = new Set(list.flatMap(b => b.f(p, x))); return p.filter(d => s.has(d)); }, dom: new Set(list.flatMap(b => [...b.dom])), pure: list.every(b => b.pure), say: list.map(b => b.say).join(', ')};
    while (is('not')) { i++; a = not(a); } return Object.assign({}, a, {free: list.length === 1 && first === 'rest', type: 'group'});
  };
  const pick = () => { // 왼쪽부터 차례로 좁힘
    const steps = []; let kinds = false, top = false, link = true, dom = ALL(), pure = true; // kinds, top: '중' 뒤로 이미 나온 것
    const add = a => { const d = new Set([...dom].filter(k => a.dom.has(k))); if (!d.size) bad('고를 주사위가 없습니다. 여러 종류는 D6, D8처럼 이으십시오'); steps.push({a, was: dom}); dom = d; pure = pure && a.pure; link = false; };
    const range = (test, say) => add({f: p => p.filter(d => test(d.v)), dom: ALL(), pure: false, say, type: 'range'});
    while (!end()) {
      const w = t[i];
      if (is('kind', 'rest', '(')) {
        if (top) bad(`높은 ${w.s === '(' ? 'D6' : w.s} 2개나 ${w.s === '(' ? 'D6' : w.s} 중 높은 2개처럼 적으십시오`); if (kinds) bad('조건 뒤에 다른 주사위를 이으려면 괄호로 묶으십시오. 예: (D6 중 6 이상)과 D8');
        const g = group(); add(g); kinds = !g.free;
      } else if (is('all')) { i++; if (!is('kind', 'rest', '(')) add({f: p => p, dom: ALL(), pure: true, say: '모두', simple: true, type: 'all'}); }
      else if (is('eq')) { i++; range(v => v === w.n, `${w.n}인 것`); }
      else if (is('num')) {
        i++; const c = t[i]?.type, n = w.n;
        if (c === '이상') { i++; range(v => v >= n, `${n} 이상`); } else if (c === '이하') { i++; range(v => v <= n, `${n} 이하`); } else if (c === '초과') { i++; range(v => v > n, `${n} 초과`); } else if (c === '미만') { i++; range(v => v < n, `${n} 미만`); }
        else if (c === 'than') { i++; if (is('high')) { i++; range(v => v > n, `${n} 초과`); } else if (is('low')) { i++; range(v => v < n, `${n} 미만`); } else bad(`${n}보다 큰 것이나 ${n}보다 작은 것으로 적으십시오`); }
        else if (c === '~' || c === '에서' || c === '부터') { i++; if (!is('num', 'eq')) bad(`어디까지인지 적으십시오. 예: ${n}~${n + 2}`); const m = t[i++].n; if (is('까지')) i++; if (m < n) bad(`작은 수를 먼저 적으십시오. 예: ${m}~${n}`); range(v => v >= n && v <= m, `${n}~${m}`); }
        else bad(c === '개' ? `앞에 높은이나 낮은을 적으십시오. 예: 높은 ${n}개` : `${n} 이상이나 ${n}인 것처럼 적으십시오`);
      } else if (is('most', 'high', 'low')) {
        const most = is('most'); if (most) i++; if (!is('high', 'low')) bad(`${w.s} 뒤에 높은이나 낮은을 적으십시오`); const up = is('high'), s = t[i++].s;
        if (is('kind', 'rest', '(')) { if (kinds) bad('조건 뒤에 다른 주사위를 이으려면 괄호로 묶으십시오. 예: (D6 중 6 이상)과 D8'); add(group()); kinds = true; }
        let n = 1; if (is('num', 'count')) { n = t[i++].n; if (!is('개')) bad(`${s} ${n}개처럼 적으십시오`); i++; } else if (!most) bad(`몇 개인지 적으십시오. 예: ${s} 1개`);
        add({f: p => up ? p.slice(0, n) : p.slice(Math.max(0, p.length - n)), dom: ALL(), pure: false, say: `${up ? '높은' : '낮은'} ${n}개`, type: 'top'}); top = true;
      } else if (is('중', '에서')) { if (link) bad(`${w.s} 앞에 고를 주사위를 적으십시오`); i++; link = true; kinds = top = false; if (end()) bad(`${w.s} 뒤에 고를 것을 적으십시오`); }
      else if (is('not')) { if (link) bad(`${w.s} 앞에 뺄 주사위를 적으십시오. 예: D4 아닌 것`); i++; const l = steps.pop(); dom = l.was; add({...not(l.a), type: 'not'}); }
      else if (is('and')) bad(link ? `${w.s === ',' ? '쉼표' : w.s} 앞에 주사위를 적으십시오. 예: D6, D8` : '계산은 +로 이으십시오. 고른 것끼리 이으려면 괄호로 묶으십시오');
      else bad(is('개') ? '개 앞에는 높은 2개처럼 적으십시오' : is('이상', '이하', '초과', '미만', 'than') ? `${w.s} 앞에 숫자를 적으십시오. 예: 6 이상` : `여기에는 쓸 수 없는 말입니다: ${w.s}`);
    }
    const list = steps.map(q => q.a), out = []; // 대표 표현: 종류를 조건 앞에 두고, 이상과 이하는 하나로 합침
    for (const a of list) {
      if (a.type === 'all' && list.length > 1) continue;
      const b = out[out.length - 1], lo = b?.type === 'range' && /^(\d+) 이상$/.exec(b.say), hi = a.type === 'range' && /^(\d+) 이하$/.exec(a.say);
      if (lo && hi && +lo[1] <= +hi[1]) out[out.length - 1] = {type: 'range', say: `${lo[1]}~${hi[1]}`};
      else { let at = out.length; if (a.type === 'group' && !a.free) while (at && out[at - 1].type === 'range') at--; out.splice(at, 0, a); }
    }
    const one = out.length === 1 ? out[0] : null, say = one ? one.wrap || one.say : out.length ? out.map(a => a.say).join(' 중 ') : '모두';
    return {f: (p, x) => steps.reduce((q, {a}) => a.f(q, x), p), dom, pure, say, simple: !!one && !!one.simple && !one.wrap, short: out[out.length - 1]?.type === 'top'};
  };
  const sum = sign => { // 더하고 뺄 것들을 부호와 함께 한 줄로 폄
    const out = []; let s = sign, first = true;
    for (;;) {
      if (is('+', '-')) { s = t[i].type === '-' ? -sign : sign; i++; } else if (!first) return out;
      if (i >= t.length || is(')', '+', '-')) bad(first && !(t[i - 1] && ['+', '-'].includes(t[i - 1].type)) ? '괄호 안이 비어 있습니다' : '+나 - 뒤가 비어 있습니다');
      if (is('(') && numeric()) { i++; out.push(...sum(s)); if (!is(')')) bad('괄호를 닫으십시오'); i++; if (is('합')) i++; if (i < t.length && !is(')', '+', '-')) bad('종류를 이을 때는 +가 아니라 쉼표나 와를 쓰십시오'); }
      else if (is('num') && (i + 1 >= t.length || [')', '+', '-'].includes(t[i + 1].type))) { const n = t[i++].n; out.push({sign: s, num: n, say: String(n)}); }
      else { const a = pick(); let calc = '합'; if (is('합', '개수', '각각')) { calc = t[i++].type; if (i < t.length && !is(')', '+', '-')) bad(`${calc} 뒤에는 +나 -만 올 수 있습니다`); } out.push({sign: s, f: a.f, calc, say: calc === '합' && a.short ? a.say : `${a.say} ${calc}`}); }
      first = false;
    }
  };
  const terms = sum(1); if (i < t.length) bad(`여기에는 쓸 수 없는 말입니다: ${t[i].s}`);
  if (terms.some(q => q.calc === '각각') && terms.filter(q => q.f).length > 1) bad('각각에는 숫자만 더하거나 뺄 수 있습니다');
  const say = terms.map((q, n) => (n ? q.sign > 0 ? ' + ' : ' - ' : q.sign > 0 ? '' : '-') + q.say).join(''), bare = q => q.replace(/\s/g, '').toUpperCase();
  return {name: eq < 0 ? '' : line.slice(0, eq).trim(), terms, say, plain: bare(say) === bare(src)}; // plain: 이미 대표 표현으로 적음
};
const readRules = text => text.split('\n').map((line, i) => ({line, no: i + 1})).filter(l => l.line.trim()).map(({line, no}) => { try { return {...readRule(line), no}; } catch (e) { return {name: /[=＝:：]/.test(line) ? line.split(/[=＝:：]/)[0].trim() : '', no, why: e.message}; } });
const signed = v => String(v).replace('-', '−');
const judge = (rules, dice) => { // dice: 높은 결과부터 늘어놓은 [종류, 결과]. 출력 [이름, 값]들과 계산에 쓰인 주사위를 돌려줌
  const used = new Set(), pool = dice.map(([k, v], i) => ({k, v, i})), out = rules.map(r => {
    if (r.why) return [r.name, '?'];
    let total = 0, each = null;
    for (const t of r.terms) {
      if (!t.f) { total += t.sign * t.num; continue; }
      const a = t.f(pool, new Set(used)); a.forEach(d => used.add(d.i)); // 나머지는 윗줄과 같은 줄 앞쪽에서 쓰이지 않은 것
      if (t.calc === '각각') each = a.map(d => t.sign * d.v); else total += t.sign * (t.calc === '개수' ? a.length : a.reduce((n, d) => n + d.v, 0));
    }
    return [r.name, each ? each.map(v => signed(v + total)).join(', ') || '–' : signed(total)];
  });
  return {out, used};
};
const BASE = {name: '기본', text: '합 = 모두 합'}; // 다른 규칙을 고르지 않았을 때의 규칙
const rulesOn = n => { const r = S.rules[S.rule], l = r ? readRules(r.text) : []; return l.length ? l : n > 1 ? readRules(BASE.text) : null; }; // 기본 규칙은 주사위가 하나면 적지 않음
