(function () {
'use strict';
const E = window.Engine, R = window.Room, S = window.Sfx;
const stage = document.getElementById('stage'), screen = document.getElementById('screen'),
  overlay = document.getElementById('overlay'), toasts = document.getElementById('toasts');
const H = 432;
let W = 936, scale = 1;

const load = (k, d) => { try { const v = localStorage.getItem('okey.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem('okey.' + k, JSON.stringify(v)); } catch (e) {} };
const settings = Object.assign({ name: '', sound: true, vibration: true, felt: 'green' }, load('settings', {}));
const cid = load('cid', null) || Math.random().toString(36).slice(2, 12);
save('cid', cid);
let opts = Object.assign({ mode: '101', katlamali: false, esli: false, renkli: false, hands: 5, startPoints: 20, time: 45, level: 1 }, load('opts', {}));

let page = 'home', session = null, isHost = false, offline = false, view = null, lobby = null;
let rack = new Array(32).fill(null), rackHand = -1, lastEvent = 0, wasMine = false, sel = null, pendingSlot = null, pendingTile = null, netCount = 0, lost = false, newTiles = new Set(), resultHidden = false, deadlineAt = 0;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AV = ['#e0673c', '#3d7de0', '#9b56d6', '#1f9d6b'];
const avatar = (name, seat) => `<div class="av" style="background:${AV[seat]}">${esc((name || '?')[0].toLocaleUpperCase('tr'))}</div>`;

function applySettings() {
  S.enabled = settings.sound; S.vibration = settings.vibration;
  document.body.className = 'felt-' + settings.felt;
  save('settings', settings);
}
function resize() {
  // kamera çentiği: arka plan tüm ekranı kaplar, oyun güvenli alanda kalır
  let l = 0, r = 0;
  if (window.Android && window.Android.insets) [l, r] = window.Android.insets().split(',').map(Number);
  const iw = window.innerWidth - l - r, ih = window.innerHeight;
  W = Math.round(Math.max(780, Math.min(1000, H * iw / ih)));
  scale = Math.min(iw / W, ih / H);
  stage.style.width = W + 'px';
  stage.style.marginLeft = -W / 2 + (l - r) / 2 + 'px';
  stage.style.marginTop = -H / 2 + 'px';
  stage.style.transform = `scale(${scale})`;
  render();
}
const local = e => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };

function toast(text) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = text;
  toasts.appendChild(d); while (toasts.children.length > 3) toasts.firstChild.remove();
  setTimeout(() => d.remove(), 2600);
}

/* ---------- Taş çizimi ---------- */
function tileHTML(id, okey, extra, attrs) {
  const f = E.face(id, okey), fake = E.isFake(id);
  const cls = ['tile', 'c' + f.c, extra || ''];
  if (E.isOkey(id, okey)) cls.push('isokey');
  if (fake) cls.push('fake');
  return `<div class="${cls.join(' ')}" ${attrs || ''}>${fake ? `<i>✿</i><u>${f.n}</u>` : `<i>${f.n}</i><u></u>`}</div>`;
}

/* ---------- Ekranlar ---------- */
function coverArt() {
  const tile = (x, y, r, n, col, star) => `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-34" y="-44" width="68" height="96" rx="11" fill="#bfa878"/><rect x="-34" y="-48" width="68" height="94" rx="11" fill="${star ? '#ffe38f' : '#fbf5e2'}"/><text y="4" font-size="44" font-weight="900" text-anchor="middle" fill="${col}" font-family="sans-serif">${n}</text>${star ? `<path d="M0 14l4 9 10 1-7.5 6.5 2.3 9.5L0 35l-8.8 5 2.3-9.5L-14 24l10-1z" fill="${col}"/>` : `<circle cy="27" r="9" fill="none" stroke="${col}" stroke-width="4"/>`}</g>`;
  return `<svg class="cover" viewBox="0 0 440 370">
  <defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".5" stop-color="#ffc83d"/><stop offset="1" stop-color="#c98308"/></linearGradient></defs>
  <ellipse cx="220" cy="135" rx="200" ry="122" fill="rgba(0,0,0,.2)" stroke="url(#gold)" stroke-width="5"/>
  <ellipse cx="220" cy="135" rx="184" ry="108" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>
  ${tile(80, 160, -30, 7, '#d31f35')}${tile(146, 125, -15, 8, '#d31f35')}${tile(294, 125, 15, 13, '#1062d6')}${tile(360, 160, 30, 1, '#1d1d24')}${tile(220, 110, 0, 9, '#c27c00', true)}
  <text x="220" y="313" text-anchor="middle" font-size="88" font-weight="900" letter-spacing="10" font-family="sans-serif" fill="url(#gold)" stroke="#4a2a00" stroke-width="3" paint-order="stroke">OKEY</text>
  <text x="220" y="350" text-anchor="middle" font-size="17" font-weight="700" letter-spacing="5" font-family="sans-serif" fill="#fff" opacity=".9">ARKADAŞ MASASI</text>
  </svg>`;
}
function home() {
  const saved = load('host', null), join = load('join', null);
  const fresh = x => x && Date.now() - x.at < 6 * 3600e3;
  screen.innerHTML = `<div class="home">${coverArt()}
  <div class="menu glass">
    <div class="row namechip"><span>👤 ${esc(settings.name || 'İsimsiz')}</span><button data-a="settings">Değiştir ✎</button></div>
    ${fresh(saved) && saved.G ? `<button class="btn glass green" data-a="resume">▶ Kurduğun Oyuna Dön</button>` : fresh(join) ? `<button class="btn glass green" data-a="rejoin">▶ Odaya Dön (${esc(join.code)})</button>` : ''}
    <button class="btn glass gold" data-a="create">🏠 Oda Kur</button>
    <button class="btn glass" data-a="join">🔑 Odaya Katıl</button>
    <button class="btn glass" data-a="solo">🤖 Botlarla Oyna</button>
    <div class="row"><button class="btn glass" style="flex:1;padding:0" data-a="rules">📖 Kurallar</button><button class="btn glass" style="flex:1;padding:0" data-a="settings">⚙️ Ayarlar</button></div>
  </div></div>`;
}
const seg = (key, values, labels) => `<div class="seg">${values.map((v, i) => `<button data-a="opt" data-k="${key}" data-v='${JSON.stringify(v)}' class="${opts[key] === v ? 'sel' : ''}">${labels[i]}</button>`).join('')}</div>`;
function setup() {
  const mode = opts.mode === 'duz' ? 'duz' : opts.katlamali ? 'kat' : '101';
  const card = (k, emoji, title, text) => `<button class="mode glass ${mode === k ? 'sel' : ''}" data-a="mode" data-v="${k}"><span class="emoji">${emoji}</span><b>${title}</b><p>${text}</p></button>`;
  screen.innerHTML = `<div class="page">
  <div class="head"><button class="icon glass" data-a="home">←</button><h2>${offline ? 'Botlarla Oyna' : 'Oda Kur'}</h2></div>
  <div class="cards">
    ${card('duz', '🀄', 'Düz Okey', 'Klasik okey. 14 taşı diz, 15. taşı atarak bitir. Gösterge ve çifte bitme var.')}
    ${card('101', '💯', '101 Okey', 'Perlerin 101 edince el aç, taş işle. En az ceza puanı kazanır.')}
    ${card('kat', '📈', '101 Katlamalı', 'Her el açan, öncekinden yüksek açmak zorunda.')}
  </div>
  <div class="opts glass">
    <div class="opt">Eşli oyun (karşılıklı) ${seg('esli', [false, true], ['Kapalı', 'Açık'])}</div>
    <div class="opt">Renkli (gösterge katlar) ${seg('renkli', [false, true], ['Kapalı', 'Açık'])}</div>
    ${opts.mode === 'duz' ? `<div class="opt">Başlangıç puanı ${seg('startPoints', [10, 20, 30], ['10', '20', '30'])}</div>` : `<div class="opt">El sayısı ${seg('hands', [1, 3, 5, 7, 11], ['1', '3', '5', '7', '11'])}</div>`}
    <div class="opt">Hamle süresi ${seg('time', [0, 30, 45, 60], ['Yok', '30', '45', '60'])}</div>
    <div class="opt">Bot zorluğu ${seg('level', [0, 1, 2], R.LEVELS)}</div>
  </div>
  <button class="btn glass gold" data-a="open" style="align-self:center;width:280px">${offline ? 'Masaya Geç' : 'Odayı Oluştur'} →</button>
  </div>`;
}
function joinPage() {
  screen.innerHTML = `<div class="page" style="align-items:center;justify-content:flex-start">
  <div class="head" style="align-self:stretch"><button class="icon glass" data-a="home">←</button><h2>Odaya Katıl</h2></div>
  <div class="glass col" style="padding:18px;width:360px;align-items:stretch">
    <div class="sub">Odayı kuran arkadaşının verdiği 6 haneli kodu yaz.</div>
    <input id="code" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="KOD" style="font-size:28px;font-weight:900;letter-spacing:8px;text-align:center;height:56px">
    <button class="btn glass gold" data-a="dojoin">Katıl</button>
    <div class="sub" id="joinmsg" style="text-align:center;min-height:16px"></div>
  </div></div>`;
  const i = document.getElementById('code');
  i.addEventListener('input', () => i.value = i.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
}
function lobbyPage() {
  if (!lobby) return;
  const me = lobby.you, o = lobby.opts;
  const title = o.mode === 'duz' ? 'Düz Okey' : o.katlamali ? '101 Katlamalı' : '101 Okey';
  const seats = lobby.seats.map((s, i) => `<div class="seat glass">${s.type === 'bot' ? `<div class="av" style="background:#56636b">🤖</div>` : avatar(s.name, i)}
    <div class="who"><b>${esc(s.name)}${i === me ? ' (sen)' : ''}</b><span class="sub">${['Kurucu', 'Sağ', 'Karşı', 'Sol'][i]}${o.esli ? ' · Takım ' + (i % 2 ? 'B' : 'A') : ''}${s.type === 'bot' ? (offline ? '' : ' · katılan olursa yerini alır') : s.away ? ' · bağlantı yok' : ' · hazır'}</span>
    ${s.type === 'bot' && isHost ? `<div class="seg" style="margin-top:4px;width:max-content">${R.LEVELS.map((l, k) => `<button data-a="level" data-s="${i}" data-v="${k}" class="${s.level === k ? 'sel' : ''}">${l}</button>`).join('')}</div>` : ''}</div>
    ${isHost && i > 0 ? `<div class="col" style="gap:4px"><button class="icon glass" data-a="swap" data-s="${i}" title="Yer değiştir">⇄</button>${s.type === 'human' ? `<button class="icon glass" data-a="kick" data-s="${i}">✕</button>` : ''}</div>` : ''}</div>`).join('');
  screen.innerHTML = `<div class="page">
  <div class="head"><button class="icon glass" data-a="leave">←</button><h2>${title} Masası</h2><span class="sub">${o.esli ? 'Eşli · ' : ''}${o.renkli ? 'Renkli · ' : ''}${o.mode === 'duz' ? o.startPoints + ' puan' : o.hands + ' el'} · ${o.time ? o.time + ' sn' : 'süresiz'}</span></div>
  <div class="row" style="gap:16px;align-items:stretch">
    ${offline ? '' : `<div class="glass col" style="padding:14px;width:270px;align-items:center;justify-content:center">
      <div class="sub">ODA KODU</div><div class="code">${esc(lobby.code)}</div>
      <div class="row"><button class="btn glass" data-a="copy">📋 Kopyala</button><button class="btn glass" data-a="share">📤 Paylaş</button></div>
      <div class="sub" style="text-align:center">${isHost ? (netCount ? '🟢 Çevrimiçi, arkadaşların katılabilir' : '🟠 Sunucuya bağlanılıyor…') : '🟢 Odaya bağlandın'}</div>
      ${isHost ? '<div class="sub" style="text-align:center">Oyun bitene kadar uygulamayı kapatma.</div>' : ''}</div>`}
    <div style="flex:1" class="col"><div class="seats">${seats}</div>
      ${isHost ? `<button class="btn glass gold" data-a="start" style="margin-top:6px">▶ Oyunu Başlat</button>` : `<div class="btn glass" style="margin-top:6px">⏳ Kurucunun başlatması bekleniyor…</div>`}</div>
  </div></div>`;
}

/* ---------- Oyun masası ---------- */
const rel = s => (s - view.seat + 4) % 4; // 0 ben, 1 sağ, 2 karşı, 3 sol
const myTurn = () => view && !view.over && view.turn === view.seat;
function syncRack() {
  const hand = view.hand;
  if (rackHand !== view.handNo + ':' + view.code) {
    rackHand = view.handNo + ':' + view.code; rack.fill(null); sel = null; newTiles.clear(); resultHidden = false;
    const half = Math.ceil(hand.length / 2);
    hand.forEach((id, i) => rack[i < half ? i : 16 + i - half] = id);
    return;
  }
  const have = new Set(hand);
  let freed = null;
  rack = rack.map((id, i) => { if (id !== null && !have.has(id)) { freed = i; return null; } return id; });
  const inRack = new Set(rack);
  for (const id of hand) {
    if (inRack.has(id)) continue;
    let at = pendingSlot !== null && rack[pendingSlot] === null ? pendingSlot : freed !== null && rack[freed] === null ? freed : -1;
    if (at < 0) { for (let i = 31; i >= 0; i--) if (rack[i] !== null) { if (i < 31) at = i + 1; break; } }
    if (at < 0 || rack[at] !== null) at = rack.indexOf(null);
    rack[at] = id; pendingSlot = null; freed = null;
    newTiles = new Set([id]);
  }
}
/* Istakadaki bitişik taş grupları */
function rackGroups() {
  const out = [];
  for (let row = 0; row < 2; row++) {
    let g = [];
    for (let i = 0; i <= 16; i++) {
      const id = i < 16 ? rack[row * 16 + i] : null;
      if (id !== null) g.push(id); else { if (g.length) out.push(g); g = []; }
    }
  }
  return out;
}
function openInfo() {
  const groups = rackGroups(), melds = [], pairs = [];
  let sum = 0;
  for (const g of groups) {
    const a = E.analyzeGroup(g, view.okey, true);
    if (a) { melds.push(g); sum += a.value; }
    else if (E.isPair(g, view.okey)) pairs.push(g);
  }
  return { melds, pairs, sum };
}
function arrange(kind) {
  const ok = view.okey, n101 = view.opts.mode === '101';
  const key = id => { const f = E.face(id, ok); return E.isOkey(id, ok) ? 999 : f.c * 14 + f.n; };
  let groups, rest;
  if (kind === 'pair') { const p = E.findPairs(view.hand, ok); groups = p.pairs; rest = p.rest; }
  else { const s = E.solve(view.hand, ok, n101, n101 ? 'value' : 'count'); groups = s.melds; rest = s.rest; }
  rest.sort((a, b) => key(a) - key(b));
  const place = gap => {
    const r = new Array(32).fill(null); let pos = 0;
    const put = (g, sp) => {
      if (pos % 16 && (pos % 16) + g.length > 16) pos = Math.ceil(pos / 16) * 16;
      if (pos + g.length > 32) return false;
      g.forEach(id => r[pos++] = id);
      if (pos % 16) pos += sp;
      return true;
    };
    for (const g of groups) if (!put(g, gap)) return null;
    if (rest.length) {
      if (pos < 16 && groups.length) pos = 16;
      for (const id of rest) if (!put([id], 0)) return null;
    }
    return r;
  };
  let r = place(1);
  if (!r) { r = new Array(32).fill(null); [].concat(...groups, rest).forEach((id, i) => r[i] = id); }
  rack = r; sel = null; S.play('move'); render();
}
function badge(seat) {
  const r = rel(seat), o = view.opts, s = view.seats[seat];
  const on = !view.over && view.turn === seat;
  const info = o.mode === '101'
    ? `${view.scores[seat] + view.penalty[seat]} p${view.opened[seat] ? ' · ' + (view.opened[seat] === 'cift' ? 'Çift' : view.openSum[seat]) : ''}`
    : `${view.scores[seat]} p`;
  const pos = r === 2 ? `left:${W / 2 - 66}px;top:8px` : r === 1 ? `left:${W - 90}px;top:80px` : r === 3 ? 'left:12px;top:80px' : `left:12px;top:228px;height:40px;width:78px`;
  const side = r === 1 || r === 3;
  const tag = s.type === 'bot' ? '🤖' : s.away ? '⚠️' : '';
  const timer = on && view.opts.time ? `<span class="timer"><s style="--from:${Math.max(0, (deadlineAt - Date.now()) / (o.time * 1000))};animation-duration:${Math.max(0, deadlineAt - Date.now())}ms"></s></span>` : '';
  return `<div class="abs badge glass ${side ? 'side' : ''} ${on ? 'on' : ''}" style="${pos}">${r === 0 ? '' : avatar(view.names[seat], seat)}<div><b>${tag} ${r === 0 ? 'Sen' : esc(view.names[seat].replace(' (Bot)', ''))}</b><small>${info}</small>${side ? `<small>🀫 ${view.counts[seat]}${o.esli && (seat + 2) % 4 === view.seat ? ' · eşin' : ''}</small>` : ''}</div>${timer}</div>`;
}
function statusText() {
  if (view.over) return 'El bitti';
  if (!myTurn()) return `Sıra: ${view.names[view.turn]}`;
  if (view.phase === 'draw') return 'Sıra sende: ortadan çek veya soldaki taşı al';
  if (view.mustUse !== null) return view.opened[view.seat] ? 'Aldığın taşı işle veya geri bırak' : 'Aldığın taşla el aç veya geri bırak';
  return 'Sıra sende: bir taş at';
}
function table() {
  const o = view.opts, n101 = o.mode === '101', me = view.seat, ok = view.okey;
  const prev = (me + 3) % 4;
  const cx = W / 2;
  const spots = n101
    ? { 0: [W - 136, 208], 1: [W - 136, 54], 2: [94, 54], 3: [94, 208] }
    : { 0: [cx + 150, 196], 1: [cx + 150, 66], 2: [cx - 192, 66], 3: [cx - 192, 196] };
  let html = '<div class="tbl"><div class="felt"></div>';
  html += `<div class="abs row" style="left:14px;top:12px;gap:7px"><button class="icon glass" data-a="menu">☰</button><button class="icon glass" data-a="scores">🏆</button><button class="icon glass" data-a="mute">${settings.sound ? '🔊' : '🔇'}</button></div>`;
  html += `<div class="abs sub" style="left:16px;top:52px;font-weight:700">El ${view.handNo}${n101 ? '/' + o.hands : ''}${o.renkli ? ' · ×' + E.COLOR_MULT[E.rawColor(view.indicator)] : ''}</div>`;
  for (let s = 0; s < 4; s++) html += badge(s);
  for (let s = 0; s < 4; s++) {
    const r = rel(s), [x, y] = spots[r], pile = view.discards[s], top = pile[pile.length - 1];
    const can = s === prev && myTurn() && view.phase === 'draw' && pile.length;
    const act = s === prev ? 'data-drag="take"' : s === me ? 'data-drop="discard"' : '';
    const hint = s === me ? 'ATMAK<br>İÇİN<br>SÜRÜKLE' : s === prev ? 'SOL<br>TAŞ' : '';
    html += `<div class="abs spot ${can ? 'can' : ''}" style="left:${x}px;top:${y}px" ${act}>${top === undefined ? `<label>${hint}</label>` : tileHTML(top, ok)}</div>`;
  }
  const dx = n101 ? cx + 86 : cx - 50, dy = n101 ? 9 : 108;
  const mini = n101 ? 'transform:scale(.68);transform-origin:left top;' : '';
  html += `<div class="abs row" style="left:${dx}px;top:${dy}px;gap:14px;align-items:flex-start;${mini}">
    <div><div class="stack spot ${myTurn() && view.phase === 'draw' ? 'can' : ''}" data-drag="draw"><div class="tile back" style="top:-4px;left:3px"></div><div class="tile back" style="top:0;left:0"></div><span>${view.deck}</span></div>${n101 ? '' : '<div class="cap">ORTA</div>'}</div>
    <div><div class="spot" ${n101 ? '' : 'data-drop="finish"'}>${tileHTML(view.indicator, ok)}</div>${n101 ? '' : '<div class="cap">GÖSTERGE</div>'}</div></div>`;
  if (n101) {
    html += `<div class="melds scroll" style="left:142px;width:${W - 284}px;top:${48}px;height:194px">${view.table.map((m, i) => `<div class="meld o${rel(m.owner)}" data-drop="meld" data-m="${i}">${m.tiles.map(t => tileHTML(t, ok)).join('')}</div>`).join('') || '<div class="sub" style="margin:auto">Açılan perler burada görünür. İşlemek için taşı perin üstüne sürükle.</div>'}</div>`;
  }
  html += `<div class="abs status glass ${myTurn() ? 'mine' : ''}" style="top:${n101 ? 248 : 242}px">${esc(statusText())}</div>`;
  if (!n101 && myTurn() && view.phase === 'discard') html += `<div class="abs sub" style="left:0;right:0;top:194px;text-align:center;font-size:10.5px">Elin tamamsa son taşı GÖSTERGE'ye sürükle → biter</div>`;

  // ıstaka
  const rw = W - 196, tw = Math.min(45, Math.floor((rw - 16) / 16) - 2);
  html += `<div class="rack" style="left:98px;width:${rw}px">`;
  for (let row = 0; row < 2; row++) {
    html += '<div class="shelf">';
    for (let i = 0; i < 16; i++) {
      const k = row * 16 + i, id = rack[k];
      const extra = id === null ? '' : [sel === id ? 'sel' : '', view.mustUse === id ? 'must' : '', pendingTile === id ? 'pending' : '', newTiles.has(id) ? 'new' : ''].join(' ');
      html += `<div class="slot" data-slot="${k}">${id === null ? '' : tileHTML(id, ok, extra, `data-tile="${id}" style="--w:${tw}px"`)}</div>`;
    }
    html += '</div>';
  }
  html += '</div>';

  const act = myTurn() && view.phase === 'discard';
  const b = (a, label, cls, on, small) => `<button class="btn glass ${cls || ''}" data-a="${a}" ${on === false ? 'disabled' : ''}>${label}${small ? `<small>${small}</small>` : ''}</button>`;
  let left = b('arr', 'Seri Diz') + b('arrp', 'Çift Diz'), right = '';
  if (n101) {
    const info = openInfo(), opened = view.opened[me];
    left += `<div class="btn glass" style="cursor:default">${info.pairs.length > 2 && !info.melds.length ? info.pairs.length + ' çift' : 'Per: ' + info.sum}<small>gereken ${view.threshold}</small></div>`;
    if (!opened) right = b('openS', 'Seri Aç', 'green', act && info.sum >= view.threshold, info.sum + ' sayı') + b('openP', 'Çift Aç', '', act && info.pairs.length >= view.pairThreshold, info.pairs.length + '/' + view.pairThreshold);
    else right = b('lay', 'Per İndir', 'green', act && (opened === 'seri' ? info.melds.length + (view.opened.includes('cift') ? info.pairs.length : 0) : info.pairs.length) > 0);
    if (view.mustUse !== null) right += b('return', 'Geri Bırak', 'red', act);
    else right += b('throw', 'Taşı At', 'gold', act && sel !== null);
  } else {
    right = b('show', 'Gösterge', '', view.canShow) + b('finish', 'Bitir', 'green', act && sel !== null) + b('throw', 'Taşı At', 'gold', act && sel !== null);
  }
  html += `<div class="side-btns" style="left:6px">${left}</div><div class="side-btns" style="left:${W - 92}px">${right}</div>`;
  if (lost) html += '<div class="banner">Kurucuyla bağlantı koptu, yeniden bağlanılıyor…</div>';
  screen.innerHTML = html + '</div>';
  newTiles.clear();
  results();
}
function orderHand(ids, winner) {
  const ok = view.okey, key = id => { const f = E.face(id, ok); return f.c * 14 + f.n; };
  let groups = [], rest = ids;
  if (winner && view.opts.mode === 'duz') {
    if (view.over.info.pairs) { const p = E.findPairs(ids, ok); groups = p.pairs; rest = p.rest; }
    else { const s = E.solve(ids, ok, false, 'count'); groups = s.melds; rest = s.rest; }
  }
  return [].concat(...groups, rest.slice().sort((a, b) => key(a) - key(b)));
}
function results() {
  const o = view.over;
  if (!o) { if (overlay.dataset.kind === 'result') closeModal(); return; }
  if (resultHidden || (overlay.firstChild && overlay.dataset.kind !== 'result')) return;
  const n101 = view.opts.mode === '101';
  const how = o.winner < 0 ? 'Ortada taş kalmadı' : [o.info.elden ? 'elden' : '', o.info.pairs ? 'çiftten' : '', o.info.okeyDiscard ? 'okey atarak' : ''].filter(Boolean).join(', ') || 'normal';
  const title = o.winner < 0 ? 'El berabere' : o.winner === view.seat ? '🎉 Sen bitirdin!' : `${view.names[o.winner]} bitirdi`;
  let champ = '';
  if (view.matchOver) {
    const best = n101 ? Math.min : Math.max, val = best(...view.scores);
    champ = `<h2 style="color:#ffd978;text-align:center">🏆 Maçın galibi: ${esc(view.names.filter((_, i) => view.scores[i] === val || (view.opts.esli && view.scores[(i + 2) % 4] === val)).join(' & '))}</h2>`;
  }
  const rows = [0, 1, 2, 3].map(s => `<tr><td>${esc(view.names[s])}</td><td><div class="reveal">${orderHand(o.hands[s], s === o.winner).map(t => tileHTML(t, view.okey)).join('') || '—'}</div></td><td>${o.delta[s] > 0 ? '+' : ''}${o.delta[s]}</td><td><b>${view.scores[s]}</b></td></tr>`).join('');
  modal(`<div class="row spread"><h2>${esc(title)}</h2><span class="sub">${how}</span></div>${champ}
    <div class="scroll"><table><tr><th>Oyuncu</th><th>Kalan taşlar</th><th>Bu el</th><th>Toplam</th></tr>${rows}</table></div>
    <div class="row" style="justify-content:center"><button class="btn glass" data-a="peek">Masayı Gör</button><button class="btn glass" data-a="leave">Ana Menü</button>
    ${isHost ? `<button class="btn glass gold" data-a="next">${view.matchOver ? 'Yeni Maç' : 'Sonraki El'} →</button>` : '<span class="sub">Kurucu devam ettirecek…</span>'}</div>`, 'result');
}
function modal(inner, kind, narrow) {
  overlay.innerHTML = `<div class="modal"><div class="sheet glass ${narrow ? 'narrow' : ''}">${inner}</div></div>`;
  overlay.dataset.kind = kind || 'menu';
}
function closeModal() { overlay.innerHTML = ''; overlay.dataset.kind = ''; }

function render() {
  if (drag) { dirty = true; return; }
  if (page === 'home') home();
  else if (page === 'setup') setup();
  else if (page === 'join') { if (!document.getElementById('code')) joinPage(); }
  else if (page === 'lobby') lobbyPage();
  else if (page === 'game' && view) table();
}
function go(p) { page = p; screen.innerHTML = ''; closeModal(); render(); }

/* ---------- Oturum ---------- */
function onLobby(l) {
  const humans = x => x ? x.seats.filter(s => s.type !== 'bot').length : 0;
  if (lobby && humans(l) > humans(lobby)) { S.play('join'); S.vibrate(40); }
  lobby = l; view = null;
  if (page !== 'lobby') go('lobby'); else render();
}
const EVENT_SOUND = { deal: 'deal', draw: 'draw', take: 'take', discard: 'discard', open: 'open', lay: 'open', add: 'move', swap: 'okey', show: 'okey', penalty: 'bad', draw_game: 'lose' };
function onState(v) {
  const first = !view || page !== 'game';
  view = v; offline = isHost ? offline : false;
  deadlineAt = Date.now() + (v.left || 0);
  pendingTile = null;
  syncRack();
  if (sel !== null && !v.hand.includes(sel)) sel = null;
  if (first) { page = 'game'; closeModal(); lastEvent = v.events.length ? v.events[v.events.length - 1].id - 1 : 0; wasMine = false; }
  for (const e of v.events) {
    if (e.id <= lastEvent) continue;
    lastEvent = e.id;
    const who = e.seat === v.seat ? 'Sen' : v.names[e.seat];
    if (e.t === 'win') { S.play(e.okeyDiscard ? 'okey' : 'turn'); setTimeout(() => S.play(E.sameTeam({ opts: v.opts }, e.seat, v.seat) ? 'win' : 'lose'), e.okeyDiscard ? 500 : 250); S.vibrate([80, 60, 80, 60, 200]); }
    else S.play(e.t === 'discard' && E.isOkey(e.tile, v.okey) && !e.back ? 'okey' : EVENT_SOUND[e.t]);
    if (e.t === 'open') toast(`${who}: el açtı (${e.kind === 'cift' ? e.sum + ' çift' : e.sum})`);
    if (e.t === 'show') toast(`${who}: gösterge gösterdi`);
    if (e.t === 'penalty') toast(`${who}: 101 ceza (${e.why === 'okey' ? 'okey attı' : 'işlek taş attı'})`);
    if (e.t === 'swap') toast(`${who}: okeyi aldı`);
    if (e.t === 'discard' && !e.back && E.isOkey(e.tile, v.okey)) toast(`${who}: OKEY attı!`);
    if ((e.t === 'draw' || e.t === 'take' || e.t === 'discard') && e.seat === v.seat) S.vibrate(15);
  }
  const mine = myTurn();
  if (mine && !wasMine) setTimeout(() => { S.play('turn'); S.vibrate([60, 80, 60]); }, 260);
  wasMine = mine;
  render();
}
function onError(msg) { pendingTile = null; pendingSlot = null; S.play('bad'); S.vibrate(120); toast(msg); render(); }
const handlers = {
  onLobby, onState, onError,
  onNet: n => { const was = netCount; netCount = n; if (!!was !== !!n && page === 'lobby') render(); },
  onLost: x => { lost = x; render(); },
  onFail: msg => { endSession(true); save('join', null); go('home'); modal(`<h2>Bağlantı</h2><p>${esc(msg)}</p><button class="btn glass gold" data-a="close">Tamam</button>`, 'info', true); S.play('bad'); },
  onSave: snap => { if (!snap.offline) save('host', Object.assign({ at: Date.now() }, snap)); }
};
function endSession(silent) {
  if (session) { if (isHost) session.close(); else session.close(silent); }
  session = null; view = null; lobby = null; lost = false; isHost = false; rackHand = -1; netCount = 0;
}
function startHost(restore) {
  endSession();
  isHost = true; rackHand = -1;
  if (restore) offline = false;
  session = new R.Host({ opts: restore ? restore.opts : Object.assign({}, opts), level: opts.level, name: settings.name, cid, offline, code: restore && restore.code, restore }, handlers);
  if (!offline) save('join', null);
  if (restore && restore.G) { session.broadcast(); session.schedule(); }
  else session.broadcast();
}
function join(code) {
  endSession(true);
  isHost = false; offline = false; rackHand = -1;
  save('join', { code, at: Date.now() }); save('host', null);
  session = new R.Guest({ code, cid, name: settings.name }, handlers);
}
function act(a) {
  if (!session || !view) return;
  if (isHost) session.act(a);
  else { if (session.pending) return; session.act(a); if (a.tile !== undefined) pendingTile = a.tile; render(); }
}
function askName(then) {
  if (settings.name) return then();
  modal(`<h2>Adın ne?</h2><input id="nm" maxlength="14" placeholder="Masada görünecek isim"><button class="btn glass gold" data-a="saveName">Devam</button>`, 'name', true);
  askName.then = then;
}

const RULES = `<div class="rules scroll">
<h3>Ortak kurallar</h3>106 taş: 4 renk, 1-13, her birinden 2 tane ve 2 sahte okey (✿). Göstergenin aynı renkte bir büyüğü <b>okey</b>dir (★), her taşın yerine geçer. 13 gösterge ise okey 1'dir. Sahte okey joker değildir; o elin okey taşının yerine geçer. Sıra sağa döner; soldakinin attığı taşı alabilirsin.
<br><b>Per:</b> aynı sayıda farklı renk 3-4 taş, ya da aynı renkte ardışık en az 3 taş.
<h3>Düz Okey</h3><ul><li>Herkes 14 taş alır, başlayan 15.</li><li>14 taşı perlere (veya 7 çifte) dizip son taşı GÖSTERGE alanına sürükleyerek bitirirsin.</li><li>12-13-1 geçerli, 13-1-2 geçersiz.</li><li>Bitince rakipler 2 puan kaybeder; okey atarak veya çiftten 4, ikisi birden 8.</li><li>İlk elinde gösterge taşının eşi varsa "Gösterge" ile rakipler 1 puan kaybeder.</li><li>Puanı biten olunca maç biter.</li></ul>
<h3>101 Okey</h3><ul><li>21 taş, başlayan 22. 13'ten sonra 1 gelmez.</li><li>Perlerin toplamı en az 101 olunca ya da 5 çiftle el açılır. Perleri ıstakada aralarında boşluk bırakarak diz.</li><li>Açtıktan sonra yeni per indirebilir, yerdeki perlere taş işleyebilir, okeyin yerine gerçek taşı koyup okeyi alabilirsin.</li><li>Yerden alınan taş hemen kullanılmalı, yoksa geri bırakılır.</li><li>Okey atmak veya işlek taş atmak: +101 ceza.</li><li>Biten -101; elden, çiftten veya okeyle biterse katlanır. Açamayan +202, açan elinde kalanların toplamı (çift açan ×2, eldeki okey 101).</li><li>Katlamalıda her açış öncekini en az 1 geçmeli.</li></ul>
<h3>Seçenekler</h3>Eşli: karşılıklı oturanlar takım. Renkli: puanlar gösterge rengiyle çarpılır (sarı ×2, kırmızı ×3, mavi ×4, siyah ×5).
<h3>Not</h3>Masa kuralları yöreden yöreye değişebilir; uygulama yukarıdakileri uygular.</div>`;
function settingsModal() {
  const t = (k, label) => `<div class="opt">${label}<div class="seg"><button data-a="set" data-k="${k}" data-v="true" class="${settings[k] ? 'sel' : ''}">Açık</button><button data-a="set" data-k="${k}" data-v="false" class="${!settings[k] ? 'sel' : ''}">Kapalı</button></div></div>`;
  modal(`<h2>Ayarlar</h2><input id="nm" maxlength="14" placeholder="Adın" value="${esc(settings.name)}">
    ${t('sound', 'Ses efektleri')}${t('vibration', 'Titreşim')}
    <div class="opt">Masa rengi<div class="seg">${[['green', 'Yeşil'], ['blue', 'Mavi'], ['red', 'Bordo']].map(([v, l]) => `<button data-a="felt" data-v="${v}" class="${settings.felt === v ? 'sel' : ''}">${l}</button>`).join('')}</div></div>
    <div class="sub">Bu ayarlar sadece senin telefonunda geçerlidir.</div>
    <button class="btn glass gold" data-a="saveSettings">Tamam</button>`, 'settings', true);
}
function gameMenu() {
  const bots = isHost ? view.seats.map((s, i) => s.type === 'bot' ? `<div class="opt">🤖 ${esc(view.names[i])}<div class="seg">${R.LEVELS.map((l, k) => `<button data-a="level" data-s="${i}" data-v="${k}" class="${s.level === k ? 'sel' : ''}">${l}</button>`).join('')}</div></div>` : '').join('') : '';
  modal(`<div class="row spread"><h2>Menü</h2>${offline ? '' : `<span class="sub">Oda kodu: <b style="font-size:16px;letter-spacing:3px">${esc(view.code)}</b></span>`}</div>
    <div class="scroll col">${bots}</div>
    <button class="btn glass green" data-a="close">▶ Oyuna Devam</button>
    <div class="row"><button class="btn glass" style="flex:1" data-a="settings">⚙️ Ayarlar</button><button class="btn glass" style="flex:1" data-a="rules">📖 Kurallar</button></div>
    <button class="btn glass red" data-a="leave">Oyundan Çık</button>`, 'gamemenu', true);
}
function scoresModal() {
  modal(`<h2>Puan Tablosu</h2><div class="scroll"><table><tr><th>El</th>${view.names.map(n => `<th>${esc(n)}</th>`).join('')}</tr>
    ${view.history.map((h, i) => `<tr><td>${i + 1}</td>${h.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}
    <tr><td><b>Toplam</b></td>${view.scores.map(x => `<td><b>${x}</b></td>`).join('')}</tr></table></div>
    <button class="btn glass gold" data-a="close">Kapat</button>`, 'scores');
}

const actions = {
  home: () => go('home'), close: () => { closeModal(); render(); },
  create: () => askName(() => { offline = false; go('setup'); }),
  solo: () => askName(() => { offline = true; go('setup'); }),
  join: () => askName(() => go('join')),
  resume: () => { const s = load('host', null); if (s) startHost(s); },
  rejoin: () => { const j = load('join', null); if (j) { go('join'); document.getElementById('code').value = j.code; actions.dojoin(); } },
  dojoin: () => {
    const c = document.getElementById('code').value.trim();
    if (c.length !== 6) return onError('Kod 6 haneli olmalı');
    document.getElementById('joinmsg').textContent = 'Bağlanılıyor…';
    join(c);
  },
  mode: d => { opts.mode = d.v === 'duz' ? 'duz' : '101'; opts.katlamali = d.v === 'kat'; save('opts', opts); render(); },
  opt: d => { opts[d.k] = JSON.parse(d.v); save('opts', opts); render(); },
  open: () => startHost(),
  level: d => { session.setLevel(+d.s, +d.v); if (overlay.dataset.kind === 'gamemenu') gameMenu(); },
  swap: d => { const i = +d.s; session.swapSeats(i, i === 3 ? 1 : i + 1); },
  kick: d => session.kickSeat(+d.s),
  start: () => session.start(),
  next: () => { resultHidden = false; closeModal(); session.nextHand(); },
  peek: () => { resultHidden = true; closeModal(); toast('Sonuca dönmek için 🏆 düğmesine dokun'); },
  leave: () => {
    const go2 = () => { endSession(false); save('host', null); save('join', null); go('home'); };
    if (page !== 'game' || (view && view.matchOver)) return go2();
    actions.leave.go = go2;
    modal(`<h2>Oyundan çıkılsın mı?</h2><p class="sub">${isHost && !offline ? 'Odayı sen kurduğun için oyun herkes için kapanır.' : offline ? 'Bu oyun silinir.' : 'Yerine bot oynamaya devam eder.'}</p><div class="row"><button class="btn glass" style="flex:1" data-a="close">Vazgeç</button><button class="btn glass red" style="flex:1" data-a="leaveYes">Çık</button></div>`, 'confirm', true);
  },
  leaveYes: () => actions.leave.go(),
  copy: () => { try { if (window.Android) window.Android.copy(lobby.code); else navigator.clipboard.writeText(lobby.code); toast('Kod kopyalandı'); } catch (e) {} },
  share: () => { const t = 'Okey oynayalım! Oda kodu: ' + lobby.code; if (window.Android) window.Android.share(t); else if (navigator.share) navigator.share({ text: t }); },
  settings: () => settingsModal(), rules: () => modal(`<h2>Nasıl Oynanır</h2>${RULES}<button class="btn glass gold" data-a="close">Kapat</button>`, 'rules'),
  set: d => { const nm = document.getElementById('nm').value; settings.name = nm.trim() ? R.cleanName(nm) : ''; settings[d.k] = d.v === 'true'; applySettings(); settingsModal(); S.play('tap'); S.vibrate(40); },
  felt: d => { settings.felt = d.v; applySettings(); settingsModal(); },
  saveSettings: () => { const nm = document.getElementById('nm').value; settings.name = nm.trim() ? R.cleanName(nm) : ''; applySettings(); closeModal(); render(); },
  saveName: () => { const nm = document.getElementById('nm').value; if (!nm.trim()) return; settings.name = R.cleanName(nm); applySettings(); closeModal(); const t = askName.then; render(); t(); },
  menu: () => gameMenu(), scores: () => { if (view.over && resultHidden) { resultHidden = false; results(); } else scoresModal(); },
  mute: () => { settings.sound = !settings.sound; applySettings(); render(); },
  arr: () => arrange('run'), arrp: () => arrange('pair'),
  openS: () => act({ type: 'open', groups: openInfo().melds }),
  openP: () => act({ type: 'open', groups: openInfo().pairs }),
  lay: () => {
    const i = openInfo(), o = view.opened[view.seat];
    let g = o === 'cift' ? i.pairs : i.melds.concat(view.opened.includes('cift') ? i.pairs : []);
    let total = g.reduce((a, x) => a + x.length, 0);
    while (g.length && total >= view.hand.length) total -= g.pop().length;
    if (!g.length) return onError('Atmak için elinde en az 1 taş kalmalı');
    act({ type: 'lay', groups: g });
  },
  return: () => act({ type: 'return' }),
  show: () => act({ type: 'show' }),
  throw: () => { if (sel !== null) { const t = sel; sel = null; act({ type: 'discard', tile: t }); } },
  finish: () => { if (sel !== null) { const t = sel; act({ type: 'finish', tile: t }); } }
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-a]');
  if (!t || t.disabled) return;
  if (!['arr', 'arrp', 'set'].includes(t.dataset.a)) S.play('tap');
  const f = actions[t.dataset.a];
  if (f) f(t.dataset);
});

/* ---------- Sürükle bırak ---------- */
let drag = null, dirty = false, lastTap = { id: null, t: 0 };
function targetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  return el && (el.closest('[data-slot]') || el.closest('[data-drop]'));
}
document.addEventListener('pointerdown', e => {
  S.unlock();
  if (page !== 'game' || !view || overlay.firstChild || drag) return;
  const tile = e.target.closest('[data-tile]'), src = e.target.closest('[data-drag]');
  if (!tile && !src) return;
  const p = local(e);
  drag = { id: tile ? +tile.dataset.tile : null, kind: tile ? 'tile' : src.dataset.drag, el: tile || src, x: p.x, y: p.y, moved: false, pointer: e.pointerId };
  e.preventDefault();
});
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pointer) return;
  const p = local(e);
  if (!drag.moved) {
    if (Math.hypot(p.x - drag.x, p.y - drag.y) < 7) return;
    drag.moved = true;
    let g;
    if (drag.kind === 'tile') { g = drag.el.cloneNode(true); drag.el.style.opacity = '.25'; }
    else if (drag.kind === 'take' && drag.el.querySelector('.tile')) g = drag.el.querySelector('.tile').cloneNode(true);
    else { g = document.createElement('div'); g.className = 'tile back'; }
    g.classList.add('ghost'); g.classList.remove('sel', 'new'); stage.appendChild(g); drag.ghost = g;
  }
  drag.ghost.style.left = p.x - 22 + 'px'; drag.ghost.style.top = p.y - 46 + 'px';
  if (drag.hot) drag.hot.classList.remove('hot');
  drag.hot = targetAt(e.clientX, e.clientY);
  if (drag.hot && drag.hot.dataset.drop) drag.hot.classList.add('hot');
});
function endDrag(e, cancel) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const d = drag; drag = null;
  if (d.ghost) d.ghost.remove();
  const t = cancel ? null : targetAt(e.clientX, e.clientY);
  const slot = t && t.dataset.slot !== undefined ? +t.dataset.slot : null;
  dirty = false;
  if (cancel) return render();
  if (d.kind === 'draw' || d.kind === 'take') {
    if (!d.moved || slot !== null) {
      if (!myTurn() || view.phase !== 'draw') { if (myTurn()) toast('Zaten taş çektin'); }
      else { pendingSlot = slot; act({ type: d.kind }); return render(); }
    }
    return render();
  }
  if (!d.moved) {
    const now = Date.now();
    if (lastTap.id === d.id && now - lastTap.t < 350 && myTurn() && view.phase === 'discard') { lastTap.t = 0; sel = null; act({ type: 'discard', tile: d.id }); }
    else { sel = sel === d.id ? null : d.id; lastTap = { id: d.id, t: now }; S.play('tap'); }
    return render();
  }
  if (slot !== null) moveTile(d.id, slot);
  else if (t && t.dataset.drop) {
    if (!myTurn() || view.phase !== 'discard') { toast(myTurn() ? 'Önce taş çek' : 'Sıra sende değil'); S.play('bad'); }
    else if (t.dataset.drop === 'discard') { sel = null; act({ type: 'discard', tile: d.id }); }
    else if (t.dataset.drop === 'finish') act({ type: 'finish', tile: d.id });
    else act({ type: 'add', meld: +t.dataset.m, tile: d.id });
  }
  render();
}
/* Taşı yeni yerine koy; doluysa en yakın boşluğa doğru kaydır */
function moveTile(id, to) {
  const from = rack.indexOf(id);
  if (from < 0 || from === to) return;
  rack[from] = null;
  if (rack[to] !== null) {
    const row = Math.floor(to / 16) * 16;
    let right = -1, left = -1;
    for (let i = to; i < row + 16; i++) if (rack[i] === null) { right = i; break; }
    for (let i = to; i >= row; i--) if (rack[i] === null) { left = i; break; }
    if (right >= 0 && (left < 0 || right - to <= to - left)) for (let i = right; i > to; i--) rack[i] = rack[i - 1];
    else if (left >= 0) for (let i = left; i < to; i++) rack[i] = rack[i + 1];
    else rack[from] = rack[to];
  }
  rack[to] = id; S.play('move');
}
document.addEventListener('pointerup', e => endDrag(e));
document.addEventListener('pointercancel', e => endDrag(e, true));

window.onAndroidBack = () => {
  if (overlay.firstChild) { if (overlay.dataset.kind === 'result') { actions.leave(); } else { closeModal(); render(); } }
  else if (page === 'game') gameMenu();
  else if (page === 'lobby') actions.leave();
  else if (page !== 'home') { endSession(true); go('home'); }
  else if (window.Android) window.Android.exitApp();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && session) session.resume(); });
setInterval(() => { if (page === 'game' && view && view.opts.time && myTurn()) { const s = Math.ceil((deadlineAt - Date.now()) / 1000); if (s === 8) { S.play('warn'); S.vibrate([40, 60, 40]); } } }, 1000);
window.addEventListener('resize', resize);
window.__okey = { get view() { return view; }, get rack() { return rack; }, get session() { return session; } };
applySettings();
resize();
})();
