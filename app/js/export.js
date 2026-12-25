/* export.js — v3.9 — XUẤT NGÂN HÀNG CÂU HỎI ra file Word (.docx) theo đúng MẪU SOẠN ĐỀ của phần mềm (nạp lại được).
 * Giữ: chữ đậm / nghiêng / gạch chân, chỉ số trên / dưới, ảnh trong câu hỏi; đáp án đúng gạch chân nhãn A) B)…; điền khuyết [đáp án];
 * tự luận "Đáp án:"; nhiều đề "ĐỀ 1", "ĐỀ 2"; đề Tiếng Anh: PHẦN NGHE / ĐỌC / VIẾT / NÓI, "Đoạn văn k:", [AUDIO: tên file].
 * Nhiều ngân hàng → một file .zip gồm các file Word. Phần mềm: Lê Duy Nam — GV Trường CĐ Dầu khí */
(function () {
  'use strict';
  const LET = 'ABCDEFGH';
  const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const safeName = s => String(s || 'Ngan_hang').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Ngan_hang';

  /* ---------- HTML câu hỏi → các đoạn (mỗi đoạn là dãy run chữ / ảnh) ---------- */
  function b64ToBytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function imgSize(src) { return new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth || 200, im.naturalHeight || 150]); im.onerror = () => res([200, 150]); im.src = src; }); }
  async function htmlParas(html, blanks) {
    const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    const paras = [[]]; const jobs = [];
    const cur = () => paras[paras.length - 1];
    const brk = () => { if (cur().length) paras.push([]); };
    function walk(n, f) {
      if (n.nodeType === 3) { const t = n.nodeValue.replace(/\s+/g, ' '); if (t) cur().push(Object.assign({ s: t }, f)); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName.toLowerCase(), cls = n.getAttribute('class') || '';
      if (tag === 'br') { paras.push([]); return; }
      if (tag === 'img') {
        const src = n.getAttribute('src') || ''; const m = src.match(/^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i);
        if (m) { const run = { img: b64ToBytes(m[2]), ext: m[1].toLowerCase().replace('jpeg', 'jpg'), w: +n.getAttribute('width') || 0, h: +n.getAttribute('height') || 0 }; cur().push(run); if (!run.w || !run.h) jobs.push(imgSize(src).then(([w, h]) => { if (!run.w) run.w = w; if (!run.h) run.h = h; })); }
        else cur().push({ s: '[hình]' });
        return;
      }
      if (/\bblank\b/.test(cls) && n.dataset && n.dataset.b != null && blanks) { const k = +n.dataset.b; const alt = blanks[k] || []; cur().push(Object.assign({ s: '[' + alt.join(alt.some(x => x.indexOf('/') >= 0) ? ' | ' : '/') + ']' }, f)); return; }
      if (/\bomath\b/.test(cls)) { cur().push(Object.assign({ s: n.textContent.replace(/\s+/g, ' ') }, f)); return; }
      const block = /^(p|div|li|tr|h\d|ul|ol|table)$/.test(tag);
      if (block) brk();
      const g = Object.assign({}, f);
      if (tag === 'b' || tag === 'strong') g.b = 1; if (tag === 'i' || tag === 'em') g.i = 1; if (tag === 'u') g.u = 1;
      if (tag === 'sup') g.sup = 1; if (tag === 'sub') g.sub = 1;
      if (tag === 'td' || tag === 'th') { if (cur().length) cur().push({ s: '\t' }); }
      n.childNodes.forEach(c => walk(c, g));
      if (block) brk();
    }
    doc.body.firstChild.childNodes.forEach(c => walk(c, {}));
    await Promise.all(jobs);
    const out = paras.map(p => { // bỏ khoảng trắng đầu / cuối đoạn
      while (p.length && p[0].s != null && !p[0].s.trim()) p.shift();
      while (p.length && p[p.length - 1].s != null && !p[p.length - 1].s.trim()) p.pop();
      if (p.length && p[0].s != null) p[0] = Object.assign({}, p[0], { s: p[0].s.replace(/^\s+/, '') });
      if (p.length && p[p.length - 1].s != null) p[p.length - 1] = Object.assign({}, p[p.length - 1], { s: p[p.length - 1].s.replace(/\s+$/, '') });
      return p;
    }).filter(p => p.length);
    return out.length ? out : [[]];
  }

  /* ---------- ngân hàng → các đoạn Word ---------- */
  const SKH = { L: 'PHẦN I. NGHE (LISTENING)', R: 'PHẦN II. ĐỌC (READING)', W: 'PHẦN III. VIẾT (WRITING)', S: 'PHẦN IV. NÓI (SPEAKING)' };
  async function bankParas(b, en) {
    const P = []; const T = (s, f) => P.push([Object.assign({ s }, f || {})]);
    T('TRƯỜNG CAO ĐẲNG DẦU KHÍ', { b: 1 }); T(String(b.name || 'NGÂN HÀNG CÂU HỎI').toUpperCase(), { b: 1 });
    T('(Xuất từ phần mềm Trộn đề thi Online ngày ' + new Date().toLocaleDateString('vi-VN') + ' — đáp án đúng: nhãn gạch chân; điền khuyết: đáp án trong [ ]; tự luận: dòng “Đáp án:”. Nạp lại file này vào phần mềm được ngay.)', { i: 1 });
    P.push([]);
    let sk = null, set = null, grp = null, gN = 0, n = 0;
    const qs = b.questions.filter(q => !q.disabled || true);
    for (const q of qs) {
      if (en && q.skill && q.skill !== sk) { if (grp != null) { T('[/ĐOẠN]'); grp = null; } T(SKH[q.skill] || 'PHẦN', { b: 1 }); sk = q.skill; }
      if (q.set != null && q.set !== set) { if (grp != null) { T('[/ĐOẠN]'); grp = null; } P.push([]); T('ĐỀ ' + q.set, { b: 1 }); set = q.set; }
      if (q.g !== grp) {
        if (grp != null) T('[/ĐOẠN]');
        grp = q.g == null ? null : q.g;
        if (grp != null) {
          const gr = (b.groups || [])[grp] || {};
          const title = String(gr.title || '').replace(/^(đoạn văn|hội thoại|bài nghe|bài đọc|passage|conversation)\s*\d*\s*[:.]?\s*/i, '');
          const head = (/^(hội thoại|conversation)/i.test(gr.title || '') ? 'Hội thoại ' : /^bài nghe/i.test(gr.title || '') ? 'Bài nghe ' : 'Đoạn văn ') + (++gN) + ': ' + (gr.audio ? '[AUDIO: ' + gr.audio + '] ' : '') + (title ? title + ' ' : '');
          const gp = await htmlParas(gr.stem || '');
          // dòng đầu của đoạn viết liền sau "Đoạn văn k:" (vd "Questions 4-5 refer to…") để không thành đoạn mới
          P.push([{ s: head, b: 1 }].concat(gp[0] || []));
          gp.slice(1).forEach(p => { if (p.length) P.push(p); });
        }
      }
      const pts = q.pts != null && q.pts !== '' ? +q.pts : null;
      const head = 'Câu ' + (++n) + (q.type === 'speak' ? ' (' + (pts || 1) + ' điểm, ' + (q.rec || 60) + ' giây)' : pts || q.type === 'essay' ? ' (' + (pts || 1) + ' điểm)' : '') + ': ';
      const sp = await htmlParas(q.stem, q.type === 'fill' ? q.blanks : null);
      const qa = q.audio && (q.g == null || ((b.groups || [])[q.g] || {}).audio !== q.audio) ? [{ s: '[AUDIO: ' + q.audio + '] ' }] : [];
      sp[0] = [{ s: head, b: 1 }].concat(qa, sp[0]); sp.forEach(p => P.push(p));
      if (q.type === 'mc') {
        for (let k = 0; k < q.options.length; k++) {
          const op = await htmlParas(q.options[k]); const ok = (q.correct || []).includes(k);
          op[0] = [{ s: LET[k] + ')', u: ok ? 1 : 0, b: ok ? 1 : 0 }, { s: ' ' }].concat(op[0]); op.forEach(p => P.push(p));
        }
      } else if ((q.type === 'essay' || q.type === 'speak') && String(q.answer || '').replace(/<[^>]+>/g, '').trim()) {
        const ap = await htmlParas(q.answer); ap[0] = [{ s: 'Đáp án: ', b: 1 }].concat(ap[0]); ap.forEach(p => P.push(p));
      }
    }
    if (grp != null) T('[/ĐOẠN]');
    P.push([]); T('--- HẾT ---');
    return P;
  }

  /* ---------- các đoạn → file .docx (Times New Roman 13, ảnh nhúng) ---------- */
  async function parasDocx(P) {
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006/relationships', F = 'Times New Roman';
    const media = []; let pid = 0;
    const MAXW = 6.0 * 914400; // 6 inch
    const runXml = (r) => {
      if (r.img) {
        const id = 'rIdImg' + (media.length + 1), name = 'image' + (media.length + 1) + '.' + r.ext; media.push({ id, name, data: r.img });
        let cx = Math.round((r.w || 200) * 9525), cy = Math.round((r.h || 150) * 9525); if (cx > MAXW) { cy = Math.round(cy * MAXW / cx); cx = MAXW; }
        pid++;
        return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + pid + '" name="Hinh ' + pid + '"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="' + pid + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
      }
      if (r.s === '' || r.s == null) return '';
      const pr = (r.b ? '<w:b/>' : '') + (r.i ? '<w:i/>' : '') + (r.u ? '<w:u w:val="single"/>' : '') + (r.sup ? '<w:vertAlign w:val="superscript"/>' : r.sub ? '<w:vertAlign w:val="subscript"/>' : '');
      return String(r.s).split('\t').map((t, k) => (k ? '<w:r><w:tab/></w:r>' : '') + (t ? '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xe(t) + '</w:t></w:r>' : '')).join('');
    };
    const body = P.map(p => '<w:p>' + p.map(runXml).join('') + '</w:p>').join('');
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:document xmlns:w="' + W + '" xmlns:r="' + R + '" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>';
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:styles xmlns:w="' + W + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + F + '" w:hAnsi="' + F + '" w:cs="' + F + '" w:eastAsia="' + F + '"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="40" w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';
    const exts = Array.from(new Set(media.map(m => m.name.split('.').pop())));
    const mimeOf = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp' };
    const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + exts.map(e => '<Default Extension="' + e + '" ContentType="' + (mimeOf[e] || 'image/png') + '"/>').join('') + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="' + PR + '"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const drels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="' + PR + '"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' + media.map(m => '<Relationship Id="' + m.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + m.name + '"/>').join('') + '</Relationships>';
    const files = [{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'word/document.xml', data: doc }, { name: 'word/_rels/document.xml.rels', data: drels }, { name: 'word/styles.xml', data: styles }].concat(media.map(m => ({ name: 'word/media/' + m.name, data: m.data })));
    return QuizConvert.zipWrite(files, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  async function bankDocx(b, en) { return parasDocx(await bankParas(b, en)); }
  /** Xuất các ngân hàng: 1 ngân hàng → .docx; nhiều → .zip các file Word. Trả về { blob, name, skipped } */
  async function exportBanks(list, en, onProg) {
    const ok = list.filter(b => !b.book), skipped = list.filter(b => b.book).map(b => b.name);
    if (!ok.length) return { blob: null, name: '', skipped };
    if (ok.length === 1) { onProg && onProg(1, 1); return { blob: await bankDocx(ok[0], en), name: safeName(ok[0].name) + '.docx', skipped }; }
    const files = [], used = {};
    for (let i = 0; i < ok.length; i++) {
      onProg && onProg(i + 1, ok.length);
      let nm = safeName(ok[i].name); if (used[nm]) nm += ' (' + (++used[nm]) + ')'; else used[nm] = 1;
      files.push({ name: nm + '.docx', data: new Uint8Array(await (await bankDocx(ok[i], en)).arrayBuffer()) });
    }
    return { blob: await QuizConvert.zipWrite(files, 'application/zip'), name: 'Ngan_hang_cau_hoi_' + new Date().toISOString().slice(0, 10) + '.zip', skipped };
  }
  window.QuizExport = { bankDocx, exportBanks, htmlParas, _parasDocx: parasDocx };
})();
