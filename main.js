/* =====================================================================
 * Trộn đề thi Online — bản ứng dụng Windows / macOS (Electron)
 * Phần mềm được tạo bởi Lê Duy Nam — Giảng viên Trường Cao đẳng Dầu khí
 *
 * - Mở trang web phần mềm (siteUrl trong app-config.json) => luôn là bản mới nhất (tự cập nhật,
 *   không cần tải bản cài mới). Mất mạng / mạng treo quá 15 giây / chưa điền siteUrl => dùng bản trang
 *   web đóng gói sẵn trong thư mục app/ và hiện dòng báo "đang dùng bản ngoại tuyến".
 * - v3.5: lần đầu mở trang online, tự chuyển dữ liệu đã lưu trong bản đóng gói (ngân hàng câu hỏi,
 *   cài đặt máy chủ, đề đang soạn…) sang trang online để giáo viên không bị "mất" dữ liệu.
 * - Trang làm bài (thi.html): bật chống chụp/quay màn hình của hệ điều hành
 *   (Windows 10 2004+ / 11: cửa sổ bị loại khỏi ảnh chụp, Snipping Tool, quay màn hình, chia sẻ Teams/Zoom).
 * ===================================================================== */
'use strict';
const { app, BrowserWindow, Menu, shell, protocol, session, dialog, net } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');

const APP_TITLE = 'Trộn đề thi Online';
const AUTHOR = 'Lê Duy Nam — Giảng viên Trường Cao đẳng Dầu khí';
const ICON = path.join(__dirname, 'build', 'icon.png');
const APP_DIR = path.join(__dirname, 'app');

function readConfig() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'app-config.json'), 'utf8')); } catch (e) { return {}; }
}
const cfg = readConfig();
let SITE = String(cfg.siteUrl || '').trim();
if (SITE && !/^https:\/\//i.test(SITE)) SITE = '';
if (SITE) SITE = SITE.replace(/[^/]*\.html.*$/i, '').replace(/\/?$/, '/');
const LOCAL = 'app://local/';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

if (!app.requestSingleInstanceLock()) { app.quit(); }

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.mp3': 'audio/mpeg', '.mjs': 'text/javascript; charset=utf-8', '.pdf': 'application/pdf'
};

function serveLocal(request) {
  const u = new URL(request.url);
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(APP_DIR, p));
  if (!file.startsWith(APP_DIR)) return new Response('Forbidden', { status: 403 });
  let data;
  try { data = fs.readFileSync(file); } catch (e) { return new Response('Không tìm thấy: ' + p, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } }); }
  if (p === '/js/config.js') {
    // gắn địa chỉ trang web công khai để link gửi học sinh trỏ đúng trang online
    data = Buffer.concat([data, Buffer.from('\nwindow.QUIZ_PUBLIC_URL = ' + JSON.stringify(SITE) + ';\n', 'utf8')]);
  }
  return new Response(data, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' } });
}

function isOurs(url) {
  if (!url) return false;
  if (url.startsWith(LOCAL)) return true;
  if (SITE && url.startsWith(SITE)) return true;
  // link làm bài của giáo viên khác (trang web khác) vẫn mở trong ứng dụng để được chống chụp màn hình
  return /^https:\/\/[^?#]+\/thi\.html\?/i.test(url);
}
function isExam(url) { return /\/thi\.html(\?|#|$)/i.test(url || ''); }
function protect(win, url) {
  try { win.setContentProtection(isExam(url) || !!cfg.protectAll); } catch (e) { /* hệ điều hành không hỗ trợ */ }
}

const webPrefs = () => ({ contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: !!cfg.devTools, spellcheck: false });

/* ---------- v3.5: tự cập nhật = mở trang online; mất mạng => bản cài sẵn ---------- */
const OFFLINE_BAR = (retry) => `(function(){try{if(document.getElementById('tdtOffline'))return;var d=document.createElement('div');d.id='tdtOffline';
d.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:2147483646;background:#fff4d6;color:#7a4b00;border-top:1px solid #e5c56b;font:14px/1.4 system-ui,sans-serif;padding:7px 12px;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap';
d.innerHTML='📴 Không kết nối được trang web — đang dùng <b>bản đã cài sẵn trong máy</b> (có thể chưa có tính năng mới). <button id="tdtRetry" style="padding:4px 12px;border-radius:7px;border:1px solid #c79a2b;background:#fff;cursor:pointer">Thử lại</button>';
document.body.appendChild(d);document.getElementById('tdtRetry').onclick=function(){location.href=${JSON.stringify(retry)};};}catch(e){}})();`;
// Đọc toàn bộ dữ liệu đã lưu (localStorage + IndexedDB 'quizapp'/'kv') — trả về chuỗi JSON
const DUMP_JS = `(async function(){var ls={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);ls[k]=localStorage.getItem(k);}
var kv=await new Promise(function(res){var rq;try{rq=indexedDB.open('quizapp',1);}catch(e){return res([]);}
rq.onupgradeneeded=function(){rq.result.createObjectStore('kv');};rq.onerror=function(){res([]);};
rq.onsuccess=function(){try{var out=[];var c=rq.result.transaction('kv').objectStore('kv').openCursor();c.onsuccess=function(){var cu=c.result;if(cu){out.push([cu.key,cu.value]);cu.continue();}else{rq.result.close();res(out);}};c.onerror=function(){res(out);};}catch(e){res([]);}};});
return JSON.stringify({ls:ls,kv:kv});})()`;
// Ghi vào trang online những mục CHƯA có (không đè dữ liệu đã có) — trả về số mục đã chép
const RESTORE_JS = (json) => `(async function(){var d=JSON.parse(${JSON.stringify(json)}),n=0;
Object.keys(d.ls||{}).forEach(function(k){if(localStorage.getItem(k)===null){localStorage.setItem(k,d.ls[k]);n++;}});
n+=await new Promise(function(res){var rq;try{rq=indexedDB.open('quizapp',1);}catch(e){return res(0);}
rq.onupgradeneeded=function(){rq.result.createObjectStore('kv');};rq.onerror=function(){res(0);};
rq.onsuccess=function(){var db=rq.result,m=0,list=d.kv||[];if(!list.length){db.close();return res(0);}var t=db.transaction('kv','readwrite'),st=t.objectStore('kv');
list.forEach(function(p){var g=st.get(p[0]);g.onsuccess=function(){if(g.result===undefined){st.put(p[1],p[0]);m++;}};});
t.oncomplete=function(){db.close();res(m);};t.onerror=function(){res(m);};};});
return n;})()`;
const MIG_FLAG = () => path.join(app.getPath('userData'), 'da-chuyen-du-lieu-sang-trang-online.txt');
let migrating = false;
async function migrateToSite(win) {
  if (!SITE || migrating) return;
  try { if (fs.existsSync(MIG_FLAG())) return; } catch (e) { return; }
  migrating = true;
  let hidden = null;
  try {
    hidden = new BrowserWindow({ show: false, webPreferences: webPrefs() });
    await hidden.loadURL(LOCAL + 'huong-dan.html');
    const dump = await hidden.webContents.executeJavaScript(DUMP_JS, true);
    const d = JSON.parse(dump || '{}');
    let n = 0;
    if ((d.kv && d.kv.length) || (d.ls && Object.keys(d.ls).length)) n = await win.webContents.executeJavaScript(RESTORE_JS(dump), true);
    fs.writeFileSync(MIG_FLAG(), 'Đã chuyển ' + n + ' mục lúc ' + new Date().toISOString() + '\n');
    if (n > 0 && !win.isDestroyed()) win.webContents.reload();
  } catch (e) { /* lần sau thử lại */ }
  finally { migrating = false; try { if (hidden && !hidden.isDestroyed()) hidden.destroy(); } catch (e) { /* bỏ qua */ } }
}

function wire(win) {
  const wc = win.webContents;
  let fellBack = null, loadTimer = null;
  const clearTimer = () => { if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; } };
  const fallBack = (url) => {
    clearTimer();
    const rest = (url && SITE && url.startsWith(SITE) ? url.slice(SITE.length) : '') || 'index.html';
    fellBack = SITE + rest;
    win.loadURL(LOCAL + rest);
  };
  wc.on('did-start-navigation', (e) => {
    if (!e || !e.isMainFrame || !SITE || !e.url || !e.url.startsWith(SITE)) return;
    clearTimer();
    loadTimer = setTimeout(() => { if (!win.isDestroyed() && wc.isLoadingMainFrame()) { wc.stop(); fallBack(e.url); } }, 15000);   // mạng treo
  });
  wc.on('did-finish-load', () => {
    clearTimer();
    const u = wc.getURL();
    if (u.startsWith(LOCAL) && SITE && fellBack) wc.executeJavaScript(OFFLINE_BAR(fellBack)).catch(() => {});
    if (SITE && u.startsWith(SITE)) { fellBack = null; migrateToSite(win); }
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (isOurs(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 1200, height: 840, icon: ICON, title: APP_TITLE, backgroundColor: '#0b3d5c', webPreferences: webPrefs() } };
    }
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (child) => { wire(child); });
  wc.on('will-navigate', (e, url) => {
    if (!isOurs(url) && /^(https?|mailto):/i.test(url)) { e.preventDefault(); shell.openExternal(url); }
  });
  wc.on('did-start-navigation', (e) => { if (e && e.isMainFrame && e.url) protect(win, e.url); });
  wc.on('did-navigate', (e, url) => protect(win, url));
  wc.on('did-navigate-in-page', (e, url) => protect(win, url));
  wc.on('did-fail-load', (e, code, desc, url, isMain) => {
    // mất mạng => chuyển sang bản đóng gói sẵn
    if (isMain && SITE && url && url.startsWith(SITE) && code !== -3) fallBack(url);
  });
  // Chặn các phím mở công cụ nhà phát triển / tải lại khi đang làm bài
  wc.on('before-input-event', (e, input) => {
    if (!isExam(wc.getURL())) return;
    const k = (input.key || '').toLowerCase();
    if (k === 'f12' || ((input.control || input.meta) && input.shift && ['i', 'j', 'c'].includes(k))) e.preventDefault();
  });
}

function createWindow(startUrl) {
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 880, minHeight: 600, title: APP_TITLE, icon: ICON,
    backgroundColor: '#0b3d5c', show: false, webPreferences: webPrefs()
  });
  win.once('ready-to-show', () => win.show());
  wire(win);
  protect(win, startUrl);
  win.loadURL(startUrl);
  return win;
}

function home() { return (SITE || LOCAL) + 'index.html'; }
function go(page) {
  const w = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  const base = (w && w.webContents.getURL().startsWith(LOCAL)) ? LOCAL : (SITE || LOCAL);
  if (w) w.loadURL(base + page); else createWindow(base + page);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ label: APP_TITLE, submenu: [{ label: 'Giới thiệu', click: about }, { type: 'separator' }, { role: 'hide', label: 'Ẩn' }, { role: 'quit', label: 'Thoát' }] }] : []),
    { label: 'Tệp', submenu: [
      { label: 'Trang chủ', accelerator: 'CmdOrCtrl+H', click: () => go('index.html') },
      { label: 'Trang giáo viên', accelerator: 'CmdOrCtrl+G', click: () => go('giaovien.html') },
      { label: 'Sổ từ vựng TOEIC', accelerator: 'CmdOrCtrl+T', click: () => go('tuvung/index.html') },
      { label: 'Đề Tiếng Anh (TOEIC)', click: () => go('tienganh.html') },
      { label: 'Hướng dẫn', click: () => go('huong-dan.html') },
      { type: 'separator' },
      isMac ? { role: 'close', label: 'Đóng cửa sổ' } : { role: 'quit', label: 'Thoát' }
    ] },
    { label: 'Chỉnh sửa', submenu: [
      { role: 'undo', label: 'Hoàn tác' }, { role: 'redo', label: 'Làm lại' }, { type: 'separator' },
      { role: 'cut', label: 'Cắt' }, { role: 'copy', label: 'Sao chép' }, { role: 'paste', label: 'Dán' }, { role: 'selectAll', label: 'Chọn tất cả' }
    ] },
    { label: 'Xem', submenu: [
      { role: 'reload', label: 'Tải lại' },
      { type: 'separator' },
      { role: 'zoomIn', label: 'Phóng to' }, { role: 'zoomOut', label: 'Thu nhỏ' }, { role: 'resetZoom', label: 'Cỡ chữ mặc định' },
      { type: 'separator' },
      { role: 'togglefullscreen', label: 'Toàn màn hình' }
    ] },
    { label: 'Trợ giúp', submenu: [{ label: 'Kiểm tra cập nhật bản cài…', click: () => checkUpdate(true) }, { label: 'Giới thiệu phần mềm', click: about }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------------- v3.8: CẬP NHẬT BẢN CÀI — cài đè, không cần gỡ bản cũ ----------------
 * Nội dung phần mềm đã tự cập nhật theo trang web. Chỉ khi phần vỏ (bản cài) có thay đổi, trang web ghi số bản
 * trong app-version.json → phần mềm hỏi "Cập nhật ngay": Windows tự tải bản cài và mở lên để cài đè (giữ nguyên dữ liệu);
 * Mac mở link tải .dmg (kéo vào Applications, chọn Thay thế). */
const REPO = String(cfg.updateRepo || 'leduynampvmtc-spec/Tron_de_thi_desktop').trim();
const DL = (f) => 'https://github.com/' + REPO + '/releases/latest/download/' + f;
const SKIP_FILE = () => path.join(app.getPath('userData'), 'bo-qua-ban-cai.txt');
function newer(a, b) {
  const x = String(a || '').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0), y = String(b || '').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}
async function checkUpdate(manual) {
  let info = null;
  try {
    if (!SITE) throw new Error('no site');
    const r = await net.fetch(SITE + 'app-version.json?t=' + Date.now(), { cache: 'no-store' });
    if (r.ok) info = await r.json();
  } catch (e) { info = null; }
  const want = info && info.desktop;
  if (!want || !newer(want, app.getVersion())) {
    if (manual) dialog.showMessageBox({ type: 'info', title: 'Kiểm tra cập nhật', icon: ICON, buttons: ['Đóng'], message: info ? 'Phần mềm đang là bản mới nhất (' + app.getVersion() + ').' : 'Chưa kiểm tra được (máy đang mất mạng?).', detail: info ? 'Tính năng mới trên trang web được tự cập nhật mỗi khi mở phần mềm có mạng, không cần cài lại.' : '' });
    return;
  }
  try { if (!manual && fs.readFileSync(SKIP_FILE(), 'utf8').trim() === want) return; } catch (e) { /* chưa bỏ qua bản nào */ }
  const win = process.platform === 'win32', portable = !!process.env.PORTABLE_EXECUTABLE_FILE;
  const btns = win && !portable ? ['Cập nhật ngay', 'Để sau', 'Bỏ qua bản này'] : ['Tải bản mới', 'Để sau', 'Bỏ qua bản này'];
  const how = win && !portable ? 'Bấm "Cập nhật ngay": phần mềm tự tải bản cài rồi mở lên — bấm Tiếp / Cài đặt là xong. Cài đè lên bản cũ, KHÔNG cần gỡ, ngân hàng câu hỏi và cài đặt vẫn giữ nguyên.'
    : win ? 'Bản chạy ngay (không cài): tải file mới về, xóa file cũ đi là xong — dữ liệu vẫn giữ nguyên.'
    : 'Mở file .dmg vừa tải, kéo biểu tượng vào thư mục Applications, chọn "Thay thế" (Replace). Không cần gỡ bản cũ, dữ liệu vẫn giữ nguyên.';
  const { response } = await dialog.showMessageBox({ type: 'info', title: 'Có bản cài mới', icon: ICON, buttons: btns, defaultId: 0, cancelId: 1,
    message: 'Có bản cài mới ' + want + ' (máy đang dùng ' + app.getVersion() + ').', detail: (info.note ? info.note + '\n\n' : '') + how });
  if (response === 2) { try { fs.writeFileSync(SKIP_FILE(), want); } catch (e) { } return; }
  if (response !== 0) return;
  if (win && !portable) {
    const w = BrowserWindow.getAllWindows()[0];
    try {
      if (w) w.setProgressBar(2);
      const r = await net.fetch(DL('TronDeThi-CaiDat-Windows.exe'));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const f = path.join(os.tmpdir(), 'TronDeThi-CaiDat-' + want + '.exe');
      fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
      if (w) w.setProgressBar(-1);
      const err = await shell.openPath(f);
      if (err) throw new Error(err);
      setTimeout(() => app.quit(), 800);   // đóng phần mềm để bộ cài ghi đè
    } catch (e) {
      if (w) w.setProgressBar(-1);
      dialog.showMessageBox({ type: 'warning', title: 'Chưa tải được', icon: ICON, buttons: ['Mở trang tải'], message: 'Chưa tải được bản cài tự động (' + e.message + ').', detail: 'Phần mềm sẽ mở trang tải — tải TronDeThi-CaiDat-Windows.exe rồi chạy để cài đè.' })
        .then(() => shell.openExternal(DL('TronDeThi-CaiDat-Windows.exe')));
    }
  } else if (win) shell.openExternal(DL('TronDeThi-ChayNgay-Windows.exe'));
  else shell.openExternal(DL(process.arch === 'arm64' ? 'TronDeThi-Mac-arm64.dmg' : 'TronDeThi-Mac-x64.dmg'));
}

function about() {
  dialog.showMessageBox({
    type: 'info', title: 'Giới thiệu', icon: ICON, buttons: ['Đóng'],
    message: APP_TITLE + ' — phiên bản ' + app.getVersion(),
    detail: 'Phần mềm trộn đề trắc nghiệm, điền khuyết và tự luận.\n\nPhần mềm được tạo bởi ' + AUTHOR + '.\n\n' +
      (SITE ? 'Tự cập nhật: phần mềm mở trang web ' + SITE + ' nên luôn có tính năng mới nhất khi có mạng; mất mạng thì dùng bản đã cài sẵn trong máy.' : 'Đang dùng bản đóng gói sẵn (chưa cấu hình địa chỉ trang web).')
  });
}

app.on('second-instance', () => {
  const w = BrowserWindow.getAllWindows()[0];
  if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
});

// Dấu hiệu để trang web biết đang chạy trong phần mềm (dùng cho đề "Bắt buộc làm bằng phần mềm")
app.userAgentFallback = (app.userAgentFallback || '') + ' TronDeThiApp/' + app.getVersion();

app.whenReady().then(() => {
  protocol.handle('app', serveLocal);
  // YouTube (nhạc nền) cần Referer hợp lệ khi chạy trong bản đóng gói sẵn
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube.com/*', 'https://*.youtube.com/*', 'https://*.youtube-nocookie.com/*', 'https://*.googlevideo.com/*', 'https://*.ytimg.com/*'] },
    (d, cb) => {
      const h = d.requestHeaders;
      if (!h.Referer || /^app:/i.test(h.Referer)) h.Referer = SITE || 'https://www.youtube.com/';
      cb({ requestHeaders: h });
    });
  buildMenu();
  createWindow(home());
  setTimeout(() => checkUpdate(false).catch(() => {}), 6000);   // v3.8: hỏi cài bản mới nếu phần vỏ có thay đổi
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(home()); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
