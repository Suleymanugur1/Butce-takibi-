/* Bütçe Defteri — tek dosyalık uygulama mantığı. Veriler yalnız cihazda (localStorage) tutulur. */
'use strict';

/* ---------- yardımcılar ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round(n * 100) / 100;
const fmtTL = n => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 }).format(n || 0);
const fmtTL0 = n => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(n || 0);
const fmtN = (n, d = 2) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: d }).format(n || 0);
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

function parseAmount(s) {
  s = String(s || '').trim().replace(/\s|₺|TL/gi, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return parseFloat(s);
}
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ymOf = d => d.slice(0, 7);
function addM(ym, k) { let [y, m] = ym.split('-').map(Number); m += k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return `${y}-${pad(m)}`; }
const dim = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const ymd = (ym, day) => `${ym}-${pad(Math.min(Math.max(1, day), dim(ym)))}`;
const ymLabel = ym => `${AYLAR[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
const ymShort = ym => `${AYK[+ym.slice(5) - 1]}`;
const dLabel = d => `${+d.slice(8)} ${AYK[+d.slice(5, 7) - 1]}`;
const dLabelY = d => `${+d.slice(8)} ${AYLAR[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;

/* ---------- veri ---------- */
const KEY = 'butce-defteri-v1';
const DEF_CATS = [
  ['Market', 'gider'], ['Yemek', 'gider'], ['Ulaşım', 'gider'], ['Kira', 'gider'], ['Fatura', 'gider'],
  ['Abonelik', 'gider'], ['Sağlık', 'gider'], ['Giyim', 'gider'], ['Ev', 'gider'], ['Eğlence', 'gider'],
  ['Eğitim', 'gider'], ['Kredi', 'gider'], ['Faiz', 'gider'], ['Diğer', 'gider'], ['Maaş', 'gelir'], ['Ek gelir', 'gelir']
];
const CARD_COLORS = ['#0f1b2d', '#7a1f2b', '#0b6e4f', '#1d3f8f', '#5b3a8c', '#8a5a00', '#334155'];
const ASSETS = {
  GRA: { ad: 'Gram altın (24 ayar)', birim: 'gr' },
  YIA: { ad: '22 ayar bilezik', birim: 'gr' },
  CEYREKALTIN: { ad: 'Çeyrek altın', birim: 'adet' },
  YARIMALTIN: { ad: 'Yarım altın', birim: 'adet' },
  TAMALTIN: { ad: 'Tam altın', birim: 'adet' },
  USD: { ad: 'Dolar', birim: '$' },
  EUR: { ad: 'Euro', birim: '€' },
  TL: { ad: 'TL birikim', birim: '₺' }
};
const PRICE_URL = 'https://finans.truncgil.com/v4/today.json';

let S = load();
function blank() {
  return {
    v: 1,
    cats: DEF_CATS.map(([name, kind]) => ({ id: uid(), name, kind, limit: 0 })),
    cards: [], accts: [], tx: [], recur: [], assets: [], prices: null
  };
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v) return Object.assign(blank(), s); } catch (e) { }
  return blank();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Kaydedilemedi: depolama dolu olabilir', true); } }

const cat = id => S.cats.find(c => c.id === id);
const card = id => S.cards.find(c => c.id === id);
const acct = id => (S.accts || []).find(a => a.id === id);
const catName = id => id ? ((cat(id) || {}).name || '—') : 'Belirsiz';
const faizCat = () => { let c = S.cats.find(x => x.kind === 'gider' && x.name === 'Faiz'); if (!c) { c = { id: uid(), name: 'Faiz', kind: 'gider', limit: 0 }; S.cats.push(c); save(); } return c; };
const payName = id => id === 'nakit' ? 'Nakit' : (card(id) || acct(id) || {}).name || '—';

/* ---------- esnek hesap (KMH) ----------
   Bakiye = açılış bakiyesi + gelirler/yatırılanlar − giderler. Eksi bakiyeye gün gün faiz işler.
   Tahmin: günlük eksi bakiye × (aylık oran / 30) × 1,30 (KKDF %15 + BSMV %15). */
function acctBal(a, date) {
  let b = a.open || 0;
  for (const t of S.tx) {
    if (t.pay !== a.id || t.date > date || t.date < (a.openDate || '0000')) continue;
    b += t.kind === 'gider' ? -t.amount : t.amount;
  }
  return r2(b);
}
function acctInterest(a, ym) {
  const end = ym === ymOf(today()) ? +today().slice(8) : dim(ym);
  let f = 0;
  for (let d = 1; d <= end; d++) {
    const ds = ymd(ym, d); if (a.openDate && ds < a.openDate) continue;
    const b = acctBal(a, ds); if (b < 0) f += -b * (a.rate || 0) / 100 / 30;
  }
  return r2(f * 1.3);
}
const postedInterest = (a, ym) => S.tx.find(t => t.pay === a.id && t.faiz === ym);

/* ---------- kredi kartı ekstre mantığı ----------
   Ekstre, kesim tarihinin ayıyla anılır (ör. '2026-12' = Aralık kesimli ekstre).
   Her ayın kesim/son ödeme tarihi kart bazında ayrı ayrı düzeltilebilir (bankalar her ay kaydırıyor).
   Düzeltilmemiş aylar kartın varsayılan günlerinden hesaplanır. Harcama, kesimleri arasında kaldığı ekstreye düşer. */
function cutDate(c, ym) { return (c.per && c.per[ym] && c.per[ym].cut) || ymd(ym, c.cut); }
function dueDate(c, ym) {
  const p = c.per && c.per[ym];
  if (p && p.due) return p.due;
  return c.due > c.cut ? ymd(ym, c.due) : ymd(addM(ym, 1), c.due);
}
function stmtFor(c, date) {
  const ym = ymOf(date);
  for (const k of [-1, 0, 1, 2]) {
    const y = addM(ym, k);
    if (date <= cutDate(c, y) && date > cutDate(c, addM(y, -1))) return y;
  }
  return date <= cutDate(c, ym) ? ym : addM(ym, 1);
}
function isPaid(c, ym) {
  const p = c.per && c.per[ym];
  if (p && typeof p.paid === 'boolean') return p.paid;
  return dueDate(c, ym) < today();
}
function setPer(c, ym, patch) { c.per = c.per || {}; c.per[ym] = Object.assign({}, c.per[ym], patch); }
// Kart hareketlerini taksitlere açar: [{tx, c, stmt, i, n, amt}]
function cardItems() {
  const out = [];
  for (const t of S.tx) {
    if (t.kind !== 'gider' || !card(t.pay)) continue;
    const c = card(t.pay); if (!c) continue;
    const n = Math.max(1, t.inst || 1), s0 = stmtFor(c, t.date);
    const per = Math.floor((t.amount / n) * 100) / 100, first = r2(t.amount - per * (n - 1));
    for (let i = 0; i < n; i++) out.push({ tx: t, c, stmt: addM(s0, i), i: i + 1, n, amt: i === 0 ? first : per });
  }
  return out;
}
// Bir kartın açık (henüz kesilmemiş) ekstresi
function openStmt(c) { return stmtFor(c, today()); }

/* ---------- düzenli ödemeler: açılışta bu aya kadar olanları üretir ---------- */
function runRecurring() {
  const cur = ymOf(today()); let made = 0;
  for (const r of S.recur) {
    if (!r.active) continue;
    let ym = r.last ? addM(r.last, 1) : r.start;
    while (ym <= cur) {
      const date = ymd(ym, r.day);
      if (ym < cur || date <= today()) {
        S.tx.push({ id: uid(), kind: r.kind, amount: r.amount, date, cat: r.cat, pay: r.pay, inst: 1, note: r.name, recur: r.id });
        r.last = ym; made++;
      } else break;
      ym = addM(ym, 1);
    }
  }
  if (made) save();
  return made;
}

/* ---------- ay hesapları ---------- */
// Ay M'de cepten çıkan: nakit giderler (tarihe göre) + son ödemesi M'de olan kart ekstreleri
function monthCalc(M) {
  const items = cardItems();
  const gelir = S.tx.filter(t => t.kind === 'gelir' && ymOf(t.date) === M).reduce((a, t) => a + t.amount, 0);
  const nakitTx = S.tx.filter(t => t.kind === 'gider' && !card(t.pay) && ymOf(t.date) === M);
  const nakit = nakitTx.reduce((a, t) => a + t.amount, 0);
  const kartIt = items.filter(x => ymOf(dueDate(x.c, x.stmt)) === M);
  const kart = kartIt.reduce((a, x) => a + x.amt, 0);
  const kartTaksit = kartIt.filter(x => x.n > 1).reduce((a, x) => a + x.amt, 0);
  const byCat = {};
  nakitTx.forEach(t => byCat[t.cat || ''] = (byCat[t.cat || ''] || 0) + t.amount);
  kartIt.forEach(x => byCat[x.tx.cat || ''] = (byCat[x.tx.cat || ''] || 0) + x.amt);
  const fc = S.cats.find(x => x.name === 'Faiz' && x.kind === 'gider');
  const faiz = fc ? (byCat[fc.id] || 0) : 0;
  return { gelir, nakit, kart, kartTaksit, gider: nakit + kart, byCat, kartIt, faiz };
}
// Ödenmemiş tüm kart borcu
function debtCalc() {
  const items = cardItems().filter(x => !isPaid(x.c, x.stmt));
  const total = items.reduce((a, x) => a + x.amt, 0);
  const taksit = items.filter(x => x.n > 1).reduce((a, x) => a + x.amt, 0);
  return { total, taksit, items };
}
// Kategori limit kontrolü (bu ayın cepten çıkan hesabına göre)
function limitCheck(catId, M) {
  const c = cat(catId); if (!c || !c.limit) return null;
  const used = monthCalc(M).byCat[catId] || 0;
  return { used, limit: c.limit, pct: used / c.limit };
}

/* ---------- arayüz altyapısı ---------- */
let TAB = 'ekle', MONTH = ymOf(today()), EDIT = null;
let form = { kind: 'gider', cat: null, pay: 'nakit', inst: 1, date: today(), note: '', amount: '' };

function toast(msg, warn) {
  const t = $('#toast'); t.textContent = msg; t.className = warn ? 'warn' : ''; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, warn ? 4200 : 2400);
}
function openSheet(html, bind) {
  $('#sheetBox').innerHTML = html; $('#sheet').hidden = false; bind && bind($('#sheetBox'));
}
function closeSheet() { $('#sheet').hidden = true; $('#sheetBox').innerHTML = ''; }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

function go(tab) {
  TAB = tab;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#monthnav').hidden = !(tab === 'ozet' || tab === 'islemler');
  $('#mLabel').textContent = ymLabel(MONTH);
  ({ ekle: vEkle, ozet: vOzet, kartlar: vKartlar, birikim: vBirikim, diger: vDiger, islemler: vIslemler, duzenli: vDuzenli, kategoriler: vKategoriler, yedek: vYedek })[tab]();
  window.scrollTo(0, 0);
}
$$('#tabs button').forEach(b => b.onclick = () => { if (b.dataset.tab === 'ekle' && !EDIT) resetForm(); go(b.dataset.tab); });
$('#mPrev').onclick = () => { MONTH = addM(MONTH, -1); go(TAB); };
$('#mNext').onclick = () => { MONTH = addM(MONTH, 1); go(TAB); };

/* ---------- EKLE ---------- */
function resetForm() {
  EDIT = null;
  form = { kind: 'gider', cat: null, pay: form.pay && (form.pay === 'nakit' || card(form.pay)) ? form.pay : 'nakit', inst: 1, date: today(), note: '', amount: '' };
}
function vEkle() {
  const cats = S.cats.filter(c => c.kind === form.kind);
  if (form.cat && !cats.find(c => c.id === form.cat)) form.cat = null;
  if (form.pay !== 'nakit' && !card(form.pay) && !acct(form.pay)) form.pay = 'nakit';
  if (form.kind === 'gelir' && card(form.pay)) form.pay = 'nakit';
  const isCard = form.kind === 'gider' && !!card(form.pay);
  const pending = S.tx.filter(t => t.kind === 'gider' && !t.cat).length;
  const accts = S.accts || [];
  $('#view').innerHTML = `
  ${pending ? `<div class="hint warn" id="pend" style="margin:0 0 12px">${pending} harcama kategori bekliyor · <b>Şimdi belirle ›</b></div>` : ''}
  <div class="box">
    <div class="seg"><button class="gider ${form.kind === 'gider' ? 'on' : ''}" data-k="gider">Gider</button><button class="gelir ${form.kind === 'gelir' ? 'on' : ''}" data-k="gelir">Gelir</button></div>
    <input id="amt" class="amount" inputmode="decimal" placeholder="0,00 ₺" value="${esc(form.amount)}" autocomplete="off">
    <div class="lbl">Kategori</div>
    <div class="chips" id="cats"><button class="chip ${!form.cat ? 'on' : ''}" data-id="">Sonra belirle</button>${cats.map(c => `<button class="chip ${c.id === form.cat ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('')}<button class="chip add" id="addCat">＋ Yeni</button></div>
    ${form.kind === 'gider' ? `
    <div class="lbl">Ödeme</div>
    <div class="chips" id="pays"><button class="chip ${form.pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Banka kartı</button>${S.cards.map(c => `<button class="chip ${c.id === form.pay ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('')}${accts.map(a => `<button class="chip ${a.id === form.pay ? 'on' : ''}" data-id="${a.id}">${esc(a.name)}</button>`).join('')}<button class="chip add" id="addCard">＋ Kart</button></div>
    ${isCard ? `<div class="lbl">Taksit</div>
    <div class="chips" id="insts">${[1, 2, 3, 4, 5, 6, 9, 12].map(n => `<button class="chip ${form.inst === n ? 'on' : ''}" data-n="${n}">${n === 1 ? 'Tek çekim' : n}</button>`).join('')}<input id="instX" class="fld" style="width:80px" inputmode="numeric" placeholder="Diğer" value="${[1, 2, 3, 4, 5, 6, 9, 12].includes(form.inst) ? '' : form.inst}"></div>` : ''}` : accts.length ? `
    <div class="lbl">Nereye</div>
    <div class="chips" id="pays"><button class="chip ${form.pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Diğer</button>${accts.map(a => `<button class="chip ${a.id === form.pay ? 'on' : ''}" data-id="${a.id}">${esc(a.name)}</button>`).join('')}</div>` : ''}
    <div class="grid2" style="margin-top:14px">
      <div><div class="lbl" style="margin-top:0">Tarih</div><input id="date" type="date" class="fld" value="${form.date}"></div>
      <div><div class="lbl" style="margin-top:0">Not</div><input id="note" class="fld" placeholder="İsteğe bağlı" value="${esc(form.note)}"></div>
    </div>
    <div id="prev"></div>
    <button class="btn" id="saveTx">${EDIT ? 'Güncelle' : 'Kaydet'}</button>
    ${EDIT ? `<div class="grid2"><button class="btn sec" id="cancelEd">Vazgeç</button><button class="btn danger" id="delTx">Sil</button></div>` : ''}
  </div>
  <div class="box"><h3>Son kayıtlar</h3><div class="list">${recentList(6)}</div></div>`;

  const amt = $('#amt');
  amt.oninput = () => { form.amount = amt.value; preview(); };
  $$('.seg button').forEach(b => b.onclick = () => { form.kind = b.dataset.k; form.cat = null; vEkle(); });
  $$('#cats .chip[data-id]').forEach(b => b.onclick = () => { form.cat = b.dataset.id || null; vEkle(); });
  if ($('#pend')) $('#pend').onclick = pendingSheet;
  $('#addCat').onclick = () => catSheet(null, form.kind, id => { form.cat = id; vEkle(); });
  if ($('#pays')) {
    $$('#pays .chip[data-id]').forEach(b => b.onclick = () => { form.pay = b.dataset.id; if (form.pay === 'nakit') form.inst = 1; vEkle(); });
    if ($('#addCard')) $('#addCard').onclick = () => cardSheet(null, id => { form.pay = id; vEkle(); });
  }
  if ($('#insts')) {
    $$('#insts .chip').forEach(b => b.onclick = () => { form.inst = +b.dataset.n; vEkle(); });
    $('#instX').oninput = e => { const n = parseInt(e.target.value); if (n > 0 && n <= 48) { form.inst = n; $$('#insts .chip').forEach(x => x.classList.remove('on')); preview(); } };
  }
  $('#date').onchange = e => { form.date = e.target.value || today(); preview(); };
  $('#note').oninput = e => form.note = e.target.value;
  $('#saveTx').onclick = saveTx;
  if (EDIT) {
    $('#cancelEd').onclick = () => { resetForm(); vEkle(); };
    $('#delTx').onclick = () => { if (confirmDel()) { S.tx = S.tx.filter(t => t.id !== EDIT); save(); toast('Silindi'); resetForm(); vEkle(); } };
  }
  bindRecent();
  preview();
}
function confirmDel() { return window.confirm('Bu kaydı silmek istediğine emin misin?'); }
function preview() {
  const el = $('#prev'); if (!el) return;
  const a = parseAmount(form.amount);
  const ac = acct(form.pay);
  if (ac) {
    const bal = acctBal(ac, today()), after = form.kind === 'gider' ? bal - (a || 0) : bal + (a || 0);
    el.innerHTML = `<div class="hint ${after < 0 ? 'warn' : ''}">${esc(ac.name)} bakiyesi: ${fmtTL(bal)}${a > 0 ? ` → <b>${fmtTL(after)}</b>` : ''}${after < 0 ? `<br>Eksi bakiyeye aylık %${fmtN(ac.rate)} faiz işler (≈ günde ${fmtTL(-after * ac.rate / 100 / 30 * 1.3)})` : ''}${ac.limit && after < -ac.limit ? '<br><b>Ek hesap limiti aşılıyor</b>' : ''}</div>` + (form.kind === 'gider' && a > 0 ? limitPreview(form.cat, ymOf(form.date), a) : '');
    return;
  }
  if (form.kind !== 'gider' || form.pay === 'nakit') {
    const lc = form.kind === 'gider' && a > 0 ? limitPreview(form.cat, ymOf(form.date), a) : '';
    el.innerHTML = lc; return;
  }
  const c = card(form.pay); if (!c) { el.innerHTML = ''; return; }
  const s = stmtFor(c, form.date), n = form.inst || 1;
  const due = dueDate(c, s), last = addM(s, n - 1);
  const per = a > 0 ? fmtTL(a / n) : '';
  el.innerHTML = `<div class="hint"><b>${esc(c.name)}</b> · ${ymLabel(s)} ekstresine düşer<br>Kesim ${dLabel(cutDate(c, s))}, son ödeme <b>${dLabelY(due)}</b>${n > 1 ? `<br>${n} taksit${per ? ` × ${per}` : ''} · son taksit ${ymLabel(last)} ekstresinde` : ''}</div>` + (a > 0 ? limitPreview(form.cat, ymOf(due), a / n) : '');
}
function limitPreview(catId, M, add) {
  const c = cat(catId); if (!c || !c.limit) return '';
  let used = monthCalc(M).byCat[catId] || 0;
  const after = used + add, pct = after / c.limit;
  if (pct < 0.8) return '';
  return `<div class="hint warn">${esc(c.name)} limiti (${ymLabel(M)}): ${fmtTL0(after)} / ${fmtTL0(c.limit)} · %${Math.round(pct * 100)}${pct > 1 ? ' — limit aşılıyor' : ''}</div>`;
}
function saveTx() {
  const a = parseAmount(form.amount);
  if (!(a > 0)) { toast('Tutar gir', true); $('#amt').focus(); return; }
  const rec = { kind: form.kind, amount: r2(a), date: form.date || today(), cat: form.cat || null, pay: form.kind === 'gelir' && card(form.pay) ? 'nakit' : form.pay, inst: form.kind === 'gider' && card(form.pay) ? (form.inst || 1) : 1, note: form.note.trim() };
  if (EDIT) { Object.assign(S.tx.find(t => t.id === EDIT), rec); } else S.tx.push(Object.assign({ id: uid() }, rec));
  save();
  let msg = EDIT ? 'Güncellendi' : 'Kaydedildi', warn = false;
  if (rec.kind === 'gider' && rec.cat) {
    const M = !card(rec.pay) ? ymOf(rec.date) : ymOf(dueDate(card(rec.pay), stmtFor(card(rec.pay), rec.date)));
    const lc = limitCheck(rec.cat, M);
    if (lc && lc.pct >= 1) { msg = `${cat(rec.cat).name} limiti aşıldı: ${fmtTL0(lc.used)} / ${fmtTL0(lc.limit)}`; warn = true; }
    else if (lc && lc.pct >= 0.8) { msg = `${cat(rec.cat).name} limitinin %${Math.round(lc.pct * 100)}'i doldu`; warn = true; }
  }
  if (!rec.cat && !warn) msg += ' · kategori sonra belirlenecek';
  toast(msg, warn);
  const keep = { pay: form.pay, kind: form.kind, cat: form.cat };
  resetForm(); Object.assign(form, keep, { inst: 1 });
  vEkle();
}
function txLine(t) {
  const k = card(t.pay), ac = acct(t.pay);
  const where = k ? esc(k.name) + (t.inst > 1 ? ` · ${t.inst} taksit` : '') : ac ? esc(ac.name) : t.kind === 'gelir' ? 'Gelir' : 'Nakit';
  const sub = `${dLabel(t.date)} · ${where}${t.note ? ' · ' + esc(t.note) : ''}`;
  const title = t.kind === 'transfer' ? 'Hesaba para yatırma' : t.cat ? esc(catName(t.cat)) : '<span class="amb">Belirsiz</span>';
  const plus = t.kind !== 'gider';
  return `<div class="it" data-tx="${t.id}"><div class="l"><div class="t">${title}</div><div class="s">${sub}</div></div><div class="v ${plus ? 'grn' : ''}">${plus ? '+' : '−'}${fmtTL(t.amount)}</div></div>`;
}
function pendingSheet() {
  const arr = S.tx.filter(t => t.kind === 'gider' && !t.cat).sort((a, b) => b.date.localeCompare(a.date));
  if (!arr.length) { closeSheet(); go(TAB); return; }
  const cats = S.cats.filter(c => c.kind === 'gider');
  openSheet(`<h2>Kategori bekleyenler (${arr.length})</h2>` + arr.map(t => `<div class="box" style="padding:12px"><div class="row"><div><b>${fmtTL(t.amount)}</b><div class="mute">${dLabelY(t.date)} · ${esc(payName(t.pay))}${t.note ? ' · ' + esc(t.note) : ''}</div></div></div>
    <div class="chips" style="margin-top:8px">${cats.map(c => `<button class="chip" data-t="${t.id}" data-c="${c.id}">${esc(c.name)}</button>`).join('')}</div></div>`).join(''), box => {
    $$('[data-t]', box).forEach(b => b.onclick = () => { const t = S.tx.find(x => x.id === b.dataset.t); t.cat = b.dataset.c; save(); pendingSheet(); });
  });
}
function recentList(n) {
  const arr = [...S.tx].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, n);
  return arr.length ? arr.map(txLine).join('') : '<div class="empty">Henüz kayıt yok. İlk harcamanı yukarıdan ekle.</div>';
}
function bindRecent() { $$('[data-tx]').forEach(el => el.onclick = () => editTx(el.dataset.tx)); }
function editTx(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  if (t.kind === 'transfer') { if (window.confirm('Bu para yatırma kaydı silinsin mi?')) { S.tx = S.tx.filter(x => x.id !== id); save(); go(TAB); } return; }
  EDIT = id;
  form = { kind: t.kind, cat: t.cat, pay: t.pay, inst: t.inst || 1, date: t.date, note: t.note || '', amount: fmtN(t.amount) };
  go('ekle');
}

/* ---------- ÖZET ---------- */
const PALETTE = ['#0f1b2d', '#0b6e4f', '#b42318', '#1d4ed8', '#b45309', '#5b3a8c', '#0e7490', '#7a1f2b', '#4d7c0f', '#6b7280', '#9d174d', '#334155'];
function donut(parts) {
  const tot = parts.reduce((a, p) => a + p.v, 0); if (!tot) return '';
  let a0 = -Math.PI / 2; const R = 60, r = 38, cx = 70, cy = 70;
  const segs = parts.map((p, i) => {
    const a1 = a0 + (p.v / tot) * Math.PI * 2, large = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad, a) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
    const d = parts.length === 1
      ? `M${cx},${cy - R}A${R},${R} 0 1 1 ${cx - 0.01},${cy - R}L${cx - 0.01},${cy - r}A${r},${r} 0 1 0 ${cx},${cy - r}Z`
      : `M${pt(R, a0)}A${R},${R} 0 ${large} 1 ${pt(R, a1)}L${pt(r, a1)}A${r},${r} 0 ${large} 0 ${pt(r, a0)}Z`;
    a0 = a1; return `<path d="${d}" fill="${PALETTE[i % PALETTE.length]}"/>`;
  }).join('');
  return `<svg viewBox="0 0 140 140" width="140" height="140">${segs}</svg>`;
}
function vOzet() {
  const M = MONTH, m = monthCalc(M), debt = debtCalc();
  const kalan = m.gelir - m.gider;
  const parts = Object.entries(m.byCat).map(([id, v]) => ({ id, v, name: catName(id) })).sort((a, b) => b.v - a.v);
  const top = parts.slice(0, 7), rest = parts.slice(7).reduce((a, p) => a + p.v, 0);
  if (rest) top.push({ id: 'x', v: rest, name: 'Diğerleri' });
  const limited = S.cats.filter(c => c.kind === 'gider' && c.limit > 0);
  // ileriye dönük kart yükü (son ödeme ayına göre)
  const items = cardItems();
  const months = Array.from({ length: 6 }, (_, i) => addM(M, i));
  const load = months.map(ym => {
    const its = items.filter(x => ymOf(dueDate(x.c, x.stmt)) === ym);
    return { ym, t: its.filter(x => x.n > 1).reduce((a, x) => a + x.amt, 0), p: its.filter(x => x.n === 1).reduce((a, x) => a + x.amt, 0) };
  });
  const mx = Math.max(1, ...load.map(l => l.t + l.p));
  const pctT = debt.total ? Math.round(debt.taksit / debt.total * 100) : 0;
  const pctM = m.kart ? Math.round(m.kartTaksit / m.kart * 100) : 0;
  const trend = Array.from({ length: 6 }, (_, i) => { const ym = addM(M, i - 5), c = monthCalc(ym); return { ym, gelir: c.gelir, gider: c.gider }; });
  const tmx = Math.max(1, ...trend.map(t => Math.max(t.gelir, t.gider)));
  let yearFaiz = 0; for (let ym = M.slice(0, 4) + '-01'; ym <= M; ym = addM(ym, 1)) yearFaiz += monthCalc(ym).faiz;
  const kmhEst = (S.accts || []).reduce((a, ac) => a + (postedInterest(ac, M) ? 0 : acctInterest(ac, M)), 0);

  $('#view').innerHTML = `
  <div class="kpis">
    <div class="kpi"><div class="k">Gelir</div><div class="n grn">${fmtTL0(m.gelir)}</div></div>
    <div class="kpi"><div class="k">Gider</div><div class="n red">${fmtTL0(m.gider)}</div></div>
    <div class="kpi"><div class="k">Nakit / hesap gider</div><div class="n">${fmtTL0(m.nakit)}</div></div>
    <div class="kpi"><div class="k">Kart ödemesi (bu ay)</div><div class="n">${fmtTL0(m.kart)}</div></div>
    <div class="kpi dark" style="grid-column:1/3"><div class="k">Kalan (gelir − gider)</div><div class="n">${fmtTL0(kalan)}</div></div>
  </div>
  <div class="box"><h3>Ödenen faiz</h3>
    <table class="st">
      <tr><td>${ymLabel(M)} (kaydedilen)</td><td class="red">${fmtTL(m.faiz)}</td></tr>
      ${kmhEst ? `<tr><td>Esnek hesap, bu ay işleyen (tahmini, henüz kaydedilmedi)</td><td class="amb">${fmtTL(kmhEst)}</td></tr>` : ''}
      <tr><td>${M.slice(0, 4)} yılı toplam (kaydedilen)</td><td class="red">${fmtTL(yearFaiz)}</td></tr>
    </table>
    <div class="mute" style="margin-top:6px">“Faiz” kategorisindeki kayıtların toplamı. Esnek hesap faizini Kartlar sekmesinden tek dokunuşla kaydedebilirsin; kart gecikme faizini de Faiz kategorisiyle gider olarak gir.</div>
  </div>

  <div class="box"><h3>Borç özeti</h3>
    <div class="row"><div><div class="mute">Toplam kart borcu</div><div class="big">${fmtTL(debt.total)}</div></div>
      <div style="text-align:right"><div class="mute">Taksitli kısım</div><div class="big">%${pctT}</div></div></div>
    <div class="bar"><i style="width:${pctT}%;background:var(--navy)"></i></div>
    <div class="mute" style="margin-top:6px">${fmtTL0(debt.taksit)} taksitli · ${fmtTL0(debt.total - debt.taksit)} tek çekim</div>
    <table class="st" style="margin-top:10px">
      <tr><td>${ymLabel(M)} ödenecek ekstreler</td><td>${fmtTL(m.kart)}</td></tr>
      <tr><td>…bunun taksitli kısmı</td><td>${fmtTL(m.kartTaksit)} (%${pctM})</td></tr>
      ${S.cards.map(c => { const v = m.kartIt.filter(x => x.c === c).reduce((a, x) => a + x.amt, 0); return v ? `<tr><td>${esc(c.name)}</td><td>${fmtTL(v)}</td></tr>` : ''; }).join('')}
    </table>
  </div>

  <div class="box"><h3>Son 6 ay: gelir ve gider</h3>
    <svg viewBox="0 0 300 140" width="100%" height="140">
      ${trend.map((t, i) => { const x = 12 + i * 48, hg = t.gelir / tmx * 96, hd = t.gider / tmx * 96;
        return `<rect x="${x}" y="${108 - hg}" width="15" height="${hg}" fill="#0b6e4f" rx="2"/><rect x="${x + 16}" y="${108 - hd}" width="15" height="${hd}" fill="#b42318" rx="2"/>
        <text x="${x + 15}" y="124" font-size="10" text-anchor="middle" fill="${t.ym === M ? '#111827' : '#5b6576'}" font-weight="${t.ym === M ? 700 : 400}">${ymShort(t.ym)}</text>`; }).join('')}
      <polyline fill="none" stroke="#1d4ed8" stroke-width="2" points="${trend.map((t, i) => `${27 + i * 48},${108 - Math.max(0, (t.gelir - t.gider)) / tmx * 96}`).join(' ')}"/>
    </svg>
    <div class="legend"><span><i style="background:#0b6e4f"></i>Gelir</span><span><i style="background:#b42318"></i>Gider</span><span><i style="background:#1d4ed8"></i>Artan</span></div>
    <table class="st" style="margin-top:8px"><tr><td class="mute">Ay</td><td class="mute" style="text-align:right">Gelir · Gider · Kalan</td></tr>
    ${trend.slice().reverse().map(t => `<tr><td>${ymLabel(t.ym)}</td><td>${fmtTL0(t.gelir)} · ${fmtTL0(t.gider)} · <span class="${t.gelir - t.gider >= 0 ? 'grn' : 'red'}">${fmtTL0(t.gelir - t.gider)}</span></td></tr>`).join('')}</table>
  </div>

  <div class="box"><h3>Önümüzdeki aylarda kart ödemeleri</h3>
    <svg viewBox="0 0 300 130" width="100%" height="130">
      ${load.map((l, i) => { const x = 14 + i * 48, ht = (l.t / mx) * 82, hp = (l.p / mx) * 82;
        return `<rect x="${x}" y="${100 - ht - hp}" width="30" height="${hp}" fill="#9aa7b8" rx="2"/><rect x="${x}" y="${100 - ht}" width="30" height="${ht}" fill="#0f1b2d" rx="2"/>
        <text x="${x + 15}" y="116" font-size="10" text-anchor="middle" fill="#5b6576">${ymShort(l.ym)}</text>
        <text x="${x + 15}" y="${95 - ht - hp}" font-size="8.5" text-anchor="middle" fill="#111827">${l.t + l.p ? fmtN((l.t + l.p) / 1000, 1) + 'b' : ''}</text>`; }).join('')}
    </svg>
    <div class="legend"><span><i style="background:#0f1b2d"></i>Taksitler</span><span><i style="background:#9aa7b8"></i>Tek çekim</span><span>b = bin ₺</span></div>
  </div>

  <div class="box"><h3>Kategoriler</h3>
    ${top.length ? `<div class="row" style="align-items:center">${donut(top)}<div class="legend" style="flex-direction:column;gap:5px">${top.map((p, i) => `<span><i style="background:${PALETTE[i % PALETTE.length]}"></i>${esc(p.name)} · ${fmtTL0(p.v)}</span>`).join('')}</div></div>` : '<div class="empty">Bu ay gider yok.</div>'}
  </div>

  ${limited.length ? `<div class="box"><h3>Bütçe limitleri</h3>${limited.map(c => {
    const u = m.byCat[c.id] || 0, p = u / c.limit;
    return `<div style="margin-bottom:10px"><div class="row"><span>${esc(c.name)}</span><span class="${p >= 1 ? 'red' : p >= .8 ? 'amb' : 'mute'}">${fmtTL0(u)} / ${fmtTL0(c.limit)}</span></div><div class="bar"><i class="${p >= 1 ? 'x' : p >= .8 ? 'w' : ''}" style="width:${Math.min(100, p * 100)}%"></i></div></div>`;
  }).join('')}</div>` : ''}
  <div class="mute" style="padding:0 4px">Kart harcamaları son ödeme tarihinin olduğu aya yazılır; nakit harcamalar yapıldığı aya.</div>`;
}

/* ---------- İŞLEMLER (ay bazında liste) ---------- */
function vIslemler() {
  const arr = S.tx.filter(t => ymOf(t.date) === MONTH).sort((a, b) => b.date.localeCompare(a.date));
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>${ymLabel(MONTH)} · ${arr.length} kayıt</h3><div class="list">${arr.length ? arr.map(txLine).join('') : '<div class="empty">Bu ay kayıt yok.</div>'}</div></div>
  <div class="mute">Bir kayda dokunarak düzenleyebilir veya silebilirsin. Liste işlem tarihine göredir.</div>`;
  $('#back').onclick = () => go('diger');
  bindRecent();
}

/* ---------- KARTLAR ---------- */
function acctBlock() {
  const cur = ymOf(today());
  return (S.accts || []).map(a => {
    const bal = acctBal(a, today()), est = acctInterest(a, cur), prev = addM(cur, -1), estPrev = acctInterest(a, prev), postedPrev = postedInterest(a, prev);
    return `<div class="box"><div class="cardhead" style="background:#334155">
      <div class="row"><b style="font-size:17px">${esc(a.name)}</b><button class="btn sm" style="background:rgba(255,255,255,.18);color:#fff" data-ae="${a.id}">Düzenle</button></div>
      <div class="row" style="margin-top:10px"><div><div style="font-size:12px;opacity:.75">Bakiye</div><div class="big" style="color:${bal < 0 ? '#fca5a5' : '#fff'}">${fmtTL(bal)}</div></div>
      ${a.limit ? `<div style="text-align:right"><div style="font-size:12px;opacity:.75">Kalan ek hesap limiti</div><div style="font-weight:700">${fmtTL0(a.limit + Math.min(0, bal))}</div></div>` : ''}</div></div>
      <table class="st"><tr><td>${ymLabel(cur)} işleyen faiz (tahmini)</td><td class="${est ? 'red' : ''}">${fmtTL(est)}</td></tr>
      ${estPrev || postedPrev ? `<tr><td>${ymLabel(prev)} faizi ${postedPrev ? '(kaydedildi)' : '(tahmini)'}</td><td>${fmtTL(postedPrev ? postedPrev.amount : estPrev)}</td></tr>` : ''}</table>
      <div class="grid2" style="margin-top:10px"><button class="btn sm sec" data-dep="${a.id}">Para yatır</button><button class="btn sm sec" data-fz="${a.id}|${postedPrev || !estPrev ? cur : prev}">Faizi kaydet</button></div>
      <div class="mute" style="margin-top:8px">Aylık %${fmtN(a.rate)} + KKDF/BSMV ile hesaplanır. Banka ekstresindeki gerçek faizi “Faizi kaydet”le girersen tahminin yerine o sayılır.</div>
    </div>`;
  }).join('');
}
function acctSheet(id) {
  const a = id ? acct(id) : { name: 'Esnek hesap', limit: '', rate: 4.25, open: '', openDate: today() };
  openSheet(`<h2>${id ? 'Hesabı düzenle' : 'Esnek hesap (KMH) ekle'}</h2>
    <div class="lbl" style="margin-top:0">Ad</div><input class="fld" id="hn" value="${esc(a.name)}">
    <div class="grid2"><div><div class="lbl">Ek hesap limiti ₺</div><input class="fld" id="hl" inputmode="decimal" value="${a.limit ? fmtN(a.limit) : ''}"></div>
    <div><div class="lbl">Aylık faiz %</div><input class="fld" id="hr" inputmode="decimal" value="${fmtN(a.rate)}"></div></div>
    <div class="grid2"><div><div class="lbl">Şu anki bakiye ₺</div><input class="fld" id="ho" inputmode="decimal" placeholder="Eksideysen başına − koy" value="${a.open !== '' ? fmtN(a.open) : ''}"></div>
    <div><div class="lbl">Bakiye tarihi</div><input type="date" class="fld" id="hd" value="${a.openDate || today()}"></div></div>
    <div class="mute" style="margin-top:6px">Faiz oranını bankanın uygulamasından bak (KMH için yasal üst sınır her ay değişir). Bakiye, bu tarihten sonraki kayıtlarla güncellenir.</div>
    <button class="btn" id="hs">Kaydet</button>${id ? '<button class="btn danger" id="hx">Hesabı sil</button>' : ''}`, box => {
    $('#hs', box).onclick = () => {
      const name = $('#hn', box).value.trim(); if (!name) { toast('Ad gir', true); return; }
      let ov = $('#ho', box).value.trim(); const neg = /^[-−]/.test(ov); ov = parseAmount(ov.replace(/^[-−]/, ''));
      const rec = { name, limit: parseAmount($('#hl', box).value) || 0, rate: parseAmount($('#hr', box).value) || 0, open: (ov || 0) * (neg ? -1 : 1), openDate: $('#hd', box).value || today() };
      if (id) Object.assign(a, rec); else { S.accts = S.accts || []; S.accts.push(Object.assign({ id: uid() }, rec)); }
      save(); closeSheet(); vKartlar();
    };
    if (id) $('#hx', box).onclick = () => {
      if (!window.confirm('Hesap ve ona bağlı tüm kayıtlar silinsin mi?')) return;
      S.tx = S.tx.filter(t => t.pay !== id); S.accts = S.accts.filter(x => x.id !== id); save(); closeSheet(); vKartlar();
    };
  });
}
function depositSheet(id) {
  const a = acct(id);
  openSheet(`<h2>${esc(a.name)} · para yatır</h2>
    <div class="mute">Kendi paranı bu hesaba aktarman (borcu kapatma). Gelir olarak sayılmaz.</div>
    <div class="grid2"><div><div class="lbl">Tutar ₺</div><input class="fld" id="da" inputmode="decimal"></div><div><div class="lbl">Tarih</div><input type="date" class="fld" id="dd" value="${today()}"></div></div>
    <button class="btn" id="ds">Kaydet</button>`, box => {
    $('#ds', box).onclick = () => {
      const v = parseAmount($('#da', box).value); if (!(v > 0)) { toast('Tutar gir', true); return; }
      S.tx.push({ id: uid(), kind: 'transfer', amount: r2(v), date: $('#dd', box).value || today(), cat: null, pay: id, inst: 1, note: 'Hesaba para yatırma' });
      save(); closeSheet(); toast('Kaydedildi'); vKartlar();
    };
  });
}
function interestSheet(id, ym) {
  const a = acct(id), ex = postedInterest(a, ym), est = acctInterest(a, ym);
  openSheet(`<h2>${esc(a.name)} · ${ymLabel(ym)} faizi</h2>
    <div class="mute">Tahmin: ${fmtTL(est)}. Bankanın hesap özetindeki tutar farklıysa onu yaz.</div>
    <div class="grid2"><div><div class="lbl">Faiz + vergiler ₺</div><input class="fld" id="fa" inputmode="decimal" value="${fmtN(ex ? ex.amount : est)}"></div><div><div class="lbl">İşlem tarihi</div><input type="date" class="fld" id="fd" value="${ex ? ex.date : (ym === ymOf(today()) ? today() : ymd(ym, dim(ym)))}"></div></div>
    <button class="btn" id="fs">${ex ? 'Güncelle' : 'Faizi kaydet'}</button>`, box => {
    $('#fs', box).onclick = () => {
      const v = parseAmount($('#fa', box).value); if (!(v >= 0)) { toast('Tutar gir', true); return; }
      const rec = { kind: 'gider', amount: r2(v), date: $('#fd', box).value, cat: faizCat().id, pay: id, inst: 1, note: `${esc(a.name)} faizi ${ymShort(ym)}`, faiz: ym };
      if (ex) Object.assign(ex, rec); else S.tx.push(Object.assign({ id: uid() }, rec));
      save(); closeSheet(); toast('Faiz kaydedildi'); vKartlar();
    };
  });
}
function bindAccts() {
  $$('[data-ae]').forEach(b => b.onclick = () => acctSheet(b.dataset.ae));
  $$('[data-dep]').forEach(b => b.onclick = () => depositSheet(b.dataset.dep));
  $$('[data-fz]').forEach(b => b.onclick = () => { const [id, ym] = b.dataset.fz.split('|'); interestSheet(id, ym); });
  if ($('#na2')) $('#na2').onclick = () => acctSheet(null);
}
function vKartlar() {
  const addBtns = `<div class="grid2"><button class="btn sec" id="nc">＋ Kart ekle</button><button class="btn sec" id="na2">＋ Esnek hesap</button></div>`;
  if (!S.cards.length) {
    $('#view').innerHTML = acctBlock() + `<div class="box"><div class="empty">Henüz kredi kartı yok.<br>Kartlarını ekleyince ekstre, taksit ve son ödeme takibi burada görünür.</div>${addBtns}</div>`;
    $('#nc').onclick = () => cardSheet(null, () => vKartlar()); bindAccts(); return;
  }
  const items = cardItems();
  $('#view').innerHTML = acctBlock() + S.cards.map(c => {
    const o = openStmt(c);
    const prev = addM(o, -1);
    const st = ym => items.filter(x => x.c === c && x.stmt === ym);
    const sum = arr => arr.reduce((a, x) => a + x.amt, 0);
    const prevSum = sum(st(prev)), openSum = sum(st(o));
    const future = items.filter(x => x.c === c && x.stmt > o);
    const debt = items.filter(x => x.c === c && !isPaid(c, x.stmt)).reduce((a, x) => a + x.amt, 0);
    const prevPaid = isPaid(c, prev);
    const fmonths = [...new Set(future.map(x => x.stmt))].sort().slice(0, 4);
    return `<div class="box">
      <div class="cardhead" style="background:${c.color}">
        <div class="row"><b style="font-size:17px">${esc(c.name)}</b><button class="btn sm" style="background:rgba(255,255,255,.18);color:#fff" data-edit="${c.id}">Düzenle</button></div>
        <div class="row" style="margin-top:10px"><div><div style="font-size:12px;opacity:.75">Toplam borç</div><div class="big">${fmtTL(debt)}</div></div>
        ${c.limit ? `<div style="text-align:right"><div style="font-size:12px;opacity:.75">Kullanılabilir</div><div style="font-weight:700">${fmtTL0(c.limit - debt)}</div></div>` : ''}</div>
      </div>
      ${prevSum || !prevPaid ? `<div class="it" style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #edf0f4">
        <div><b>${ymLabel(prev)} ekstresi</b> <span class="tag ${prevPaid ? 'paid' : 'due'}">${prevPaid ? 'Ödendi' : 'Ödenecek'}</span><div class="s mute">Kesim ${dLabel(cutDate(c, prev))} · Son ödeme ${dLabel(dueDate(c, prev))}</div></div>
        <div style="text-align:right"><div class="v">${fmtTL(prevSum)}</div><button class="link" data-st="${c.id}|${prev}">Tarih / durum</button></div></div>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #edf0f4">
        <div><b>${ymLabel(o)} ekstresi</b> <span class="tag open">Açık</span><div class="s mute">Kesim ${dLabel(cutDate(c, o))} · Son ödeme ${dLabel(dueDate(c, o))}</div></div>
        <div style="text-align:right"><div class="v">${fmtTL(openSum)}</div><button class="link" data-st="${c.id}|${o}">Tarih / durum</button></div></div>
      ${fmonths.map(ym => `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid #edf0f4">
        <div><span>${ymLabel(ym)}</span> <span class="tag">Gelecek</span><div class="s mute">Kesim ${dLabel(cutDate(c, ym))} · Son ödeme ${dLabel(dueDate(c, ym))}</div></div>
        <div style="text-align:right"><div class="v">${fmtTL(sum(st(ym)))}</div><button class="link" data-st="${c.id}|${ym}">Tarih / durum</button></div></div>`).join('')}
      <button class="link" data-det="${c.id}" style="margin-top:6px">Süren taksitler ve ekstre ayrıntısı ›</button>
    </div>`;
  }).join('') + addBtns + `
  <div class="mute" style="margin-top:10px">Banka bir ayın kesim veya son ödeme tarihini kaydırdıysa o ekstrenin “Tarih / durum” bağlantısından düzelt. Harcamalar yeni tarihe göre doğru ekstreye kendiliğinden geçer.</div>`;
  $('#nc').onclick = () => cardSheet(null, () => vKartlar()); bindAccts();
  $$('[data-edit]').forEach(b => b.onclick = () => cardSheet(b.dataset.edit, () => vKartlar()));
  $$('[data-st]').forEach(b => b.onclick = () => { const [id, ym] = b.dataset.st.split('|'); stmtSheet(id, ym); });
  $$('[data-det]').forEach(b => b.onclick = () => cardDetail(b.dataset.det));
}
function stmtSheet(id, ym) {
  const c = card(id);
  const items = cardItems().filter(x => x.c === c && x.stmt === ym);
  const p = (c.per && c.per[ym]) || {};
  const paid = isPaid(c, ym);
  openSheet(`<h2>${esc(c.name)} · ${ymLabel(ym)} ekstresi</h2>
    <div class="grid2"><div><div class="lbl" style="margin-top:0">Kesim tarihi</div><input type="date" class="fld" id="sc" value="${cutDate(c, ym)}"></div>
    <div><div class="lbl" style="margin-top:0">Son ödeme</div><input type="date" class="fld" id="sd" value="${dueDate(c, ym)}"></div></div>
    <div class="mute" style="margin-top:6px">${p.cut || p.due ? 'Bu ay için özel tarih girilmiş.' : 'Varsayılan günlerden hesaplandı. Bankanın bildirdiği tarih farklıysa değiştir.'}</div>
    <div class="row" style="margin-top:12px"><span>Ekstre ödendi</span><input type="checkbox" id="sp" ${paid ? 'checked' : ''} style="width:22px;height:22px"></div>
    <button class="btn" id="ss">Kaydet</button>
    ${p.cut || p.due ? '<button class="btn sec" id="sr">Varsayılan tarihlere dön</button>' : ''}
    <div class="lbl">Bu ekstredeki hareketler · ${fmtTL(items.reduce((a, x) => a + x.amt, 0))}</div>
    <div class="list">${items.length ? items.sort((a, b) => a.tx.date.localeCompare(b.tx.date)).map(x => `<div class="it"><div class="l"><div class="t">${esc((cat(x.tx.cat) || {}).name)}${x.tx.note ? ' · ' + esc(x.tx.note) : ''}</div><div class="s">${dLabel(x.tx.date)}${x.n > 1 ? ` · taksit ${x.i}/${x.n}` : ''}</div></div><div class="v">${fmtTL(x.amt)}</div></div>`).join('') : '<div class="empty">Hareket yok.</div>'}</div>`, box => {
    $('#ss', box).onclick = () => {
      const cut = $('#sc', box).value, due = $('#sd', box).value;
      if (!cut || !due) { toast('Tarihleri gir', true); return; }
      if (due < cut) { toast('Son ödeme kesimden önce olamaz', true); return; }
      const defDue = dueDate(Object.assign({}, c, { per: {} }), ym);
      setPer(c, ym, { cut: cut === ymd(ym, c.cut) ? undefined : cut, due: due === defDue ? undefined : due, paid: $('#sp', box).checked });
      save(); closeSheet(); toast('Ekstre güncellendi'); go(TAB);
    };
    if ($('#sr', box)) $('#sr', box).onclick = () => { setPer(c, ym, { cut: undefined, due: undefined }); save(); closeSheet(); go(TAB); };
  });
}
function cardDetail(id) {
  const c = card(id), o = openStmt(c);
  const items = cardItems().filter(x => x.c === c);
  const running = S.tx.filter(t => t.pay === id && t.kind === 'gider' && t.inst > 1).map(t => {
    const its = items.filter(x => x.tx === t), left = its.filter(x => x.stmt >= o);
    return { t, left: left.length, rest: left.reduce((a, x) => a + x.amt, 0), per: its[1] ? its[1].amt : t.amount / t.inst, end: its[its.length - 1].stmt };
  }).filter(r => r.left > 0).sort((a, b) => b.rest - a.rest);
  const stmts = [...new Set(items.map(x => x.stmt))].sort().reverse().slice(0, 14);
  openSheet(`<h2>${esc(c.name)}</h2>
    <div class="lbl" style="margin-top:0">Süren taksitler (${running.length})</div>
    <div class="list">${running.length ? running.map(r => `<div class="it"><div class="l"><div class="t">${esc((cat(r.t.cat) || {}).name)}${r.t.note ? ' · ' + esc(r.t.note) : ''}</div><div class="s">${fmtTL(r.t.amount)} · ${r.t.inst} taksit · aylık ${fmtTL(r.per)} · ${r.left} kaldı (son: ${ymShort(r.end)} ${r.end.slice(0, 4)})</div></div><div class="v">${fmtTL(r.rest)}</div></div>`).join('') : '<div class="empty">Süren taksit yok.</div>'}</div>
    <div class="lbl">Ekstreler</div>
    <table class="st">${stmts.map(ym => { const v = items.filter(x => x.stmt === ym).reduce((a, x) => a + x.amt, 0); return `<tr><td>${ymLabel(ym)} <span class="tag ${ym === o ? 'open' : isPaid(c, ym) ? 'paid' : ym < o ? 'due' : ''}">${ym === o ? 'Açık' : isPaid(c, ym) ? 'Ödendi' : ym < o ? 'Ödenecek' : 'Gelecek'}</span></td><td>${fmtTL(v)}</td></tr>`; }).join('')}</table>`);
}
function cardSheet(id, done) {
  const c = id ? card(id) : { name: '', cut: 15, due: 25, limit: 0, color: CARD_COLORS[S.cards.length % CARD_COLORS.length] };
  openSheet(`<h2>${id ? 'Kartı düzenle' : 'Yeni kart'}</h2>
    <div class="lbl" style="margin-top:0">Kart adı</div><input class="fld" id="cn" placeholder="ör. Bonus, World, Axess" value="${esc(c.name)}">
    <div class="grid2"><div><div class="lbl">Olağan kesim günü</div><input class="fld" id="cc" inputmode="numeric" value="${c.cut}"></div>
    <div><div class="lbl">Olağan son ödeme günü</div><input class="fld" id="cd" inputmode="numeric" value="${c.due}"></div></div>
    <div class="mute" style="margin-top:6px">Bunlar tahmin içindir. Banka bir ay tarihleri kaydırırsa o ayın ekstresinden düzeltirsin.</div>
    <div class="lbl">Kart limiti (isteğe bağlı)</div><input class="fld" id="cl" inputmode="decimal" value="${c.limit || ''}">
    <div class="lbl">Renk</div><div class="chips">${CARD_COLORS.map(k => `<button class="chip col ${k === c.color ? 'on' : ''}" data-c="${k}" style="background:${k};width:34px;height:34px;padding:0;border:3px solid ${k === c.color ? '#fbbf24' : 'transparent'}"></button>`).join('')}</div>
    <button class="btn" id="cs">Kaydet</button>
    ${id ? '<button class="btn danger" id="cx">Kartı sil</button>' : ''}`, box => {
    let color = c.color;
    $$('.col', box).forEach(b => b.onclick = () => { color = b.dataset.c; $$('.col', box).forEach(x => x.style.borderColor = x.dataset.c === color ? '#fbbf24' : 'transparent'); });
    $('#cs', box).onclick = () => {
      const name = $('#cn', box).value.trim(), cut = parseInt($('#cc', box).value), due = parseInt($('#cd', box).value);
      if (!name) { toast('Kart adı gir', true); return; }
      if (!(cut >= 1 && cut <= 31 && due >= 1 && due <= 31)) { toast('Günler 1–31 arası olmalı', true); return; }
      const limit = parseAmount($('#cl', box).value) || 0;
      let nid = id;
      if (id) Object.assign(c, { name, cut, due, limit, color });
      else { nid = uid(); S.cards.push({ id: nid, name, cut, due, limit, color, per: {} }); }
      save(); closeSheet(); toast('Kart kaydedildi'); done && done(nid);
    };
    if (id) $('#cx', box).onclick = () => {
      const n = S.tx.filter(t => t.pay === id).length;
      if (!window.confirm(n ? `Bu kartta ${n} kayıt var. Kart silinirse bu kayıtlar da silinir. Emin misin?` : 'Kart silinsin mi?')) return;
      S.tx = S.tx.filter(t => t.pay !== id); S.recur = S.recur.filter(r => r.pay !== id); S.cards = S.cards.filter(x => x.id !== id);
      if (form.pay === id) form.pay = 'nakit';
      save(); closeSheet(); toast('Kart silindi'); done && done();
    };
  });
}

/* ---------- BİRİKİM ---------- */
async function fetchPrices(manual) {
  try {
    const res = await fetch(PRICE_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const j = await res.json(), items = {};
    for (const k of Object.keys(ASSETS)) if (j[k]) items[k] = { buy: +j[k].Buying, sell: +j[k].Selling, ch: +j[k].Change };
    if (!Object.keys(items).length) throw new Error('boş');
    S.prices = { at: j.Update_Date || new Date().toISOString(), got: Date.now(), items };
    save(); if (manual) toast('Fiyatlar güncellendi');
    if (TAB === 'birikim') vBirikim();
  } catch (e) { if (manual) toast('Fiyatlar alınamadı. İnternet bağlantını kontrol et.', true); }
}
function priceOf(type, side) {
  if (type === 'TL') return 1;
  const p = S.prices && S.prices.items[type];
  return p ? (side === 'sell' ? p.sell : p.buy) : 0;
}
const DIRS = { var: 'Varlığım', borc: 'Borcum', alacak: 'Alacağım' };
function vBirikim() {
  const all = S.assets.map(a => { const d = a.dir || 'var', pr = priceOf(a.type, d === 'borc' ? 'sell' : 'buy'); return { a, d, pr, val: a.qty * pr }; });
  const rows = all.filter(r => r.d === 'var').map(r => Object.assign(r, { pl: r.a.cost ? r.val - r.a.cost : null }));
  const debts = all.filter(r => r.d === 'borc'), recv = all.filter(r => r.d === 'alacak');
  const dTot = debts.reduce((s, r) => s + r.val, 0), rTot = recv.reduce((s, r) => s + r.val, 0);
  const people = list => { const m = {}; list.forEach(r => { const k = r.a.kisi || '—'; (m[k] = m[k] || []).push(r); }); return m; };
  const plist = (list, cls) => Object.entries(people(list)).map(([k, rs]) => `<div style="margin-bottom:6px"><div class="row"><b>${esc(k)}</b><b class="${cls}">${fmtTL0(rs.reduce((s, r) => s + r.val, 0))}</b></div>${rs.map(r => `<div class="it" data-as="${r.a.id}" style="padding:6px 0"><div class="l"><div class="s">${fmtN(r.a.qty, 3)} ${ASSETS[r.a.type].birim} ${ASSETS[r.a.type].ad}${r.a.date ? ' · ' + dLabelY(r.a.date) : ''}${r.a.note ? ' · ' + esc(r.a.note) : ''}</div></div><div class="s">${fmtTL0(r.val)} ›</div></div>`).join('')}</div>`).join('');
  const total = rows.reduce((s, r) => s + r.val, 0);
  const cost = rows.filter(r => r.a.cost).reduce((s, r) => s + r.a.cost, 0);
  const valWithCost = rows.filter(r => r.a.cost).reduce((s, r) => s + r.val, 0);
  const groups = {};
  rows.forEach(r => { const g = groups[r.a.type] || (groups[r.a.type] = { qty: 0, val: 0 }); g.qty += r.a.qty; g.val += r.val; });
  const pAt = S.prices ? S.prices.at : null;
  $('#view').innerHTML = `
  <div class="kpis">${dTot || rTot ? `<div class="kpi"><div class="k">Altın/döviz borcum</div><div class="n red">${fmtTL0(dTot)}</div></div><div class="kpi"><div class="k">Alacağım</div><div class="n grn">${fmtTL0(rTot)}</div></div>
    <div class="kpi" style="grid-column:1/3"><div class="k">Net (birikim + alacak − borç)</div><div class="n">${fmtTL0(total + rTot - dTot)}</div></div>` : ''}<div class="kpi dark" style="grid-column:1/3"><div class="k">Toplam birikim (alış fiyatıyla)</div><div class="n">${fmtTL0(total)}</div>
    ${cost ? `<div style="font-size:13px;margin-top:4px;color:${valWithCost - cost >= 0 ? '#86efac' : '#fca5a5'}">${valWithCost - cost >= 0 ? '+' : ''}${fmtTL0(valWithCost - cost)} (maliyeti girilenlerde)</div>` : ''}</div></div>
  <div class="box"><div class="row"><h3 style="margin:0">Güncel fiyatlar</h3><button class="btn sm sec" id="rf">Yenile</button></div>
    <div class="mute" style="margin:4px 0 8px">${pAt ? 'Son güncelleme: ' + esc(pAt) : 'Henüz fiyat alınmadı'} · Kaynak: Truncgil serbest piyasa</div>
    <table class="st"><tr><td class="mute">Varlık</td><td class="mute" style="text-align:right">Alış / Satış</td></tr>
    ${Object.keys(ASSETS).filter(k => k !== 'TL').map(k => { const p = S.prices && S.prices.items[k]; return `<tr><td>${ASSETS[k].ad}</td><td>${p ? `${fmtN(p.buy)} / ${fmtN(p.sell)} <span class="${p.ch >= 0 ? 'grn' : 'red'}" style="font-size:12px">${p.ch >= 0 ? '▲' : '▼'}${fmtN(Math.abs(p.ch))}</span>` : '—'}</td></tr>`; }).join('')}</table>
  </div>
  <div class="box"><h3>Varlıklarım</h3>
    ${Object.keys(groups).length ? `<table class="st">${Object.entries(groups).map(([k, g]) => `<tr><td>${ASSETS[k].ad} · ${fmtN(g.qty, 3)} ${ASSETS[k].birim}</td><td>${fmtTL0(g.val)}</td></tr>`).join('')}</table>` : '<div class="empty">Henüz varlık eklemedin.</div>'}
    <button class="btn" id="na">＋ Varlık ekle</button>
  </div>
  <div class="box"><h3>Altın / döviz borçlarım</h3>${debts.length ? plist(debts, 'red') : '<div class="empty">Borç yok.</div>'}<button class="btn sm sec" id="nb" style="margin-top:6px">＋ Borç ekle</button>
    <div class="mute" style="margin-top:6px">Borç, kuyumcunun satış fiyatıyla hesaplanır (geri ödemek için alman gereken tutar).</div></div>
  <div class="box"><h3>Alacaklarım</h3>${recv.length ? plist(recv, 'grn') : '<div class="empty">Alacak yok.</div>'}<button class="btn sm sec" id="nal" style="margin-top:6px">＋ Alacak ekle</button></div>
  ${rows.length ? `<div class="box"><h3>Alım kayıtları</h3><div class="list">${rows.map(r => `<div class="it" data-as="${r.a.id}"><div class="l"><div class="t">${ASSETS[r.a.type].ad} · ${fmtN(r.a.qty, 3)} ${ASSETS[r.a.type].birim}</div><div class="s">${r.a.date ? dLabelY(r.a.date) : ''}${r.a.cost ? ' · maliyet ' + fmtTL0(r.a.cost) : ''}${r.a.note ? ' · ' + esc(r.a.note) : ''}</div></div><div style="text-align:right"><div class="v">${fmtTL0(r.val)}</div>${r.pl != null ? `<div class="${r.pl >= 0 ? 'grn' : 'red'}" style="font-size:12.5px">${r.pl >= 0 ? '+' : ''}${fmtTL0(r.pl)}</div>` : ''}</div></div>`).join('')}</div></div>` : ''}
  <div class="mute">Değer, kuyumcunun senden alış fiyatıyla hesaplanır (bozdurursan eline geçecek yaklaşık tutar).</div>`;
  $('#rf').onclick = () => fetchPrices(true);
  $('#na').onclick = () => assetSheet(null);
  $('#nb').onclick = () => assetSheet(null, 'borc');
  $('#nal').onclick = () => assetSheet(null, 'alacak');
  $$('[data-as]').forEach(el => el.onclick = () => assetSheet(el.dataset.as));
}
function assetSheet(id, dir0) {
  const a = id ? S.assets.find(x => x.id === id) : { type: 'GRA', qty: '', cost: '', date: today(), note: '', dir: dir0 || 'var', kisi: '' };
  const dir = a.dir || 'var';
  openSheet(`<h2>${id ? 'Düzenle' : dir === 'borc' ? 'Borç ekle' : dir === 'alacak' ? 'Alacak ekle' : 'Varlık ekle'}</h2>
    ${dir !== 'var' ? `<div class="lbl" style="margin-top:0">${dir === 'borc' ? 'Kime borçlusun' : 'Kimden alacaklısın'}</div><input class="fld" id="ak" value="${esc(a.kisi || '')}" placeholder="Ad">` : ''}
    <div class="lbl" style="margin-top:0">Tür</div><div class="chips" id="at">${Object.keys(ASSETS).map(k => `<button class="chip ${k === a.type ? 'on' : ''}" data-k="${k}">${ASSETS[k].ad}</button>`).join('')}</div>
    <div class="grid2"><div><div class="lbl">Miktar (<span id="ab">${ASSETS[a.type].birim}</span>)</div><input class="fld" id="aq" inputmode="decimal" value="${a.qty === '' ? '' : fmtN(a.qty, 3)}"></div>
    ${dir === 'var' ? `<div><div class="lbl">Toplam maliyet ₺</div><input class="fld" id="ac" inputmode="decimal" placeholder="İsteğe bağlı" value="${a.cost ? fmtN(a.cost) : ''}"></div>` : '<div></div>'}</div>
    <div class="grid2"><div><div class="lbl">${dir === 'var' ? 'Alış tarihi' : 'Tarih'}</div><input type="date" class="fld" id="ad" value="${a.date || today()}"></div><div><div class="lbl">Not</div><input class="fld" id="an" value="${esc(a.note || '')}"></div></div>
    <button class="btn" id="as">Kaydet</button>${id ? `<button class="btn danger" id="ax">${dir === 'borc' ? 'Ödendi — sil' : dir === 'alacak' ? 'Tahsil edildi — sil' : 'Sil'}</button>` : ''}`, box => {
    let type = a.type;
    $$('#at .chip', box).forEach(b => b.onclick = () => { type = b.dataset.k; $$('#at .chip', box).forEach(x => x.classList.toggle('on', x === b)); $('#ab', box).textContent = ASSETS[type].birim; });
    $('#as', box).onclick = () => {
      const qty = parseAmount($('#aq', box).value);
      if (!(qty > 0)) { toast('Miktar gir', true); return; }
      const rec = { type, qty, cost: $('#ac', box) ? (parseAmount($('#ac', box).value) || 0) : 0, date: $('#ad', box).value, note: $('#an', box).value.trim(), dir, kisi: $('#ak', box) ? $('#ak', box).value.trim() : '' };
      if (dir !== 'var' && !rec.kisi) { toast('Kişi adını gir', true); return; }
      if (id) Object.assign(a, rec); else S.assets.push(Object.assign({ id: uid() }, rec));
      save(); closeSheet(); vBirikim();
    };
    if (id) $('#ax', box).onclick = () => { if (confirmDel()) { S.assets = S.assets.filter(x => x.id !== id); save(); closeSheet(); vBirikim(); } };
  });
}

/* ---------- DİĞER ---------- */
function vDiger() {
  $('#view').innerHTML = `<div class="box list">
    ${[['islemler', 'Tüm işlemler', 'Aylara göre liste, düzenle, sil'], ['duzenli', 'Düzenli ödemeler', 'Kira, fatura, abonelik… her ay kendiliğinden eklenir'], ['kategoriler', 'Kategoriler ve limitler', 'Aylık bütçe limiti koy, aşınca uyarı al'], ['yedek', 'Yedekle / geri yükle', 'Telefon değişirse verin kaybolmasın']]
      .map(([k, t, s]) => `<div class="it" data-go="${k}"><div class="l"><div class="t">${t}</div><div class="s">${s}</div></div><div class="mute">›</div></div>`).join('')}
  </div><div class="mute" style="text-align:center">Bütçe Defteri · veriler yalnız bu telefonda tutulur</div>`;
  $$('[data-go]').forEach(el => el.onclick = () => go(el.dataset.go));
}
function vDuzenli() {
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>Düzenli ödemeler ve gelirler</h3><div class="list">
  ${S.recur.length ? S.recur.map(r => `<div class="it" data-r="${r.id}"><div class="l"><div class="t">${esc(r.name)} ${r.active ? '' : '<span class="tag">Durduruldu</span>'}</div><div class="s">Her ayın ${r.day}. günü · ${esc((cat(r.cat) || {}).name || '')} · ${r.pay === 'nakit' ? (r.kind === 'gelir' ? 'Gelir' : 'Nakit') : esc(payName(r.pay))}</div></div><div class="v ${r.kind === 'gelir' ? 'grn' : ''}">${fmtTL(r.amount)}</div></div>`).join('') : '<div class="empty">Henüz yok. Kira, elektrik, su, doğalgaz, internet, telefon, abonelikler, maaş gibi her ay tekrarlananları ekle.</div>'}
  </div><button class="btn" id="nr">＋ Ekle</button></div>
  <div class="mute">Kayıtlar her ayın belirtilen gününde kendiliğinden işlenir. Fatura tutarı değişirse o ayın kaydını “Tüm işlemler”den düzelt.</div>`;
  $('#back').onclick = () => go('diger');
  $('#nr').onclick = () => recurSheet(null);
  $$('[data-r]').forEach(el => el.onclick = () => recurSheet(el.dataset.r));
}
function recurSheet(id) {
  const r = id ? S.recur.find(x => x.id === id) : { name: '', kind: 'gider', amount: '', day: 1, cat: null, pay: 'nakit', active: true };
  openSheet(`<h2>${id ? 'Düzenli kaydı düzenle' : 'Düzenli kayıt'}</h2>
    <div class="seg" id="rk"><button class="gider ${r.kind === 'gider' ? 'on' : ''}" data-k="gider">Gider</button><button class="gelir ${r.kind === 'gelir' ? 'on' : ''}" data-k="gelir">Gelir</button></div>
    <div class="lbl" style="margin-top:0">Ad</div><input class="fld" id="rn" placeholder="ör. Kira, Elektrik, Netflix" value="${esc(r.name)}">
    <div class="grid2"><div><div class="lbl">Tutar ₺</div><input class="fld" id="ra" inputmode="decimal" value="${r.amount === '' ? '' : fmtN(r.amount)}"></div><div><div class="lbl">Ayın kaçı</div><input class="fld" id="rd" inputmode="numeric" value="${r.day}"></div></div>
    <div class="lbl">Kategori</div><div class="chips" id="rc"></div>
    <div id="rpw"><div class="lbl">Ödeme</div><div class="chips" id="rp"></div></div>
    ${!id ? `<div class="lbl">İlk ay</div><input type="month" class="fld" id="rs" value="${ymOf(today())}">` : `<div class="row" style="margin-top:12px"><span>Aktif</span><input type="checkbox" id="rac" ${r.active ? 'checked' : ''} style="width:22px;height:22px"></div>`}
    <button class="btn" id="rsv">Kaydet</button>${id ? '<button class="btn danger" id="rx">Sil (geçmiş kayıtlar kalır)</button>' : ''}`, box => {
    let kind = r.kind, catId = r.cat, pay = r.pay;
    const draw = () => {
      const cs = S.cats.filter(c => c.kind === kind);
      if (!cs.find(c => c.id === catId)) catId = (cs.find(c => /Fatura|Maaş/.test(c.name)) || cs[0] || {}).id;
      $('#rc', box).innerHTML = cs.map(c => `<button class="chip ${c.id === catId ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('');
      $$('#rc .chip', box).forEach(b => b.onclick = () => { catId = b.dataset.id; draw(); });
      if (kind === 'gelir' && card(pay)) pay = 'nakit';
      $('#rpw', box).hidden = kind === 'gelir' && !(S.accts || []).length;
      $('#rp', box).innerHTML = `<button class="chip ${pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Banka</button>` + (kind === 'gider' ? S.cards : []).concat(S.accts || []).map(c => `<button class="chip ${c.id === pay ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('');
      $$('#rp .chip', box).forEach(b => b.onclick = () => { pay = b.dataset.id; draw(); });
    };
    $$('#rk button', box).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('#rk button', box).forEach(x => x.classList.toggle('on', x === b)); draw(); });
    draw();
    $('#rsv', box).onclick = () => {
      const name = $('#rn', box).value.trim(), amount = parseAmount($('#ra', box).value), day = parseInt($('#rd', box).value);
      if (!name || !(amount > 0)) { toast('Ad ve tutar gir', true); return; }
      if (!(day >= 1 && day <= 31)) { toast('Gün 1–31 arası olmalı', true); return; }
      const rec = { name, kind, amount: r2(amount), day, cat: catId, pay: kind === 'gelir' && card(pay) ? 'nakit' : pay };
      if (id) Object.assign(r, rec, { active: $('#rac', box).checked });
      else S.recur.push(Object.assign({ id: uid(), active: true, start: $('#rs', box).value || ymOf(today()), last: null }, rec));
      save(); const n = runRecurring(); closeSheet(); toast(n ? `Kaydedildi · ${n} kayıt işlendi` : 'Kaydedildi'); vDuzenli();
    };
    if (id) $('#rx', box).onclick = () => { if (confirmDel()) { S.recur = S.recur.filter(x => x.id !== id); save(); closeSheet(); vDuzenli(); } };
  });
}
function vKategoriler() {
  const g = S.cats.filter(c => c.kind === 'gider'), i = S.cats.filter(c => c.kind === 'gelir');
  const line = c => `<div class="it" data-c="${c.id}"><div class="l"><div class="t">${esc(c.name)}</div></div><div class="mute">${c.limit ? 'Limit ' + fmtTL0(c.limit) : c.kind === 'gider' ? 'Limit yok' : ''} ›</div></div>`;
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>Gider kategorileri</h3><div class="list">${g.map(line).join('')}</div><button class="btn sec" id="ng">＋ Gider kategorisi</button></div>
  <div class="box"><h3>Gelir kategorileri</h3><div class="list">${i.map(line).join('')}</div><button class="btn sec" id="ni">＋ Gelir kategorisi</button></div>
  <div class="mute">Limit, o kategoride bir ayda cebinden çıkacak tutarın üst sınırıdır. %80'e gelince ve aşınca uyarır.</div>`;
  $('#back').onclick = () => go('diger');
  $('#ng').onclick = () => catSheet(null, 'gider', () => vKategoriler());
  $('#ni').onclick = () => catSheet(null, 'gelir', () => vKategoriler());
  $$('[data-c]').forEach(el => el.onclick = () => catSheet(el.dataset.c, null, () => vKategoriler()));
}
function catSheet(id, kind, done) {
  const c = id ? cat(id) : { name: '', kind, limit: 0 };
  openSheet(`<h2>${id ? 'Kategoriyi düzenle' : 'Yeni kategori'}</h2>
    <div class="lbl" style="margin-top:0">Ad</div><input class="fld" id="kn" value="${esc(c.name)}">
    ${c.kind === 'gider' ? `<div class="lbl">Aylık limit ₺ (boş = limit yok)</div><input class="fld" id="kl" inputmode="decimal" value="${c.limit ? fmtN(c.limit) : ''}">` : ''}
    <button class="btn" id="ks">Kaydet</button>${id ? '<button class="btn danger" id="kx">Sil</button>' : ''}`, box => {
    $('#ks', box).onclick = () => {
      const name = $('#kn', box).value.trim(); if (!name) { toast('Ad gir', true); return; }
      const limit = $('#kl', box) ? (parseAmount($('#kl', box).value) || 0) : 0;
      let nid = id;
      if (id) Object.assign(c, { name, limit }); else { nid = uid(); S.cats.push({ id: nid, name, kind: c.kind, limit }); }
      save(); closeSheet(); done && done(nid);
    };
    if (id) $('#kx', box).onclick = () => {
      if (S.tx.some(t => t.cat === id) || S.recur.some(r => r.cat === id)) { toast('Bu kategoride kayıt var, silinemez. Adını değiştirebilirsin.', true); return; }
      if (S.cats.filter(x => x.kind === c.kind).length <= 1) { toast('En az bir kategori kalmalı', true); return; }
      S.cats = S.cats.filter(x => x.id !== id); save(); closeSheet(); done && done();
    };
  });
}

/* ---------- YEDEK ---------- */
function vYedek() {
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>Yedekle</h3><div class="mute">Tüm verileri tek bir dosya olarak dışa aktarır. Dosyayı Drive'a, e-postana ya da WhatsApp'ta kendine gönder.</div>
    <button class="btn" id="ex">Yedek dosyası oluştur</button></div>
  <div class="box"><h3>Geri yükle</h3><div class="mute">Yedek dosyasını seçince buradaki mevcut verilerin yerine geçer.</div>
    <button class="btn sec" id="im">Yedek dosyası seç</button></div>
  <div class="box"><h3>Özet</h3><table class="st"><tr><td>İşlem</td><td>${S.tx.length}</td></tr><tr><td>Kart</td><td>${S.cards.length}</td></tr><tr><td>Esnek hesap</td><td>${(S.accts || []).length}</td></tr><tr><td>Düzenli kayıt</td><td>${S.recur.length}</td></tr><tr><td>Varlık</td><td>${S.assets.length}</td></tr></table></div>`;
  $('#back').onclick = () => go('diger');
  $('#ex').onclick = exportData;
  $('#im').onclick = () => $('#importFile').click();
}
async function exportData() {
  const name = `butce-yedek-${today()}.json`, data = JSON.stringify(S);
  const C = window.Capacitor, P = C && C.Plugins;
  if (C && C.isNativePlatform && C.isNativePlatform() && P.Filesystem && P.Share) {
    try {
      const w = await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE', encoding: 'utf8' });
      await P.Share.share({ title: 'Bütçe yedeği', files: [w.uri], dialogTitle: 'Yedeği nereye kaydedeyim?' });
      return;
    } catch (e) { if (String(e && e.message).match(/cancel/i)) return; toast('Paylaşım açılamadı: ' + (e.message || e), true); return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || !d.v || !Array.isArray(d.tx) || !Array.isArray(d.cats)) throw new Error('format');
    if (!window.confirm(`Yedekte ${d.tx.length} işlem var. Mevcut verilerin yerine geçsin mi?`)) return;
    S = Object.assign(blank(), d); save(); toast('Yedek geri yüklendi'); go('diger');
  } catch (err) { toast('Bu dosya geçerli bir yedek değil', true); }
};

/* ---------- Android geri tuşu ---------- */
function setupNative() {
  const C = window.Capacitor; if (!C || !C.Plugins || !C.Plugins.App) return;
  C.Plugins.App.addListener('backButton', () => {
    if (!$('#sheet').hidden) return closeSheet();
    if (['islemler', 'duzenli', 'kategoriler', 'yedek'].includes(TAB)) return go('diger');
    if (TAB !== 'ekle') { resetForm(); return go('ekle'); }
    C.Plugins.App.exitApp();
  });
  C.Plugins.App.addListener('resume', () => { if (runRecurring()) go(TAB); });
}

/* ---------- başlat ---------- */
runRecurring();
setupNative();
go('ekle');
if (!S.prices || Date.now() - S.prices.got > 30 * 60 * 1000) fetchPrices(false);

// test için dışa aç
window.__B = { S: () => S, stmtFor, cutDate, dueDate, cardItems, monthCalc, debtCalc, setPer, save, runRecurring };
