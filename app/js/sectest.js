/* sectest.js — v4.0 — ĐỀ KIỂM TRA THEO MẪU CỦA TRƯỜNG (nhiều mã đề) + FILE ĐÁP ÁN DẠNG BẢNG
 * Đề Word: phần đầu "ĐỀ SỐ/MÃ ĐỀ: 101", các phần I., II., III.… (hướng dẫn, hộp từ, hình, hội thoại, câu đánh số),
 * "SECTION … WRITING (20 marks)" → câu viết. File đáp án Word: bảng "Mục | Đáp án | Điểm" cho từng mã đề
 * (chữ gạch ngang = từ sai, bỏ đi). Nhiều mã đề → một ngân hàng nhiều đề ("ĐỀ 101", "ĐỀ 102") để trộn: bốc 1 đề nguyên.
 * Cách làm: dựng lại đề theo MẪU SOẠN ĐỀ của phần mềm (giữ hình) rồi đọc bằng docx.js như một file Word bình thường.
 * Phần mềm: Lê Duy Nam — GV Trường CĐ Dầu khí */
(function () {
  'use strict';
  const WNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const ln = (e) => e.localName || String(e.nodeName).replace(/^.*:/, '');
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
  const RE_SEC = /^\s*(XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\s*[.)]\s*(\S.*)$/;
  const RE_WRITE = /^\s*(section|part|phần)\s*\d*\s*[–\-:.]?\s*(writing|viết)\b/i;
  const RE_END = /^\s*(bà rịa|vũng tàu|hà nội|tp\.?|thành phố)?.{0,20}ngày\s+.{0,12}tháng|^\s*(giáo viên ra đề|tổ trưởng|duyệt đề|người ra đề|tỏ bộ môn|tổ bộ môn)\b|^\s*-+\s*hết\s*-+|^\s*\*+\s*hết/i;
  const RE_CODE = /mã\s*đề\s*[:：]?\s*(\d{2,4})/i;

  async function zipOf(file) { return QuizDocx.readZip(await file.arrayBuffer()); }
  const td = new TextDecoder('utf-8');
  async function xmlOf(z, name) { const d = await z.get(name); if (!d) return null; return new DOMParser().parseFromString(typeof d === 'string' ? d : td.decode(d), 'application/xml'); }

  /** Đọc document.xml → danh sách đoạn [{runs:[{s,b,i,u}|{img,ext,w,h}], t: chữ}] theo đúng thứ tự (bảng → từng đoạn trong ô; hộp từ một dòng gộp lại) */
  async function readParas(file) {
    const z = await zipOf(file);
    const doc = await xmlOf(z, 'word/document.xml'); if (!doc) throw new Error('không phải file Word .docx');
    const relx = await xmlOf(z, 'word/_rels/document.xml.rels'); const rels = {};
    if (relx) Array.from(relx.getElementsByTagName('Relationship')).forEach(r => { rels[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const media = {};
    async function img(rid, cx, cy) {
      const t = rels[rid]; if (!t) return null;
      const path = 'word/' + t.replace(/^\.?\//, '').replace(/^\/word\//, '');
      const ext = (path.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
      if (!/^(png|jpe?g|gif|bmp)$/.test(ext)) return null;
      if (!media[path]) media[path] = await z.get(path);
      if (!media[path]) return null;
      return { img: media[path], ext: ext.replace('jpeg', 'jpg'), w: Math.round((cx || 1905000) / 9525), h: Math.round((cy || 1428750) / 9525) };
    }
    const wa = (el, n) => el ? (el.getAttributeNS(WNS, n) || el.getAttribute('w:' + n)) : null;
    const desc = (el, name) => Array.from(el.getElementsByTagName('*')).filter(e => ln(e) === name);
    async function para(p) {
      const out = [{ runs: [] }]; const cur = () => out[out.length - 1];
      for (const r of desc(p, 'r')) {
        if (r.parentNode && ln(r.parentNode) !== 'p' && ln(r.parentNode) !== 'hyperlink' && ln(r.parentNode) !== 'smartTag' && ln(r.parentNode) !== 'ins') continue; // bỏ chữ trong hộp văn bản lồng
        const rPr = Array.from(r.children).find(c => ln(c) === 'rPr');
        const has = (n) => { if (!rPr) return false; const e = Array.from(rPr.children).find(c => ln(c) === n); if (!e) return false; const v = wa(e, 'val'); return v !== 'false' && v !== '0' && v !== 'none'; };
        const f = { b: has('b') ? 1 : 0, i: has('i') ? 1 : 0, u: has('u') ? 1 : 0, strike: has('strike') || has('dstrike') };
        for (const c of Array.from(r.children)) {
          const n = ln(c);
          if (n === 't') { if (c.textContent) cur().runs.push(Object.assign({ s: c.textContent }, f)); }
          else if (n === 'tab') cur().runs.push(Object.assign({ s: '    ' }, f));
          else if (n === 'br' || n === 'cr') { if (wa(c, 'type') !== 'page') out.push({ runs: [] }); }
          else if (n === 'sym') { const ch = parseInt(wa(c, 'char') || '0', 16); cur().runs.push(Object.assign({ s: ch === 0xF0E0 || ch === 0xE0 ? '→' : String.fromCharCode(ch > 0xF000 ? ch - 0xF000 : ch) }, f)); }
          else if (n === 'drawing' || n === 'pict' || n === 'object') {
            const blip = desc(c, 'blip')[0], vi = desc(c, 'imagedata')[0], ext = desc(c, 'extent')[0];
            const rid = blip ? (blip.getAttribute('r:embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')) : vi ? (vi.getAttribute('r:id') || vi.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')) : null;
            if (rid) { const im = await img(rid, ext && +ext.getAttribute('cx'), ext && +ext.getAttribute('cy')); if (im) cur().runs.push(im); }
            for (const tp of desc(c, 'txbxContent')) for (const pp of Array.from(tp.children).filter(e => ln(e) === 'p')) out.push.apply(out, await para(pp));
          }
        }
      }
      return out;
    }
    const paras = [];
    async function walk(parent) {
      for (const el of Array.from(parent.children)) {
        const n = ln(el);
        if (n === 'p') (await para(el)).forEach(x => paras.push(x));
        else if (n === 'tbl') {
          const rows = Array.from(el.children).filter(e => ln(e) === 'tr');
          const cells = []; rows.forEach(tr => Array.from(tr.children).filter(e => ln(e) === 'tc').forEach(tc => cells.push(tc)));
          const cellParas = [];
          for (const tc of cells) { const ps = []; for (const p of Array.from(tc.children).filter(e => ln(e) === 'p')) (await para(p)).forEach(x => ps.push(x)); cellParas.push(ps); }
          const flat = [].concat.apply([], cellParas).filter(x => x.runs.length);
          const txt = (x) => x.runs.map(r => r.s || '').join('').trim();
          // hộp từ (1 dòng, các ô / đoạn ngắn, không đánh số) → gộp thành một dòng "a · b · c"
          const box = rows.length === 1 && flat.length > 1 && flat.every(x => txt(x).length <= 40 && !/^\s*(\d{1,2}|[a-h])\s*[.)]/i.test(txt(x)) && !x.runs.some(r => r.img));
          if (box) { const runs = []; flat.forEach((x, k) => { if (k) runs.push({ s: '   ·   ' }); x.runs.forEach(r => runs.push(r)); }); paras.push({ runs, box: true }); }
          else flat.forEach(x => paras.push(x));
        } else if (n === 'sdt') { const c = Array.from(el.children).find(e => ln(e) === 'sdtContent'); if (c) await walk(c); }
      }
    }
    const body = Array.from(doc.documentElement.children).find(e => ln(e) === 'body');
    await walk(body);
    paras.forEach(p => { p.t = p.runs.map(r => r.s || (r.img ? '\uFFFC' : '')).join('').replace(/\s+/g, ' ').trim(); });
    return paras.filter(p => p.t);
  }

  /* ---------------- FILE ĐÁP ÁN: bảng "Mục | Đáp án | Điểm" theo từng mã đề ---------------- */
  async function readKey(file) {
    const z = await zipOf(file);
    const doc = await xmlOf(z, 'word/document.xml'); if (!doc) return null;
    const all = Array.from(doc.getElementsByTagName('*'));
    const plain = (el) => Array.from(el.getElementsByTagName('*')).filter(e => ln(e) === 'r').map(r => {
      const rPr = Array.from(r.children).find(c => ln(c) === 'rPr');
      const st = rPr && Array.from(rPr.children).some(c => (ln(c) === 'strike' || ln(c) === 'dstrike') && !/^(false|0)$/.test(c.getAttribute('w:val') || ''));
      if (st) return '';
      return Array.from(r.children).map(c => ln(c) === 't' ? c.textContent : ln(c) === 'tab' ? ' ' : '').join('');
    }).join('').replace(/\s+/g, ' ').trim();
    const codes = []; const keys = [];
    const text = plain(doc.documentElement);
    let m; const reC = /mã\s*đề\s*[:：]?\s*(\d{2,4})/gi; while ((m = reC.exec(text))) codes.push(m[1]);
    for (const tbl of all.filter(e => ln(e) === 'tbl')) {
      const rows = Array.from(tbl.children).filter(e => ln(e) === 'tr').map(tr => Array.from(tr.children).filter(e => ln(e) === 'tc').map(plain));
      const hi = rows.findIndex(r => r.some(c => /^đáp\s*án$/i.test(c)));
      if (hi < 0) continue;
      const head = rows[hi];
      const groups = []; head.forEach((c, i) => { if (/^đáp\s*án$/i.test(c)) groups.push({ sec: i - 1 >= 0 && /mục|phần|câu/i.test(head[i - 1]) ? i - 1 : -1, ans: i, pts: /điểm/i.test(head[i + 1] || '') ? i + 1 : -1 }); });
      groups.forEach(() => keys.push({}));
      const base = keys.length - groups.length;
      const lastSec = groups.map(() => '');
      rows.slice(hi + 1).forEach(r => {
        groups.forEach((g, k) => {
          let sec = g.sec >= 0 ? String(r[g.sec] || '').trim().toUpperCase() : '';
          if (!sec) sec = lastSec[k]; else lastSec[k] = sec;
          if (!ROMAN.includes(sec)) return;
          const a = String(r[g.ans] || '').trim(); const mm = a.match(/^\s*(\d{1,2})\s*[.):\-]?\s*(.*)$/);
          if (!mm || !mm[2].trim()) return;
          const pts = g.pts >= 0 ? parseFloat(String(r[g.pts] || '').replace(',', '.')) : NaN;
          (keys[base + k][sec] = keys[base + k][sec] || {})[+mm[1]] = { a: mm[2].trim(), pts: isNaN(pts) ? null : pts };
        });
      });
    }
    if (!keys.length || !keys.some(k => Object.keys(k).length)) return null;
    return { codes: codes.slice(0, keys.length), keys };
  }

  /* ---------------- ĐỀ: tách phần → câu hỏi ---------------- */
  function splitTest(paras) {
    let code = '', title = '', subject = '';
    const secs = []; let cur = null, started = false, ended = false;
    paras.forEach(p => {
      if (ended) return;
      const t = p.t;
      if (!started) {
        const c = t.match(RE_CODE); if (c) code = c[1];
        const sj = t.match(/tên\s*(?:mh|mđ|mh\/mđ|môn học|mô đun)[^:]*:\s*([^]+?)(?:lớp|$)/i); if (sj) subject = sj[1].trim();
        if (/đề\s*(kiểm tra|thi)/i.test(t) && !title) title = t.replace(/\s+/g, ' ').trim();
      }
      const sm = t.match(RE_SEC);
      if (sm || RE_WRITE.test(t)) { started = true; cur = { roman: sm ? sm[1] : 'W', write: !sm, head: p, body: [] }; secs.push(cur); return; }
      if (!started) return;
      if (RE_END.test(t)) { ended = true; return; }
      if (/^[_\s.…]+$/.test(t)) return;   // dòng kẻ để viết
      cur.body.push(p);
    });
    return { code, title, subject, secs };
  }

  const LET = 'ABCDEFGH';
  const trimRuns = (runs) => { const r = runs.map(x => Object.assign({}, x)); while (r.length && r[0].s != null && !r[0].s.trim()) r.shift(); if (r.length && r[0].s != null) r[0].s = r[0].s.replace(/^\s+/, ''); return r; };
  /** bỏ "1." / "1 " đầu dòng khỏi các run */
  function dropLead(runs, re) {
    const r = trimRuns(runs); let txt = '';
    for (let k = 0; k < r.length; k++) {
      if (r[k].img) break;
      const before = txt; txt += r[k].s;
      const m = txt.match(re);
      if (m) { const cut = m[0].length - before.length; r[k] = Object.assign({}, r[k], { s: r[k].s.slice(cut) }); return trimRuns(r.slice(k)); }
      if (txt.length > 8) break;
    }
    return r;
  }
  /** thay chỗ trống đầu tiên (____, _ _ _, ……) bằng [đáp án]; không có chỗ trống thì thêm vào cuối */
  function putBlank(runs, ans) {
    const re = /(?:_[\s\-–]?){3,}_?|_{2,}|…{2,}|\.{5,}/;
    const r = runs.map(x => Object.assign({}, x));
    for (let k = 0; k < r.length; k++) { if (r[k].s && re.test(r[k].s)) { r[k].s = r[k].s.replace(re, ' [' + ans + '] ').replace(/ {2,}/g, ' '); return r; } }
    // chỗ trống bị tách ra nhiều run
    const all = r.map(x => x.s || '').join(''); const m = all.match(re);
    if (m) { let pos = 0; const out = []; let done = false; r.forEach(x => { if (x.img) { out.push(x); return; } const s = x.s, a = pos, b = pos + s.length; pos = b; if (done || b <= m.index || a >= m.index + m[0].length) { out.push(x); return; } const pre = s.slice(0, Math.max(0, m.index - a)), post = s.slice(Math.max(0, m.index + m[0].length - a)); out.push(Object.assign({}, x, { s: pre + (a <= m.index ? ' [' + ans + '] ' : '') + post })); if (b >= m.index + m[0].length) done = true; }); return out; }
    return r.concat([{ s: ' → [' + ans + ']' }]);
  }
  /** đáp án → các cách viết chấp nhận (don't = do not …) */
  function alts(a) {
    let s = String(a).replace(/^\s*\d{1,2}\s*[.):\-]\s*/, '').replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim();
    const list = s.split(/\s*\/\s*/).filter(Boolean);
    const out = new Set();
    const EXP = [[/\bdon't\b/gi, 'do not'], [/\bdoesn't\b/gi, 'does not'], [/\bisn't\b/gi, 'is not'], [/\baren't\b/gi, 'are not'], [/\bthere's\b/gi, 'there is'], [/\bwhat's\b/gi, 'what is'], [/\bwhere's\b/gi, 'where is'], [/\bit's\b/gi, 'it is'], [/\bcan't\b/gi, 'cannot'], [/\bdidn't\b/gi, 'did not'], [/\bwon't\b/gi, 'will not'], [/\bI'm\b/g, 'I am']];
    list.forEach(x => { out.add(x); let y = x; EXP.forEach(([re, v]) => { y = y.replace(re, v); }); out.add(y); });
    return Array.from(out).filter(x => !/[\[\]]/.test(x));
  }
  const ansTxt = (a) => { const l = alts(a); return l.join(l.some(x => x.includes('/')) ? ' | ' : '/'); };

  /** Một đề (đã tách phần) + đáp án của nó → các đoạn theo mẫu soạn đề của phần mềm */
  function testParas(t, key, en, setNo) {
    const P = []; const T = (s, f) => P.push([Object.assign({ s }, f || {})]);
    let gN = 0, n = 0, unit = null, skill = '';
    const warn = [];
    if (setNo != null) T('ĐỀ ' + setNo, { b: 1 });
    t.secs.forEach(sec => {
      const kk = key ? (key[sec.roman] || {}) : {};
      const nums = Object.keys(kk).map(Number).sort((a, b) => a - b);
      if (sec.write) {
        if (en && skill !== 'W') { T('PHẦN III. VIẾT (WRITING)', { b: 1 }); skill = 'W'; }
        const marks = +(String(sec.head.t).match(/\((\d+(?:[.,]\d+)?)\s*(marks?|điểm)\)/i) || [])[1] || 0;
        const pts = marks && unit ? Math.round(marks * unit * 100) / 100 : 2;
        const body = [sec.head].concat(sec.body);
        P.push([{ s: 'Câu ' + (++n) + ' (' + pts + ' điểm): ', b: 1 }].concat(dropLead(body[0].runs, /^\s*(section|part|phần)\s*\d*\s*[–\-:.]?\s*/i)));
        body.slice(1).forEach(p => P.push(trimRuns(p.runs)));
        return;
      }
      if (en && skill !== 'R') { T('PHẦN II. ĐỌC (READING)', { b: 1 }); skill = 'R'; }
      if (!nums.length) { warn.push('Phần ' + sec.roman + ': không có đáp án trong file đáp án — bỏ qua phần này.'); return; }
      const itemOf = {}; const opt = []; const stem = [];
      sec.body.forEach(p => {
        const im = p.t.match(/^\s*(\d{1,2})\s*[.)]?\s*(?=\S)(?!\d)/); const om = p.t.match(/^\s*([a-h])\s*[.)]\s*(?=\S)/);
        if (im && kk[+im[1]] && !itemOf[+im[1]] && !/^\s*\d{1,2}\s*[:/]/.test(p.t)) itemOf[+im[1]] = p;
        else if (om && !p.box) opt.push({ l: om[1].toLowerCase(), p });
        else stem.push(p);
      });
      const letters = nums.every(k => /^[a-h]\.?$/i.test(kk[k].a.replace(/^\s*\d{1,2}\s*[.):\-]\s*/, '').trim()));
      const isMatch = letters && opt.length >= 2;
      if (!isMatch) opt.forEach(o => stem.push(o.p));
      // đoạn dùng chung: hướng dẫn + hộp từ + hình + hội thoại / đoạn văn
      P.push([{ s: 'Đoạn văn ' + (++gN) + ': ', b: 1 }].concat(dropLead(sec.head.runs, RE_SEC.source ? /^\s*(XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\s*[.)]\s*/ : /^/)));
      stem.sort((a, b) => sec.body.indexOf(a) - sec.body.indexOf(b)).forEach(p => P.push(trimRuns(p.runs)));
      nums.forEach(k => {
        const a = kk[k].a, pts = kk[k].pts; if (pts && !unit) unit = pts;
        const head = [{ s: 'Câu ' + (++n) + (pts ? ' (' + String(pts) + ' điểm)' : '') + ': ', b: 1 }];
        if (isMatch) {
          const it = itemOf[k]; const L = a.replace(/^\s*\d{1,2}\s*[.):\-]\s*/, '').trim().toLowerCase().replace('.', '');
          P.push(head.concat(it ? dropLead(it.runs, /^\s*\d{1,2}\s*[.)]?\s*/) : [{ s: 'Câu ' + k }]));
          opt.forEach((o, j) => P.push([{ s: LET[j] + ')', u: o.l === L ? 1 : 0, b: o.l === L ? 1 : 0 }, { s: ' ' }].concat(dropLead(o.p.runs, /^\s*[a-h]\s*[.)]\s*/i))));
          if (!opt.some(o => o.l === L)) warn.push('Phần ' + sec.roman + ' câu ' + k + ': đáp án "' + a + '" không khớp phương án nào.');
        } else if (itemOf[k]) {
          P.push(head.concat(putBlank(dropLead(itemOf[k].runs, /^\s*\d{1,2}\s*[.)]?\s*/), ansTxt(a))));
        } else {
          P.push(head.concat([{ s: 'Chỗ trống (' + k + '): ' }, { s: '[' + ansTxt(a) + ']' }]));
        }
      });
      T('[/ĐOẠN]');
    });
    return { P, warn, n };
  }

  /** Nhận diện: file đề theo mẫu trường / file đáp án dạng bảng */
  async function sniff(file) {
    try {
      const z = await zipOf(file); const d = await z.get('word/document.xml'); if (!d) return null;
      const x = typeof d === 'string' ? d : td.decode(d);
      const txt = x.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
      if (/Đáp\s*án/i.test(txt) && /mã\s*đề/i.test(txt) && /<w:tbl>/.test(x) && /(^|\n)\s*(Mục|Phần)\s*(\n|$)/i.test(txt)) return 'key';
      if (RE_CODE.test(txt) && (txt.match(/(^|\n)\s*(II|III|IV)\s*[.)]\s+\S/g) || []).length >= 2) return 'test';
    } catch (e) { /* bỏ qua */ }
    return null;
  }
  /** Tách danh sách file: đề theo mẫu, file đáp án, còn lại */
  async function pick(files) {
    const tests = [], keys = [], rest = [];
    for (const f of files) {
      if (!/\.docx$/i.test(f.name)) { rest.push(f); continue; }
      const k = await sniff(f);
      if (k === 'test') tests.push(f); else if (k === 'key') keys.push(f); else rest.push(f);
    }
    return { tests, keys, rest };
  }
  /** Đề + đáp án → { bank, warnings } (một ngân hàng nhiều đề) */
  async function build(tests, keyFiles, en) {
    const warn = [];
    const kd = { codes: [], keys: [] };
    for (const f of keyFiles) { const r = await readKey(f); if (r) { kd.codes.push.apply(kd.codes, r.codes.concat(Array(Math.max(0, r.keys.length - r.codes.length)).fill(''))); kd.keys.push.apply(kd.keys, r.keys); } else warn.push(f.name + ': không đọc được bảng đáp án (cần bảng có cột "Mục | Đáp án | Điểm").'); }
    const parsed = [];
    for (const f of tests) { const t = splitTest(await readParas(f)); t.file = f.name; parsed.push(t); }
    parsed.sort((a, b) => (+a.code || 0) - (+b.code || 0));
    const used = new Set();
    const keyFor = (t, i) => {
      let k = kd.codes.indexOf(t.code);
      if (k < 0 && t.code) k = kd.codes.findIndex((c, j) => !used.has(j) && c && c.slice(-2) === t.code.slice(-2));
      if (k < 0) k = kd.keys.findIndex((_, j) => !used.has(j));
      if (k < 0) return null; used.add(k);
      if (kd.codes[k] && kd.codes[k] !== t.code) warn.push('Mã đề ' + (t.code || t.file) + ' dùng cột đáp án "Mã đề ' + kd.codes[k] + '" — thầy/cô kiểm tra lại.');
      return kd.keys[k];
    };
    const P = []; let total = 0;
    const multi = parsed.length > 1;
    P.push([{ s: 'TRƯỜNG CAO ĐẲNG DẦU KHÍ', b: 1 }]);
    parsed.forEach((t, i) => {
      const key = keyFor(t, i);
      if (!key) warn.push((t.code ? 'Mã đề ' + t.code : t.file) + ': chưa có đáp án — thêm file đáp án (Word .docx) rồi nạp lại.');
      const r = testParas(t, key, en, multi ? (+t.code || i + 1) : null);
      r.warn.forEach(w => warn.push((t.code ? 'Mã đề ' + t.code + ' — ' : '') + w));
      P.push.apply(P, r.P); total += r.n;
    });
    const blob = await QuizExport._parasDocx(P);
    const first = parsed[0] || {};
    const name = (first.title || 'Đề kiểm tra').replace(/\s+/g, ' ').slice(0, 60) + (first.subject ? ' – ' + first.subject : '') + (multi ? ' (' + parsed.length + ' mã đề: ' + parsed.map(t => t.code || '?').join(', ') + ')' : first.code ? ' (mã ' + first.code + ')' : '');
    const res = await QuizDocx.parseDocx(await blob.arrayBuffer(), name + '.docx', { english: en });
    return { name, questions: res.questions, groups: res.groups || [], warnings: warn.concat(res.warnings || []), blob, codes: parsed.map(t => t.code) };
  }
  window.QuizSecTest = { pick, build, readKey, readParas, splitTest, sniff };
})();
