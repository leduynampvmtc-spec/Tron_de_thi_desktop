/* ai.js — v3.6 — 🤖 AI SOẠN ĐỀ & PHÂN TÍCH ĐỀ bằng Google Gemini (miễn phí) cho trang giáo viên (môn học / mô đun và Tiếng Anh / TOEIC).
 * - Soạn đề mới bằng AI: theo chủ đề, theo tài liệu (Word / PDF / txt), hoặc tạo câu mới tương tự một ngân hàng có sẵn → ngân hàng câu hỏi + file Word theo mẫu.
 * - Tự tạo đáp án cho câu chưa có đáp án (khi nạp đề và bằng nút “🤖 Tạo đáp án bằng AI”).
 * - Phân tích đề, Sửa đề (dò đáp án sai), Từ vựng / thuật ngữ khó.
 * Mã Gemini lưu trên máy (localStorage "td.key.gemini" — dùng chung với Tự học TOEIC, Sổ từ vựng), chỉ gửi tới Google khi bấm dùng AI.
 * Phần mềm: Lê Duy Nam — GV Trường CĐ Dầu khí */
(function () {
  'use strict';
  const EN = window.QUIZ_MODE === 'en';
  const G = () => window.QuizGemini;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const strip = (h) => String(h || '').replace(/<img[^>]*>/gi, ' [hình] ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const LET = 'ABCDEFGH';
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } return null; };
  const jget = (k, d) => { try { const v = JSON.parse(ls(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const jset = (k, v) => ls(k, v == null ? null : JSON.stringify(v));
  const toast = (m, k) => (window.QA && QA.toast ? QA.toast(m, k) : alert(m));
  const T = () => window.QuizTeacher;
  const KP = EN ? 'aiEN.' : 'ai.';   // khóa lưu riêng cho từng trang

  const SYS = EN
    ? 'Bạn là giáo viên tiếng Anh giàu kinh nghiệm, chuyên ra đề và luyện thi TOEIC cho sinh viên cao đẳng Việt Nam (trình độ A2–B1), Trường Cao đẳng Dầu khí. Câu hỏi tiếng Anh chuẩn, tự nhiên, đúng văn phong TOEIC (công sở, kinh doanh, kỹ thuật, an toàn). Giải thích và nhận xét bằng tiếng Việt. Không bịa: không chắc thì nói rõ.'
    : 'Bạn là giảng viên giàu kinh nghiệm của Trường Cao đẳng Dầu khí (PV College), chuyên ra đề kiểm tra, đề thi cho học sinh, sinh viên cao đẳng / trung cấp các môn học, mô đun kỹ thuật và môn chung (vận hành, cơ khí, điện, tự động hóa, hóa dầu, an toàn, chính trị, pháp luật…). Viết bằng tiếng Việt chuẩn, thuật ngữ chính xác, đúng chương trình. Không bịa: không chắc thì nói rõ.';

  /* =========================== v3.8: chạy ngầm, tự làm tiếp =========================== */
  // Điện thoại / máy tính chuyển sang ứng dụng khác thì trình duyệt cắt kết nối → không báo lỗi, không làm lại từ đầu:
  // đợi mở lại ứng dụng (hoặc có mạng lại) rồi làm tiếp đúng lượt đang dở. Phần đã làm được lưu ngay sau mỗi lượt.
  const onlineNow = () => !document.hidden && navigator.onLine !== false;
  function waitVisible() {
    return new Promise(res => {
      if (onlineNow()) return res();
      const f = () => { if (onlineNow()) { document.removeEventListener('visibilitychange', f); window.removeEventListener('online', f); window.removeEventListener('focus', f); setTimeout(res, 600); } };
      document.addEventListener('visibilitychange', f); window.addEventListener('online', f); window.addEventListener('focus', f);
    });
  }
  const transient = (e) => !!(e && (e.net || /mạng|kết nối|network|fetch|load failed|không đúng dạng|không trả lời|bận|quá tải|429|500|503/i.test(e.message || '')));
  /** Gọi fn(); lỗi do chạy nền / mất mạng → đợi rồi gọi lại; lỗi tạm thời → thử lại vài lần. Chỉ dừng khi bấm Dừng. */
  async function retrying(fn, signal, onWait) {
    let tries = 0, hidTries = 0;
    for (;;) {
      const wasHidden = !onlineNow();
      try { return await fn(); } catch (e) {
        if (signal && signal.aborted) throw Object.assign(new Error('Đã dừng'), { name: 'AbortError' });
        if (e.message === 'NOKEY') throw e;
        if (wasHidden || !onlineNow()) {
          if (++hidTries > 60) throw e;
          onWait && onWait('⏸ Ứng dụng đang chạy nền / mất mạng — mở lại là AI tự làm tiếp (không làm lại từ đầu)…');
          await waitVisible(); continue;
        }
        if ((e.name === 'AbortError' || transient(e)) && ++tries <= 4) {
          onWait && onWait('Kết nối bị ngắt — tự thử lại lần ' + tries + '/4…');
          await new Promise(r => setTimeout(r, 2500 * tries)); continue;
        }
        throw e;
      }
    }
  }

  /* =========================== tạo đáp án cho câu chưa có =========================== */
  /** Các câu cần AI làm đáp án: trắc nghiệm chưa có đáp án (có chữ ở phương án) + tự luận chưa có đáp án gợi ý */
  function needKey(b) {
    if (!b || b.book) return [];
    return b.questions.map((q, i) => i).filter(i => {
      const q = b.questions[i];
      if (q.type === 'mc') return q.skill !== 'L' && q.options && q.options.length >= 2 && !(q.correct && q.correct.length) && (q.optText || q.options.map(strip)).some(t => String(t).trim());
      if (q.type === 'essay') return !strip(q.answer) && !!(q.text || strip(q.stem));
      return false;
    });
  }
  const mcNeed = (b) => needKey(b).filter(i => b.questions[i].type === 'mc').length;
  /** AI chọn đáp án (từng lượt 20 câu); ghi vào ngân hàng; đánh dấu q.aiKey, giải thích vào q.explain (học sinh xem khi xem lại bài) */
  async function keyBank(b, onProg, o) {
    o = o || {};   // v3.8: o.onBatch() lưu sau mỗi lượt; o.signal để Dừng; o.onWait báo đang chờ
    const todo = needKey(b); if (!todo.length) return { mc: 0, es: 0 };
    if (!G() || !G().key()) throw new Error('NOKEY');
    const sys = SYS + ' Trả lời CHỈ bằng JSON, không markdown.';
    let done = 0, mc = 0, es = 0; onProg && onProg(0, todo.length);
    // v4.1: chia lượt theo "khối lượng" — câu tự luận tính 4, trắc nghiệm tính 1, tối đa 20 mỗi lượt
    const batches = []; { let cur = [], w = 0; todo.forEach(i => { const wi = b.questions[i].type === 'essay' ? 4 : 1; if (cur.length && w + wi > 20) { batches.push(cur); cur = []; w = 0; } cur.push(i); w += wi; }); if (cur.length) batches.push(cur); }
    for (const part of batches) {
      let lastG = null; const lines = [];
      part.forEach(i => {
        const q = b.questions[i];
        if (q.g != null && q.g !== lastG && b.groups && b.groups[q.g] && b.groups[q.g].stem) lines.push('\n[ĐOẠN DÙNG CHUNG: ' + (b.groups[q.g].title || '') + ']\n' + strip(b.groups[q.g].stem).slice(0, 5000) + '\n[/ĐOẠN]');
        lastG = q.g;
        const img = /<img|omath/i.test(q.stem || '') ? ' (câu có hình / công thức không gửi kèm)' : '';
        if (q.type === 'mc') lines.push('ID ' + i + ' [trắc nghiệm' + (q.part ? ', Part ' + q.part : '') + ']' + img + ': ' + (q.text || strip(q.stem)) + '\n' + (q.optText || q.options.map(strip)).map((o, k) => LET[k] + '. ' + (String(o).trim() || '(trống)')).join('\n'));
        else lines.push('ID ' + i + ' [tự luận' + (q.pts ? ', ' + q.pts + ' điểm' : '') + ']' + img + ': ' + (q.text || strip(q.stem)));
      });
      const prompt = 'Làm đáp án cho các câu dưới đây.\n- Câu trắc nghiệm: chọn MỘT phương án đúng nhất ("answer" là chữ cái A, B, C…); nếu không thể xác định (ví dụ cần xem hình) thì "answer": "?".\n- Câu tự luận: "answer" là ĐÁP ÁN TỰ LUẬN gợi ý để giáo viên chấm (KHÔNG phải chữ cái A/B/C): trình bày theo từng ý a), b)… của đề, mỗi ý gồm các ý chính cần có kèm điểm của ý (chia nhỏ 0,25–0,5 điểm); bài tính toán thì ghi công thức, thay số, kết quả và đơn vị; mỗi ý xuống dòng (tối đa 300 từ).\n- "why": giải thích rất ngắn bằng tiếng Việt (tối đa 30 từ).\nTrả về mảng JSON đúng dạng: [{"id": <số ID>, "answer": "...", "why": "..."}]\n\n' + lines.join('\n\n');
      const arr = await retrying(async () => {
        const r = await G().ask(sys, prompt, null, w => o.onWait && o.onWait(w), { json: true, maxTokens: 16384, temperature: 0.2, parallel: true, signal: o.signal });
        const a = G().json(r.text);
        if (!Array.isArray(a)) throw new Error('Gemini trả lời không đúng dạng — thử lại sau ít phút.');
        return a;
      }, o.signal, o.onWait);
      arr.forEach(o => {
        const i = parseInt(o && o.id, 10), q = b.questions[i]; if (!q || !part.includes(i)) return;
        const why = o.why ? String(o.why).slice(0, 400) : '';
        if (q.type === 'mc') {
          const a = String(o.answer || '').trim().toUpperCase().replace(/[^A-H]/g, '');
          const k = a ? a.charCodeAt(0) - 65 : -1;
          if (!(k >= 0 && k < q.options.length)) return;
          q.correct = [k]; q.aiKey = true; if (why) q.explain = '🤖 ' + esc(why); q.warn = ''; mc++;
        } else {
          const a = String(o.answer || '').trim(); if (!a || a === '?') return;
          q.answer = '<p>' + esc(a).replace(/\n+/g, '</p><p>') + '</p>'; q.aiKey = true; if (why) q.explain = '🤖 ' + esc(why); es++;
        }
      });
      done += part.length; onProg && onProg(done, todo.length);
      if (o.onBatch) await o.onBatch();   // lưu ngay phần đã có đáp án — tắt giữa chừng không mất
    }
    return { mc, es };
  }

  /* =========================== v3.9: AI CHẤM BÀI TỰ LUẬN (chữ gõ + ảnh chụp bài làm) =========================== */
  /** o = { stem (html), answer (html đáp án / thang điểm, có thể trống), max, text, imgs: [{mime, b64}], signal, onWait } → { score, comment, read } */
  async function gradeEssay(o) {
    if (!G() || !G().key()) throw new Error('NOKEY');
    const max = +o.max || 1;
    const intro = 'Chấm câu tự luận sau như giáo viên chấm thi, công bằng, theo ý.\n\nĐỀ: ' + strip(o.stem) + '\nĐIỂM TỐI ĐA: ' + max +
      '\n' + (strip(o.answer) ? 'ĐÁP ÁN / THANG ĐIỂM CỦA GIÁO VIÊN: ' + strip(o.answer) : 'ĐỀ CHƯA CÓ ĐÁP ÁN: tự xây dựng đáp án chuẩn (các ý chính, điểm từng ý) rồi chấm theo đó.') +
      '\n\nBÀI LÀM CỦA HỌC SINH' + (o.imgs && o.imgs.length ? ' (phần gõ chữ bên dưới, kèm ' + o.imgs.length + ' ảnh chụp bài viết tay — đọc kỹ chữ viết tay trong ảnh)' : '') + ':\n' + (String(o.text || '').trim() || '(không gõ chữ)') +
      '\n\nYêu cầu: cho điểm từ 0 đến ' + max + ' (làm tròn 0,25), đúng ý nào cho điểm ý đó, sai kiến thức không cho điểm; bài trống hoặc không liên quan → 0.' +
      '\nTrả về CHỈ JSON: {"score": <số>, "comment": "<nhận xét ngắn tiếng Việt: đạt ý nào, thiếu / sai ý nào (tối đa 60 từ)>", "read": "<tóm tắt nội dung đọc được từ ảnh, nếu có (tối đa 40 từ)>"}';
    const parts = [{ text: intro }].concat((o.imgs || []).map(im => ({ inline_data: { mime_type: im.mime || 'image/jpeg', data: im.b64 } })));
    return retrying(async () => {
      const r = await G().ask(SYS + ' Trả lời CHỈ bằng JSON hợp lệ.', parts, null, w => o.onWait && o.onWait(w), { json: true, maxTokens: 4096, temperature: 0.1, parallel: true, signal: o.signal });
      const j = G().json(r.text);
      if (!j || j.score == null || isNaN(+j.score)) throw new Error('Gemini trả lời không đúng dạng — thử lại.');
      const sc = Math.max(0, Math.min(max, Math.round(+j.score * 4) / 4));
      return { score: sc, comment: String(j.comment || '').slice(0, 600), read: String(j.read || '').slice(0, 400), model: r.model };
    }, o.signal, o.onWait);
  }

  /* =========================== chuyển đề thành chữ để gửi AI =========================== */
  function bankText(b, from, to, withKey) {
    const out = []; let lastG = null;
    b.questions.forEach((q, i) => {
      const n = i + 1; if (n < from || n > to || q.disabled) return;
      if (q.g != null && q.g !== lastG && b.groups && b.groups[q.g]) out.push('\n[' + (b.groups[q.g].title || 'Đoạn dùng chung') + ']\n' + strip(b.groups[q.g].stem).slice(0, 4000));
      lastG = q.g;
      let s = 'Câu ' + n + (q.part ? ' (Part ' + q.part + ')' : '') + (q.type === 'essay' ? ' [tự luận]' : q.type === 'fill' ? ' [điền khuyết]' : q.type === 'speak' ? ' [nói]' : '') + ': ' + (q.text || strip(q.stem));
      if (q.type === 'mc') { s += '\n' + (q.optText || q.options.map(strip)).map((o, k) => LET[k] + '. ' + o).join('\n'); if (withKey) s += '\nĐáp án trong đề: ' + ((q.correct || []).map(k => LET[k]).join(', ') || '(chưa có)'); }
      else if (q.type === 'fill' && withKey) s += '\nĐáp án trong đề: ' + q.blanks.map(x => x.join(' / ')).join('; ');
      else if ((q.type === 'essay' || q.type === 'speak') && withKey && strip(q.answer)) s += '\nĐáp án gợi ý trong đề: ' + strip(q.answer).slice(0, 600);
      out.push(s);
    });
    return out.join('\n\n');
  }

  /* =========================== soạn đề bằng AI =========================== */
  // Các dạng câu cho từng trang (n: số câu / số đoạn mặc định)
  const KINDS = EN ? [
    { id: 'p5', t: 'Part 5 – Hoàn thành câu (trắc nghiệm)', unit: 'câu', n: 20, batch: 15 },
    { id: 'p6', t: 'Part 6 – Hoàn thành đoạn văn (mỗi đoạn 4 câu)', unit: 'đoạn', n: 2, batch: 2 },
    { id: 'p7', t: 'Part 7 – Đọc hiểu (mỗi đoạn 2–5 câu)', unit: 'đoạn', n: 2, batch: 2 },
    { id: 'fill', t: 'Điền từ vào chỗ trống (học sinh gõ đáp án)', unit: 'câu', n: 0, batch: 15 },
    { id: 'write', t: 'Viết (Writing — giáo viên chấm)', unit: 'câu', n: 0, batch: 4 }
  ] : [
    { id: 'mc', t: 'Trắc nghiệm 4 phương án', unit: 'câu', n: 20, batch: 15 },
    { id: 'fill', t: 'Điền khuyết (học sinh gõ đáp án)', unit: 'câu', n: 0, batch: 15 },
    { id: 'essay', t: 'Tự luận (giáo viên chấm, có đáp án gợi ý)', unit: 'câu', n: 0, batch: 4 }
  ];
  const LEVELS = EN
    ? [['mix', 'Trộn: dễ – trung bình – khó'], ['easy', 'Dễ (TOEIC 300–450)'], ['mid', 'Trung bình (TOEIC 450–650)'], ['hard', 'Khó (TOEIC 650+)']]
    : [['mix', 'Trộn: 40% nhận biết – 40% thông hiểu – 20% vận dụng'], ['easy', 'Nhận biết (dễ)'], ['mid', 'Thông hiểu (trung bình)'], ['hard', 'Vận dụng (khó)']];
  const LVTXT = { mix: EN ? 'trộn đều dễ, trung bình, khó' : 'khoảng 40% nhận biết, 40% thông hiểu, 20% vận dụng', easy: EN ? 'dễ (TOEIC 300–450)' : 'nhận biết (dễ)', mid: EN ? 'trung bình (TOEIC 450–650)' : 'thông hiểu (trung bình)', hard: EN ? 'khó (TOEIC 650+)' : 'vận dụng (khó)' };

  const MC_SHAPE = '{"type":"mc","stem":"<câu hỏi>","options":["<A>","<B>","<C>","<D>"],"answer":"<chữ cái đúng>","explain":"<giải thích ngắn tiếng Việt>"}';
  function kindPrompt(k, n) {
    if (EN) {
      if (k === 'p5') return 'Soạn ' + n + ' câu TOEIC Part 5 (Incomplete Sentences): mỗi câu một chỗ trống viết "______", 4 phương án, kiểm tra ngữ pháp (thì, từ loại, giới từ, liên từ, đại từ, so sánh…) và từ vựng. Dạng mỗi phần tử: ' + MC_SHAPE;
      if (k === 'p6') return 'Soạn ' + n + ' đoạn văn TOEIC Part 6 (Text Completion), mỗi đoạn 90–150 từ (e-mail, thông báo, thư, quảng cáo…) có ĐÚNG 4 chỗ trống, ghi chỗ trống thứ k là [[k]] (k = 1..4) ngay trong đoạn; 4 câu hỏi theo đúng thứ tự chỗ trống, câu hỏi để "stem": "" , mỗi câu 4 phương án (có 1 câu chọn câu văn phù hợp chèn vào đoạn). Dạng mỗi phần tử: {"type":"passage","title":"Questions refer to the following <loại văn bản>.","text":"<đoạn văn, xuống dòng bằng \\n>","questions":[' + MC_SHAPE + ', …]}';
      if (k === 'p7') return 'Soạn ' + n + ' đoạn đọc hiểu TOEIC Part 7 (e-mail, thông báo, quảng cáo, bài báo ngắn, tin nhắn…), mỗi đoạn 100–220 từ kèm 2–5 câu hỏi đọc hiểu (ý chính, chi tiết, suy luận, từ đồng nghĩa), mỗi câu 4 phương án. Dạng mỗi phần tử: {"type":"passage","title":"Questions refer to the following <loại văn bản>.","text":"<đoạn văn, xuống dòng bằng \\n>","questions":[' + MC_SHAPE + ', …]}';
      if (k === 'fill') return 'Soạn ' + n + ' câu điền từ: câu tiếng Anh có 1–2 chỗ trống, ghi ĐÁP ÁN của chỗ trống trong ngoặc vuông ngay tại chỗ trống, nhiều đáp án chấp nhận được thì ngăn cách bằng dấu /, ví dụ "She [has worked/has been working] here since 2020." (học sinh sẽ gõ đáp án, nên đáp án phải ngắn, rõ, ít cách viết). Dạng mỗi phần tử: {"type":"fill","stem":"<câu có [đáp án]>","explain":"<giải thích ngắn tiếng Việt>"}';
      return 'Soạn ' + n + ' câu Viết (Writing): viết e-mail / đoạn văn / trả lời câu hỏi, ghi rõ yêu cầu và số từ. Dạng mỗi phần tử: {"type":"essay","stem":"<đề bài>","answer":"<bài mẫu ngắn + tiêu chí chấm>","points":2}';
    }
    if (k === 'mc') return 'Soạn ' + n + ' câu trắc nghiệm 4 phương án, chỉ 1 phương án đúng, các phương án nhiễu hợp lý, không dùng "Tất cả các ý trên" / "Cả A và B". Dạng mỗi phần tử: ' + MC_SHAPE;
    if (k === 'fill') return 'Soạn ' + n + ' câu điền khuyết: câu có 1–2 chỗ trống, ghi ĐÁP ÁN của chỗ trống trong ngoặc vuông ngay tại chỗ trống, nhiều cách viết chấp nhận thì ngăn cách bằng dấu /, ví dụ "Đơn vị đo áp suất trong hệ SI là [Pascal/Pa]." (học sinh sẽ gõ đáp án nên đáp án phải là từ / cụm từ / số ngắn). Dạng mỗi phần tử: {"type":"fill","stem":"<câu có [đáp án]>","explain":"<giải thích ngắn>"}';
    return 'Soạn ' + n + ' câu tự luận, mỗi câu kèm đáp án gợi ý theo ý và thang điểm. Dạng mỗi phần tử: {"type":"essay","stem":"<đề bài>","answer":"<đáp án gợi ý theo ý, kèm điểm từng ý>","points":2}';
  }

  /** Đọc chữ trong file tài liệu (Word .docx, PDF có chữ, .txt) */
  async function docText(f) {
    if (/\.txt$/i.test(f.name) || /^text\//.test(f.type)) return await f.text();
    if (/\.docx$/i.test(f.name)) {
      const z = await QuizDocx.readZip(await f.arrayBuffer()); const x = await z.get('word/document.xml');
      const xml = typeof x === 'string' ? x : new TextDecoder().decode(x);
      return xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
    }
    if (/\.pdf$/i.test(f.name)) {
      const r = await QuizPdfIn.readLines(f);
      if (r.chars < 30) throw new Error(f.name + ' là PDF dạng ảnh scan (không có chữ) — hãy dùng file Word hoặc PDF xuất từ Word.');
      return r.lines.map(l => l.segs.map(s => s.s).join('')).join('\n');
    }
    throw new Error(f.name + ': chỉ nhận tài liệu Word .docx, PDF có chữ hoặc .txt');
  }

  /** Câu / đoạn AI soạn → các dòng theo MẪU SOẠN ĐỀ của phần mềm (để tải file Word và đọc lại bằng docx.js) */
  function toLines(items, title) {
    const L = []; const P = (s, u) => L.push({ segs: Array.isArray(s) ? s : [{ s: String(s) }], u });
    const one = (t) => String(t == null ? '' : t).replace(/\s*\n+\s*/g, ' ').replace(/\s+/g, ' ').trim();
    let n = 0, gN = 0;
    const qLine = (q, pts) => P('Câu ' + (++n) + (pts ? ' (' + pts + ' điểm)' : '') + ': ' + one(q.stem));
    const mcOpts = (q) => q.options.forEach((o, k) => P([{ s: LET[k] + ')', u: k === q.k }, { s: ' ' + one(o) }]));
    P([{ s: 'TRƯỜNG CAO ĐẲNG DẦU KHÍ', b: true }]); P([{ s: title || 'ĐỀ DO AI SOẠN', b: true }]);
    P('(Đề do AI Google Gemini soạn — thầy/cô kiểm tra lại nội dung và đáp án trước khi dùng. Đáp án đúng: nhãn gạch chân; điền khuyết: đáp án trong [ ]; tự luận: dòng “Đáp án:”.)');
    P('');
    let sec = '', part = '';
    items.forEach(it => {
      if (EN) {
        const want = it.kind === 'write' ? 'W' : 'R';
        if (want !== sec) { P(want === 'W' ? 'PHẦN III. VIẾT (WRITING)' : 'PHẦN II. ĐỌC (READING)'); sec = want; part = ''; }
        const pt = it.kind === 'p6' ? 'Part 6 – Text Completion' : it.kind === 'p7' ? 'Part 7 – Reading Comprehension' : it.kind === 'p5' || it.kind === 'fill' ? 'Part 5 – Incomplete Sentences' : '';
        if (pt && pt !== part) { P(pt); part = pt; }
      }
      if (it.type === 'passage') {
        const first = n + 1, last = n + it.questions.length;
        P('Đoạn văn ' + (++gN) + ': ' + (EN ? 'Questions ' + first + '-' + last + ' refer to the following ' + (String(it.title || '').match(/following\s+(.+?)\.?$/i) || [0, 'text'])[1].replace(/\.$/, '') + '.' : one(it.title || 'Đọc đoạn văn sau và trả lời các câu hỏi.')));
        String(it.text || '').replace(/\[\[(\d+)\]\]/g, (m, k) => '-------(' + (first + +k - 1) + ')').split(/\n+/).map(s => s.trim()).filter(Boolean)
          .forEach(s => P(/^(câu|question)\s*\d+\s*[:.)]|^[A-D]\s*\)/i.test(s) ? '“' + s + '”' : s));
        it.questions.forEach((q, j) => { if (!one(q.stem)) q.stem = 'Choose the best answer for blank (' + (first + j) + ').'; qLine(q); mcOpts(q); });
        P('[/ĐOẠN]');
      } else if (it.type === 'mc') { qLine(it); mcOpts(it); }
      else if (it.type === 'fill') qLine(it);
      else { qLine(it, it.points || 2); P('Đáp án: ' + one(it.answer || '')); }
    });
    P(''); P('--- HẾT ---');
    return L;
  }
  /** Các dòng → file .docx (Times New Roman 13) */
  async function linesDocx(lines) {
    const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', PR = 'http://schemas.openxmlformats.org/package/2006/relationships', F = 'Times New Roman';
    const body = lines.map(l => '<w:p>' + l.segs.map(sg => sg.s === '' ? '' : '<w:r>' + (sg.b || sg.u ? '<w:rPr>' + (sg.b ? '<w:b/>' : '') + (sg.u ? '<w:u w:val="single"/>' : '') + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xe(sg.s) + '</w:t></w:r>').join('') + '</w:p>').join('');
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:document xmlns:w="' + W + '"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>';
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:styles xmlns:w="' + W + '"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + F + '" w:hAnsi="' + F + '" w:cs="' + F + '" w:eastAsia="' + F + '"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="40" w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';
    const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="' + PR + '"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const drels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="' + PR + '"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    return QuizConvert.zipWrite([{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'word/document.xml', data: doc }, { name: 'word/_rels/document.xml.rels', data: drels }, { name: 'word/styles.xml', data: styles }], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
  /** Kiểm tra / chuẩn hoá một câu AI trả về */
  function cleanQ(q, kind) {
    if (!q || typeof q !== 'object') return null;
    const type = q.type === 'fill' || kind === 'fill' ? 'fill' : q.type === 'essay' || kind === 'essay' || kind === 'write' ? 'essay' : 'mc';
    const stem = String(q.stem || '').trim();
    if (type === 'mc') {
      const opts = (Array.isArray(q.options) ? q.options : []).map(o => String(o == null ? '' : o).replace(/^\s*\(?[A-Ha-h][).]\s+/, '').trim()).filter(Boolean).slice(0, 6);
      const a = String(q.answer || '').trim().toUpperCase().replace(/[^A-H]/g, ''); const k = a ? a.charCodeAt(0) - 65 : -1;
      if (opts.length < 2 || !(k >= 0 && k < opts.length)) return null;
      if (!stem && kind !== 'p6') return null;
      return { type, stem, options: opts, k, explain: String(q.explain || q.why || '').trim() };
    }
    if (type === 'fill') { if (!/\[[^\]\n]{1,160}\]/.test(stem)) return null; return { type, stem, explain: String(q.explain || '').trim() }; }
    if (!stem) return null;
    return { type, stem, answer: String(q.answer || '').trim(), points: +q.points > 0 && +q.points <= 10 ? +q.points : 2 };
  }

  let composing = false;
  function planOf(counts) {
    const plan = [];
    KINDS.forEach(k => { let n = Math.max(0, Math.min(k.unit === 'đoạn' ? 20 : 200, +(counts || {})[k.id] || 0)); while (n > 0) { const m = Math.min(n, k.batch); plan.push({ kind: k.id, n: m }); n -= m; } });
    return plan;
  }
  /** Soạn MỘT lượt (một dạng câu) — tự thử lại khi mất kết nối / chạy nền */
  async function composeStep(opts, p, seen, signal, onWait) {
    let src = '';
    if (opts.mode === 'doc') src = '\n\nTÀI LIỆU (chỉ ra câu hỏi về kiến thức có trong tài liệu này, bám sát nội dung; không hỏi về số trang, tên tài liệu):\n"""\n' + String(opts.doc || '').slice(0, 90000) + '\n"""';
    else if (opts.mode === 'bank') src = '\n\nCÁC CÂU MẪU (soạn câu MỚI cùng kiến thức, cùng dạng và độ khó, nhưng KHÁC nội dung / số liệu / cách hỏi; tuyệt đối không chép lại câu mẫu):\n"""\n' + String(opts.sample || '').slice(0, 60000) + '\n"""';
    const avoid = seen.length ? '\n\nĐÃ CÓ CÁC CÂU SAU — KHÔNG lặp lại hoặc hỏi lại cùng ý:\n' + seen.slice(-80).map(t => '- ' + t).join('\n') : '';
    const prompt = (EN ? 'Đề tiếng Anh' : 'Đề môn: ' + (opts.subject || '(theo chủ đề bên dưới)')) + '\nChủ đề / yêu cầu của giáo viên: ' + (opts.topic || '(không ghi — tự chọn nội dung phù hợp' + (opts.mode === 'doc' ? ' theo tài liệu' : opts.mode === 'bank' ? ' theo câu mẫu' : '') + ')') +
      '\nĐối tượng: ' + (opts.target || (EN ? 'sinh viên cao đẳng (A2–B1)' : 'học sinh, sinh viên cao đẳng / trung cấp')) + '\nMức độ: ' + LVTXT[opts.level || 'mix'] + '.' +
      '\n\nYÊU CẦU: ' + kindPrompt(p.kind, p.n) + '\nĐáp án đúng phải chính xác tuyệt đối; vị trí đáp án đúng phân bố đều A, B, C, D. Không đánh số câu, không ghi "A." trước phương án.' + src + avoid +
      '\n\nTrả về JSON: {"items":[ … ]} gồm đúng ' + p.n + ' phần tử.';
    return retrying(async () => {
      const r = await G().ask(SYS + ' Trả lời CHỈ bằng JSON hợp lệ, không markdown.', prompt, null, w => onWait && onWait(w), { json: true, maxTokens: 32768, temperature: 0.7, parallel: true, signal });
      let o = G().json(r.text); if (Array.isArray(o)) o = { items: o };
      const arr = o && Array.isArray(o.items) ? o.items : null;
      if (!arr) throw new Error('Gemini trả lời không đúng dạng — bấm Soạn lại hoặc giảm số câu.');
      const got = [];
      arr.forEach(x => {
        if (x && (x.type === 'passage' || Array.isArray(x.questions))) {
          const qs = (x.questions || []).map(q => cleanQ(q, p.kind)).filter(q => q && q.type === 'mc');
          if (String(x.text || '').trim().length > 40 && qs.length) got.push({ type: 'passage', kind: p.kind, title: String(x.title || ''), text: String(x.text), questions: qs });
        } else { const q = cleanQ(x, p.kind); if (q) got.push(Object.assign(q, { kind: p.kind })); }
      });
      lastModel = r.model;
      return got;
    }, signal, onWait);
  }
  const seenOf = (items) => { const out = []; items.forEach(it => (it.type === 'passage' ? it.questions : [it]).forEach(q => out.push(String(q.stem || it.text || '').replace(/\s+/g, ' ').slice(0, 90)))); return out; };
  /** Soạn cả đề (không lưu việc dở — dùng cho thử nghiệm / gọi trực tiếp) */
  async function compose(opts, onProg, onItems) {
    const plan = planOf(opts.counts); if (!plan.length) throw new Error('Chọn số câu cần soạn (ít nhất 1).');
    const items = [];
    for (let s = 0; s < plan.length; s++) {
      onProg && onProg(s, plan.length, plan[s]);
      items.push.apply(items, await composeStep(opts, plan[s], seenOf(items), null, (w) => onProg && onProg(s, plan.length, plan[s], w)));
      onItems && onItems(items, lastModel);
    }
    return items;
  }

  /* ---------- v3.8: VIỆC SOẠN CHẠY NGẦM — lưu sau mỗi lượt, mở lại tự làm tiếp ---------- */
  const JOBK = 'td.aiJob.' + (EN ? 'en' : 'mh');
  let job = null, jobCtl = null, jobMsg = '';
  const jobLoad = () => jget(JOBK, null), jobSave = () => { if (job) { try { localStorage.setItem(JOBK, JSON.stringify(job)); } catch (e) { const j = Object.assign({}, job, { opts: Object.assign({}, job.opts, { doc: '', sample: '' }) }); jset(JOBK, j); } } };
  const nQ = (items) => (items || []).reduce((a, it) => a + (it.type === 'passage' ? it.questions.length : 1), 0);
  const listeners = [];
  const emit = () => { paintBadge(); listeners.forEach(f => { try { f(job, jobMsg); } catch (e) { /* bỏ qua */ } }); };
  function totalOf(j) { return j.plan.reduce((a, p) => a + (KINDS.find(k => k.id === p.kind).unit === 'đoạn' ? p.n * 3 : p.n), 0); }
  /** Lưu các câu đã soạn vào ngân hàng (cùng một ngân hàng, cập nhật sau mỗi lượt) */
  async function jobToBank() {
    if (!job.items.length || !T()) return;
    const r = await itemsToBank(job.items, job.name);
    const b = r.bank; b.id = job.bankId; b.aiJob = job.id;
    await T().upsertBank(b);
    if (job.type === 'more' && !job.grouped) { T().addGroupFor(b.id); job.grouped = true; }
  }
  async function runJob() {
    if (!job || composing) return;
    if (!G() || !G().key()) { job.status = 'err'; job.err = 'NOKEY'; jobSave(); emit(); return; }
    composing = true; jobCtl = new AbortController(); job.status = 'run'; job.err = ''; jobSave(); jobMsg = ''; emit();
    try {
      while (job.step < job.plan.length) {
        const p = job.plan[job.step], k = KINDS.find(x => x.id === p.kind);
        jobMsg = 'Gemini đang soạn ' + p.n + ' ' + k.unit + ' “' + k.t.split(' (')[0] + '” — lượt ' + (job.step + 1) + '/' + job.plan.length; emit();
        const got = await composeStep(job.opts, p, seenOf(job.items), jobCtl.signal, (w) => { jobMsg = w; emit(); });
        job.items = job.items.concat(got); job.step++; job.model = lastModel;
        await jobToBank(); jobSave(); jobMsg = ''; emit();
      }
      job.status = 'done'; job.doneAt = Date.now(); jobSave(); emit();
      toast('🤖 AI đã soạn xong ' + nQ(job.items) + ' câu — đã lưu vào ngân hàng “' + job.name + '”', 'ok');
    } catch (e) {
      if (e.name === 'AbortError') { job.status = 'stop'; } else { job.status = 'err'; job.err = e.message; }
      if (job.items.length) await jobToBank().catch(() => {});
      jobSave(); emit();
    } finally { composing = false; jobCtl = null; }
  }
  /** Bắt đầu việc soạn mới (type 'compose' ở tab AI, 'more' ở Nhóm câu hỏi) */
  function startJob(type, opts, name) {
    if (composing) { toast('AI đang soạn dở một việc — đợi xong hoặc bấm Dừng', 'warn'); return false; }
    const plan = planOf(opts.counts);
    if (!plan.length) { toast('Ghi số câu cần soạn', 'warn'); return false; }
    job = { id: 'j' + Date.now().toString(36), type, opts, plan, step: 0, items: [], name, bankId: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), status: 'run', t0: Date.now() };
    jobSave(); runJob(); return true;
  }
  function stopJob() { if (jobCtl) jobCtl.abort(); }
  function closeJob() { if (composing) return; job = null; ls(JOBK, null); emit(); }
  /* Thanh báo nổi — thấy ở mọi tab, AI vẫn chạy khi chuyển tab */
  function paintBadge() {
    let el = document.getElementById('aiJobBadge');
    if (!job && !keyRun) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'aiJobBadge'; document.body.appendChild(el); }
    let h = '';
    if (keyRun) h += '<div>🤖 ' + esc(keyRun) + '</div>';
    if (job) {
      const n = nQ(job.items), tot = totalOf(job);
      if (job.status === 'run') h += '<div><span class="aicur">🤖 AI đang soạn: <b>' + n + '/' + tot + '</b> câu</span>' + (jobMsg ? '<div class="sm">' + esc(jobMsg) + '</div>' : '<div class="sm">Chuyển tab vẫn chạy tiếp · phần đã soạn tự lưu vào “' + esc(job.name) + '”</div>') + '<button class="btn sm" data-jb="stop">■ Dừng</button></div>';
      else if (job.status === 'done') h += '<div>✅ AI đã soạn xong <b>' + n + ' câu</b> — đã lưu vào ngân hàng “' + esc(job.name) + '”<div class="row" style="margin-top:4px"><button class="btn sm" data-jb="view">Xem / sửa</button><button class="btn sm" data-jb="close">Đóng</button></div></div>';
      else h += '<div>' + (job.status === 'stop' ? '⏸ Đã dừng' : '⚠ ' + esc(job.err === 'NOKEY' ? 'Chưa có mã Gemini' : job.err || 'Lỗi')) + ' — đã soạn <b>' + n + '/' + tot + '</b> câu (đã lưu)<div class="row" style="margin-top:4px"><button class="btn sm primary" data-jb="resume">↻ Làm tiếp</button><button class="btn sm" data-jb="close">Đóng</button></div></div>';
    }
    el.innerHTML = h;
    $$('[data-jb]', el).forEach(b => b.onclick = () => {
      const a = b.dataset.jb;
      if (a === 'stop') stopJob(); else if (a === 'close') closeJob(); else if (a === 'resume') runJob();
      else if (a === 'view' && T()) { const id = job.bankId; T().showTab('banks'); T().viewBank(id); }
    });
  }
  /* ---------- tạo đáp án chạy ngầm (đề mới nạp, nút 🤖 Tạo đáp án) ---------- */
  let keyRun = '';
  async function keyBankBg(b, onProg) {
    b.aiKeyPending = true; await T().saveBanks();
    const n0 = needKey(b).length;
    const prog = (d, n) => { keyRun = b.name + ': AI đang làm đáp án ' + d + '/' + n + ' câu (chuyển tab vẫn chạy tiếp)'; emit(); onProg && onProg(d, n); };
    try {
      const r = await keyBank(b, prog, { onBatch: () => T().saveBanks(), onWait: (w) => { keyRun = b.name + ': ' + w; emit(); } });
      delete b.aiKeyPending; await T().saveBanks(); return r;
    } catch (e) { if (needKey(b).length === n0) delete b.aiKeyPending; await T().saveBanks(); throw e; }
    finally { keyRun = ''; emit(); }
  }
  /** Mở lại trang: việc soạn / tạo đáp án đang dở → tự làm tiếp */
  async function resumeAll() {
    const j = jobLoad();
    if (j && !job) { job = j; if (job.status === 'run') { if (G() && G().key()) runJob(); else { job.status = 'stop'; emit(); } } else emit(); }
    if (!T() || !G() || !G().key()) return;
    for (const b of T().banks()) {
      if (b.aiKeyPending && needKey(b).length) { try { await keyBankBg(b); toast('🤖 ' + b.name + ': AI đã làm xong đáp án còn dở', 'ok'); T().renderBanks(); } catch (e) { /* để nút Tạo đáp án */ } }
      else if (b.aiKeyPending) { delete b.aiKeyPending; await T().saveBanks(); }
    }
  }

  /** Câu AI soạn → ngân hàng (đọc lại bằng docx.js như file Word thật) + file Word */
  async function itemsToBank(items, name) {
    // xếp theo thứ tự Part cho đề Tiếng Anh: Part 5 (và điền từ) → Part 6 → Part 7 → Viết
    if (EN) { const ord = { p5: 0, fill: 1, p6: 2, p7: 3, write: 4 }; items = items.slice().sort((a, b) => (ord[a.kind] || 0) - (ord[b.kind] || 0)); }
    const lines = toLines(items, (name || 'ĐỀ DO AI SOẠN').toUpperCase());
    const blob = await linesDocx(lines);
    const r = await QuizDocx.parseDocx(await blob.arrayBuffer(), (name || 'De_AI') + '.docx', { english: EN });
    const flat = []; items.forEach(it => (it.type === 'passage' ? it.questions : [it]).forEach(q => flat.push(q)));
    if (r.questions.length === flat.length) r.questions.forEach((q, i) => { const e = flat[i].explain; if (e) q.explain = '🤖 ' + esc(e); q.aiGen = true; });
    else r.questions.forEach(q => { q.aiGen = true; });
    return { bank: { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name || 'Đề AI soạn', file: '🤖 Gemini soạn · ' + new Date().toLocaleDateString('vi-VN'), addedAt: Date.now(), questions: r.questions, groups: r.groups || [], audio: {}, aiGen: true }, blob, warnings: r.warnings };
  }

  /* =========================== giao diện =========================== */
  const CSS = `
  .aitabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 4px}
  .aitabs .btn.on{background:var(--brand,#0b5);color:#fff;border-color:transparent}
  .aiset summary{cursor:pointer;list-style:none}.aiset summary::-webkit-details-marker{display:none}
  .aiset .steps{margin:8px 0;padding-left:20px;line-height:1.7}
  .aikey{display:flex;gap:8px;flex-wrap:wrap}.aikey input{flex:1;min-width:200px}
  .aikinds{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px;margin:8px 0}
  .aikinds label{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin:0;font-weight:500;min-width:0}
  .aikinds input{width:72px;flex:none}
  .aikinds span{flex:1;min-width:0}
  .aisrc{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px}
  .aisrc label{display:flex;gap:6px;align-items:center;border:1px solid var(--line);border-radius:999px;padding:5px 12px;margin:0;cursor:pointer;font-weight:500}
  .aisrc label:has(input:checked){background:var(--soft);border-color:var(--brand,#0b5)}
  .aiprev{max-height:560px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-top:10px;background:#fff}
  .aiprev .q{padding:8px 0;border-bottom:1px dashed var(--line)}.aiprev .q:last-child{border:0}
  .aiprev .o{margin:2px 0 2px 14px}.aiprev .o.ok{color:var(--ok);font-weight:700}
  .aiprev .ps{background:var(--soft);border-radius:8px;padding:8px 10px;margin:8px 0;white-space:pre-wrap}
  .aiprev .ex{font-size:.86rem;color:var(--muted,#667);margin:3px 0 0 14px}
  .aians{line-height:1.6;overflow-wrap:anywhere}.aians h4{margin:14px 0 4px;font-size:1.02rem}.aians h4:first-child{margin-top:0}.aians ul,.aians ol{margin:4px 0 8px;padding-left:20px}.aians p{margin:4px 0 8px}
  .aians table{border-collapse:collapse;font-size:.9rem;width:100%}.aians th,.aians td{border:1px solid var(--line);padding:4px 7px;text-align:left;vertical-align:top}.aians th{background:var(--soft)}
  .aimeta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:.84rem;color:var(--muted,#667)}
  .aicur::after{content:"▍";animation:aiblink 1s steps(2) infinite;color:var(--accent,#e8a317)}@keyframes aiblink{50%{opacity:0}}
  .bank .aibtn{white-space:nowrap}
  #aiJobBadge{position:fixed;right:14px;bottom:14px;z-index:900;max-width:min(380px,calc(100vw - 28px));background:#fff;border:1px solid var(--line);border-left:4px solid var(--accent,#e8a317);border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.18);padding:10px 12px;font-size:.9rem;line-height:1.45}
  #aiJobBadge>div+div{margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)}
  #aiJobBadge .sm{font-size:.8rem;color:var(--muted,#667)}#aiJobBadge .btn{margin-top:4px}
  `;
  function keyBoxHtml() {
    return '<details class="card aiset" id="aiset"><summary><b>⚙️ Mã AI</b> <span class="hint" style="margin:0" id="kSum"></span></summary>' +
      '<div class="row" style="margin-top:8px"><b style="flex:1">Google Gemini — miễn phí</b><span id="kSt"></span></div>' +
      '<ol class="steps"><li>Mở <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey ↗</a>, đăng nhập Gmail.</li><li>Bấm <b>Create API key</b>, rồi <b>Copy</b>.</li><li>Dán vào ô dưới, bấm <b>Lưu</b>. (Đã có mã AI ở Sổ từ vựng / Tự học TOEIC trên máy này thì dùng luôn, không cần dán lại.)</li></ol>' +
      '<form class="aikey" id="aiKeyF"><input type="password" placeholder="Dán mã AI của Google (bắt đầu bằng AQ. hoặc AIza)" autocomplete="off" spellcheck="false"><button class="btn primary" type="submit">Lưu</button><button class="btn" type="button" id="aiKeyDel">Xóa</button><button class="btn" type="button" id="aiKeyTest">Thử mã</button></form>' +
      '<p class="hint" style="margin:8px 0 0">Mã lưu trên máy này, chỉ gửi tới Google khi thầy/cô bấm dùng AI. Đề / tài liệu được gửi cho AI để soạn, phân tích. Claude không dùng được ở đây (gói Claude Pro không kèm quyền dùng trong phần mềm khác).</p></details>';
  }
  function keyState() {
    const has = !!(G() && G().key());
    const s = $('#kSt'); if (s) s.innerHTML = has ? '<span class="pill ok">đã có mã</span>' : '<span class="pill">chưa có mã</span>';
    const k = $('#kSum'); if (k) k.textContent = has ? '(đã có: Google Gemini)' : '(chưa có mã nào)';
    const d = $('#aiset'); if (d && !has) d.open = true;
    $$('[data-needkey]').forEach(el => el.classList.toggle('hide', has));
  }
  function bindKey() {
    const f = $('#aiKeyF'); if (!f) return;
    f.onsubmit = (e) => {
      e.preventDefault(); const v = f.querySelector('input').value.trim();
      if (!/^[A-Za-z0-9._\-]{20,}$/.test(v)) return toast('Mã không đúng dạng (mã Gemini bắt đầu bằng AIza… hoặc AQ.…)', 'bad');
      G().setKey(v); f.querySelector('input').value = ''; toast('Đã lưu mã Google Gemini', 'ok'); keyState(); const d = $('#aiset'); if (d) d.open = false;
      if (T()) T().renderBanks();
    };
    $('#aiKeyDel').onclick = () => { if (!G().key()) return; if (!confirm('Xóa mã Google Gemini trên máy này?')) return; G().setKey(null); toast('Đã xóa mã'); keyState(); };
    $('#aiKeyTest').onclick = async (e) => {
      const b = e.target; if (!G().key()) return toast('Chưa có mã — dán mã rồi bấm Lưu', 'warn');
      b.disabled = true; b.textContent = 'Đang thử…';
      try { const r = await G().ask('Trả lời ngắn.', 'Trả lời đúng một chữ: OK', null, null, { maxTokens: 64, parallel: true }); toast('Mã dùng tốt ✓ (' + r.model + ')', 'ok'); }
      catch (er) { toast(er.message === 'NOKEY' ? 'Chưa có mã' : er.message, 'bad'); }
      b.disabled = false; b.textContent = 'Thử mã';
    };
    keyState();
  }
  const noKeyMsg = () => '<div class="msg warn" style="margin:8px 0 0">Chưa có mã Google Gemini (miễn phí). Mở mục <b>⚙️ Mã AI</b> bên dưới để thêm mã (khoảng 1 phút).</div>';
  function openKeyBox() { const s = $('#aiset'); if (s) { s.open = true; s.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }

  function buildUI() {
    const tabs = document.getElementById('tabs'), setupSec = document.getElementById('sec-setup');
    if (!tabs || !setupSec || document.getElementById('sec-ai')) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const tb = document.createElement('button'); tb.className = 'tab'; tb.dataset.tab = 'ai'; tb.textContent = '🤖 AI soạn đề';
    tabs.insertBefore(tb, tabs.querySelector('[data-tab="setup"]'));
    const sec = document.createElement('section'); sec.className = 'section'; sec.id = 'sec-ai';
    sec.innerHTML = '<div class="card"><h2 style="margin:0 0 6px">🤖 AI soạn đề &amp; phân tích đề <span class="pill">Google Gemini — miễn phí</span></h2>' +
      '<p class="hint" style="margin:0 0 10px">' + (EN ? 'Soạn đề TOEIC / Tiếng Anh mới (Part 5, 6, 7, điền từ, viết) — ' : 'Soạn đề môn học, mô đun mới (trắc nghiệm, điền khuyết, tự luận) — ') + 'theo chủ đề, theo tài liệu thầy/cô có, hoặc tạo câu mới tương tự ngân hàng có sẵn. AI tự làm đáp án và giải thích. Đề soạn xong thành <b>ngân hàng câu hỏi</b> (dùng ngay ở tab 2) và tải được <b>file Word</b> theo mẫu để sửa. Đề chưa có đáp án: AI tự tạo đáp án khi nạp.</p>' +
      '<div class="aitabs"><button class="btn on" data-aiv="make">✍️ Soạn đề bằng AI</button><button class="btn" data-aiv="anal">📊 Phân tích &amp; sửa đề</button></div></div>' +
      '<div id="aiMake"></div><div id="aiAnal" class="hide"></div>' + keyBoxHtml();
    setupSec.parentNode.insertBefore(sec, setupSec);
    $$('[data-aiv]', sec).forEach(b => b.onclick = () => { $$('[data-aiv]', sec).forEach(x => x.classList.toggle('on', x === b)); $('#aiMake').classList.toggle('hide', b.dataset.aiv !== 'make'); $('#aiAnal').classList.toggle('hide', b.dataset.aiv !== 'anal'); ls(KP + 'view', b.dataset.aiv); if (b.dataset.aiv === 'anal') renderAnal(); });
    renderMake(); bindKey();
    if (ls(KP + 'view') === 'anal') $('[data-aiv="anal"]', sec).click();
  }

  /* ------------------------------ ✍️ Soạn đề ------------------------------ */
  let lastItems = null, lastModel = '', docTxt = '', docName = '';
  function renderMake() {
    const box = $('#aiMake'); if (!box) return;
    const s = jget(KP + 'make', {});
    const banks = T() ? T().banks().filter(b => !b.book) : [];
    box.innerHTML = '<div class="card"><h3 style="margin:0 0 8px">✍️ Soạn đề bằng AI</h3>' +
      '<label>Soạn theo</label><div class="aisrc">' + [['topic', '📝 Chủ đề / yêu cầu'], ['doc', '📄 Tài liệu của thầy/cô (Word, PDF, txt)'], ['bank', '♻️ Câu mới tương tự ngân hàng có sẵn']].map(m => '<label><input type="radio" name="aiMode" value="' + m[0] + '"' + ((s.mode || 'topic') === m[0] ? ' checked' : '') + '> ' + m[1] + '</label>').join('') + '</div>' +
      '<div class="grid g2">' + (EN ? '' : '<div><label>Môn học / mô đun</label><input type="text" id="aiSubj" placeholder="VD: An toàn lao động; Vận hành bơm ly tâm; Điện cơ bản" value="' + esc(s.subject || '') + '"></div>') +
      '<div><label>Tên ngân hàng (đề) sẽ tạo</label><input type="text" id="aiName" placeholder="' + (EN ? 'VD: TOEIC Part 5–7 – Unit 3' : 'VD: Kiểm tra 15 phút – Bài 2') + '" value="' + esc(s.name || '') + '"></div>' + (EN ? '<div><label>Mức độ</label><select id="aiLevel">' + LEVELS.map(l => '<option value="' + l[0] + '"' + ((s.level || 'mix') === l[0] ? ' selected' : '') + '>' + l[1] + '</option>').join('') + '</select></div>' : '') + '</div>' +
      (EN ? '' : '<div class="grid g2" style="margin-top:8px"><div><label>Mức độ</label><select id="aiLevel">' + LEVELS.map(l => '<option value="' + l[0] + '"' + ((s.level || 'mix') === l[0] ? ' selected' : '') + '>' + l[1] + '</option>').join('') + '</select></div><div><label>Đối tượng</label><input type="text" id="aiTarget" placeholder="VD: Cao đẳng nghề năm 1; Trung cấp" value="' + esc(s.target || '') + '"></div></div>') +
      '<div style="margin-top:8px"><label>Chủ đề / nội dung / yêu cầu thêm</label><textarea id="aiTopic" rows="3" placeholder="' + (EN ? 'VD: Chủ đề an toàn trong nhà máy, hội họp, du lịch công tác; tập trung thì hiện tại hoàn thành, giới từ, từ loại…' : 'VD: Bài 3 — Các loại van công nghiệp: cấu tạo, nguyên lý, ký hiệu; hoặc dán nội dung bài học, mục tiêu cần kiểm tra…') + '">' + esc(s.topic || '') + '</textarea></div>' +
      '<div id="aiSrcDoc" class="msg info" style="display:none"><div class="row"><input type="file" id="aiDocIn" accept=".docx,.pdf,.txt,application/pdf,text/plain"><span id="aiDocN" class="muted">' + (docName ? '📄 ' + esc(docName) + ' — ' + docTxt.length.toLocaleString('vi-VN') + ' ký tự' : 'Chưa chọn tài liệu') + '</span></div><div class="hint" style="margin:6px 0 0">AI chỉ ra câu hỏi trong phạm vi tài liệu (giáo trình, bài giảng, đề cương…). Tài liệu dài: AI đọc khoảng 90.000 ký tự đầu (≈ 30 trang).</div></div>' +
      '<div id="aiSrcBank" class="msg info" style="display:none">' + (banks.length ? '<div class="row"><label style="margin:0">Ngân hàng mẫu</label><select id="aiBankSrc" style="max-width:420px">' + banks.map(b => '<option value="' + b.id + '"' + (b.id === s.bank ? ' selected' : '') + '>' + esc(b.name) + ' (' + b.questions.length + ' câu)</option>').join('') + '</select></div><div class="hint" style="margin:6px 0 0">AI đọc các câu trong ngân hàng này rồi soạn câu MỚI cùng kiến thức, cùng dạng, khác nội dung — để có thêm đề luyện tập / đề thi lại.</div>' : 'Chưa có ngân hàng nào — nạp đề ở tab <b>1. Ngân hàng câu hỏi</b> trước.') + '</div>' +
      '<label style="margin-top:10px">Số câu cần soạn</label><div class="aikinds">' + KINDS.map(k => '<label><span>' + esc(k.t) + '</span><input type="number" min="0" max="' + (k.unit === 'đoạn' ? 20 : 200) + '" data-kind="' + k.id + '" value="' + (s.counts && s.counts[k.id] != null ? s.counts[k.id] : k.n) + '"><span class="muted" style="flex:none">' + k.unit + '</span></label>').join('') + '</div>' +
      '<div class="row" style="margin-top:6px"><button class="btn primary" id="aiGo">✨ Soạn đề</button><button class="btn hide" id="aiStop">■ Dừng</button><span class="hint" style="margin:0" id="aiProg"></span></div>' +
      '<div data-needkey>' + noKeyMsg() + '</div>' +
      '<div class="hint" style="margin-top:8px">AI có thể nhầm — thầy/cô xem lại đề trước khi cho học sinh làm (bấm “Xem / sửa” ở ngân hàng, hoặc sửa file Word rồi nạp lại).</div></div>' +
      '<div id="aiOut"></div>';
    const showSrc = () => { const m = ($('input[name="aiMode"]:checked') || {}).value || 'topic'; $('#aiSrcDoc').style.display = m === 'doc' ? '' : 'none'; $('#aiSrcBank').style.display = m === 'bank' ? '' : 'none'; };
    $$('input[name="aiMode"]').forEach(r => r.onchange = () => { showSrc(); saveForm(); });
    showSrc();
    $$('#aiMake input, #aiMake select, #aiMake textarea').forEach(el => { if (el.type !== 'file' && el.name !== 'aiMode') el.addEventListener('change', saveForm); });
    $('#aiDocIn').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return; const n = $('#aiDocN'); n.textContent = 'Đang đọc ' + f.name + '…';
      try { docTxt = (await docText(f)).trim(); docName = f.name; n.textContent = '📄 ' + f.name + ' — ' + docTxt.length.toLocaleString('vi-VN') + ' ký tự' + (docTxt.length > 90000 ? ' (AI đọc 90.000 ký tự đầu)' : ''); if (!$('#aiName').value.trim()) $('#aiName').value = f.name.replace(/\.[^.]+$/, '') + ' – AI'; }
      catch (er) { docTxt = ''; docName = ''; n.innerHTML = '<span style="color:var(--bad)">' + esc(er.message) + '</span>'; }
      e.target.value = '';
    };
    $('#aiGo').onclick = runCompose;
    $('#aiStop').onclick = () => stopJob();
    keyState();
    paintMake();
  }
  function readForm() {
    const counts = {}; $$('[data-kind]').forEach(i => { counts[i.dataset.kind] = Math.max(0, +i.value || 0); });
    return { mode: ($('input[name="aiMode"]:checked') || {}).value || 'topic', subject: ($('#aiSubj') || {}).value || '', name: $('#aiName').value.trim(), level: $('#aiLevel').value, target: ($('#aiTarget') || {}).value || '', topic: $('#aiTopic').value.trim(), counts, bank: ($('#aiBankSrc') || {}).value || '' };
  }
  function saveForm() { jset(KP + 'make', readForm()); }
  async function runCompose() {
    if (composing) return toast('AI đang soạn dở — đợi xong hoặc bấm Dừng', 'warn');
    if (!G() || !G().key()) { toast('Chưa có mã Google Gemini — thêm mã ở mục ⚙️ Mã AI', 'warn'); openKeyBox(); return; }
    const o = readForm(); saveForm();
    if (o.mode === 'topic' && !o.topic && !o.subject) return toast('Ghi chủ đề / nội dung cần soạn (hoặc chọn soạn theo tài liệu)', 'warn');
    if (o.mode === 'doc') { if (!docTxt) return toast('Chọn file tài liệu trước', 'warn'); o.doc = docTxt; }
    if (o.mode === 'bank') {
      const b = T().banks().find(x => x.id === o.bank); if (!b) return toast('Chọn ngân hàng mẫu', 'warn');
      o.sample = bankText(b, 1, b.questions.length, true); if (!o.subject) o.subject = b.name;
    }
    const total = Object.keys(o.counts).reduce((a, k) => a + o.counts[k], 0); if (!total) return toast('Ghi số câu cần soạn', 'warn');
    const name = o.name || (EN ? 'Đề TOEIC AI soạn' : 'Đề AI soạn') + ' ' + new Date().toLocaleDateString('vi-VN');
    startJob('compose', o, name);
  }
  /** Khung soạn đề theo dõi việc chạy ngầm (vẫn đúng khi chuyển tab rồi quay lại) */
  function paintMake() {
    const go = $('#aiGo'), stop = $('#aiStop'), pg = $('#aiProg'); if (!go) return;
    const mine = job && job.type === 'compose';
    const run = composing && job;
    go.disabled = !!run; stop.classList.toggle('hide', !(run && mine));
    if (!mine) { if (pg) pg.textContent = run ? 'AI đang soạn câu cho mục Nhóm câu hỏi (tab 2)…' : ''; return; }
    pg.innerHTML = job.status === 'run' ? '<span class="aicur">' + esc(jobMsg || 'Gemini đang soạn…') + '</span>'
      : job.status === 'done' ? 'Xong · đã lưu ' + nQ(job.items) + ' câu vào ngân hàng “' + esc(job.name) + '”'
      : job.status === 'stop' ? 'Đã dừng — phần đã soạn đã lưu. Bấm ↻ Làm tiếp ở góc dưới để soạn nốt.'
      : '<span style="color:var(--bad)">' + esc(job.err === 'NOKEY' ? 'Chưa có mã Gemini' : job.err || '') + '</span>';
    if (job.items.length) showPreview(job.items, job.status !== 'run');
  }
  listeners.push(() => paintMake());
  function showPreview(items, done) {
    const out = $('#aiOut'); if (!out) return;
    let n = 0; const nq = nQ(items);
    const cnt = {}; items.forEach(it => { cnt[it.kind] = (cnt[it.kind] || 0) + (it.type === 'passage' ? it.questions.length : 1); });
    const qh = (q) => '<div class="q"><b>Câu ' + (++n) + '.</b> ' + esc(q.stem || '').replace(/\[([^\]\n]{1,160})\]/g, '<u><b>[$1]</b></u>') +
      (q.type === 'mc' ? q.options.map((o, k) => '<div class="o' + (k === q.k ? ' ok' : '') + '">' + LET[k] + ') ' + esc(o) + (k === q.k ? ' ✓' : '') + '</div>').join('') : '') +
      (q.type === 'essay' ? '<div class="ex"><b>Đáp án gợi ý (' + q.points + ' điểm):</b> ' + esc(q.answer) + '</div>' : '') + (q.explain ? '<div class="ex">🤖 ' + esc(q.explain) + '</div>' : '') + '</div>';
    const name = job ? job.name : 'Đề AI soạn';
    out.innerHTML = '<div class="card"><div class="row"><h3 style="margin:0;flex:1">' + (done ? '✅ AI đã soạn ' : '⏳ Đang soạn… ') + nq + ' câu</h3>' +
      (nq ? '<span class="pill ok" id="aiSave">💾 Đã tự lưu vào ngân hàng “' + esc(name) + '”</span><button class="btn" id="aiWord">⬇ Tải file Word</button>' : '') + '</div>' +
      '<div class="hint" style="margin:4px 0 0">' + KINDS.filter(k => cnt[k.id]).map(k => k.t.split(' (')[0] + ': ' + cnt[k.id] + ' câu').join(' · ') + (lastModel ? ' · ' + esc(lastModel) : '') + '</div>' +
      '<div class="aiprev">' + items.map(it => it.type === 'passage' ? '<div class="ps"><b>' + esc(it.title || 'Đoạn văn') + '</b>\n' + esc(String(it.text).replace(/\[\[(\d+)\]\]/g, '-------($1)')) + '</div>' + it.questions.map(qh).join('') : qh(it)).join('') + '</div>' +
      (nq ? '<div class="hint" style="margin-top:8px">Câu soạn xong <b>tự lưu</b> vào ngân hàng sau mỗi lượt — chuyển tab, tắt máy giữa chừng cũng không mất, mở lại AI tự soạn tiếp. Dùng ở tab <b>2. Tạo đề &amp; link</b>; sửa câu: bấm “Xem / sửa” ở ngân hàng, hoặc tải file Word, sửa rồi nạp lại.</div>' : '') + '</div>';
    if ($('#aiWord')) $('#aiWord').onclick = async () => {
      try { const r = await itemsToBank(items, name); QA.download(r.blob, name.replace(/[\\/:*?"<>|]+/g, '_') + '.docx'); }
      catch (er) { toast('Không tạo được file Word: ' + er.message, 'bad'); }
    };
  }

  /* ------------------------------ 📊 Phân tích & sửa đề ------------------------------ */
  const ACTS = {
    analyze: { t: '📊 Phân tích đề', batch: 0, key: true, p: (txt) => 'Phân tích đề sau (giáo viên đọc để đánh giá đề):\n1. Tổng quan: số câu, các dạng câu' + (EN ? ' / Part' : '') + ', nội dung / chủ đề, mức độ khó chung' + (EN ? ' (ước tính band điểm TOEIC tương ứng)' : ' (tỉ lệ nhận biết – thông hiểu – vận dụng)') + '.\n2. Bảng thống kê ' + (EN ? 'các điểm ngữ pháp, từ vựng và dạng câu hỏi' : 'các đơn vị kiến thức / kỹ năng') + ' được kiểm tra (cột: Kiến thức | Các câu | Ghi chú).\n3. Những câu khó nhất (tối đa 8 câu): vì sao khó.\n4. Nhận xét chất lượng đề (phủ kiến thức, câu trùng ý, phân bố đáp án đúng A/B/C/D) và đề xuất cải thiện.\n\nĐỀ:\n' + txt },
    fix: { t: '🛠 Sửa đề (dò đáp án sai)', batch: 30, key: true, p: (txt) => 'Kiểm tra kỹ từng câu của đề sau như một người phản biện đề:\n- Đáp án ghi trong đề có đúng không? Nếu sai, nêu đáp án đúng và giải thích ngắn.\n- Lỗi chính tả, lỗi ' + (EN ? 'ngữ pháp' : 'thuật ngữ / kiến thức') + ', câu hỏi mơ hồ, có 2 đáp án cùng đúng, phương án bị trùng, thiếu phương án.\n\nTrình bày:\n### Các câu cần sửa\nBảng | Câu | Vấn đề | Đề xuất sửa | (chỉ liệt kê câu có vấn đề; đáp án sai thì ghi rõ “Đáp án đúng: X”).\n### Kết luận\n1–2 câu: đề dùng được chưa, bao nhiêu câu cần sửa. Nếu không có câu nào sai, nói rõ “Không thấy lỗi”.\n\nĐỀ:\n' + txt },
    vocab: EN
      ? { t: '📚 Từ vựng khó', batch: 60, key: false, p: (txt) => 'Tìm các từ vựng / cụm từ KHÓ hoặc quan trọng cho TOEIC trong đề sau (bỏ qua từ quá cơ bản; tối đa 30 từ). Trình bày một bảng:\n| Từ / cụm từ | Phiên âm IPA | Loại từ | Nghĩa tiếng Việt (theo ngữ cảnh trong đề) | Câu |\nSau bảng, thêm mục ### Cụm từ cố định hay gặp (collocation) — tối đa 10 cụm kèm nghĩa.\n\nĐỀ:\n' + txt }
      : { t: '📚 Thuật ngữ & kiến thức trọng tâm', batch: 60, key: false, p: (txt) => 'Từ đề sau, liệt kê các thuật ngữ chuyên môn và kiến thức trọng tâm học sinh cần nắm để làm tốt đề (tối đa 30 mục). Trình bày một bảng:\n| Thuật ngữ / kiến thức | Giải thích ngắn | Tiếng Anh (nếu có) | Câu |\nSau bảng, thêm mục ### Gợi ý ôn tập — 5–8 ý ngắn.\n\nĐỀ:\n' + txt }
  };
  function renderAnal() {
    const box = $('#aiAnal'); if (!box || !T()) return;
    const banks = T().banks().filter(b => !b.book);
    if (!banks.length) { box.innerHTML = '<div class="card"><div class="msg info" style="margin:0"><b>Chưa có đề nào.</b> Nạp đề ở tab <b>1. Ngân hàng câu hỏi</b>, rồi quay lại đây để AI phân tích, sửa đề, tạo đáp án.' + (EN ? ' (Đề TOEIC nguyên bộ dạng ảnh trang không phân tích được.)' : '') + '</div></div>'; return; }
    let bid = ls(KP + 'bank'); if (!banks.some(b => b.id === bid)) bid = banks[banks.length - 1].id;
    box.innerHTML = '<div class="card"><h3 style="margin:0 0 8px">📊 AI phân tích &amp; sửa đề</h3>' +
      '<div class="grid g2"><div><label>Đề (ngân hàng)</label><select id="aBank">' + banks.map(b => '<option value="' + b.id + '"' + (b.id === bid ? ' selected' : '') + '>' + esc(b.name) + ' (' + b.questions.length + ' câu)</option>').join('') + '</select></div>' +
      '<div><label>Câu</label><div class="row" style="flex-wrap:nowrap"><span>từ</span><input type="number" id="aFrom" min="1" value="1" style="width:80px"><span>đến</span><input type="number" id="aTo" min="1" style="width:80px"><span class="hint" style="margin:0" id="aRangeHint"></span></div></div></div>' +
      '<div class="row" style="margin-top:10px">' + Object.keys(ACTS).map(k => '<button class="btn primary" data-act="' + k + '">' + ACTS[k].t + '</button>').join('') + '<button class="btn" id="aKey">🤖 Tạo đáp án cho câu chưa có</button></div>' +
      '<div data-needkey>' + noKeyMsg() + '</div>' +
      '<div class="hint" style="margin-top:8px">• <b>Phân tích đề</b>: dạng câu, kiến thức, độ khó, câu khó nhất, nhận xét đề. • <b>Sửa đề</b>: dò đáp án sai, lỗi chính tả, câu mơ hồ (đề dài chia nhiều lượt). • <b>' + (EN ? 'Từ vựng khó' : 'Thuật ngữ') + '</b>: bảng ' + (EN ? 'từ, phiên âm, nghĩa theo ngữ cảnh' : 'thuật ngữ, giải thích, gợi ý ôn tập') + '. • <b>Tạo đáp án</b>: AI chọn đáp án cho câu trắc nghiệm chưa có đáp án, viết đáp án gợi ý cho câu tự luận. AI có thể nhầm — câu AI báo sai, thầy/cô kiểm tra rồi sửa ở <b>Xem / sửa</b>.</div></div>' +
      '<div id="aOut"></div>';
    const B = () => T().banks().find(b => b.id === $('#aBank').value);
    const paint = () => {
      const b = B(); if (!b) return; $('#aTo').max = $('#aFrom').max = b.questions.length; if (!$('#aTo').value || +$('#aTo').value > b.questions.length) $('#aTo').value = b.questions.length;
      const nk = needKey(b).length; $('#aRangeHint').textContent = '(đề có ' + b.questions.length + ' câu' + (nk ? ', ' + nk + ' câu chưa có đáp án' : '') + ')';
      $('#aKey').disabled = !nk; $('#aKey').textContent = nk ? '🤖 Tạo đáp án cho ' + nk + ' câu chưa có' : '✓ Câu nào cũng có đáp án';
      const saved = jget(KP + 'res.' + b.id, null), out = $('#aOut');
      if (out.dataset.live) return;
      out.innerHTML = saved ? '<div class="card aians"><div class="aimeta" style="margin:0 0 6px">Lần trước: <b>' + esc(saved.t) + '</b> · ' + new Date(saved.at).toLocaleString('vi-VN') + ' · ' + esc(saved.model) + '</div>' + G().md(saved.text) + '<div class="aimeta"><button class="btn sm" id="aCopy">Sao chép</button></div></div>' : '';
      if ($('#aCopy')) $('#aCopy').onclick = () => copy(saved.text);
    };
    $('#aBank').onchange = () => { ls(KP + 'bank', $('#aBank').value); $('#aTo').value = ''; delete $('#aOut').dataset.live; paint(); };
    $$('[data-act]', box).forEach(btn => btn.onclick = () => runAct(btn.dataset.act));
    $('#aKey').onclick = async () => {
      const b = B(); const btn = $('#aKey');
      if (!G().key()) { toast('Chưa có mã Google Gemini', 'warn'); openKeyBox(); return; }
      btn.disabled = true;
      try { const r = await keyBank(b, (d, n) => { btn.textContent = '🤖 Đang tạo… ' + d + '/' + n; }); await T().saveBanks(); toast('Gemini đã làm đáp án: ' + r.mc + ' câu trắc nghiệm' + (r.es ? ', ' + r.es + ' câu tự luận' : ''), 'ok'); }
      catch (e) { toast('Chưa tạo được đáp án: ' + (e.message === 'NOKEY' ? 'chưa có mã Gemini' : e.message), 'bad'); }
      paint();
    };
    const runAct = async (act) => {
      const b = B(), A = ACTS[act];
      if (!G().key()) { toast('Chưa có mã Google Gemini', 'warn'); openKeyBox(); return; }
      const from = Math.max(1, +$('#aFrom').value || 1), to = Math.min(b.questions.length, +$('#aTo').value || b.questions.length);
      if (to < from) return toast('Khoảng câu không đúng', 'warn');
      const out = $('#aOut'); out.dataset.live = '1';
      const batches = []; if (A.batch && to - from + 1 > A.batch) { for (let s = from; s <= to; s += A.batch) batches.push([s, Math.min(to, s + A.batch - 1)]); } else batches.push([from, to]);
      let all = '', model = '';
      out.innerHTML = '<div class="card aians"><div class="aimeta" style="margin:0 0 6px"><b>' + A.t + '</b> · ' + esc(b.name) + ' · câu ' + from + '–' + to + ' · Google Gemini <span class="spacer"></span><button class="btn sm" id="aStop">■ Dừng</button></div><div id="aTx"><span class="muted aicur">AI đang đọc đề</span></div><div class="aimeta" id="aMeta"></div></div>';
      $('#aStop').onclick = () => G().stop();
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const t0 = Date.now();
      try {
        for (let k = 0; k < batches.length; k++) {
          const [s, e] = batches[k]; let txt = bankText(b, s, e, A.key);
          if (act === 'analyze' && txt.length > 80000) { txt = txt.slice(0, 80000); all += '> Đề dài, AI chỉ đọc phần đầu (khoảng 80.000 ký tự).\n\n'; }
          const prefix = all + (batches.length > 1 ? '\n\n## Câu ' + s + '–' + e + '\n\n' : '');
          const r = await G().ask(SYS + ' Trả lời bằng tiếng Việt, dùng Markdown đơn giản (### tiêu đề, gạch đầu dòng, bảng | khi cần, **in đậm**).', A.p(txt), t => { const el = $('#aTx'); if (el) el.innerHTML = G().md(prefix + t) + '<span class="aicur"></span>'; }, w => { const el = $('#aTx'); if (el) el.innerHTML = (prefix ? G().md(prefix) : '') + '<span class="muted aicur">' + esc(w) + '</span>'; });
          all = prefix + r.text; model = r.model;
          if (batches.length > 1 && $('#aMeta')) $('#aMeta').textContent = 'Xong ' + (k + 1) + '/' + batches.length + ' lượt…';
        }
        $('#aTx').innerHTML = G().md(all);
        $('#aMeta').innerHTML = esc(model) + ' · ' + ((Date.now() - t0) / 1000).toFixed(1) + ' giây · <button class="btn sm" id="aCopy2">Sao chép</button>';
        $('#aCopy2').onclick = () => copy(all); const sb = $('#aStop'); if (sb) sb.remove();
        jset(KP + 'res.' + b.id, { t: A.t, at: Date.now(), model, text: all.slice(0, 60000) });
      } catch (e) {
        const sb = $('#aStop'); if (sb) sb.remove();
        const el = $('#aTx'); if (!el) return;
        if (e.name === 'AbortError') { el.innerHTML = (all ? G().md(all) : '') + '<div class="msg info" style="margin:8px 0 0">Đã dừng.</div>'; return; }
        el.innerHTML = (all ? G().md(all) : '') + '<div class="msg bad row" style="margin:8px 0 0"><span style="flex:1;min-width:0">' + esc(e.message === 'NOKEY' ? 'Chưa có mã Gemini' : e.message) + '</span><button class="btn sm primary" id="aRetry">↻ Thử lại</button></div>';
        $('#aRetry').onclick = () => runAct(act);
      }
    };
    paint(); keyState();
  }
  function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Đã sao chép', 'ok'), () => toast('Không sao chép được', 'bad')); }

  buildUI();
  window.QuizAI = {
    hasKey: () => !!(G() && G().key()), gradeEssay, keyBank, keyBankBg, resumeAll, startJob, stopJob, onJob: (f) => listeners.push(f), job: () => job, busy: () => composing, needKey, mcNeed, bankText, compose, itemsToBank, toLines,
    onShow() { renderMake(); bindKeyHolder(); if (!$('#aiAnal').classList.contains('hide')) renderAnal(); keyState(); },
    openKey() { const t = document.querySelector('.tab[data-tab="ai"]'); if (t) t.click(); setTimeout(openKeyBox, 50); }
  };
  function bindKeyHolder() { /* hộp mã AI dựng một lần, chỉ cập nhật trạng thái */ keyState(); }
})();
