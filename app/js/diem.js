/* =====================================================================
 * diem.js — v3.1: trang "Xem điểm" của học sinh
 * Học sinh nhập Họ tên + Lớp (+ Mã số HSSV nếu bài có ghi) → xem điểm, số câu
 * đúng / sai / bỏ trống của tất cả các bài đã làm với giáo viên này.
 * Phần mềm: Lê Duy Nam — Giảng viên Trường Cao đẳng Dầu khí
 * ===================================================================== */
(function () {
  'use strict';
  const { $, esc, LS, api, toast } = QA;
  const params = new URLSearchParams(location.search);
  const API = QA.apiFromParams(params);
  const app = $('#app');
  const num = (x) => String(x).replace('.', ',');
  const fmtAt = (t) => { if (!t) return ''; const d = new Date(+t); const p = n => (n < 10 ? '0' : '') + n; return p(d.getHours()) + ':' + p(d.getMinutes()) + ' ngày ' + p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); };
  const fmtSecs = (s) => { s = +s || 0; if (!s) return ''; const m = Math.floor(s / 60), r = s % 60; return m ? m + ' phút' + (r ? ' ' + r + ' giây' : '') : r + ' giây'; };
  let data = null, filter = 'all';

  function form(msg) {
    const sv = LS.get('student', {}) || {};
    app.innerHTML = '<div class="card"><h1 style="margin-top:0">Xem điểm các bài em đã làm</h1>' +
      '<p class="muted" style="margin-top:0">Nhập <b>đúng Họ tên và Lớp như khi làm bài</b>. Bài nào em đã ghi Mã số HSSV thì nhập thêm mã đó.</p>' +
      '<div class="grid g2"><div><label for="hoTen">Họ và tên *</label><input type="text" id="hoTen" autocomplete="name" placeholder="VD: Nguyễn Văn An" value="' + esc(sv.hoTen || '') + '"></div>' +
      '<div><label for="lop">Lớp *</label><input type="text" id="lop" placeholder="VD: CK1-24-N2" value="' + esc(sv.lop || '') + '"></div></div>' +
      '<div style="margin-top:12px"><label for="mssv">Mã số HSSV (nếu có)</label><input type="text" id="mssv" value="' + esc(sv.mssv || '') + '"></div>' +
      '<div id="fMsg" style="margin-top:10px">' + (msg || '') + '</div>' +
      '<button class="btn primary" id="btnGo" style="width:100%;padding:13px;font-size:1.05rem;margin-top:6px">Xem điểm</button></div>' +
      '<div class="card">' + QA.AUTHOR_HTML + '</div>';
    $('#btnGo').onclick = go;
    ['hoTen', 'lop', 'mssv'].forEach(id => $('#' + id).addEventListener('keydown', e => { if (e.key === 'Enter') go(); }));
  }

  async function go() {
    const hoTen = $('#hoTen').value.replace(/\s+/g, ' ').trim(), lop = $('#lop').value.trim(), mssv = $('#mssv').value.trim();
    const m = (t) => { $('#fMsg').innerHTML = '<div class="msg bad">' + esc(t) + '</div>'; };
    if (hoTen.split(' ').length < 2) return m('Vui lòng nhập đầy đủ Họ và tên (có dấu).');
    if (!lop) return m('Vui lòng nhập Lớp.');
    if (!API) return m('Link thiếu thông tin máy chủ — hãy mở link giáo viên gửi.');
    LS.set('student', { hoTen, lop, mssv });
    const b = $('#btnGo'); b.disabled = true; b.textContent = 'Đang tìm…';
    try {
      data = await api(API, { action: 'myResults', hoTen, lop, mssv });
      data.mssv = mssv;
      filter = 'all'; render();
    } catch (e) {
      const t = String(e.message || e);
      m(/Không rõ thao tác|Unknown action|myResults/i.test(t) ? 'Máy chủ của giáo viên chưa cập nhật bản có trang Xem điểm (cần Code.gs bản 3.1). Em báo giáo viên nhé.' : t);
      b.disabled = false; b.textContent = 'Xem điểm';
    }
  }

  function scoreCls(o) { return o.score != null && o.score !== '' && +o.score < (o.scale || 10) / 2 ? ' low' : ''; }
  function card(o) {
    const head = '<div><h3>' + esc(o.title) + '</h3><div class="meta">' + [o.loai, o.mon && o.mon !== o.title ? o.mon : ''].filter(Boolean).map(esc).join(' · ') +
      (o.loai || o.mon ? '<br>' : '') + 'Lần ' + o.lan + ' · nộp lúc ' + fmtAt(o.at) + (o.secs ? ' · làm ' + fmtSecs(o.secs) : '') + '</div></div>';
    if (o.hidden) return '<div class="att">' + head + '<div class="sc" style="font-size:1rem;color:var(--muted)">Chưa<br>công bố</div><div class="row2"><span class="chip">Giáo viên chưa cho xem điểm bài này</span></div></div>';
    const pend = /Chưa chấm/i.test(o.essay || '');
    let h = '<div class="att">' + head + '<div class="sc' + scoreCls(o) + '">' + (o.score === '' || o.score == null ? '–' : num(o.score)) + '<small> / ' + (o.scale || 10) + '</small></div>';
    if (o.total) {
      const wrong = o.wrong != null ? o.wrong : Math.max(0, o.total - o.right);
      h += '<div class="bar" title="Đúng ' + o.right + ', sai ' + wrong + (o.blank ? ', bỏ trống ' + o.blank : '') + '"><i class="o" style="width:' + (o.right / o.total * 100) + '%"></i><i class="x" style="width:' + (wrong / o.total * 100) + '%"></i></div>';
      h += '<div class="row2"><span class="chip ok">✔ Đúng <b>' + o.right + '</b></span><span class="chip bad">✘ Sai <b>' + wrong + '</b></span>' + (o.blank ? '<span class="chip">○ Bỏ trống <b>' + o.blank + '</b></span>' : '') +
        '<span class="muted" style="font-size:.82rem">/ ' + o.total + ' câu trắc nghiệm</span>' + (pend ? '<span class="chip warn">' + esc(o.essay) + ' tự luận — điểm có thể thay đổi</span>' : '') + '</div>';
    } else if (pend) h += '<div class="row2"><span class="chip warn">' + esc(o.essay) + ' tự luận — điểm có thể thay đổi</span></div>';
    if (o.skills) {
      const N = { L: 'Nghe', R: 'Đọc', W: 'Viết', S: 'Nói' };
      h += '<div class="row2">' + ['L', 'R', 'W', 'S'].filter(k => o.skills[k]).map(k => { const s = o.skills[k]; return '<span class="chip">' + N[k] + ' <b>' + (s.pending ? '…' : num(s.score)) + '</b>' + ((k === 'L' || k === 'R') && s.count ? ' · đúng ' + s.right + '/' + s.count : '') + '</span>'; }).join('') +
        (o.toeic && o.toeic.LR != null ? '<span class="chip">TOEIC (tham khảo) <b>' + o.toeic.LR + '</b>/990</span>' : '') + '</div>';
    }
    return h + '</div>';
  }

  function render() {
    const all = data.results || [];
    const shown = all.filter(o => !o.hidden && o.score !== '' && o.score != null);
    const sameScale = shown.length && shown.every(o => (o.scale || 10) === (shown[0].scale || 10));
    const avg = sameScale ? Math.round(shown.reduce((a, o) => a + (+o.score || 0), 0) / shown.length * 100) / 100 : null;
    const right = shown.reduce((a, o) => a + (+o.right || 0), 0), tot = shown.reduce((a, o) => a + (+o.total || 0), 0);
    const exams = Array.from(new Set(all.map(o => o.examId)));
    const list = filter === 'best' ? exams.map(id => { const xs = all.filter(o => o.examId === id); return xs.filter(o => !o.hidden).sort((a, b) => (+b.score || 0) - (+a.score || 0))[0] || xs[0]; }) : all;
    let h = '<div class="card"><div class="row" style="align-items:flex-start"><div style="min-width:0"><h1 style="margin:0">' + esc(data.hoTen) + '</h1><div class="muted">Lớp ' + esc(data.lop) + (data.mssv ? ' · ' + esc(data.mssv) : '') + '</div></div><span class="spacer"></span><button class="btn sm" id="btnBack">Đổi tên / lớp</button></div>';
    if (!all.length) {
      h += '<div class="msg warn" style="margin-top:12px">Chưa tìm thấy bài làm nào của em. Kiểm tra lại Họ tên, Lớp có viết đúng như lúc làm bài không' + (data.hiddenMssv ? '' : ', hoặc nhập thêm Mã số HSSV') + '.</div>';
    } else {
      h += '<div class="sum"><div><b>' + all.length + '</b><span>lượt làm bài<br>(' + exams.length + ' đề)</span></div><div><b>' + (avg != null ? num(avg) : '–') + '</b><span>điểm trung bình' + (sameScale ? '<br>thang ' + (shown[0].scale || 10) : '') + '</span></div><div><b>' + (tot ? Math.round(right / tot * 100) + '%' : '–') + '</b><span>câu trắc nghiệm đúng<br>' + right + '/' + tot + ' câu</span></div></div>';
      if (exams.length < all.length) h += '<div class="filters"><button class="btn sm' + (filter === 'all' ? ' primary' : '') + '" data-f="all">Tất cả các lần</button><button class="btn sm' + (filter === 'best' ? ' primary' : '') + '" data-f="best">Lần điểm cao nhất mỗi đề</button></div>';
    }
    if (data.hiddenMssv) h += '<div class="msg info" style="margin-top:10px">Có <b>' + data.hiddenMssv + '</b> bài em đã ghi Mã số HSSV' + (data.mssv ? ' khác với mã vừa nhập' : '') + ' — nhập đúng Mã số HSSV để xem các bài đó.</div>';
    h += '</div>';
    if (list.length) h += '<div class="card"><h2 style="margin:0 0 4px">Các bài đã làm</h2><p class="hint" style="margin:0">Mới nhất ở trên. Điểm là điểm giáo viên đang lưu (đã gồm điểm tự luận nếu giáo viên chấm xong).</p>' + list.map(card).join('') + '</div>';
    h += '<div class="card">' + QA.AUTHOR_HTML + '</div>';
    app.innerHTML = h;
    $('#btnBack').onclick = () => form();
    app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; render(); });
  }

  if (!API) form('<div class="msg warn">Link này thiếu thông tin máy chủ. Hãy mở link “Xem điểm” giáo viên gửi, hoặc bấm “Xem điểm các bài em đã làm” trên trang làm bài.</div>');
  else form();
  void toast;
})();
