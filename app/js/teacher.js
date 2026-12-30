/* teacher.js — Trang giáo viên. Phần mềm: Lê Duy Nam — GV Trường CĐ Dầu khí */
(function () {
  'use strict';
  const { $, $$, esc, LS, IDB, api, toast, fmtTime, fmtDur, buildXlsx, download, linkParamForApi } = QA;
  const L = 'ABCDEFGH';
  // Trang "Đề Tiếng Anh" dùng chung mã này với QUIZ_MODE = 'en' (ngân hàng & cấu hình lưu riêng)
  const EN = window.QUIZ_MODE === 'en';
  const K = { draft: EN ? 'draftEN' : 'draft', banks: EN ? 'banksEN' : 'banks', tab: EN ? 'tabEN' : 'tab' };
  const SKN = { L: 'Nghe', R: 'Đọc', W: 'Viết', S: 'Nói' };
  const TYPEN = { mc: 'Trắc nghiệm', fill: 'Điền khuyết', essay: 'Tự luận', speak: 'Nói (ghi âm)' };
  $('#authorBox').innerHTML = QA.AUTHOR_HTML;

  /* ------------------------------- tabs ------------------------------- */
  function showTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === name));
    $$('.section').forEach(s => s.classList.toggle('on', s.id === 'sec-' + name));
    if (name === 'build') renderGroups();
    if (name === 'results') loadExams();
    if (name === 'ai' && window.QuizAI) QuizAI.onShow();
    LS.set(K.tab, name);
  }
  $$('.tab').forEach(t => t.onclick = () => showTab(t.dataset.tab));

  /* ------------------------------ settings ------------------------------ */
  const conf = () => ({ api: LS.get('apiUrl', '') || window.QUIZ_API || '', key: LS.get('teacherKey', '') });
  $('#c_api').value = conf().api; $('#c_key').value = conf().key;
  $('#btnConn').onclick = async () => {
    LS.set('apiUrl', $('#c_api').value.trim()); LS.set('teacherKey', $('#c_key').value);
    $('#connMsg').innerHTML = '<span class="muted">Đang kiểm tra…</span>';
    try {
      const r = await api(conf().api, { action: 'ping', key: conf().key });
      const sv = String(r.version || ''), wv = String(QuizCore.version || '');
      const old = sv && wv && sv.split('.').map(Number).reduce((a, x, i) => a || ((x || 0) !== (+wv.split('.')[i] || 0) ? ((x || 0) < (+wv.split('.')[i] || 0) ? -1 : 1) : 0), 0) < 0;
      $('#connMsg').innerHTML = (r.teacher ? '<span class="pill ok">Kết nối tốt — mật khẩu đúng</span>' : '<span class="pill bad">Kết nối được nhưng SAI mật khẩu</span>') + ' <span class="pill">Máy chủ bản ' + esc(sv || '?') + '</span>' +
        (old ? '<div class="msg warn" style="margin-top:8px">Máy chủ (Code.gs) đang là bản <b>' + esc(sv) + '</b>, phần mềm là bản <b>' + esc(wv) + '</b>. Hãy dán mã Code.gs mới (xem <a href="huong-dan.html">Hướng dẫn</a>) → Triển khai → Quản lý → ✎ → <b>Phiên bản mới</b>, nếu không một số tính năng mới sẽ không chạy.</div>' : '');
    } catch (e) { $('#connMsg').innerHTML = '<span class="pill bad">' + esc(e.message) + '</span>'; }
  };
  function needConn() {
    if (!conf().api || !conf().key) { toast('Hãy vào “Cài đặt máy chủ” nhập địa chỉ Web App và mật khẩu trước', 'bad'); showTab('setup'); return false; }
    return true;
  }

  /* ------------------------------- banks ------------------------------- */
  let banks = [];
  async function loadBanks() { banks = (await IDB.get(K.banks)) || LS.get(K.banks, []) || []; renderBanks(); }
  async function saveBanks() { const ok = await IDB.set(K.banks, banks); if (!ok) LS.set(K.banks, banks); renderBanks(); }
  /** Các file nghe đề cần (tên file ghi trong [AUDIO: …]) */
  function audioNeeds(b) {
    const m = new Map();
    const add = (ref, where) => { if (!ref || /^https?:/i.test(ref)) return; if (!m.has(ref)) m.set(ref, []); m.get(ref).push(where); };
    (b.groups || []).forEach((g, gi) => add(g && g.audio, (g && g.title) || ('Đoạn ' + (gi + 1))));
    b.questions.forEach((q, i) => add(q.audio, 'Câu ' + (i + 1)));
    if (b.book && window.QuizBook) QuizBook.audioNeeds(b, add);
    return m;
  }
  const hasAud = (b, name) => !!(b.audio && b.audio[name] && (b.audio[name].id || b.audio[name].link));
  function bankStats(b) {
    const mc = b.questions.filter(q => q.type === 'mc').length, fi = b.questions.filter(q => q.type === 'fill').length, es = b.questions.length - mc - fi;
    const usable = b.questions.filter(q => QuizCore.usable(q)).length;
    const sk = { L: 0, R: 0, W: 0, S: 0, none: 0 };
    b.questions.forEach(q => { if (!q.disabled && QuizCore.usable(q)) sk[q.skill || 'none']++; });
    const needs = audioNeeds(b); let have = 0; needs.forEach((_, k) => { if (hasAud(b, k)) have++; });
    const warn = b.questions.filter(q => q.warn && !q.disabled && !(/file nghe/.test(q.warn) && (hasAud(b, q.audio) || (q.g != null && b.groups && b.groups[q.g] && hasAud(b, b.groups[q.g].audio))))).length;
    return { mc, fi, es, usable, warn, sk, audNeed: needs.size, audHave: have };
  }
  /* v3.9: file có nhiều đề ("Đề 1: Câu 1…", "Đề 2: …") → trộn đề tự luận */
  function setInfo(b) {
    if (!b || b.book || !b.questions) return null;
    const ids = new Set(), byS = {};
    b.questions.forEach(q => { if (q.set != null) { ids.add(q.set); byS[q.set] = (byS[q.set] || 0) + 1; } });
    if (ids.size < 2) return null;
    const sizes = Object.values(byS);
    return { n: ids.size, min: Math.min.apply(null, sizes), max: Math.max.apply(null, sizes) };
  }
  const newGroup = (b, extra) => Object.assign({ bankId: b.id, pick: setInfo(b) ? 'set' : 'random', count: '', range: '', list: '', sec: '', pts: '', shuffleOpts: true }, extra || {});
  /* v3.9: XUẤT NGÂN HÀNG ra Word (một ngân hàng → .docx; nhiều → .zip) */
  async function exportBanks(list, btn) {
    if (!list.length || !window.QuizExport) return;
    const t0 = btn.textContent; btn.disabled = true;
    try {
      const r = await QuizExport.exportBanks(list, EN, (k, n) => { btn.textContent = 'Đang xuất ' + k + '/' + n + '…'; });
      if (r.blob) { QA.download(r.blob, r.name); toast('Đã xuất ' + (list.length - r.skipped.length) + ' ngân hàng → ' + r.name, 'ok'); }
      if (r.skipped.length) toast('Không xuất được đề TOEIC nguyên bộ (sách đề dạng ảnh trang): ' + r.skipped.join(', '), 'warn');
    } catch (e) { toast('Chưa xuất được: ' + e.message, 'bad'); }
    btn.disabled = false; btn.textContent = t0;
  }
  /* v3.4: chọn nhiều ngân hàng (bấm, Ctrl / ⌘ + bấm, Shift + bấm, ô chọn) → xóa đã chọn / xóa tất cả */
  const bankSel = new Set(); let bankAnchor = null;
  function renderBanks() {
    const el = $('#bankList');
    for (const id of Array.from(bankSel)) if (!banks.some(b => b.id === id)) bankSel.delete(id);
    if (!banks.length) { el.innerHTML = '<div class="msg info">Chưa có ngân hàng nào. Nạp file .docx, PDF hoặc file nén .zip / .rar ở trên.</div>'; $('#bankTotal').textContent = ''; return; }
    let total = 0;
    const nSel = bankSel.size;
    const tools = '<div class="banktools"><label class="check"><input type="checkbox" id="bkSelAll"' + (nSel && nSel === banks.length ? ' checked' : '') + '> Chọn tất cả</label>' +
      '<span class="muted" id="bkSelN">' + (nSel ? 'Đã chọn <b>' + nSel + '</b>/' + banks.length : '') + '</span><span class="spacer"></span>' +
      '<button class="btn sm" id="bkExpSel"' + (nSel ? '' : ' disabled') + ' title="Xuất các ngân hàng đã chọn ra file Word theo mẫu soạn đề (nạp lại được)">⬇ Xuất Word đã chọn' + (nSel ? ' (' + nSel + ')' : '') + '</button>' +
      '<button class="btn sm" id="bkExpAll" title="Xuất tất cả ngân hàng: mỗi ngân hàng một file Word, gộp trong file .zip">⬇ Xuất tất cả (' + banks.length + ')</button>' +
      '<button class="btn sm danger" id="bkDelSel"' + (nSel ? '' : ' disabled') + '>Xóa đã chọn' + (nSel ? ' (' + nSel + ')' : '') + '</button>' +
      '<button class="btn sm" id="bkDelAll" style="color:var(--bad);border-color:var(--bad)">Xóa tất cả (' + banks.length + ')</button>' +
      '<div class="hint" style="flex-basis:100%;margin:0">Bấm vào dòng để chọn; giữ <b>Ctrl</b> (Mac: <b>⌘</b>) để chọn thêm từng ngân hàng, giữ <b>Shift</b> để chọn liên tiếp; phím <b>Delete</b> xóa các ngân hàng đã chọn. Đề đã lưu và link đã gửi học sinh <b>không bị ảnh hưởng</b>.</div></div>';
    el.innerHTML = tools + banks.map((b, i) => {
      const s = bankStats(b); total += s.usable;
      const bookPill = b.book ? '<span class="pill accent">Đề nguyên bộ · ' + b.book.pages.length + ' trang</span>' : '';
      return '<div class="bank' + (bankSel.has(b.id) ? ' sel' : '') + '" data-row="' + i + '"><label class="bsel" title="Chọn"><input type="checkbox" data-sel="' + i + '"' + (bankSel.has(b.id) ? ' checked' : '') + '></label><div class="nm"><input type="text" data-rename="' + i + '" value="' + esc(b.name) + '"><div class="hint">' + esc(b.file || '') + ' · ' + fmtTime(b.addedAt) + '</div></div>' +
        bookPill + (EN ? ['L', 'R', 'W', 'S'].filter(k => s.sk[k]).map(k => '<span class="pill">' + SKN[k] + ' ' + s.sk[k] + '</span>').join('') + (s.sk.none ? '<span class="pill">Chưa rõ kỹ năng ' + s.sk.none + '</span>' : '') +
          (s.audNeed ? '<span class="pill ' + (s.audHave < s.audNeed ? 'bad' : 'ok') + '">File nghe ' + s.audHave + '/' + s.audNeed + '</span>' : '')
        : '<span class="pill">' + s.mc + ' trắc nghiệm</span>' + (s.fi ? '<span class="pill">' + s.fi + ' điền khuyết</span>' : '') + (s.es ? '<span class="pill">' + s.es + ' tự luận</span>' : '')) +
        (s.warn ? '<span class="pill warn">' + s.warn + ' câu cần kiểm tra</span>' : '<span class="pill ok">Hợp lệ</span>') +
        (setInfo(b) ? '<span class="pill accent" title="File có nhiều đề — ở tab 2 chọn Bốc 1 đề nguyên hoặc Ghép đề">' + setInfo(b).n + ' đề</span>' : '') +
        (b.aiGen ? '<span class="pill accent">🤖 AI soạn</span>' : b.questions.some(q => q.aiKey) ? '<span class="pill">🤖 có đáp án AI</span>' : '') +
        (window.QuizAI && QuizAI.needKey(b).length ? '<button class="btn sm primary aibtn" data-aikey="' + i + '" title="Google Gemini chọn đáp án cho câu trắc nghiệm chưa có đáp án, viết đáp án gợi ý cho câu tự luận">🤖 Tạo đáp án (' + QuizAI.needKey(b).length + ')</button>' : '') +
        '<button class="btn sm" data-view="' + i + '">Xem / sửa</button><button class="btn sm danger" data-del="' + i + '">Xóa</button></div>';
    }).join('');
    $('#bankTotal').textContent = banks.length + ' ngân hàng · ' + total + ' câu dùng được';
    const allBox = $('#bkSelAll'); if (allBox) allBox.indeterminate = nSel > 0 && nSel < banks.length;
    $$('[data-rename]', el).forEach(inp => inp.onchange = () => { banks[+inp.dataset.rename].name = inp.value.trim() || 'Ngân hàng'; saveBanks(); });
    $$('[data-view]', el).forEach(b => b.onclick = () => viewBank(+b.dataset.view));
    $$('[data-del]', el).forEach(b => b.onclick = () => deleteBanks([banks[+b.dataset.del].id]));
    $$('[data-aikey]', el).forEach(b => b.onclick = (e) => { e.stopPropagation(); aiKeyFor(banks[+b.dataset.aikey], b); });
    $$('[data-sel]', el).forEach(cb => cb.onclick = (e) => { e.stopPropagation(); pickBank(+cb.dataset.sel, e.shiftKey ? 'range' : 'toggle'); });
    $$('.bank[data-row]', el).forEach(row => {
      row.addEventListener('mousedown', (e) => { if (e.shiftKey && !e.target.closest('input,button,select,textarea')) e.preventDefault(); });   // không bôi đen chữ khi Shift + bấm
      row.onclick = (e) => {
        if (e.target.closest('input,button,select,textarea,a,label')) return;
        const i = +row.dataset.row;
        pickBank(i, e.shiftKey ? (e.ctrlKey || e.metaKey ? 'addrange' : 'range') : (e.ctrlKey || e.metaKey ? 'toggle' : 'only'));
      };
    });
    if (allBox) allBox.onchange = () => { if (allBox.checked) banks.forEach(b => bankSel.add(b.id)); else bankSel.clear(); renderBanks(); };
    $('#bkDelSel').onclick = () => deleteBanks(Array.from(bankSel));
    $('#bkExpSel').onclick = (e) => exportBanks(banks.filter(b => bankSel.has(b.id)), e.target);
    $('#bkExpAll').onclick = (e) => exportBanks(banks.slice(), e.target);
    $('#bkDelAll').onclick = () => deleteBanks(banks.map(b => b.id), true);
  }
  function pickBank(i, mode) {
    const id = banks[i].id;
    if (mode === 'range' || mode === 'addrange') {
      const a = bankAnchor == null ? i : Math.min(Math.max(bankAnchor, 0), banks.length - 1);
      if (mode === 'range') bankSel.clear();
      for (let k = Math.min(a, i); k <= Math.max(a, i); k++) bankSel.add(banks[k].id);
    } else if (mode === 'toggle') { if (bankSel.has(id)) bankSel.delete(id); else bankSel.add(id); bankAnchor = i; }
    else { const only = bankSel.size === 1 && bankSel.has(id); bankSel.clear(); if (!only) bankSel.add(id); bankAnchor = i; }
    renderBanks();
  }
  async function deleteBanks(ids, all) {
    ids = ids.filter(id => banks.some(b => b.id === id));
    if (!ids.length) return toast('Chưa chọn ngân hàng nào', 'warn');
    const names = banks.filter(b => ids.includes(b.id)).map(b => '• ' + b.name);
    const msg = (all ? 'XÓA TẤT CẢ ' + ids.length + ' ngân hàng câu hỏi?' : ids.length === 1 ? 'Xóa ngân hàng "' + names[0].slice(2) + '"?' : 'Xóa ' + ids.length + ' ngân hàng đã chọn?') +
      (ids.length > 1 ? '\n\n' + names.slice(0, 8).join('\n') + (names.length > 8 ? '\n• … và ' + (names.length - 8) + ' ngân hàng khác' : '') : '') +
      '\n\nĐề đã lưu và link đã gửi học sinh vẫn dùng bình thường (đề lưu riêng trên máy chủ).';
    if (!confirm(msg)) return;
    banks = banks.filter(b => !ids.includes(b.id));
    ids.forEach(id => bankSel.delete(id)); bankAnchor = null;
    await saveBanks();
    try { renderGroups(); } catch (e) { /* tab Tạo đề chưa mở */ }
    toast('Đã xóa ' + ids.length + ' ngân hàng', 'ok');
  }
  document.addEventListener('keydown', (e) => {
    const sec = $('#sec-banks'); if (!sec || !sec.classList.contains('on') || $('#modal.on')) return;
    const t = e.target; if (t && t.closest && t.closest('input,textarea,select,[contenteditable="true"]')) return;
    if ((e.key === 'Delete' || (e.key === 'Backspace' && (e.metaKey || e.ctrlKey))) && bankSel.size) { e.preventDefault(); deleteBanks(Array.from(bankSel)); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A') && banks.length) { e.preventDefault(); banks.forEach(b => bankSel.add(b.id)); renderBanks(); }
    else if (e.key === 'Escape' && bankSel.size) { bankSel.clear(); renderBanks(); }
  });
  /* v3.6: 🤖 Google Gemini làm đáp án cho câu chưa có đáp án */
  async function aiKeyFor(b, btn) {
    if (!window.QuizAI) return;
    if (!QuizAI.hasKey()) { toast('Chưa có mã Google Gemini (miễn phí) — thêm mã ở tab 🤖 AI soạn đề → ⚙️ Mã AI', 'warn'); QuizAI.openKey(); return; }
    const t0 = btn ? btn.textContent : ''; if (btn) btn.disabled = true;
    try {
      const r = await QuizAI.keyBankBg(b, (d, n) => { const x = $('[data-aikey="' + banks.indexOf(b) + '"]'); if (x) { x.disabled = true; x.textContent = '🤖 Đang tạo… ' + d + '/' + n; } });
      renderBanks();
      toast('Gemini đã làm đáp án: ' + r.mc + ' câu trắc nghiệm' + (r.es ? ', ' + r.es + ' câu tự luận' : '') + ' — bấm “Xem / sửa” kiểm tra lại', 'ok');
    } catch (e) { if (btn) { btn.disabled = false; btn.textContent = t0; } toast('Chưa tạo được đáp án: ' + (e.message === 'NOKEY' ? 'chưa có mã Gemini' : e.message), 'bad'); }
  }
  /** Sau khi nạp: đề chưa có đáp án → tự nhờ AI làm đáp án (nếu đã có mã Gemini) */
  async function autoKey(list, msg) {
    if (!window.QuizAI) return;
    const todo = list.filter(b => QuizAI.needKey(b).length);
    if (!todo.length) return;
    if (!QuizAI.hasKey()) {
      msg.innerHTML += '<div class="msg info">🤖 ' + todo.map(b => esc(b.name)).join(', ') + ': có câu chưa có đáp án. Thêm <b>mã Google Gemini</b> (miễn phí, tab <b>🤖 AI soạn đề</b> → ⚙️ Mã AI) rồi bấm nút <b>🤖 Tạo đáp án</b> ở ngân hàng — AI sẽ tự làm đáp án; hoặc tự đánh đáp án ở “Xem / sửa”.</div>';
      return;
    }
    for (const b of todo) {
      const n = QuizAI.needKey(b).length;
      const box = document.createElement('div'); box.className = 'msg info'; box.innerHTML = '🤖 ' + esc(b.name) + ': ' + n + ' câu chưa có đáp án — Google Gemini đang làm đáp án… <b data-p>0/' + n + '</b>';
      msg.appendChild(box);
      try {
        const r = await QuizAI.keyBankBg(b, (d, m) => { const p = box.querySelector('[data-p]'); if (p) p.textContent = d + '/' + m; });
        box.className = 'msg ok'; box.innerHTML = '🤖 ' + esc(b.name) + ': Gemini đã làm đáp án cho ' + [r.mc ? '<b>' + r.mc + ' câu trắc nghiệm</b>' : '', r.es ? '<b>' + r.es + ' câu tự luận</b> (đáp án gợi ý theo ý, kèm điểm)' : ''].filter(Boolean).join(' và ') + (r.mc + r.es < n ? '; còn ' + (n - r.mc - r.es) + ' câu AI chưa chắc (câu có hình…) — thầy/cô tự đánh' : '') + '. Câu có đáp án AI được đánh dấu 🤖 — bấm “Xem / sửa” kiểm tra lại.';
      } catch (e) { box.className = 'msg warn'; box.innerHTML = '🤖 ' + esc(b.name) + ': chưa tạo được đáp án bằng AI — ' + esc(e.message === 'NOKEY' ? 'chưa có mã Gemini' : e.message) + '. Bấm nút <b>🤖 Tạo đáp án</b> ở ngân hàng để thử lại.'; }
      await saveBanks();
    }
  }
  async function handleFiles(files, keepMsg) {
    const msg = $('#parseMsg'); if (!keepMsg) msg.innerHTML = '';
    // v3.3: file nén .zip / .rar chứa cả bộ câu hỏi → giải nén ngay trên máy, mỗi file Word / PDF bên trong = 1 ngân hàng
    const arch = Array.from(files).filter(f => /\.(zip|rar)$/i.test(f.name));
    if (arch.length) {
      const rest = Array.from(files).filter(f => !/\.(zip|rar)$/i.test(f.name)), inner = [], book = [];
      for (const z of arch) {
        msg.innerHTML += '<div class="msg info" data-unz>Đang giải nén ' + esc(z.name) + '…</div>';
        try {
          const all = await QuizArchive.extract(z);
          const docx = all.filter(f => /\.docx$/i.test(f.name)), pdf = all.filter(f => /\.pdf$/i.test(f.name)), doc = all.filter(f => /\.doc$/i.test(f.name));
          const media = all.filter(f => /\.(mp3|m4a|wav|ogg|aac)$/i.test(f.name));
          if (EN && window.QuizBook && !docx.length && (pdf.length || media.length)) {
            // bộ đề TOEIC nguyên bộ (PDF đề + file nghe + đáp án)
            if (/\.zip$/i.test(z.name)) book.push(z); else book.push.apply(book, all);
            msg.innerHTML += '<div class="msg ok">📦 ' + esc(z.name) + ': ' + all.length + ' file (PDF đề, file nghe, đáp án) — mở cửa sổ <b>Nạp đề nguyên bộ</b>.</div>';
          } else {
            const pick = docx.concat(pdf).sort((a1, b1) => (a1.relPath || a1.name).localeCompare(b1.relPath || b1.name, 'vi', { numeric: true }));
            inner.push.apply(inner, pick);
            msg.innerHTML += '<div class="msg ok">📦 ' + esc(z.name) + ': giải nén được <b>' + docx.length + ' file Word</b>' + (pdf.length ? ', <b>' + pdf.length + ' PDF</b>' : '') + ' → mỗi file là 1 ngân hàng câu hỏi.' +
              (doc.length ? '<br>⚠ ' + doc.length + ' file .doc (Word 97–2003) không đọc được — mở bằng Word, Lưu thành .docx: ' + doc.slice(0, 5).map(f => esc(f.name)).join(', ') + (doc.length > 5 ? '…' : '') : '') +
              (EN && media.length ? '<br>Có ' + media.length + ' file nghe: tải lên ở “Xem / sửa” → File nghe của từng ngân hàng.' : '') +
              (!pick.length ? '<br>⚠ Không có file Word / PDF nào trong file nén.' : '') + '</div>';
          }
        } catch (e) { msg.innerHTML += '<div class="msg bad">' + esc(z.name) + ': ' + esc(e.message || e) + '</div>'; }
        const w = msg.querySelector('[data-unz]'); if (w) w.remove();
      }
      if (rest.length || inner.length) await handleFiles(rest.concat(inner), true);
      if (book.length) QuizBook.openImport(bookCtx, book);
      return;
    }
    const added = [];
    // v4.0: ĐỀ KIỂM TRA THEO MẪU TRƯỜNG (phần I, II, III…, "MÃ ĐỀ: 101") + FILE ĐÁP ÁN DẠNG BẢNG → 1 ngân hàng nhiều mã đề
    if (window.QuizSecTest && Array.from(files).some(f => /\.docx$/i.test(f.name))) {
      const k = await QuizSecTest.pick(Array.from(files));
      if (k.tests.length) {
        msg.innerHTML += '<div class="msg info" data-stw>Đang đọc ' + k.tests.length + ' đề kiểm tra' + (k.keys.length ? ' + file đáp án' : '') + '…</div>';
        try {
          const r = await QuizSecTest.build(k.tests, k.keys, EN);
          const b = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: r.name, file: k.tests.concat(k.keys).map(f => f.name).join(', '), addedAt: Date.now(), questions: r.questions, groups: r.groups, audio: {} };
          banks.push(b); added.push(b);
          const s = bankStats(b), si = setInfo(b);
          msg.innerHTML += '<div class="msg ' + (r.warnings.length || s.warn ? 'warn' : 'ok') + '">📝 <b>Đề kiểm tra theo mẫu trường</b>: ' + k.tests.map(f => esc(f.name)).join(', ') + (k.keys.length ? ' + đáp án ' + k.keys.map(f => esc(f.name)).join(', ') : ' (<b>chưa có file đáp án</b>)') +
            ' → ngân hàng “' + esc(r.name) + '”: ' + r.questions.length + ' câu' + (si ? ' = <b>' + si.n + ' mã đề</b> × ' + si.max + ' câu' : '') + ' (' + s.fi + ' điền, ' + s.mc + ' trắc nghiệm / nối, ' + s.es + ' viết; ' + r.groups.length + ' phần có hướng dẫn, hộp từ, hình).' +
            (si ? ' Ở tab 2, Cách lấy <b>Bốc 1 đề nguyên</b> để mỗi học sinh làm một mã đề.' : '') + r.warnings.map(w => '<br>⚠ ' + esc(w)).join('') + '</div>';
        } catch (e) { msg.innerHTML += '<div class="msg bad">Đề kiểm tra theo mẫu trường: ' + esc(e.message) + '</div>'; }
        const w = msg.querySelector('[data-stw]'); if (w) w.remove();
        files = k.rest;
      } else if (k.keys.length) {
        msg.innerHTML += '<div class="msg warn">' + k.keys.map(f => esc(f.name)).join(', ') + ': là file đáp án dạng bảng (Mục | Đáp án | Điểm) — chọn <b>cùng lúc</b> các file đề và file đáp án rồi nạp.</div>';
        files = k.rest;
      }
    }
    const bookFiles = [];   // v3.0: trang Tiếng Anh — PDF scan / đề ETS, .zip, file nghe → cửa sổ "Đề TOEIC nguyên bộ"
    for (const f of files) {
      const isPdf = /\.pdf$/i.test(f.name), isDocx = /\.docx$/i.test(f.name);
      if (!isPdf && !isDocx) {
        if (EN && window.QuizBook && /\.(zip|mp3|m4a|wav|ogg|aac|txt|csv|jpe?g|png|heic|webp)$/i.test(f.name)) { bookFiles.push(f); continue; }
        msg.innerHTML += '<div class="msg bad">' + esc(f.name) + ': chỉ nhận file Word .docx hoặc PDF' + (EN ? ' (bộ đề .zip / file nghe: dùng nút “Nạp đề nguyên bộ”)' : '') + '. File .doc: mở bằng Word rồi Lưu thành .docx.</div>';
        continue;
      }
      try {
        let buf, extra = '';
        if (isPdf) {
          if (!window.QuizPdfIn) throw new Error('Thiếu js/pdfin.js');
          msg.innerHTML += '<div class="msg info" data-pdfwait>Đang đọc chữ trong ' + esc(f.name) + '…</div>';
          let p = null;
          try { p = await QuizPdfIn.toDocx(f); } finally { const w = msg.querySelector('[data-pdfwait]'); if (w) w.remove(); }
          if (EN && window.QuizBook && (!p.buffer || !p.form)) { bookFiles.push(f); continue; }
          if (!p.buffer) { msg.innerHTML += '<div class="msg bad">' + esc(f.name) + ': PDF này là ảnh chụp / scan (không có lớp chữ) nên không tách được câu hỏi. Hãy dùng file Word gốc, hoặc xuất PDF từ Word (Lưu thành PDF).</div>'; continue; }
          buf = p.buffer;
          extra = ' — đọc từ PDF ' + p.pages + ' trang' + (p.images ? '; <b>PDF có ' + p.images + ' hình — hình trong PDF không lấy được, đề có hình / công thức nên nạp file Word gốc</b>' : '') + '. Đáp án đúng nhận theo nhãn <u>gạch chân</u>, dấu * hoặc dòng “Đáp án:”; nên bấm “Xem / sửa” kiểm tra lại';
        } else buf = await f.arrayBuffer();
        const r = await QuizDocx.parseDocx(buf, f.name.replace(/\.pdf$/i, '.docx'), { english: EN });
        if (!r.questions.length) { msg.innerHTML += '<div class="msg bad">' + esc(f.name) + ': không nhận ra câu hỏi nào. Kiểm tra định dạng “Câu 1:” hoặc bảng “1. | câu hỏi”.</div>'; continue; }
        const b = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: r.name, file: f.name, addedAt: Date.now(), questions: r.questions, groups: r.groups || [], audio: {} };
        banks.push(b); added.push(b);
        const s = bankStats(b);
        msg.innerHTML += '<div class="msg ' + (s.warn || isPdf ? 'warn' : 'ok') + '">' + esc(f.name) + ': nhận ' + r.questions.length + ' câu (' + (EN ? ['L', 'R', 'W', 'S'].map(k => SKN[k] + ' ' + s.sk[k]).join(', ') + (s.sk.none ? ', chưa rõ kỹ năng ' + s.sk.none : '') + (r.groups && r.groups.length ? '; ' + r.groups.length + ' đoạn dùng chung' : '') : s.mc + ' trắc nghiệm, ' + s.fi + ' điền khuyết, ' + s.es + ' tự luận') + ')' + (EN && s.audNeed ? ' — cần tải ' + s.audNeed + ' file nghe (bấm “Xem / sửa” → File nghe)' : '') + (s.warn ? ' — ' + s.warn + ' câu cần kiểm tra (bấm “Xem / sửa”)' : '') + extra + '.' + r.warnings.map(w => '<br>⚠ ' + esc(w)).join('') + '</div>';
      } catch (e) { msg.innerHTML += '<div class="msg bad">' + esc(f.name) + ': ' + esc(e.message) + '</div>'; }
    }
    await saveBanks();
    if (added.length) await autoKey(added, msg);
    if (bookFiles.length) {
      msg.innerHTML += '<div class="msg info">' + bookFiles.map(f => esc(f.name)).join(', ') + ': là đề dạng ảnh / bộ đề TOEIC — đã mở cửa sổ <b>Nạp đề nguyên bộ</b> (học sinh xem đúng trang đề gốc, tô phiếu trả lời).</div>';
      QuizBook.openImport(bookCtx, bookFiles);
    }
  }
  $('#fileIn').onchange = (e) => { handleFiles(Array.from(e.target.files)); e.target.value = ''; };
  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handleFiles(Array.from(e.dataTransfer.files)); });

  function modal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.add('on'); }
  function closeModal() { $('#modal').classList.remove('on'); }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

  function viewBank(bi) {
    const b = banks[bi];
    if (b.book && window.QuizBook) return QuizBook.view(b, bookCtx);
    const render = () => {
      modal('<div class="row"><h2 style="margin:0">' + esc(b.name) + '</h2><span class="spacer"></span><button class="btn sm" id="mClose">Đóng</button></div>' +
        '<p class="hint">Bấm vào một phương án để đặt/bỏ đáp án đúng. Ô “giây” và “điểm” để trống = dùng theo nhóm. Bỏ chọn “Dùng” để loại câu khỏi đề.</p>' +
        audioPanel(b) +
        b.questions.map((q, qi) => {
          const bad = q.type === 'mc' && !(q.correct && q.correct.length);
          const gr = q.g != null && b.groups ? b.groups[q.g] : null;
          const gHead = gr && (qi === 0 || b.questions[qi - 1].g !== q.g) ? '<div class="gprev"><b>' + esc(gr.title || 'Đoạn dùng chung') + '</b>' + (gr.skill ? ' <span class="pill">' + SKN[gr.skill] + '</span>' : '') + (gr.audio ? ' ' + audChip(b, gr.audio) : '') + (gr.stem ? '<div class="gstem">' + gr.stem + '</div>' : '') + '</div>' : '';
          return gHead + '<div class="qprev' + (gr ? ' ing' : '') + (q.disabled ? ' off' : '') + (bad ? ' bad' : '') + '"><div class="head"><b>Câu ' + (qi + 1) + '</b>' +
            (q.skill ? '<span class="pill">' + SKN[q.skill] + '</span>' : '') +
            (q.set != null ? '<span class="pill accent">Đề ' + q.set + ' · câu ' + q.pos + '</span>' : '') + '<span class="pill">' + (TYPEN[q.type] || q.type) + (q.type === 'speak' ? ' ≤' + (q.rec || 60) + 's' : '') + '</span>' + (q.audio ? audChip(b, q.audio) : '') + (q.warn ? '<span class="pill warn">' + esc(q.warn) + '</span>' : '') + (q.aiKey ? '<span class="pill" title="Đáp án do Google Gemini làm — kiểm tra lại">🤖 đáp án AI</span>' : q.aiGen ? '<span class="pill">🤖 AI soạn</span>' : '') +
            '<span class="spacer"></span><label class="check"><input type="checkbox" data-use="' + qi + '"' + (q.disabled ? '' : ' checked') + '> Dùng</label>' +
            '<input type="number" class="mini" min="0" placeholder="giây" title="Thời gian riêng cho câu này (giây)" data-sec="' + qi + '" value="' + (q.sec != null ? q.sec : '') + '">' +
            '<input type="number" class="mini" min="0" step="0.25" placeholder="điểm" title="Điểm riêng cho câu này" data-pts="' + qi + '" value="' + (q.pts != null ? q.pts : '') + '"></div>' +
            '<div>' + (q.type === 'fill' ? q.stem.replace(/<span class="blank" data-b="(\d+)">[^<]*<\/span>/g, (m, k) => '<span class="blank">(' + (+k + 1) + ')</span>') : q.stem) + '</div>' +
            (q.type === 'fill' ? '<div class="hint" style="margin-top:6px">Đáp án chấp nhận (nhiều đáp án ngăn cách bằng dấu /):</div>' + q.blanks.map((alts, k) => '<div class="row" style="margin:3px 0"><b>(' + (k + 1) + ')</b><input type="text" data-fq="' + qi + '" data-fk="' + k + '" value="' + esc(alts.join(alts.some(x => x.indexOf('/') >= 0) ? ' | ' : ' / ')) + '" style="max-width:420px"></div>').join('') :
            q.type === 'mc' ? q.options.map((o, oi) => '<div class="opt' + (q.correct.includes(oi) ? ' ok' : '') + '" data-q="' + qi + '" data-o="' + oi + '">' + L[oi] + ') ' + o + (q.correct.includes(oi) ? ' ✓' : '') + (q.pin && q.pin[oi] ? ' <span class="pill" title="Phương án này giữ nguyên vị trí khi trộn">giữ vị trí</span>' : '') + '</div>').join('')
              : (q.answer ? '<div class="hint"><b>Đáp án gợi ý:</b> ' + q.answer + '</div>' : '')) + (q.explain ? '<div class="hint" style="margin-top:4px"><b>Giải thích</b> (học sinh xem khi xem lại bài): ' + q.explain + '</div>' : '') + '</div>';
        }).join(''));
      $('#mClose').onclick = () => { closeModal(); saveBanks(); };
      bindAudioPanel(b, render);
      $$('.opt[data-q]').forEach(el => el.onclick = () => {
        const q = b.questions[+el.dataset.q], o = +el.dataset.o;
        const i = q.correct.indexOf(o); if (i >= 0) q.correct.splice(i, 1); else q.correct.push(o);
        q.correct.sort();
        q.warn = q.correct.length ? '' : 'Chưa xác định được đáp án đúng';
        if (q.aiKey) { delete q.aiKey; if (/^🤖/.test(q.explain || '')) delete q.explain; }   // thầy/cô tự sửa → không còn là đáp án AI
        render();
      });
      $$('[data-fq]').forEach(el => el.onchange = () => {
        const q = b.questions[+el.dataset.fq];
        const v = el.value; q.blanks[+el.dataset.fk] = (v.indexOf('|') >= 0 ? v.split('|') : v.split('/')).map(x => x.trim()).filter(Boolean);
        q.warn = QuizCore.usable(q) ? '' : 'Chỗ trống chưa có đáp án';
      });
      $$('[data-use]').forEach(el => el.onchange = () => { b.questions[+el.dataset.use].disabled = !el.checked; render(); });
      $$('[data-sec]').forEach(el => el.onchange = () => { const v = el.value.trim(); b.questions[+el.dataset.sec].sec = v === '' ? null : +v; });
      $$('[data-pts]').forEach(el => el.onchange = () => { const v = el.value.trim(); b.questions[+el.dataset.pts].pts = v === '' ? null : +v; });
    };
    render();
  }

  /* ---------------------------- file nghe (đề Tiếng Anh) ---------------------------- */
  function audChip(b, ref) {
    if (/^https?:/i.test(ref)) return '<span class="pill ok" title="' + esc(ref) + '">🎧 link</span>';
    return '<span class="pill ' + (hasAud(b, ref) ? 'ok' : 'bad') + '">🎧 ' + esc(ref) + (hasAud(b, ref) ? ' ✓' : ' — chưa tải') + '</span>';
  }
  function audioPanel(b) {
    const needs = audioNeeds(b);
    const extra = Object.keys(b.audio || {}).filter(k => !needs.has(k));
    if (!needs.size && !extra.length) return '';
    const rows = Array.from(needs.keys()).concat(extra).map(k => {
      const a = (b.audio || {})[k];
      return '<tr><td><b>' + esc(k) + '</b><div class="hint">' + esc((needs.get(k) || ['(không dùng trong đề)']).join(', ')) + '</div></td>' +
        '<td>' + (a && a.id ? '<span class="pill ok">✓ Đã tải' + (a.size ? ' · ' + (a.size / 1048576).toFixed(1) + ' MB' : '') + '</span>' : a && a.link ? '<span class="pill ok">✓ Link</span>' : '<span class="pill bad">Chưa có</span>') + '</td>' +
        '<td><input type="url" data-alink="' + esc(k) + '" placeholder="hoặc dán link Google Drive / mp3" value="' + esc(a && a.link || '') + '"></td></tr>';
    }).join('');
    return '<div class="audpanel"><div class="row"><h3 style="margin:0">🎧 File nghe</h3><span class="spacer"></span><label class="btn sm primary" for="audIn">Tải file nghe lên (chọn nhiều file)</label><input type="file" id="audIn" class="hide" multiple accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac"></div>' +
      '<div class="hint">File được lưu vào Google Drive của thầy/cô (thư mục <b>TronDeThi_FileNghe</b>), tự ghép theo tên file ghi trong <code>[AUDIO: …]</code>. Mỗi file tối đa 30 MB. Tải xong nhớ <b>Lưu đề lên máy chủ</b> lại nếu đề đã tạo trước đó.</div>' +
      '<div id="audMsg"></div><table class="tbl" style="margin-top:6px"><tr><th>Tên file trong đề</th><th>Trạng thái</th><th>Link thay thế</th></tr>' + rows + '</table></div>';
  }
  function fileB64(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(f); }); }
  function bindAudioPanel(b, rerender) {
    b.audio = b.audio || {};
    $$('[data-alink]').forEach(inp => inp.onchange = () => {
      const k = inp.dataset.alink, v = inp.value.trim();
      if (v) b.audio[k] = { link: v }; else if (b.audio[k] && b.audio[k].link) delete b.audio[k];
      saveBanks(); rerender();
    });
    const inp = $('#audIn'); if (!inp) return;
    inp.onchange = async () => {
      const files = Array.from(inp.files); inp.value = '';
      if (!files.length) return;
      if (!needConn()) return;
      const needs = Array.from(audioNeeds(b).keys());
      const base = (n) => n.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[\s_-]+/g, '');
      for (const f of files) {
        const box = $('#audMsg');
        if (f.size > 30 * 1048576) { box.innerHTML += '<div class="msg bad">' + esc(f.name) + ': quá 30 MB — hãy nén lại (mp3 64–96 kbps) rồi tải.</div>'; continue; }
        const key = needs.find(k => k.toLowerCase() === f.name.toLowerCase()) || needs.find(k => base(k) === base(f.name)) || f.name;
        box.innerHTML += '<div class="msg info" id="up_' + base(f.name) + '">Đang tải ' + esc(f.name) + '…</div>';
        try {
          const r = await api(conf().api, { action: 'uploadAudio', key: conf().key, name: f.name, mime: f.type || 'audio/mpeg', b64: await fileB64(f) }, 1);
          b.audio[key] = { id: r.id, name: f.name, size: f.size };
          await saveBanks();
          const el = document.getElementById('up_' + base(f.name)); if (el) { el.className = 'msg ok'; el.textContent = '✓ ' + f.name + (key !== f.name ? ' → ' + key : '') + (r.shared === false ? ' (chưa chia sẻ được — kiểm tra quyền Drive)' : ''); }
        } catch (e) {
          const el = document.getElementById('up_' + base(f.name)); if (el) { el.className = 'msg bad'; el.textContent = f.name + ': ' + e.message; }
        }
      }
      setTimeout(rerender, 900);
    };
  }

  /* ------------------------------- exam draft ------------------------------- */
  const INFO_FIELDS = ['loai', 'loaiKhac', 'hinhThuc', 'mon', 'noiDung', 'lop', 'khoa', 'lan', 'ngay', 'gv', 'title'];
  const newDraft = (gv) => EN
    ? { id: null, info: { gv: gv || 'Lê Duy Nam', loai: 'Kiểm tra Tiếng Anh', hinhThuc: 'Môn học', mon: 'Tiếng Anh' }, groups: [], settings: { navMode: 'free', freeTime: 'total', order: 'group', audioPlays: 1, sec: 60 } }
    : { id: null, info: { gv: gv || 'Lê Duy Nam', loai: 'Kiểm tra thường xuyên', hinhThuc: 'Mô đun' }, groups: [], settings: {} };
  let draft = LS.get(K.draft, null) || newDraft();
  function fillForm() {
    INFO_FIELDS.forEach(k => { const el = $('#i_' + k); if (el) el.value = draft.info[k] || ''; });
    if (!$('#i_loai').value) $('#i_loai').value = EN ? 'Kiểm tra Tiếng Anh' : 'Kiểm tra thường xuyên';
    if (!$('#i_hinhThuc').value) $('#i_hinhThuc').value = 'Mô đun';
    $('#i_loaiKhac').classList.toggle('hide', $('#i_loai').value !== '__other');
    const s = draft.settings || {};
    $('#s_sec').value = s.sec != null ? s.sec : 60; $('#s_order').value = s.order || 'mix'; $('#s_repeat').value = String(s.repeat || 1); $('#s_scale').value = s.scale || 10;
    $('#s_round').value = String(s.round || 0.1); $('#s_maxV').value = s.maxViolations != null ? s.maxViolations : 3;
    $('#s_from').value = s.openFrom || ''; $('#s_to').value = s.openTo || ''; $('#s_end').value = s.endAt || '';
    const ma = QuizCore.maxAttempts(s);
    $('#s_unlim').checked = ma === 0; $('#s_maxA').value = ma || (s.maxAttempts > 0 ? s.maxAttempts : 1); $('#s_maxA').disabled = ma === 0;
    if ($('#s_reLow')) { $('#s_reLow').checked = s.reLow !== false; $('#s_reLowPt').value = s.reLowPt != null && s.reLowPt !== '' ? s.reLowPt : (s.scale || 10) / 2; }
    $('#s_policy').value = s.scorePolicy || 'max'; $('#s_review').checked = !!s.showReview; $('#s_reviewEach').checked = !!s.reviewEach; $('#s_requireApp').checked = !!s.requireApp;
    if ($('#s_plays')) $('#s_plays').value = String(s.audioPlays != null && s.audioPlays !== '' ? s.audioPlays : 1);
    if ($('#s_toeic')) $('#s_toeic').checked = !!s.toeic;
    if ($('#s_bkAuto')) { $('#s_bkAuto').checked = s.bkAuto !== false; $('#s_bkLockL').checked = !!s.bkLockL; $('#s_bkLockSec').checked = !!s.bkLockSec; }
    $('#s_nav').value = s.navMode === 'free' ? 'free' : 'strict'; $('#s_ftime').value = s.freeTime === 'total' ? 'total' : 'none'; $('#s_tmin').value = s.totalMin || '';
    navUI();
    $('#s_shuffleOpts').checked = s.shuffleOpts !== false; $('#s_same').checked = !!s.sameForAll; $('#s_showScore').checked = s.showScore !== false; $('#s_lookup').checked = s.lookup !== false;
    $('#s_full').checked = s.fullscreen !== false; $('#s_mssv').checked = !!s.requireMssv;
    $('#s_roster').value = (s.roster || []).join('\n'); $('#s_note').value = s.note || '';
    const mu = s.music || {};
    $('#s_music').value = mu.url || ''; $('#s_musicVol').value = mu.vol || 35; $('#musicVolTxt').textContent = ($('#s_musicVol').value) + '%'; $('#s_musicMute').checked = mu.allowMute !== false;
    $('#editingPill').textContent = draft.id ? 'Đang sửa đề ' + draft.id : 'Đề mới';
    winSummary();
  }
  /* ---- nhạc nền: nghe thử ---- */
  $('#s_music').addEventListener('input', () => { $('#musicMsg').innerHTML = ''; if (QA.Music.playing()) { QA.Music.stop(); $('#musicTest').textContent = '▶ Nghe thử'; } });
  $('#s_musicVol').addEventListener('input', () => { $('#musicVolTxt').textContent = $('#s_musicVol').value + '%'; QA.Music.setVol(+$('#s_musicVol').value); });
  $('#musicTest').onclick = async () => {
    if (QA.Music.playing()) { QA.Music.stop(); $('#musicTest').textContent = '▶ Nghe thử'; return; }
    const u = $('#s_music').value.trim(); if (!u) return toast('Hãy dán link nhạc trước', 'bad');
    $('#musicMsg').innerHTML = '<div class="msg info">Đang mở nhạc…</div>';
    const ok = await QA.Music.start(u, +$('#s_musicVol').value, (err) => { $('#musicMsg').innerHTML = '<div class="msg bad">' + esc(err) + '</div>'; $('#musicTest').textContent = '▶ Nghe thử'; });
    if (ok) { $('#musicTest').textContent = '■ Dừng'; $('#musicMsg').innerHTML = '<div class="msg ok">' + (QA.Music.kind(u) === 'yt' ? 'Đang phát nhạc YouTube — nếu không nghe thấy sau vài giây, video có thể bị chặn nhúng.' : 'Đang phát — link nhạc dùng được.') + '</div>'; }
  };
  function navUI() {
    const free = $('#s_nav').value === 'free', total = $('#s_ftime').value === 'total';
    $$('.freeOnly').forEach(e => e.classList.toggle('hide', !free));
    $$('.totalOnly').forEach(e => e.classList.toggle('hide', !free || !total));
    $('#navHintT').textContent = free ? 'Học sinh chuyển câu tự do, có bảng số câu và đánh dấu xem lại; thời gian tính cho cả bài.' : 'Mỗi câu có đồng hồ riêng, hết giờ tự chuyển câu.';
  }
  ['s_nav', 's_ftime'].forEach(id => $('#' + id).addEventListener('change', () => { navUI(); readForm(); summarize(); }));
  $('#s_tmin').addEventListener('input', () => { readForm(); summarize(); });
  ['s_repeat', 's_order', 's_sec'].forEach(id => $('#' + id).addEventListener('change', () => { readForm(); summarize(); }));
  const tsOf = (v) => { if (!v) return 0; const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; };
  function winSummary() {
    const f = $('#s_from').value, t = $('#s_to').value, e = $('#s_end').value;
    const unl = $('#s_unlim').checked, n = +$('#s_maxA').value || 1;
    const parts = [];
    parts.push(f ? 'Vào làm từ <b>' + fmtTime(tsOf(f)) + '</b>' : 'Vào làm <b>ngay khi lưu đề</b>');
    if (t) parts.push('hết giờ vào lúc <b>' + fmtTime(tsOf(t)) + '</b>');
    if (e) parts.push('tự nộp lúc <b>' + fmtTime(tsOf(e)) + '</b>');
    parts.push(unl ? '<b>không giới hạn</b> số lần (luyện tập)' : 'mỗi em làm <b>' + n + ' lần</b>');
    let warn = '';
    if (f && t && tsOf(t) <= tsOf(f)) warn = 'Giờ hết hạn vào làm phải sau giờ bắt đầu.';
    if (e && f && tsOf(e) <= tsOf(f)) warn = 'Giờ kết thúc phải sau giờ bắt đầu.';
    if (e && t && tsOf(e) < tsOf(t)) warn = 'Giờ kết thúc nên sau (hoặc bằng) giờ hết hạn vào làm.';
    $('#winSummary').className = 'msg ' + (warn ? 'bad' : 'info');
    $('#winSummary').innerHTML = warn || (parts.join(', ') + '.');
    return warn;
  }
  ['s_from', 's_to', 's_end', 's_maxA'].forEach(id => $('#' + id).addEventListener('input', winSummary));
  $('#s_unlim').addEventListener('change', () => { $('#s_maxA').disabled = $('#s_unlim').checked; if ($('#s_unlim').checked && !$('#s_review').checked) $('#s_review').checked = true; readForm(); winSummary(); });
  $('#presetEasy').onclick = () => { $('#s_nav').value = 'free'; $('#s_ftime').value = 'total'; $('#s_unlim').checked = false; $('#s_maxA').disabled = false; $('#s_maxA').value = 1; $('#s_review').checked = false; $('#s_reviewEach').checked = false; navUI(); readForm(); winSummary(); summarize(); toast('Bài dễ / gỡ điểm: được quay lại sửa câu, giới hạn tổng thời gian, làm 1 lần', 'ok'); };
  $('#presetTest').onclick = () => { $('#s_nav').value = 'strict'; navUI(); $('#s_unlim').checked = false; $('#s_maxA').disabled = false; $('#s_maxA').value = 1; $('#s_review').checked = false; $('#s_reviewEach').checked = false; $('#s_policy').value = 'max'; readForm(); winSummary(); summarize(); toast('Kiểm tra / thi: từng câu có đồng hồ, không quay lại, mỗi em 1 lần', 'ok'); };
  $('#presetPracEach').onclick = () => { $('#s_nav').value = 'free'; $('#s_ftime').value = 'none'; navUI(); $('#s_unlim').checked = true; $('#s_maxA').disabled = true; $('#s_review').checked = true; $('#s_reviewEach').checked = true; $('#s_policy').value = 'max'; $('#s_maxV').value = 0; readForm(); winSummary(); summarize(); toast('Ôn tập từng câu: chọn xong thấy đúng / sai và đáp án đúng ngay; nộp bài xem lại cả đề và đáp án; không giới hạn thời gian và số lần', 'ok'); };
  $('#s_reviewEach').addEventListener('change', () => { if ($('#s_reviewEach').checked) { $('#s_review').checked = true; if ($('#s_nav').value !== 'free') toast('Gợi ý: chọn cách làm bài Tự do để học sinh xem kỹ đáp án từng câu', 'warn'); } readForm(); summarize(); });
  $('#presetPractice').onclick = () => { $('#s_nav').value = 'free'; $('#s_ftime').value = 'none'; navUI(); $('#s_unlim').checked = true; $('#s_maxA').disabled = true; $('#s_review').checked = true; $('#s_reviewEach').checked = false; $('#s_policy').value = 'max'; $('#s_maxV').value = 0; readForm(); winSummary(); summarize(); toast('Ôn tập: được quay lại sửa câu, không giới hạn thời gian và số lần, xem đáp án sau khi nộp', 'ok'); };
  function readForm() {
    INFO_FIELDS.forEach(k => { const el = $('#i_' + k); if (el) draft.info[k] = el.value.trim(); });
    draft.settings = {
      sec: +$('#s_sec').value || 0, order: $('#s_order').value, repeat: +$('#s_repeat').value || 1, scale: +$('#s_scale').value || 10, round: +$('#s_round').value || 0.1,
      maxViolations: +$('#s_maxV').value || 0, openFrom: $('#s_from').value, openTo: $('#s_to').value, endAt: $('#s_end').value,
      openFromTs: tsOf($('#s_from').value), openToTs: tsOf($('#s_to').value), endAtTs: tsOf($('#s_end').value),
      maxAttempts: $('#s_unlim').checked ? 0 : Math.max(1, +$('#s_maxA').value || 1), unlimited: $('#s_unlim').checked,
      reLow: $('#s_reLow') ? $('#s_reLow').checked : true, reLowPt: $('#s_reLowPt') && $('#s_reLowPt').value !== '' ? +$('#s_reLowPt').value : '',
      scorePolicy: $('#s_policy').value, showReview: $('#s_review').checked, reviewEach: $('#s_reviewEach').checked, requireApp: $('#s_requireApp').checked,
      navMode: $('#s_nav').value, freeTime: $('#s_ftime').value, totalMin: +$('#s_tmin').value || 0,
      audioPlays: $('#s_plays') ? +$('#s_plays').value : 1, toeic: $('#s_toeic') ? $('#s_toeic').checked : false,
      bkAuto: $('#s_bkAuto') ? $('#s_bkAuto').checked : true, bkLockL: $('#s_bkLockL') ? $('#s_bkLockL').checked : false, bkLockSec: $('#s_bkLockSec') ? $('#s_bkLockSec').checked : false,
      shuffleOpts: $('#s_shuffleOpts').checked, sameForAll: $('#s_same').checked, showScore: $('#s_showScore').checked, lookup: $('#s_lookup').checked,
      fullscreen: $('#s_full').checked, requireMssv: $('#s_mssv').checked,
      roster: $('#s_roster').value.split(/\r?\n/).map(x => x.replace(/\t/g, ' ').trim()).filter(Boolean), note: $('#s_note').value.trim(),
      music: $('#s_music').value.trim() ? { url: $('#s_music').value.trim(), vol: +$('#s_musicVol').value || 35, allowMute: $('#s_musicMute').checked } : null
    };
    LS.set(K.draft, draft);
  }
  $('#i_loai').addEventListener('change', () => $('#i_loaiKhac').classList.toggle('hide', $('#i_loai').value !== '__other'));
  $('#sec-build').addEventListener('change', (e) => { if (!e.target.closest('#groups')) readForm(); });
  function loaiText(info) { return info.loai === '__other' ? (info.loaiKhac || 'Bài kiểm tra') : (info.loai || ''); }
  function autoTitle(info) {
    return [loaiText(info), info.mon ? (info.hinhThuc || 'Mô đun') + ': ' + info.mon : '', info.noiDung].filter(Boolean).join(' – ');
  }

  const grpSel = new Set(); let grpAnchor = null;
  function removeGroups(idx, all) {
    if (!idx.length) return;
    const drop = new Set(idx);
    draft.groups = draft.groups.filter((_, k) => !drop.has(k));
    if (!draft.groups.length) draft.noGroups = true;
    grpSel.clear(); grpAnchor = null; LS.set(K.draft, draft); renderGroups();
    if (idx.length > 1) toast('Đã xóa ' + idx.length + ' nhóm', 'ok');
  }
  /* v3.9.2: 📚 Chọn nhiều bộ — tích nhiều ngân hàng, mỗi ngân hàng thành một nhóm */
  function renderMultiAdd() {
    const box = $('#multiAdd'); if (!box) return;
    const inG = new Set(draft.groups.map(g => g.bankId));
    box.innerHTML = '<div class="msg info" style="margin-top:10px"><div class="row"><b style="flex:1">📚 Chọn nhiều bộ câu hỏi cùng lúc — mỗi bộ thành một nhóm</b><button class="btn sm" id="maClose">Đóng</button></div>' +
      '<div class="row" style="margin:6px 0"><label class="check" style="margin:0"><input type="checkbox" id="maAll"> Chọn tất cả</label><label class="check" style="margin:0"><input type="checkbox" id="maNew" checked> Bỏ qua bộ đã có trong nhóm</label><label class="check" style="margin:0"><input type="checkbox" id="maRep"> Thay các nhóm hiện có</label></div>' +
      '<div class="malist">' + banks.map((b, i) => '<label class="check" style="margin:0"><input type="checkbox" data-mab="' + i + '"> ' + esc(b.name) + ' <span class="muted">(' + bankStats(b).usable + ' câu' + (inG.has(b.id) ? ', đã có' : '') + ')</span></label>').join('') + '</div>' +
      '<div class="row" style="margin-top:8px"><button class="btn primary" id="maGo">+ Thêm các bộ đã chọn</button><span class="hint" id="maN"></span></div>' +
      '<div class="hint" style="margin:4px 0 0">Giữ <b>Shift</b> khi tích để chọn liên tiếp.</div></div>';
    let anchor = null;
    const cnt = () => { const n = $$('[data-mab]:checked', box).length; $('#maN').textContent = n ? 'Đã chọn ' + n + ' bộ' : ''; };
    $$('[data-mab]', box).forEach(cb => cb.onclick = (e) => {
      const i = +cb.dataset.mab;
      if (e.shiftKey && anchor != null) { const all = $$('[data-mab]', box); for (let k = Math.min(anchor, i); k <= Math.max(anchor, i); k++) all[k].checked = cb.checked; }
      anchor = i; cnt();
    });
    $('#maAll').onchange = (e) => { $$('[data-mab]', box).forEach(c => { c.checked = e.target.checked; }); cnt(); };
    $('#maClose').onclick = () => box.classList.add('hide');
    $('#maGo').onclick = () => {
      let pick = $$('[data-mab]:checked', box).map(c => banks[+c.dataset.mab]);
      if (!pick.length) return toast('Tích chọn ít nhất 1 bộ câu hỏi', 'warn');
      if ($('#maRep').checked) draft.groups = [];
      else if ($('#maNew').checked) { const have = new Set(draft.groups.map(g => g.bankId)); pick = pick.filter(b => !have.has(b.id)); }
      if (!pick.length) return toast('Các bộ đã chọn đều đã có trong nhóm', 'warn');
      pick.forEach(b => draft.groups.push(newGroup(b)));
      delete draft.noGroups; grpSel.clear(); LS.set(K.draft, draft); renderGroups(); box.classList.add('hide');
      toast('Đã thêm ' + pick.length + ' nhóm', 'ok');
    };
    cnt();
  }
  if ($('#multiAddBtn')) $('#multiAddBtn').onclick = () => { const box = $('#multiAdd'); const open = box.classList.contains('hide'); if (open) renderMultiAdd(); box.classList.toggle('hide', !open); };
  function renderGroups() {
    const el = $('#groups');
    if (!banks.length) { el.innerHTML = '<div class="msg info">Hãy nạp ngân hàng câu hỏi ở bước 1 trước.</div>'; $('#groupSum').innerHTML = ''; return; }
    draft.groups = draft.groups.filter(g => banks.some(b => b.id === g.bankId));
    for (const k of Array.from(grpSel)) if (k >= draft.groups.length) grpSel.delete(k);
    if (!draft.groups.length && draft.noGroups) {   // v3.9.2: thầy/cô vừa xóa hết nhóm — để trống, không tự thêm lại
      el.innerHTML = '<div class="msg info">Chưa có nhóm nào. Bấm <b>+ Thêm nhóm</b> hoặc <b>📚 Chọn nhiều bộ</b> để thêm ngân hàng vào đề.</div>'; $('#groupSum').innerHTML = ''; return;
    }
    if (!draft.groups.length) {
      const sk = bankStats(banks[0]).sk;
      const ks = EN ? ['L', 'R', 'W', 'S'].filter(k => sk[k]) : [];
      if (ks.length) ks.forEach(k => draft.groups.push({ bankId: banks[0].id, skill: k, pick: setInfo(banks[0]) ? 'set' : 'random', count: '', range: '', list: '', sec: '', pts: '', shuffleOpts: true }));
      else draft.groups.push(newGroup(banks[0]));
    }
    const nG = draft.groups.length, nS = grpSel.size;
    const gtools = '<div class="banktools" style="margin-bottom:8px"><label class="check"><input type="checkbox" id="gSelAll"' + (nS && nS === nG ? ' checked' : '') + '> Chọn tất cả nhóm</label>' +
      '<span class="muted">' + (nS ? 'Đã chọn <b>' + nS + '</b>/' + nG : '') + '</span><span class="spacer"></span>' +
      '<button class="btn sm danger" id="gDelSel"' + (nS ? '' : ' disabled') + '>Xóa nhóm đã chọn' + (nS ? ' (' + nS + ')' : '') + '</button>' +
      '<button class="btn sm" id="gDelAll" style="color:var(--bad);border-color:var(--bad)">Xóa hết nhóm (' + nG + ')</button>' +
      '<div class="hint" style="flex-basis:100%;margin:0">Tích ô trước tên ngân hàng để chọn nhóm; giữ <b>Shift</b> khi tích để chọn liên tiếp. Ngân hàng câu hỏi ở tab 1 không bị xóa.</div></div>';
    el.innerHTML = gtools + draft.groups.map((g, i) => {
      const b = banks.find(x => x.id === g.bankId);
      const bs = b ? bankStats(b) : null;
      const n = bs ? (EN && g.skill && g.skill !== 'all' ? bs.sk[g.skill] : bs.usable) : 0;
      return '<div class="grp' + (EN ? ' en' : '') + '" data-g="' + i + '">' +
        '<div><label style="display:flex;align-items:center;gap:6px"><input type="checkbox" data-gsel="' + i + '"' + (grpSel.has(i) ? ' checked' : '') + ' title="Chọn nhóm này"> Ngân hàng (' + n + ' câu)</label><select data-k="bankId">' + banks.map(x => '<option value="' + x.id + '"' + (x.id === g.bankId ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></div>' +
        (EN ? '<div><label>Kỹ năng</label><select data-k="skill">' + [['all', 'Tất cả'], ['L', 'Nghe'], ['R', 'Đọc'], ['W', 'Viết'], ['S', 'Nói']].map(o => '<option value="' + o[0] + '"' + ((g.skill || 'all') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div>' : '') +
        '<div><label>Cách lấy</label><select data-k="pick"><option value="random"' + (!['fixed', 'set', 'pos'].includes(g.pick) ? ' selected' : '') + '>Ngẫu nhiên</option><option value="fixed"' + (g.pick === 'fixed' ? ' selected' : '') + '>Chỉ định câu</option>' +
          (setInfo(b) ? '<option value="set"' + (g.pick === 'set' ? ' selected' : '') + '>Bốc 1 đề nguyên (' + setInfo(b).n + ' đề)</option><option value="pos"' + (g.pick === 'pos' ? ' selected' : '') + '>Ghép đề: câu k từ câu k các đề</option>' : '') + '</select></div>' +
        ((g.pick === 'set' || g.pick === 'pos') && setInfo(b)
          ? '<div style="grid-column:span 2" class="hint">' + (g.pick === 'set' ? 'Mỗi học sinh bốc ngẫu nhiên <b>1 trong ' + setInfo(b).n + ' đề</b>, giữ nguyên các câu của đề đó (' + (setInfo(b).min === setInfo(b).max ? setInfo(b).max : setInfo(b).min + '–' + setInfo(b).max) + ' câu).' : 'Đề của mỗi học sinh: <b>câu 1</b> lấy ngẫu nhiên từ câu 1 của ' + setInfo(b).n + ' đề, <b>câu 2</b> từ câu 2 các đề… (' + setInfo(b).max + ' câu).') + '</div>'
          : g.pick === 'fixed'
          ? '<div style="grid-column:span 2"><label>Danh sách câu</label><input type="text" data-k="list" value="' + esc(g.list) + '" placeholder="vd 1-10, 15, 20"></div>'
          : '<div><label>Số câu</label><input type="text" data-k="count" value="' + esc(g.count) + '" placeholder="tất cả (' + n + ')"></div><div><label>Chỉ lấy trong câu</label><input type="text" data-k="range" value="' + esc(g.range) + '" placeholder="tất cả"></div>') +
        '<div><label>Giây / câu</label><input type="number" min="0" data-k="sec" value="' + esc(g.sec) + '" placeholder="mặc định"></div>' +
        '<div><label>Điểm / câu</label><input type="number" min="0" step="0.25" data-k="pts" value="' + esc(g.pts) + '" placeholder="1"></div>' +
        '<label class="check" style="margin-bottom:9px"><input type="checkbox" data-k="shuffleOpts"' + (g.shuffleOpts !== false ? ' checked' : '') + '> Trộn PA</label>' +
        '<button class="btn sm danger" data-rm="' + i + '" title="Xóa nhóm">✕</button></div>';
    }).join('');
    $$('.grp', el).forEach(row => {
      const g = draft.groups[+row.dataset.g];
      $$('[data-k]', row).forEach(inp => {
        inp.onchange = inp.oninput = () => {
          const k = inp.dataset.k;
          g[k] = inp.type === 'checkbox' ? inp.checked : inp.value;
          LS.set(K.draft, draft);
          if (k === 'bankId') { const nb = banks.find(x => x.id === g.bankId); if (setInfo(nb) && g.pick === 'random') g.pick = 'set'; else if (!setInfo(nb) && (g.pick === 'set' || g.pick === 'pos')) g.pick = 'random'; LS.set(K.draft, draft); }
          if (k === 'pick' || k === 'bankId' || k === 'skill') { if (inp.type !== 'text') renderGroups(); }
          summarize();
        };
      });
    });
    $$('[data-rm]', el).forEach(b => b.onclick = () => removeGroups([+b.dataset.rm]));
    // v3.9.2: chọn nhiều nhóm / xóa nhóm đã chọn / xóa hết nhóm
    $$('[data-gsel]', el).forEach(cb => cb.onclick = (e) => {
      const i = +cb.dataset.gsel;
      if (e.shiftKey && grpAnchor != null) { const [a, z] = [Math.min(grpAnchor, i), Math.max(grpAnchor, i)]; for (let k = a; k <= z; k++) { if (cb.checked) grpSel.add(k); else grpSel.delete(k); } }
      else { if (cb.checked) grpSel.add(i); else grpSel.delete(i); }
      grpAnchor = i; renderGroups();
    });
    $('#gSelAll').onchange = (e) => { grpSel.clear(); if (e.target.checked) draft.groups.forEach((_, k) => grpSel.add(k)); renderGroups(); };
    $('#gDelSel').onclick = () => removeGroups(Array.from(grpSel));
    $('#gDelAll').onclick = () => { if (!confirm('Xóa hết ' + draft.groups.length + ' nhóm câu hỏi của đề này?\n(Ngân hàng câu hỏi ở tab 1 vẫn giữ nguyên.)')) return; removeGroups(draft.groups.map((_, k) => k), true); };
    summarize();
  }
  /* v3.7: + Thêm nhóm → lấy file KẾ TIẾP sau file của nhóm cuối (nhóm cuối là file 4 → nhóm mới là file 5; hết dãy thì quay về file 1) */
  $('#addGroup').onclick = () => {
    if (!banks.length) return;
    const last = draft.groups[draft.groups.length - 1];
    const li = last ? banks.findIndex(b => b.id === last.bankId) : -1;
    const nb = banks[(li + 1) % banks.length];
    draft.groups.push(newGroup(nb)); delete draft.noGroups;
    LS.set(K.draft, draft); renderGroups();
    const rows = $$('#groups .grp'); if (rows.length) rows[rows.length - 1].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  /* v3.7: 🤖 Thêm câu hỏi bằng AI từ các file đã nhập → ngân hàng mới + tự thêm nhóm */
  let aiMoreRun = false;
  function aiMoreKinds(list, n) {
    // chia số câu theo tỉ lệ dạng câu trong các file gốc
    const c = EN ? { p5: 0, p7: 0, fill: 0, write: 0 } : { mc: 0, fill: 0, essay: 0 };
    list.forEach(b => b.questions.forEach(q => {
      if (q.disabled || q.skill === 'L' || q.skill === 'S') return;
      if (EN) { if (q.type === 'mc') c[q.g != null && b.groups && b.groups[q.g] ? 'p7' : 'p5']++; else if (q.type === 'fill') c.fill++; else if (q.type === 'essay') c.write++; }
      else if (c[q.type] != null) c[q.type]++; else if (q.type === 'speak') c.essay++;
    }));
    const tot = Object.values(c).reduce((a, x) => a + x, 0);
    if (!tot) return null;
    const keys = Object.keys(c).filter(k => c[k]); const out = {}; let left = n;
    keys.forEach((k, i) => { const v = i === keys.length - 1 ? left : Math.round(n * c[k] / tot); out[k] = Math.max(0, Math.min(left, v)); left -= out[k]; });
    if (out.p7) out.p7 = Math.max(1, Math.round(out.p7 / 3));   // Part 7: số ĐOẠN, mỗi đoạn 2–5 câu
    return out;
  }
  function renderAiMore() {
    const box = $('#aiMore'); if (!box) return;
    const list = banks.filter(b => !b.book);
    const inGrp = draft.groups.map(g => g.bankId);
    const st = LS.get('aiMore', {});
    if (!list.length) { box.innerHTML = '<div class="msg info">Chưa có file câu hỏi dạng chữ để AI đọc (đề TOEIC nguyên bộ dạng ảnh trang không dùng được). Nạp file ở tab 1.</div>'; return; }
    box.innerHTML = '<div class="msg info" style="margin-top:10px"><div class="row"><b style="flex:1">🤖 Tạo thêm câu hỏi bằng AI từ các file đã nhập</b><button class="btn sm" id="amClose">Đóng</button></div>' +
      '<div class="hint" style="margin:4px 0 8px">Google Gemini đọc các file được chọn rồi soạn câu hỏi <b>MỚI</b> cùng kiến thức, cùng dạng câu, khác nội dung / số liệu. Câu mới lưu thành một ngân hàng riêng (🤖) và tự thêm nhóm vào đề.' + (EN ? ' Câu Nghe / Nói AI không tạo được.' : '') + '</div>' +
      '<div class="row" style="flex-wrap:wrap;gap:6px 14px">' + list.map(b => '<label class="check" style="margin:0"><input type="checkbox" data-amb="' + b.id + '"' + (inGrp.includes(b.id) ? ' checked' : '') + '> ' + esc(b.name) + ' <span class="muted">(' + b.questions.length + ')</span></label>').join('') + '</div>' +
      '<div class="row" style="margin-top:8px"><label style="margin:0">Số câu cần thêm</label><input type="number" id="amN" min="1" max="200" value="' + (st.n || 20) + '" style="width:90px">' +
      '<label style="margin:0">Mức độ</label><select id="amLv" style="width:auto"><option value="mix">Giống file gốc / trộn</option><option value="easy">Dễ</option><option value="mid">Trung bình</option><option value="hard">Khó</option></select>' +
      '<button class="btn primary" id="amGo">✨ Tạo câu</button><button class="btn hide" id="amStop">■ Dừng</button></div>' +
      '<div class="hint" id="amProg" style="margin:6px 0 0"></div></div>';
    $('#amLv').value = st.lv || 'mix';
    $('#amClose').onclick = () => box.classList.add('hide');   // đóng khung — AI vẫn chạy tiếp (thanh báo góc dưới)
    $('#amStop').onclick = () => window.QuizGemini && QuizGemini.stop();
    $('#amGo').onclick = async () => {
      if (aiMoreRun) return;
      if (!window.QuizAI) return;
      if (!QuizAI.hasKey()) { toast('Chưa có mã Google Gemini (miễn phí) — thêm mã ở tab 🤖 AI soạn đề → ⚙️ Mã AI', 'warn'); QuizAI.openKey(); return; }
      const ids = $$('[data-amb]', box).filter(x => x.checked).map(x => x.dataset.amb);
      const src = banks.filter(b => ids.includes(b.id));
      const n = Math.max(1, Math.min(200, +$('#amN').value || 0));
      LS.set('aiMore', { n, lv: $('#amLv').value });
      if (!src.length) return toast('Chọn ít nhất 1 file câu hỏi', 'warn');
      const counts = aiMoreKinds(src, n);
      if (!counts) return toast('Các file đã chọn không có câu AI đọc được (chỉ có câu Nghe / Nói?)', 'warn');
      const sample = src.map(b => '### ' + b.name + '\n' + QuizAI.bankText(b, 1, b.questions.length, true)).join('\n\n');
      const name = '🤖 Câu AI thêm – ' + (src.length === 1 ? src[0].name : src.length + ' file') + ' (' + new Date().toLocaleDateString('vi-VN') + ')';
      QuizAI.startJob('more', { mode: 'bank', sample, subject: src.map(b => b.name).join('; '), topic: '', level: $('#amLv').value, counts }, name);
      paintAiMore();
    };
    $('#amStop').onclick = () => QuizAI.stopJob();
    paintAiMore();
  }
  /** Khung "Thêm câu bằng AI" theo dõi việc chạy ngầm (AI vẫn chạy khi chuyển tab / mở lại trang) */
  function paintAiMore() {
    const pg = $('#amProg'), go = $('#amGo'), stop = $('#amStop'); if (!pg || !window.QuizAI) return;
    const j = QuizAI.job(), busy = QuizAI.busy(), mine = j && j.type === 'more';
    go.disabled = !!busy; stop.classList.toggle('hide', !(busy && mine));
    if (!mine) { pg.textContent = busy ? 'AI đang soạn đề ở tab 🤖 AI soạn đề — đợi xong rồi tạo thêm câu.' : ''; return; }
    const n = j.items.reduce((a, it) => a + (it.type === 'passage' ? it.questions.length : 1), 0);
    pg.innerHTML = j.status === 'run' ? '<span class="aicur">Gemini đang soạn… đã có ' + n + ' câu (tự lưu vào “' + esc(j.name) + '”, chuyển tab vẫn chạy)</span>'
      : j.status === 'done' ? '✅ Đã thêm <b>' + n + ' câu</b> mới thành ngân hàng “' + esc(j.name) + '” và thêm nhóm lấy các câu này (sửa “Số câu” ở nhóm nếu cần). Xem / sửa câu ở tab 1.'
      : (j.status === 'stop' ? 'Đã dừng' : '<span style="color:var(--bad)">' + esc(j.err === 'NOKEY' ? 'Chưa có mã Gemini' : j.err || 'Lỗi') + '</span>') + ' — đã lưu ' + n + ' câu. Bấm ↻ Làm tiếp ở góc dưới màn hình để soạn nốt.';
  }
  if (window.QuizAI) QuizAI.onJob(() => paintAiMore());
  if ($('#aiMoreBtn')) $('#aiMoreBtn').onclick = () => { const box = $('#aiMore'); const open = box.classList.contains('hide'); if (open) renderAiMore(); box.classList.toggle('hide', !open); if (open) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };

  /** Đóng gói đề để gửi máy chủ / xem thử */
  function buildExam() {
    readForm();
    const used = [];
    const groups = draft.groups.map(g => {
      let bi = used.indexOf(g.bankId); if (bi < 0) { used.push(g.bankId); bi = used.length - 1; }
      return { bank: bi, pick: g.pick, count: g.count, range: g.range, list: g.list, sec: g.sec === '' ? null : +g.sec, pts: g.pts === '' ? null : +g.pts, shuffleOpts: g.shuffleOpts !== false, skill: EN && g.skill && g.skill !== 'all' ? g.skill : undefined };
    });
    const ebanks = used.map(id => {
      const b = banks.find(x => x.id === id);
      const eb = { name: b.name, groups: b.groups || [], audio: b.audio || {}, questions: b.questions.map(q => ({ type: q.type, stem: q.stem, options: q.options, correct: q.correct, pin: q.pin, answer: q.answer, blanks: q.blanks, sec: q.sec, pts: q.pts, skill: q.skill, g: q.g, audio: q.audio, rec: q.rec, explain: q.explain || undefined, set: q.set, pos: q.pos, num: q.num, part: q.part, page: q.page, disabled: !!q.disabled || !QuizCore.usable(q) })) };
      if (b.book) eb.book = { parts: b.book.parts || {}, marks: b.book.marks || null, partsTxt: b.book.partsTxt, pages: b.book.pages.map(p => ({ id: p.id, sec: p.sec, n: p.n, w: p.w, h: p.h, first: p.first })) };
      return eb;
    });
    const info = Object.assign({}, draft.info, { loai: loaiText(draft.info) });
    delete info.loaiKhac;
    return { id: draft.id || null, kind: EN ? 'en' : undefined, title: draft.info.title || autoTitle(draft.info), info, banks: ebanks, groups, settings: draft.settings, author: 'Lê Duy Nam — GV Trường Cao đẳng Dầu khí' };
  }
  function summarize() {
    if (!banks.length || !draft.groups.length) return;
    let exam; try { exam = buildExam(); } catch (e) { return; }
    const p = QuizCore.buildPaper(exam, 'sum');
    const lim = QuizCore.totalLimit(exam.settings, p), free = exam.settings.navMode === 'free';
    let sec = 0, unl = false, pts = 0, ranged = draft.groups.some(g => /-/.test(String(g.count || '')));
    p.items.forEach(it => { if (it.sec > 0) sec += it.sec; else unl = true; pts += it.pts; });
    const es = p.items.filter(it => exam.banks[it.b].questions[it.q].type === 'essay').length;
    const rpt = +exam.settings.repeat || 1;
    $('#groupSum').innerHTML = '<span>Tổng: <b>' + (ranged ? '~' : '') + p.items.length + ' câu</b>' + (rpt > 1 && p.items.length ? ' (' + (p.items.length / rpt) + ' câu × ' + rpt + ' lần)' : '') + '</span>' + (es ? '<span>(' + es + ' tự luận)</span>' : '') +
      '<span>' + (free ? 'Chế độ <b>Tự do</b> · thời gian cả bài: <b>' + (lim ? fmtDur(lim) : 'không giới hạn (ôn tập)') + '</b>' : 'Thời gian tối đa: <b>' + (unl ? 'không giới hạn' : fmtDur(sec)) + '</b>') + '</span><span>Tổng điểm thô: <b>' + pts + '</b> → quy về thang ' + (draft.settings.scale || 10) + '</span>';
  }
  $('#btnNew').onclick = () => { if (!confirm('Bắt đầu đề mới? (Cấu hình hiện tại sẽ được làm mới, ngân hàng vẫn giữ)')) return; draft = newDraft(draft.info.gv); LS.set(K.draft, draft); fillForm(); renderGroups(); $('#linkOut').innerHTML = ''; };
  $('#btnPreview').onclick = async () => {
    if (!banks.length) return toast('Chưa có ngân hàng câu hỏi', 'bad');
    const exam = buildExam(); exam.id = exam.id || 'XEMTHU';
    exam.settings = Object.assign({}, exam.settings, { requireApp: false, openFromTs: 0, openToTs: 0, endAtTs: 0, openFrom: '', openTo: '', endAt: '' });
    if (!QuizCore.buildPaper(exam, 'x').items.length) return toast('Đề chưa có câu nào', 'bad');
    await IDB.set('previewExam', exam);
    window.open('thi.html?preview=1', '_blank');
  };
  function studentLink(id) {
    // Bản ứng dụng Windows/Mac chạy offline (app://) => link phải trỏ về trang web online
    const base = /^https?:$/.test(location.protocol) && !/appassets\.androidplatform\.net$/.test(location.hostname) ? location.href.replace(/[^/]*([?#].*)?$/, '') : String(window.QUIZ_PUBLIC_URL || '');
    return base + 'thi.html?e=' + encodeURIComponent(id) + linkParamForApi(conf().api);
  }
  function linkHtml(id) {
    const link = studentLink(id);
    if (!/^https?:/.test(link)) return '<div class="msg warn" style="margin-top:14px">Đề đã lưu (mã đề <b class="mono">' + esc(id) + '</b>) nhưng chưa tạo được link: ứng dụng đang chạy bản đóng gói sẵn mà chưa cài địa chỉ trang web online. Hãy mở trang giáo viên trên trình duyệt để lấy link, hoặc liên hệ thầy Lê Duy Nam.</div>';
    return '<div class="msg ok" style="margin-top:14px"><b>Link gửi cho học sinh</b> (mã đề <span class="mono">' + esc(id) + '</span>) — mỗi em mở link sẽ nhận một đề riêng:</div>' +
      '<div class="linkbox"><input type="text" readonly value="' + esc(link) + '" id="linkVal"><button class="btn primary" id="btnCopy">Sao chép</button><a class="btn" href="' + esc(link) + '" target="_blank">Mở thử</a></div>' +
      lookupHtml();
  }
  // v3.1: link trang "Xem điểm" — học sinh nhập Họ tên + Lớp để xem điểm, số câu đúng / sai của tất cả các bài đã làm
  function lookupLink() { return studentLink('X').replace(/thi\.html\?e=X&?/, 'diem.html?').replace(/\?$/, ''); }
  function lookupHtml() {
    const l = lookupLink(); if (!/^https?:/.test(l)) return '';
    return '<div class="hint" style="margin:10px 0 4px"><b>Link xem điểm</b> (dùng chung cho mọi đề, gửi 1 lần cho cả lớp) — học sinh nhập Họ tên + Lớp để xem lại điểm, số câu đúng / sai của tất cả các bài đã làm:</div>' +
      '<div class="linkbox"><input type="text" readonly value="' + esc(l) + '" id="lookVal"><button class="btn" id="btnCopyLook">Sao chép</button><a class="btn" href="' + esc(l) + '" target="_blank">Mở thử</a></div>';
  }
  function bindCopy() {
    const c = $('#btnCopyLook'); if (c) c.onclick = () => { const v = $('#lookVal'); v.select(); (navigator.clipboard ? navigator.clipboard.writeText(v.value) : Promise.reject()).then(() => toast('Đã sao chép link xem điểm', 'ok')).catch(() => { document.execCommand('copy'); toast('Đã sao chép link xem điểm', 'ok'); }); };
    bindCopy0();
  }
  function bindCopy0() { const b = $('#btnCopy'); if (b) b.onclick = () => { const v = $('#linkVal'); v.select(); (navigator.clipboard ? navigator.clipboard.writeText(v.value) : Promise.reject()).then(() => toast('Đã sao chép link', 'ok')).catch(() => { document.execCommand('copy'); toast('Đã sao chép link', 'ok'); }); }; }
  $('#btnSave').onclick = async () => {
    if (!needConn()) return;
    if (!banks.length) return toast('Chưa có ngân hàng câu hỏi', 'bad');
    const exam = buildExam();
    if (!QuizCore.buildPaper(exam, 'x').items.length) return toast('Đề chưa có câu nào', 'bad');
    const wErr = winSummary(); if (wErr) return toast(wErr, 'bad');
    if (EN) {
      const miss = []; draft.groups.forEach(g => { const b = banks.find(x => x.id === g.bankId); if (b) audioNeeds(b).forEach((_, k) => { if (!hasAud(b, k) && !miss.includes(k)) miss.push(k); }); });
      if (miss.length && !confirm('Còn ' + miss.length + ' file nghe chưa tải lên (' + miss.slice(0, 5).join(', ') + (miss.length > 5 ? '…' : '') + '). Học sinh sẽ không nghe được các câu đó. Vẫn lưu đề?')) return;
    }
    if (exam.settings.endAtTs && exam.settings.endAtTs < Date.now() && !confirm('Giờ kết thúc đã qua — học sinh sẽ không vào làm được. Vẫn lưu?')) return;
    $('#saveState').textContent = 'Đang lưu…'; $('#btnSave').disabled = true;
    try {
      const r = await api(conf().api, { action: 'saveExam', key: conf().key, exam });
      draft.id = r.examId; LS.set(K.draft, draft); fillForm();
      $('#saveState').textContent = 'Đã lưu lúc ' + fmtTime(Date.now());
      $('#linkOut').innerHTML = linkHtml(r.examId); bindCopy();
      toast('Đã lưu đề ' + r.examId, 'ok');
    } catch (e) { $('#saveState').textContent = ''; toast(e.message, 'bad'); }
    $('#btnSave').disabled = false;
  };

  /* ------------------------------- results ------------------------------- */
  let exams = [], cur = null, curExam = null, curData = null, refTimer = null;
  async function loadExams() {
    if (!conf().api || !conf().key) { $('#examTbl').innerHTML = '<tr><td>Chưa kết nối máy chủ — vào “Cài đặt máy chủ”.</td></tr>'; return; }
    $('#examTbl').innerHTML = '<tr><td class="muted">Đang tải…</td></tr>';
    try { exams = (await api(conf().api, { action: 'listExams', key: conf().key })).exams; }
    catch (e) { $('#examTbl').innerHTML = '<tr><td class="msg bad">' + esc(e.message) + '</td></tr>'; return; }
    if (!exams.length) { $('#examTbl').innerHTML = '<tr><td class="muted">Chưa có đề nào được lưu lên máy chủ.</td></tr>'; return; }
    $('#examTbl').innerHTML = '<tr><th>Mã đề</th><th>Tiêu đề</th><th>Lớp</th><th>Trạng thái</th><th class="num">Đã nộp</th><th>Cập nhật</th><th></th></tr>' +
      exams.map(x => '<tr><td class="mono">' + esc(x.id) + '</td><td>' + esc(x.title) + '</td><td>' + esc(x.lop) + '</td><td><span class="pill ' + (x.status === 'Mở' ? 'ok' : 'bad') + '">' + esc(x.status) + '</span></td><td class="num">' + x.submitted + '</td><td>' + fmtTime(x.updated) + '</td>' +
        '<td class="row" style="flex-wrap:nowrap"><button class="btn sm primary" data-res="' + esc(x.id) + '">Kết quả</button><button class="btn sm" data-link="' + esc(x.id) + '">Link</button><button class="btn sm" data-edit="' + esc(x.id) + '">Sửa</button><button class="btn sm danger" data-delx="' + esc(x.id) + '">Xóa</button></td></tr>').join('');
    $$('[data-res]').forEach(b => b.onclick = () => openResults(b.dataset.res));
    $$('[data-link]').forEach(b => b.onclick = () => { modal('<h2>Link làm bài</h2>' + linkHtml(b.dataset.link) + '<div class="right" style="margin-top:12px"><button class="btn" id="mClose">Đóng</button></div>'); bindCopy(); $('#mClose').onclick = closeModal; });
    $$('[data-edit]').forEach(b => b.onclick = () => editExam(b.dataset.edit));
    $$('[data-delx]').forEach(b => b.onclick = async () => {
      if (!confirm('Xóa đề ' + b.dataset.delx + '? (Kết quả đã nộp vẫn còn trong Google Sheet)')) return;
      try { await api(conf().api, { action: 'deleteExam', key: conf().key, examId: b.dataset.delx }); loadExams(); } catch (e) { toast(e.message, 'bad'); }
    });
  }
  function showLookBox() { const b = $('#lookBox'); if (b) { b.innerHTML = conf().api ? lookupHtml() : ''; bindCopy(); } }
  document.querySelectorAll('.tab[data-tab="results"]').forEach(t => t.addEventListener('click', showLookBox));
  setTimeout(showLookBox, 0);
  $('#btnReloadExams').onclick = loadExams;
  async function editExam(id) {
    try {
      const ex = (await api(conf().api, { action: 'getExam', key: conf().key, examId: id })).exam;
      if ((ex.kind === 'en') !== EN) {
        toast(ex.kind === 'en' ? 'Đây là đề Tiếng Anh — mở ở trang “Đề Tiếng Anh” để sửa' : 'Đây là đề môn học / mô đun — mở ở trang giáo viên chính để sửa', 'bad');
        setTimeout(() => { if (confirm('Mở trang ' + (ex.kind === 'en' ? 'Đề Tiếng Anh' : 'Môn học / Mô đun') + ' ngay?')) location.href = ex.kind === 'en' ? 'tienganh.html' : 'giaovien.html'; }, 300);
        return;
      }
      // nạp lại ngân hàng của đề vào máy nếu chưa có
      const ids = ex.banks.map(eb => {
        let b = banks.find(x => x.name === eb.name && x.questions.length === eb.questions.length);
        if (!b) {
          b = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: eb.name, file: '(tải từ đề ' + id + ')', addedAt: Date.now(),
            questions: eb.questions.map((q, i) => Object.assign({ n: i + 1, text: '' }, q, { disabled: false })), groups: eb.groups || [], audio: eb.audio || {} };
          if (eb.book) b.book = eb.book;
          banks.push(b);
        }
        return b.id;
      });
      await saveBanks();
      const info = Object.assign({}, ex.info);
      const opts = $$('#i_loai option').map(o => o.value);
      if (info.loai && !opts.includes(info.loai)) { info.loaiKhac = info.loai; info.loai = '__other'; }
      draft = { id: ex.id, info, groups: ex.groups.map(g => ({ bankId: ids[g.bank], pick: g.pick, count: g.count || '', range: g.range || '', list: g.list || '', sec: g.sec == null ? '' : g.sec, pts: g.pts == null ? '' : g.pts, shuffleOpts: g.shuffleOpts !== false, skill: g.skill || 'all' })), settings: ex.settings || {} };
      draft.info.title = ex.title;
      LS.set(K.draft, draft); fillForm(); showTab('build');
      $('#linkOut').innerHTML = linkHtml(ex.id); bindCopy();
      toast('Đang sửa đề ' + ex.id + ' — sửa xong bấm “Lưu đề lên máy chủ”', 'ok');
    } catch (e) { toast(e.message, 'bad'); }
  }
  async function openResults(id) {
    if ($('#exPolicy') && id !== cur) $('#exPolicy').value = '';
    cur = id; curExam = null;
    $('#resCard').classList.remove('hide');
    const x = exams.find(e => e.id === id) || {};
    $('#resTitle').textContent = x.title || id;
    $('#resSub').textContent = 'Mã đề ' + id + (x.lop ? ' · Lớp ' + x.lop : '');
    try { curExam = (await api(conf().api, { action: 'getExam', key: conf().key, examId: id })).exam; } catch (e) { toast(e.message, 'bad'); }
    await refreshResults();
    $('#resCard').scrollIntoView({ behavior: 'smooth' });
  }
  async function refreshResults() {
    if (!cur) return;
    try { curData = await api(conf().api, { action: 'results', key: conf().key, examId: cur }); }
    catch (e) { toast(e.message, 'bad'); return; }
    renderResults();
  }
  function sortVN(a, b) {
    const ta = String(a['Họ và tên'] || '').trim().split(/\s+/), tb = String(b['Họ và tên'] || '').trim().split(/\s+/);
    return (ta[ta.length - 1] || '').localeCompare(tb[tb.length - 1] || '', 'vi') || String(a['Họ và tên']).localeCompare(String(b['Họ và tên']), 'vi');
  }
  const stKey = (r) => QuizCore.normName(r['Họ và tên']) + '|' + QuizCore.normName(r['Lớp']);
  /** Gộp các lần làm của từng học sinh theo cách tính điểm giáo viên chọn */
  function aggregate(res, pol) {
    const st = (curExam && curExam.settings) || {}, policy = pol || st.scorePolicy || 'max';
    const map = new Map();
    res.forEach(r => { const k = stKey(r); if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
    const out = [];
    map.forEach(list => {
      list.sort((a, b) => (+a['Nộp bài'] || 0) - (+b['Nộp bài'] || 0));
      let pick;
      if (policy === 'last' || policy === 'avg') pick = list[list.length - 1];
      else if (policy === 'first') pick = list[0];
      else pick = list.reduce((a, b) => (+b['Điểm'] > +a['Điểm'] ? b : a), list[0]);
      const avg = QuizCore.round(list.reduce((a, b) => a + (+b['Điểm'] || 0), 0) / list.length, st.round || 0.1);
      const max = Math.max.apply(null, list.map(r => +r['Điểm'] || 0)), last = +list[list.length - 1]['Điểm'] || 0, first = +list[0]['Điểm'] || 0;
      const score = policy === 'avg' ? avg : +pick['Điểm'];
      out.push({ row: pick, score, count: list.length, list, avg, max, last, first, policy });
    });
    return out.sort((a, b) => sortVN(a.row, b.row));
  }
  /* ---- Nộp bài khi chưa đến nửa thời gian làm bài ---- */
  const limCache = new Map();
  function limOf(r) {
    if (!curExam) return 0;
    const st = curExam.settings || {};
    if (st.navMode === 'free') { if (st.freeTime !== 'total') return 0; if (+st.totalMin > 0) return Math.round(+st.totalMin * 60); }
    const k = cur + '|' + r['Mã lượt'];
    if (!limCache.has(k)) { let lim = 0; try { lim = QuizCore.totalLimit(st, QuizCore.buildPaper(curExam, JSON.parse(r['Chi tiết']).seed)) || 0; } catch (e) { lim = 0; } limCache.set(k, lim); }
    return limCache.get(k);
  }
  const isFast = (r) => { const lim = limOf(r), s = +r['Thời gian làm (giây)']; return lim > 0 && s >= 0 && s < lim / 2; };
  const origScore = (r) => r['Nộp sớm'] ? +r['Điểm gốc'] || 0 : +r['Điểm'] || 0;
  const vnNum = (v) => String(v).replace('.', ',');
  const FAST_TXT = { 'Cho 0 điểm': '0 điểm', 'Cho nửa điểm': 'nửa điểm', 'Giữ điểm': 'giữ điểm' };
  /** Hỏi giáo viên: 1) cho 0 điểm, 2) cho một nửa số điểm (hoặc giữ nguyên) */
  function askFast(rows) {
    if (!rows.length) return;
    const st = (curExam && curExam.settings) || {};
    const half = (v) => QuizCore.round(v / 2, st.round || 0.1);
    modal('<h2 style="margin:0">Nộp bài khi chưa đến nửa thời gian</h2>' +
      '<p class="muted" style="margin:6px 0 10px">' + (rows.length > 1 ? rows.length + ' em dưới đây' : 'Em dưới đây') + ' nộp bài khi chưa làm đến một nửa thời gian của bài. Thầy/cô cho bao nhiêu điểm?</p>' +
      '<div class="scroll" style="max-height:300px"><table class="tbl"><tr><th>Họ và tên</th><th>Lớp</th><th>Thời gian làm</th><th>Thời gian của bài</th><th class="num">Điểm bài làm</th><th class="num">Một nửa</th><th>Đang xử lý</th></tr>' +
      rows.map(r => '<tr><td><b>' + esc(r['Họ và tên']) + '</b></td><td>' + esc(r['Lớp']) + '</td><td>' + fmtDur(r['Thời gian làm (giây)']) + '</td><td>' + fmtDur(limOf(r)) + '</td><td class="num"><b>' + vnNum(origScore(r)) + '</b></td><td class="num">' + vnNum(half(origScore(r))) + '</td><td>' + (r['Nộp sớm'] ? esc(r['Nộp sớm']) : '<span class="pill warn">Chưa chọn</span>') + '</td></tr>').join('') + '</table></div>' +
      '<div class="row" style="margin-top:14px"><button class="btn danger" data-fm="zero">1 · Cho 0 điểm</button><button class="btn yel" data-fm="half">2 · Cho một nửa số điểm</button><button class="btn" data-fm="keep">Giữ nguyên điểm bài làm</button><span class="spacer"></span><button class="btn" id="mClose">Đóng</button></div>' +
      '<p class="hint">Điểm bài làm vẫn được giữ lại (cột Ghi chú); thầy/cô đổi lại cách cho điểm lúc nào cũng được.</p>');
    $('#mClose').onclick = closeModal;
    $$('#modalBody [data-fm]').forEach(b => b.onclick = async () => {
      $$('#modalBody [data-fm]').forEach(x => x.disabled = true);
      try {
        await api(conf().api, { action: 'fastScore', key: conf().key, attemptIds: rows.map(r => r['Mã lượt']), mode: b.dataset.fm });
        toast({ zero: 'Đã cho 0 điểm', half: 'Đã cho một nửa số điểm', keep: 'Đã giữ nguyên điểm bài làm' }[b.dataset.fm] + (rows.length > 1 ? ' (' + rows.length + ' em)' : ''), 'ok');
        closeModal(); refreshResults();
      } catch (e) { $$('#modalBody [data-fm]').forEach(x => x.disabled = false); toast(/không hợp lệ/i.test(e.message) ? 'Máy chủ đang chạy bản cũ — hãy dán Code.gs mới (bản 2.3) rồi Triển khai phiên bản mới.' : e.message, 'bad'); }
    });
  }
  const POLICY_TXT = { max: 'lần cao nhất', last: 'lần cuối', first: 'lần đầu', avg: 'trung bình các lần' };
  /** Cách tính điểm đang chọn ở tab Kết quả (ô "Điểm xuất ra"); để trống = theo cài đặt của đề */
  const expPol = () => ($('#exPolicy') && $('#exPolicy').value) || ((curExam && curExam.settings) || {}).scorePolicy || 'max';
  const isExtra = (r) => { const m = QuizCore.maxAttempts((curExam && curExam.settings) || {}); return m > 0 && (+r['Lần'] || 1) > m; };
  if ($('#exPolicy')) $('#exPolicy').onchange = () => { if (curData) renderResults(); };
  /* ---- v2.6: giờ bắt đầu / kết thúc, vào muộn, hết giờ kiểu nào, vi phạm gì lúc nào ---- */
  const toMs = (t) => { if (!t) return 0; const d = new Date(typeof t === 'number' || /^\d+$/.test(String(t)) ? +t : t); return isNaN(d) ? 0 : d.getTime(); };
  const p2 = (n) => String(n).padStart(2, '0');
  const hms = (t) => { const ms = toMs(t); if (!ms) return ''; const d = new Date(ms); return p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()); };
  const fmtTimeS = (t) => { const ms = toMs(t); if (!ms) return ''; const d = new Date(ms); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + hms(ms); };
  const lateRef = () => { const v = $('#exStart') && $('#exStart').value; return v ? toMs(v) : 0; };
  const lateGrace = () => Math.max(0, +(($('#exLate') || {}).value) || 0);
  /** Số phút vào muộn (chỉ xét lần làm thứ 1; 0 = không muộn) */
  const lateMin = (r) => { const ref = lateRef(), s0 = toMs(r['Bắt đầu']); if (!ref || !s0 || (+r['Lần'] || 1) > 1) return 0; const m = Math.floor((s0 - ref) / 60000); return m > lateGrace() ? m : 0; };
  /** Nhật ký vi phạm của bài: [[loại, câu (0-based), thời điểm], …] */
  const vlOf = (r) => { let d; try { d = JSON.parse(r['Chi tiết']); } catch (e) { return null; } if (d.vl) return d.vl; return Array.isArray(d.log) ? d.log.filter(e => e && e.v).map(e => [e.v, e.i == null ? null : e.i, e.t]) : null; };
  /** Ghi chú ghi rõ: vào muộn, hết giờ kiểu nào, tự nộp vì sao, vi phạm gì – lúc nào – ở câu nào */
  function explainNote(r) {
    const st = (curExam && curExam.settings) || {}, w = QuizCore.window(st), end = toMs(r['Nộp bài']), out = [];
    const lm = lateMin(r);
    if (lm) out.push('VÀO MUỘN ' + lm + ' phút: bắt đầu làm lúc ' + hms(r['Bắt đầu']) + ', giờ thi ' + hms(lateRef()) + (lateGrace() ? ' (cho phép muộn ' + lateGrace() + ' phút)' : ''));
    String(r['Ghi chú'] || '').split('; ').filter(Boolean).forEach(x => {
      if (x === 'Hết giờ làm bài') { const lim = limOf(r); out.push('Hết giờ làm bài: máy tự nộp lúc ' + hms(end) + (w.end && Math.abs(end - w.end) < 180000 ? ' (đến giờ kết thúc bài ' + hms(w.end) + ')' : lim ? ' (bài cho làm ' + fmtDur(lim).trim() + ')' : '')); }
      else if (x === 'Hết giờ' || x === 'Hết giờ câu cuối') out.push('Hết giờ của câu cuối (mỗi câu có đồng hồ riêng): máy tự nộp lúc ' + hms(end));
      else if (/^Tự nộp do vi phạm/.test(x)) out.push('BỊ TỰ NỘP vì vi phạm đủ ' + x.replace(/\D+/g, '') + ' lần, lúc ' + hms(end));
      else if (/^Vi phạm \d+ lần$/.test(x)) { /* ghi chi tiết bên dưới */ }
      else out.push(x);
    });
    const v = +r['Vi phạm'] || 0;
    if (v) { const vl = vlOf(r); out.push('VI PHẠM ' + v + ' lần' + (vl && vl.length ? ': ' + vl.map(e => e[0] + ' lúc ' + hms(e[2]) + (e[1] != null && e[1] !== '' ? ' (câu ' + (+e[1] + 1) + ')' : '')).join('; ') : '')); }
    return out.join('; ');
  }
  /** Điền sẵn giờ thi khi mở kết quả một đề: giờ mở đề, nếu không có thì giờ em vào sớm nhất */
  function initLateRef(res) {
    const el = $('#exStart'); if (!el || el.dataset.exam === cur) return;
    el.dataset.exam = cur;
    const st = (curExam && curExam.settings) || {}, w = QuizCore.window(st);
    let t = w.from || 0, src = 'giờ mở đề';
    if (!t) { const ss = res.filter(r => (+r['Lần'] || 1) === 1).map(r => toMs(r['Bắt đầu'])).filter(Boolean); if (ss.length) { t = Math.min.apply(null, ss); src = 'em vào sớm nhất'; } }
    if (t) { const d = new Date(t); el.value = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); } else el.value = '';
    if ($('#exStartSrc')) $('#exStartSrc').textContent = t ? '(tự lấy theo ' + src + ' — sửa nếu cần)' : '(chưa có giờ thi — nhập để xét vào muộn)';
  }
  ['exStart', 'exLate'].forEach(id => { if ($('#' + id)) $('#' + id).onchange = () => { if ($('#exStartSrc') && id === 'exStart') $('#exStartSrc').textContent = '(giáo viên nhập)'; if (curData) renderResults(); }; });
  function renderResults() {
    const res = (curData.results || []).slice().sort((a, b) => sortVN(a, b) || (+a['Nộp bài'] || 0) - (+b['Nộp bài'] || 0));
    initLateRef(res);
    const pol = expPol(), agg = aggregate(res, pol), aggEx = aggregate(res);
    const exSt = (curExam && curExam.settings) || {};
    if ($('#exPolicy')) $('#exPolicy').options[0].textContent = 'Theo cài đặt đề (' + POLICY_TXT[exSt.scorePolicy || 'max'] + ')';
    const multi = res.length > agg.length || QuizCore.maxAttempts(exSt) !== 1;
    const chosenIds = new Set(agg.map(a => a.row['Mã lượt']));
    const st = curExam ? curExam.status : (exams.find(e => e.id === cur) || {}).status;
    $('#btnToggle').textContent = st === 'Mở' ? 'Đóng đề (ngừng nhận bài)' : 'Mở lại đề';
    $('#btnToggle').className = 'btn sm ' + (st === 'Mở' ? 'danger' : '');
    const sc = agg.map(a => a.score).filter(v => !isNaN(v));
    const scale = (curExam && curExam.settings && curExam.settings.scale) || 10;
    const avg = sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : 0;
    $('#stats').innerHTML = [
      [multi ? 'Học sinh đã nộp (' + res.length + ' lượt)' : 'Đã nộp', agg.length], ['Đang làm', (curData.inProgress || []).length], ['Điểm trung bình lớp' + (multi ? ' (điểm mỗi em: ' + POLICY_TXT[pol] + ')' : ''), sc.length ? avg.toFixed(2) : '—'],
      ['Đạt ≥ ' + (scale / 2), sc.filter(v => v >= scale / 2).length + ' / ' + sc.length]
    ].map(s => '<div class="stat"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>').join('');
    const ip = curData.inProgress || [];
    $('#progressBox').innerHTML = ip.length ? '<div class="msg info" style="margin-top:12px"><b>Đang làm bài:</b> ' + ip.map(a => esc(a.hoTen) + ' (' + esc(a.lop) + ')' + (multi && a.lan ? ' lần ' + a.lan : '') + ' – câu ' + ((+a.idx || 0) + 1) + (a.violations ? ' <span class="pill bad">vi phạm ' + a.violations + '</span>' : '')).join(' · ') + '</div>' : '';
    // Nút vàng "Cho làm thêm" cho em dưới mức điểm
    const maxA0 = QuizCore.maxAttempts(exSt), extra = curData.extra || {};
    const rePt = exSt.reLow === false ? null : (exSt.reLowPt != null && exSt.reLowPt !== '' ? +exSt.reLowPt : scale / 2);
    const attK = (h, l, m) => QuizCore.normName(h) + '|' + QuizCore.normName(l) + '|' + QuizCore.normName(m);
    const ipK = new Set(ip.map(a => attK(a.hoTen, a.lop, a.mssv)));
    const reInfo = {}, lowList = [];
    if (rePt != null && maxA0 > 0) aggEx.forEach(a => {
      if (isNaN(a.score) || a.score >= rePt) return;
      const k = attK(a.row['Họ và tên'], a.row['Lớp'], a.row['MSSV']);
      const allowed = maxA0 + (+extra[k] || 0);
      const st2 = ipK.has(k) ? 'doing' : a.count < allowed ? 'granted' : 'low';
      reInfo[a.row['Mã lượt']] = { k, st: st2 };
      if (st2 === 'low') lowList.push({ k, name: a.row['Họ và tên'], score: a.score });
    });
    if (lowList.length) $('#progressBox').innerHTML += '<div class="msg relow" style="margin-top:12px"><b>⚠ ' + lowList.length + ' em dưới ' + String(rePt).replace('.', ',') + ' điểm:</b> ' + lowList.map(x => esc(x.name) + ' (' + String(x.score).replace('.', ',') + ')').join(', ') +
      '<div class="row" style="margin-top:8px"><button class="btn sm yel" id="reAll">Cho cả ' + lowList.length + ' em làm thêm 1 lần</button><span class="hint">hoặc bấm nút vàng ở từng dòng để chọn riêng em nào được làm thêm.</span></div></div>';
    const fastRows = res.filter(isFast), fastPend = fastRows.filter(r => !r['Nộp sớm']), fastIds = new Set(fastRows.map(r => r['Mã lượt']));
    if (fastPend.length) $('#progressBox').innerHTML += '<div class="msg relow" id="fastBox" style="margin-top:12px"><b>⏱ ' + fastPend.length + ' em nộp bài khi chưa đến nửa thời gian:</b> ' + fastPend.map(r => esc(r['Họ và tên']) + ' (' + fmtDur(r['Thời gian làm (giây)']).trim() + ' / ' + fmtDur(limOf(r)).trim() + ', ' + vnNum(r['Điểm']) + ' điểm)').join(', ') +
      '<div class="row" style="margin-top:8px"><button class="btn sm yel" id="fastAll">Chọn điểm cho ' + (fastPend.length > 1 ? 'cả ' + fastPend.length + ' em' : 'em này') + '</button><span class="hint"><b>1)</b> cho 0 điểm · <b>2)</b> cho một nửa số điểm — hoặc bấm nút <b>Nộp sớm?</b> ở từng dòng để chọn riêng từng em.</span></div></div>';
    const fastCell = (r) => !fastIds.has(r['Mã lượt']) ? '' : r['Nộp sớm'] ? '<button class="btn sm" data-fast="' + esc(r['Mã lượt']) + '" title="Nộp khi chưa đến nửa thời gian — điểm bài làm ' + vnNum(origScore(r)) + '. Bấm để đổi cách cho điểm">⏱ ' + (FAST_TXT[r['Nộp sớm']] || esc(r['Nộp sớm'])) + '</button>' : '<button class="btn sm yel" data-fast="' + esc(r['Mã lượt']) + '" title="Em nộp bài khi chưa đến nửa thời gian — bấm để chọn: cho 0 điểm hoặc một nửa số điểm">⏱ Nộp sớm?</button>';
    // Tên trùng nhau: đỏ = trùng tên mà đều là lần 1 (một người làm 2 lần dưới 2 lượt khác nhau); vàng = lần làm thứ 2 trở đi
    const lanOf = (r) => +r['Lần'] || 1, nmK = (r) => QuizCore.normName(r['Họ và tên']), firstCnt = {};
    res.forEach(r => { if (lanOf(r) === 1) firstCnt[nmK(r)] = (firstCnt[nmK(r)] || 0) + 1; });
    const dupCls = (r) => lanOf(r) >= 2 ? ' class="dupY" title="Lần làm thứ ' + lanOf(r) + ' của em này"' : firstCnt[nmK(r)] > 1 ? ' class="dupR" title="Trùng tên với một bài khác cũng ghi là lần 1 — có thể em này đã làm 2 lần (ghi khác lớp / MSSV)"' : '';
    if (res.some(r => dupCls(r))) $('#progressBox').innerHTML += '<div class="hint" style="margin-top:10px"><span class="dupR" style="padding:1px 8px;border-radius:5px">Tô đỏ</span> tên trùng nhau mà đều ghi lần 1 (có thể một em làm 2 lần) · <span class="dupY" style="padding:1px 8px;border-radius:5px">Tô vàng</span> lần làm thứ 2 trở đi.</div>';
    const reCell = (r) => { const x = reInfo[r['Mã lượt']]; if (!x) return ''; if (x.st === 'low') return '<button class="btn sm yel" data-re="' + esc(x.k) + '" title="Em dưới ' + rePt + ' điểm — bấm để cho em làm thêm 1 lần (giữ bài cũ)">Cho làm thêm</button>'; return '<span class="pill warn" title="Đã cho làm thêm">' + (x.st === 'doing' ? 'Đang làm lại' : 'Đã cho làm thêm') + '</span>'; };
    const grant = async (keys, who) => {
      if (!confirm('Cho ' + who + ' làm thêm 1 lần (đề trộn mới, bài cũ vẫn giữ)?')) return;
      try { await api(conf().api, { action: 'grantRetake', key: conf().key, examId: cur, keys }); toast('Đã cho ' + who + ' làm thêm 1 lần — em mở lại link đề để làm', 'ok'); refreshResults(); } catch (e) { toast(e.message, 'bad'); }
    };
    const hasEssay = res.some(r => r['Tự luận']);
    const skOf = (r) => { try { return JSON.parse(r['Kỹ năng'] || 'null') || null; } catch (e) { return null; } };
    const skCols = ['L', 'R', 'W', 'S'].filter(k => res.some(r => { const x = skOf(r); return x && x.s && x.s[k]; }));
    const hasToeic = res.some(r => { const x = skOf(r); return x && x.t && x.t.LR != null; });
    const skCell = (r) => { const x = skOf(r) || {}; return skCols.map(k => { const o = x.s && x.s[k]; return '<td class="num">' + (o ? (o.pending ? '<span class="pill warn" title="Chưa chấm ' + o.pending + ' câu">' + o.score + '*</span>' : o.score) : '—') + '</td>'; }).join('') + (hasToeic ? '<td class="num">' + (x.t && x.t.LR != null ? x.t.LR : '—') + '</td>' : ''); };
    $('#resTbl').innerHTML = '<tr><th class="num">STT</th><th>Họ và tên</th><th>Lớp</th><th>MSSV</th><th class="num">Điểm</th>' + (multi ? '<th class="num">Lần</th>' : '') + skCols.map(k => '<th class="num">' + SKN[k] + '</th>').join('') + (hasToeic ? '<th class="num" title="Quy đổi TOEIC tham khảo (Nghe + Đọc)">TOEIC</th>' : '') + '<th class="num">Đúng</th>' + (hasEssay ? '<th>Tự luận / Nói</th>' : '') + '<th>Thời gian làm</th><th class="num">Vi phạm</th><th>Bắt đầu</th><th>Kết thúc (nộp)</th><th>Ghi chú</th><th></th></tr>' +
      (res.length ? res.map((r, i) => '<tr' + (multi && !chosenIds.has(r['Mã lượt']) ? ' class="muted"' : '') + '><td class="num">' + (i + 1) + '</td><td' + dupCls(r) + '><b>' + esc(r['Họ và tên']) + '</b></td><td>' + esc(r['Lớp']) + '</td><td>' + esc(r['MSSV']) + '</td>' +
        '<td class="num"><b>' + esc(r['Điểm']) + '</b>' + (r['Nộp sớm'] && r['Nộp sớm'] !== 'Giữ điểm' ? ' <span class="hint" title="Điểm bài làm trước khi xử lý nộp sớm">(bài làm ' + vnNum(origScore(r)) + ')</span>' : '') + (multi && chosenIds.has(r['Mã lượt']) ? ' <span class="pill ok" title="Điểm được ghi nhận">' + (pol === 'avg' ? 'TB ' + vnNum(agg.find(a => a.row === r).score) : '✓') + '</span>' : '') + '</td>' + (multi ? '<td class="num">' + esc(r['Lần'] || '') + '</td>' : '') + skCell(r) + '<td class="num">' + esc(r['Số câu đúng']) + '/' + esc(r['Số câu TN']) + '</td>' +
        (hasEssay ? '<td>' + (r['Tự luận'] ? '<span class="pill ' + (/Chưa/.test(r['Tự luận']) ? 'warn' : 'ok') + '">' + esc(r['Tự luận']) + '</span>' : '') + '</td>' : '') +
        '<td>' + fmtDur(r['Thời gian làm (giây)']) + '</td><td class="num">' + (+r['Vi phạm'] ? '<span class="pill bad">' + r['Vi phạm'] + '</span>' : '0') + '</td><td style="white-space:nowrap">' + hms(r['Bắt đầu']) + (lateMin(r) ? ' <span class="pill bad" title="Vào muộn so với giờ thi">muộn ' + lateMin(r) + 'p</span>' : '') + '</td><td style="white-space:nowrap">' + hms(r['Nộp bài']) + '</td><td style="min-width:220px">' + esc(explainNote(r)) + '</td>' +
        '<td class="row" style="flex-wrap:nowrap">' + fastCell(r) + reCell(r) + '<button class="btn sm" data-see="' + esc(r['Mã lượt']) + '">' + (r['Tự luận'] ? 'Chấm / xem' : 'Xem bài') + '</button><button class="btn sm danger" data-redo="' + esc(r['Mã lượt']) + '" title="Xóa hẳn bài này để học sinh làm lại từ đầu">Xóa bài</button></td></tr>').join('')
        : '<tr><td colspan="13" class="muted">Chưa có bài nộp.</td></tr>');
    { // v3.9: AI chấm cả lớp
      let bar = $('#aiGradeBar'); if (!bar) { bar = document.createElement('div'); bar.id = 'aiGradeBar'; bar.className = 'row'; bar.style.margin = '6px 0'; $('#resTbl').parentNode.insertBefore(bar, $('#resTbl')); }
      const pend = res.filter(r => /Chưa/.test(r['Tự luận'] || ''));
      const anyEs = curExam && curExam.banks && Object.values(curExam.banks).some(b => (b.questions || []).some(q => q.type === 'essay'));
      bar.innerHTML = anyEs && pend.length ? '<button class="btn accent" id="aiGradeAll">🤖 AI chấm ' + pend.length + ' bài tự luận chưa chấm</button><span class="hint">Google Gemini chấm theo đáp án (đề chưa có đáp án thì AI tự lập đáp án), đọc cả ảnh bài làm; thầy/cô xem lại ở “Chấm / xem”.</span>' : '';
      if ($('#aiGradeAll')) $('#aiGradeAll').onclick = (e) => aiGradeAll(pend, e.target);
    }
    $$('[data-see]').forEach(b => b.onclick = () => seeAttempt(b.dataset.see));
    $$('[data-fast]').forEach(b => b.onclick = () => askFast(res.filter(r => r['Mã lượt'] === b.dataset.fast)));
    if ($('#fastAll')) $('#fastAll').onclick = () => askFast(fastPend);
    $$('[data-re]').forEach(b => b.onclick = () => { const x = lowList.find(y => y.k === b.dataset.re); grant([b.dataset.re], 'em ' + (x ? x.name : '')); });
    if ($('#reAll')) $('#reAll').onclick = () => grant(lowList.map(x => x.k), 'cả ' + lowList.length + ' em dưới ' + rePt + ' điểm');
    $$('[data-redo]').forEach(b => b.onclick = async () => {
      const r = res.find(x => x['Mã lượt'] === b.dataset.redo);
      if (!confirm('Xóa hẳn bài làm của ' + r['Họ và tên'] + ' (mất điểm lần này) để em làm lại?\n\nMuốn giữ bài cũ thì dùng nút vàng "Cho làm thêm".')) return;
      try { await api(conf().api, { action: 'deleteAttempt', key: conf().key, attemptId: b.dataset.redo }); refreshResults(); } catch (e) { toast(e.message, 'bad'); }
    });
  }
  /* v3.9: bài tự luận kèm ảnh — "[[ẢNH:mã]]" trong câu trả lời */
  function essSplit(a) { const imgs = []; const text = String(a || '').replace(/\n?\[\[ẢNH:([^\]]+)\]\]/g, (m, id) => { imgs.push(id); return ''; }); return { text: text.replace(/\s+$/, ''), imgs }; }
  const workCache = {};
  async function workImg(id) {
    if (workCache[id]) return workCache[id];
    let parts = 1; const chunks = []; let mime = 'image/jpeg';
    for (let k = 0; k < parts; k++) { const r = await api(conf().api, { action: 'speech', key: conf().key, id, part: k }); parts = r.parts; mime = r.mime || mime; chunks.push(r.b64); }
    const bin = chunks.map(b => Uint8Array.from(atob(b), c => c.charCodeAt(0)));
    const blob = new Blob(bin, { type: mime });
    const b64 = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
    return (workCache[id] = { url: URL.createObjectURL(blob), mime, b64 });
  }
  const hasEssayQ = (paper) => paper.items.some(it => curExam.banks[it.b].questions[it.q].type === 'essay');
  /** AI chấm các câu tự luận của một bài → { idx: {score, comment, read} } */
  async function aiGradeAttempt(det, paper, onProg) {
    const todo = paper.items.map((it, i) => i).filter(i => curExam.banks[paper.items[i].b].questions[paper.items[i].q].type === 'essay');
    const out = {};
    for (let k = 0; k < todo.length; k++) {
      const i = todo[k], it = paper.items[i], q = curExam.banks[it.b].questions[it.q], ea = essSplit((det.d[i] || [])[2]);
      onProg && onProg(k + 1, todo.length);
      if (!ea.text.trim() && !ea.imgs.length) { out[i] = { score: 0, comment: 'Bỏ trống.' }; continue; }
      const imgs = []; for (const id of ea.imgs) { try { const im = await workImg(id); imgs.push({ mime: im.mime, b64: im.b64 }); } catch (e) { /* ảnh lỗi — chấm phần còn lại */ } }
      out[i] = await QuizAI.gradeEssay({ stem: q.stem, answer: q.answer, max: it.pts, text: ea.text, imgs });
    }
    return out;
  }
  /** v3.9: AI chấm tất cả bài còn câu tự luận chưa chấm, lưu điểm luôn */
  async function aiGradeAll(list, btn) {
    if (!window.QuizAI || !QuizAI.hasKey()) { toast('Chưa có mã Google Gemini — thêm ở tab 🤖 AI soạn đề → ⚙️ Mã AI', 'warn'); return window.QuizAI && QuizAI.openKey(); }
    if (!confirm('Google Gemini sẽ chấm câu tự luận của ' + list.length + ' bài chưa chấm (đọc cả ảnh bài làm) và LƯU ĐIỂM luôn.\nThầy/cô vẫn xem lại và sửa điểm được ở nút "Chấm / xem".\n\nTiếp tục?')) return;
    btn.disabled = true; let ok = 0, bad = 0;
    for (let n = 0; n < list.length; n++) {
      const r = list[n];
      btn.textContent = '🤖 AI đang chấm bài ' + (n + 1) + '/' + list.length + '…';
      try {
        const det = JSON.parse(r['Chi tiết']); let sc = {}; try { sc = JSON.parse(r['Điểm TL'] || '{}'); } catch (e) { sc = {}; }
        const paper = QuizCore.buildPaper(curExam, det.seed);
        const res = await aiGradeAttempt(det, paper);
        Object.keys(res).forEach(i => { if (sc[i] == null) sc[i] = res[i].score; });
        await api(conf().api, { action: 'gradeEssay', key: conf().key, attemptId: r['Mã lượt'], scores: sc });
        ok++;
      } catch (e) { bad++; if (e.message === 'NOKEY') break; }
    }
    toast('🤖 AI đã chấm ' + ok + ' bài' + (bad ? ', ' + bad + ' bài chưa chấm được' : ''), bad ? 'warn' : 'ok');
    refreshResults();
  }
  function seeAttempt(aid) {
    const r = curData.results.find(x => x['Mã lượt'] === aid);
    if (!r || !curExam) return;
    let det; try { det = JSON.parse(r['Chi tiết']); } catch (e) { return toast('Không đọc được chi tiết bài làm', 'bad'); }
    let scores = {}; try { scores = JSON.parse(r['Điểm TL'] || '{}'); } catch (e) { scores = {}; }
    const paper = QuizCore.buildPaper(curExam, det.seed);
    let lastGrp = null;
    const html = paper.items.map((it, i) => {
      const bk = curExam.banks[it.b], q = bk.questions[it.q], d = det.d[i] || [];
      let gHead = '';
      if (it.grp && it.grp !== lastGrp) { const gr = (bk.groups || [])[q.g] || {}; gHead = '<div class="gprev"><b>' + esc(gr.title || 'Đoạn dùng chung') + '</b>' + (gr.audio ? ' <span class="pill">🎧 ' + esc(gr.audio) + '</span>' : '') + (gr.stem ? '<div class="gstem">' + gr.stem + '</div>' : '') + '</div>'; }
      lastGrp = it.grp || null;
      let body;
      if (bk.book && q.type === 'mc') {
        const chosen = d[2] || [];
        return '<div class="krow2"><b>' + q.num + '</b><span class="hint">P' + q.part + '</span>' + q.options.map((_, oi) => '<span class="kb' + (q.correct.includes(oi) ? ' on' : '') + (chosen.includes(oi) && !q.correct.includes(oi) ? ' badc' : '') + '">' + L[oi] + '</span>').join('') + (chosen.length ? (d[3] ? ' <span class="pill ok">Đúng</span>' : ' <span class="pill bad">Sai</span>') : ' <span class="pill warn">Bỏ trống</span>') + '</div>';
      }
      if (q.type === 'mc') {
        const chosen = d[2] || [];
        body = q.options.map((o, oi) => '<div class="opt' + (q.correct.includes(oi) ? ' ok' : '') + '">' + L[oi] + ') ' + o + (q.correct.includes(oi) ? ' ✓' : '') + (chosen.includes(oi) ? ' <span class="pill ' + (q.correct.includes(oi) ? 'ok' : 'bad') + '">HS chọn</span>' : '') + '</div>').join('') + (chosen.length ? '' : '<div class="pill warn">Không trả lời</div>');
      } else if (q.type === 'fill') {
        const given = d[2] || [], oks = d[3] || [];
        body = '<div>' + q.stem.replace(/<span class="blank" data-b="(\d+)">[^<]*<\/span>/g, (m, k) => { k = +k; return '<span class="fillans ' + (oks[k] ? 'ok' : 'bad') + '">' + (esc(given[k] || '') || '(trống)') + '</span>' + (oks[k] ? '' : ' <span class="fillans ok">→ ' + esc(q.blanks[k].join(q.blanks[k].some(x => x.indexOf('/') >= 0) ? ' | ' : ' / ')) + '</span>'); }) + '</div>';
      } else if (q.type === 'speak') {
        const rec = d[2] && d[2].rec;
        body = (q.answer ? '<div class="hint"><b>Tiêu chí chấm:</b> ' + q.answer + '</div>' : '') +
          (rec ? '<div class="row" style="margin:6px 0"><button class="btn sm primary" data-play="' + esc(rec) + '">▶ Nghe bài nói' + (d[2].dur ? ' (' + Math.round(d[2].dur) + ' giây)' : '') + '</button><span class="hint" data-pst="' + esc(rec) + '"></span><a class="hint" target="_blank" rel="noopener" href="https://drive.google.com/file/d/' + esc(rec) + '/view">Mở trong Google Drive</a></div>' : '<div class="pill warn">Không có bản ghi âm</div>') +
          '<div class="row"><label style="margin:0">Điểm câu này (tối đa ' + it.pts + '):</label><input type="number" class="mini" min="0" max="' + it.pts + '" step="0.25" data-es="' + i + '" value="' + (scores[i] != null ? scores[i] : '') + '"></div>';
      } else {
        const ea = essSplit(d[2]);
        body = (q.answer ? '<div class="hint"><b>Đáp án gợi ý:</b> ' + q.answer + '</div>' : '') +
          '<div class="msg info" style="white-space:pre-wrap">' + (esc(ea.text) || (ea.imgs.length ? '<i>(chỉ gửi ảnh)</i>' : '<i>(bỏ trống)</i>')) + '</div>' + (EN && ea.text ? '<div class="hint">' + ea.text.trim().split(/\s+/).filter(Boolean).length + ' từ</div>' : '') +
          (ea.imgs.length ? '<div class="workimgs" data-wimgs="' + esc(ea.imgs.join(',')) + '"><span class="hint">📷 ' + ea.imgs.length + ' ảnh bài làm — đang tải…</span></div>' : '') +
          '<div class="aigrade hide" data-aig="' + i + '"></div>' +
          '<div class="row"><label style="margin:0">Điểm câu này (tối đa ' + it.pts + '):</label><input type="number" class="mini" min="0" max="' + it.pts + '" step="0.25" data-es="' + i + '" value="' + (scores[i] != null ? scores[i] : '') + '"></div>';
      }
      return gHead + '<div class="qprev' + (it.grp ? ' ing' : '') + '"><div class="head"><b>Câu ' + (i + 1) + '</b>' + (q.skill ? '<span class="pill">' + SKN[q.skill] + '</span>' : '') + '<span class="pill">' + it.pts + ' điểm</span>' + (q.type === 'speak' ? '<span class="pill">Nói (ghi âm)</span>' : q.type === 'mc' ? '<span class="pill ' + (d[3] ? 'ok' : 'bad') + '">' + (d[3] ? 'Đúng' : 'Sai') + '</span>' : q.type === 'fill' ? '<span class="pill ' + ((d[3] || []).every(Boolean) ? 'ok' : 'bad') + '">Điền khuyết: đúng ' + (d[3] || []).filter(Boolean).length + '/' + q.blanks.length + '</span>' : '<span class="pill">Tự luận</span>') + '</div>' + (q.type === 'fill' ? '' : '<div>' + q.stem + '</div>') + body + '</div>';
    }).join('');
    const hasEs = paper.items.some(it => ['essay', 'speak'].includes(curExam.banks[it.b].questions[it.q].type));
    modal('<div class="row"><div><h2 style="margin:0">' + esc(r['Họ và tên']) + ' — ' + esc(r['Lớp']) + '</h2><div class="muted">Điểm: <b>' + esc(r['Điểm']) + '</b> · Đúng ' + r['Số câu đúng'] + '/' + r['Số câu TN'] + ' câu tự chấm (trắc nghiệm, điền khuyết)</div></div><span class="spacer"></span>' +
      (hasEssayQ(paper) ? '<button class="btn" id="mAiGrade" title="Google Gemini chấm các câu tự luận theo đáp án (đọc cả ảnh bài làm); thầy/cô xem lại rồi bấm Lưu">🤖 Chấm bằng AI</button>' : '') +
      (hasEs ? '<button class="btn primary" id="mSaveEs">Lưu điểm ' + (EN ? 'Viết / Nói' : 'tự luận') + '</button>' : '') + '<button class="btn" id="mClose">Đóng</button></div>' + html);
    // v3.9: ảnh bài làm (riêng tư) tải qua máy chủ
    $$('#modalBody [data-wimgs]').forEach(async box => {
      const ids = box.dataset.wimgs.split(',').filter(Boolean); const out = [];
      for (const id of ids) { try { const im = await workImg(id); out.push('<a href="' + im.url + '" target="_blank" rel="noopener"><img src="' + im.url + '" alt="Ảnh bài làm"></a>'); } catch (e) { out.push('<span class="pill warn">Không tải được ảnh: ' + esc(e.message) + '</span> <a class="hint" target="_blank" rel="noopener" href="https://drive.google.com/file/d/' + esc(id) + '/view">Mở trong Drive</a>'); } }
      box.innerHTML = out.join('');
    });
    if ($('#mAiGrade')) $('#mAiGrade').onclick = async (e) => {
      const btn = e.target;
      if (!window.QuizAI || !QuizAI.hasKey()) { toast('Chưa có mã Google Gemini — thêm ở tab 🤖 AI soạn đề → ⚙️ Mã AI', 'warn'); return window.QuizAI && QuizAI.openKey(); }
      btn.disabled = true;
      try {
        const res = await aiGradeAttempt(det, paper, (k, n) => { btn.textContent = '🤖 Đang chấm ' + k + '/' + n + '…'; });
        Object.keys(res).forEach(i => {
          const inp = $('#modalBody [data-es="' + i + '"]'); if (inp) inp.value = res[i].score;
          const c = $('#modalBody [data-aig="' + i + '"]'); if (c) { c.classList.remove('hide'); c.innerHTML = '🤖 <b>AI cho ' + res[i].score + ' điểm.</b> ' + esc(res[i].comment) + (res[i].read ? '<div class="hint">Đọc từ ảnh: ' + esc(res[i].read) + '</div>' : ''); }
        });
        btn.textContent = '✓ AI đã chấm — xem lại rồi bấm Lưu';
      } catch (er) { btn.disabled = false; btn.textContent = '🤖 Chấm bằng AI'; toast('AI chưa chấm được: ' + (er.message === 'NOKEY' ? 'chưa có mã Gemini' : er.message), 'bad'); }
    };
    $('#mClose').onclick = () => { $$('#modalBody audio').forEach(a => a.pause()); closeModal(); };
    $$('[data-play]').forEach(btn => btn.onclick = async () => {
      const id = btn.dataset.play, st = document.querySelector('[data-pst="' + id + '"]');
      btn.disabled = true; st.textContent = 'Đang tải bản ghi âm…';
      try {
        let parts = 1, chunks = [], mime = 'audio/webm';
        for (let k = 0; k < parts; k++) { const r = await api(conf().api, { action: 'speech', key: conf().key, id, part: k }); parts = r.parts; mime = r.mime || mime; chunks.push(Uint8Array.from(atob(r.b64), c => c.charCodeAt(0))); }
        const url = URL.createObjectURL(new Blob(chunks, { type: mime }));
        const au = document.createElement('audio'); au.controls = true; au.src = url; au.style.cssText = 'width:100%;margin-top:4px';
        btn.parentNode.after(au); btn.remove(); st.textContent = ''; au.play().catch(() => {});
      } catch (e) { btn.disabled = false; st.textContent = e.message; }
    });
    if (hasEs) $('#mSaveEs').onclick = async () => {
      const sc = {}; $$('[data-es]').forEach(inp => { if (inp.value.trim() !== '') sc[inp.dataset.es] = +inp.value; });
      try { const x = await api(conf().api, { action: 'gradeEssay', key: conf().key, attemptId: aid, scores: sc }); toast('Đã lưu — điểm mới: ' + x.score, 'ok'); closeModal(); refreshResults(); } catch (e) { toast(e.message, 'bad'); }
    };
  }
  $('#btnRefresh').onclick = refreshResults;
  $('#btnToggle').onclick = async () => {
    const st = curExam ? curExam.status : 'Mở';
    try { const r = await api(conf().api, { action: 'setStatus', key: conf().key, examId: cur, status: st === 'Mở' ? 'Đóng' : 'Mở' }); if (curExam) curExam.status = r.status; toast('Đề ' + cur + ': ' + r.status, 'ok'); renderResults(); loadExams(); } catch (e) { toast(e.message, 'bad'); }
  };
  refTimer = setInterval(() => { if ($('#autoRef').checked && cur && $('#sec-results').classList.contains('on') && !$('#modal').classList.contains('on')) refreshResults(); }, 20000);

  /* ------------------------------- Xuất Excel ------------------------------- */
  $('#btnExport').onclick = () => {
    if (!curData) return;
    const res = (curData.results || []).slice().sort(sortVN);
    const ex = curExam || {}; const info = ex.info || {}; const st = ex.settings || {};
    // STT là công thức => tự đánh lại khi giáo viên xóa bớt hàng; KT = khóa tên (cột ẩn) để tô màu tên trùng
    const STT = (i) => ({ f: 'ROW()-ROW($A$1)', v: i + 1, s: 4 }), KT = (r) => ({ v: QuizCore.normName(r['Họ và tên']), s: 2 });
    const H = (v) => ({ v, s: 1 }), C = (v) => ({ v, s: 2 }), N1 = (v) => ({ v: v === '' || v == null ? '' : +v, s: 3 }), N = (v) => ({ v: v === '' || v == null ? '' : +v, s: 4 });
    const pol = expPol(), agg = aggregate(res, pol), maxA = QuizCore.maxAttempts(st);
    const vn = (v) => String(v).replace('.', ',');
    const lanTxt = (r) => 'Lần ' + (+r['Lần'] || 1) + (isExtra(r) ? ' (làm thêm)' : '');
    // Điểm từng lần: "L1: 4,5 · L2 (làm thêm): 7"
    const scoresTxt = (a) => a.list.map(r => 'L' + (+r['Lần'] || 1) + (isExtra(r) ? ' (làm thêm)' : '') + ': ' + vn(+r['Điểm'] || 0)).join(' · ');
    const lanShort = (r) => 'lần ' + (+r['Lần'] || 1) + (isExtra(r) ? ', làm thêm' : '');
    const howTxt = (a) => a.count < 2 ? 'Làm 1 lần' : pol === 'avg' ? 'Trung bình ' + a.count + ' lần = (' + a.list.map(r => vn(+r['Điểm'] || 0)).join(' + ') + ') / ' + a.count + ' = ' + vn(a.avg) : pol === 'max' ? 'Lần cao nhất trong ' + a.count + ' lần (' + lanShort(a.row) + ')' : pol === 'last' ? 'Lần cuối trong ' + a.count + ' lần (' + lanShort(a.row) + ')' : 'Lần đầu trong ' + a.count + ' lần';
    // Ghi chú đầy đủ: cách tính điểm + ghi chú / vi phạm / làm thêm của từng lần
    const noteTxt = (a) => {
      if (a.count < 2) { const r = a.list[0]; return [isExtra(r) ? 'Lần làm thêm' : '', explainNote(r)].filter(Boolean).join('; '); }
      const per = a.list.map(r => { const x = explainNote(r); return lanTxt(r) + ' (' + hms(r['Bắt đầu']) + ' → ' + hms(r['Nộp bài']) + '): ' + vn(+r['Điểm'] || 0) + ' điểm' + (x ? ' — ' + x : ''); });
      return 'Điểm ghi nhận: ' + howTxt(a) + '. ' + per.join(' | ');
    };
    const rows1 = [[H('STT'), H('Họ và tên'), H('Lớp'), H('MSSV'), H('Điểm'), H('Số câu đúng'), H('Số câu TN'), H('Điểm TL đạt'), H('Tự luận'), H('Thời gian làm'), H('Vi phạm'), H('Bắt đầu làm'), H('Kết thúc (nộp bài)'), H('Vào muộn (phút)'), H('Ghi chú'), H('Mã đề'), H('Số lần làm'), H('Điểm các lần'), H('Điểm TB các lần'), H('Điểm cao nhất'), H('Điểm lần cuối'), H('Cách tính điểm')]];
    const skOfX = (r) => { try { return JSON.parse(r['Kỹ năng'] || 'null') || {}; } catch (e) { return {}; } };
    const xCols = ['L', 'R', 'W', 'S'].filter(k => res.some(r => { const x = skOfX(r); return x.s && x.s[k]; }));
    const xToeic = res.some(r => { const x = skOfX(r); return x.t && x.t.LR != null; });
    xCols.forEach(k => rows1[0].push(H(SKN[k] + ' (thang 10)')));
    if (xToeic) ['TOEIC Nghe', 'TOEIC Đọc', 'TOEIC Nghe+Đọc'].forEach(h => rows1[0].push(H(h)));
    agg.forEach((a, i) => { const r = a.row, x = skOfX(r); rows1.push([STT(i), C(r['Họ và tên']), C(r['Lớp']), C(r['MSSV']), N1(a.score), N(r['Số câu đúng']), N(r['Số câu TN']), N1(r['Điểm TL đạt']), C(r['Tự luận']), C(fmtDur(r['Thời gian làm (giây)'])), N(r['Vi phạm']), C(fmtTimeS(r['Bắt đầu'])), C(fmtTimeS(r['Nộp bài'])), N(lateMin(a.list[0]) || ''), C(noteTxt(a)), C(r['Mã đề']), N(a.count), C(scoresTxt(a)), N1(a.avg), N1(a.max), N1(a.last), C(howTxt(a))].concat(xCols.map(k => N1(x.s && x.s[k] ? x.s[k].score : ''))).concat(xToeic ? [N(x.t ? x.t.L : ''), N(x.t ? x.t.R : ''), N(x.t ? x.t.LR : '')] : []).concat([KT(r)])); });
    rows1[0].push(H('Khóa tên'));
    const kc1 = QA.colName(rows1[0].length - 1), n1 = Math.max(2, rows1.length), last1 = QA.colName(rows1[0].length - 2);
    const hc = (rows, h) => QA.colName(rows[0].findIndex(c => c.v === h));
    const lan1 = hc(rows1, 'Số lần làm'), late1 = hc(rows1, 'Vào muộn (phút)'), vp1 = hc(rows1, 'Vi phạm');
    const cf1 = [{ ref: 'A2:' + last1 + n1, dxf: 0, formula: 'AND($' + lan1 + '2=1,COUNTIF($' + kc1 + '$2:$' + kc1 + '$' + n1 + ',$' + kc1 + '2)>1)' }, { ref: 'A2:' + last1 + n1, dxf: 1, formula: 'AND(ISNUMBER($' + lan1 + '2),$' + lan1 + '2>=2)' },
      { ref: late1 + '2:' + late1 + n1, dxf: 0, formula: 'AND(ISNUMBER(' + late1 + '2),' + late1 + '2>0)' }, { ref: vp1 + '2:' + vp1 + n1, dxf: 0, formula: 'AND(ISNUMBER(' + vp1 + '2),' + vp1 + '2>0)' }];
    const rowsAll = [[H('STT'), H('Họ và tên'), H('Lớp'), H('MSSV'), H('Lần'), H('Điểm'), H('Số câu đúng'), H('Số câu TN'), H('Thời gian làm'), H('Vi phạm'), H('Bắt đầu làm'), H('Kết thúc (nộp bài)'), H('Vào muộn (phút)'), H('Ghi chú'), H('Khóa tên')]];
    res.slice().sort((a, b) => sortVN(a, b) || (+a['Nộp bài'] || 0) - (+b['Nộp bài'] || 0)).forEach((r, i) => rowsAll.push([STT(i), C(r['Họ và tên']), C(r['Lớp']), C(r['MSSV']), N(r['Lần'] || 1), N1(r['Điểm']), N(r['Số câu đúng']), N(r['Số câu TN']), C(fmtDur(r['Thời gian làm (giây)'])), N(r['Vi phạm']), C(fmtTimeS(r['Bắt đầu'])), C(fmtTimeS(r['Nộp bài'])), N(lateMin(r) || ''), C([isExtra(r) ? 'Lần làm thêm' : '', explainNote(r)].filter(Boolean).join('; ')), KT(r)]));
    const nA = Math.max(2, rowsAll.length);
    const kA = hc(rowsAll, 'Khóa tên'), lastA = QA.colName(rowsAll[0].length - 2), lateA = hc(rowsAll, 'Vào muộn (phút)'), vpA = hc(rowsAll, 'Vi phạm');
    const cfA = [{ ref: 'A2:' + lastA + nA, dxf: 0, formula: 'AND($E2=1,COUNTIFS($' + kA + '$2:$' + kA + '$' + nA + ',$' + kA + '2,$E$2:$E$' + nA + ',1)>1)' }, { ref: 'A2:' + lastA + nA, dxf: 1, formula: 'AND(ISNUMBER($E2),$E2>=2)' },
      { ref: lateA + '2:' + lateA + nA, dxf: 0, formula: 'AND(ISNUMBER(' + lateA + '2),' + lateA + '2>0)' }, { ref: vpA + '2:' + vpA + nA, dxf: 0, formula: 'AND(ISNUMBER(' + vpA + '2),' + vpA + '2>0)' }];
    const rows2 = [[{ v: 'THÔNG TIN BÀI KIỂM TRA / BÀI THI', s: 5 }], [],
      ['Tiêu đề', ex.title || ''], ['Loại bài', info.loai || ''], [(info.hinhThuc || 'Môn học/Mô đun'), info.mon || ''], ['Nội dung', info.noiDung || ''],
      ['Lớp', info.lop || ''], ['Khóa', info.khoa || ''], ['Lần thi', info.lan || ''], ['Ngày', info.ngay || ''], ['Giáo viên', info.gv || ''], ['Mã đề', cur],
      ['Thang điểm', st.scale || 10], ['Số học sinh đã nộp', agg.length], ['Tổng số lượt nộp', res.length],
      ['Số lần được làm', QuizCore.maxAttempts(st) ? QuizCore.maxAttempts(st) : 'Không giới hạn (luyện tập)'], ['Điểm ghi nhận (cột Điểm)', POLICY_TXT[pol] + (pol !== (st.scorePolicy || 'max') ? ' — chọn lúc xuất (đề cài: ' + POLICY_TXT[st.scorePolicy || 'max'] + ')' : '')],
      ['Các cột điểm khác', 'Sheet KetQua có đủ: Điểm các lần, Điểm TB các lần, Điểm cao nhất, Điểm lần cuối, Cách tính điểm — tính cả các lần làm thêm.'],
      ['Lần làm thêm', maxA > 0 ? 'Lần thứ ' + (maxA + 1) + ' trở đi (giáo viên bấm "Cho làm thêm"), được ghi "(làm thêm)".' : 'Đề không giới hạn số lần làm.'],
      ['Bắt đầu vào làm', st.openFromTs ? fmtTime(st.openFromTs) : ''], ['Hết giờ vào làm', st.openToTs ? fmtTime(st.openToTs) : ''], ['Kết thúc bài', st.endAtTs ? fmtTime(st.endAtTs) : ''], ['Xuất lúc', fmtTime(Date.now())],
      ['Tô đỏ', 'Tên trùng nhau mà số lần làm là 1 — có thể một người đã làm 2 lần (ghi khác lớp / MSSV). Xóa bớt hàng trùng thì hết đỏ.'],
      ['Tô vàng', 'Số lần làm từ 2 trở lên.'],
      ['Giờ thi (xét vào muộn)', lateRef() ? fmtTimeS(lateRef()) + (lateGrace() ? ' — cho phép muộn ' + lateGrace() + ' phút' : '') : 'Không xét (chưa nhập giờ thi)'],
      ['Vào muộn (phút)', 'Số phút em bắt đầu làm (lần 1) sau giờ thi, quá mức cho phép; ô có số được tô đỏ.'],
      ['"Hết giờ làm bài"', 'Hết tổng thời gian của bài hoặc đến giờ kết thúc bài: máy tự nộp (ghi kèm giờ tự nộp).'],
      ['"Hết giờ của câu cuối"', 'Đề cài mỗi câu có đồng hồ riêng: câu cuối hết giờ nên máy tự nộp.'],
      ['"VI PHẠM"', 'Ghi rõ từng lần: Rời cửa sổ / Chuyển ứng dụng – tab / Thoát toàn màn hình / Chụp màn hình / In trang, lúc mấy giờ, ở câu nào. Ô Vi phạm > 0 được tô đỏ.'], ['Cột STT', 'Tự đánh lại số thứ tự khi xóa bớt hàng.'], [],
      [{ v: 'Phần mềm được tạo bởi Lê Duy Nam — Giảng viên Trường Cao đẳng Dầu khí', s: 6 }]];
    const rows3 = [[H('Họ và tên'), H('Lớp'), H('Lần'), H('Câu'), H('Loại'), H('Nội dung câu hỏi'), H('HS chọn / trả lời'), H('Đáp án'), H('Kết quả')]];
    const strip = (h) => String(h || '').replace(/<img[^>]*>/g, '[CT]').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();
    if (curExam) res.forEach(r => {
      let det; try { det = JSON.parse(r['Chi tiết']); } catch (e) { return; }
      const paper = QuizCore.buildPaper(curExam, det.seed);
      paper.items.forEach((it, i) => {
        const q = curExam.banks[it.b].questions[it.q], d = det.d[i] || [];
        if (q.type === 'speak') rows3.push([C(r['Họ và tên']), C(r['Lớp']), N(r['Lần'] || 1), N(i + 1), C('Nói'), C(strip(q.stem).slice(0, 300)), C(d[2] && d[2].rec ? 'https://drive.google.com/file/d/' + d[2].rec + '/view' : '(không ghi âm)'), C(strip(q.answer).slice(0, 300)), C('')]);
        else if (q.type === 'fill') rows3.push([C(r['Họ và tên']), C(r['Lớp']), N(r['Lần'] || 1), N(i + 1), C('ĐK'), C(strip(q.stem).slice(0, 300)), C((d[2] || []).map((x, k) => '(' + (k + 1) + ') ' + (x || '—')).join('; ')), C(q.blanks.map((a, k) => '(' + (k + 1) + ') ' + a.join(a.some(x => x.indexOf('/') >= 0) ? ' | ' : '/')).join('; ')), C((d[3] || []).filter(Boolean).length + '/' + q.blanks.length + ' đúng')]);
        else if (q.type === 'mc') rows3.push([C(r['Họ và tên']), C(r['Lớp']), N(r['Lần'] || 1), N(q.num || i + 1), C(q.part ? 'Part ' + q.part : 'TN'), C(strip(q.stem).slice(0, 300)), C((d[2] || []).map(x => L[x]).join(', ') || '(bỏ trống)'), C(q.correct.map(x => L[x]).join(', ')), C(d[3] ? 'Đúng' : 'Sai')]);
        else rows3.push([C(r['Họ và tên']), C(r['Lớp']), N(r['Lần'] || 1), N(i + 1), C('TL'), C(strip(q.stem).slice(0, 300)), C(String(d[2] || '').slice(0, 3000)), C(strip(q.answer).slice(0, 500)), C('')]);
      });
    });
    const blob = buildXlsx([
      { name: 'KetQua', rows: rows1, cols: [6, 28, 14, 14, 8, 11, 10, 10, 16, 16, 9, 20, 20, 10, 60, 10, 10, 30, 12, 12, 12, 40].concat(rows1[0].slice(22, -1).map(() => 12)).concat([{ w: 20, hidden: true }]), freeze: 1, cf: cf1 },
      { name: 'TatCaLanLam', rows: rowsAll, cols: [6, 28, 14, 14, 6, 8, 11, 10, 16, 9, 20, 20, 10, 60, { w: 20, hidden: true }], freeze: 1, cf: cfA },
      { name: 'ThongTin', rows: rows2, cols: [22, 70] },
      { name: 'ChiTiet', rows: rows3, cols: [26, 12, 6, 6, 6, 60, 20, 12, 9], freeze: 1 }
    ]);
    const safe = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    download(blob, 'KetQua_' + [safe(info.mon), safe(info.lop), cur].filter(Boolean).join('_') + '.xlsx');
  };

  /* ------------------------------- sao lưu ------------------------------- */
  $('#btnBackup').onclick = () => download(new Blob([JSON.stringify({ app: 'quizapp', banks, draft })], { type: 'application/json' }), 'SaoLuu_NganHang_' + new Date().toISOString().slice(0, 10) + '.json');
  $('#restoreIn').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j.banks) throw new Error('File không đúng định dạng sao lưu');
      j.banks.forEach(b => { if (!banks.some(x => x.id === b.id)) banks.push(b); });
      if (j.draft && confirm('Nạp cả cấu hình đề trong file sao lưu?')) { draft = j.draft; LS.set(K.draft, draft); fillForm(); }
      await saveBanks(); toast('Đã nhập ' + j.banks.length + ' ngân hàng', 'ok');
    } catch (err) { toast(err.message, 'bad'); }
    e.target.value = '';
  };

  /* ------------------------- đề TOEIC nguyên bộ (PDF) ------------------------- */
  const bookCtx = {
    modal, closeModal, needConn, saveBanks, audioPanel, bindAudioPanel,
    api: (body) => api(conf().api, Object.assign({ key: conf().key }, body), 1),
    created: async (bank, opt) => {
      banks.push(bank); await saveBanks();
      if (opt && opt.quiet) return; // nạp nhiều đề một lần: không hỏi thay bài thi đang soạn
      const ks = ['L', 'R', 'S'].filter(k => bank.questions.some(q => q.skill === k));
      const spk = ks.length === 1 && ks[0] === 'S';
      const mins = spk ? Math.max(10, Math.ceil(bank.questions.reduce((s, q) => s + (q.rec || 60) + (q.prep || 0) + 20, 0) / 60)) : ks.length > 1 ? 120 : ks[0] === 'L' ? 45 : 75;
      const book = !!bank.book;
      const fresh = !draft.groups.length || confirm('Dùng đề "' + bank.name + '" cho bài thi đang soạn ở bước 2? (thay các nhóm câu hiện có, đặt sẵn cài đặt: ' + (spk ? 'đề Nói, ' : 'thi TOEIC: tự do, ') + mins + ' phút' + (spk ? '' : ', nghe 1 lần') + ')');
      if (fresh) {
        draft.groups = ks.map(k => ({ bankId: bank.id, skill: k, pick: setInfo(bank) ? 'set' : 'random', count: '', range: '', list: '', sec: '', pts: '', shuffleOpts: !book && k === 'R' }));
        draft.settings = Object.assign({}, draft.settings, { navMode: 'free', freeTime: 'total', totalMin: mins, order: book || spk ? 'keep' : (draft.settings.order || 'keep'), audioPlays: 1, toeic: !spk, maxViolations: draft.settings.maxViolations != null ? draft.settings.maxViolations : 3 });
        draft.info = Object.assign({}, draft.info, { loai: 'Thi thử TOEIC', noiDung: bank.name });
        LS.set(K.draft, draft); fillForm();
      }
    }
  };
  if ($('#bookOpen')) $('#bookOpen').onclick = () => { if (!window.QuizBook) return toast('Thiếu js/booklet.js', 'bad'); QuizBook.openImport(bookCtx); };
  if ($('#keyOpen')) $('#keyOpen').onclick = () => { if (!window.QuizBook || !window.QuizEts) return toast('Thiếu js/etskey.js', 'bad'); QuizBook.openText(bookCtx); };
  if ($('#speakOpen')) $('#speakOpen').onclick = () => { if (!window.QuizBook || !window.QuizEts) return toast('Thiếu js/etskey.js', 'bad'); QuizBook.openSpeak(bookCtx); };

  /* ------------------------------- khởi động ------------------------------- */
  fillForm();
  window.QuizTeacher = { banks: () => banks, saveBanks, addBank: async (b) => { banks.push(b); await saveBanks(); }, renderBanks, showTab,
    /* v3.8: AI lưu câu sau mỗi lượt vào cùng một ngân hàng */
    upsertBank: async (b) => { const i = banks.findIndex(x => x.id === b.id); if (i >= 0) { b.addedAt = banks[i].addedAt || b.addedAt; banks[i] = b; } else banks.push(b); await saveBanks(); renderBanks(); if ($('#sec-build.on')) renderGroups(); },
    addGroupFor: (id) => { draft.groups.push(newGroup(banks.find(b => b.id === id) || { id })); delete draft.noGroups; LS.set(K.draft, draft); renderGroups(); }, viewBank: (id) => { const i = banks.findIndex(b => b.id === id); if (i >= 0) viewBank(i); } };
  loadBanks().then(() => { if (window.QuizAI) setTimeout(() => QuizAI.resumeAll(), 300); }).then(() => { const t = LS.get(K.tab, 'banks'); showTab(conf().api ? t : (t === 'results' ? 'setup' : t)); });
})();
