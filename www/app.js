/* Bütçe Defteri — tek dosyalık uygulama mantığı. Veriler yalnız cihazda (localStorage) tutulur. */
'use strict';

/* ---------- yardımcılar ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round(n * 100) / 100;
// Ad + ayrılma eki: Nakit'ten, İş Ek'ten, Ziraat'tan
const den = w => { w = String(w); const v = (w.toLocaleLowerCase('tr').match(/[aıoueiöü](?=[^aıoueiöü]*$)/) || ['e'])[0], last = w.slice(-1).toLocaleLowerCase('tr'); return `${w}'${'fstkçşhp'.includes(last) ? 't' : 'd'}${'aıou'.includes(v) ? 'a' : 'e'}n`; };
// Sayıdan sonra iyelik eki: %26'sı, %13'ü, %0'ı
const ek = n => { n = Math.abs(Math.round(n)); if (!n) return "'ı"; const u = n % 10, t = Math.floor(n / 10) % 10;
  if (u) return ["", "'i", "'si", "'ü", "'ü", "'i", "'sı", "'si", "'i", "'u"][u]; if (t) return ["", "'u", "'si", "'u", "'ı", "'si", "'ı", "'i", "'i", "'ı"][t]; return n % 1000 ? "'ü" : "'i"; };
// Eski WebView (Chrome 83) min > max olunca hata verir; minimumFractionDigits açıkça verilir.
const NF2 = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 2, maximumFractionDigits: 2 }), NF0 = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmtTL = n => NF2.format(n || 0);
const fmtTL0 = n => NF0.format(n || 0);
const fmtN = (n, d = 2) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: d }).format(n || 0);
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

function parseAmount(s) {
  s = String(s || '').trim().replace(/\s|₺|TL/gi, '');
  if (!s) return NaN;
  if (s.includes(',') && s.includes('.') && s.lastIndexOf('.') > s.lastIndexOf(',')) s = s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // "0.125" binlik değil, ondalıktır
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return parseFloat(s);
}
// Miktar (gram, adet, BTC…): tek nokta ondalıktır. "2.125" gibi iki türlü okunabilen yazım NaN döner; kullanıcıya sorulur (QTY_AMB).
const qtyAmb = (v, type) => !['TL', 'USD', 'EUR'].includes(type) && /^[1-9]\d{0,2}\.\d{3}$/.test(String(v || '').trim().replace(/\s/g, ''));
const parseQty = (v, type) => qtyAmb(v, type) ? NaN : parseAmount(v);
const qtyErr = (v, type) => qtyAmb(v, type) ? `“${String(v).trim()}” iki türlü okunabilir. Ondalıksa ${String(v).trim().replace('.', ',')}, bin ise ${String(v).trim().replace('.', '')} yaz.` : `Miktarı gir (${ASSETS[type].birim})`;
// Kutuya yazılan miktar: binlik ayracı yok, 8 haneye kadar
const qtyFld = n => new Intl.NumberFormat('tr-TR', { useGrouping: false, minimumFractionDigits: 0, maximumFractionDigits: 8 }).format(n);
const fmtQ = n => fmtN(n, 8);
// Uygulamanın miktarı nasıl okuduğunu ve TL karşılığını gösterir
function qtyNote(v, type) {
  if (!String(v || '').trim() || type === 'TL') return '';
  const q = parseQty(v, type); if (!(q > 0)) return `<span class="red">${esc(qtyErr(v, type))}</span>`;
  const pr = priceOf(type, 'buy'); return `Okunan: <b>${fmtQ(q)} ${ASSETS[type].birim}</b>${pr ? ` · bugün ≈ ${fmtTL0(q * pr)}` : ''}`;
}
// Oranda tek nokta her zaman ondalıktır (3.125 = %3,125)
const parseRate = v => { v = String(v || '').trim().replace(/[%\s]/g, ''); return /^\d+\.\d+$/.test(v) ? parseFloat(v) : parseAmount(v); };
// Boş kutu 0'dır; dolu ama okunamayan kutu uyarı verir ve null döner
function readN(el, ad, parse) {
  const v = el ? el.value.trim() : ''; if (!v) return 0;
  const x = (parse || parseAmount)(v); if (Number.isFinite(x) && x < 1e12) return x;
  toast(`${ad} okunamadı. ${parse === parseRate ? 'Örnek: 3,49' : 'Örnek: 12.350,75'}`, true); el.focus(); return null;
}
const pad = n => String(n).padStart(2, '0');
const TRF = (() => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { return null; } })();
const today = () => { if (TRF) { const s = TRF.format(new Date()); if (/^\d{4}-\d\d-\d\d$/.test(s)) return s; } const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const validDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && d >= '2000-01-01' && d <= '2099-12-31';
const ymOf = d => d.slice(0, 7);
function addM(ym, k) { let [y, m] = ym.split('-').map(Number); m += k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return `${String(y).padStart(4, '0')}-${pad(m)}`; }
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
// Seçicide birbirinden belirgin ayrılan renkler (hepsi beyaz yazıyla okunur)
const CARD_COLORS = ['#0f1b2d', '#334155', '#000000', '#7a1f2b', '#b91c1c', '#be185d', '#7e22ce', '#1d3f8f', '#0369a1', '#0e7490', '#08573f', '#15803d', '#3f6212', '#a16207', '#c2410c', '#78350f'];
// Eski sürümlerde seçilmiş renkler geçerli kalsın
const ALL_COLORS = CARD_COLORS.concat(['#5b3a8c', '#6e4800', '#0b6e4f', '#8a5a00', '#9f1239', '#4338ca', '#57534e']);
const ASSETS = {
  GRA: { ad: 'Gram altın (24 ayar)', birim: 'gr' },
  YIA: { ad: '22 ayar bilezik', birim: 'gr' },
  CEYREKALTIN: { ad: 'Çeyrek altın', birim: 'adet' },
  YARIMALTIN: { ad: 'Yarım altın', birim: 'adet' },
  TAMALTIN: { ad: 'Tam altın', birim: 'adet' },
  USD: { ad: 'Dolar', birim: '$' },
  EUR: { ad: 'Euro', birim: '€' },
  TL: { ad: 'Nakit TL', birim: '₺' },
  // Kripto (piyasa değeri en büyük, stablecoin hariç) — fiyat: Yahoo × dolar, yedek BtcTurk (TL), Binance, CoinGecko
  C_BTC: { ad: 'Bitcoin (BTC)', birim: 'BTC', g: 'kripto', cg: 'bitcoin', sy: 'BTC' },
  C_ETH: { ad: 'Ethereum (ETH)', birim: 'ETH', g: 'kripto', cg: 'ethereum', sy: 'ETH' },
  C_XRP: { ad: 'XRP', birim: 'XRP', g: 'kripto', cg: 'ripple', sy: 'XRP' },
  C_BNB: { ad: 'BNB', birim: 'BNB', g: 'kripto', cg: 'binancecoin', sy: 'BNB' },
  C_SOL: { ad: 'Solana (SOL)', birim: 'SOL', g: 'kripto', cg: 'solana', sy: 'SOL' },
  C_DOGE: { ad: 'Dogecoin (DOGE)', birim: 'DOGE', g: 'kripto', cg: 'dogecoin', sy: 'DOGE' },
  // ABD ETF'leri — fiyat: Yahoo Finance (dolar), dolar kuruyla TL'ye çevrilir
  E_SPY: { ad: 'SPY (S&P 500)', birim: 'adet', g: 'etf', y: 'SPY' },
  E_VOO: { ad: 'VOO (S&P 500)', birim: 'adet', g: 'etf', y: 'VOO' },
  E_QQQ: { ad: 'QQQ (Nasdaq 100)', birim: 'adet', g: 'etf', y: 'QQQ' },
  E_VTI: { ad: 'VTI (tüm ABD borsası)', birim: 'adet', g: 'etf', y: 'VTI' },
  E_GLD: { ad: 'GLD (altın ETF)', birim: 'adet', g: 'etf', y: 'GLD' }
};
const GROUPS = { kripto: 'Kripto para', etf: 'ABD ETF\'leri' };
// Ayarlardan kapatılan türler gizlenir (kayıtları silinmez) ve toplamlara girmez
const aOn = k => !!ASSETS[k] && (!ASSETS[k].g || !!(S.opt && S.opt[ASSETS[k].g]));
const AK = () => Object.keys(ASSETS).filter(aOn);
const visA = () => S.assets.filter(a => aOn(a.type));
const PRICE_URL = 'https://finans.truncgil.com/v4/today.json';
const CG_URL = 'https://api.coingecko.com/api/v3/simple/price?vs_currencies=try&include_24hr_change=true&ids=';
const BT_URL = 'https://api.btcturk.com/api/v2/ticker';
const BN_URL = 'https://data-api.binance.vision/api/v3/ticker/24hr?symbols=';
const YF_URL = 'https://query1.finance.yahoo.com/v8/finance/chart/';

let BROKEN = null; // kayıt okunamadıysa: ham hâli KEY-bozuk'ta saklanır
let S = load();
function blank() {
  return {
    v: 1,
    cats: DEF_CATS.map(([name, kind]) => ({ id: uid(), name, kind, limit: 0 })),
    cards: [], accts: [], loans: [], tx: [], recur: [], assets: [], prices: null, goal: null, zoom: 1, theme: 'auto', opt: { kripto: false, etf: false }, nw: []
  };
}
function normalize(d) {
  const b = blank(), A = k => Array.isArray(d[k]) ? d[k].filter(x => x && typeof x === 'object') : b[k];
  const o = Object.assign(b, d, { v: 1, loans: A('loans'), cards: A('cards'), accts: A('accts'), tx: A('tx'), recur: A('recur'), assets: A('assets'), cats: A('cats') });
  o.tx = o.tx.filter(t => typeof t.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(t.date) && +t.amount > 0).map(t => Object.assign({ id: uid(), inst: 1, cat: null, note: '', pay: 'nakit', kind: 'gider' }, t, { amount: +t.amount }));
  o.cards = o.cards.filter(c => c.id && c.name).map(c => Object.assign({ cut: 15, due: 25, limit: 0, color: CARD_COLORS[0], per: {} }, c, { per: c.per && typeof c.per === 'object' ? c.per : {} }));
  o.cats = o.cats.filter(c => c.id && c.name && (c.kind === 'gider' || c.kind === 'gelir'));
  const dc = blank().cats;
  if (!o.cats.some(c => c.kind === 'gider') || !o.cats.some(c => c.kind === 'gelir')) o.cats = o.cats.concat(dc.filter(c => !o.cats.some(x => x.kind === c.kind)));
  o.assets = o.assets.filter(a => ASSETS[a.type] && +a.qty > 0);
  o.loans = o.loans.filter(l => l.id && l.name && +l.amount > 0 && +l.count >= 0 && validDate(l.next)).map(l => Object.assign({ pay: 'nakit' }, l, { day: +l.day || +l.next.slice(8), paid0: +l.paid0 || 0 }));
  o.loans.forEach(l => { if (l.pay !== 'nakit' && !o.accts.some(a => a.id === l.pay) && !o.cards.some(c => c.id === l.pay)) l.pay = 'nakit'; });
  o.recur.forEach(r => { if (r.pay && r.pay !== 'nakit' && !o.accts.some(a => a.id === r.pay) && !o.cards.some(c => c.id === r.pay)) r.pay = 'nakit'; });
  o.goal = o.goal && +o.goal.amt > 0 ? { amt: +o.goal.amt } : null;
  if (o.prices && (typeof o.prices.items !== 'object' || !o.prices.items || !o.prices.got)) o.prices = null;
  // Güvenlik: yedekten gelen her alanı türüne ve aralığına zorla (HTML'e yazılan id/renk/sayı alanları dahil)
  const ID = /^[A-Za-z0-9_-]{1,40}$/, okId = x => ID.test(String(x.id)), N = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) && v >= lo && v <= hi ? v : d; };
  const Str = (v, d) => String(v == null ? d : v).slice(0, 120);
  o.cats = o.cats.filter(okId).map(c => Object.assign({}, c, { name: Str(c.name, 'Kategori'), limit: N(c.limit, 0, 1e12, 0) }));
  if (!o.cats.some(c => c.kind === 'gider') || !o.cats.some(c => c.kind === 'gelir')) o.cats = o.cats.concat(blank().cats.filter(c => !o.cats.some(x => x.kind === c.kind)));
  o.cards = o.cards.filter(okId).map(c => { const per = {}; for (const [k, v] of Object.entries(c.per || {})) if (/^\d{4}-\d\d$/.test(k) && v && typeof v === 'object') per[k] = { cut: validDate(v.cut) ? v.cut : undefined, due: validDate(v.due) ? v.due : undefined, paid: typeof v.paid === 'boolean' ? v.paid : undefined, fz: v.fz === true ? true : undefined, yap: N(v.yap, 0, 1e12, 0) || undefined, on: N(v.on, 0, 1e12, 0) || undefined };
    return Object.assign({}, c, { name: Str(c.name, 'Kart'), cut: N(c.cut, 1, 31, 15), due: N(c.due, 1, 31, 25), limit: N(c.limit, 0, 1e12, 0), color: ALL_COLORS.includes(c.color) ? c.color : CARD_COLORS[0], rate: N(c.rate, 0, 20, 0), per, closed: c.closed === true ? true : undefined, yap: c.yap && validDate(c.yap.date) ? { date: c.yap.date, amt: N(c.yap.amt, 0, 1e12, 0), loan: ID.test(String(c.yap.loan)) ? c.yap.loan : undefined, at: N(c.yap.at, 0, 1e15, 0) || undefined } : undefined }); });
  o.accts = o.accts.filter(okId).map(a => Object.assign({}, a, { name: Str(a.name, 'Hesap'), limit: N(a.limit, 0, 1e12, 0), rate: N(a.rate, 0, 100, 0), open: N(a.open, -1e12, 1e12, 0), openDate: validDate(a.openDate) ? a.openDate : today() }));
  const pays = new Set(['nakit'].concat(o.cards.map(c => c.id), o.accts.map(a => a.id)));
  o.loans = o.loans.filter(okId).map(l => Object.assign({}, l, { name: Str(l.name, 'Kredi'), amount: N(l.amount, 0.01, 1e12, 0), count: Math.round(N(l.count, 0, 600, 0)), paid0: Math.round(N(l.paid0, 0, 600, 0)), day: N(l.day, 1, 31, 1), rate: N(l.rate, 0, 20, 0), tur: ['konut', 'konut2'].includes(l.tur) ? l.tur : undefined, pay: o.accts.some(a => a.id === l.pay) || o.cards.some(c => c.id === l.pay) ? l.pay : 'nakit' })).filter(l => l.amount > 0);
  o.recur = o.recur.filter(okId).map(r => Object.assign({}, r, { name: Str(r.name, 'Düzenli'), kind: r.kind === 'gelir' ? 'gelir' : 'gider', day: N(r.day, 1, 31, 1), amount: N(r.amount, 0.01, 1e12, 0), cat: o.cats.some(c => c.id === r.cat) ? r.cat : null, pay: pays.has(r.pay) ? r.pay : 'nakit', start: /^\d{4}-\d\d$/.test(r.start) ? r.start : ymOf(today()), last: /^\d{4}-\d\d$/.test(r.last) ? r.last : null, active: r.active !== false })).filter(r => r.amount > 0);
  const KINDS = ['gider', 'gelir', 'birikim', 'odeme', 'transfer'];
  o.tx = o.tx.filter(t => okId(t) && KINDS.includes(t.kind) && +t.amount < 1e12).map(t => Object.assign({}, t, { note: Str(t.note, ''), cat: o.cats.some(c => c.id === t.cat) ? t.cat : null, inst: Math.round(N(t.inst, 1, 120, 1)), atype: t.kind === 'birikim' ? (ASSETS[t.atype] ? t.atype : 'TL') : undefined, qty: t.kind === 'birikim' ? N(t.qty, 0, 1e12, 0) : undefined, stmt: /^\d{4}-\d\d$/.test(t.stmt) ? t.stmt : undefined, card: ID.test(String(t.card)) ? t.card : undefined, recur: ID.test(String(t.recur)) ? t.recur : undefined, loan: ID.test(String(t.loan)) ? t.loan : undefined, lk: ID.test(String(t.lk)) ? t.lk : undefined, from: t.kind === 'transfer' && pays.has(t.from) && t.from !== 'nakit' ? t.from : undefined, av: ID.test(String(t.av)) ? t.av : undefined, es: ID.test(String(t.es)) ? t.es : undefined, faiz: /^\d{4}-\d\d$/.test(t.faiz) ? t.faiz : undefined, cfz: /^\d{4}-\d\d$/.test(t.cfz) ? t.cfz : undefined, paidBefore: validDate(t.paidBefore) ? t.paidBefore : undefined, pay: pays.has(t.pay) ? t.pay : 'nakit' })).filter(t => !(t.kind === 'odeme' && !t.stmt) && !(t.kind === 'transfer' && (t.from || 'nakit') === t.pay));
  o.nk = d.nk && typeof d.nk === 'object' && Number.isFinite(+d.nk.bal) && Number.isFinite(+d.nk.flow) ? { bal: r2(+d.nk.bal), flow: r2(+d.nk.flow) } : null;
  o.lastSync = N(d.lastSync, 0, 1e15, 0) || undefined;
  { const seen = new Set(); o.tx.forEach(t => { if (seen.has(t.id)) t.id = uid(); seen.add(t.id); }); }
  o.tx.forEach(t => { if (t.ab !== true) delete t.ab; });
  o.assets = o.assets.filter(okId).map(a => Object.assign({}, a, { qty: N(a.qty, 0, 1e12, 0), cost: N(a.cost, 0, 1e12, 0), date: validDate(a.date) ? a.date : '', dir: ['var', 'borc', 'alacak'].includes(a.dir) ? a.dir : 'var', kisi: Str(a.kisi, ''), note: Str(a.note, ''), txId: ID.test(String(a.txId)) ? a.txId : undefined })).filter(a => a.qty > 0);
  o.zoom = [1, 1.12, 1.25].includes(+o.zoom) ? +o.zoom : 1;
  const op = d.opt && typeof d.opt === 'object' ? d.opt : {};
  o.opt = { kripto: op.kripto === true, etf: op.etf === true };
  // net varlık geçmişi: ay başına bir değer (elle girilen m: true)
  const nwm = {}; (Array.isArray(d.nw) ? d.nw : []).forEach(x => { if (x && /^\d{4}-\d\d$/.test(x.ym) && x.ym >= '1950-01' && x.ym <= '2099-12' && Number.isFinite(+x.v) && Math.abs(+x.v) < 1e13) nwm[x.ym] = { ym: x.ym, v: Math.round(+x.v), m: x.m === true, n: x.n === true ? true : undefined }; });
  o.nw = Object.values(nwm).sort((a, b) => a.ym.localeCompare(b.ym));
  o.notif = d.notif && typeof d.notif === 'object' ? { on: d.notif.on !== false, days: [1, 2, 3, 5, 7].includes(+d.notif.days) ? +d.notif.days : 3, sync: d.notif.sync !== false } : undefined;
  o.lock = d.lock === true;
  o.obDone = d.obDone === true ? true : undefined;
  o.lastBackup = N(d.lastBackup, 0, 1e15, 0) || undefined;
  o.theme = ['auto', 'light', 'dark'].includes(o.theme) ? o.theme : 'auto';
  if (o.prices) { const it = {}; for (const k of Object.keys(ASSETS)) { const p = o.prices.items[k]; if (p && +p.buy > 0 && +p.sell > 0 && +p.buy < 1e10) it[k] = { buy: +p.buy, sell: +p.sell, ch: Number.isFinite(+p.ch) ? +p.ch : 0, pct: p.pct ? 1 : undefined, t: N(p.t, 0, 1e15, 0) || undefined }; } o.prices = { at: Str(o.prices.at, ''), got: N(o.prices.got, 0, 1e15, 0), items: it }; }
  return o;
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { }
  if (raw) {
    try { const s = JSON.parse(raw); if (s && typeof s === 'object' && (s.v || Array.isArray(s.tx))) {
      const o = normalize(s), cnt = d => ['tx', 'cards', 'accts', 'loans', 'recur', 'assets'].reduce((t, k) => t + (Array.isArray(d[k]) ? d[k].length : d[k] && typeof d[k] === 'object' ? Object.keys(d[k]).length : 0), 0), lost = cnt(s) - cnt(o);
      if (lost > 0) { try { if (!localStorage.getItem(KEY + '-bozuk')) localStorage.setItem(KEY + '-bozuk', raw); setTimeout(() => toast(`${lost} kayıt okunamadı ve listeden çıkarıldı. Ham hâli saklandı: Diğer › Yedek.`, true), 1500); } catch (e) { } }
      return o; } } catch (e) { }
    // Okunamadı: boş veriyle üstüne yazmadan önce ham hâlini ayrı sakla; saklanamazsa hiç yazma
    BROKEN = { at: Date.now(), size: raw.length };
    try { localStorage.setItem(KEY + '-bozuk', raw); } catch (e) { BROKEN.nosave = true; }
    return blank();
  }
  const b = blank();
  try { localStorage.setItem(KEY, JSON.stringify(b)); } catch (e) { }
  return b;
}
// Silme ve geri yüklemeden önceki hâl (tek kopya; geri dönünce yerini o anki hâl alır)
const SNAP = KEY + '-onceki';
function snapshot(why) { try { localStorage.setItem(SNAP, JSON.stringify({ at: Date.now(), why: String(why).slice(0, 80), d: S })); return true; } catch (e) { return false; } }
function snapInfo() { try { const j = JSON.parse(localStorage.getItem(SNAP)); return j && j.d && typeof j.d === 'object' ? j : null; } catch (e) { return null; } }
function setState(d) { S = normalize(d); MEMO = null; IDX = null; LP = null; EDIT = null; EDIT_FROM = null; resetForm(); runRecurring(); runLoans(); save(); settlePays(); }
function restoreSnapshot() {
  const j = snapInfo(); if (!j) { toast('Geri dönülecek kopya yok', true); return false; }
  const cur = S;
  try { setState(j.d); } catch (e) { S = cur; MEMO = null; IDX = null; LP = null; toast('Kopya açılamadı', true); return false; }
  try { localStorage.setItem(SNAP, JSON.stringify({ at: Date.now(), why: 'geri dönmeden önceki hâl', d: cur })); } catch (e) { }
  toast('Önceki hâle dönüldü'); return true;
}
function snapOrAsk(why) { return snapshot(why) || window.confirm('Geri alma kopyası alınamadı (depolama dolu olabilir). Yine de devam edilsin mi?'); }
let MEMO = null, IDX = null;
function save() { MEMO = null; IDX = null; LP = null;
  if (BROKEN && BROKEN.nosave) { save.fail = true; toast('Eski kayıtların okunamadı ve ayrı saklanamadı; üstüne yazmamak için kaydetmiyorum. Diğer › Yedek’e bak.', true); return; }
  const data = JSON.stringify(S);
  try { localStorage.setItem(KEY, data); save.fail = false; } catch (e) {
    try { const had = !!localStorage.getItem(SNAP); localStorage.removeItem(SNAP); localStorage.setItem(KEY, data); save.fail = false; if (had) setTimeout(() => toast('Telefonda yer azaldı: geri alma kopyası silindi, “Geri al” artık çalışmaz. Diğer › Yedekle ile yedek al.', true), 300); } // yer açmak için önceki hâl kopyasını sil
    catch (e2) { save.fail = true; toast('KAYDEDİLEMEDİ – telefonun depolama alanı dolu olabilir. Hemen yedek al.', true); } } clearTimeout(save.n); save.n = setTimeout(() => { scheduleNotifs(); pushWidget(); }, 1500); }


const cat = id => S.cats.find(c => c.id === id);
const card = id => S.cards.find(c => c.id === id);
const liveCards = keep => S.cards.filter(c => !c.closed || c.id === keep);
const acct = id => (S.accts || []).find(a => a.id === id);
const catName = id => id ? ((cat(id) || {}).name || '—') : 'Belirsiz';
const faizCat = () => { let c = S.cats.find(x => x.sys === 'faiz') || S.cats.find(x => x.kind === 'gider' && x.name === 'Faiz'); if (!c) { c = { id: uid(), name: 'Faiz', kind: 'gider', limit: 0 }; S.cats.push(c); } if (!c.sys) { c.sys = 'faiz'; save(); } return c; };
const payName = id => id === 'nakit' ? 'Nakit' : (card(id) || acct(id) || {}).name || '(silinmiş)';

/* ---------- esnek hesap (KMH) ----------
   Bakiye = açılış bakiyesi + gelirler/yatırılanlar − giderler. Eksi bakiyeye gün gün faiz işler.
   Tahmin: günlük eksi bakiye × (aylık oran / 30) × 1,30 (KKDF %15 + BSMV %15). */
function acctBal(a, date, skipFaiz) {
  let b = a.open || 0;
  for (const t of S.tx) {
    if ((t.pay !== a.id && t.from !== a.id) || t.date > date || (t.date < (a.openDate || '0000') && !t.ab)) continue;
    if (t.from === a.id) { b -= t.amount; continue; }
    if (skipFaiz && t.faiz === skipFaiz) continue;
    b += (t.kind === 'gider' || t.kind === 'odeme' || t.kind === 'birikim') ? -t.amount : t.amount;
  }
  return r2(b);
}
function acctInterest(a, ym) {
  const end = ym === ymOf(today()) ? +today().slice(8) : dim(ym);
  const pm = addM(ym, -1), last = ymd(ym, end), dd = new Array(32).fill(0);
  let b = acctBal(a, ymd(pm, dim(pm)), ym), f = 0;
  for (const t of S.tx) {
    if ((t.pay !== a.id && t.from !== a.id) || t.date < ym + '-01' || t.date > last || (t.date < (a.openDate || '0000') && !t.ab)) continue;
    if (t.from === a.id) { dd[+t.date.slice(8)] -= t.amount; continue; }
    if (t.faiz === ym) continue;
    dd[+t.date.slice(8)] += (t.kind === 'gider' || t.kind === 'odeme' || t.kind === 'birikim') ? -t.amount : t.amount;
  }
  for (let d = 1; d <= end; d++) {
    b += dd[d]; const ds = ymd(ym, d); if (a.openDate && ds < a.openDate) continue;
    const bb = r2(b); if (bb < 0) f += -bb * (a.rate || 0) / 100 / 30;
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
  const cd = cutDate(c, ym);
  let d = c.due > c.cut ? ymd(ym, c.due) : ymd(addM(ym, 1), c.due);
  if (d <= cd) { const [y, m, a] = cd.split('-').map(Number), x = new Date(y, m - 1, a + Math.max(1, c.due - c.cut)); d = `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; }
  return d;
}
// Son ödeme günü hafta sonuna ya da sabit resmî tatile denk gelirse izleyen iş günü de zamanında sayılır (dinî bayramlar hariç; onları ekstrenin tarihinden düzelt)
const SABIT_TATIL = ['01-01', '04-23', '05-01', '05-19', '07-15', '08-30', '10-29'];
function isGunu(d) {
  let [y, m, a] = d.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, a));
  for (let k = 0; k < 10 && (x.getUTCDay() % 6 === 0 || SABIT_TATIL.includes(x.toISOString().slice(5, 10))); k++) x = new Date(+x + 864e5);
  return x.toISOString().slice(0, 10);
}
const sonGun = (c, ym) => isGunu(dueDate(c, ym));
// Ekranda gösterilecek son gün: tatil yüzünden süre hâlâ açıksa izleyen iş günü
const sonGunG = (c, ym) => { const d = dueDate(c, ym), T = today(); return d < T && sonGun(c, ym) >= T ? sonGun(c, ym) : d; };
// Ödeme, tarihi itibarıyla süresi dolmamış ve eksik kalmış en eski ekstreye aittir. Geç girilen zamanında ödemeyi doğru ekstreye taşır; tutar değişmez.
function settlePays() {
  let moved = 0;
  for (let g = 0; g < 24; g++) {
    let hit = false;
    for (const t of S.tx) {
      if (t.kind !== 'odeme') continue; const c = card(t.card); if (!c || !t.stmt) continue;
      const e = cardStmts(c).find(y => y < t.stmt && dvOut(c, y) > 0.004 && t.date > cutDate(c, y) && t.date <= sonGun(c, y) && !(c.yap && cutDate(c, y) <= c.yap.date));
      if (!e) continue; t.stmt = e; if (/ ekstresi$/.test(t.note || '')) t.note = `${c.name} ${ymShort(e)} ekstresi`; IDX = null; moved++; hit = true;
    }
    if (!hit) break;
  }
  if (moved) save(); return moved;
}
function stmtFor(c, date) {
  const ym = ymOf(date);
  for (const k of [-1, 0, 1, 2]) {
    const y = addM(ym, k);
    if (date <= cutDate(c, y) && date > cutDate(c, addM(y, -1))) return y;
  }
  return date <= cutDate(c, ym) ? ym : addM(ym, 1);
}
function idx() {
  const items = cardItems(), T = today();
  if (IDX && IDX.m === items && IDX.d === T) return IDX;
  const tot = {}, ts = {}, pay = {};
  for (const x of items) { const k = x.c.id + '|' + x.stmt; if (!x.pre) { tot[k] = (tot[k] || 0) + x.amt; if (x.n > 1) ts[k] = (ts[k] || 0) + x.amt; } if (!x.due) x.due = ymOf(dueDate(x.c, x.stmt)); }
  for (const t of S.tx) if (t.kind === 'odeme') { const k = t.card + '|' + t.stmt; pay[k] = (pay[k] || 0) + t.amount; }
  // Yapılandırmadan sonra eklenen harcamalar (taksitler dahil) yapılandırılan tutara yutulmasın
  const post = {}; for (const x of items) { const c = x.c; if (c.yap && !x.pre && (x.tx.date > c.yap.date || (c.yap.at && addedAt(x.tx) > c.yap.at))) { const k = c.id + '|' + x.stmt; post[k] = (post[k] || 0) + x.amt; } }
  const yp = {}; for (const c of S.cards) for (const [y, v] of Object.entries(c.per || {})) if (v && (v.yap > 0 || v.on > 0)) yp[c.id + '|' + y] = r2((v.yap || 0) + (v.on || 0));
  // Fazla ödeme: ekstre tutarını aşan kısım sonraki ekstrelere alacak olarak taşınır.
  // Eksik ödeme: son ödeme günü geçince ödenmeyen kısım bir sonraki ekstreye devreder (banka gibi).
  const eff = Object.assign({}, pay); for (const k in yp) eff[k] = (eff[k] || 0) + yp[k]; const credit = {}, dvIn = {}, dvOut = {}, sts = {}, own = Object.assign({}, tot);
  for (const c of S.cards) {
    const yms = [...new Set(Object.keys(tot).concat(Object.keys(pay), Object.keys(yp)).filter(k => k.startsWith(c.id + '|')).map(k => k.split('|')[1]))].sort();
    sts[c.id] = [];
    if (!yms.length) continue;
    const o = openStmt(c), last = yms[yms.length - 1] > o ? yms[yms.length - 1] : o;
    let cr = 0, carry = 0;
    for (let y = yms[0], g = 0; y <= last && g < 1200; y = addM(y, 1), g++) {
      const k = c.id + '|' + y, locked = !!(c.per && c.per[y] && c.per[y].paid === true);
      if (carry > 0.004) { dvIn[k] = r2(carry); tot[k] = (tot[k] || 0) + carry; }
      carry = 0;
      const t = tot[k] || 0;
      if (yp[k]) eff[k] = (eff[k] || 0) - yp[k] + Math.min(yp[k], Math.max(0, t - (post[k] || 0)));
      const p = eff[k] || 0;
      if (t > 0.004 || (pay[k] || 0) > 0.004) sts[c.id].push(y);
      if (p > t) { cr += p - t; eff[k] = t; }
      else if (cr > 0 && !locked) { const u = Math.min(cr, t - p); eff[k] = p + u; cr -= u; }
      const rem = t - (eff[k] || 0);
      if (!locked && rem > 0.004 && y < last && sonGun(c, y) < T) { dvOut[k] = r2(rem); carry = rem; }
    }
    if (cr > 0.004) credit[c.id] = r2(cr);
  }
  return (IDX = { tot, own, ts, yp, pay: eff, payRaw: pay, credit, dvIn, dvOut, sts, m: items, d: T });
}
const cardStmts = c => idx().sts[c.id] || [];
const onAmt = (c, ym) => (c.per && c.per[ym] && c.per[ym].on) || 0;
const yapAmt = (c, ym) => r2((idx().yp[c.id + '|' + ym] || 0) - onAmt(c, ym));
const yapDone = (c, ym) => !!(c.yap && cutDate(c, ym) <= c.yap.date);
const asgMissed = (c, ym) => { if (yapDone(c, ym)) return false; const I = idx(), k = c.id + '|' + ym, ya = Math.max(0, yapAmt(c, ym)); return !!I.dvOut[k] && (I.pay[k] || 0) - ya < asgTutar(c, ym) - 0.01; };
const dvIn = (c, ym) => idx().dvIn[c.id + '|' + ym] || 0, dvOut = (c, ym) => idx().dvOut[c.id + '|' + ym] || 0;
// TCMB azami aylık faiz, yürürlük tarihine göre. Satır: [dönem borcu sınırı, akdi, gecikme]. Yeni karar çıkınca sona yeni tablo ekle.
const KK_TABLES = [
  { from: '2026-12-01', ad: 'Aralık 2026', r: [[30000, 3.08, 3.38], [180000, 3.58, 3.88], [Infinity, 4.08, 4.38]] },
  { from: '2027-01-01', ad: 'Ocak 2027', r: [[40000, 3.08, 3.38], [200000, 3.58, 3.88], [Infinity, 4.08, 4.38]] } // RG 18.12.2026
];
const kkTable = d => KK_TABLES.slice().reverse().find(x => x.from <= d) || KK_TABLES[0];
function cardRate(c, base, date) { if (c.rate > 0) return [c.rate, r2(c.rate + 0.3)]; const r = kkTable(date || today()).r.find(x => base < x[0]); return [r[1], r[2]]; }
// BDDK 19.11.2026, 11605 sayılı karar: limit ≤100 bin %20, 100–200 bin %30, üstü %40
const asgOran = c => !c.limit || c.limit <= 100000 ? 0.2 : c.limit <= 200000 ? 0.3 : 0.4;
const ASG_TXT = 'limit 100 bin ₺\'ye kadar %20, 100–200 bin %30, üstü %40';
// Asgari tutar: yapılandırılan kısım hariç dönem borcu × oran; karta yazılan yapılandırma taksiti asgariye tamamen eklenir (BDDK 17.12.2026)
function asgTutar(c, ym) { const I = idx(), k = c.id + '|' + ym, ya = Math.max(0, yapAmt(c, ym)), li = r2(cardItems().filter(x => x.c === c && x.stmt === ym && x.tx.loan && !x.pre).reduce((a, x) => a + x.amt, 0)); return r2(Math.max(0, (I.tot[k] || 0) - ya - li) * asgOran(c) + li); }
const dayDiff = (a, b) => Math.max(1, Math.round((new Date(b) - new Date(a)) / 864e5));
// src ekstresinden devreden kısmın tahmini faizi (KKDF + BSMV %30 dahil)
function cardFaizEst(c, src) {
  const I = idx(), k = c.id + '|' + src, out = I.dvOut[k] || 0; if (!out) return null;
  const ya = Math.max(0, yapAmt(c, src)), tot = (I.tot[k] || 0) - ya, paid = (I.pay[k] || 0) - ya, short = Math.min(out, Math.max(0, asgTutar(c, src) - paid));
  // Banka örnekleri (Denizbank, Yapı Kredi): ödenmeyen tutara kesimden sonraki kesime kadar akdi faiz; asgarinin ödenmeyen
  // kısmına kesim→son ödeme arası akdi, son ödeme→sonraki kesim arası gecikme faizi. Ödenen kısma faiz yok.
  const c0 = cutDate(c, src), d0 = dueDate(c, src), c1 = cutDate(c, addM(src, 1)), days = dayDiff(c0, c1), dd = Math.min(days, Math.max(0, Math.round((new Date(d0) - new Date(c0)) / 864e5))), [a, g] = cardRate(c, tot, c1);
  // Her gün, o gün yürürlükte olan oranla (sınırlar yıl başında değişir)
  let f = 0; const [y0, m0, g0] = c0.split('-').map(Number);
  for (let k = 0; k < days; k++) { const q = cardRate(c, tot, new Date(Date.UTC(y0, m0 - 1, g0 + k)).toISOString().slice(0, 10)); f += (out - short) * q[0] + short * (k < dd ? q[0] : q[1]); }
  return { out, short, days, a, g, tot, paid, tablo: kkTable(c1).ad, amt: r2(f / 100 / 30 * 1.3) };
}
const cardFaizDone = (c, src) => S.tx.some(t => t.pay === c.id && t.cfz === src) || !!(c.per && c.per[src] && c.per[src].fz);
function faizSheet(c, src) {
  const e = cardFaizEst(c, src); if (!e) return;
  const nx = addM(src, 1), cd = cutDate(c, nx), date = cd <= today() && dueDate(c, nx) >= today() ? cd : today();
  openSheet(`<h2>${esc(c.name)} · tahmini faiz</h2>
    <div>${ymLabel(src)} ekstresinden <b>${fmtTL(e.out)}</b> ödenmedi ve ${ymLabel(nx)} ekstresine geçti. Banka bu kısma faiz ekler.</div>
    <table class="st" style="margin-top:8px">
      <tr><td>Ödenmeyen tutar · akdi faiz (aylık %${fmtN(e.a)})</td><td>${fmtTL(e.out)}</td></tr>
      ${e.short > 0.004 ? `<tr><td>…asgarinin ödenmeyen kısmı: son ödeme gününden sonra gecikme faizi (aylık %${fmtN(e.g)})</td><td>${fmtTL(e.short)}</td></tr>` : ''}
      <tr><td>Süre</td><td>${e.days} gün</td></tr>
      <tr><td>+ vergiler (%30)</td><td></td></tr>
      <tr><td><b>Tahmini faiz</b></td><td class="red"><b>${fmtTL(e.amt)}</b></td></tr></table>
    <div class="mute" style="margin-top:6px">${c.rate > 0 ? 'Kartta girdiğin oranla' : `Merkez Bankası üst sınırıyla (${e.tablo} oranları; bankaların çoğu bunu uygular)`} hesaplandı; asgari tutar ${c.limit ? 'kart limitine göre' : 'kart limiti girilmediği için'} %${asgOran(c) * 100} varsayıldı${c.limit ? '' : ' (limit 100 bin ₺ üstüyse %30–40; kart ayarlarından limiti gir)'}. Ekstrende yazan faiz farklıysa tutarı düzelt.</div>
    <div class="lbl">Faiz + vergi ₺</div><input class="fld" id="fa" inputmode="decimal" value="${fmtN(e.amt)}">
    <button class="btn" id="fok">Faizi ${ymLabel(nx)} ekstresine ekle</button>
    <button class="btn sec" id="fpaid">Aslında ödemiştim, kaydetmeyi unuttum</button>
    <button class="btn sec" id="fno">Faiz yok / başka yerde girdim</button>`, box => {
    $('#fok', box).onclick = () => { const v = r2(parseAmount($('#fa', box).value)); if (!(v > 0)) { toast('Tutar gir', true); return; }
      S.tx.push({ id: uid(), kind: 'gider', amount: v, date, cat: faizCat().id, pay: c.id, inst: 1, note: `${c.name} faizi (${ymShort(src)} devri)`, cfz: src });
      save(); closeSheet(); toast(`Faiz ${ymLabel(stmtFor(c, date))} ekstresine eklendi`); go(TAB); };
    $('#fpaid', box).onclick = () => paySheet(c, src, e.out, dueDate(c, src));
    $('#fno', box).onclick = () => { setPer(c, src, { fz: true }); save(); closeSheet(); go(TAB); };
  });
}
function stmtTotal(c, ym) { return r2(idx().tot[c.id + '|' + ym] || 0); }
function payAmt(c, ym) { return r2(idx().pay[c.id + '|' + ym] || 0); }
function payRaw(c, ym) { return r2(idx().payRaw[c.id + '|' + ym] || 0); }
function stmtRemain(c, ym) { const p = c.per && c.per[ym]; if (p && p.paid === true) return 0; return Math.max(0, r2(stmtTotal(c, ym) - payAmt(c, ym) - dvOut(c, ym))); }
function isPaid(c, ym) {
  const p = c.per && c.per[ym];
  if (p && typeof p.paid === 'boolean') return p.paid;
  return stmtRemain(c, ym) < 0.01;
}
function stmtState(c, ym) {
  const o = openStmt(c);
  if (yapAmt(c, ym) > 0.004 && stmtRemain(c, ym) < 0.01 && !dvOut(c, ym)) return ['paid', 'Yapılandırıldı'];
  if (dvOut(c, ym) && yapDone(c, ym)) return ['paid', 'Devretti · yapılandırıldı'];
  if (ym === o) return ['open', 'Açık'];
  if (ym > o) return ['', 'Gelecek'];
  if (dvOut(c, ym)) return asgMissed(c, ym) ? ['due', 'Asgari ödenmedi · devretti'] : ['dv', 'Devretti'];
  if (isPaid(c, ym)) return ['paid', 'Ödendi'];
  const pa = payAmt(c, ym);
  if (sonGun(c, ym) < today()) return ['due', pa ? 'Kısmi · gecikti' : 'Gecikti'];
  return ['due', pa ? 'Kısmi ödendi' : 'Ödenecek'];
}
function setPer(c, ym, patch) { c.per = c.per || {}; c.per[ym] = Object.assign({}, c.per[ym], patch); }
// Kart hareketlerini taksitlere açar: [{tx, c, stmt, i, n, amt}]
function cardItems() {
  if (MEMO) return MEMO;
  const out = [];
  for (const t of S.tx) {
    const c = t.kind === 'gider' ? card(t.pay) : t.kind === 'transfer' && t.from ? card(t.from) : null; if (!c) continue;
    const n = Math.max(1, t.inst || 1), s0 = stmtFor(c, t.date);
    const cents = Math.round(t.amount * 100), pc = Math.floor(cents / n), per = pc / 100, first = (cents - pc * (n - 1)) / 100;
    for (let i = 0; i < n; i++) { const st = addM(s0, i); out.push({ tx: t, c, stmt: st, due: ymOf(dueDate(c, st)), i: i + 1, n, amt: i === 0 ? first : per, pre: !!(t.paidBefore && dueDate(c, st) < t.paidBefore) }); }
  }
  return (MEMO = out);
}
// Bir kartın açık (henüz kesilmemiş) ekstresi
function openStmt(c) { return stmtFor(c, today()); }

/* ---------- düzenli ödemeler: açılışta bu aya kadar olanları üretir ---------- */
/* ---------- Krediler ----------
   Kredi: aylık taksit, kalan taksit sayısı (count) ve ilk kalan taksitin tarihi (next). k. taksit = next'in ayından k ay sonra, ödeme gününde.
   Günü gelen taksit kendiliğinden gider olarak kaydedilir (loan alanıyla bağlı); kalan = count − kaydedilen. */
const loan = id => (S.loans || []).find(l => l.id === id);
const keepDay = (nx, old) => { const d = +nx.slice(8); return old > d && d === dim(ymOf(nx)) ? old : d; };
function loanDate(l, k) { return ymd(addM(ymOf(l.next), k), l.day || +l.next.slice(8)); }
var LP = null;
function loanPaidCount(l) { if (!LP || LP.n !== S.tx.length) { LP = { n: S.tx.length, c: {} }; for (const t of S.tx) if (t.loan) LP.c[t.loan] = (LP.c[t.loan] || 0) + 1; } return LP.c[l.id] || 0; }
function loanSched(l) { // kalan (henüz kaydedilmemiş) taksitler
  if (l.closed) return [];
  const done = loanPaidCount(l), out = [];
  for (let k = done; k < l.count; k++) out.push({ k, date: loanDate(l, k), amt: l.amount });
  return out;
}
function runLoans() {
  let made = 0; const T = today();
  for (const l of S.loans || []) {
    if (l.closed) continue;
    let k = loanPaidCount(l);
    while (k < l.count && loanDate(l, k) <= T) {
      S.tx.push({ id: uid(), kind: 'gider', amount: l.amount, date: loanDate(l, k), cat: kredCat().id, pay: acct(l.pay) || card(l.pay) ? l.pay : 'nakit', inst: 1, note: `${l.name} taksit ${l.paid0 + k + 1}/${l.paid0 + l.count}`, loan: l.id });
      k++; made++;
    }
  }
  if (made) save();
  return made;
}
const devirCat = () => { let c = S.cats.find(x => x.sys === 'devir'); if (!c) { c = { id: uid(), name: 'Devreden borç', kind: 'gider', limit: 0, sys: 'devir' }; S.cats.push(c); } return c; };
const isDevir = id => { const c = id && cat(id); return !!(c && c.sys === 'devir'); };
const kredCat = () => { let c = S.cats.find(x => x.sys === 'kredi') || S.cats.find(x => x.kind === 'gider' && x.name === 'Kredi'); if (!c) { c = { id: uid(), name: 'Kredi', kind: 'gider', limit: 0 }; S.cats.push(c); } if (!c.sys) c.sys = 'kredi'; return c; };
// Kalan anapara: oran biliniyorsa taksitlerin bugünkü değeri (erken kapama tutarına yakın), yoksa taksit toplamı
// Kredi faizine eklenen vergi: tüketici kredisi KKDF %15 + BSMV %15; konut kredisinde KKDF yok, BSMV yalnız kredi alınırken üzerine kayıtlı evi olana
const loanTax = l => l.tur === 'konut' ? 1 : l.tur === 'konut2' ? 1.15 : 1.3;
function loanPrin(l) { const sc = loanSched(l); if (!sc.length) return 0; if (!(l.rate > 0)) return loanRemain(l); const re = l.rate * loanTax(l) / 100; return r2(l.amount * (1 - Math.pow(1 + re, -sc.length)) / re); }
function loanRemain(l) { return r2(loanSched(l).reduce((a, x) => a + x.amt, 0)); }
function runRecurring() {
  const cur = ymOf(today()); let made = 0, fixed = false;
  for (const r of S.recur) {
    if (!r.active) continue;
    if (r.pay !== 'nakit' && card(r.pay) && card(r.pay).closed) { r.pay = 'nakit'; fixed = true; }
    let ym = r.last ? addM(r.last, 1) : r.start;
    while (ym <= cur) {
      const date = ymd(ym, r.day);
      if (S.tx.some(t => t.recur === r.id && ymOf(t.date) === ym)) { r.last = ym; ym = addM(ym, 1); fixed = true; continue; }
      if (ym < cur || date <= today()) {
        S.tx.push({ id: uid(), kind: r.kind, amount: r.amount, date, cat: r.cat, pay: r.pay, inst: 1, note: r.name, recur: r.id });
        r.last = ym; made++;
      } else break;
      ym = addM(ym, 1);
    }
  }
  if (made || fixed) save();
  return made;
}

/* ---------- ay hesapları ---------- */
// Ay M'de cepten çıkan: nakit giderler (tarihe göre) + son ödemesi M'de olan kart ekstreleri
function monthCalc(M) {
  const items = cardItems();
  const gelir = S.tx.filter(t => t.kind === 'gelir' && ymOf(t.date) === M).reduce((a, t) => a + t.amount, 0);
  const nakitTx = S.tx.filter(t => t.kind === 'gider' && !card(t.pay) && ymOf(t.date) === M);
  const nakit = nakitTx.reduce((a, t) => a + t.amount, 0);
  idx();
  const kartIt = items.filter(x => x.due === M);
  const kart = kartIt.filter(x => !x.pre).reduce((a, x) => a + x.amt, 0);
  const kartTaksit = kartIt.filter(x => x.n > 1 && !x.pre).reduce((a, x) => a + x.amt, 0);
  const byCat = {};
  nakitTx.forEach(t => byCat[t.cat || ''] = (byCat[t.cat || ''] || 0) + t.amount);
  kartIt.filter(x => x.tx.kind === 'gider').forEach(x => byCat[x.tx.cat || ''] = (byCat[x.tx.cat || ''] || 0) + x.amt);
  const fc = S.cats.find(x => x.sys === 'faiz') || S.cats.find(x => x.name === 'Faiz' && x.kind === 'gider');
  const faiz = fc ? S.tx.filter(t => t.kind === 'gider' && t.cat === fc.id && ymOf(t.date) === M).reduce((a, t) => a + t.amount, 0) : 0;
  // Nakit akışı: kart ödemesi yapıldığı ay cepten çıkar. Henüz ödenmemiş (son ödemesi bu ay ya da geçmiş) ekstreler ayrıca "bekleyen".
  const odenen = S.tx.filter(t => t.kind === 'odeme' && ymOf(t.date) === M).reduce((a, t) => a + t.amount, 0);
  let bekleyen = 0;
  if (M >= ymOf(today())) for (const c of S.cards) {
    for (const ym of cardStmts(c)) { const dm = ymOf(dueDate(c, ym)); if (dm <= M && (dm === M || M === ymOf(today()))) bekleyen += stmtRemain(c, ym); }
  }
  bekleyen = r2(bekleyen);
  const gider = nakit + odenen;
  const birikim = S.tx.filter(t => t.kind === 'birikim' && ymOf(t.date) === M).reduce((a, t) => a + t.amount, 0);
  // Bu ay henüz işlenmemiş kredi taksitleri ve düzenli gider/gelirler (yalnız bu ay ve sonrası için)
  let bkKredi = 0, bkDuz = 0, upGelir = 0;
  const T = today();
  if (M >= ymOf(T)) {
    for (const l of S.loans || []) { const lc = card(l.pay); bkKredi += loanSched(l).filter(x => (lc ? ymOf(dueDate(lc, stmtFor(lc, x.date))) : ymOf(x.date)) === M).reduce((a, x) => a + x.amt, 0); }
    for (const r of S.recur) {
      if (!r.active || (r.last && r.last >= M) || (r.start && r.start > M)) continue;
      if (S.tx.some(t => t.recur === r.id && ymOf(t.date) === M)) continue;
      const rc = card(r.pay);
      if (rc) { if (r.kind === 'gider' && ymOf(dueDate(rc, stmtFor(rc, ymd(M, r.day)))) <= M) bkDuz += r.amount; continue; }
      if (r.kind === 'gelir') upGelir += r.amount; else bkDuz += r.amount;
    }
  }
  let bkFaiz = 0;
  if (M === ymOf(T)) for (const a of S.accts || []) {
    if (postedInterest(a, M)) continue;
    const bal = acctBal(a, T), rest = dim(M) - +T.slice(8);
    bkFaiz += acctInterest(a, M) + (bal < 0 ? -bal * (a.rate || 0) / 100 / 30 * 1.3 * rest : 0);
  }
  bkKredi = r2(bkKredi); bkDuz = r2(bkDuz); upGelir = r2(upGelir); bkFaiz = r2(bkFaiz);
  // Karttan çekilen nakit avans: gelir değil ama ele geçen para. Borcu kart ödemesiyle çıkarken iki kez düşülmesin diye kalana girer.
  const avans = r2(S.tx.filter(t => t.kind === 'transfer' && t.from && card(t.from) && ymOf(t.date) === M).reduce((a, t) => a + t.amount, 0));
  const avansSonra = avans ? r2(items.filter(x => x.tx.kind === 'transfer' && ymOf(x.tx.date) === M && x.due > M).reduce((a, x) => a + x.amt, 0)) : 0;
  const kalan = gelir + avans - gider - birikim;
  return { avans, avansSonra, gelir, nakit, kart, kartTaksit, odenen, bekleyen, bkKredi, bkDuz, upGelir, gider, birikim, oran: gelir > 0 ? birikim / gelir : 0, kalan, bkFaiz, kalanSonra: kalan - bekleyen - bkKredi - bkDuz + upGelir, byCat, kartIt, faiz };
}
// Ödenmemiş tüm kart borcu
function debtCalc() {
  let total = 0, taksit = 0;
  for (const c of S.cards) for (const ym of cardStmts(c)) {
    const rem = stmtRemain(c, ym); if (rem < 0.01) continue;
    const ya = Math.max(0, yapAmt(c, ym)), tot = stmtTotal(c, ym) - ya, ts = Math.max(0, (idx().ts[c.id + '|' + ym] || 0) - ya);
    total += rem; taksit += tot > 0.004 ? Math.min(rem, ts * rem / tot) : 0;
  }
  return { total: r2(total), taksit: r2(taksit) };
}
function cardDebt(c) { return r2(cardStmts(c).reduce((a, ym) => a + stmtRemain(c, ym), 0)); }
// Kategori limit kontrolü (bu ayın cepten çıkan hesabına göre)
function limUsed(catId, M) {
  let u = 0; for (const t of S.tx) if (t.kind === 'gider' && t.cat === catId && !card(t.pay) && ymOf(t.date) === M) u += t.amount;
  for (const x of cardItems()) if (x.tx.kind === 'gider' && x.tx.cat === catId && addM(ymOf(x.tx.date), x.i - 1) === M) u += x.amt;
  return r2(u);
}
function limitCheck(catId, M) {
  const c = cat(catId); if (!c || !c.limit) return null;
  const used = limUsed(catId, M);
  return { used, limit: c.limit, pct: used / c.limit };
}

/* ---------- arayüz altyapısı ---------- */
let TAB = 'ozet', MONTH = ymOf(today()), EDIT = null;
let form = { kind: 'gider', cat: null, pay: 'nakit', inst: 1, date: today(), note: '', amount: '' };

function toast(msg, warn, undo) {
  if (save.fail && !warn) return;
  const t = $('#toast'); t.textContent = msg; t.className = (warn ? 'warn' : '') + ($('#sheet').hidden ? '' : ' top'); t.hidden = false;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Geri al'; b.className = 'undo'; b.onclick = () => { t.hidden = true; undo(); }; t.appendChild(b); }
  clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, undo ? 6000 : warn ? 4200 : 2400);
}
function openSheet(html, bind) {
  const tt = $('#toast'); if (tt && !tt.hidden) tt.classList.add('top');
  $('#sheetBox').innerHTML = html; $('#sheet').hidden = false; $('#sheetBox').scrollTop = 0; document.body.style.overflow = 'hidden'; bind && bind($('#sheetBox'));
}
function closeSheet() { const was = !$('#sheet').hidden; $('#sheet').hidden = true; $('#sheetBox').innerHTML = ''; document.body.style.overflow = ''; if (was && TAB === 'ekle' && typeof vEkle === 'function') vEkle(); }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

let EDIT_FROM = null;
function go(tab) {
  if (tab !== 'ekle' && EDIT) { resetForm(); }
  TAB = tab;
  const navTab = ['islemler', 'duzenli', 'kategoriler', 'yedek', 'ayarlar', 'neolur'].includes(tab) ? 'diger' : tab;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === navTab));
  $('#monthnav').hidden = !(tab === 'ozet' || tab === 'islemler');
  $('#mLabel').textContent = ymLabel(MONTH);
  $('#title').hidden = !$('#monthnav').hidden && (S.zoom || 1) >= 1.25;
  ({ krediler: vKrediler, ayarlar: vAyarlar, ekle: vEkle, ozet: vOzet, kartlar: vKartlar, birikim: vBirikim, diger: vDiger, islemler: vIslemler, duzenli: vDuzenli, kategoriler: vKategoriler, yedek: vYedek, neolur: vNeOlur })[tab]();
  window.scrollTo(0, 0);
}
$$('#tabs button').forEach(b => b.onclick = () => { if (b.dataset.tab === 'ekle' && !EDIT) resetForm(); go(b.dataset.tab); });
$('#mPrev').onclick = () => { MONTH = addM(MONTH, -1); go(TAB); };
$('#mNext').onclick = () => { MONTH = addM(MONTH, 1); go(TAB); };

/* ---------- EKLE ---------- */
function resetForm() {
  EDIT = null; delete form._pb; delete form._ab;
  form = { kind: 'gider', cat: null, pay: form.pay && (form.pay === 'nakit' || card(form.pay)) ? form.pay : 'nakit', inst: 1, date: today(), note: '', amount: '', atype: 'TL', qty: '' };
}
function vEkle() {
  if (EDIT && !S.tx.some(t => t.id === EDIT)) resetForm();
  const cats = S.cats.filter(c => c.kind === form.kind && (c.sys !== 'devir' || c.id === form.cat));
  if (form.cat && !cats.find(c => c.id === form.cat)) form.cat = null;
  if (form.kind === 'gelir' && !form.cat && cats[0]) form.cat = cats[0].id;
  if (form.pay !== 'nakit' && !card(form.pay) && !acct(form.pay)) form.pay = 'nakit';
  if (!card(form.pay)) form.inst = 1;
  if (form.kind === 'birikim' && card(form.pay)) form.pay = 'nakit';
  form.atype = form.atype || 'TL';
  const isCard = form.kind === 'gider' && !!card(form.pay);
  const pending = S.tx.filter(t => t.kind === 'gider' && !t.cat).length;
  const accts = S.accts || [];
  $('#view').innerHTML = `
  ${backupDue() ? `<div class="hint" id="bk" style="margin:0 0 12px">Telefonun bozulursa kayıtların kaybolmasın: ${S.lastBackup ? 'son yedek ' + Math.floor((Date.now() - S.lastBackup) / 864e5) + ' gün önce' : 'henüz yedek almadın'} · <b>Şimdi yedekle ›</b></div>` : ''}
  ${EDIT ? `<div class="hint warn" style="margin:0 0 12px;display:flex;justify-content:space-between;align-items:center"><span>✎ Bu kaydı düzeltiyorsun</span><button class="link" id="edX">Vazgeç</button></div>` : ''}
  ${EDIT ? '' : staleHint()}
  ${pending ? `<div class="hint warn" id="pend" style="margin:0 0 12px">${pending} harcama kategori bekliyor · <b>Şimdi belirle ›</b></div>` : ''}
  <div class="box">
    <div class="seg" ${EDIT && (S.tx.find(t => t.id === EDIT) || {}).loan ? 'style="display:none"' : ''}><button class="gider ${form.kind === 'gider' ? 'on' : ''}" data-k="gider">Gider</button><button class="gelir ${form.kind === 'gelir' ? 'on' : ''}" data-k="gelir">Gelir</button><button class="birikim ${form.kind === 'birikim' ? 'on' : ''}" data-k="birikim">Birikim</button></div>
    <input id="amt" class="amount" inputmode="decimal" placeholder="${form.kind === 'birikim' ? 'Kaça aldın? ₺' : '₺0'}" value="${esc(form.amount)}" autocomplete="off">
    ${form.kind === 'birikim' ? `
    <div class="mute" style="margin-bottom:6px">Bu ay yeni aldığın altın/döviz ya da kenara koyduğun para için. Elindeki eski birikimi <b>Birikim</b> sekmesinden ekle (bu ayın kalanını etkilemez).</div>
    <div class="lbl">Neye</div>
    <div class="chips" id="atypes">${AK().map(k => `<button class="chip ${form.atype === k ? 'on' : ''}" data-k="${k}">${k === 'TL' ? 'TL birikim' : ASSETS[k].ad}</button>`).join('')}</div>
    ${form.atype !== 'TL' ? `<div class="lbl">Miktar (${ASSETS[form.atype].birim})</div><input id="aqty" class="fld" inputmode="decimal" placeholder="ör. ${form.atype === 'USD' || form.atype === 'EUR' ? '500' : form.atype === 'GRA' || form.atype === 'YIA' ? '2,5' : '1'}" value="${esc(form.qty)}">` : ''}
    <div class="lbl">Para nereden çıktı</div>
    <div class="chips" id="pays"><button class="chip ${form.pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Banka</button>${accts.map(a => `<button class="chip ${a.id === form.pay ? 'on' : ''}" data-id="${a.id}">${esc(a.name)}</button>`).join('')}</div>` : `
    <div class="lbl">Kategori</div>
    <div class="chips" id="cats">${form.kind === 'gider' ? `<button class="chip ${!form.cat ? 'on' : ''}" data-id="">Sonra belirle</button>` : ''}${cats.map(c => `<button class="chip ${c.id === form.cat ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('')}<button class="chip add" id="addCat">＋ Yeni</button></div>`}
    ${form.kind === 'birikim' ? '' : form.kind === 'gider' ? `
    <div class="lbl">Ödeme</div>
    <div class="chips" id="pays"><button class="chip ${form.pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Banka kartı</button>${liveCards(form.pay).map(c => `<button class="chip ${c.id === form.pay ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('')}${accts.map(a => `<button class="chip ${a.id === form.pay ? 'on' : ''}" data-id="${a.id}">${esc(a.name)}</button>`).join('')}${S.cards.length ? '<button class="chip add" id="addCard">＋ Kart</button>' : ''}</div>${S.cards.length ? '' : '<button class="link" id="addCard" style="font-size:13px">Kredi kartıyla mı, taksitli mi? Kart ekle ›</button>'}<div id="bestc"></div>
    ${form.kind === 'gider' && S.cards.length ? `<div class="lbl">Taksit${isCard ? '' : ' <span style="text-transform:none;font-weight:400">— taksit seçince kart sorulur</span>'}</div>
    <div class="chips" id="insts">${[1, 2, 3, 4, 5, 6, 9, 12].map(n => `<button class="chip ${form.inst === n ? 'on' : ''}" data-n="${n}">${n === 1 ? 'Tek çekim' : n}</button>`).join('')}<input id="instX" class="fld" style="width:80px" inputmode="numeric" placeholder="ör. 18" value="${[1, 2, 3, 4, 5, 6, 9, 12].includes(form.inst) ? '' : form.inst}"></div>` : ''}` : accts.length ? `
    <div class="lbl">Nereye</div>
    <div class="chips" id="pays"><button class="chip ${form.pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Diğer</button>${accts.map(a => `<button class="chip ${a.id === form.pay ? 'on' : ''}" data-id="${a.id}">${esc(a.name)}</button>`).join('')}</div>` : ''}
    <div class="grid2" style="margin-top:14px">
      <div><div class="lbl" style="margin-top:0">Tarih</div><input id="date" type="date" min="2000-01-01" max="2099-12-31" class="fld" value="${form.date}"></div>
      <div><div class="lbl" style="margin-top:0">Not</div><input id="note" class="fld" maxlength="120" placeholder="İsteğe bağlı" value="${esc(form.note)}"></div>
    </div>
    <div id="prev"></div>
    <button class="btn" id="saveTx">${EDIT ? 'Güncelle' : 'Kaydet'}</button>
    ${EDIT ? `<div class="grid2"><button class="btn sec" id="cancelEd">Vazgeç</button><button class="btn danger" id="delTx">Sil</button></div>` : ''}
  </div>
  <div class="box"><h3>Son eklediklerin</h3><div class="list">${recentList(10)}</div><button class="link" id="allTx" style="margin-top:6px">Tüm kayıtlar ›</button></div>
  `;

  const amt = $('#amt');
  amt.oninput = () => { form.amount = amt.value; preview(); };
  if (EDIT) amt.onfocus = () => setTimeout(() => amt.select(), 0);
  if ($('#edX')) $('#edX').onclick = () => { resetForm(); vEkle(); };
  $$('.seg button').forEach(b => b.onclick = () => { form.kind = b.dataset.k; form.cat = null; vEkle(); });
  $$('#cats .chip[data-id]').forEach(b => b.onclick = () => { form.cat = b.dataset.id || null; vEkle(); });
  bindStale();
  if ($('#pend')) $('#pend').onclick = pendingSheet;
  if ($('#bk')) $('#bk').onclick = exportData;
  $$('#atypes .chip').forEach(b => b.onclick = () => { form.atype = b.dataset.k; vEkle(); });
  if ($('#aqty')) $('#aqty').oninput = e => { form.qty = e.target.value; preview(); };
  if ($('#addCat')) $('#addCat').onclick = () => catSheet(null, form.kind, id => { form.cat = id; vEkle(); });
  if ($('#pays')) {
    $$('#pays .chip[data-id]').forEach(b => b.onclick = () => { form.pay = b.dataset.id; if (!card(form.pay)) form.inst = 1; vEkle(); });
    if ($('#addCard')) $('#addCard').onclick = () => cardSheet(null, id => { form.pay = id; vEkle(); });
  }
  if ($('#insts')) {
    $$('#insts .chip').forEach(b => b.onclick = () => setInst(+b.dataset.n));
    $('#instX').onchange = e => { const n = parseInt(e.target.value); if (n > 0 && n <= 48) setInst(n); else { e.target.value = ''; setInst(1); } };
  }
  $('#date').onchange = e => { if (validDate(e.target.value)) form.date = e.target.value; else { e.target.value = form.date; toast('Geçerli bir tarih seç', true); } preview(); };
  $('#note').oninput = e => form.note = e.target.value;
  $('#saveTx').onclick = saveTx;
  if ($('#allTx')) $('#allTx').onclick = () => { MONTH = ymOf(today()); go('islemler'); };
  if (EDIT) {
    $('#cancelEd').onclick = () => { if (EDIT_FROM) { const back = EDIT_FROM; EDIT_FROM = null; resetForm(); go(back); return; } resetForm(); vEkle(); };
    $('#delTx').onclick = () => { const lt = S.tx.find(t => t.id === EDIT); if (lt && lt.loan) { if (loan(lt.loan) && window.confirm('Bu kayıt kredi planından otomatik işlendi; tek başına silinirse hemen yeniden oluşur.\nYanlış işlenen taksitleri silmek için krediyi düzenle: “Şimdiye kadar ödenen taksit” sayısını düzeltince fazla taksitler silinir.\n\nKrediyi düzenleme ekranı açılsın mı?')) { const lid = lt.loan; EDIT_FROM = null; resetForm(); go('krediler'); loanSheet(lid); } return; } if (confirmDel()) { const snapTx = S.tx.find(t => t.id === EDIT), snapAs = S.assets.filter(a => a.txId === EDIT); S.assets = S.assets.filter(a => a.txId !== EDIT); S.tx = S.tx.filter(t => t.id !== EDIT); save(); toast('Silindi', false, () => { S.tx.push(snapTx); S.assets.push(...snapAs); save(); go(TAB); }); if (EDIT_FROM) { const back = EDIT_FROM; EDIT_FROM = null; resetForm(); go(back); return; } resetForm(); vEkle(); } };
  }
  bindRecent();
  preview();
}
function setInst(n) {
  form.inst = n;
  if (n > 1 && !card(form.pay)) {
    if (liveCards().length === 1) { form.pay = liveCards()[0].id; toast(`Taksit ${liveCards()[0].name} kartına yazıldı`); }
    else if (!liveCards().length) { form.inst = 1; cardSheet(null, id => { if (id) { form.pay = id; form.inst = n; } vEkle(); }); toast('Taksit için önce kartını ekle'); return; }
    else { form.inst = 1; openSheet(`<h2>${n} taksit · hangi kartla?</h2><div class="chips">${liveCards().map(c => `<button class="chip" data-k="${c.id}">${esc(c.name)}</button>`).join('')}</div><button class="btn sec" id="kv">Vazgeç</button>`, box => { $$('[data-k]', box).forEach(b => b.onclick = () => { form.pay = b.dataset.k; form.inst = n; closeSheet(); }); $('#kv', box).onclick = closeSheet; }); return; }
  }
  if (n === 1 && !card(form.pay)) form.inst = 1;
  vEkle();
}
function confirmDel() { return window.confirm('Bu kaydı silmek istediğine emin misin?'); }
function bestCards(date) {
  const T = today();
  const late = c => { const o = openStmt(c); for (let k = 1; k <= 12; k++) { const ym = addM(o, -k); if (sonGun(c, ym) < T && (stmtRemain(c, ym) > 0.01 || (k <= 2 && asgMissed(c, ym)))) return true; } return cardStmts(c).some(y => dvIn(c, y) - Math.max(0, yapAmt(c, y)) > 0.5 && stmtRemain(c, y) > 0.5); };
  return liveCards().filter(c => !late(c)).map(c => { const st = stmtFor(c, date), due = dueDate(c, st); return { c, due, days: Math.round((new Date(due) - new Date(date)) / 864e5) }; }).sort((a, b) => b.days - a.days);
}
function cardHint() {
  const el = $('#bestc'); if (!el) return;
  if (form.kind !== 'gider' || S.cards.length < 2 || form.date < today()) { el.innerHTML = ''; return; }
  const b = bestCards(form.date); if (!b.length) { el.innerHTML = ''; return; }
  const cur = card(form.pay) && b.find(x => x.c.id === form.pay);
  const top = cur && cur.days >= b[0].days ? cur : b[0];
  el.innerHTML = `<div class="hint" style="margin-top:10px">💡 En geç ödeme: <b>${esc(top.c.name)}</b> · son ödeme ${dLabel(top.due)} (${top.days} gün)${cur && cur.c !== top.c ? `<br><span class="mute">Seçili ${esc(cur.c.name)}: ${cur.days} gün</span>` : ''}${!cur || cur.c !== top.c ? ` · <button class="link" id="useBest">${esc(top.c.name)} seç</button>` : ' ✓'}</div>`;
  if ($('#useBest')) $('#useBest').onclick = () => { form.pay = top.c.id; vEkle(); };
}
function instSim(c, a, n, date) {
  const s0 = stmtFor(c, date), cents = Math.round(a * 100), pc = Math.floor(cents / n);
  const add = {}; for (let i = 0; i < n; i++) { const ym = ymOf(dueDate(c, addM(s0, i))); add[ym] = (add[ym] || 0) + (i === 0 ? (cents - pc * (n - 1)) : pc) / 100; }
  idx(); const items = cardItems(), all = Object.keys(add).sort().filter(ym => ym >= ymOf(today())), months = all.slice(0, 12);
  const rows = months.map(ym => { const cur = items.filter(x => x.due === ym && !(EDIT && x.tx.id === EDIT)).reduce((t, x) => t + x.amt, 0); return { ym, cur, add: add[ym], tot: cur + add[ym] }; });
  const mx = Math.max(...rows.map(r => r.tot), 1);
  return `<div class="hint" style="background:#f4f6f9;border-color:#d9dee6;color:#111827"><b>Taksit simülasyonu</b> · tüm kartların aylık ödemesi<table class="st" style="margin-top:6px">${rows.map(r => `<tr><td style="width:62px;white-space:nowrap">${ymShort(r.ym)} ${r.ym.slice(2, 4)}</td><td style="text-align:left;padding:0 8px;width:100%"><div class="bar" style="margin:0"><i style="width:${r.cur / mx * 100}%;background:#7b8799;float:left"></i><i style="width:${r.add / mx * 100}%;background:#0b6e4f;float:left"></i></div></td><td>${fmtTL0(r.tot)}</td></tr>`).join('')}</table>${all.length > 12 ? `<div class="mute">+${all.length - 12} ay daha (toplam ${n} taksit)</div>` : ''}<div class="legend"><span><i style="background:#7b8799"></i>Mevcut</span><span><i style="background:#0b6e4f"></i>Bu alışveriş</span></div></div>`;
}
function preview() {
  cardHint();
  const el = $('#prev'); if (!el) return;
  const a = parseAmount(form.amount);
  if (form.kind === 'birikim') {
    const q = parseQty(form.qty, form.atype), pr = priceOf(form.atype, 'buy'), ac = acct(form.pay);
    let h = qtyNote(form.qty, form.atype);
    if (form.atype !== 'TL' && q > 0 && a > 0) h += `<br>Birim maliyet: ${fmtTL(a / q)} / ${ASSETS[form.atype].birim}${pr ? ` · bugünkü alış ${fmtTL(pr)}` : ''}`;
    if (ac && a > 0) { const bal = acctBal(ac, today()); h += `${h ? '<br>' : ''}${esc(ac.name)} bakiyesi: ${fmtTL(bal)} → <b>${fmtTL(bal - a)}</b>${abNote(ac)}`; }
    el.innerHTML = `<div class="hint">Birikim gider sayılmaz; kalandan düşer ve Birikim sekmesine eklenir.${h ? '<br>' + h : ''}</div>`;
    return;
  }
  const ac = acct(form.pay);
  if (ac) {
    const bal = acctBal(ac, today()), after = form.kind === 'gider' ? bal - (a || 0) : bal + (a || 0);
    el.innerHTML = `<div class="hint ${after < 0 ? 'warn' : ''}">${esc(ac.name)} bakiyesi: ${fmtTL(bal)}${a > 0 ? ` → <b>${fmtTL(after)}</b>` : ''}${after < 0 ? `<br>Eksi bakiyeye aylık %${fmtN(ac.rate)} faiz işler (≈ günde ${fmtTL(-after * ac.rate / 100 / 30 * 1.3)})` : ''}${ac.limit && after < -ac.limit ? '<br><b>Esnek hesap limiti aşılıyor</b>' : ''}${abNote(ac)}</div>` + (form.kind === 'gider' && a > 0 ? limitPreview(form.cat, ymOf(form.date), a) : '');
    return;
  }
  if (form.kind !== 'gider' || form.pay === 'nakit') {
    const lc = form.kind === 'gider' && a > 0 ? limitPreview(form.cat, ymOf(form.date), a) : '';
    el.innerHTML = lc; return;
  }
  const c = card(form.pay); if (!c) { el.innerHTML = ''; return; }
  const s = stmtFor(c, form.date), n = form.inst || 1;
  const due = dueDate(c, s), last = addM(s, n - 1);
  const per = a > 0 ? fmtTL(a / n) : '', o0 = EDIT && S.tx.find(t => t.id === EDIT), avail = c.limit ? r2(c.limit - cardDebt(c) + (idx().credit[c.id] || 0) + (o0 && o0.pay === c.id ? o0.amount : 0)) : null;
  el.innerHTML = (avail != null && a > avail + 0.004 ? `<div class="hint warn">Kart limiti aşılıyor: kullanılabilir ${fmtTL0(Math.max(0, avail))}, harcama ${fmtTL0(a)}. Banka işlemi reddedebilir.</div>` : '') + `<div class="hint"><b>${esc(c.name)}</b> · ${ymLabel(s)} ekstresine düşer<br>Kesim ${dLabel(cutDate(c, s))}, son ödeme <b>${dLabelY(due)}</b>${n > 1 ? `<br>${n} taksit${per ? ` × ${per}` : ''} · son taksit ${ymLabel(last)} ekstresinde` : ''}</div>` + (a > 0 && n > 1 ? instSim(c, a, n, form.date) : '') + (a > 0 ? limitPreview(form.cat, ymOf(form.date), a / n) : '');
}
function abNote(ac) { return ac && ac.openDate && form.date < ac.openDate ? `<br><span class="amb">Tarih, ${esc(ac.name)} bakiyesini girdiğin günden (${dLabel(ac.openDate)}) önce. Kaydederken bakiyede zaten var mı diye soracağım.</span>` : ''; }
function limitPreview(catId, M, add) {
  const c = cat(catId); if (!c || !c.limit) return '';
  let used = limUsed(catId, M);
  if (EDIT) { const o = S.tx.find(t => t.id === EDIT); if (o && o.cat === catId && o.kind === 'gider' && ymOf(o.date) === M) used -= card(o.pay) ? o.amount / (o.inst || 1) : o.amount; }
  const after = used + add, pct = after / c.limit;
  if (pct < 0.8) return '';
  return `<div class="hint warn">${esc(c.name)} limiti (${ymLabel(M)}): ${fmtTL0(after)} / ${fmtTL0(c.limit)} · %${Math.round(pct * 100)}${pct > 1 ? ' — limit aşılıyor' : ''}</div>`;
}
// Bakiye tarihinden önceki kayıt: yazılan bakiye bunu içeriyor mu? cb(true) = bakiyeye de ekle
function abAsk(ac, date, inBal, cb, cancel) {
  openSheet(`<h2>Bakiyede zaten var mı?</h2><div>${esc(ac.name)} bakiyesini <b>${dLabelY(ac.openDate)}</b> tarihiyle girdin. Bu kayıt daha önce: <b>${dLabelY(date)}</b>.</div>
    <div class="mute" style="margin-top:6px">O gün yazdığın bakiye bunu zaten içeriyorsa bakiye değişmez, kayıt ${inBal}. İçermiyorsa bakiyeye de eklenir.</div>
    <button class="btn" id="abY">Evet, bakiyede zaten var</button><button class="btn sec" id="abN">Hayır, bakiyeye de ekle</button><button class="btn sec" id="abC" style="background:none">Vazgeç (kaydetme)</button>`, box => {
    $('#abY', box).onclick = () => cb(false);
    $('#abN', box).onclick = () => cb(true);
    $('#abC', box).onclick = cancel;
  });
}
function saveTx() {
  if (EDIT && !S.tx.find(t => t.id === EDIT)) EDIT = null;
  const o0 = EDIT && S.tx.find(t => t.id === EDIT);
  if (o0 && o0.loan && (form.kind !== 'gider' || card(form.pay))) { toast('Kredi taksitinin türü ve ödeme yeri değiştirilemez; yalnız tutar ve tarih düzeltilebilir', true); return; }
  const a = r2(parseAmount(form.amount));
  if (!(a > 0 && a < 1e12)) { toast('Geçerli bir tutar gir (ör. 1.250,50)', true); $('#amt').focus(); return; }
  let bq = 0;
  if (form.kind === 'birikim') {
    if (form.atype !== 'TL') { bq = parseQty(form.qty, form.atype); if (!(bq > 0)) { toast(qtyErr(form.qty, form.atype), true); return; } }
    else bq = r2(a);
  }
  const rec = { kind: form.kind, amount: r2(a), date: validDate(form.date) ? form.date : today(), cat: form.kind === 'birikim' ? null : (form.cat || null), pay: form.kind !== 'gider' && card(form.pay) ? 'nakit' : form.pay, inst: form.kind === 'gider' && card(form.pay) ? (form.inst || 1) : 1, note: form.note.trim() };
  if (!EDIT && !form._dup) {
    const dup = S.tx.find(t => t.kind === rec.kind && Math.abs(t.amount - rec.amount) < 0.005 && t.date === rec.date && t.pay === rec.pay && (rec.kind !== 'birikim' || t.atype === form.atype));
    if (dup) {
      openSheet(`<h2>Bu kayıt zaten var gibi</h2><div>Aynı gün aynı tutarda bir kayıt var:</div>
        <div class="box" style="margin:8px 0"><b>${fmtTL(dup.amount)}</b> · ${dLabelY(dup.date)} · ${dup.kind === 'birikim' ? 'Birikim' : esc(catName(dup.cat))} · ${esc(payName(dup.pay))}${dup.note ? ' · ' + esc(dup.note) : ''}</div>
        <div class="mute">Aynı harcamayı iki kez girmediysen ekleyebilirsin.</div>
        <button class="btn" id="dpY">Yine de ekle</button><button class="btn sec" id="dpN">Vazgeç (ekleme)</button>`, box => {
        $('#dpY', box).onclick = () => { form._dup = true; closeSheet(); saveTx(); };
        $('#dpN', box).onclick = () => closeSheet();
      });
      return;
    }
  }
  const abAc = acct(rec.pay);
  if (abAc && abAc.openDate && rec.date < abAc.openDate) {
    if (form._ab === undefined && o0 && o0.pay === rec.pay && o0.date < abAc.openDate) form._ab = !!o0.ab;
    if (form._ab === undefined) {
      abAsk(abAc, rec.date, 'yalnız bu ayın hesabına girer', ab => { form._ab = ab; closeSheet(); saveTx(); }, () => { delete form._ab; delete form._dup; closeSheet(); });
      return;
    }
    if (form._ab) rec.ab = true;
  }
  if ((!EDIT || !(S.tx.find(t => t.id === EDIT) || {}).paidBefore) && rec.kind === 'gider' && card(rec.pay)) {
    const c = card(rec.pay), s0 = stmtFor(c, rec.date);
    if (dueDate(c, s0) < today() && !yapDone(c, s0)) {
      if (form._pb === undefined) {
        let k = 0; while (k < rec.inst && dueDate(c, addM(s0, k)) < today()) k++;
        const last = addM(s0, k - 1);
        openSheet((rec.inst > 1 ? `<h2>Geçmiş taksitler</h2><div>Bu alışverişin <b>${k} taksiti</b> son ödeme tarihi geçmiş ekstrelerde kaldı (${ymShort(s0)} ${s0.slice(0, 4)} – ${ymShort(last)} ${last.slice(0, 4)}). Bunları ödedin mi?</div>` : `<h2>Geçmiş ekstre</h2><div>Bu harcama ${ymLabel(s0)} ekstresine düşüyor; o ekstrenin son ödeme tarihi geçti. Ödedin mi?</div><div class="mute" style="margin-top:4px">“Hayır” dersen tutar ödenmemiş borç olarak sonraki ekstreye geçer.</div>`) + `
          <button class="btn" id="pbY">Evet, ödedim</button><button class="btn sec" id="pbN">Hayır, hâlâ borcum var</button><button class="btn sec" id="pbC" style="background:none">Vazgeç (kaydetme)</button>`, box => {
          $('#pbY', box).onclick = () => { form._pb = true; closeSheet(); saveTx(); };
          $('#pbN', box).onclick = () => { form._pb = false; closeSheet(); saveTx(); };
          $('#pbC', box).onclick = () => { delete form._dup; closeSheet(); };
        });
        return;
      }
      if (form._pb) rec.paidBefore = today();
    }
  }
  delete form._pb; delete form._dup; delete form._ab;
  if (rec.kind === 'birikim') Object.assign(rec, { atype: form.atype, qty: bq });
  if (EDIT) { const o = S.tx.find(t => t.id === EDIT); if (o.kind === 'birikim' && rec.kind !== 'birikim') S.assets = S.assets.filter(x => x.txId !== o.id); Object.assign(o, rec); if (rec.ab !== true) delete o.ab; if (o.faiz && (o.cat !== (faizCat() || {}).id || !acct(o.pay))) delete o.faiz; } else S.tx.push(Object.assign({ id: uid() }, rec));
  const savedId = EDIT || S.tx[S.tx.length - 1].id;
  if (rec.kind === 'birikim') {
    let as = S.assets.find(x => x.txId === savedId);
    const arec = { type: rec.atype, qty: rec.qty, cost: rec.amount, date: rec.date, note: rec.note, dir: 'var', kisi: '', txId: savedId };
    if (as) Object.assign(as, arec); else S.assets.push(Object.assign({ id: uid() }, arec));
  }
  save();
  let msg = EDIT ? 'Güncellendi' : rec.kind === 'birikim' ? 'Birikime eklendi' : 'Kaydedildi', warn = false;
  if (rec.kind === 'gider' && rec.cat) {
    const M = ymOf(rec.date);
    const lc = limitCheck(rec.cat, M);
    const ml = M !== ymOf(rec.date) ? ` (${ymLabel(M)} ödemesinde)` : '';
    if (lc && lc.pct > 1.0001) { msg = `${cat(rec.cat).name} limiti${ml} aşıldı: ${fmtTL0(lc.used)} / ${fmtTL0(lc.limit)}`; warn = true; }
    else if (lc && lc.pct >= 0.9999) { msg = `${cat(rec.cat).name} limiti${ml} doldu: ${fmtTL0(lc.used)}`; warn = true; }
    else if (lc && lc.pct >= 0.8) { msg = `${cat(rec.cat).name} limitinin${ml} %${Math.round(lc.pct * 100)}${ek(lc.pct * 100)} doldu`; warn = true; }
  }
  if (!rec.cat && !warn && rec.kind === 'gider') msg += ' · kategori sonra belirlenecek';
  toast(msg, warn);
  if (EDIT && EDIT_FROM) { const back = EDIT_FROM; EDIT_FROM = null; resetForm(); go(back); return; }
  const keep = { kind: form.kind, atype: form.atype };
  keep.pay = form.pay && (form.pay === 'nakit' || card(form.pay) || acct(form.pay)) ? form.pay : 'nakit';
  resetForm(); Object.assign(form, keep, { inst: 1, cat: null });
  vEkle();
}
const ICP = {
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2 2h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 7H6"/>',
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  car: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5 5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>',
  shirt: '<path d="M20.4 6.6 16 3a4 4 0 0 1-8 0L3.6 6.6l1.9 4 2.5-1V21h8V9.6l2.5 1z"/>',
  star: '<path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  bank: '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-7 10 7z"/>',
  pct: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  wallet: '<path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15v14H5a2 2 0 0 1-2-2V5"/><path d="M16 14h.01"/>',
  gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  swap: '<path d="M7 7h13l-4-4M17 17H4l4 4"/>',
  plus: '<circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8"/>',
  tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.8 8.8a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  q: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>'
};
const ICK = [[/kayıtsız/i, 'q'], [/devreden|devir/i, 'card'], [/market|bakkal|gıda|manav|kasap/i, 'cart'], [/yemek|restoran|kafe|kahve|lokanta/i, 'food'], [/ulaşım|benzin|yakıt|akaryakıt|taksi|otopark|araba|araç|otobüs/i, 'car'], [/kira|\bev\b|aidat|mobilya/i, 'home'],
  [/fatura|elektrik|doğalgaz|\bsu\b|internet|telefon/i, 'bolt'], [/abonelik|üyelik/i, 'repeat'], [/sağlık|ilaç|hastane|doktor|eczane/i, 'heart'], [/giyim|kıyafet|ayakkabı/i, 'shirt'], [/eğlence|sinema|oyun|tatil|gezi/i, 'star'],
  [/eğitim|okul|kurs|kitap/i, 'book'], [/kredi|banka/i, 'bank'], [/faiz/i, 'pct'], [/maaş/i, 'wallet'], [/gelir|prim|ikramiye/i, 'plus']];
const svgI = k => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICP[k] || ICP.tag}</svg>`;
function txIcon(t) {
  if (t.kind === 'birikim') return ['bir', 'gem']; if (t.kind === 'odeme') return ['ode', 'card']; if (t.kind === 'transfer') return ['ode', 'swap'];
  if (t.kind === 'gider' && !t.cat) return ['bek', 'q'];
  const n = t.cat ? catName(t.cat) : ''; const m = ICK.find(([r]) => r.test(n)); return [t.kind === 'gelir' ? 'gel' : 'gid', m ? m[1] : t.kind === 'gelir' ? 'plus' : 'tag'];
}
const trName = t => t.from ? card(t.from) ? 'Nakit avans' : 'Hesaplar arası aktarım' : 'Hesaba para yatırma';
const itemName = t => t.kind === 'transfer' ? 'Nakit avans' : catName(t.cat);
function txLine(t) {
  const k = card(t.pay), ac = acct(t.pay);
  const where = t.kind === 'transfer' && t.from ? `${esc(payName(t.from))} → ${esc(payName(t.pay))}${t.inst > 1 ? ` · ${t.inst} taksit` : ''}` : k ? esc(k.name) + (t.inst > 1 ? ` · ${t.inst} taksit` : '') : ac ? esc(ac.name) : t.kind === 'gelir' ? 'Gelir' : 'Nakit';
  const sub = `${dLabel(t.date)}${t.date > today() ? ' · <span style="color:#1d4ed8">ileri tarihli</span>' : ''} · ${where}${t.note ? ' · ' + esc(t.note) : ''}${t.recur ? ' · <span style="color:#1d4ed8">otomatik</span>' : t.loan ? ' · <span style="color:#1d4ed8">otomatik</span>' : ''}`;
  const title = t.kind === 'birikim' ? `Birikim · ${t.atype && t.atype !== 'TL' ? `${fmtQ(t.qty)} ${ASSETS[t.atype].birim} ${ASSETS[t.atype].ad}` : 'TL'}` : t.kind === 'odeme' ? `Kart ödemesi · ${esc(payName(t.card))}` : t.kind === 'transfer' ? trName(t) : t.cat ? esc(catName(t.cat)) : '<span class="amb">Belirsiz</span>';
  const plus = t.kind === 'gelir' || t.kind === 'transfer', neu = t.kind === 'odeme' || t.kind === 'birikim' || (t.kind === 'transfer' && !!t.from);
  const [ic, ik] = txIcon(t);
  return `<div class="it" data-tx="${t.id}"><div class="ico ${ic}">${svgI(ik)}</div><div class="l"><div class="t">${title}</div><div class="s">${sub}</div></div><div class="v ${plus ? 'grn' : ''}" ${neu ? 'style="color:#5b6576"' : ''}>${neu ? '' : plus ? '+' : '−'}${fmtTL(t.amount)}</div></div>`;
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
  const arr = S.tx.filter(t => !t.loan && !t.recur).sort((a, b) => addedAt(b) - addedAt(a) || b.id.localeCompare(a.id)).slice(0, n);
  return arr.length ? arr.map(txLine).join('') : '<div class="empty">Henüz kayıt yok. İlk harcamanı yukarıdan ekle.</div>';
}
function addedAt(t) { const v = parseInt(String(t.id).slice(0, 8), 36); return v > 1.4e12 && v < 4e12 ? v : 0; }
function upcomingTx() {
  const T = today(), lim = ymd(addM(ymOf(T), 1), dim(addM(ymOf(T), 1))), out = [];
  for (const l of S.loans || []) { if (l.closed) continue; for (const x of loanSched(l)) { if (x.date > lim) break; if (x.date > T) out.push({ d: x.date, n: `${l.name} taksit ${l.paid0 + x.k + 1}/${l.paid0 + l.count}`, a: x.amt, w: payName(l.pay || 'nakit') }); } }
  for (const r of S.recur || []) {
    if (!r.active) continue;
    let ym = r.last ? addM(r.last, 1) : r.start;
    for (let i = 0; i < 3 && ym; i++, ym = addM(ym, 1)) { const d = ymd(ym, r.day); if (d > lim) break; if (d > T && !S.tx.some(t => t.recur === r.id && ymOf(t.date) === ym)) out.push({ d, n: r.name, a: r.amount, w: r.kind === 'gelir' ? 'Gelir' : payName(r.pay || 'nakit'), g: r.kind === 'gelir' }); }
  }
  if (!out.length) return '';
  out.sort((a, b) => a.d.localeCompare(b.d));
  return `<div class="box"><h3>Yaklaşan taksitler ve düzenli ödemeler</h3><div class="list">${out.slice(0, 8).map(x => `<div class="it"><div class="l"><div class="t">${esc(x.n)}</div><div class="s">${dLabel(x.d)} · ${esc(x.w)} · <span style="color:#1d4ed8">planlı, günü gelince eklenir</span></div></div><div class="v ${x.g ? 'grn' : ''}" style="opacity:.75">${x.g ? '+' : '−'}${fmtTL(x.a)}</div></div>`).join('')}</div>
    <div class="mute" style="margin-top:6px">Bunlar henüz kayıt değil. Kredileri Krediler sekmesinden, düzenli ödemeleri Diğer › Düzenli ödemeler'den değiştirebilirsin.</div></div>`;
}
function bindRecent() { $$('[data-tx]').forEach(el => el.onclick = () => editTx(el.dataset.tx)); }
// Kart ödemesi kaydını düzelt ya da sil
function payEditSheet(t) {
  const c = card(t.card), A = S.accts || []; let from = t.pay;
  openSheet(`<h2>${esc(c.name)} · ödeme</h2><div class="mute" style="margin:-6px 0 8px">${ymLabel(t.stmt || stmtFor(c, t.date))} ekstresine</div>
    <div class="lbl" style="margin-top:0">Tutar ₺</div><input class="fld" id="ea" inputmode="decimal" value="${fmtN(t.amount)}">
    <div class="lbl">Para nereden çıktı</div><div class="chips" id="ef"></div>
    <div class="lbl">Tarih</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="ed" value="${t.date}">
    <button class="btn" id="es">Kaydet</button><div class="grid2"><button class="btn sec" id="ex2">Vazgeç</button><button class="btn danger" id="edl">Sil</button></div>`, box => {
    const draw = () => { $('#ef', box).innerHTML = [['nakit', 'Nakit / Banka']].concat(A.map(a => [a.id, a.name])).map(([k, n]) => `<button class="chip ${k === from ? 'on' : ''}" data-id="${k}">${esc(n)}</button>`).join(''); $$('#ef .chip', box).forEach(b => b.onclick = () => { from = b.dataset.id; draw(); }); };
    draw();
    $('#ex2', box).onclick = closeSheet;
    $('#es', box).onclick = () => { const v = r2(parseAmount($('#ea', box).value)), d = $('#ed', box).value; if (!(v > 0)) { toast('Tutar gir', true); return; } if (!validDate(d)) { toast('Geçerli bir tarih seç', true); return; }
      Object.assign(t, { amount: v, date: d, pay: from }); save(); settlePays(); closeSheet(); go(TAB); toast('Ödeme güncellendi'); };
    $('#edl', box).onclick = () => { if (!snapOrAsk('ödeme silinmeden önce')) return; S.tx = S.tx.filter(x => x.id !== t.id); save(); closeSheet(); go(TAB); toast('Ödeme silindi', false, () => { if (restoreSnapshot()) go(TAB); }); };
  });
}
function editTx(id, force) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  if (t.kind === 'odeme' && card(t.card)) { payEditSheet(t); return; }
  if (t.kind === 'transfer' || t.kind === 'odeme') { const grp = t.av ? S.tx.filter(x => x.av === t.av) : [t], del = new Set(grp.map(x => x.id)); if (snapshot('kayıt silinmeden önce') && window.confirm((t.kind === 'odeme' ? 'Bu kart ödemesi kaydı silinsin mi?' : t.from ? `${trName(t)} kaydı${grp.length > 1 ? ' ücretiyle birlikte' : ''} silinsin mi?` : 'Bu para yatırma kaydı silinsin mi?') + (t.es ? '\n\nBu kayıt “Durumu eşitle”den geldi; silersen bakiyeler yeniden farklı çıkar.' : ''))) { S.tx = S.tx.filter(x => !del.has(x.id)); save(); go(TAB); } return; }
  if (!force && t.es && t.kind === 'gider' && isKayitsiz(t.cat)) { splitSheet(id); return; }
  EDIT_FROM = TAB === 'islemler' || TAB === 'kartlar' ? TAB : null;
  EDIT = id;
  form = { kind: t.kind, cat: t.cat, pay: t.pay, inst: t.inst || 1, date: t.date, note: t.note || '', amount: fmtN(t.amount), atype: t.atype || 'TL', qty: t.kind === 'birikim' && t.atype !== 'TL' ? qtyFld(t.qty) : '' };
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
    a0 = a1; return `<path d="${d}" fill="${PALETTE[i % PALETTE.length]}" data-tip="${esc(p.name || '')}: ${fmtTL0(p.v)} (%${Math.round(p.v / tot * 100)})"/>`;
  }).join('');
  return `<svg viewBox="0 0 140 140" width="140" height="140">${segs}</svg>`;
}
/* ---------- Harcama dağılımı (dönem seçmeli pasta) ---------- */
let PIE_P = 'ay', PIE_FROM = null, PIE_TO = null;
function pieRange(M) {
  if (PIE_P === '3ay') return [addM(M, -2), M];
  if (PIE_P === 'yil') return [M.slice(0, 4) + '-01', M];
  if (PIE_P === 'ozel' && PIE_FROM && PIE_TO) return PIE_FROM <= PIE_TO ? [PIE_FROM, PIE_TO] : [PIE_TO, PIE_FROM];
  return [M, M];
}
function spendByCat(from, to) {
  const by = {};
  for (const t of S.tx) { if (t.kind !== 'gider' || isDevir(t.cat)) continue; const ym = ymOf(t.date); if (ym < from || ym > to) continue; const k = t.cat || ''; by[k] = (by[k] || 0) + t.amount; }
  return Object.entries(by).map(([id, v]) => ({ id, v, name: catName(id) })).sort((a, b) => b.v - a.v);
}
function pieBox(M) {
  const [from, to] = pieRange(M), parts = spendByCat(from, to), tot = parts.reduce((a, p) => a + p.v, 0);
  const top = parts.slice(0, 8), rest = parts.slice(8).reduce((a, p) => a + p.v, 0);
  if (rest) top.push({ id: '_', v: rest, name: 'Diğerleri' });
  const firstYm = S.tx.length ? S.tx.reduce((a, t) => t.date < a ? t.date : a, '9999').slice(0, 7) : from;
  const f2 = firstYm > from ? firstYm : from;
  const nM = Math.max(1, (+to.slice(0, 4) - +f2.slice(0, 4)) * 12 + (+to.slice(5) - +f2.slice(5)) + 1);
  const lab = from === to ? ymLabel(from) : `${ymShort(from)} ${from.slice(0, 4)} – ${ymShort(to)} ${to.slice(0, 4)}`;
  return `<div class="box"><h3>Harcama dağılımı</h3>
    <div class="chips" id="pieP">${[['ay', 'Bu ay'], ['3ay', 'Son 3 ay'], ['yil', 'Bu yıl'], ['ozel', 'Özel']].map(([k, l]) => `<button class="chip ${PIE_P === k ? 'on' : ''}" data-p="${k}">${l}</button>`).join('')}</div>
    ${PIE_P === 'ozel' ? `<div class="grid2" style="margin-top:8px"><input type="month" class="fld" id="pfF" value="${PIE_FROM || addM(M, -5)}"><input type="month" class="fld" id="pfT" value="${PIE_TO || M}"></div>` : ''}
    <div class="mute" style="margin:8px 0">${lab} · toplam ${fmtTL0(tot)}${nM > 1 ? ` · aylık ort. ${fmtTL0(tot / nM)}` : ''}</div>
    ${top.length ? `<div style="display:flex;justify-content:center">${donut(top)}</div>
    <table class="st" style="margin-top:8px">${top.map((p, i) => `<tr ${p.id !== '_' ? `data-cd="${p.id}"` : ''}><td><i style="display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;background:${PALETTE[i % PALETTE.length]}"></i>${esc(p.name)} <span class="mute">%${Math.round(p.v / tot * 100)}</span></td><td>${fmtTL0(p.v)}${p.id !== '_' ? ' ›' : ''}</td></tr>`).join('')}</table>
    <div class="mute" style="margin-top:6px">Alışveriş tarihine ve tam tutara göre (taksitler bölünmeden). Kategoriye dokununca ayrıntısı açılır.</div>` : '<div class="empty">Bu dönemde gider yok.</div>'}
  </div>`;
}
function bindPie() {
  $$('#pieP .chip').forEach(b => b.onclick = () => { PIE_P = b.dataset.p; vOzet(); });
  if ($('#pfF')) { const upd = () => { PIE_FROM = $('#pfF').value || null; PIE_TO = $('#pfT').value || null; vOzet(); }; $('#pfF').onchange = upd; $('#pfT').onchange = upd; if (!PIE_FROM) { PIE_FROM = $('#pfF').value; PIE_TO = $('#pfT').value; } }
  $$('[data-cd]').forEach(el => el.onclick = () => catDetail(el.dataset.cd));
}
function catDetail(id) {
  const M = MONTH, months = Array.from({ length: 12 }, (_, i) => addM(M, i - 11));
  const txs = S.tx.filter(t => t.kind === 'gider' && (t.cat || '') === id);
  const vals = months.map(ym => txs.filter(t => ymOf(t.date) === ym).reduce((a, t) => a + t.amount, 0));
  const mx = Math.max(1, ...vals), firstI = vals.findIndex(v => v > 0), avg = firstI >= 0 ? vals.slice(firstI).reduce((a, v) => a + v, 0) / (12 - firstI) : 0;
  const c = cat(id), lim = c && c.limit;
  const [from, to] = pieRange(M);
  const list = txs.filter(t => ymOf(t.date) >= from && ymOf(t.date) <= to).sort((a, b) => b.date.localeCompare(a.date));
  const limY = lim ? 100 - lim / mx * 80 : null;
  openSheet(`<h2>${esc(catName(id))}</h2>
    <div class="row"><div><div class="mute">Aylık ortalama (ilk kayıttan bu yana)</div><b>${fmtTL0(avg)} / ay</b></div><div style="text-align:right"><div class="mute">${ymLabel(M)}</div><b>${fmtTL0(vals[11])}</b></div></div>
    ${lim ? `<div class="mute" style="margin-top:4px">Limit kullanımı ${ymLabel(M)}: ${fmtTL0(limUsed(id, M))} / ${fmtTL0(lim)} (harcama tarihine göre)</div>` : ''}
    <svg viewBox="0 0 300 120" width="100%" height="120" style="margin-top:8px">
      ${vals.map((v, i) => { const x = 6 + i * 24.5, h = v / mx * 80; return `<rect x="${x - 3}" y="0" width="24" height="118" fill="transparent" data-tip="${ymLabel(months[i])}: ${fmtTL0(v)}"/><rect pointer-events="none" x="${x}" y="${100 - h}" width="18" height="${h}" fill="${i === 11 ? '#0b6e4f' : '#7b8799'}" rx="2"/><text x="${x + 9}" y="113" font-size="8" text-anchor="middle" fill="#5b6576">${ymShort(months[i])}</text>`; }).join('')}
      ${false && limY !== null && limY > 10 ? `<line x1="0" x2="300" y1="${limY}" y2="${limY}" stroke="#b42318" stroke-dasharray="4 3"/><text x="298" y="${limY - 3}" font-size="8" text-anchor="end" fill="#b42318">limit ${fmtTL0(lim)}</text>` : ''}
    </svg>
    <div class="lbl">Seçili dönemdeki harcamalar (${list.length})</div>
    <div class="list">${list.length ? list.map(txLine).join('') : '<div class="empty">Kayıt yok.</div>'}</div>`, box => $$('[data-tx]', box).forEach(el => el.onclick = () => { closeSheet(); editTx(el.dataset.tx); }));
}
/* ---------- Borç erime ---------- */
function erimeBox() {
  if (!S.cards.length && !(S.loans || []).length) return '';
  idx();
  const unpaid = [];
  for (const c of S.cards) for (const ym of cardStmts(c)) { const r = stmtRemain(c, ym); if (r > 0.004) unpaid.push({ c, ym, r, due: ymOf(dueDate(c, ym)) }); }
  for (const l of S.loans || []) for (const x of loanSched(l)) unpaid.push({ c: null, loan: l, ym: ymOf(x.date), r: x.amt, due: ymOf(x.date) });
  const total = unpaid.reduce((a, u) => a + u.r, 0);
  if (total < 0.01) return `<div class="box"><h3>Borç ne zaman biter?</h3><div class="empty">Ödenmemiş kart ve kredi borcu yok ✓</div></div>`;
  const cur = ymOf(today()), lastDue = unpaid.map(u => u.due).sort().pop();
  const start = unpaid.map(u => u.due).sort()[0] < cur ? unpaid.map(u => u.due).sort()[0] : cur;
  const months = []; for (let y = start; y <= lastDue && months.length < 120; y = addM(y, 1)) months.push(y);
  const pts = months.map(y => ({ y, d: total - unpaid.filter(u => u.due <= y).reduce((a, u) => a + u.r, 0) }));
  const W = 300, H = 120, n = pts.length, mx = total;
  const X = i => 10 + (n > 1 ? i * (W - 20) / (n - 1) : (W - 20) / 2), Yv = v => 100 - v / mx * 85;
  const line = [`10,${Yv(total)}`].concat(pts.map((p, i) => `${X(i)},${Yv(p.d)}`)).join(' ');
  const step = Math.max(1, Math.ceil(n / 6));
  const perCard = S.cards.map(c => {
    const us = unpaid.filter(u => u.c && u.c === c); if (!us.length) return null;
    const o = openStmt(c), cnt = new Map(); for (const x of cardItems()) if (x.c === c && x.n > 1 && x.stmt >= o && !(c.yap && x.tx.date <= c.yap.date)) cnt.set(x.tx, (cnt.get(x.tx) || 0) + 1);
    const running = [...cnt.values()];
    return { c, rem: us.reduce((a, u) => a + u.r, 0), left: running.length ? Math.max(...running) : 0, last: us.map(u => u.due).sort().pop() };
  }).filter(Boolean);
  for (const l of S.loans || []) { const sc = loanSched(l); if (sc.length) perCard.push({ c: { name: l.name }, rem: loanRemain(l), left: sc.length, last: ymOf(sc[sc.length - 1].date) }); }
  return `<div class="box"><h3>Borç ne zaman biter?</h3>
    <div class="mute">Yeni harcama yapmazsan ve ekstreleri tam ödersen toplam kart${(S.loans || []).length ? ' ve kredi' : ''} borcun:</div>
    <svg viewBox="0 0 ${W} ${H + 8}" width="100%" height="${H + 8}" style="margin-top:6px">
      <polygon points="10,100 ${line} ${X(n - 1)},100" fill="#0f1b2d" opacity=".08"/>
      <polyline points="${line}" fill="none" stroke="#0f1b2d" stroke-width="2"/>
      ${pts.map((p, i) => (i % step === 0 && (n - 1 - i >= step / 2 || i === n - 1)) || i === n - 1 ? `<circle cx="${X(i)}" cy="${Yv(p.d)}" r="9" fill="transparent" data-tip="${ymLabel(p.y)} sonunda kalan borç: ${fmtTL0(p.d)}"/><circle pointer-events="none" cx="${X(i)}" cy="${Yv(p.d)}" r="2.5" fill="#0f1b2d"/><text x="${X(i)}" y="116" font-size="10.5" text-anchor="middle" fill="#5b6576">${ymShort(p.y)}${p.y.slice(0, 4) !== cur.slice(0, 4) ? ' ' + p.y.slice(2, 4) : ''}</text>` : '').join('')}
      <text x="12" y="${Yv(total) - 4}" font-size="10.5" fill="#111827">${fmtTL0(total)}</text>
    </svg>
    <div style="margin-top:4px">Kart ve krediler <b>${ymLabel(lastDue)}</b> son ödemesiyle bitiyor.${(() => { const kmh = (S.accts || []).reduce((t, a) => t + Math.max(0, -acctBal(a, today())), 0), ab = visA().filter(a => a.dir === 'borc').reduce((t, a) => { const pr = priceOf(a.type, 'sell'); return t + (pr == null ? 0 : a.qty * pr); }, 0); return kmh + ab > 0.5 ? ` <span class="amb">${kmh > 0.5 ? `Esnek hesaplardaki ${fmtTL0(kmh)}` : ''}${kmh > 0.5 && ab > 0.5 ? ' ve ' : ''}${ab > 0.5 ? `kişilere ${fmtTL0(ab)}` : ''} borcun bu grafikte yok; sen kapatana kadar sürer.</span>` : ''; })()}</div>
    <table class="st" style="margin-top:8px"><tr><td class="mute">Kart / kredi</td><td class="mute" style="text-align:right">Kalan · taksit · bitiş</td></tr>
      ${perCard.map(p => `<tr><td>${esc(p.c.name)}</td><td>${fmtTL0(p.rem)} · ${p.left ? p.left + ' ay' : 'tek çekim'} · ${ymShort(p.last)} ${p.last.slice(2, 4)}</td></tr>`).join('')}
    </table>
  </div>`;
}
/* ---------- Hangi borç pahalı? ---------- */
function costRows() {
  const T = today(), rows = [];
  for (const c of S.cards) {
    const debt = cardDebt(c); if (debt < 0.5) continue;
    let fb = 0; for (const ym of cardStmts(c)) { const d = dvIn(c, ym) - Math.max(0, yapAmt(c, ym)); if (d > 0.004) fb += Math.min(d, stmtRemain(c, ym)); }
    const o = openStmt(c), base = Math.max(stmtTotal(c, o) - Math.max(0, yapAmt(c, o)), stmtTotal(c, addM(o, -1)) - Math.max(0, yapAmt(c, addM(o, -1)))), miss = asgMissed(c, addM(o, -1)) || asgMissed(c, addM(o, -2)), rr = cardRate(c, base), r = miss ? rr[1] : rr[0];
    rows.push({ n: c.name, t: 'kart', id: c.id, pr: r * 1.3, mf: asgOran(c), min: r2(debt * asgOran(c)), bal: debt, fb: r2(fb), r: fb > 0.5 ? r : 0, eff: fb > 0.5 ? r * 1.3 : 0, cost: r2(fb * r * 1.3 / 100), note: fb > 0.5 ? `${fmtTL0(fb)} devreden kısma ${miss ? 'gecikme faizi' : 'faiz'} işliyor` : (S.tx.some(t => t.kind === 'transfer' && t.from === c.id && cardDebt(c) > 0.5) ? `İçinde nakit avans var: faizi çekildiği gün başlar (aylık ~%${fmtN(4.08 * 1.3, 1)})` : `Son ödemede tam ödersen faiz yok (ödemezsen aylık ~%${fmtN(r * 1.3, 1)})`) });
  }
  for (const a of S.accts || []) { const b = acctBal(a, T); if (b < -0.5) rows.push({ n: a.name, t: 'kmh', id: a.id, pr: (a.rate || 0) * 1.3, min: 0, bal: -b, fb: -b, r: a.rate || 0, eff: (a.rate || 0) * 1.3, cost: r2(-b * (a.rate || 0) * 1.3 / 100), note: 'Eksi bakiyeye her gün faiz işler' }); }
  for (const l of S.loans || []) {
    const sc = loanSched(l); if (!sc.length) continue;
    if (!(l.rate > 0)) { rows.push({ n: l.name, t: 'kredi', pr: 0, min: l.amount, bal: loanRemain(l), fb: 0, r: null, eff: -1, cost: null, note: 'Faiz oranı girilmemiş', id: l.id }); continue; }
    const re = l.rate * loanTax(l) / 100, P = r2(l.amount * (1 - Math.pow(1 + re, -sc.length)) / re);
    rows.push({ n: l.name, t: 'kredi', pr: l.rate * loanTax(l), min: l.amount, bal: P, fb: P, r: l.rate, eff: l.rate * loanTax(l), cost: r2(P * re), note: `Bugün kapatsan ~${fmtTL0(P)}`, id: l.id });
  }
  const pb = visA().filter(a => a.dir === 'borc').reduce((t, a) => { const pr = priceOf(a.type, 'sell'); return t + (pr == null ? 0 : a.qty * pr); }, 0);
  if (pb > 0.5) rows.push({ n: 'Kişilere borç', t: 'kisi', id: 'kisi', pr: 0, min: 0, bal: pb, fb: 0, r: 0, eff: 0, cost: 0, note: 'Faizsiz; altın/döviz ise kur artışı borcu büyütür' });
  return rows.sort((a, b) => (b.fb > 0.5) - (a.fb > 0.5) || b.eff - a.eff);
}
function costBox() {
  const rows = costRows(); if (!rows.length) return '';
  const top = rows.find(r => r.fb > 0.5 && r.eff > 0);
  return `<div class="box"><h3>Hangi borç pahalı? ${top ? `<span class="fsum">${esc(top.n)} %${fmtN(top.eff, 1)}</span>` : ''}</h3>
    <table class="st"><tr><td class="mute">Borç</td><td class="mute" style="text-align:right">Aylık faiz · bu ay maliyeti</td></tr>
    ${rows.map(r => `<tr><td>${esc(r.n)} <span class="mute">${r.t === 'kart' ? 'kart' : r.t === 'kmh' ? 'esnek hesap' : r.t === 'kredi' ? 'kredi' : ''}</span><div class="mute">${fmtTL0(r.bal)} · ${r.note}${r.r === null ? ` <button class="link" data-lr="${r.id}">Oranı gir ›</button>` : ''}</div></td>
      <td>${r.r === null ? '?' : r.eff ? `%${fmtN(r.eff, 2)}` : '—'}${r.cost ? `<div class="red">${fmtTL0(r.cost)}/ay</div>` : ''}</td></tr>`).join('')}
    </table>
    ${(() => { const ms = []; for (const c of S.cards) { const o = openStmt(c); for (const k of [1, 2]) if (asgMissed(c, addM(o, -k))) { ms.push(esc(c.name)); break; } } return ms.length ? `<div class="hint warn" style="margin-top:8px"><b>Önce gecikmiş asgariyi öde:</b> ${ms.join(', ')}. Gecikme faizi işler, kart kapanabilir ve kredi notun düşer. Sonra fazla parayı aşağıdaki sırayla kullan.</div>` : ''; })()}
    ${top ? `<div class="hint" style="margin-top:8px">Fazla paran olursa önce <b>${esc(top.n)}</b> borcunu kapat: her 1.000 ₺ ayda ~${fmtTL0(10 * top.eff)} faiz kurtarır. <button class="link" id="toNeOlur">Fazladan ödersem ne olur? ›</button></div>` : ''}
    <div class="mute" style="margin-top:6px">Aylık oranlar, vergiler dahil. Kart taksitleri ve tam ödenen ekstreler faizsizdir. Kredi erken kapatılırsa banka en çok %1 ücret alabilir.</div></div>`;
}
function nwCalc() {
  const val = a => { const pr = priceOf(a.type, (a.dir || 'var') === 'borc' ? 'sell' : 'buy'); return pr == null ? 0 : a.qty * pr; };
  const va = visA(), missing = va.some(a => priceOf(a.type, 'buy') == null);
  const bir = va.filter(a => (a.dir || 'var') === 'var').reduce((t, a) => t + val(a), 0);
  const alac = va.filter(a => a.dir === 'alacak').reduce((t, a) => t + val(a), 0), aborc = va.filter(a => a.dir === 'borc').reduce((t, a) => t + val(a), 0);
  const kart = debtCalc().total, kredi = (S.loans || []).reduce((t, l) => t + loanPrin(l), 0), krOr = (S.loans || []).every(l => !loanSched(l).length || l.rate > 0);
  const bals = (S.accts || []).map(a => ({ n: a.name, b: acctBal(a, today()) }));
  const kmhPlus = bals.filter(x => x.b > 0), kmhMinus = bals.filter(x => x.b < 0);
  const kAl = Object.values(idx().credit).reduce((a, v) => a + v, 0);
  const ext = [].concat(S.opt && S.opt.kripto ? ['kripto'] : [], S.opt && S.opt.etf ? ['ETF'] : []);
  const nk = nkBal(), nkVar = nk != null; // son eşitlemede yazılan nakit/banka + o günden beri kayıtlar
  const assets = [['Nakit / banka', nkVar ? Math.max(0, nk) : 0], [`Birikim (altın, döviz, TL${ext.length ? ', ' + ext.join(', ') : ''})`, bir], ['Alacaklar', alac], ['Kart alacağı (fazla ödeme)', kAl]].concat(kmhPlus.map(x => [esc(x.n), x.b])).filter(r => r[1] > 0.004);
  const debts = [['Kart borcu', kart], [krOr ? 'Kredi (kalan anapara)' : 'Kredi (kalan anapara; oranı girilmeyenlerde taksit toplamı)', kredi], ['Kişilere borç', aborc]].concat(kmhMinus.map(x => [esc(x.n) + ' (eksi bakiye)', -x.b])).filter(r => r[1] > 0.004);
  const tA = assets.reduce((t, r) => t + r[1], 0), tD = debts.reduce((t, r) => t + r[1], 0);
  return { assets, debts, tA, tD, net: tA - tD, missing, nkVar, nkNeg: nkVar && nk < -0.5, empty: !assets.length && !debts.length };
}
// Net varlığı bu ayın kaydı olarak sakla (elle girilmiş ay ezilmez; fiyat eksikken yazılmaz)
function recordNW() {
  try {
    const c = nwCalc(); if (c.missing || c.empty) return;
    if (stalePrices().some(k => Date.now() - priceT(k) > 3 * 864e5)) return; // eski fiyatla yazma
    const ym = ymOf(today()), v = Math.round(c.net), h = S.nw || (S.nw = []), e = h.find(x => x.ym === ym), n = c.nkVar || undefined;
    if (e) { if (e.m || (Math.abs(e.v - v) < 1 && e.n === n)) return; e.v = v; e.n = n; } else { h.push({ ym, v, m: false, n }); h.sort((a, b) => a.ym.localeCompare(b.ym)); }
    save();
  } catch (e) { }
}
function nwChart() {
  const h = (S.nw || []).slice().sort((a, b) => a.ym.localeCompare(b.ym));
  if (h.length < 2) return `<div class="mute" style="margin-top:8px">${h.length ? 'Grafik için en az iki ay gerekiyor. ' : ''}Uygulama her ay net varlığını kendiliğinden kaydeder. Geçmiş yıllar için “Geçmiş ekle”den tahmini değer girebilirsin.</div>`;
  const mi = ym => +ym.slice(0, 4) * 12 + +ym.slice(5) - 1, x0 = mi(h[0].ym), x1 = mi(h[h.length - 1].ym), span = Math.max(1, x1 - x0);
  const vs = h.map(x => x.v), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), rng = hi - lo || 1;
  const L = 8, R = 292, T = 16, B = 104, X = ym => L + (mi(ym) - x0) / span * (R - L), Y = v => B - (v - lo) / rng * (B - T);
  const pts = h.map(x => `${X(x.ym).toFixed(1)},${Y(x.v).toFixed(1)}`).join(' ');
  const y0 = +h[0].ym.slice(0, 4), y1 = +h[h.length - 1].ym.slice(0, 4), yrs = []; for (let y = y0; y <= y1; y++) yrs.push(y);
  const ystep = Math.max(1, Math.ceil(yrs.length / 6)), mstep = Math.max(1, Math.ceil(h.length / 7));
  const first = h[0], last = h[h.length - 1], d = last.v - first.v;
  const labels = x1 - x0 >= 12
    ? yrs.filter((y, i) => i % ystep === 0).map(y => `<text x="${(L + (Math.max(mi(y + '-01'), x0) - x0) / span * (R - L)).toFixed(1)}" y="120" font-size="10.5" text-anchor="middle" fill="#5b6576">${y}</text>`).join('')
    : h.filter((x, i) => i % mstep === 0).map(x => `<text x="${X(x.ym).toFixed(1)}" y="120" font-size="10.5" text-anchor="middle" fill="#5b6576">${ymShort(x.ym)}</text>`).join('');
  return `<svg viewBox="0 0 300 124" width="100%" height="124" style="margin-top:8px">
    ${lo < 0 ? `<line x1="${L}" x2="${R}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="#94a3b8" stroke-dasharray="3 3"/><text x="${R}" y="${(Y(0) - 3).toFixed(1)}" font-size="8" text-anchor="end" fill="#5b6576">0 ₺</text>` : ''}
    <polyline points="${pts}" fill="none" stroke="#1d4ed8" stroke-width="2"/>
    ${h.map(x => `<circle cx="${X(x.ym).toFixed(1)}" cy="${Y(x.v).toFixed(1)}" r="9" fill="transparent" data-tip="${ymLabel(x.ym)}: ${fmtTL0(x.v)}${x.m ? ' (elle girildi)' : ''}"/><circle pointer-events="none" cx="${X(x.ym).toFixed(1)}" cy="${Y(x.v).toFixed(1)}" r="${h.length > 40 ? 1.5 : 2.5}" fill="${x.m ? '#b45309' : '#1d4ed8'}"/>`).join('')}
    ${labels}
    <text x="${L}" y="10" font-size="10.5" fill="#5b6576">${fmtTL0(hi)}</text>${lo < 0 ? `<text x="${L}" y="${(B + 10).toFixed(1)}" font-size="10.5" fill="#5b6576"></text>` : ''}
  </svg>
  <div class="mute">${ymLabel(first.ym)} → ${ymLabel(last.ym)}: <b class="${d >= 0 ? 'grn' : 'red'}">${d >= 0 ? '+' : ''}${fmtTL0(d)}</b> (en düşük ${fmtTL0(Math.min(...vs))})${h.some(x => x.m) ? ' · turuncu noktalar elle girildi' : ''}</div>${(() => { const f = h.find(x => x.n); return f && h.some(x => !x.n && !x.m && x.ym < f.ym) ? `<div class="mute" style="margin-top:4px">${ymLabel(f.ym)} ile birlikte nakit ve banka da hesaba girdi; önceki aylarda yoktu. Aradaki sıçramanın bir kısmı bundandır.</div>` : ''; })()}`;
}
function nwSheet() {
  const draw = box => {
    const h = (S.nw || []).slice().sort((a, b) => b.ym.localeCompare(a.ym));
    $('#nwl', box).innerHTML = h.length ? h.map(x => `<div class="it"><div class="l"><div class="t">${ymLabel(x.ym)}</div><div class="s">${x.m ? 'elle girildi' : 'uygulama kaydetti'}</div></div><div class="v ${x.v < 0 ? 'red' : ''}">${fmtTL0(x.v)}</div><button class="btn sm sec" data-nx="${x.ym}" style="margin:0 0 0 8px;width:auto">Sil</button></div>`).join('') : '<div class="empty">Kayıt yok.</div>';
    $$('[data-nx]', box).forEach(b => b.onclick = () => { if (!confirmDel()) return; S.nw = S.nw.filter(x => x.ym !== b.dataset.nx); save(); draw(box); });
  };
  openSheet(`<h2>Net varlık geçmişi</h2>
    <div class="mute">Geçmiş bir ay için tahmini net varlığını gir (varlıklar − borçlar). Borçluysan başına − koy. Aynı ay için girersen eskisinin yerine geçer; bu ayı elle girersen uygulama onu değiştirmez.</div>
    <div class="grid2"><div><div class="lbl">Ay</div><input type="month" min="1950-01" max="${ymOf(today())}" class="fld" id="nwm" value="${addM(ymOf(today()), -12)}"></div>
    <div><div class="lbl">Net varlık ₺</div><input class="fld" id="nwv" inputmode="text" placeholder="ör. −250.000"></div></div>
    <button class="btn" id="nws">Ekle</button>
    <div class="lbl">Kayıtlar</div><div class="list" id="nwl"></div>
    <button class="btn sec" id="nwc" style="margin-top:10px">Kapat</button>`, box => {
    draw(box);
    $('#nws', box).onclick = () => {
      const ym = $('#nwm', box).value, t = $('#nwv', box).value.trim(), neg = /^[-−]/.test(t), v = parseAmount(t.replace(/^[-−]/, ''));
      if (!/^\d{4}-\d\d$/.test(ym) || ym < '1950-01' || ym > ymOf(today())) { toast('Geçerli bir ay seç (bugünden ileri olamaz)', true); return; }
      if (!Number.isFinite(v) || v >= 1e13) { toast('Tutar gir', true); return; }
      S.nw = (S.nw || []).filter(x => x.ym !== ym); S.nw.push({ ym, v: Math.round(v * (neg ? -1 : 1)), m: true }); S.nw.sort((a, b) => a.ym.localeCompare(b.ym));
      save(); $('#nwv', box).value = ''; draw(box); toast('Eklendi');
    };
    $('#nwc', box).onclick = () => { closeSheet(); go(TAB); };
  });
}
function statusBox() {
  const { assets, debts, tA, tD, net, missing, empty, nkVar, nkNeg } = nwCalc();
  if (empty && !(S.nw || []).length) return '';
  const sec = (title, rows, tot, cls) => `<tr><td colspan="2" style="padding-top:10px;text-align:left"><b style="font-size:12px;letter-spacing:.4px;color:#5b6576">${title}</b></td></tr>
    ${rows.length ? rows.map(r => `<tr><td style="padding-left:10px">${r[0]}</td><td>${fmtTL0(r[1])}</td></tr>`).join('') : '<tr><td style="padding-left:10px" class="mute">yok</td><td></td></tr>'}
    <tr><td style="padding-left:10px"><b>Toplam</b></td><td class="${cls}"><b>${fmtTL0(tot)}</b></td></tr>`;
  return `<div class="box"><h3>Genel durum <span class="fsum ${net >= 0 ? 'grn' : 'red'}">${fmtTL0(net)}</span></h3><table class="st">
    ${sec('VARLIKLAR', assets, tA, 'grn')}
    ${sec('BORÇLAR', debts, tD, 'red')}
    <tr><td style="padding-top:12px"><b>Net varlık</b><div class="mute">varlıklar − borçlar</div></td><td style="padding-top:12px" class="${net >= 0 ? 'grn' : 'red'}"><b>${fmtTL0(net)}</b></td></tr></table>
    <div class="mute" style="margin-top:6px">Net varlık: bütün borçlar ödense elinde kalacak tutar. Altın/döviz bozdurma fiyatıyla.${nkVar ? ' Nakit / banka: son eşitlemede yazdığın tutar ve sonraki kayıtların.' : ''}${missing ? ' <span class="amb">Bazı fiyatlar alınamadı; net varlık eksik olabilir.</span>' : ''}</div>
    ${nkVar ? '' : '<div class="hint warn" data-es="1" style="margin-top:8px">Nakit ve bankadaki paran bu hesapta yok. Tutarını “Nakit + banka” kutusuna yazarsan eklenir · <b>Yaz ›</b></div>'}${nkNeg ? '<div class="hint warn" data-es="1" style="margin-top:8px">Kayıtlara göre nakdin eksiye düşmüş görünüyor; net varlıkta 0 sayıldı · <b>Durumu eşitle ›</b></div>' : ''}
    <div class="row" style="margin-top:12px"><h3 style="margin:0">Net varlık zaman içinde</h3><button class="btn sm sec" id="nwe" style="width:auto">Geçmiş ekle</button></div>
    ${nwChart()}</div>`;
}
// İlk kullanım rehberi: adımlar tamamlandıkça işaretlenir; kullanıcı kapatana ya da hepsi bitene kadar kalır
function onboardBox(fresh) {
  if (S.obDone || (!fresh && S.tx.length > 25)) return '';
  const st = [['gelir', 'Gelirini yaz', 'Maaş, emekli maaşı…', S.tx.some(t => t.kind === 'gelir') || S.recur.some(r => r.kind === 'gelir')],
    ['gider', 'Harcamalarını yaz', 'Market, fatura, ilaç…', S.tx.some(t => t.kind === 'gider' && !t.recur && !t.loan)],
    ['duzenli', 'Her ay tekrarlananları ekle', 'Kira, faturalar, maaş kendiliğinden yazılsın', S.recur.length > 0],
    ['kartlar', 'Kredi kartın ya da esnek hesabın varsa ekle', 'Kartlar sekmesinden (yoksa atla)', S.cards.length + (S.accts || []).length > 0],
    ['krediler', 'Kredin varsa ekle', 'Krediler sekmesinden (yoksa atla)', (S.loans || []).length > 0]];
  if (st.every(x => x[3])) return '';
  return `<div class="box" style="border-color:#0b6e4f"><div class="row"><h3 style="margin:0">Başlarken</h3>${fresh ? '' : '<button class="link" id="obX">Kapat</button>'}</div>
    <div class="list" style="margin-top:6px">${st.map(([w, t, d, ok]) => `<div class="it" data-w="${w}"><div class="l"><div class="t">${ok ? '<span class="grn">✓</span> ' : ''}${t}</div><div class="s">${d}</div></div><div class="mute">›</div></div>`).join('')}</div>
    ${fresh ? '<button class="link" data-w="yedek" style="margin-top:6px">Yedeğin var mı? Geri yükle ›</button>' : ''}</div>`;
}
function upcomingBox() {
  const T = today(), lim = (() => { const [y, m, d] = T.split('-').map(Number), x = new Date(y, m - 1, d + 35); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; })();
  const rows = [];
  for (const c of S.cards) { const o = openStmt(c); for (let k = -12; k <= 1; k++) { const ym = addM(o, k), rem = stmtRemain(c, ym); if (rem < 0.01) continue; const d = sonGunG(c, ym); if (d <= lim) rows.push({ n: c.name, s: `${ymShort(ym)} ekstresi`, d, a: rem, late: d < T }); } }
  for (const l of S.loans || []) { const lc = card(l.pay); for (const x of loanSched(l)) { const d = lc ? dueDate(lc, stmtFor(lc, x.date)) : x.date; if (d <= lim) rows.push({ n: l.name, s: lc ? `taksit · ${esc(lc.name)} ekstresine` : 'kredi taksiti', d, a: x.amt }); } }
  for (const c of S.cards) { const o = openStmt(c); for (const k of [1, 2]) { const ym = addM(o, -k); if (!asgMissed(c, ym)) continue; const I = idx(), un = r2(asgTutar(c, ym) - ((I.pay[c.id + '|' + ym] || 0) - Math.max(0, yapAmt(c, ym)))); if (un > 0.5) { rows.push({ n: c.name, s: `${ymShort(ym)} asgarisi ödenmedi · sonraki ekstrenin içinde`, d: dueDate(c, ym), a: un, late: true, x: true }); break; } } }
  for (const r of S.recur) { if (!r.active || r.kind !== 'gider' || card(r.pay)) continue; for (const ym of [ymOf(T), addM(ymOf(T), 1)]) { if (r.last && r.last >= ym) continue; if (r.start && r.start > ym) continue; const d = ymd(ym, r.day); if (d > T && d <= lim) rows.push({ n: r.name, s: 'düzenli ödeme', d, a: r.amount }); } }
  rows.sort((a, b) => a.d.localeCompare(b.d));
  if (!rows.length) return '';
  const days = d => { const t = Math.round((new Date(d) - new Date(T)) / 864e5); return t < 0 ? `<span class="red">${-t} gün gecikti</span>` : t === 0 ? '<span class="red">bugün</span>' : t === 1 ? '<span class="amb">yarın</span>' : t <= 3 ? `<span class="amb">${t} gün</span>` : `${t} gün`; };
  const sum = rows.reduce((a, r) => a + (r.x ? 0 : r.a), 0);
  return `<div class="box"><div class="row"><h3 style="margin:0">Yaklaşan ödemeler</h3><span class="mute">5 hafta · ${fmtTL0(sum)}</span></div>
    <table class="st" style="margin-top:6px">${rows.slice(0, 8).map(r => `<tr><td>${esc(r.n)} <span class="mute">${r.s}</span><div class="mute">${dLabel(r.d)} · ${days(r.d)}</div></td><td>${fmtTL0(r.a)}</td></tr>`).join('')}</table>
    ${rows.length > 8 ? `<div class="mute">+${rows.length - 8} ödeme daha</div>` : ''}</div>`;
}
function vOzet() {
  const M = MONTH, m = monthCalc(M), debt = debtCalc();
  const kalan = m.kalan;
  const parts = Object.entries(m.byCat).map(([id, v]) => ({ id, v, name: catName(id) })).sort((a, b) => b.v - a.v);
  const top = parts.slice(0, 7), rest = parts.slice(7).reduce((a, p) => a + p.v, 0);
  if (rest) top.push({ id: 'x', v: rest, name: 'Diğerleri' });
  const limited = S.cats.filter(c => c.kind === 'gider' && c.limit > 0);
  // ileriye dönük kart yükü (son ödeme ayına göre)
  const items = cardItems();
  const months = Array.from({ length: 6 }, (_, i) => addM(M, i));
  const load = months.map(ym => {
    let t = 0, p = 0;
    for (const c of S.cards) for (const st of cardStmts(c).filter(y => ymOf(dueDate(c, y)) === ym)) {
      const tot = stmtTotal(c, st), rem = stmtRemain(c, st); if (!tot || rem < 0.01) continue;
      const ts = (idx().ts[c.id + '|' + st] || 0) * rem / tot; t += ts; p += rem - ts;
    }
    return { ym, t: Math.max(0, r2(t)), p: Math.max(0, r2(p)) };
  });
  const mx = Math.max(1, ...load.map(l => l.t + l.p));
  const pctT = debt.total ? Math.round(debt.taksit / debt.total * 100) : 0;
  const pctM = m.kart ? Math.round(m.kartTaksit / m.kart * 100) : 0;
  const trend = Array.from({ length: 6 }, (_, i) => { const ym = addM(M, i - 5), c = monthCalc(ym); return { ym, gelir: c.gelir, gider: c.gider, bir: c.birikim, kal: c.kalan }; });
  const tmx = Math.max(1, ...trend.map(t => Math.max(t.gelir, t.gider)));
  let yearFaiz = 0; for (let ym = M.slice(0, 4) + '-01'; ym <= M; ym = addM(ym, 1)) yearFaiz += monthCalc(ym).faiz;
  const kmhEst = M > ymOf(today()) ? 0 : r2((S.accts || []).reduce((a, ac) => { const p = postedInterest(ac, M); return a + (p ? Math.max(0, acctInterest(ac, M) - p.amount) : acctInterest(ac, M)); }, 0));

  setTimeout(() => { if ($('#goalBtn')) $('#goalBtn').onclick = goalSheet; bindPie(); bindStale(); if ($('#toNeOlur')) $('#toNeOlur').onclick = () => go('neolur'); if ($('#nwe')) $('#nwe').onclick = nwSheet; $$('[data-lr]').forEach(b => b.onclick = () => { go('krediler'); loanSheet(b.dataset.lr); });
    if ($('#obX')) $('#obX').onclick = () => { S.obDone = true; save(); go('ozet'); };
    $$('[data-w]').forEach(el => el.onclick = () => { const w = el.dataset.w; if (w === 'gelir' || w === 'gider') { resetForm(); form.kind = w; go('ekle'); } else go(w); }); });
  const hasCards = S.cards.length > 0, hasDebtStuff = hasCards || (S.loans || []).length > 0 || (S.accts || []).length > 0;
  const hasBir = S.tx.some(t => t.kind === 'birikim') || !!(S.goal && S.goal.amt);
  const fresh = !S.tx.length && !hasDebtStuff && !S.assets.length;
  $('#view').innerHTML = `
  ${onboardBox(fresh)}
  ${staleHint()}
  ${(() => { const pend = M >= ymOf(today()) && (m.bekleyen || m.bkKredi || m.bkDuz || m.upGelir), big = pend ? m.kalanSonra : kalan;
    return `<div class="kpis">
    <div class="kpi dark hero"><div class="k">${pend ? 'Ay sonu tahmini kalan' : 'Bu ay elinde kalan'}</div><div class="n">${fmtTL0(big)}</div>
      <div style="font-size:12.5px;margin-top:6px;color:#cbd5e1">${pend ? `Şu an ${fmtTL0(kalan)}${[m.bekleyen ? `kart ${fmtTL0(m.bekleyen)}` : '', m.bkKredi ? `kredi ${fmtTL0(m.bkKredi)}` : '', m.bkDuz ? `düzenli ${fmtTL0(m.bkDuz)}` : ''].filter(Boolean).map((x, i) => (i ? ' · ' : ' · ödenecek: ') + x).join('')}${m.upGelir ? ` · gelecek gelir +${fmtTL0(m.upGelir)}` : ''}` : `gelir${m.avans ? ' + kart avansı' : ''} − cepten çıkan${hasBir ? ' − birikim' : ''}`}</div></div>
    <div class="kpi"><div class="k">Gelir</div><div class="n grn">${fmtTL0(m.gelir)}</div></div>
    <div class="kpi"><div class="k">Cepten çıkan</div><div class="n red">${fmtTL0(m.gider)}</div>${hasCards && m.odenen ? `<div class="mute" style="font-size:11.5px;margin-top:2px">kart ödemesi ${fmtTL0(m.odenen)} dahil</div>` : ''}</div>
    ${hasBir ? `<div class="kpi" style="grid-column:1/3"><div class="row"><div><div class="k">Birikime aktarılan</div><div class="n" style="color:#1d4ed8">${fmtTL0(m.birikim)}</div></div><div style="text-align:right"><div class="k">Birikim oranı</div><div class="n">%${Math.round(m.oran * 100)}</div></div></div></div>` : ''}
  </div>`; })()}
  ${m.avans ? `<div class="hint warn" style="margin:0 0 12px">${ymLabel(M)} kalanının içinde <b>${fmtTL0(m.avans)}</b> karttan çekilen nakit avans var. Gelir değil, karta borç.</div>` : ''}
  ${(() => { const T = today(), over = (S.accts || []).filter(a => a.limit && acctBal(a, T) < -a.limit); const isCur = M === ymOf(T);
    const net = isCur ? (S.accts || []).reduce((t, a) => t + (acctBal(a, ymd(addM(M, -1), dim(addM(M, -1)))) - acctBal(a, T)), 0) : 0;
    return (over.length ? `<div class="hint warn" style="margin:0 0 12px">⚠ Limit aşıldı: ${over.map(a => `${esc(a.name)} ${fmtTL0(acctBal(a, T))} (limit ${fmtTL0(a.limit)})`).join(', ')}</div>` : '')
      + (net > 1 && m.kalan > 1 ? `<div class="hint warn" style="margin:0 0 12px">Bu ay esnek hesaplardan net <b>${fmtTL0(net)}</b> borçlandın; kalanın ${net >= m.kalan ? 'tamamı' : `<b>${fmtTL0(net)}</b> kadarı`} aslında bu borç.</div>` : ''); })()}
  ${(() => { const miss = []; for (const c of S.cards) { const o = openStmt(c); for (const k of [1, 2]) { const y = addM(o, -k); if (asgMissed(c, y)) { miss.push(`${esc(c.name)} ${ymLabel(y)}`); break; } } } return miss.length ? `<div class="hint warn" style="margin:0 0 12px">⚠ Asgari ödeme yapılmamış görünüyor: ${miss.join(', ')}. Gecikme faizi işler ve kart kullanıma kapanabilir. Ödediysen Kartlar'dan ödemeyi kaydet.</div>` : ''; })()}
  ${upcomingBox()}
  ${limited.length ? `<div class="box"><h3>Bütçe limitleri</h3>${hasCards ? `<div class="mute" style="margin:-4px 0 8px">Harcama tarihine göre; taksitli alışverişte her ay o ayın taksiti sayılır.</div>` : ''}${limited.map(c => {
    const u = limUsed(c.id, M), p = u / c.limit;
    return `<div style="margin-bottom:10px"><div class="row"><span>${esc(c.name)}</span><span class="${p >= 1 ? 'red' : p >= .8 ? 'amb' : 'mute'}">${fmtTL0(u)} / ${fmtTL0(c.limit)}</span></div><div class="bar"><i class="${p >= 1 ? 'x' : p >= .8 ? 'w' : ''}" style="width:${Math.min(100, p * 100)}%"></i></div></div>`;
  }).join('')}</div>` : ''}
  <div class="box"><div class="row"><h3 style="margin:0">Birikim hedefi</h3><button class="link" id="goalBtn">${S.goal && S.goal.amt ? 'Değiştir' : 'Hedef koy'}</button></div>
    ${S.goal && S.goal.amt ? (() => { const g = S.goal.amt, T = today(), isCur0 = M === ymOf(T);
      const left = m.kalanSonra - m.avansSonra + m.birikim - (isCur0 ? m.bkFaiz : 0), pct = Math.max(0, Math.min(1, left / g)), isCur = M === ymOf(today()), daysLeft = isCur ? dim(M) - +today().slice(8) + 1 : 0, spendable = Math.min(left - g, m.kalanSonra - m.avansSonra - (isCur0 ? m.bkFaiz : 0)), cr = costRows(), dear = cr.find(r => r.fb > 0.5 && r.eff > 0), lateK = S.cards.some(c => [1, 2].some(k => asgMissed(c, addM(openStmt(c), -k)))), cardF = cr.some(r => r.t === 'kart' && r.fb > 0.5);
      return `<div class="row" style="margin-top:8px"><span class="mute">Biriktirilen + tahmini kalan / hedef</span><b style="white-space:nowrap" class="${left >= g ? 'grn' : 'red'}">${fmtTL0(left)} / ${fmtTL0(g)}</b></div>
      <div class="bar"><i class="${left >= g ? '' : 'w'}" style="width:${pct * 100}%"></i></div>
      ${isCur && !m.gelir && !m.upGelir ? '<div class="mute" style="margin-top:8px">Bu ay henüz gelir girmedin; hedef hesabı gelir girince anlamlı olur.</div>' : ''}
      ${m.birikim > 0.5 && dear && dear.t !== 'kmh' ? `<div class="hint warn" style="margin-top:8px">Bu ay ${fmtTL0(m.birikim)} biriktirdin; ${esc(dear.n)} borcuna aylık %${fmtN(dear.eff, 1)} faiz işliyor. Bu parayı oraya yatırmak ayda ~${fmtTL0(m.birikim * dear.eff / 100)} faiz kurtarır (acil durum parası hariç).</div>` : ''}
      ${isCur ? `<div style="margin-top:8px">${spendable >= 1 && (lateK || cardF) ? `Hesaba göre bu ay hedefin üstünde <b>${fmtTL0(spendable)}</b> var, ama ${lateK ? 'ödenmemiş asgarin' : 'faiz işleyen kart borcun'} var. Günlük harcama payı göstermiyorum; fazlayı önce ${lateK ? 'gecikmiş asgariye' : 'kart borcuna'} yatır.` : spendable >= 1 && (S.accts || []).some(a => acctBal(a, T) < 0) ? `Hesaba göre bu ay hedefin üstünde <b>${fmtTL0(spendable)}</b> var, ama esnek hesabın ekside: harcadığın her lira faizli borç. Günlük harcama payı göstermiyorum; fazlayı önce eksi bakiyeye yatır.` : spendable >= 0 ? spendable < 1 ? 'Hedefe tam ulaştın; bu ay ek harcama payın yok.' : `Hedefi tutturmak için günde en fazla <b>${fmtTL0(spendable / daysLeft)}</b> harcayabilirsin (${daysLeft} gün kaldı).` : `<span class="red">Bu ay hedefin <b>${fmtTL0(-spendable)}</b> gerisindesin.</span>`}</div>` : ''}`; })() : '<div class="mute" style="margin-top:6px">Her ay ne kadar biriktirmek istediğini yaz; uygulama günlük harcama sınırını hesaplasın.</div>'}
  </div>
  ${pieBox(M)}
  ${statusBox()}
  ${hasDebtStuff ? costBox() : ''}
  ${(S.accts || []).length || m.faiz || yearFaiz ? `<div class="box"><h3>Ödenen faiz</h3>
    <table class="st">
      <tr><td>${ymLabel(M)} (kaydedilen)</td><td class="red">${fmtTL(m.faiz)}</td></tr>
      ${kmhEst ? `<tr><td>Esnek hesap, bu ay işleyen (tahmini, henüz kaydedilmedi)</td><td class="amb">${fmtTL(kmhEst)}</td></tr>` : ''}
      <tr><td>${M.slice(0, 4)} yılı toplam (kaydedilen)</td><td class="red">${fmtTL(yearFaiz)}</td></tr>
    </table>
    <div class="mute" style="margin-top:6px">Faiz kategorisindeki kayıtlar.</div>
  </div>` : ''}

  <div class="box"><h3>Son 6 ay: gelir ve gider</h3>
    <svg viewBox="0 0 300 140" width="100%" height="140">
      ${trend.map((t, i) => { const x = 12 + i * 48, hg = t.gelir / tmx * 96, hd = t.gider / tmx * 96;
        return `<rect x="${x - 4}" y="0" width="40" height="128" fill="transparent" data-tip="${ymLabel(t.ym)} · gelir ${fmtTL0(t.gelir)} · gider ${fmtTL0(t.gider)} · kalan ${fmtTL0(t.kal)}"/><rect pointer-events="none" x="${x}" y="${108 - hg}" width="15" height="${hg}" fill="#0b6e4f" rx="2"/><rect pointer-events="none" x="${x + 16}" y="${108 - hd}" width="15" height="${hd}" fill="#b42318" rx="2"/>
        <text x="${x + 15}" y="124" font-size="11" text-anchor="middle" fill="${t.ym === M ? '#111827' : '#5b6576'}" font-weight="${t.ym === M ? 700 : 400}">${ymShort(t.ym)}${t.ym.slice(0, 4) !== M.slice(0, 4) ? ' ' + t.ym.slice(2, 4) : ''}</text>`; }).join('')}
      <polyline fill="none" stroke="#1d4ed8" stroke-width="2" points="${trend.map((t, i) => `${27 + i * 48},${108 - Math.max(0, t.kal) / tmx * 96}`).join(' ')}"/>
    </svg>
    <div class="legend"><span><i style="background:#0b6e4f"></i>Gelir</span><span><i style="background:#b42318"></i>Gider</span><span><i style="background:#1d4ed8"></i>Kalan</span></div>
    <table class="st" style="margin-top:8px"><tr><td class="mute">Ay</td><td class="mute" style="text-align:right">Gelir · Gider · (Birikim) · Kalan</td></tr>
    ${trend.slice().reverse().map(t => `<tr><td>${ymLabel(t.ym)}</td><td>${fmtTL0(t.gelir)} · ${fmtTL0(t.gider)}${t.bir ? ` · <span style="color:#1d4ed8">${fmtTL0(t.bir)}</span>` : ''} · <span class="${t.kal >= 0 ? 'grn' : 'red'}">${fmtTL0(t.kal)}</span></td></tr>`).join('')}</table>
  </div>

  ${hasCards ? `<div class="box"><h3>Önümüzdeki aylarda kart ödemeleri</h3><div class="mute" style="margin:-4px 0 6px">Ödenmemiş kısımlar (yapılan ödemeler ve alacak düşülmüş)</div>
    <svg viewBox="0 0 300 130" width="100%" height="130">
      ${load.map((l, i) => { const x = 14 + i * 48, ht = (l.t / mx) * 82, hp = (l.p / mx) * 82;
        return `<rect x="${x - 8}" y="0" width="46" height="120" fill="transparent" data-tip="${ymLabel(l.ym)} son ödemeli · taksitler ${fmtTL0(l.t)} · tek çekim ${fmtTL0(l.p)}"/><rect pointer-events="none" x="${x}" y="${100 - ht - hp}" width="30" height="${hp}" fill="#7b8799" rx="2"/><rect pointer-events="none" x="${x}" y="${100 - ht}" width="30" height="${ht}" fill="#0f1b2d" rx="2"/>
        <text x="${x + 15}" y="116" font-size="10" text-anchor="middle" fill="#5b6576">${ymShort(l.ym)}${l.ym.slice(0, 4) !== M.slice(0, 4) ? ' ' + l.ym.slice(2, 4) : ''}</text>
        <text x="${x + 15}" y="${95 - ht - hp}" font-size="10" text-anchor="middle" fill="#111827">${l.t + l.p ? fmtN((l.t + l.p) / 1000, 1) + 'b' : ''}</text>`; }).join('')}
    </svg>
    <div class="legend"><span><i style="background:#0f1b2d"></i>Taksitler</span><span><i style="background:#7b8799"></i>Tek çekim</span><span>b = bin ₺</span></div>
  </div>` : ''}

  ${erimeBox()}

`;
  ozetFold();
}
// Ayrıntı kutuları kapalı başlar; başlığa dokununca açılır, tercih hatırlanır
const FOLD = ['Genel durum', 'Hangi borç pahalı?', 'Ödenen faiz', 'Son 6 ay: gelir ve gider', 'Önümüzdeki aylarda kart ödemeleri', 'Borç ne zaman biter?'], FOLD_KEY = KEY + '-acik';
function ozetFold() {
  let op = {}; try { op = JSON.parse(localStorage.getItem(FOLD_KEY)) || {}; } catch (e) { }
  $$('#view > .box').forEach(b => { const h = b.firstElementChild; if (!h || h.tagName !== 'H3') return; const t = FOLD.find(f => h.textContent.trim().startsWith(f)); if (!t) return;
    b.classList.add('fold'); if (!op[t]) b.classList.add('shut');
    h.onclick = () => { const open = b.classList.toggle('shut') === false; op[t] = open; try { localStorage.setItem(FOLD_KEY, JSON.stringify(op)); } catch (e) { } }; });
}

function goalSheet() {
  openSheet(`<h2>Aylık birikim hedefi</h2><div class="lbl" style="margin-top:0">Her ay biriktirmek istediğin tutar ₺</div><input class="fld" id="ga" inputmode="decimal" value="${S.goal && S.goal.amt ? fmtN(S.goal.amt) : ''}" placeholder="ör. 10.000">
    <button class="btn" id="gs">Kaydet</button>${S.goal && S.goal.amt ? '<button class="btn sec" id="gx">Hedefi kaldır</button>' : ''}`, box => {
    $('#gs', box).onclick = () => { const v = r2(parseAmount($('#ga', box).value)); if (!(v > 0)) { toast('Tutar gir', true); return; } S.goal = { amt: r2(v) }; save(); closeSheet(); go('ozet'); };
    if ($('#gx', box)) $('#gx', box).onclick = () => { S.goal = null; save(); closeSheet(); go('ozet'); };
  });
}
/* ---------- İŞLEMLER (ay bazında liste) ---------- */
function vIslemler() {
  const arr = S.tx.filter(t => ymOf(t.date) === MONTH).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>${ymLabel(MONTH)} · ${arr.length} kayıt</h3><div class="list">${arr.length ? arr.map(txLine).join('') : '<div class="empty">Bu ay kayıt yok.</div>'}</div></div>
  <div class="mute">Bir kayda dokunarak düzenleyebilir veya silebilirsin. Liste işlem tarihine göredir.</div>`;
  $('#back').onclick = () => go('diger');
  bindRecent();
}

/* ---------- KARTLAR ---------- */
function loanBlock() {
  const ls = S.loans || []; if (!ls.length) return '';
  return ls.map(l => {
    const sch = loanSched(l), done = loanPaidCount(l), tot = l.paid0 + l.count, paidAll = l.paid0 + done, rem = loanRemain(l), nx = sch[0];
    const pct = tot ? paidAll / tot : 0, end = sch.length ? sch[sch.length - 1].date : null;
    return `<div class="box"><div class="cardhead ccard" style="background:#1b2b44">
      <div class="row"><b style="font-size:17px">${esc(l.name)}</b><button class="btn sm" style="background:rgba(255,255,255,.18);color:#fff" data-le="${l.id}">Düzenle</button></div>
      <div class="row" style="margin-top:10px"><div><div style="font-size:12px;opacity:.75">Kalan taksitler toplamı</div><div class="big">${fmtTL0(rem)}</div></div>
      <div style="text-align:right"><div style="font-size:12px;opacity:.75">Aylık taksit</div><div style="font-weight:700">${fmtTL0(l.amount)}</div></div></div></div>
      ${l.closed ? `<div class="hint">Kapatıldı${loanCloseTx(l.id).map(t => ` · ${dLabelY(t.date)} · ${fmtTL(t.amount)} ödendi`).join('')}.</div>` : `<div class="row"><span>${paidAll}/${tot} taksit ödendi</span><span class="mute">${sch.length} kaldı</span></div>
      <div class="bar"><i style="width:${pct * 100}%"></i></div>
      ${nx ? `<table class="st" style="margin-top:8px"><tr><td>Sonraki taksit</td><td>${dLabelY(nx.date)}</td></tr><tr><td>Son taksit</td><td>${ymLabel(ymOf(end))}</td></tr><tr><td>Ödeme yeri</td><td>${esc(payName(l.pay || 'nakit'))}</td></tr></table>` : '<div class="hint">Tüm taksitler ödendi ✓</div>'}`}
      ${l.rate > 0 && !l.tur && sch.length && /konut|mortgage|\bev kredi/i.test(l.name.toLocaleLowerCase('tr')) ? `<div class="hint warn" data-le="${l.id}" style="margin-top:8px">Bu bir konut kredisiyse türünü seç; vergisi farklı olduğu için kalan anapara şu an düşük görünüyor · <b>Düzenle ›</b></div>` : ''}
      <div class="mute" style="margin-top:6px">Taksit günü gelince ödeme kendiliğinden gider olarak kaydedilir (Kredi kategorisi). Tutarı farklı çıkan bir taksiti “Tüm işlemler”den düzeltebilirsin.</div>
    </div>`;
  }).join('');
}
function vKrediler() {
  const ls = S.loans || [], act = ls.filter(l => !l.closed && loanSched(l).length);
  const totRem = ls.reduce((a, l) => a + loanRemain(l), 0), monthly = act.reduce((a, l) => a + l.amount, 0);
  const nexts = act.map(l => ({ l, x: loanSched(l)[0] })).sort((a, b) => a.x.date.localeCompare(b.x.date));
  const end = act.length ? act.map(l => { const sc = loanSched(l); return sc[sc.length - 1].date; }).sort().pop() : null;
  $('#view').innerHTML = (ls.length ? `<div class="kpis">
    <div class="kpi dark" style="grid-column:1/3"><div class="k">Kalan taksitler toplamı</div><div class="n">${fmtTL0(totRem)}</div></div>
    <div class="kpi"><div class="k">Aylık toplam taksit</div><div class="n">${fmtTL0(monthly)}</div></div>
    <div class="kpi"><div class="k">Son taksit</div><div class="n">${end ? ymShort(ymOf(end)) + ' ' + end.slice(0, 4) : '—'}</div></div></div>
    ${nexts.length ? `<div class="box"><h3>Sıradaki taksitler</h3><table class="st">${nexts.map(n => `<tr><td>${esc(n.l.name)}<div class="mute">${dLabelY(n.x.date)}</div></td><td>${fmtTL(n.x.amt)}</td></tr>`).join('')}</table></div>` : ''}` : '')
    + loanBlock()
    + (ls.length ? '' : `<div class="box"><div class="empty">Henüz kredi yok.<br>İhtiyaç, taşıt, konut kredilerini ekle; taksitler her ay kendiliğinden işlensin, kalan borç ve bitiş tarihi görünsün.</div></div>`)
    + `<button class="btn" id="nl">＋ Kredi ekle</button>`;
  $('#nl').onclick = () => loanSheet(null);
  $$('[data-le]').forEach(b => b.onclick = () => loanSheet(b.dataset.le));
}
function loanSheet(id) {
  const l = id ? loan(id) : { name: '', amount: '', count: '', paid0: 0, next: '', day: '', pay: 'nakit' };
  const accts = S.accts || [];
  const nextDef = l.next || ymd(addM(ymOf(today()), 1), +today().slice(8));
  openSheet(`<h2>${id ? 'Krediyi düzenle' : 'Kredi ekle'}</h2>
    <div class="lbl" style="margin-top:0">Ad</div><input class="fld" id="ln" maxlength="120" placeholder="ör. İhtiyaç kredisi – Ziraat" value="${esc(l.name)}">
    <div class="grid2"><div><div class="lbl">Aylık taksit ₺</div><input class="fld" id="la" inputmode="decimal" value="${l.amount ? fmtN(l.amount) : ''}"></div>
    <div><div class="lbl">Toplam taksit sayısı</div><input class="fld" id="lt" inputmode="numeric" placeholder="ör. 24" value="${id ? l.paid0 + l.count : ''}"></div></div>
    <div class="grid2"><div><div class="lbl">Sonraki taksit tarihi</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="lx" value="${id ? loanDate(l, loanPaidCount(l)) : nextDef}"></div>
    <div><div class="lbl">Şimdiye kadar ödenen taksit</div><input class="fld" id="lp" inputmode="numeric" value="${id ? l.paid0 + loanPaidCount(l) : ''}" placeholder="ör. 10"></div></div>
    <div class="lbl">Aylık faiz oranı % (isteğe bağlı)</div><input class="fld" id="lr" inputmode="decimal" placeholder="sözleşmedeki oran, ör. 3,49" value="${l.rate ? fmtN(l.rate) : ''}">
    <div class="lbl">Kredi türü</div><div class="chips" id="ltur"></div><div class="mute" id="lturn" style="margin-top:4px"></div>
    <div class="lbl">Para nereden çıkıyor</div><div class="chips" id="lpay"></div>
    <div class="mute" style="margin-top:6px">Kalan taksit = toplam − ödenen. “Sonraki taksit tarihi”ne henüz ödemediğin ilk taksitin tarihini yaz; taksit her ay o gün işlenir.</div>
    <button class="btn" id="ls">Kaydet</button>
    ${id ? `<button class="btn sec" id="lclose">${l.closed ? 'Yeniden aç' : 'Erken kapattım'}</button><button class="btn danger" id="lx2">Krediyi sil</button>` : ''}`, box => {
    let tur = l.tur || '';
    const dt = () => { $('#ltur', box).innerHTML = [['', 'İhtiyaç, taşıt, diğer'], ['konut', 'Konut'], ['konut2', 'Konut (evim vardı)']].map(([k, n]) => `<button class="chip ${k === tur ? 'on' : ''}" data-k="${k}">${n}</button>`).join('');
      $('#lturn', box).textContent = tur === 'konut' ? 'Faize vergi eklenmez.' : tur === 'konut2' ? 'Krediyi alırken üzerine kayıtlı evin vardıysa faize BSMV (%15) eklenir.' : 'Faize KKDF ve BSMV (toplam %30) eklenir.';
      $$('#ltur .chip', box).forEach(b => b.onclick = () => { tur = b.dataset.k; dt(); }); };
    dt();
    let pay = acct(l.pay) || card(l.pay) ? l.pay : 'nakit';
    const draw = () => { $('#lpay', box).innerHTML = (card(l.pay) ? `<button class="chip ${pay === l.pay ? 'on' : ''}" data-id="${l.pay}">${esc(card(l.pay).name)} ekstresine</button>` : '') + `<button class="chip ${pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Banka</button>` + accts.map(a => `<button class="chip ${a.id === pay ? 'on' : ''}" data-id="${a.id}">${esc(a.name)}</button>`).join(''); $$('#lpay .chip', box).forEach(b => b.onclick = () => { pay = b.dataset.id; draw(); }); };
    draw();
    $('#ls', box).onclick = () => {
      const name = $('#ln', box).value.trim(), amount = r2(parseAmount($('#la', box).value)), tot = parseInt($('#lt', box).value), nx = $('#lx', box).value, p0 = parseInt($('#lp', box).value) || 0;
      if (!(tot >= 1 && tot <= 600)) { toast('Toplam taksit sayısını gir', true); return; }
      if (p0 > tot) { toast('Ödenen taksit toplamdan fazla olamaz', true); return; }
      const cnt = tot - p0, rt = readN($('#lr', box), 'Faiz oranı', parseRate); if (rt === null) return; const rate = l.rate && $('#lr', box).value.trim() === fmtN(l.rate) ? l.rate : Math.min(20, rt);
      if (!name) { toast('Kredinin adını gir', true); return; }
      if (!(amount > 0)) { toast('Aylık taksiti gir', true); return; }
      if (!(cnt >= (id ? 0 : 1) && cnt <= 600)) { toast(id ? 'Kalan taksit sayısını gir' : 'Kalan taksit en az 1 olmalı', true); return; }
      if (!validDate(nx)) { toast('Sonraki taksit tarihini seç', true); return; }
      // Sonraki taksit geçmişteyse bugüne kadarki taksitler gider olarak işlenecek: önce sor
      const T = today(); let past = 0; while (past < cnt && ymd(addM(ymOf(nx), past), +nx.slice(8)) <= T) past++;
      if (past && !(id && l.closed) && !window.confirm(`“Sonraki taksit tarihi” geçmişte (${dLabelY(nx)}). Kaydedersen ${past} taksit (${dLabelY(nx)}${past > 1 ? ' – ' + dLabelY(ymd(addM(ymOf(nx), past - 1), +nx.slice(8))) : ''}) gider olarak işlenecek.\n\nBu taksitleri henüz kaydetmediysen Tamam'a bas. Tarih yanlışsa İptal'e basıp ödemediğin ilk taksitin tarihini yaz.`)) return;
      if (id) {
        let done = loanPaidCount(l);
        // Ödenen sayısı işlenmiş taksitlerden azsa fazlası yanlış işlenmiştir: en yenilerden başlayarak sil
        if (p0 < done) {
          const extra = S.tx.filter(t => t.loan === id).sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id))).slice(0, done - p0);
          const ds = extra.map(t => t.date).sort();
          if (!window.confirm(`Bu krediden ${done} taksit gider olarak işlenmiş, sen ${p0} taksit ödediğini yazdın.\nFazla olan ${extra.length} taksit kaydı (${dLabelY(ds[0])}${ds.length > 1 ? ' – ' + dLabelY(ds[ds.length - 1]) : ''}) silinsin mi?`)) return;
          if (!snapOrAsk(`“${l.name}” kredisinin taksitleri silinmeden önce`)) return;
          const del = new Set(extra.map(t => t.id)); S.tx = S.tx.filter(t => !del.has(t.id)); LP = null; done = loanPaidCount(l);
          // kalan taksit notlarındaki sıra numaralarını yeni plana göre düzelt
          S.tx.filter(t => t.loan === id).sort((a, b) => a.date.localeCompare(b.date)).forEach((t, i) => { t.note = `${name} taksit ${Math.max(0, p0 - done) + i + 1}/${tot}`; });
        }
        // geçmişte kaydedilmiş taksitler kalır; kalan plan yeni bilgilerle baştan kurulur
        const kd = keepDay(nx, l.day); Object.assign(l, { name, amount, pay, rate, tur: tur || undefined, day: kd, paid0: Math.max(0, p0 - done), next: ymd(addM(ymOf(nx), -done), kd), count: done + cnt });
      } else {
        S.loans = S.loans || [];
        S.loans.push({ id: uid(), name, amount, pay, rate, tur: tur || undefined, day: +nx.slice(8), paid0: Math.max(0, p0), next: nx, count: cnt });
      }
      kredCat(); save(); const n = runLoans(); closeSheet(); toast(n ? `Kaydedildi · ${n} taksit işlendi` : 'Kredi kaydedildi'); go('krediler');
    };
    if (id) {
      $('#lclose', box).onclick = () => {
        if (!l.closed) {
          if (loanSched(l).length) { loanCloseSheet(id); return; }
          l.closed = true; save(); closeSheet(); go('krediler'); return; // kalan taksit yok, sorulacak ödeme de yok
        }
        const T = today(), kt = loanCloseTx(id); delete l.closed; const past = loanSched(l).filter(x => x.date <= T).length; l.closed = true;
        const q = [kt.length ? `Kapatırken yazılan ${fmtTL(kt.reduce((t, x) => t + x.amount, 0))} ödeme kaydı silinecek.` : '',
          past ? `Kapalı kaldığı aylardan ${past} taksit geçmiş tarihle gider olarak işlenecek. Bu taksitleri ödediysen Tamam'a bas; ödemediysen İptal'e basıp krediyi düzenle ekranından "Sonraki taksit tarihi"ni güncelle.` : ''].filter(Boolean).join('\n\n');
        if (q && !window.confirm(q)) return;
        if (kt.length && !snapOrAsk(`“${l.name}” kredisi yeniden açılmadan önce`)) return;
        S.tx = S.tx.filter(t => !kt.includes(t)); LP = null;
        delete l.closed; runLoans(); save(); closeSheet(); go('krediler');
        if (kt.length) toast('Kredi yeniden açıldı', false, () => { if (restoreSnapshot()) go('krediler'); });
      };
      $('#lx2', box).onclick = () => {
        const mine = t => t.loan === id || t.lk === id, n = S.tx.filter(mine).length;
        if (!window.confirm('Kredi silinsin mi?')) return;
        if (!snapOrAsk(`“${l.name}” kredisi silinmeden önce`)) return;
        const yc = S.cards.find(c => c.yap && c.yap.loan === id);
        if (yc && window.confirm(`Bu kredi ${yc.name} kartının yapılandırmasından geldi. Kartın borcu yapılandırma öncesi hâline geri gelsin mi?\nTamam: kart borcu geri gelir, işlenmiş taksit kayıtları da silinir · İptal: yalnız kredi silinir`)) { for (const k of Object.keys(yc.per || {})) { delete yc.per[k].yap; delete yc.per[k].fz; } delete yc.yap; delete yc.closed; S.tx = S.tx.filter(t => !mine(t)); IDX = null; MEMO = null; }
        else if (n && window.confirm(`İşlenmiş ${n} ${loanCloseTx(id).length ? 'taksit ve kapatma' : 'taksit'} kaydı da silinsin mi?\nTamam: sil (yanlış girilmiş kredi) · İptal: geçmiş ödemeler giderlerde kalsın`)) S.tx = S.tx.filter(t => !mine(t));
        else S.tx.forEach(t => { if (t.loan === id) delete t.loan; if (t.lk === id) delete t.lk; }); S.loans = S.loans.filter(x => x.id !== id); save(); closeSheet(); go('krediler'); toast('Kredi silindi', false, () => { if (restoreSnapshot()) go('krediler'); });
      };
    }
  });
}
// Erken kapatma ödemesi (lk alanıyla krediye bağlı; taksit sayısına girmez)
const loanCloseTx = id => S.tx.filter(t => t.lk === id);
function loanCloseSheet(id, v0) {
  const l = loan(id), i0 = v0 || { amt: '', date: today(), pay: acct(l.pay) || card(l.pay) ? l.pay : 'nakit' }; let pay = i0.pay;
  openSheet(`<h2>${esc(l.name)} · erken kapatma</h2>
    <div class="mute">Kapatmak için bankaya ödediğin toplam tutarı yaz. ${l.rate > 0 ? `Kalan anapara yaklaşık ${fmtTL0(loanPrin(l))}; banka buna işlemiş faiz ve ücret ekleyebilir.` : `Kalan taksitlerin toplamı ${fmtTL0(loanRemain(l))}; kapatma tutarı genellikle bundan azdır.`}</div>
    <div class="grid2"><div><div class="lbl">Ödenen tutar ₺</div><input class="fld" id="ka" inputmode="decimal" value="${esc(i0.amt)}"></div><div><div class="lbl">Tarih</div><input type="date" min="2000-01-01" max="${today()}" class="fld" id="kd" value="${i0.date}"></div></div>
    <div class="lbl">Para nereden çıktı</div><div class="chips" id="kp"></div>
    <button class="btn" id="ks">Krediyi kapat ve gideri yaz</button>
    <button class="btn sec" id="kn">Ödemeyi zaten kaydettim, yalnız kapat</button>
    <button class="btn sec" id="kc" style="background:none">Vazgeç</button>`, box => {
    const draw = () => { $('#kp', box).innerHTML = (card(l.pay) ? [[l.pay, card(l.pay).name + ' ekstresine']] : []).concat([['nakit', 'Nakit / Banka']], (S.accts || []).map(a => [a.id, a.name])).map(([k, n]) => `<button class="chip ${k === pay ? 'on' : ''}" data-id="${k}">${esc(n)}</button>`).join(''); $$('#kp .chip', box).forEach(b => b.onclick = () => { pay = b.dataset.id; draw(); }); };
    draw();
    const close = tx => {
      const date = $('#kd', box) ? $('#kd', box).value : tx.date;
      if (!validDate(date) || date > today()) { toast('Geçerli bir tarih seç (bugünden ileri olamaz)', true); return; }
      // Kapatma tarihinden sonraya kendiliğinden işlenmiş taksitler ödenmemiştir
      const ex = S.tx.filter(t => t.loan === id && t.date > date), ds = ex.map(t => t.date).sort();
      const del = ex.length > 0 && window.confirm(`Kapatma tarihinden (${dLabelY(date)}) sonra ${ex.length} taksit gider olarak işlenmiş (${dLabelY(ds[0])}${ds.length > 1 ? ' – ' + dLabelY(ds[ds.length - 1]) : ''}).\nTamam: bu taksitleri sil (ödemedin) · İptal: kalsın`);
      if (!snapOrAsk(`“${l.name}” kredisi kapatılmadan önce`)) return;
      if (del) { S.tx = S.tx.filter(t => !ex.includes(t)); LP = null; }
      if (tx) S.tx.push(Object.assign({ id: uid(), kind: 'gider', cat: kredCat().id, inst: 1, note: `${l.name} erken kapatma`, lk: id }, tx));
      l.closed = true; save(); closeSheet(); go('krediler');
      toast(tx ? `Kredi kapatıldı · ${fmtTL(tx.amount)} gider yazıldı` : 'Kredi kapatıldı', false, () => { if (restoreSnapshot()) go('krediler'); });
    };
    $('#kc', box).onclick = () => loanSheet(id);
    $('#kn', box).onclick = () => close(null);
    $('#ks', box).onclick = () => {
      const amt = $('#ka', box).value, amount = r2(parseAmount(amt)), date = $('#kd', box).value, ac = acct(pay);
      if (!(amount > 0 && amount < 1e12)) { toast('Ödediğin tutarı gir (ör. 45.250,50)', true); return; }
      if (!validDate(date) || date > today()) { toast('Geçerli bir tarih seç (bugünden ileri olamaz)', true); return; }
      const dup = S.tx.find(t => t.kind === 'gider' && !t.loan && t.pay === pay && t.date === date && Math.abs(t.amount - amount) < 0.005);
      if (dup && !window.confirm(`Aynı gün aynı tutarda bir gider zaten var: ${catName(dup.cat)} ${fmtTL(dup.amount)}${dup.note ? ' · ' + dup.note : ''}.\nTamam: yine de yaz · İptal: geri dön (“Ödemeyi zaten kaydettim”i seçebilirsin)`)) return;
      if (ac && ac.openDate && date < ac.openDate) abAsk(ac, date, 'yalnız o ayın giderine girer', ab => close(Object.assign({ amount, date, pay }, ab ? { ab: true } : {})), () => loanCloseSheet(id, { amt, date, pay }));
      else close({ amount, date, pay });
    };
  });
}
function payTxs(id) {
  return S.tx.filter(t => t.pay === id || t.card === id || t.from === id).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
function payTxSheet(id) {
  const k = card(id), ac = acct(id), all = payTxs(id), arr = all.slice(0, 400);
  let lastM = '';
  const rows = arr.map(t => { const m = ymOf(t.date), h = m !== lastM ? `<div class="lbl">${ymLabel(m)}</div>` : ''; lastM = m; return h + txLine(t); }).join('');
  openSheet(`<h2>${esc((k || ac || {}).name || '')} · kayıtlar (${all.length})</h2>
    <div class="mute" style="margin-bottom:6px">Düzeltmek ya da silmek için kayda dokun.${all.length > arr.length ? ` En yeni ${arr.length} kayıt gösteriliyor; eskiler Diğer › Tüm işlemler'de.` : ''}</div>
    <div class="list">${rows || '<div class="empty">Bu hesaba kayıt girilmemiş.</div>'}</div>`, box => $$('[data-tx]', box).forEach(el => el.onclick = () => { closeSheet(); editTx(el.dataset.tx); }));
}
function acctBlock() {
  const cur = ymOf(today());
  return (S.accts || []).map(a => {
    const bal = acctBal(a, today()), est = acctInterest(a, cur), prev = addM(cur, -1), estPrev = acctInterest(a, prev), postedPrev = postedInterest(a, prev);
    const partialPrev = postedPrev && postedPrev.date < ymd(prev, dim(prev));
    const fzYm = (!postedPrev && estPrev) || partialPrev ? prev : cur;
    return `<div class="box"><div class="cardhead" style="background:#334155">
      <div class="row"><b style="font-size:17px">${esc(a.name)}</b><button class="btn sm" style="background:rgba(255,255,255,.18);color:#fff" data-ae="${a.id}">Düzenle</button></div>
      <div class="row" style="margin-top:10px"><div><div style="font-size:12px;opacity:.75">Bakiye</div><div class="big" style="color:${bal < 0 ? '#fca5a5' : '#fff'}">${fmtTL(bal)}</div></div>
      ${a.limit ? `<div style="text-align:right"><div style="font-size:12px;opacity:.75">Kalan esnek hesap limiti</div><div style="font-weight:700">${a.limit + Math.min(0, bal) < 0 ? '<span style="color:#fca5a5">Limit aşıldı</span>' : fmtTL0(a.limit + Math.min(0, bal))}</div></div>` : ''}</div></div>
      <table class="st"><tr><td>${ymLabel(cur)} faizi: şu ana kadar</td><td class="${est ? 'red' : ''}">${fmtTL(est)}</td></tr>
      ${(() => { const T = today(), rest = dim(cur) - +T.slice(8), b = acctBal(a, T), proj = r2(est + (b < 0 ? -b * (a.rate || 0) / 100 / 30 * 1.3 * rest : 0)), pc = postedInterest(a, cur); return `<tr><td>${ymLabel(cur)} faizi: ay sonu tahmini</td><td class="${proj ? 'red' : ''}">${fmtTL(proj)}</td></tr>${pc ? `<tr><td>${ymLabel(cur)} faizi: kaydedilen</td><td>${fmtTL(pc.amount)}</td></tr>` : ''}`; })()}
      ${estPrev || postedPrev ? `<tr><td>${ymLabel(prev)} faizi ${postedPrev ? '(kaydedildi)' : '(tahmini)'}</td><td>${fmtTL(postedPrev ? postedPrev.amount : estPrev)}</td></tr>` : ''}</table>
      ${(() => { const tx = payTxs(a.id); return `<div class="lbl">Son kayıtlar</div><div class="list">${tx.length ? tx.slice(0, 5).map(txLine).join('') : '<div class="empty">Bu hesaba kayıt girilmemiş.</div>'}</div>${tx.length > 5 ? `<button class="link" data-ah="${a.id}">Tüm kayıtlar (${tx.length}) ›</button>` : ''}`; })()}
      <div class="grid2" style="margin-top:10px"><button class="btn sm sec" data-dep="${a.id}">Para yatır</button><button class="btn sm sec" data-fz="${a.id}|${fzYm}">Faizi kaydet</button></div>
      <div class="mute" style="margin-top:8px">Aylık %${fmtN(a.rate)} + vergilerle hesaplanır. Banka ekstresindeki gerçek faizi “Faizi kaydet”le girersen tahminin yerine o sayılır.</div>
    </div>`;
  }).join('');
}
function acctSheet(id) {
  const a = id ? acct(id) : { name: 'Esnek hesap', limit: '', rate: 4.08, open: '', openDate: today() }, cur = id ? acctBal(a, today()) : 0;
  openSheet(`<h2>${id ? 'Hesabı düzenle' : 'Esnek hesap (KMH) ekle'}</h2>
    <div class="lbl" style="margin-top:0">Ad</div><input class="fld" id="hn" maxlength="120" value="${esc(a.name)}">
    <div class="grid2"><div><div class="lbl">Esnek hesap limiti ₺</div><input class="fld" id="hl" inputmode="decimal" value="${a.limit ? fmtN(a.limit) : ''}"></div>
    <div><div class="lbl">Aylık faiz %</div><input class="fld" id="hr" inputmode="decimal" value="${fmtN(a.rate)}"></div></div>
    ${id ? `<div class="lbl">Şu anki bakiye ₺</div><input class="fld" id="hb" inputmode="text" value="${fmtN(cur)}">
    <div class="mute" style="margin-top:4px">Değiştirirsen fark açılış bakiyesine eklenir; kayıtların ikinci kez sayılmaz. Girmeyi unuttuğun kayıtlar yüzünden farklıysa Kartlar › Durumu eşitle daha doğru olur.</div>
    <button class="link" id="hopen" style="margin-top:6px">Açılış: ${fmtTL(a.open)} · ${dLabelY(a.openDate || today())} · Düzelt ›</button>` : ''}
    <div class="grid2" id="hog" ${id ? 'hidden' : ''}><div><div class="lbl">${id ? 'Açılış bakiyesi ₺' : 'Şu anki bakiye ₺'}</div><input class="fld" id="ho" inputmode="text" placeholder="Eksideysen başına − koy" value="${a.open !== '' ? fmtN(a.open) : ''}"></div>
    <div><div class="lbl">${id ? 'Açılış tarihi' : 'Bakiye tarihi'}</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="hd" value="${a.openDate || today()}"></div></div>
    <div class="mute" style="margin-top:6px">Faiz oranını bankanın uygulamasından bak (KMH için yasal üst sınır her ay değişir). Bakiye, bu tarihte ve sonrasında girdiğin kayıtlarla güncellenir; bakiyeye zaten yansımış harcamaları ayrıca girme.</div>
    <button class="btn" id="hs">Kaydet</button>${id ? '<button class="btn danger" id="hx">Hesabı sil</button>' : ''}`, box => {
    $('#hs', box).onclick = () => {
      const name = $('#hn', box).value.trim(); if (!name) { toast('Ad gir', true); return; }
      const limit = readN($('#hl', box), 'Limit'); if (limit === null) return;
      const rate = readN($('#hr', box), 'Faiz oranı', parseRate); if (rate === null) return;
      const signed = v => { v = v.trim(); return parseAmount(v.replace(/^[-−]\s*/, '')) * (/^[-−]/.test(v) ? -1 : 1); };
      const ob = readN($('#ho', box), id ? 'Açılış bakiyesi' : 'Bakiye', signed); if (ob === null) return;
      const nb = id ? readN($('#hb', box), 'Şu anki bakiye', signed) : 0; if (nb === null) return;
      const od = $('#hd', box).value || today(), rec = { name, limit, rate, open: r2(ob), openDate: od };
      if (id) {
        const opened = Math.abs(rec.open - a.open) > 0.004 || od !== a.openDate;
        if (!opened) { rec.open = a.open; if (Math.abs(nb - cur) > 0.004) rec.open = r2(a.open + nb - cur); }
      }
      if (id) Object.assign(a, rec); else { S.accts = S.accts || []; S.accts.push(Object.assign({ id: uid() }, rec)); }
      save(); closeSheet(); vKartlar();
    };
    if (id) $('#hopen', box).onclick = () => { $('#hog', box).hidden = false; $('#hopen', box).hidden = true; $('#hb', box).disabled = true; };
    if (id) $('#hx', box).onclick = () => {
      if (!window.confirm('Hesap silinsin mi? Bu hesaptan yapılan harcama ve ödemeler geçmişte kalır, nakitten yapılmış sayılır; hesaba para yatırma kayıtları silinir.')) return;
      if (!snapOrAsk(`“${a.name}” hesabı silinmeden önce`)) return;
      const nb = nkBal();
      S.tx.forEach(t => { if (t.kind === 'transfer') { if (t.from === id) delete t.from; if (t.pay === id) t.pay = 'nakit'; } });
      S.tx = S.tx.filter(t => !(t.kind === 'transfer' && t.pay === 'nakit' && !t.from)); // nakit ↔ silinen hesap
      S.tx.forEach(t => { if (t.pay === id) t.pay = 'nakit'; });
      (S.loans || []).forEach(l => { if (l.pay === id) l.pay = 'nakit'; });
      S.recur.forEach(r => { if (r.pay === id) r.pay = 'nakit'; });
      S.accts = S.accts.filter(x => x.id !== id); setNk(nb);
      if (form.pay === id) form.pay = 'nakit';
      save(); closeSheet(); vKartlar(); toast('Hesap silindi', false, () => { if (restoreSnapshot()) go('kartlar'); });
    };
  });
}
function depositSheet(id, v0) {
  const a = acct(id), i0 = v0 || { amt: '', date: today() };
  openSheet(`<h2>${esc(a.name)} · para yatır</h2>
    <div class="mute">Kendi paranı bu hesaba aktarman (borcu kapatma). Gelir olarak sayılmaz.</div>
    <div class="grid2"><div><div class="lbl">Tutar ₺</div><input class="fld" id="da" inputmode="decimal" value="${esc(i0.amt)}"></div><div><div class="lbl">Tarih</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="dd" value="${i0.date}"></div></div>
    <button class="btn" id="ds">Kaydet</button>`, box => {
    $('#ds', box).onclick = () => {
      const amt = $('#da', box).value, v = r2(parseAmount(amt)); if (!(v > 0)) { toast('Tutar gir', true); return; }
      const date = validDate($('#dd', box).value) ? $('#dd', box).value : today(), early = !!a.openDate && date < a.openDate;
      const put = ab => {
        S.tx.push(Object.assign({ id: uid(), kind: 'transfer', amount: v, date, cat: null, pay: id, inst: 1, note: 'Hesaba para yatırma' }, ab ? { ab: true } : {}));
        save(); closeSheet(); toast(early && !ab ? 'Kaydedildi · bakiyede zaten vardı, bakiye değişmedi' : 'Kaydedildi'); vKartlar();
      };
      if (early) abAsk(a, date, 'yalnız listede görünür', put, () => depositSheet(id, { amt, date })); else put(false);
    };
  });
}
function interestSheet(id, ym) {
  const a = acct(id), ex = postedInterest(a, ym), est = acctInterest(a, ym);
  openSheet(`<h2>${esc(a.name)} · ${ymLabel(ym)} faizi</h2>
    <div class="mute">Tahmin: ${fmtTL(est)}. Bankanın hesap özetindeki tutar farklıysa onu yaz.</div>
    <div class="grid2"><div><div class="lbl">Faiz + vergiler ₺</div><input class="fld" id="fa" inputmode="decimal" value="${fmtN(ex ? ex.amount : est)}"></div><div><div class="lbl">İşlem tarihi</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="fd" value="${ex ? ex.date : (ym === ymOf(today()) ? today() : ymd(ym, dim(ym)))}"></div></div>
    <button class="btn" id="fs">${ex ? 'Güncelle' : 'Faizi kaydet'}</button>`, box => {
    $('#fs', box).onclick = () => {
      const v = r2(parseAmount($('#fa', box).value));
      if (!(v > 0)) { if (ex) { S.tx = S.tx.filter(t => t !== ex); save(); closeSheet(); toast('Faiz kaydı kaldırıldı'); vKartlar(); return; } toast('Faiz tutarı gir (0\'dan büyük)', true); return; }
      const fd = $('#fd', box).value; const rec = { kind: 'gider', amount: r2(v), date: validDate(fd) ? fd : (ym === ymOf(today()) ? today() : ymd(ym, dim(ym))), cat: faizCat().id, pay: id, inst: 1, note: `${a.name} faizi ${ymShort(ym)}`, faiz: ym };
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
  if ($('#esB')) $('#esB').onclick = () => syncSheet();
  if ($('#avB')) $('#avB').onclick = () => advanceSheet();
  $$('[data-ah]').forEach(b => b.onclick = () => payTxSheet(b.dataset.ah));
  $$('#view [data-tx]').forEach(el => el.onclick = () => editTx(el.dataset.tx));

}
function vKartlar() {
  const topBtns = S.cards.length || (S.accts || []).length ? `<div class="grid2" style="margin-bottom:12px"><button class="btn sec" style="margin:0" id="esB">Durumu eşitle</button>${S.cards.length ? '<button class="btn sec" style="margin:0" id="avB">Nakit avans</button>' : ''}</div>` : '';
  const addBtns = `<div class="grid2"><button class="btn sec" id="nc">＋ Kart ekle</button><button class="btn sec" id="na2">＋ Esnek hesap (KMH)</button></div>`;
  if (!S.cards.length) {
    $('#view').innerHTML = topBtns + acctBlock() + `<div class="box"><div class="empty">Henüz kredi kartı yok.<br>Kartlarını ekleyince ekstre, taksit ve son ödeme takibi burada görünür.</div>${addBtns}</div>`;
    $('#nc').onclick = () => cardSheet(null, () => vKartlar()); bindAccts(); return;
  }
  const items = cardItems();
  $('#view').innerHTML = topBtns + acctBlock() + S.cards.map(c => {
    const o = openStmt(c);
    const prev = addM(o, -1);
    const st = ym => items.filter(x => x.c === c && x.stmt === ym);
    const sum = arr => arr.reduce((a, x) => a + x.amt, 0);
    const prevSum = sum(st(prev)), openSum = sum(st(o));
    const future = items.filter(x => x.c === c && x.stmt > o);
    const debt = cardDebt(c);
    const pastAll = cardStmts(c).filter(ym => ym < prev && !isPaid(c, ym));
    const pastOpen = pastAll.slice(-3), pastMore = pastAll.length - pastOpen.length;
    const row = (ym, bold) => { const [cls, lab] = stmtState(c, ym), tot = stmtTotal(c, ym), rem = stmtRemain(c, ym), pa = payRaw(c, ym), preS = st(ym).filter(x => x.pre).reduce((a, x) => a + x.amt, 0);
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #edf0f4">
        <div>${bold ? `<b>${ymLabel(ym)} ekstresi</b>` : ymLabel(ym)} <span class="tag ${cls}">${lab}</span><div class="s mute">Son ödeme ${dLabel(dueDate(c, ym))}${pa ? ` · ödenen ${fmtTL(pa)}` : ''}${preS ? ` · önceden ödenmiş ${fmtTL(preS)}` : ''}${dvOut(c, ym) ? ` · ${fmtTL0(dvOut(c, ym))} sonraki aya geçti` : ''}</div>${(() => { const src = addM(ym, -1), e = dvIn(c, ym) && ym >= addM(o, -1) && !(c.per && c.per[ym] && c.per[ym].paid === true) && !cardFaizDone(c, src) ? cardFaizEst(c, src) : null; return e && e.amt >= 0.01 ? `<button class="link amb" data-kfz="${c.id}|${src}">Faiz eklenmedi · tahmini ${fmtTL(e.amt)} ›</button>` : ''; })()}</div>
        <div style="text-align:right"><div class="v">${fmtTL(tot)}</div>${rem > 0 && rem < tot ? `<div class="s red">kalan ${fmtTL(rem)}</div>` : ''}<div class="acts">${ym <= o && rem > 0 ? `<button class="btn sm" data-pay="${c.id}|${ym}">Öde</button>` : ''}<button class="link" data-st="${c.id}|${ym}|t">Tarih ›</button></div></div></div>`; };
    const fmonths = [...new Set(future.map(x => x.stmt))].sort().slice(0, 4);
    return `<div class="box">
      <div class="cardhead ccard" style="background:linear-gradient(135deg, ${c.color} 0%, ${c.color} 55%, rgba(0,0,0,.35) 140%), ${c.color}">
        <div class="row"><div style="display:flex;align-items:center;gap:10px;min-width:0"><span class="chipg"></span><b style="font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</b>${c.closed ? '<span style="font-size:11px;background:rgba(255,255,255,.2);padding:2px 7px;border-radius:9px;flex:none">Kapalı</span>' : ''}</div><button class="btn sm" style="background:rgba(255,255,255,.18);color:#fff" data-edit="${c.id}">Düzenle</button></div>
        <div class="row" style="margin-top:10px"><div><div style="font-size:12px;opacity:.75">Toplam borç</div><div class="big">${fmtTL0(debt)}</div>${idx().credit[c.id] ? `<div style="font-size:12px;color:#86efac">Alacak (fazla ödeme) ${fmtTL(idx().credit[c.id])}</div>` : ''}</div>
        ${c.limit && !c.closed ? `<div style="text-align:right"><div style="font-size:12px;opacity:.75">Kullanılabilir</div><div style="font-weight:700">${fmtTL0(c.limit - debt + (idx().credit[c.id] || 0))}</div></div>` : ''}</div>
        ${c.limit && !c.closed ? `<div class="cbar"><i style="width:${Math.max(0, Math.min(100, debt / c.limit * 100))}%"></i></div><div style="font-size:11.5px;opacity:.75;margin-top:3px">Limitin %${Math.round(Math.max(0, debt / c.limit * 100))}${ek(Math.max(0, debt / c.limit * 100))} dolu${debt > c.limit + 0.004 ? ' · <b style="color:#fecaca">limit aşıldı</b>' : ''} · limit ${fmtTL0(c.limit)}</div>` : ''}
        ${(() => { const T = today(), nx = cardStmts(c).filter(y => stmtRemain(c, y) > 0.004 && sonGun(c, y) >= T)[0]; return nx ? `<div class="cnext" ${nx <= o ? `data-pay="${c.id}|${nx}" style="cursor:pointer"` : ''}>Sıradaki son ödeme <b>${dLabel(sonGunG(c, nx))}</b> · ${fmtTL0(stmtRemain(c, nx))}${nx === o ? ' (ekstre henüz kesilmedi)' : ''}${nx <= o ? ' · <b>Öde ›</b>' : ''}</div>` : ''; })()}
      </div>
      ${pastMore > 0 ? `<button class="link red" data-det="${c.id}">${pastMore} eski ödenmemiş ekstre daha ›</button>` : ''}
      ${pastOpen.map(ym => row(ym, true)).join('')}
      ${prevSum || stmtTotal(c, prev) > 0.004 || payRaw(c, prev) ? row(prev, true) : ''}
      ${row(o, true)}
      ${(() => { const shown = new Set([prev, o].concat(pastOpen)), fs = []; for (let k = 2; k <= 7; k++) { const src = addM(o, -k), nx = addM(src, 1); if (shown.has(nx) || cardFaizDone(c, src) || yapDone(c, src) || !dvOut(c, src)) continue; const e = cardFaizEst(c, src); if (e && e.amt >= 0.01) fs.push(`<button class="link amb" data-kfz="${c.id}|${src}" style="display:block;margin-top:4px">${ymLabel(src)} devrinin faizi eklenmedi · tahmini ${fmtTL(e.amt)} ›</button>`); } return fs.join(''); })()}
      <button class="link" data-det="${c.id}" style="margin-top:6px">Süren taksitler ve ekstre ayrıntısı ›</button>
      <button class="link" data-ch="${c.id}" style="margin-top:6px;display:block">Harcamalar ve ödemeler (${payTxs(c.id).length}) ›</button>
      ${debt > 0.004 ? `<button class="link" data-yap="${c.id}" style="margin-top:6px;display:block">Borcu yapılandır (krediye çevir) ›</button>` : c.yap ? `<div class="mute" style="margin-top:6px">${dLabelY(c.yap.date)} tarihinde ${fmtTL(c.yap.amt)} borç yapılandırıldı${loan(c.yap.loan) ? `: ${esc(loan(c.yap.loan).name)}` : ''}.</div>` : ''}
    </div>`;
  }).join('') + addBtns + `
  <div class="mute" style="margin-top:10px">Banka bir ayın kesim veya son ödeme tarihini kaydırdıysa ekstrenin yanındaki “Tarih ›”e dokun. Harcamalar yeni tarihe göre doğru ekstreye kendiliğinden geçer.</div>`;
  $('#nc').onclick = () => cardSheet(null, () => vKartlar()); bindAccts();
  $$('[data-edit]').forEach(b => b.onclick = () => cardSheet(b.dataset.edit, () => vKartlar()));
  $$('[data-st]').forEach(b => b.onclick = () => { const [id, ym, t] = b.dataset.st.split('|'); stmtSheet(id, ym); if (t) setTimeout(() => { const f = $('#sc'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } }, 50); });
  $$('[data-det]').forEach(b => b.onclick = () => cardDetail(b.dataset.det));
  $$('[data-ch]').forEach(b => b.onclick = () => payTxSheet(b.dataset.ch));
  $$('[data-yap]').forEach(b => b.onclick = () => yapSheet(b.dataset.yap));
  $$('[data-pay]').forEach(b => b.onclick = () => { const [id, ym] = b.dataset.pay.split('|'); paySheet(card(id), ym); });
  $$('[data-kfz]').forEach(b => b.onclick = () => { const [id, ym] = b.dataset.kfz.split('|'); faizSheet(card(id), ym); });
}
function stmtSheet(id, ym) {
  const c = card(id);
  const items = cardItems().filter(x => x.c === c && x.stmt === ym);
  const p = (c.per && c.per[ym]) || {};
  const paid = isPaid(c, ym), tot = stmtTotal(c, ym), pa = payRaw(c, ym), rem = stmtRemain(c, ym), ya = yapAmt(c, ym), on = onAmt(c, ym), carried = r2(payAmt(c, ym) - ya - on - Math.min(pa, tot));
  const pays = S.tx.filter(t => t.kind === 'odeme' && t.card === c.id && t.stmt === ym);
  openSheet(`<h2>${esc(c.name)} · ${ymLabel(ym)} ekstresi</h2>
    <table class="st"><tr><td>Ekstre tutarı</td><td>${fmtTL(tot)}</td></tr><tr><td>Ödenen</td><td class="grn">${fmtTL(pa)}</td></tr>${on ? `<tr><td>Uygulamadan önce ödenen</td><td class="grn">${fmtTL(on)}</td></tr>` : ''}${ya > 0.004 ? `<tr><td>Yapılandırılıp krediye taşınan</td><td>${fmtTL(ya)}</td></tr>` : ''}${dvIn(c, ym) ? `<tr><td>…içinde önceki ekstreden devreden</td><td>${fmtTL(dvIn(c, ym))}</td></tr>` : ''}${carried > 0.004 ? `<tr><td>Önceki fazla ödemeden</td><td class="grn">${fmtTL(carried)}</td></tr>` : ''}${dvOut(c, ym) ? `<tr><td>Sonraki ekstreye geçen</td><td>${fmtTL(dvOut(c, ym))}</td></tr>` : ''}<tr><td><b>Kalan</b></td><td class="${rem ? 'red' : ''}">${fmtTL(rem)}</td></tr></table>
    ${pays.map(t => `<div class="it" style="display:flex;justify-content:space-between;padding:6px 0"><span class="mute">${dLabel(t.date)} · ${esc(den(payName(t.pay)))} ödeme</span><span>${fmtTL(t.amount)} <button class="link red" data-dp="${t.id}">sil</button></span></div>`).join('')}
    ${rem > 0 && ym <= addM(openStmt(c), 0) ? '<button class="btn" id="sPay">Ödeme yap</button>' : ''}
    <div class="lbl">Tarihler</div>
    <div class="grid2"><div><div class="lbl" style="margin-top:0">Kesim tarihi</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="sc" value="${cutDate(c, ym)}"></div>
    <div><div class="lbl" style="margin-top:0">Son ödeme</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="sd" value="${dueDate(c, ym)}"></div></div>
    <div class="mute" style="margin-top:6px">${p.cut || p.due ? 'Bu ay için özel tarih girilmiş.' : 'Varsayılan günlerden hesaplandı. Bankanın bildirdiği tarih farklıysa değiştir.'}</div>
    ${ym >= openStmt(c) ? '' : `<div class="row" style="margin-top:12px"><span>Ödendi say (para çıkışı kaydetmeden)<div class="mute">Uygulamayı kullanmaya başlamadan önce ödenmiş ekstreler için</div></span><input type="checkbox" id="sp" ${p.paid === true ? 'checked' : ''} style="width:22px;height:22px;flex:none"></div>`}
    <button class="btn sec" id="ss">Kaydet</button>
    ${p.cut || p.due ? '<button class="btn sec" id="sr">Varsayılan tarihlere dön</button>' : ''}
    <div class="lbl">Bu ekstredeki hareketler · ${fmtTL(items.filter(x => !x.pre).reduce((a, x) => a + x.amt, 0))}</div>
    <div class="list">${items.length ? items.sort((a, b) => a.tx.date.localeCompare(b.tx.date)).map(x => `<div class="it"><div class="l"><div class="t">${esc(itemName(x.tx))}${x.tx.note ? ' · ' + esc(x.tx.note) : ''}</div><div class="s">${dLabel(x.tx.date)}${x.n > 1 ? ` · taksit ${x.i}/${x.n}` : ''}${x.pre ? ' · önceden ödendi' : ''}</div></div><div class="v">${fmtTL(x.amt)}</div></div>`).join('') : '<div class="empty">Hareket yok.</div>'}</div>`, box => {
    $('#ss', box).onclick = () => {
      const cut = $('#sc', box).value, due = $('#sd', box).value;
      if (!cut || !due) { toast('Tarihleri gir', true); return; }
      if (due < cut) { toast('Son ödeme kesimden önce olamaz', true); return; }
      if (![addM(ym, -1), ym, addM(ym, 1)].includes(ymOf(cut))) { toast(`Kesim tarihi ${ymLabel(ym)} civarında olmalı`, true); return; }
      const defDue = dueDate(Object.assign({}, c, { per: {} }), ym);
      setPer(c, ym, { cut: cut === ymd(ym, c.cut) ? undefined : cut, due: due === defDue ? undefined : due, paid: $('#sp', box) && $('#sp', box).checked ? true : undefined });
      save(); closeSheet(); toast('Ekstre güncellendi'); go(TAB);
    };
    if ($('#sr', box)) $('#sr', box).onclick = () => { setPer(c, ym, { cut: undefined, due: undefined }); save(); closeSheet(); go(TAB); };
    if ($('#sPay', box)) $('#sPay', box).onclick = () => paySheet(c, ym);
    $$('[data-dp]', box).forEach(b => b.onclick = () => { if (window.confirm('Bu ödeme kaydı silinsin mi?')) { S.tx = S.tx.filter(t => t.id !== b.dataset.dp); save(); go(TAB); stmtSheet(id, ym); } });
  });
}
function paySheet(c, ym, remOv, dateOv) {
  const rem = remOv || stmtRemain(c, ym), accts = S.accts || [];
  let from = 'nakit';
  openSheet(`<h2>${esc(c.name)} · ${ymLabel(ym)} ekstresi</h2><div class="mute" style="margin:-6px 0 8px">Son ödeme ${dLabelY(dueDate(c, ym))} · kalan ${fmtTL(rem)}</div>
    <div class="lbl" style="margin-top:0">Tutar ₺</div><input class="fld" id="pa" inputmode="decimal" value="${fmtN(rem)}">
    <div class="chips" style="margin-top:8px"><button class="chip" data-f="1">Tamamı</button><button class="chip" data-a="1">Asgari (%${asgOran(c) * 100}, tahmini)</button></div>
    <div class="lbl">Para nereden çıktı</div><div class="chips" id="pf"></div>
    <div class="lbl">Tarih</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="pd" value="${dateOv && dateOv < today() ? dateOv : today()}">
    <div class="mute" style="margin-top:6px">Asgari oran kart limitine göre: ${ASG_TXT}. Kesin tutar ekstrende yazar. Ödemediğin kısım son ödeme gününden sonra bir sonraki ekstreye geçer; uygulama oraya eklenecek faizi önerir.</div>
    <div id="pc"></div>
    <button class="btn" id="ps">Ödemeyi kaydet</button>`, box => {
    const draw = () => { $('#pf', box).innerHTML = `<button class="chip ${from === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Banka</button>` + accts.map(a => `<button class="chip ${a.id === from ? 'on' : ''}" data-id="${a.id}">${esc(a.name)} (${fmtTL0(acctBal(a, today()))})</button>`).join('');
      $$('#pf .chip', box).forEach(b => b.onclick = () => { from = b.dataset.id; draw(); }); };
    draw();
    $$('[data-f]', box).forEach(b => b.onclick = () => $('#pa', box).value = fmtN(r2(rem * +b.dataset.f)));
    $$('[data-a]', box).forEach(b => b.onclick = () => { $('#pa', box).value = fmtN(Math.max(0, r2(Math.min(rem, asgTutar(c, ym) - (payAmt(c, ym) - Math.max(0, yapAmt(c, ym))))))); cost(); });
    // Kısmi ödemenin bedeli: kalan kısma gelecek ay faizi ve hep asgari ödenirse borcun süresi
    const cost = () => { const v = r2(parseAmount($('#pa', box).value)), left = r2(rem - v), el = $('#pc', box); if (!el) return; if (!(v > 0) || left < 1) { el.innerHTML = ''; return; }
      const mr = cardRate(c, stmtTotal(c, ym))[0] * 1.3 / 100, o = asgOran(c); let b = left, n = 0, ti = 0; while (b > 1 && n < 600) { const it = b * mr; ti += it; b += it; b -= Math.max(Math.min(b, 100), b * o); n++; }
      el.innerHTML = `<div class="hint warn" style="margin-top:8px">Kalan tutar (${fmtTL0(left)}) için sonraki ekstreye ~${fmtTL0(left * mr)} faiz ve vergi eklenir. Hep asgari ödersen bu borç ~${n >= 600 ? '50 yılda bile' : n + ' ayda'} biter, ~${fmtTL0(ti)} faiz ödersin; karta harcamaya devam edersen hiç bitmez.</div>`; };
    $('#pa', box).oninput = cost;
    $('#ps', box).onclick = () => {
      const v = r2(parseAmount($('#pa', box).value)); if (!(v > 0)) { toast('Tutar gir', true); return; }
      const date = validDate($('#pd', box).value) ? $('#pd', box).value : today(), lim = addM(openStmt(c), 24);
      S.tx.push({ id: uid(), kind: 'odeme', amount: r2(v), date, cat: null, pay: from, card: c.id, stmt: ym, inst: 1, note: `${c.name} ${ymShort(ym)} ekstresi` });
      const low = !remOv && ym < openStmt(c) && payAmt(c, ym) - Math.max(0, yapAmt(c, ym)) + v < asgTutar(c, ym) - 0.01;
      save(); settlePays(); closeSheet(); toast(v > rem + 0.01 ? `Ekstre ödendi ✓ · fazlası (${fmtTL(r2(v - rem))}) karta alacak olarak geçti` : v >= rem - 0.01 ? 'Ekstre ödendi ✓' : low ? `Asgarinin altında ödemiş olabilirsin: kalan ${fmtTL(r2(rem - v))} için faiz, asgarinin ödenmeyen kısmı için gecikme faizi işler; kart kullanıma kapanabilir` : `Kısmi ödeme · kalan ${fmtTL(r2(rem - v))} son ödeme gününden sonra sonraki ekstreye geçer`, low); go(TAB);
    };
  });
}
function cardDetail(id) {
  const c = card(id), o = openStmt(c);
  const items = cardItems().filter(x => x.c === c);
  const running = S.tx.filter(t => ((t.pay === id && t.kind === 'gider') || t.from === id) && t.inst > 1).map(t => {
    const its = items.filter(x => x.tx === t), left = its.filter(x => x.stmt >= o);
    return { t, left: left.length, rest: left.reduce((a, x) => a + x.amt, 0), per: its[1] ? its[1].amt : t.amount / t.inst, end: its[its.length - 1].stmt };
  }).filter(r => r.left > 0).sort((a, b) => b.rest - a.rest);
  const stmts = cardStmts(c).slice().reverse().slice(0, 14);
  openSheet(`<h2>${esc(c.name)}</h2>
    <div class="lbl" style="margin-top:0">Süren taksitler (${running.length})</div>
    <div class="list">${running.length ? running.map(r => `<div class="it"><div class="l"><div class="t">${esc(itemName(r.t))}${r.t.note ? ' · ' + esc(r.t.note) : ''}</div><div class="s">${fmtTL(r.t.amount)} · ${r.t.inst} taksit · aylık ${fmtTL(r.per)} · ${r.left} kaldı (son: ${ymShort(r.end)} ${r.end.slice(0, 4)})</div></div><div class="v">${fmtTL(r.rest)}</div></div>`).join('') : '<div class="empty">Süren taksit yok.</div>'}</div>
    <div class="lbl">Ekstreler</div>
    <table class="st">${stmts.map(ym => { const v = stmtTotal(c, ym); const [cl, lb] = stmtState(c, ym); return `<tr><td>${ymLabel(ym)} <span class="tag ${cl}">${lb}</span></td><td>${fmtTL(v)}</td></tr>`; }).join('')}</table>`);
}
/* ---------- Kart borcunu yapılandırma: kartın tüm borcu (gelecek taksitler dahil) krediye taşınır ---------- */
function yapSheet(id) {
  const c = card(id), debt = cardDebt(c), A = S.accts || [], T = today();
  if (debt < 0.01) { toast('Bu kartta borç yok', true); return; }
  let pay = c.id;
  openSheet(`<h2>${esc(c.name)} · borcu yapılandır</h2>
    <div>Kartın tüm borcu <b>${fmtTL(debt)}</b> (gelecek taksitler dahil) krediye dönüşür. Kart borcu sıfırlanır; bu, cebinden para çıkmış sayılmaz. Taksitler Krediler'de her ay kendiliğinden işlenir.</div>
    ${(() => { const ft = r2(cardItems().filter(x => x.c === c && x.n > 1 && !x.pre && x.tx.kind === 'gider' && x.stmt > openStmt(c)).reduce((a, x) => a + x.amt, 0)); return ft > 0.5 ? `<div class="mute" style="margin-top:6px">Bunun ${fmtTL0(ft)}${ek(ft)} faizsiz kart taksiti; yapılandırmaya girerse faizli olur. Bankaya dışarıda bırakılıp bırakılamayacağını sor.</div>` : ''; })()}
    <div class="hint" style="margin-top:8px">BDDK 17.12.2026 kararı: en çok <b>48 ay</b>, başvuru 17 Mart 2027'ye kadar${T > '2027-03-17' ? ' (<b>süre doldu</b>, bankana sor)' : ''}. Aylık faiz sınırı Aralık 2026'da %2,94 + vergiler (~%3,82)${T > '2026-12-31' ? '; Merkez Bankası bunu her ay değiştirebilir, bankana sor' : ''}. Taksit kart ekstresine eklenir ve asgari ödemeye dahildir. Banka kartı kapatmak zorunda değil; yapılandırmanın yarısı ödenene kadar limit artmaz.</div>
    <div class="grid2"><div><div class="lbl">Aylık taksit ₺</div><input class="fld" id="yi" inputmode="decimal" placeholder="ör. 2.150"></div><div><div class="lbl">Taksit sayısı</div><input class="fld" id="yn" inputmode="numeric" placeholder="ör. 24"></div></div>
    <div class="grid2"><div><div class="lbl">İlk taksit tarihi</div><input class="fld" id="yd" type="date" min="2000-01-01" max="2099-12-31" value="${ymd(addM(ymOf(T), 1), +T.slice(8))}"></div><div></div></div>
    <div class="lbl">Taksit nereden ödenecek</div><div class="chips" id="yp"></div>
    <div class="row" style="margin-top:12px"><span>Banka kartı kapattı<div class="mute">Harcama seçeneklerinde görünmesin; taksit kart dışından ödenir</div></span><input type="checkbox" id="yc" style="width:22px;height:22px;flex:none"></div>
    ${(() => { const rs = S.recur.filter(r => r.active && r.pay === c.id); return rs.length ? `<div class="hint" style="margin-top:10px">Bu karttan ödenen düzenli ödemeler: <b>${rs.map(r => esc(r.name)).join(', ')}</b>. Kart kapanırsa bunlar taksitlerle aynı yerden ödenir sayılır; sonra Diğer › Düzenli ödemeler'den değiştirebilirsin.</div>` : ''; })()}
    <div id="ysum" style="margin-top:10px"></div>
    <div class="mute" style="margin-top:6px">Taksit tutarını ve sayısını bankanın yapılandırma belgesinden yaz. Kart açık kalırsa bundan sonraki harcamalar yeni ekstrelere normal yazılır.</div>
    <button class="btn" id="ys">Yapılandır</button><button class="btn sec" id="yx">Vazgeç</button>`, box => {
    const chips = () => { const cl = $('#yc', box).checked; if (cl && pay === c.id) pay = 'nakit'; $('#yp', box).innerHTML = (cl ? [] : [[c.id, 'Kart ekstresine eklenir']]).concat([['nakit', 'Nakit / Banka']], A.map(a => [a.id, a.name])).map(([k, n]) => `<button class="chip ${k === pay ? 'on' : ''}" data-id="${k}">${esc(n)}</button>`).join(''); $$('#yp .chip', box).forEach(b => b.onclick = () => { pay = b.dataset.id; chips(); }); };
    // Gerçek aylık maliyet (vergiler dahil): borç = taksit × (1 − (1+i)^−n) / i denklemini ikiye bölmeyle çöz
    const irr = (a, n) => { if (!(a > 0 && n > 0) || a * n <= debt) return 0; let lo = 0, hi = 1; for (let k = 0; k < 60; k++) { const i = (lo + hi) / 2, pv = a * (1 - Math.pow(1 + i, -n)) / i; if (pv > debt) lo = i; else hi = i; } return (lo + hi) / 2; };
    const vals = () => { const a = r2(parseAmount($('#yi', box).value)), n = parseInt($('#yn', box).value); return { a, n, d: $('#yd', box).value, i: irr(a, n) }; };
    const sum = () => { const { a, n, i } = vals(), t = r2(a * n), o = openStmt(c), kr = cardRate(c, Math.max(stmtTotal(c, o), stmtTotal(c, addM(o, -1)), debt))[0] * 1.3;
      $('#ysum', box).innerHTML = a > 0 && n > 0 ? `<div class="hint ${t < debt - 0.5 || n > 48 || i * 100 > 3.83 ? 'warn' : ''}">Toplam geri ödeme <b>${fmtTL(t)}</b> · ${t >= debt - 0.5 ? `borçtan ${fmtTL(Math.max(0, t - debt))} fazla` : `borçtan ${fmtTL(debt - t)} az, tutarları kontrol et`}${i > 0.00005 ? `<br>Gerçek maliyet aylık <b>~%${fmtN(i * 100, 2)}</b> (vergiler dahil). Kartta kalsa faizi ~%${fmtN(kr, 2)}: ${i * 100 > kr ? '<b>yapılandırma kartta kalmaktan pahalı</b>; kazancın aylık yükün azalması. Daha kısa vade sor.' : 'yapılandırma daha ucuz.'}` : ''}${i * 100 > 3.83 ? '<br>Bu taksitler Aralık 2026 üst sınırını (%2,94 + vergi) aşıyor gibi; bankanın belgesindeki tutarları kontrol et.' : ''}${n > 48 ? '<br>Yeni kararda vade en çok 48 ay.' : ''}</div>` : ''; };
    chips(); $('#yi', box).oninput = sum; $('#yn', box).oninput = sum; $('#yc', box).onchange = chips;
    $('#yx', box).onclick = closeSheet;
    $('#ys', box).onclick = () => {
      const { a, n, d, i } = vals(), r = Math.round(i * 100 / 1.3 * 1e6) / 1e6;
      if (!(a > 0)) { toast('Aylık taksiti gir', true); return; }
      if (!(n >= 1 && n <= 120)) { toast('Taksit sayısı 1–120 arası olmalı', true); return; }
      if (!validDate(d)) { toast('İlk taksit tarihini seç', true); return; }
      if (r2(a * n) < debt - 0.5 && !window.confirm(`Toplam geri ödeme (${fmtTL(a * n)}) kart borcundan (${fmtTL(debt)}) az. Yine de yapılandırılsın mı?`)) return;
      if (d < T && !window.confirm(`İlk taksit tarihi geçmişte (${dLabelY(d)}). Günü geçmiş taksitler hemen gider olarak işlenecek. Devam edilsin mi?`)) return;
      if (!snapOrAsk('yapılandırmadan önce')) return;
      const rs = cardStmts(c).map(y => [y, stmtRemain(c, y), dvOut(c, y)]), lid = uid();
      for (const [y, rem, out] of rs) { if (rem > 0.004) setPer(c, y, { yap: r2(((c.per[y] || {}).yap || 0) + rem) }); if (out) setPer(c, y, { fz: true }); }
      c.yap = { date: T, amt: debt, loan: lid, at: Date.now() }; if ($('#yc', box).checked) { c.closed = true; S.recur.forEach(x => { if (x.pay === c.id) x.pay = pay; }); } else delete c.closed;
      S.loans = S.loans || [];
      S.loans.push({ id: lid, name: `${c.name} yapılandırma`, amount: a, count: n, next: d, day: +d.slice(8), paid0: 0, rate: r, pay });
      IDX = null; MEMO = null; LP = null; runLoans(); save(); closeSheet(); go('krediler');
      toast(`Yapılandırıldı: ${fmtTL0(debt)} kart borcu krediye taşındı`, false, () => { if (restoreSnapshot()) go('kartlar'); });
    };
  });
}
function cardSheet(id, done) {
  const c = id ? card(id) : { name: '', cut: 15, due: 25, limit: 0, color: CARD_COLORS[S.cards.length % CARD_COLORS.length] };
  openSheet(`<h2>${id ? 'Kartı düzenle' : 'Yeni kart'}</h2>
    <div class="lbl" style="margin-top:0">Kart adı</div><input class="fld" id="cn" maxlength="120" placeholder="ör. Bonus, World, Axess" value="${esc(c.name)}">
    <div class="grid2"><div><div class="lbl">Hesap kesim günü</div><input class="fld" id="cc" inputmode="numeric" value="${c.cut}"></div>
    <div><div class="lbl">Son ödeme günü</div><input class="fld" id="cd" inputmode="numeric" value="${c.due}"></div></div>
    <div class="mute" style="margin-top:6px">Bunlar tahmin içindir. Banka bir ay tarihleri kaydırırsa o ayın ekstresinden düzeltirsin.</div>
    <div class="grid2"><div><div class="lbl">Kart limiti (isteğe bağlı)</div><input class="fld" id="cl" inputmode="decimal" value="${c.limit ? fmtN(c.limit) : ''}"></div><div><div class="lbl">Aylık faiz oranı %</div><input class="fld" id="cr" inputmode="decimal" placeholder="boş: yasal üst sınır" value="${c.rate ? fmtN(c.rate) : ''}"></div></div>
    ${id ? `<div class="row" style="margin-top:12px"><span>Kart kapalı<div class="mute">Harcama ve ödeme seçeneklerinde görünmez; geçmişi kalır</div></span><input type="checkbox" id="cclo" ${c.closed ? 'checked' : ''} style="width:22px;height:22px;flex:none"></div>` : ''}
    ${id ? '' : `<div class="lbl">Şu anki ödenmemiş ekstre borcu (isteğe bağlı)</div><input class="fld" id="cdb" inputmode="decimal" placeholder="ör. 18.500">
    <div class="mute" style="margin-top:4px">Uygulamayı kullanmaya başlamadan önce kesilmiş, henüz ödemediğin ekstre tutarı. “Devreden borç” olarak son ekstreye yazılır; harcama dağılımına girmez. Süren taksitleri ise Ekle'den geçmiş tarihle gir.</div>`}
    <div class="lbl">Renk</div><div class="chips">${CARD_COLORS.map(k => `<button class="chip col ${k === c.color ? 'on' : ''}" data-c="${k}" style="background:${k};width:34px;height:34px;padding:0;border:3px solid ${k === c.color ? '#fbbf24' : 'transparent'}"></button>`).join('')}</div>
    <button class="btn" id="cs">Kaydet</button>
    ${id ? '<button class="btn danger" id="cx">Kartı sil</button>' : ''}`, box => {
    let color = c.color;
    $$('.col', box).forEach(b => b.onclick = () => { color = b.dataset.c; $$('.col', box).forEach(x => x.style.borderColor = x.dataset.c === color ? '#fbbf24' : 'transparent'); });
    $('#cs', box).onclick = () => {
      const name = $('#cn', box).value.trim(), cut = parseInt($('#cc', box).value), due = parseInt($('#cd', box).value);
      if (!name) { toast('Kart adı gir', true); return; }
      if (!(cut >= 1 && cut <= 31 && due >= 1 && due <= 31)) { toast('Günler 1–31 arası olmalı', true); return; }
      const limit = readN($('#cl', box), 'Kart limiti'); if (limit === null) return;
      const rate0 = readN($('#cr', box), 'Faiz oranı', parseRate); if (rate0 === null) return; const rate = Math.min(20, rate0);
      const db0 = id ? 0 : readN($('#cdb', box), 'Ekstre borcu'); if (db0 === null) return;
      let nid = id;
      if (id && (cut !== c.cut || due !== c.due)) {
        const o = openStmt(c), its = cardItems().filter(x => x.c === c);
        const first = its.length ? addM(its.map(x => ymOf(x.tx.date)).sort()[0], -1) : o;
        for (let y = first; y < o; y = addM(y, 1)) setPer(c, y, { cut: cutDate(c, y), due: dueDate(c, y) });
      }
      if (id) { Object.assign(c, { name, cut, due, limit, color, rate }); if ($('#cclo', box).checked) { if (!c.closed) { const rs = S.recur.filter(r => r.active && r.pay === c.id); rs.forEach(r => r.pay = 'nakit'); (S.loans || []).forEach(l => { if (l.pay === c.id) { l.pay = 'nakit'; rs.push({ name: l.name + ' taksiti' }); } }); if (rs.length) setTimeout(() => toast(`${rs.map(r => r.name).join(', ')} artık Nakit / Banka'dan ödenir sayılıyor`, true), 2600); } c.closed = true; } else delete c.closed; }
      else {
        nid = uid(); const nc = { id: nid, name, cut, due, limit, color, rate, per: {} };
        const db = r2(db0), ps = addM(openStmt(nc), -1), late = db > 0 && dueDate(nc, ps) < today();
        const put = (onPrev, asg) => { S.cards.push(nc); if (asg) setPer(nc, ps, { on: r2(db * asgOran(nc)) }); if (db > 0) S.tx.push({ id: uid(), kind: 'gider', amount: db, date: onPrev ? cutDate(nc, ps) : today(), cat: devirCat().id, pay: nid, inst: 1, note: 'Devreden borç (açılış)' }); save(); closeSheet(); toast('Kart kaydedildi'); done && done(nid); };
        if (!late) { put(true); return; }
        openSheet(`<h2>${esc(name)} · ${fmtTL(db)} borç</h2><div>Bu kartın son kesilen ekstresinin son ödeme günü <b>${dLabelY(dueDate(nc, ps))}</b> geçti. Bu borç o ekstreden mi kaldı?</div>
          <button class="btn" id="dbL">Evet, o ekstreyi ödeyemedim</button><div class="mute" style="margin-top:4px">Gecikmiş sayılır: sonraki ekstreye geçer, uygulama faiz tahmini önerir ve asgari uyarısı verir.</div>
          <button class="btn sec" id="dbA">Asgariyi ödedim, kalanı devretti</button><div class="mute" style="margin-top:4px">Asgari (%${asgOran(nc) * 100}, ${fmtTL(r2(db * asgOran(nc)))}) ödenmiş sayılır, para çıkışı yazılmaz. Kalan sonraki ekstreye geçer ve faiz tahmini önerilir.</div>
          <button class="btn sec" id="dbN">Bu, yeni (henüz kesilmemiş) ekstrenin borcu</button><div class="mute" style="margin-top:4px">Açık ekstreye yazılır, faiz ve gecikme uyarısı çıkmaz.</div>`, b2 => {
          $('#dbL', b2).onclick = () => put(true); $('#dbA', b2).onclick = () => put(true, true); $('#dbN', b2).onclick = () => put(false); });
        return;
      }
      save(); closeSheet(); toast('Kart kaydedildi'); done && done(nid);
    };
    if (id) $('#cx', box).onclick = () => {
      const n = S.tx.filter(t => t.pay === id).length;
      if (!window.confirm(n ? `Bu kartta ${n} harcama var. Kart silinirse harcamaları da silinir (yaptığın kart ödemeleri nakit akışında kalır).${(S.loans || []).some(l => l.pay === id && !l.closed) ? ' Bu karta yazılan kredi taksitleri bundan sonra Nakit / Banka\'dan ödenir sayılır.' : ''} Emin misin?` : 'Kart silinsin mi?')) return;
      if (!snapOrAsk(`“${c.name}” kartı silinmeden önce`)) return;
      const nb = nkBal();
      // Bu karta yazılmış kredi taksitleri kartla birlikte silinir; ödenmiş sayılıp plana işlenir ki nakitten yeniden üretilmesin
      for (const l of S.loans || []) {
        const k = Math.min(l.count, S.tx.filter(t => t.loan === l.id && t.pay === id).length);
        if (k) { l.next = loanDate(l, k); l.paid0 += k; l.count -= k; }
        if (l.pay === id) l.pay = 'nakit';
      }
      S.tx.forEach(t => { if (t.from === id) delete t.from; });
      S.tx = S.tx.filter(t => t.pay !== id && !(t.kind === 'transfer' && t.pay === 'nakit' && !t.from)); setNk(nb); S.recur.forEach(r => { if (r.pay === id) r.pay = 'nakit'; }); S.cards = S.cards.filter(x => x.id !== id);
      if (form.pay === id) form.pay = 'nakit';
      save(); closeSheet(); done && done(); toast('Kart silindi', false, () => { if (restoreSnapshot()) go('kartlar'); });
    };
  });
}

/* ---------- DURUMU EŞİTLE ----------
   Kullanıcı bugünkü gerçek bakiyeleri yazar; uygulamadaki tutarla farkı kayda çevirir.
   Bir yerden eksilen para başka yere girdiyse (nakit avans → esnek hesap, banka → kart ödemesi) aktarım sayılır;
   yalnız açıkta kalan kısım "Kayıtsız" gider ya da gelir olur. Aktarım kaydı: { kind: 'transfer', from, pay }. */
const sysCat = (sys, name, kind) => { let c = S.cats.find(x => x.sys === sys); if (!c) { c = { id: uid(), name, kind, limit: 0, sys }; S.cats.push(c); } return c; };
const isKayitsiz = id => { const c = id && cat(id); return !!(c && c.sys === 'kayitsiz'); };
// Nakit/banka toplamı yalnız eşitlemede sorulur: son yazılan tutar + o günden beri nakit kayıtları
function nkFlow() {
  const T = today(); let f = 0;
  for (const t of S.tx) {
    if (t.date > T) continue;
    if (t.kind === 'transfer') { if (t.pay === 'nakit') f += t.amount; else if (!t.from) f -= t.amount; }
    else if (t.pay === 'nakit') f += t.kind === 'gelir' ? t.amount : -t.amount;
  }
  return r2(f);
}
const nkBal = () => S.nk ? r2(S.nk.bal + nkFlow() - S.nk.flow) : null;
const setNk = v => { if (v != null) S.nk = { bal: r2(v), flow: nkFlow() }; };
const cardNet = c => r2(cardDebt(c) - (idx().credit[c.id] || 0));
function pendFaiz(a) { // geçen ayın henüz kaydedilmemiş esnek hesap faizi (tahmini)
  const prev = addM(ymOf(today()), -1); if (postedInterest(a, prev)) return null;
  const amt = acctInterest(a, prev); return amt >= 0.01 ? { ym: prev, amt } : null;
}
// v: { nakit, accts: {id: bakiye}, cards: {id: borç}, gelir: {amt, to}, link, faiz: {id: true} }
function syncPlan(v) {
  const N = [], P = [], rows = [], tx = [], T = today(), G = v.gelir && v.gelir.amt > 0 ? v.gelir : null;
  const sum = { gider: 0, gelir: 0, aktarim: 0, faiz: 0 }, adj = id => G && G.to === id ? G.amt : 0;
  const put = (id, isCard, d) => { if (Math.abs(d) < 0.005) return; (d < 0 ? N : P).push({ id, card: isCard, amt: r2(Math.abs(d)) }); };
  if (G) tx.push({ kind: 'gelir', amount: r2(G.amt), pay: G.to, c: 'G0', note: 'Girilmemiş gelir (eşitleme)' });
  const nb = nkBal(), cash = v.nakit != null && nb != null;
  if (v.nakit != null) { const d = cash ? r2(v.nakit - nb - adj('nakit')) : 0; rows.push({ n: 'Nakit / Banka', old: nb, now: v.nakit, d: cash ? r2(v.nakit - nb) : null }); if (cash) put('nakit', false, d); }
  for (const a of S.accts || []) {
    const now = v.accts[a.id]; if (now == null) continue;
    const old = acctBal(a, T); let d = r2(now - old - adj(a.id)); rows.push({ n: a.name, old, now, d: r2(now - old) });
    const f = d < 0 && v.faiz && v.faiz[a.id] ? pendFaiz(a) : null;
    if (f) { const x = r2(Math.min(f.amt, -d)); tx.push({ kind: 'gider', amount: x, pay: a.id, c: 'F', faiz: f.ym, note: `${a.name} faizi ${ymShort(f.ym)} (tahmini)` }); sum.faiz += x; d = r2(d + x); }
    put(a.id, false, d);
  }
  for (const c of S.cards) {
    const now = v.cards[c.id]; if (now == null) continue;
    const old = cardNet(c), d = r2(now - old); rows.push({ n: c.name, old, now, d, card: true }); put(c.id, true, -d);
  }
  const odeme = (id, pay, m) => { const c = card(id), o = openStmt(c), ym = cardStmts(c).find(y => stmtRemain(c, y) > 0.004) || o; tx.push({ kind: 'odeme', amount: m, pay, card: id, stmt: ym, note: `${c.name} ödemesi (eşitleme)` }); };
  if (v.link !== false) {
    const no = x => x.id === 'nakit' ? 0 : x.card ? 2 : 1, po = x => x.card ? 0 : x.id === 'nakit' ? 2 : 1;
    N.sort((a, b) => no(a) - no(b)); P.sort((a, b) => po(a) - po(b));
    for (const p of P) for (const n of N) {
      const m = r2(Math.min(p.amt, n.amt)); if (m < 0.005) continue;
      p.amt = r2(p.amt - m); n.amt = r2(n.amt - m); sum.aktarim += m;
      if (p.card) { if (n.card) tx.push({ kind: 'transfer', amount: m, from: n.id, pay: 'nakit', note: 'Eşitleme' }); odeme(p.id, n.card ? 'nakit' : n.id, m); }
      else tx.push({ kind: 'transfer', amount: m, from: n.id === 'nakit' ? undefined : n.id, pay: p.id, note: 'Eşitleme' });
    }
  }
  for (const n of N) if (n.amt > 0.004) { tx.push({ kind: 'gider', amount: n.amt, pay: n.id, c: 'K', note: 'Eşitleme farkı' }); sum.gider += n.amt; }
  for (const p of P) if (p.amt > 0.004) {
    const gel = pay => { tx.push({ kind: 'gelir', amount: p.amt, pay, c: 'G', note: 'Eşitleme farkı' }); sum.gelir += p.amt; };
    if (p.card) { if (cash) gel('nakit'); else sum.aktarim += p.amt; odeme(p.id, 'nakit', p.amt); }
    else if (p.id === 'nakit' || cash || v.link === false) gel(p.id);
    else { tx.push({ kind: 'transfer', amount: p.amt, pay: p.id, note: 'Eşitleme' }); sum.aktarim += p.amt; } // nakit sorulmadıysa: kendi paranı yatırdın
  }
  Object.keys(sum).forEach(k => sum[k] = r2(sum[k]));
  return { rows, tx, sum, linkable: N.length > 0 && P.length > 0 };
}
function applySync(v) {
  const pl = syncPlan(v), T = today(), es = uid();
  const cid = { K: () => sysCat('kayitsiz', 'Kayıtsız', 'gider').id, G: () => sysCat('kayitsizg', 'Kayıtsız gelir', 'gelir').id, F: () => faizCat().id, G0: () => ((S.cats.find(c => c.kind === 'gelir' && !c.sys) || {}).id || null) };
  for (const x of pl.tx) { const { c, ...t } = x; S.tx.push(Object.assign({ id: uid(), date: T, inst: 1, cat: c ? cid[c]() : null, es }, t)); }
  if (v.nakit != null) setNk(v.nakit);
  S.lastSync = Date.now(); save();
  return pl;
}
function syncSheet() {
  const A = S.accts || [], C = liveCards(), nb = nkBal(), sg = {}, fz = {}; A.forEach(a => { sg[a.id] = acctBal(a, today()) < 0 ? -1 : 1; if (pendFaiz(a)) fz[a.id] = true; });
  let link = true, gto = 'nakit';
  const rest = c => r2(cardItems().filter(x => x.c === c && x.n > 1 && x.stmt > openStmt(c)).reduce((t, x) => t + x.amt, 0));
  openSheet(`<h2>Durumu eşitle</h2>
    <div class="mute">Bankalarının uygulamasına bak, <b>şu anki</b> tutarları yaz. Boş bıraktığın değişmez. Aradaki farkı uygulama tamamlar.</div>
    ${A.length ? '<div class="lbl">Esnek hesaplar · bakiye</div>' : ''}${A.map(a => `<div style="margin-bottom:10px"><div class="row"><b>${esc(a.name)}</b><span class="mute">uygulamada ${fmtTL(acctBal(a, today()))}</span></div>
      <div style="display:flex;gap:8px;margin-top:4px"><button class="chip" data-sg="${a.id}" style="flex:none;min-width:84px"></button><input class="fld" data-sa="${a.id}" inputmode="decimal" placeholder="Bakiye ₺"></div></div>`).join('')}
    ${C.length ? '<div class="lbl">Kredi kartları · toplam borç</div>' : ''}${C.map(c => { const r = rest(c); return `<div style="margin-bottom:10px"><div class="row"><b>${esc(c.name)}</b><span class="mute">uygulamada ${fmtTL(cardNet(c))}</span></div>
      <input class="fld" data-sc="${c.id}" inputmode="decimal" placeholder="Toplam borç ₺" style="margin-top:4px">${r ? `<div class="mute" style="margin-top:2px">Gelecek taksitler dahil (uygulamada ${fmtTL0(r)})</div>` : ''}</div>`; }).join('')}
    ${C.length ? '<div class="mute">Toplam borç = kart limiti − kullanılabilir limit. Dönem borcu değil.</div>' : ''}
    <div class="lbl">Nakit + banka hesaplarındaki paran (isteğe bağlı)</div><input class="fld" id="syN" inputmode="decimal" placeholder="Esnek hesaplar hariç toplam ₺">
    <div class="mute" style="margin-top:2px">${nb == null ? 'İlk kez yazınca başlangıç olarak saklanır; farkı sonraki eşitlemelerde hesaplanır.' : `Uygulamanın hesabına göre ${fmtTL(nb)}`}</div>
    <div class="lbl">Bu arada girmediğin maaş / gelir (varsa)</div><input class="fld" id="syG" inputmode="decimal" placeholder="Tutar ₺">
    ${A.length ? `<div class="chips" id="syT" style="margin-top:8px"><button class="chip on" data-id="nakit">Nakit / Banka</button>${A.map(a => `<button class="chip" data-id="${a.id}">${esc(a.name)}</button>`).join('')}</div>` : ''}
    <div id="syP"></div>
    <button class="btn" id="syS">Eşitle</button>`, box => {
    const bad = {};
    const num = (el, sign) => { const t = el.value.trim(); if (!t) return null; const neg = /^[-−]/.test(t), x = parseAmount(t.replace(/^[-−]/, '')); if (!Number.isFinite(x) || x >= 1e12) { bad.x = true; return null; } return r2(x * (neg ? -1 : sign || 1)); };
    const read = () => { delete bad.x; const v = { nakit: num($('#syN', box)), accts: {}, cards: {}, gelir: { amt: num($('#syG', box)) || 0, to: gto }, link, faiz: fz };
      $$('[data-sa]', box).forEach(el => v.accts[el.dataset.sa] = num(el, sg[el.dataset.sa])); $$('[data-sc]', box).forEach(el => v.cards[el.dataset.sc] = num(el)); return v; };
    const signs = () => $$('[data-sg]', box).forEach(b => { const m = sg[b.dataset.sg] < 0; b.textContent = m ? 'Eksi (−)' : 'Artı (+)'; b.style.color = m ? 'var(--red)' : ''; });
    const draw = () => {
      const v = read(), pl = syncPlan(v), el = $('#syP', box);
      if (bad.x) { el.innerHTML = '<div class="hint warn">Bir tutar okunamadı. Örnek: 12.350,75</div>'; return; }
      if (!pl.rows.length && !pl.tx.length) { el.innerHTML = ''; return; }
      const warn = C.filter(c => { const now = v.cards[c.id], r = rest(c); return now != null && r > 1 && cardNet(c) - now >= r * 0.9; });
      const fa = A.filter(a => v.accts[a.id] != null && pendFaiz(a) && v.accts[a.id] < acctBal(a, today()) + (v.gelir.to === a.id ? v.gelir.amt : 0) - 0.004);
      el.innerHTML = `<div class="lbl">Sonuç</div><table class="st">${pl.rows.map(r => `<tr><td>${esc(r.n)}<div class="mute">${r.old == null ? 'başlangıç' : fmtTL(r.old)} → ${fmtTL(r.now)}</div></td><td class="${r.d == null || Math.abs(r.d) < 0.005 ? '' : (r.card ? r.d > 0 : r.d < 0) ? 'red' : 'grn'}">${r.d == null ? '—' : Math.abs(r.d) < 0.005 ? 'aynı' : (r.d > 0 ? '+' : '') + fmtTL(r.d)}</td></tr>`).join('')}</table>
        ${warn.length ? `<div class="hint warn">${warn.map(c => esc(c.name)).join(', ')}: borç çok düşmüş görünüyor. Gelecek taksitleri de kattığından emin ol.</div>` : ''}
        ${fa.map(a => `<label class="row" style="margin-top:10px"><span>${esc(a.name)} farkının ${fmtTL(pendFaiz(a).amt)} kadarı ${ymShort(pendFaiz(a).ym)} faizi (tahmini)</span><input type="checkbox" data-sf="${a.id}" ${fz[a.id] ? 'checked' : ''} style="width:22px;height:22px;flex:none"></label>`).join('')}
        ${pl.linkable || !link ? `<label class="row" style="margin-top:10px"><span>Artan ve azalanları birbirine say<div class="mute">Nakit avans, kart ödemesi, hesaplar arası para gibi. Kapatırsan girenler gelir, çıkanlar harcama olur.</div></span><input type="checkbox" id="syL" ${link ? 'checked' : ''} style="width:22px;height:22px;flex:none"></label>` : ''}
        <div class="hint">${[pl.sum.gider ? `<b>${fmtTL(pl.sum.gider)}</b> “Kayıtsız” harcama yazılacak` : 'Kayıtsız harcama çıkmadı', pl.sum.faiz ? `<b>${fmtTL(pl.sum.faiz)}</b> faiz yazılacak` : '', pl.sum.aktarim ? `<b>${fmtTL(pl.sum.aktarim)}</b> aktarım ya da ödeme sayılacak (harcama değil)` : '', pl.sum.gelir ? `<b>${fmtTL(pl.sum.gelir)}</b> “Kayıtsız gelir” yazılacak` : ''].filter(Boolean).join('<br>')}</div>`;
      if ($('#syL', box)) $('#syL', box).onchange = e => { link = e.target.checked; draw(); };
      $$('[data-sf]', box).forEach(b => b.onchange = () => { fz[b.dataset.sf] = b.checked; draw(); });
    };
    signs();
    $$('[data-sg]', box).forEach(b => b.onclick = () => { sg[b.dataset.sg] *= -1; signs(); draw(); });
    $$('#syT .chip', box).forEach(b => b.onclick = () => { gto = b.dataset.id; $$('#syT .chip', box).forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $$('input.fld', box).forEach(i => i.oninput = draw);
    $('#syS', box).onclick = () => {
      const v = read(); if (bad.x) { toast('Bir tutar okunamadı, düzelt', true); return; }
      const pl = syncPlan(v); if (!pl.rows.length && !pl.tx.length) { toast('En az bir tutar yaz', true); return; }
      if (!snapOrAsk('eşitlemeden önce')) return;
      applySync(v); closeSheet(); go(TAB);
      toast(pl.sum.gider ? `Eşitlendi · ${fmtTL0(pl.sum.gider)} kayıtsız harcama` : 'Eşitlendi', false, () => { if (restoreSnapshot()) go(TAB); });
    };
  });
}
// Kayıtsız tutarın içinden bilinen harcamayı ayır
function splitSheet(id) {
  const t = S.tx.find(x => x.id === id); if (!t) return;
  const cats = S.cats.filter(c => c.kind === 'gider' && !c.sys || c.sys === 'faiz' || c.sys === 'kredi'); let cid = null;
  openSheet(`<h2>Kayıtsız · ${fmtTL(t.amount)}</h2>
    <div class="mute">${dLabelY(t.date)} · ${esc(payName(t.pay))}. Hatırladığın harcamayı buradan ayır; ayrıca girersen iki kez sayılır.</div>
    <div class="lbl">Ayrılacak tutar ₺</div><input class="fld" id="spA" inputmode="decimal" placeholder="en çok ${fmtN(t.amount)}">
    <div class="lbl">Kategori</div><div class="chips" id="spC">${cats.map(c => `<button class="chip" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>
    <div class="lbl">Not (isteğe bağlı)</div><input class="fld" id="spN">
    <button class="btn" id="spS">Ayır</button><button class="btn sec" id="spE">Kaydı düzenle / sil</button>`, box => {
    $$('#spC .chip', box).forEach(b => b.onclick = () => { cid = b.dataset.id; $$('#spC .chip', box).forEach(x => x.classList.toggle('on', x === b)); });
    $('#spE', box).onclick = () => { closeSheet(); editTx(id, true); };
    $('#spS', box).onclick = () => {
      const a = r2(parseAmount($('#spA', box).value));
      if (!(a > 0)) { toast('Tutar gir', true); return; }
      if (a > t.amount + 0.004) { toast(`En çok ${fmtTL(t.amount)} ayırabilirsin`, true); return; }
      if (!cid) { toast('Kategori seç', true); return; }
      const note = $('#spN', box).value.trim(), left = r2(t.amount - a);
      if (left < 0.005) { t.cat = cid; if (note) t.note = note; }
      else { t.amount = left; S.tx.push({ id: uid(), kind: 'gider', amount: a, date: t.date, cat: cid, pay: t.pay, inst: t.inst || 1, note, es: t.es }); }
      save(); closeSheet(); go(TAB); if (left >= 0.005) splitSheet(id); toast(left < 0.005 ? 'Tamamı kategoriye yazıldı' : `Ayrıldı · ${fmtTL(left)} kayıtsız kaldı`);
    };
  });
}
/* ---------- NAKİT AVANS ---------- */
function advanceSheet() {
  if (!liveCards().length) { toast('Önce Kartlar sekmesinden kartını ekle', true); return; }
  const A = S.accts || []; let cid = liveCards().length === 1 ? liveCards()[0].id : null, to = 'nakit', n = 1;
  openSheet(`<h2>Nakit avans</h2>
    <div class="mute">Kart borcun artar, para seçtiğin yere geçer. Harcama sayılmaz; yalnız ücret ve faizi gider olur. Nakit avansta faiz <b>çektiğin gün başlar</b>; ekstreyi tam ödesen de faiz ödersin. Yeni kurala göre en çok 3 taksit ve limitin %25'i (en çok 40 bin ₺).</div>
    <div class="lbl">Hangi karttan</div><div class="chips" id="avC">${liveCards().map(c => `<button class="chip ${c.id === cid ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>
    <div class="lbl">Para nereye geçti</div><div class="chips" id="avT"><button class="chip on" data-id="nakit">Nakit / Banka</button>${A.map(a => `<button class="chip" data-id="${a.id}">${esc(a.name)} (${fmtTL0(acctBal(a, today()))})</button>`).join('')}</div>
    <div class="grid2"><div><div class="lbl">Çekilen tutar ₺</div><input class="fld" id="avA" inputmode="decimal"></div><div><div class="lbl">Ücret + faiz ₺</div><input class="fld" id="avF" inputmode="decimal" placeholder="biliyorsan"></div></div>
    <div class="lbl">Taksit</div><div class="chips" id="avI">${[1, 2, 3].map(k => `<button class="chip ${k === 1 ? 'on' : ''}" data-n="${k}">${k === 1 ? 'Taksitsiz' : k}</button>`).join('')}<input id="avX" class="fld" style="width:80px" inputmode="numeric" placeholder="eski: 6"></div>
    <div class="lbl">Tarih</div><input type="date" min="2000-01-01" max="${today()}" class="fld" id="avD" value="${today()}">
    <div id="avP"></div>
    <button class="btn" id="avS">Kaydet</button>`, box => {
    const val = q => r2(parseAmount($(q, box).value)) || 0;
    const draw = () => {
      const a = val('#avA'), f = val('#avF'), c = card(cid), ac = acct(to), d = validDate($('#avD', box).value) ? $('#avD', box).value : today();
      $$('#avI .chip', box).forEach(b => b.classList.toggle('on', +b.dataset.n === n));
      if (!(a > 0) || !c) { $('#avP', box).innerHTML = ''; return; }
      const st = stmtFor(c, d), av = c.limit ? c.limit - cardNet(c) - a - f : 0, cap = c.limit ? Math.min(c.limit * 0.25, 40000) : 40000, dd = Math.max(1, Math.round((new Date(dueDate(c, st)) - new Date(d)) / 864e5)), ar = c.rate > 0 ? c.rate : 4.08, est = r2(a * ar / 100 / 30 * dd * 1.3 + a * 0.01 * 1.15);
      $('#avP', box).innerHTML = (a > cap + 0.5 ? `<div class="hint warn">Yeni sınır: bu kartta tek seferde en çok ${fmtTL0(cap)} nakit avans çekilebilir.</div>` : '') + (!(f > 0) ? `<div class="mute" style="margin:4px 0">Tahmini ücret + faiz (son ödemeye kadar ${dd} gün, aylık %${fmtN(ar)} + vergi, %1 ücret): ~${fmtTL0(est)}. Ekstrendeki tutarı biliyorsan yukarıya yaz.</div>` : '') + `<div class="hint ${av < 0 ? 'warn' : ''}">${esc(c.name)} borcu: ${fmtTL(cardNet(c))} → <b>${fmtTL(cardNet(c) + a + f)}</b>${ac ? `<br>${esc(ac.name)}: ${fmtTL(acctBal(ac, today()))} → <b>${fmtTL(acctBal(ac, today()) + (d >= (ac.openDate || '') ? a : 0))}</b>` : ''}<br>${n > 1 ? `${n} taksit × ${fmtTL((a + f) / n)}, ilki ${ymLabel(st)} ekstresinde` : `${ymLabel(st)} ekstresinde · son ödeme ${dLabelY(dueDate(c, st))}`}${av < 0 ? '<br><b>Kart limiti aşılıyor</b>' : ''}${ac && d < (ac.openDate || '') ? '<br>Tarih, hesabın bakiye tarihinden önce; hesap bakiyesi değişmez.' : ''}</div>${f ? '' : '<div class="mute" style="margin-top:6px">Ücreti şimdi bilmiyorsan boş bırak; ekstrede görünce karttan “Faiz” gideri olarak girersin.</div>'}`;
    };
    $$('#avC .chip', box).forEach(b => b.onclick = () => { cid = b.dataset.id; $$('#avC .chip', box).forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $$('#avT .chip', box).forEach(b => b.onclick = () => { to = b.dataset.id; $$('#avT .chip', box).forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $$('#avI .chip', box).forEach(b => b.onclick = () => { n = +b.dataset.n; $('#avX', box).value = ''; draw(); });
    $('#avX', box).oninput = e => { const k = parseInt(e.target.value); n = k > 0 && k <= 48 ? k : 1; if (k > 3) toast('Yeni kurala göre nakit avans en çok 3 taksit; eski bir avansı giriyorsan sorun yok', true); draw(); };
    ['#avA', '#avF'].forEach(q => $(q, box).oninput = draw); $('#avD', box).onchange = draw;
    $('#avS', box).onclick = () => {
      const a = val('#avA'), ft = $('#avF', box).value.trim(), f = val('#avF'), d = $('#avD', box).value;
      if (!cid) { toast('Kartı seç', true); return; }
      if (!(a > 0 && a < 1e12)) { toast('Çekilen tutarı gir', true); return; }
      if (ft && !Number.isFinite(parseAmount(ft))) { toast('Ücret okunamadı', true); return; }
      if (!validDate(d) || d > today()) { toast('Geçerli bir tarih seç', true); return; }
      if (S.tx.some(t => t.kind === 'transfer' && t.from === cid && t.date === d && Math.abs(t.amount - a) < 0.005) && !window.confirm('Aynı gün, aynı karttan aynı tutarda bir avans zaten var. Yine de eklensin mi?')) return;
      const av = uid(), c = card(cid), ids = [uid(), uid()];
      S.tx.push({ id: ids[0], kind: 'transfer', amount: a, date: d, cat: null, from: cid, pay: to, inst: n, note: '', av });
      if (f > 0) S.tx.push({ id: ids[1], kind: 'gider', amount: f, date: d, cat: faizCat().id, pay: cid, inst: n, note: 'Nakit avans ücreti', av });
      save(); closeSheet(); go(TAB); toast(`Avans kaydedildi · ${c.name}`, false, () => { S.tx = S.tx.filter(t => t.av !== av); save(); go(TAB); });
    };
  });
}
/* ---------- uzun süre kayıt girilmediyse ---------- */
function lastEntryAt() { let m = S.lastSync || 0; for (const t of S.tx) if (!t.loan && !t.recur) { const a = addedAt(t); if (a > m) m = a; } return m; }
function staleDays() { const l = lastEntryAt(); return l && S.tx.length >= 5 ? Math.floor((Date.now() - l) / 864e5) : 0; }
function staleHint() { const d = staleDays(); return d >= 7 ? `<div class="hint warn" data-es="1" style="margin:0 0 12px">${d} gündür kayıt girmedin. Tek tek girme, bugünkü bakiyeleri yaz yeter · <b>Durumu eşitle ›</b></div>` : ''; }
function bindStale() { $$('[data-es]').forEach(el => el.onclick = syncSheet); }
function syncNotifs(now) {
  const l = lastEntryAt(); if (!l || S.tx.length < 5) return [];
  const mk = (id, base) => { const d = new Date(base); d.setHours(20, 30, 0, 0); return { id, title: 'Eşitleyelim mi?', body: 'Bir süredir kayıt girmedin. Yalnız güncel bakiyeleri yazman yeter.', extra: { go: 'esitle' }, schedule: { at: d, allowWhileIdle: true } }; };
  const first = l + 7 * 864e5, b = first > now ? first : now + 7 * 864e5;
  return [mk(901, b), mk(902, b + 14 * 864e5)].filter(x => x.schedule.at.getTime() > now);
}

/* ---------- BİRİKİM ---------- */
async function fetchPrices(manual) {
  const get = async (url, ms, hd) => {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null; if (ac) setTimeout(() => ac.abort(), ms || 10000);
    const res = await fetch(url, { cache: 'no-store', signal: ac ? ac.signal : undefined, headers: hd || undefined });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const okv = v => { v = typeof v === 'string' ? parseAmount(v) : +v; return Number.isFinite(v) && v > 0 && v < 1e10 ? v : null; };
  const items = Object.assign({}, S.prices && S.prices.items), fail = [];
  let at = null;
  // 1) altın ve döviz: Truncgil
  try {
    const j = await get(PRICE_URL); let n = 0;
    for (const k of Object.keys(ASSETS)) { if (ASSETS[k].g || !j[k]) continue; const b = okv(j[k].Buying), sl = okv(j[k].Selling); if (b && sl && sl >= b && sl / b < 1.2) { items[k] = { buy: b, sell: sl, ch: Number.isFinite(+j[k].Change) ? +j[k].Change : 0, t: Date.now() }; n++; } }
    if (!n) throw new Error('boş');
    at = String(j.Update_Date || '').slice(0, 40);
  } catch (e) { fail.push('altın/döviz'); }
  // 2) kripto: önce Yahoo (ETF ile aynı kaynak, dolar × dolar kuru), eksik kalırsa BtcTurk (TL), Binance, CoinGecko
  const HD = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' };
  const yahoo = (sym, ms) => get(YF_URL + encodeURIComponent(sym) + '?range=5d&interval=1d', ms || 12000).then(j => {
    const r = j && j.chart && j.chart.result && j.chart.result[0], m = r && r.meta, p = m && okv(m.regularMarketPrice);
    const cl = ((((r && r.indicators) || {}).quote || [])[0] || {}).close || [], cs = cl.map(okv).filter(Boolean), pc = cs.length >= 2 ? cs[cs.length - 2] : m && okv(m.previousClose);
    return p ? { p, ch: pc ? Math.round((p / pc - 1) * 10000) / 100 : 0 } : null;
  });
  if (S.opt && S.opt.kripto) {
    const ks = Object.keys(ASSETS).filter(k => ASSETS[k].g === 'kripto'), done = {}, why = [];
    const put = (k, v, ch) => { items[k] = { buy: v, sell: v, ch: Number.isFinite(+ch) ? Math.round(+ch * 100) / 100 : 0, pct: 1, t: Date.now() }; done[k] = 1; };
    const left = () => ks.filter(k => !done[k]);
    const usd = items.USD && items.USD.buy;
    if (usd) {
      let err = '';
      await Promise.all(ks.map(k => yahoo(ASSETS[k].sy + '-USD').then(x => { if (x) put(k, Math.round(x.p * usd * 1e6) / 1e6, x.ch); }).catch(e => { err = e && e.message || 'hata'; })));
      if (left().length) why.push('Yahoo ' + (err || 'boş'));
    }
    if (left().length) {
      try {
        const j = await get(BT_URL, 10000, HD), arr = j && Array.isArray(j.data) ? j.data : [];
        for (const k of left()) { const x = arr.find(r => r && r.pair === ASSETS[k].sy + 'TRY'), v = x && okv(x.last); if (v) put(k, v, x.dailyPercent); }
        if (left().length) why.push('BtcTurk boş');
      } catch (e) { why.push('BtcTurk ' + (e && e.message || 'hata')); }
    }
    if (left().length && usd) {
      try {
        const j = await get(BN_URL + encodeURIComponent(JSON.stringify(left().map(k => ASSETS[k].sy + 'USDT'))), 10000, HD);
        for (const k of left()) { const x = Array.isArray(j) && j.find(r => r && r.symbol === ASSETS[k].sy + 'USDT'), p = x && okv(x.lastPrice); if (p) put(k, Math.round(p * usd * 1e6) / 1e6, x.priceChangePercent); }
        if (left().length) why.push('Binance boş');
      } catch (e) { why.push('Binance ' + (e && e.message || 'hata')); }
    }
    if (left().length) {
      try {
        const j = await get(CG_URL + left().map(k => ASSETS[k].cg).join(','), 10000, HD);
        for (const k of left()) { const x = j && j[ASSETS[k].cg], v = x && okv(x.try); if (v) put(k, v, x.try_24h_change); }
      } catch (e) { why.push('CoinGecko ' + (e && e.message || 'hata')); }
    }
    if (left().length === ks.length) fail.push('kripto (' + why.join(', ').slice(0, 120) + ')');
    else if (left().length) fail.push(left().map(k => ASSETS[k].birim).join(', '));
  }
  // 3) ABD ETF'leri: Yahoo Finance (dolar) × dolar kuru
  if (S.opt && S.opt.etf) {
    const usd = items.USD && items.USD.buy, ks = Object.keys(ASSETS).filter(k => ASSETS[k].g === 'etf');
    const rs = await Promise.all(ks.map(k => yahoo(ASSETS[k].y).then(x => {
      if (!x || !usd) return false;
      const v = Math.round(x.p * usd * 100) / 100; items[k] = { buy: v, sell: v, ch: x.ch, pct: 1, usd: x.p, t: Date.now() }; return true;
    }).catch(() => false)));
    if (!rs.some(Boolean)) fail.push('ETF');
  }
  const got = fail.length < 1 + (S.opt && S.opt.kripto ? 1 : 0) + (S.opt && S.opt.etf ? 1 : 0);
  if (got) { S.prices = { at: at || (S.prices && S.prices.at) || '', got: Date.now(), items }; save(); }
  if (manual) toast(!fail.length ? 'Fiyatlar güncellendi' : got ? `Bazı fiyatlar alınamadı: ${fail.join(', ')}` : 'Fiyatlar alınamadı. İnternet bağlantını kontrol et.', !!fail.length);
  if (got) { recordNW(); if (TAB === 'birikim') vBirikim(); else if (TAB === 'ozet' && $('#sheet').hidden) go('ozet'); }
}
// Bir fiyatın alındığı an (eski kayıtlarda kalem zamanı yoksa son başarılı güncelleme)
const priceT = k => { const p = S.prices && S.prices.items[k]; return p ? (p.t || S.prices.got || 0) : 0; };
const PRICE_OLD = 6 * 3600e3; // 6 saatten eskiyse "eski" işareti
function agoTxt(t) { const m = Math.round((Date.now() - t) / 60000); if (m < 60) return `${Math.max(1, m)} dk önce`; const h = Math.round(m / 60); if (h < 48) return `${h} saat önce`; return `${Math.round(h / 24)} gün önce`; }
function stalePrices() { return [...new Set(visA().map(a => a.type))].filter(k => k !== 'TL' && S.prices && S.prices.items[k] && Date.now() - priceT(k) > PRICE_OLD); }
function priceOf(type, side) {
  if (type === 'TL') return 1;
  const p = S.prices && S.prices.items[type];
  return p ? (side === 'sell' ? p.sell : p.buy) : null;
}
const DIRS = { var: 'Varlığım', borc: 'Borcum', alacak: 'Alacağım' };
function vBirikim() {
  const all = visA().map(a => { const d = a.dir || 'var', pr = priceOf(a.type, d === 'borc' ? 'sell' : 'buy'); return { a, d, pr, noPr: pr == null, val: pr == null ? 0 : a.qty * pr }; });
  const rows = all.filter(r => r.d === 'var').map(r => Object.assign(r, { pl: r.a.cost && !r.noPr ? r.val - r.a.cost : null }));
  const missing = all.filter(r => r.noPr).map(r => ASSETS[r.a.type].ad);
  const debts = all.filter(r => r.d === 'borc'), recv = all.filter(r => r.d === 'alacak');
  const dTot = debts.reduce((s, r) => s + r.val, 0), rTot = recv.reduce((s, r) => s + r.val, 0);
  const people = list => { const m = {}, disp = {}; list.forEach(r => { const raw = (r.a.kisi || '—').trim(), k = raw.toLocaleLowerCase('tr'); disp[k] = disp[k] || raw; (m[disp[k]] = m[disp[k]] || []).push(r); }); return m; };
  const plist = (list, cls) => Object.entries(people(list)).map(([k, rs]) => `<div style="margin-bottom:6px"><div class="row"><b>${esc(k)}</b><b class="${cls}">${fmtTL0(rs.reduce((s, r) => s + r.val, 0))}</b></div>${rs.map(r => `<div class="it" data-as="${r.a.id}" style="padding:6px 0"><div class="l"><div class="s">${fmtQ(r.a.qty)} ${ASSETS[r.a.type].birim} ${ASSETS[r.a.type].ad}${r.a.date ? ' · ' + dLabelY(r.a.date) : ''}${r.a.note ? ' · ' + esc(r.a.note) : ''}</div></div><div class="s">${r.noPr ? 'fiyat yok' : fmtTL0(r.val)} ›</div></div>`).join('')}</div>`).join('');
  const total = rows.reduce((s, r) => s + r.val, 0);
  const cost = rows.filter(r => r.a.cost && !r.noPr).reduce((s, r) => s + r.a.cost, 0);
  const valWithCost = rows.filter(r => r.a.cost && !r.noPr).reduce((s, r) => s + r.val, 0);
  const groups = {};
  rows.forEach(r => { const g = groups[r.a.type] || (groups[r.a.type] = { qty: 0, val: 0 }); g.qty += r.a.qty; g.val += r.val; });
  const pAt = S.prices ? S.prices.at : null, stale = stalePrices();
  $('#view').innerHTML = `
  ${missing.length ? `<div class="hint warn" style="margin:0 0 12px">Fiyatı alınamayan: ${[...new Set(missing)].join(', ')}. Toplamlarda bunlar yok; Yenile'ye bas.</div>` : ''}
  ${stale.length ? `<div class="hint warn" style="margin:0 0 12px">Güncel olmayan fiyat: ${stale.map(k => `${ASSETS[k].ad} (${agoTxt(priceT(k))})`).join(', ')}. Toplamlar bu eski fiyatla hesaplandı; Yenile'ye bas.</div>` : ''}
  <div class="kpis">${debts.length || recv.length ? `<div class="kpi"><div class="k">Kişilere borcum</div><div class="n red">${fmtTL0(dTot)}</div></div><div class="kpi"><div class="k">Alacağım</div><div class="n grn">${fmtTL0(rTot)}</div></div>
    <div class="kpi" style="grid-column:1/3"><div class="k">Net (birikim + alacak − borç)</div><div class="n">${fmtTL0(total + rTot - dTot)}</div></div>` : ''}<div class="kpi dark" style="grid-column:1/3"><div class="k">Toplam birikim (bozdurursan eline geçecek)</div><div class="n">${missing.length && !total ? '—' : fmtTL0(total)}</div>${missing.length ? '<div style="font-size:12px;color:#fcd34d;margin-top:4px">Bazı fiyatlar yok; internete bağlanınca görünür</div>' : ''}
    ${cost ? `<div style="font-size:13px;margin-top:4px;color:${valWithCost - cost >= 0 ? '#86efac' : '#fca5a5'}">${valWithCost - cost >= 0 ? '+' : ''}${fmtTL0(valWithCost - cost)} (maliyeti girilenlerde)</div>` : ''}</div></div>
  <div class="box"><div class="row"><h3 style="margin:0">Güncel fiyatlar</h3><button class="btn sm sec" id="rf">Yenile</button></div>
    <div class="mute" style="margin:4px 0 8px">${pAt ? 'Altın/döviz son güncelleme: ' + esc(pAt) : 'Henüz fiyat alınmadı'} · Kaynak: Truncgil serbest piyasa</div>
    <table class="st"><tr><td class="mute">Varlık</td><td class="mute" style="text-align:right">Alış / Satış</td></tr>
    ${AK().filter(k => k !== 'TL').map(k => { const p = S.prices && S.prices.items[k]; return `<tr><td>${ASSETS[k].ad}</td><td>${p ? `${p.buy === p.sell ? fmtN(p.buy) : `${fmtN(p.buy)} / ${fmtN(p.sell)}`} <span class="${p.ch >= 0 ? 'grn' : 'red'}" style="font-size:12px">${p.ch >= 0 ? '▲' : '▼'}${p.pct ? '%' : ''}${fmtN(Math.abs(p.ch))}</span>${Date.now() - priceT(k) > PRICE_OLD ? `<div class="red" style="font-size:11.5px">eski: ${agoTxt(priceT(k))}</div>` : ''}` : '—'}</td></tr>`; }).join('')}</table>
    ${S.opt && (S.opt.kripto || S.opt.etf) ? `<div class="mute" style="margin-top:6px">${S.opt.kripto ? 'Kripto: Yahoo Finance dolar fiyatı × dolar alış kuru (alınamazsa BtcTurk TL fiyatı). ' : ''}${S.opt.etf ? 'ETF: Yahoo Finance dolar fiyatı × dolar alış kuru (borsa kapalıyken son kapanış). ' : ''}Değişim son 24 saat / önceki kapanışa göre.</div>` : ''}
  </div>
  <div class="box"><h3>Varlıklarım</h3>
    ${Object.keys(groups).length ? `<table class="st">${Object.entries(groups).map(([k, g]) => `<tr><td>${ASSETS[k].ad} · ${fmtQ(g.qty)} ${ASSETS[k].birim}</td><td>${fmtTL0(g.val)}</td></tr>`).join('')}</table>` : '<div class="empty">Henüz varlık eklemedin.</div>'}
    <button class="btn" id="na">＋ Varlık ekle</button>
  </div>
  <div class="box"><h3>Borçlarım (kişilere: TL, altın, döviz)</h3>${debts.length ? plist(debts, 'red') : '<div class="empty">Borç yok.</div>'}<button class="btn sm sec" id="nb" style="margin-top:6px">＋ Borç ekle</button>
    <div class="mute" style="margin-top:6px">Borç, kuyumcunun satış fiyatıyla hesaplanır (geri ödemek için alman gereken tutar).</div></div>
  <div class="box"><h3>Alacaklarım</h3>${recv.length ? plist(recv, 'grn') : '<div class="empty">Alacak yok.</div>'}<button class="btn sm sec" id="nal" style="margin-top:6px">＋ Alacak ekle</button></div>
  ${rows.length ? `<div class="box"><h3>Alım kayıtları</h3><div class="list">${rows.map(r => `<div class="it" data-as="${r.a.id}"><div class="l"><div class="t">${ASSETS[r.a.type].ad} · ${fmtQ(r.a.qty)} ${ASSETS[r.a.type].birim}</div><div class="s">${r.a.date ? dLabelY(r.a.date) : ''}${r.a.cost ? ' · maliyet ' + fmtTL0(r.a.cost) : ''}${r.a.note ? ' · ' + esc(r.a.note) : ''}</div></div><div style="text-align:right"><div class="v">${r.noPr ? 'fiyat yok' : fmtTL0(r.val)}</div>${r.pl != null ? `<div class="${r.pl >= 0 ? 'grn' : 'red'}" style="font-size:12.5px">${r.pl >= 0 ? '+' : ''}${fmtTL0(r.pl)}</div>` : ''}</div></div>`).join('')}</div></div>` : ''}
  <div class="mute">Değer, kuyumcunun senden alış fiyatıyla hesaplanır (bozdurursan eline geçecek yaklaşık tutar).</div>`;
  $('#rf').onclick = () => fetchPrices(true);
  $('#na').onclick = () => assetSheet(null);
  $('#nb').onclick = () => assetSheet(null, 'borc');
  $('#nal').onclick = () => assetSheet(null, 'alacak');
  $$('[data-as]').forEach(el => el.onclick = () => assetSheet(el.dataset.as));
}
function assetSheet(id, dir0) {
  const a = id ? S.assets.find(x => x.id === id) : { type: dir0 && dir0 !== 'var' ? 'TL' : 'GRA', qty: '', cost: '', date: today(), note: '', dir: dir0 || 'var', kisi: '' };
  const dir = a.dir || 'var';
  openSheet(`<h2>${id ? 'Düzenle' : dir === 'borc' ? 'Borç ekle' : dir === 'alacak' ? 'Alacak ekle' : 'Varlık ekle'}</h2>
    ${dir !== 'var' ? `<div class="lbl" style="margin-top:0">${dir === 'borc' ? 'Kime borçlusun' : 'Kimden alacaklısın'}</div><input class="fld" id="ak" value="${esc(a.kisi || '')}" placeholder="Ad">` : ''}
    <div class="lbl" style="margin-top:0">Tür</div><div class="chips" id="at">${(dir !== 'var' ? ['TL'].concat(AK().filter(k => k !== 'TL')) : AK()).concat(aOn(a.type) ? [] : [a.type]).map(k => `<button class="chip ${k === a.type ? 'on' : ''}" data-k="${k}">${ASSETS[k].ad}</button>`).join('')}</div>
    <div class="grid2"><div><div class="lbl">Miktar (<span id="ab">${ASSETS[a.type].birim}</span>)</div><input class="fld" id="aq" inputmode="decimal" value="${a.qty === '' ? '' : a.type === 'TL' ? fmtN(a.qty) : qtyFld(a.qty)}"></div>
    ${dir === 'var' ? `<div><div class="lbl">Toplam maliyet ₺</div><input class="fld" id="ac" inputmode="decimal" placeholder="İsteğe bağlı" value="${a.cost ? fmtN(a.cost) : ''}"></div>` : '<div></div>'}</div>
    <div class="mute" id="aqn" style="margin-top:4px"></div>
    <div class="grid2"><div><div class="lbl">${dir === 'var' ? 'Alış tarihi' : 'Tarih'}</div><input type="date" min="2000-01-01" max="2099-12-31" class="fld" id="ad" value="${a.date || today()}"></div><div><div class="lbl">Not</div><input class="fld" id="an" value="${esc(a.note || '')}"></div></div>
    <button class="btn" id="as">Kaydet</button>${id ? `<button class="btn danger" id="ax">${dir === 'borc' ? 'Ödendi — sil' : dir === 'alacak' ? 'Tahsil edildi — sil' : 'Sil'}</button>` : ''}`, box => {
    let type = a.type;
    $$('#at .chip', box).forEach(b => b.onclick = () => { type = b.dataset.k; $$('#at .chip', box).forEach(x => x.classList.toggle('on', x === b)); $('#ab', box).textContent = ASSETS[type].birim; qn(); });
    const qn = () => { $('#aqn', box).innerHTML = qtyNote($('#aq', box).value, type); }; $('#aq', box).oninput = qn; qn();
    $('#as', box).onclick = () => {
      const qv = $('#aq', box).value, qty = parseQty(qv, type);
      if (!(qty > 0)) { toast(qtyErr(qv, type), true); return; }
      const cost = readN($('#ac', box), 'Maliyet'); if (cost === null) return;
      const rec = { type, qty, cost, date: validDate($('#ad', box).value) ? $('#ad', box).value : today(), note: $('#an', box).value.trim(), dir, kisi: $('#ak', box) ? $('#ak', box).value.trim() : '' };
      if (dir !== 'var' && !rec.kisi) { toast('Kişi adını gir', true); return; }
      if (type === 'TL') rec.cost = qty;
      if (id) { Object.assign(a, rec); const lt = a.txId && S.tx.find(t => t.id === a.txId); if (lt) Object.assign(lt, { atype: a.type, qty: a.qty, amount: a.type === 'TL' ? a.qty : (a.cost || lt.amount), date: a.date || lt.date }); } else S.assets.push(Object.assign({ id: uid() }, rec));
      save(); closeSheet(); vBirikim();
    };
    if (id) $('#ax', box).onclick = () => {
      if (a.txId && S.tx.some(t => t.id === a.txId)) { if (!window.confirm('Bu varlık bir birikim kaydından geldi. Varlık silinsin, birikim kaydı da silinsin mi? (İptal: vazgeç)')) return; S.tx = S.tx.filter(t => t.id !== a.txId); }
      else if (!confirmDel()) return;
      S.assets = S.assets.filter(x => x.id !== id); save(); closeSheet(); vBirikim(); };
  });
}

/* ---------- DİĞER ---------- */
function vDiger() {
  $('#view').innerHTML = `<div class="box list">
    ${[['esitle', 'Durumu eşitle', 'Girmeyi unuttuysan: yalnız bugünkü bakiyeleri yaz, farkı uygulama tamamlasın'], ['islemler', 'Tüm işlemler', 'Aylara göre liste, düzenle, sil'], ['duzenli', 'Düzenli ödemeler', 'Kira, fatura, abonelik… her ay kendiliğinden eklenir'], ['kategoriler', 'Kategoriler ve limitler', 'Aylık bütçe limiti koy, aşınca uyarı al'], ['neolur', 'Ne olur? Borç ve tasarruf hesabı', 'Harcamayı kısarsam, gelirim artarsa, tüm borçlarımı ne zaman kapatırım'], ['yedek', 'Yedekle / Excel / geri yükle', 'Telefon değişirse verin kaybolmasın'], ['ayarlar', 'Ayarlar', 'Yazı boyutu, parmak izi kilidi, son ödeme hatırlatmaları']]
      .map(([k, t, s]) => `<div class="it" data-go="${k}"><div class="l"><div class="t">${t}</div><div class="s">${s}</div></div><div class="mute">›</div></div>`).join('')}
  </div><div class="mute" style="text-align:center">Bütçe Defteri${VER ? ' · sürüm ' + esc(VER) : ''} · veriler yalnız bu telefonda tutulur</div>
  <div class="box" style="margin-top:12px"><div class="row"><b>Güncelleme</b><button class="btn sm sec" id="updChk">Güncelleme var mı?</button></div><button class="link" id="newsB" style="margin-top:6px">Yenilikler: son güncellemelerde neler değişti ›</button><div id="updOut" style="margin-top:8px"></div></div>`;
  $('#updChk').onclick = checkUpdate; $('#newsB').onclick = showNews;
  $$('[data-go]').forEach(el => el.onclick = () => el.dataset.go === 'yenilikler' ? showNews() : el.dataset.go === 'esitle' ? syncSheet() : el.dataset.go === 'avans' ? advanceSheet() : el.dataset.go === 'sifirla' ? resetSheet() : go(el.dataset.go));
}
/* ---------- Verileri sıfırla ---------- */
// İşlemler silinir; tanımlar kalır. Silinen kayıtların taşıdığı bilgi (bakiye, ödenen taksit) tanıma aktarılır ki hiçbir şey geri üretilmesin.
function withoutTx() {
  const d = JSON.parse(JSON.stringify(S)), T = today(), cash = nkBal();
  d.accts.forEach(a => { a.open = acctBal(acct(a.id), T); a.openDate = T; });
  d.loans.forEach(l => { const o = loan(l.id), k = Math.min(loanPaidCount(o), o.count); if (k) { l.next = loanDate(o, k); l.paid0 = o.paid0 + k; l.count = o.count - k; } });
  d.cards.forEach(c => { for (const k of Object.keys(c.per || {})) { delete c.per[k].paid; delete c.per[k].fz; delete c.per[k].yap; delete c.per[k].on; } delete c.yap; });
  d.assets.forEach(a => { delete a.txId; });
  d.nw = (d.nw || []).filter(x => x.m);
  d.nk = cash == null ? null : { bal: cash, flow: 0 };
  d.tx = []; delete d.lastSync;
  return d;
}
function withoutAll() { const b = blank(); for (const k of ['zoom', 'theme', 'opt', 'notif', 'lock']) if (S[k] !== undefined) b[k] = S[k]; return b; }
function resetSheet() {
  openSheet(`<h2>Verileri sıfırla</h2>
    <div class="box" style="margin:8px 0"><b>Önce yedek al</b><div class="mute" style="margin-top:4px">${S.lastBackup ? 'Son yedek: ' + new Date(S.lastBackup).toLocaleDateString('tr-TR') + '.' : 'Henüz yedek almadın.'} Silinen kayıtlar yedekten geri yüklenebilir.</div><button class="btn sec" id="rsB">Yedek dosyası oluştur</button></div>
    <div class="box" style="margin:8px 0"><b>Yalnız işlemleri sil</b><div class="mute" style="margin-top:4px">${S.tx.length} işlem silinir, kart borçları sıfırlanır. Kartlar, hesaplar (bugünkü bakiyeleriyle), krediler, birikimler, kişilere borçlar, düzenli ödemeler ve kategoriler kalır.</div><button class="btn danger" id="rsT">İşlemleri sil</button></div>
    <div class="box" style="margin:8px 0"><b>Her şeyi sil</b><div class="mute" style="margin-top:4px">Tüm kayıtlar, kartlar, hesaplar, krediler ve birikimler silinir; uygulama baştan başlar. Yalnız ayarların (görünüm, kilit, hatırlatma) kalır.</div><button class="btn danger" id="rsA">Her şeyi sil</button></div>
    <button class="btn sec" id="rsX">Vazgeç</button>`, box => {
    const run = (make, ask, why, msg) => {
      if (!window.confirm(ask) || !snapOrAsk(why)) return;
      const d = make(); BROKEN = null; setState(d); MONTH = ymOf(today()); closeSheet(); go('ozet');
      toast(msg, false, () => { if (restoreSnapshot()) go('ozet'); });
    };
    $('#rsB', box).onclick = exportData;
    $('#rsX', box).onclick = closeSheet;
    $('#rsT', box).onclick = () => { if (!S.tx.length) { toast('Silinecek işlem yok', true); return; } run(withoutTx, `${S.tx.length} işlemin hepsi silinsin mi? Kart borçların da sıfırlanır.`, 'işlemler silinmeden önce', 'İşlemler silindi'); };
    $('#rsA', box).onclick = () => run(withoutAll, 'HER ŞEY silinsin mi? Tüm işlemler, kartlar, hesaplar, krediler ve birikimler gider.', 'her şey silinmeden önce', 'Her şey silindi');
  });
}
/* ---------- Yenilikler ---------- */
// Yeni sürümde bir madde eklemek için listenin başına daha büyük id ile ekle.
const NEWS = [
  { id: 7, title: 'Aralık 2026 · dört küçük düzeltme', items: [
    ['Krediyi erken kapatmak', '“Erken kapattım” artık ödediğin tutarı, tarihi ve paranın nereden çıktığını sorar, gider olarak yazar. Yeniden açarsan bu kayıt silinir. Daha önce kapattığın kredinin ödemesi eksikse Kredi kategorisinde gider olarak ekle.'],
    ['Esnek hesaba eski tarihli para yatırma', 'Tarih, bakiyeyi girdiğin günden önceyse uygulama “Bakiyede zaten var mı?” diye sorar. Önceden böyle girip bakiyeye yansımayan bir kayıt varsa silip yeniden gir.'],
    ['Düzenli ödeme bildirimi', 'Bu ay zaten ödendi dediğin düzenli ödeme için o ay bildirim gelmez.'],
    ['Büyük yazıda kart borcu', 'En büyük yazıda yüksek borç yandaki tutarın üstüne binmez.']
  ] },
  { id: 6, title: 'Aralık 2026 · düzeltmeler', items: [
    ['Net varlıkta nakit', '“Durumu eşitle”de nakit ve bankadaki paranı yazdıysan artık net varlığa girer. Yazmadıysan Genel durum bunu söyler. Bu yüzden net varlığın bir kez yükselebilir.'],
    ['Miktarda nokta', '0.125 BTC artık 0,125 okunur. İki türlü okunabilen yazımda (2.125 gibi) uygulama sorar; kutunun altında okunan miktarı gösterir. Küçük miktarlar kırpılmaz. Daha önce noktayla girdiğin miktarları Birikim’den kontrol et.'],
    ['Zamanında ödenen kart', 'Ödemeyi geç kaydetsen de tarihi son ödeme gününden önceyse doğru ekstreye yazılır; “asgari ödenmedi” uyarısı ve faiz önerisi çıkmaz. Son ödeme günü hafta sonuna gelirse pazartesi de zamanında sayılır. Eski kayıtlar da düzelir.'],
    ['Esnek hesabı düzenlemek', 'Ekranda artık bugünkü bakiye yazar; değiştirince eski harcamalar ikinci kez düşmez.'],
    ['1 Ocak faiz sınırları', 'Kart faizi tahmini 1 Ocak 2027’den itibaren yeni borç sınırlarını (40 bin ve 200 bin ₺) kullanır.'],
    ['Konut kredisi', 'Krediyi düzenleyip türünü “Konut” seçersen kalan anapara doğru vergiyle hesaplanır.'],
    ['Kredi taksitleri', 'Kart silince ya da kapalı krediyi düzenleyince geçmiş taksitler ikinci kez yazılmaz.'],
    ['Yedek hatırlatması', 'Uygulamayı sık açsan da haftada bir gelir.'],
    ['Okunamayan tutar', 'Bakiye, limit, oran ya da maliyet okunamazsa 0 yazmak yerine uyarır.']
  ] },
  { id: 5, title: 'Aralık 2026 · daha sade', items: [
    ['Özet sadeleşti', 'En üstte ay sonu tahmini kalan, hemen altında uyarılar ve yaklaşan ödemeler. Genel durum, Hangi borç pahalı? ve diğer ayrıntılar kapalı başlar; başlığına dokununca açılır. Borç özeti kutusu kalktı.'],
    ['Kartlarda tek dokunuşla öde', 'Ekstrenin yanındaki “Öde” düğmesi ve “Sıradaki son ödeme” satırı doğrudan ödeme ekranını açar. Gelecek ayların ekstreleri “Süren taksitler ve ekstre ayrıntısı”nda.'],
    ['Ödeme kaydını düzelt', 'Kart ödemesi kaydına dokununca artık düzenleme açılır; silersen geri alabilirsin.'],
    ['Diğer menüsü kısaldı', 'Nakit avans Kartlar’da, Verileri sıfırla Yedek ekranında, Yenilikler Güncelleme kutusunda.'],
    ['Görünüm', 'Koyu temada düğmeler ve seçili seçenekler daha okunaklı; düğmeler parmakla daha kolay basılıyor; büyük yazıda taşmalar düzeldi.']
  ] },
  { id: 4, title: 'Aralık 2026 · yapılandırma ve yeni kurallar', items: [
    ['Borcu yapılandır', 'Kartlar sekmesinde her kartın altında. Kartın tüm borcunu (gelecek taksitler dahil) krediye çevirir; cebinden para çıkmış sayılmaz. Taksit kart ekstresine eklenebilir. Ekran, BDDK’nın 17 Aralık kararını (en çok 48 ay, aylık faiz en çok %2,94 + vergi) ve yapılandırmanın gerçek aylık maliyetini gösterir.'],
    ['Yeni asgari oranları', 'BDDK’nın 19 Kasım kararına göre: limit 100 bin ₺’ye kadar %20, 100–200 bin %30, üstü %40. Karta eklenen yapılandırma taksiti asgariye tamamen dahildir.'],
    ['Kısmi ödemenin bedeli', 'Ödeme ekranında, kalan kısma eklenecek faizi ve hep asgari ödersen borcun kaç ayda biteceğini gösterir.'],
    ['Önce gecikmiş asgari', 'Asgari ödenmemişse “Hangi borç pahalı?” önce onu söyler; günlük harcama payı gösterilmez.'],
    ['Nakit avans', 'Yeni sınırlar (en çok 3 taksit, limitin %25’i, en çok 40 bin ₺) ve tahmini ücret + faiz. Faiz çektiğin gün başlar.'],
    ['Limitler ve net varlık', 'Kategori limitleri harcama tarihine göre işler. Net varlıkta faiz oranı girilmiş kredi kalan anaparayla gösterilir.'],
    ['Daha kısa Özet', 'Borç özeti, son 6 ay, faiz gibi ayrıntı kutuları kapalı başlar; başlığa dokununca açılır.']
  ] },
  { id: 3, title: 'Aralık 2026 · sıfırlama', items: [
    ['Verileri sıfırla', 'Diğer menüsünün altında. İster yalnız işlemleri sil (kartlar, hesaplar, krediler ve birikimler kalır), ister her şeyi silip baştan başla. Silmeden önceki hâline bir kez geri dönebilirsin.']
  ] },
  { id: 2, title: 'Aralık 2026 · eşitleme', items: [
    ['Durumu eşitle', 'Bir süre kayıt girmediysen tek tek girmene gerek yok: bankadaki güncel bakiyeleri ve kart borçlarını yaz, farkı uygulama tamamlar. Kartlar sekmesinin üstünde ve Diğer menüsünde.'],
    ['Kayıtsız kategorisi', 'Eşitlemede nereye gittiği bilinmeyen para “Kayıtsız” yazılır. Kayda dokunup içinden market, yemek gibi parçalar ayırabilirsin.'],
    ['Nakit avans', 'Karttan çektiğin parayı tek ekranda gir: kart borcun artar, para seçtiğin hesaba geçer. Harcama sayılmaz; yalnız ücret ve faizi gider olur.'],
    ['Eşitleme hatırlatması', '7 gün hiç kayıt girmezsen bildirim gelir. Ayarlar’dan kapatabilirsin.']
  ] },
  { id: 1, title: 'Aralık 2026', items: [
    ['Yenilikler ekranı', 'Güncellemeden sonra neyin değiştiğini burada görürsün. Sonradan bakmak için: Diğer › Yenilikler.'],
    ['Çift kayıt uyarısı', 'Aynı gün, aynı tutar ve aynı ödeme yeriyle ikinci kez kayıt girersen sorar; istersen yine de eklersin.'],
    ['Kredide geçmiş tarih', 'Kredi eklerken veya düzenlerken ilk taksit tarihi geçmişteyse, kaç taksitin gider olarak işleneceğini söyleyip sorar. Fazla işlenmiş taksitleri silmeyi teklif eder.'],
    ['Geri al', 'Kredi, kart, hesap silince veya yedek yükleyince altta "Geri al" çıkar. Sonradan da Diğer › Yedek › Önceki hâle dön ile geri dönebilirsin.'],
    ['Bozuk kayıt koruması', 'Kayıtlar bir sebeple okunamazsa üstüne yazılmaz, ayrı saklanır. Diğer › Yedek’ten paylaşabilir veya tekrar deneyebilirsin.'],
    ['Eski fiyat işareti', 'Birikimde altın, döviz veya fon fiyatı uzun süre güncellenemezse yanında ne kadar eski olduğu yazar.']
  ] }
];
const NEWS_KEY = KEY + '-yenilik';
function newsSeen() { try { return +localStorage.getItem(NEWS_KEY) || 0; } catch (e) { return 0; } }
function newsMark() { try { localStorage.setItem(NEWS_KEY, String(NEWS[0].id)); } catch (e) { } }
function showNews() {
  openSheet(`<h2>Yenilikler</h2>${VER ? `<div class="mute">Sürüm ${esc(VER)}</div>` : ''}
    ${NEWS.map(n => `<div class="mute" style="margin-top:10px">${esc(n.title)}</div>${n.items.map(([t, d]) => `<div class="box" style="margin:8px 0"><b>${esc(t)}</b><div class="mute" style="margin-top:4px">${esc(d)}</div></div>`).join('')}`).join('')}
    <button class="btn" id="nwOk">Tamam</button>`, box => { $('#nwOk', box).onclick = () => { newsMark(); closeSheet(); }; });
  newsMark();
}
function newsOnStart() {
  if (newsSeen() >= NEWS[0].id) return;
  // Hiç kaydı olmayan (yeni kurulum) kişiye gösterme; sadece görüldü say.
  if (!BROKEN && !(S.tx || []).length && !(S.cards || []).length && !(S.accts || []).length && !(S.loans || []).length) { newsMark(); return; }
  let tries = 0;
  const t = () => {
    if (newsSeen() >= NEWS[0].id) return;
    if (!locked && $('#sheet').hidden && TAB === 'ozet') return showNews();
    if (++tries < 40) setTimeout(t, 1500);
  };
  setTimeout(t, BROKEN ? 4000 : 1500);
}
/* ---------- Ne olur? senaryo ---------- */
/* ---------- Tüm borçlar birlikte: ödeme planı simülasyonu ---------- */
// d: [{ n, bal, pr (aylık efektif faiz %), min (aylık zorunlu ödeme) }], E: aylık toplam bütçe, how: 'faiz' | 'kucuk'
function payoffSim(ds, E, how) {
  const L = ds.map((d, i) => ({ i, n: d.n, b: Math.max(0, d.bal), r: Math.max(0, d.pr || 0) / 100, min: Math.max(0, d.min || 0), mf: d.mf || 0, after: d.t === 'kart', int: 0, paid: 0, end: null }));
  const start = L.reduce((t, x) => t + x.b, 0), path = [start];
  let m = 0, tInt = 0, short = 0;
  while (L.some(x => x.b > 0.5) && m < 600) {
    m++;
    const accrue = after => { for (const x of L) if (x.b > 0.5 && x.after === after) { const it = x.b * x.r; x.b += it; x.int += it; tInt += it; } };
    accrue(false); // kredi, esnek hesap: ay içinde işleyen faiz
    let left = E;
    // 1) zorunlu ödemeler: kredi taksiti, kart asgarisi
    for (const x of L) { const need = x.mf ? x.b * x.mf : x.min; if (!(x.b > 0.5 && need > 0)) continue; const p = Math.min(x.b, need, Math.max(0, left)); x.b -= p; x.paid += p; left -= p; if (p < Math.min(x.b + p, need) - 0.5 && !short) short = m; }
    // 2) kalan bütçe seçilen sıraya göre (biten borcun taksiti de sıradakine geçer)
    const ord = L.filter(x => x.b > 0.5).sort(how === 'kucuk' ? (a, b) => a.b - b.b || b.r - a.r : (a, b) => b.r - a.r || a.b - b.b);
    for (const x of ord) { if (left <= 0.005) break; const p = Math.min(x.b, left); x.b -= p; x.paid += p; left -= p; }
    accrue(true); // kart: son ödemeden sonra kalan (devreden) kısma faiz
    for (const x of L) if (x.b <= 0.5 && x.end == null) { x.b = 0; x.end = m; }
    path.push(L.reduce((t, x) => t + x.b, 0));
    if (m >= 24 && path[m] >= path[m - 12] - 1) return { never: true, months: m, path, L, tInt, start, short };
  }
  return { never: L.some(x => x.b > 0.5), months: m, path, L, tInt, start, short };
}
function simBox(rows) {
  if (!rows.length) return '';
  const minSum = r2(rows.reduce((t, d) => t + (d.min || 0), 0));
  return `<div class="box"><h3>Tüm borçları birlikte kapatma planı</h3>
    <div class="mute">Kapatmak istediğin borçları seç, her ay borçlara toplam ne kadar ayırabileceğini yaz. Önce kredi taksitleri ve kart asgarileri ödenir, kalan para seçtiğin sıraya göre borçlara gider; biten borcun taksiti de sıradakine geçer.</div>
    <div class="lbl">Borçlar</div><div class="chips" id="pmD">${rows.map((d, i) => `<button class="chip on" data-pi="${i}">${esc(d.n)} · ${fmtTL0(d.bal)}</button>`).join('')}</div>
    <div class="lbl">Her ay borçlara toplam ₺</div><input class="fld" id="pmE" inputmode="decimal" placeholder="ör. ${fmtN(Math.max(1000, Math.ceil(minSum / 1000) * 1000 + 5000), 0)}">
    <div class="mute" id="pmMin" style="margin-top:4px"></div>
    <div class="lbl">Fazla para önce hangisine</div><div class="seg" id="pmH"><button class="on" data-h="faiz">En yüksek faizli</button><button data-h="kucuk">En küçük borç</button></div>
    <div id="pmOut" style="margin-top:12px"></div>
    <div class="mute" style="margin-top:6px">Yeni harcama ve yeni borç olmadığı varsayılır. Faizler aylık, vergiler dahil. Kartta ödemeden sonra devreden kısma faiz işler (taksitli harcamalar aslında faizsizdir, gerçek faiz biraz daha az olabilir). Kart asgarisi ${ASG_TXT}. Esnek hesabın zorunlu ödemesi yok ama faizi işler. Kişilere borç faizsizdir; altın/döviz borcunda kur değişimi hesaba katılmaz.</div></div>`;
}
function bindSim(rows) {
  if (!rows.length || !$('#pmOut')) return;
  const on = rows.map(() => true); let how = 'faiz';
  const calc = () => {
    const ds = rows.filter((d, i) => on[i]), E = parseAmount($('#pmE').value) || 0, minSum = r2(ds.reduce((t, d) => t + (d.min || 0), 0));
    $('#pmMin').innerHTML = ds.length ? `Seçilenlerin toplamı <b>${fmtTL0(ds.reduce((t, d) => t + d.bal, 0))}</b>${minSum ? ` · bu ayki zorunlu ödemeler (taksit + kart asgarisi) ~<b>${fmtTL0(minSum)}</b>` : ''}` : '';
    if (!ds.length) { $('#pmOut').innerHTML = '<div class="mute">En az bir borç seç.</div>'; return; }
    if (!(E > 0)) { $('#pmOut').innerHTML = '<div class="mute">Aylık tutarı yazınca plan burada çıkar.</div>'; return; }
    const R = payoffSim(ds, E, how), alt = payoffSim(ds, E, how === 'faiz' ? 'kucuk' : 'faiz');
    if (R.never) { $('#pmOut').innerHTML = `<div class="hint warn">Ayda ${fmtTL0(E)} ile bu borçlar kapanmıyor: faiz, ödediğinden hızlı büyüyor. ${minSum > E ? `Zorunlu ödemeler bile ~${fmtTL0(minSum)}. ` : ''}Tutarı artırıp tekrar dene.</div>`; return; }
    const T0 = ymOf(today()), endYm = addM(T0, R.months), yrs = Math.floor(R.months / 12), mo = R.months % 12;
    const n = R.path.length, W = 300, H = 100, mx = Math.max(...R.path) || 1, X = i => 10 + i * (W - 20) / Math.max(1, n - 1), Y = v => 8 + (1 - v / mx) * (H - 8);
    const step = Math.max(1, Math.ceil((n - 1) / 6)), line = R.path.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    const saved = alt.never ? null : r2(alt.tInt - R.tInt);
    $('#pmOut').innerHTML = `<div class="kpis"><div class="kpi dark" style="grid-column:1/3"><div class="k">Bütün seçili borçlar biter</div><div class="n">${ymLabel(endYm)}</div><div style="font-size:13px;margin-top:4px">${yrs ? yrs + ' yıl ' : ''}${mo ? mo + ' ay' : ''} sonra</div></div>
      <div class="kpi"><div class="k">Ödenecek toplam faiz</div><div class="n red">${fmtTL0(R.tInt)}</div></div><div class="kpi"><div class="k">Toplam ödeme</div><div class="n">${fmtTL0(R.start + R.tInt)}</div></div></div>
      ${R.short ? `<div class="hint warn" style="margin-top:8px">İlk aylarda bu tutar zorunlu ödemeleri (taksit + asgari) karşılamıyor; gerçekte gecikme faizi ve ceza işler. Plan, ödenebilen kadarıyla hesaplandı.</div>` : ''}
      <svg viewBox="0 0 ${W} ${H + 18}" width="100%" height="${H + 18}" style="margin-top:8px">
        <polygon points="10,${H} ${line} ${X(n - 1).toFixed(1)},${H}" fill="#b42318" opacity=".08"/>
        <polyline points="${line}" fill="none" stroke="#b42318" stroke-width="2"/>
        ${R.path.map((v, i) => i % step === 0 || i === n - 1 ? `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="9" fill="transparent" data-tip="${ymLabel(addM(T0, i))} sonunda kalan: ${fmtTL0(v)}"/><circle pointer-events="none" cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.5" fill="#b42318"/><text x="${X(i).toFixed(1)}" y="${H + 14}" font-size="10.5" text-anchor="middle" fill="#5b6576">${ymShort(addM(T0, i))} ${addM(T0, i).slice(2, 4)}</text>` : '').join('')}
        <text x="12" y="8" font-size="10.5" fill="#5b6576">${fmtTL0(mx)}</text>
      </svg>
      <table class="st" style="margin-top:6px"><tr><td class="mute">Borç</td><td class="mute" style="text-align:right">Biter · faizi</td></tr>
      ${R.L.slice().sort((a, b) => a.end - b.end).map(x => `<tr><td>${esc(x.n)}</td><td>${ymLabel(addM(T0, x.end))}<div class="mute">${ds[x.i] && ds[x.i].r === null ? 'faiz oranı bilinmiyor' : fmtTL0(x.int) + ' faiz'}</div></td></tr>`).join('')}</table>
      ${saved != null && Math.abs(saved) >= 1 ? `<div class="hint" style="margin-top:8px">${saved > 0 ? `Bu sıra, “${how === 'faiz' ? 'en küçük borç' : 'en yüksek faizli'}” sırasına göre <b>${fmtTL0(saved)}</b> daha az faiz ödetir${alt.months !== R.months ? ` ve ${Math.abs(alt.months - R.months)} ay ${alt.months > R.months ? 'erken' : 'geç'} bitirir` : ''}.` : `“${how === 'faiz' ? 'En küçük borç' : 'En yüksek faizli'}” sırası <b>${fmtTL0(-saved)}</b> daha az faiz ödetir${alt.months !== R.months ? ` (${Math.abs(alt.months - R.months)} ay ${alt.months < R.months ? 'erken' : 'geç'} biter)` : ''}; buna karşılık bu sırada küçük borçlar daha erken kapanır.`}</div>` : ''}`;
  };
  $$('#pmD [data-pi]').forEach(b => b.onclick = () => { const i = +b.dataset.pi; on[i] = !on[i]; b.classList.toggle('on', on[i]); calc(); });
  $$('#pmH button').forEach(b => b.onclick = () => { how = b.dataset.h; $$('#pmH button').forEach(x => x.classList.toggle('on', x === b)); calc(); });
  $('#pmE').oninput = calc;
  calc();
}
function vNeOlur() {
  const M = ymOf(today()), ms = [1, 2, 3].map(k => addM(M, -k)).map(monthCalc).filter(m => m.gelir > 0 || m.gider > 0);
  const n = ms.length, G = n ? r2(ms.reduce((a, m) => a + m.gelir, 0) / n) : 0, X = n ? r2(ms.reduce((a, m) => a + m.gider, 0) / n) : 0;
  const allD = costRows(), debts = allD.filter(r => r.fb > 0.5 && r.eff > 0), simRows = allD.filter(r => r.bal > 0.5);
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>Ne olur?</h3>
  ${n ? `<div class="mute">Son ${n} ayın ortalaması: gelir ${fmtTL0(G)}, harcama ${fmtTL0(X)} (kart harcamaları, faiz ve kredi taksitleri dahil).</div>
    <div class="lbl">Harcamayı azalt: <b id="vx">%0</b></div><input type="range" id="sx" min="0" max="50" step="5" value="0" style="width:100%">
    <div class="lbl">Gelir artışı: <b id="vg">%0</b></div><input type="range" id="sg" min="0" max="50" step="5" value="0" style="width:100%">
    ${debts.length ? `<div class="lbl">Her ay borca fazladan ₺</div><input class="fld" id="se" inputmode="decimal" placeholder="ör. 2.000">
    <div class="lbl">Hangi borca</div><div class="chips" id="sd">${debts.map((d, i) => `<button class="chip ${i ? '' : 'on'}" data-i="${i}">${esc(d.n)}</button>`).join('')}</div>` : ''}
    <div id="sout" style="margin-top:12px"></div>` : '<div class="mute">Hesap için en az bir aylık gelir ve harcama kaydı gerekiyor.</div>'}
  </div>${simBox(simRows)}<div class="mute">Geçmiş ortalamaya dayalı kaba bir tahmindir; faiz oranları ve fiyatlar değişebilir.</div>`;
  $('#back').onclick = () => go('diger');
  bindSim(simRows);
  if (!n) return;
  let di = 0;
  const calc = () => {
    const px = +$('#sx').value, pg = +$('#sg').value; $('#vx').textContent = '%' + px; $('#vg').textContent = '%' + pg;
    const G2 = G * (1 + pg / 100), X2 = X * (1 - px / 100), net = G - X, net2 = G2 - X2, E = $('#se') ? Math.max(0, parseAmount($('#se').value) || 0) : 0;
    let h = `<table class="st"><tr><td></td><td class="mute">Şu an</td><td class="mute">Senaryo</td></tr>
      <tr><td>Aylık gelir</td><td>${fmtTL0(G)}</td><td>${fmtTL0(G2)}</td></tr><tr><td>Aylık harcama</td><td>${fmtTL0(X)}</td><td>${fmtTL0(X2)}</td></tr>
      <tr><td><b>Ayda kalan</b></td><td class="${net < 0 ? 'red' : ''}">${fmtTL0(net)}</td><td class="${net2 < 0 ? 'red' : 'grn'}"><b>${fmtTL0(net2)}</b></td></tr>
      <tr><td>12 ayda toplam</td><td>${fmtTL0(net * 12)}</td><td><b>${fmtTL0(net2 * 12)}</b></td></tr></table>`;
    if (px || pg) h += `<div class="hint" style="margin-top:8px">Bu değişiklik ayda <b>${fmtTL0(net2 - net)}</b>, bir yılda <b>${fmtTL0((net2 - net) * 12)}</b> fark eder.</div>`;
    if (E > 0 && debts[di]) {
      const d = debts[di], r = d.eff / 100;
      const mp = d.t === 'kredi' ? (d.min || 0) : 0, P = mp + E; // kredide normal taksit + fazladan
      let b = d.fb, faiz = 0, m = 0; while (b > 0.5 && m < 600) { const i = b * r; faiz += i; b = b + i - P; m++; if (P <= b * r - 1e-9 && b > 0) { m = Infinity; break; } }
      const i12 = pay => { let bb = d.fb, ff = 0; for (let k = 0; k < 12 && bb > 0.5; k++) { const i = bb * r; ff += i; bb = Math.max(0, bb + i - pay); } return ff; }, f12 = i12(P);
      const base12 = mp ? i12(mp) : d.fb * r * 12;
      h += `<div class="hint" style="margin-top:8px"><b>${esc(d.n)}</b> (${fmtTL0(d.fb)}, aylık ~%${fmtN(d.eff, 1)}): her ay ${fmtTL0(E)} fazladan ödersen${mp ? ` (taksitle birlikte ${fmtTL0(P)})` : ''} ${m === Infinity ? 'bu tutar faizi bile karşılamıyor, borç kapanmaz' : `yaklaşık <b>${m} ayda</b> kapanır`}. ${mp ? 'Yalnız taksit ödemeye göre' : 'Bakiyeyi sabit taşımaya göre'} ilk 12 ayda ~<b>${fmtTL0(Math.max(0, base12 - f12))}</b> faiz kurtarır.${E > net2 ? ` <span class="red">Not: bu tutar senaryodaki aylık kalandan (${fmtTL0(net2)}) fazla.</span>` : ''}</div>`;
    }
    $('#sout').innerHTML = h;
  };
  ['#sx', '#sg', '#se'].forEach(q => { const el = $(q); if (el) el.oninput = calc; });
  $$('#sd [data-i]').forEach(b => b.onclick = () => { di = +b.dataset.i; $$('#sd .chip').forEach(x => x.classList.toggle('on', x === b)); calc(); });
  calc();
}
function vDuzenli() {
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>Düzenli ödemeler ve gelirler</h3><div class="list">
  ${S.recur.length ? S.recur.map(r => `<div class="it" data-r="${r.id}"><div class="l"><div class="t">${esc(r.name)} ${r.active ? '' : '<span class="tag">Durduruldu</span>'}</div><div class="s">Her ayın ${r.day}. günü · ${esc(catName(r.cat))} · ${r.pay === 'nakit' ? (r.kind === 'gelir' ? 'Gelir' : 'Nakit') : esc(payName(r.pay))}</div></div><div class="v ${r.kind === 'gelir' ? 'grn' : ''}">${fmtTL(r.amount)}</div></div>`).join('') : '<div class="empty">Henüz yok. Kira, elektrik, su, doğalgaz, internet, telefon, abonelikler, maaş gibi her ay tekrarlananları ekle.</div>'}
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
    <div class="lbl" style="margin-top:0">Ad</div><input class="fld" id="rn" maxlength="120" placeholder="ör. Kira, Elektrik, Netflix" value="${esc(r.name)}">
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
      $('#rp', box).innerHTML = `<button class="chip ${pay === 'nakit' ? 'on' : ''}" data-id="nakit">Nakit / Banka</button>` + (kind === 'gider' ? liveCards(pay) : []).concat(S.accts || []).map(c => `<button class="chip ${c.id === pay ? 'on' : ''}" data-id="${c.id}">${esc(c.name)}</button>`).join('');
      $$('#rp .chip', box).forEach(b => b.onclick = () => { pay = b.dataset.id; draw(); });
    };
    $('#rn', box).oninput = e => { const v = e.target.value.trim().toLocaleLowerCase('tr'); const m = S.cats.find(c => c.kind === kind && c.name.toLocaleLowerCase('tr') === v); if (m && m.id !== catId) { catId = m.id; draw(); } };
    $$('#rk button', box).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('#rk button', box).forEach(x => x.classList.toggle('on', x === b)); draw(); });
    draw();
    $('#rsv', box).onclick = () => {
      const name = $('#rn', box).value.trim(), amount = r2(parseAmount($('#ra', box).value)), day = parseInt($('#rd', box).value);
      if (!name || !(amount > 0)) { toast('Ad ve tutar gir', true); return; }
      if (!(day >= 1 && day <= 31)) { toast('Gün 1–31 arası olmalı', true); return; }
      const rec = { name, kind, amount: r2(amount), day, cat: catId, pay: kind === 'gelir' && card(pay) ? 'nakit' : pay };
      if (id) { const was = r.active, now = $('#rac', box).checked; Object.assign(r, rec, { active: now }); if (!was && now) r.last = [r.last, addM(ymOf(today()), -1), r.start && addM(r.start, -1)].filter(Boolean).sort().pop(); }
      else {
        let st = $('#rs', box).value || ymOf(today()); if (!/^\d{4}-\d\d$/.test(st) || st < '2000-01') st = ymOf(today());
        const cnt = (+ymOf(today()).slice(0, 4) - +st.slice(0, 4)) * 12 + (+ymOf(today()).slice(5) - +st.slice(5));
        if (cnt > 2 && !window.confirm(`İlk ay ${ymLabel(st)}: geçmiş ${cnt} ay için de kayıt oluşturulacak. Devam edilsin mi?`)) return;
        const nr = Object.assign({ id: uid(), active: true, start: st, last: null }, rec);
        const curYm = ymOf(today());
        if (st <= curYm) {
          const lc = name.toLocaleLowerCase('tr');
          const dup = S.tx.find(t => t.kind === rec.kind && ymOf(t.date) === curYm && !t.recur && !t.loan && (t.cat === rec.cat || (t.note || '').toLocaleLowerCase('tr').includes(lc)) && (Math.abs(t.amount - rec.amount) < 0.01 || (t.note || '').toLocaleLowerCase('tr').includes(lc)));
          if (dup && window.confirm(`Bu ay için zaten bir kayıt var: ${catName(dup.cat)} ${fmtTL(dup.amount)} (${dLabel(dup.date)}).\nTamam: otomatik ekleme gelecek aydan başlasın · İptal: bu ay da eklensin`)) nr.last = curYm;
        }
        S.recur.push(nr);
      }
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
    <div class="lbl" style="margin-top:0">Ad</div><input class="fld" id="kn" maxlength="120" value="${esc(c.name)}">
    ${c.kind === 'gider' ? `<div class="lbl">Aylık limit ₺ (boş = limit yok)</div><input class="fld" id="kl" inputmode="decimal" value="${c.limit ? fmtN(c.limit) : ''}">` : ''}
    <button class="btn" id="ks">Kaydet</button>${id ? '<button class="btn danger" id="kx">Sil</button>' : ''}`, box => {
    $('#ks', box).onclick = () => {
      const name = $('#kn', box).value.trim(); if (!name) { toast('Ad gir', true); return; }
      if (S.cats.some(x => x.id !== id && x.kind === c.kind && x.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) { toast('Bu adda kategori zaten var', true); return; }
      const lv = $('#kl', box) ? $('#kl', box).value.trim() : '';
      const limit = lv ? parseAmount(lv) : 0;
      if (lv && !(limit >= 0)) { toast('Limit geçerli bir tutar olmalı', true); return; }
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
  <div class="box"><h3>Yedekle</h3><div class="mute">${S.lastBackup ? 'Son yedek: ' + new Date(S.lastBackup).toLocaleDateString('tr-TR') + '. ' : ''}Tüm verileri tek bir dosya olarak dışa aktarır. Dosyayı Drive'a, e-postana ya da WhatsApp'ta kendine gönder.</div>
    <button class="btn" id="ex">Yedek dosyası oluştur</button></div>
  <div class="box"><h3>Excel'e aktar</h3><div class="mute">Excel'de açılan tablo (CSV): önce tüm işlemler, altında kartlar, esnek hesaplar, krediler, birikimler, kişilere borçlar, alacaklar, düzenli ödemeler ve net varlık geçmişi. Geri yüklemek için yedek dosyasını kullan.</div>
    <button class="btn sec" id="csv">Excel dosyası oluştur</button></div>
  <div class="box"><h3>Geri yükle</h3><div class="mute">Yedek dosyasını seçince buradaki mevcut verilerin yerine geçer. Yüklemeden önceki hâlin aşağıda saklanır.</div>
    <button class="btn sec" id="im">Yedek dosyası seç</button></div>
  ${(() => { const j = snapInfo(); return j ? `<div class="box"><h3>Önceki hâle dön</h3><div class="mute">${esc(j.why)} saklanan hâl · ${new Date(j.at).toLocaleString('tr-TR').slice(0, 16)} · ${(j.d.tx || []).length} işlem. Dönersen şimdiki hâlin de burada saklanır, istersen tekrar geçebilirsin.</div>
    <button class="btn sec" id="snapBack">Bu hâle dön</button></div>` : ''; })()}
  ${(() => { let r = null; try { r = localStorage.getItem(KEY + '-bozuk'); } catch (e) { } return r ? `<div class="box"><h3 class="red">Okunamayan eski veri</h3><div class="mute">Uygulama bir ara kayıtlarını okuyamadı; üstüne yazmadan ayrı sakladı (${fmtN(r.length / 1024, 0)} KB). Bu dosyayı paylaşırsan kurtarmayı deneyebiliriz.</div>
    <button class="btn sec" id="brokenShare">Okunamayan veriyi paylaş</button><button class="btn sec" id="brokenTry">Yeniden okumayı dene</button></div>` : ''; })()}
  <div class="box"><h3>Yedekte neler var</h3><table class="st">${backupRows(S).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
    <div class="mute" style="margin-top:6px">Yedek dosyası bunların hepsini içerir; geri yükleyince hepsi geri gelir.</div></div>
  <div class="box"><h3>Verileri sıfırla</h3><div class="mute">Yalnız işlemleri ya da her şeyi sil, baştan başla.</div><button class="btn danger" id="rsGo">Verileri sıfırla</button></div>`;
  $('#back').onclick = () => go('diger');
  $('#ex').onclick = exportData; $('#rsGo').onclick = resetSheet;
  $('#csv').onclick = exportCSV;
  $('#im').onclick = () => $('#importFile').click();
  if ($('#snapBack')) $('#snapBack').onclick = () => { if (window.confirm('Saklanan önceki hâle dönülsün mü? Şimdiki hâlin de saklanır.') && restoreSnapshot()) go('yedek'); };
  if ($('#brokenShare')) $('#brokenShare').onclick = () => { try { shareFile(`butce-okunamayan-${today()}.json`, localStorage.getItem(KEY + '-bozuk') || '', 'application/json', 'Okunamayan veri'); } catch (e) { } };
  if ($('#brokenTry')) $('#brokenTry').onclick = () => {
    let d = null; try { d = JSON.parse(localStorage.getItem(KEY + '-bozuk')); normalize(JSON.parse(JSON.stringify(d))); } catch (e) { d = null; }
    if (!d || typeof d !== 'object' || !Array.isArray(d.tx)) { toast('Bu veri hâlâ okunamıyor. Paylaşıp kurtarmayı deneyebiliriz.', true); return; }
    if (!window.confirm(`Okunabildi: ${d.tx.length} işlem. Mevcut verilerin yerine geçsin mi?`) || !snapOrAsk('okunamayan veri geri yüklenmeden önce')) return;
    BROKEN = null; setState(d); try { localStorage.removeItem(KEY + '-bozuk'); } catch (e) { } toast('Veriler geri geldi'); go('yedek');
  };
}
function backupRows(d) {
  const A = d.assets || [], cnt = dir => A.filter(a => (a.dir || 'var') === dir).length;
  return [['İşlem (harcama, gelir, birikim, ödeme)', (d.tx || []).length], ['Kredi kartı', (d.cards || []).length], ['Esnek hesap (KMH)', (d.accts || []).length], ['Kredi ve taksitleri', (d.loans || []).length], ['Düzenli ödeme / gelir', (d.recur || []).length],
    ['Birikim (altın, döviz, TL, kripto, ETF)', cnt('var')], ['Kişilere borç', cnt('borc')], ['Alacak', cnt('alacak')], ['Kategori ve limitler', (d.cats || []).length], ['Aylık birikim hedefi', d.goal && d.goal.amt ? 'var' : 'yok'], ['Net varlık geçmişi (ay)', (d.nw || []).length], ['Ayarlar (görünüm, kilit, hatırlatma, kripto/ETF)', 'var']];
}
function backupDue() { return S.tx.length >= 5 && (!S.lastBackup || Date.now() - S.lastBackup > 7 * 864e5); }
async function shareFile(name, data, mime, title) {
  const C = window.Capacitor, P = C && C.Plugins;
  if (C && C.isNativePlatform && C.isNativePlatform() && P.Filesystem && P.Share) {
    try {
      const w = await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE', encoding: 'utf8' });
      await P.Share.share({ title, files: [w.uri], dialogTitle: title });
      return true;
    } catch (e) { if (String(e && e.message).match(/cancel/i)) return false; toast('Paylaşım açılamadı: ' + (e.message || e), true); return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: mime })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000); return true;
}
function exportCSV() {
  const q = (v, txt) => { v = String(v ?? ''); if (txt && /^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const num = n => String(r2(n)).replace('.', ',');
  const TUR = { gider: 'Gider', gelir: 'Gelir', transfer: 'Aktarım', odeme: 'Kart ödemesi', birikim: 'Birikim' };
  const head = ['Tarih', 'Tür', 'Kategori', 'Tutar', 'Ödeme / hesap', 'Taksit', 'Aylık taksit', 'İlk ekstre', 'Son ödeme', 'Not', 'Geçmiş taksitler önceden ödendi'];
  const rows = [...S.tx].sort((a, b) => a.date.localeCompare(b.date)).map(t => {
    const c = t.kind === 'gider' ? card(t.pay) : t.from ? card(t.from) : null, s0 = c ? stmtFor(c, t.date) : '';
    return [t.date, TUR[t.kind] || t.kind, t.kind === 'odeme' ? payName(t.card) : t.kind === 'birikim' ? (t.atype && t.atype !== 'TL' ? `${ASSETS[t.atype].ad} ${String(t.qty).replace('.', ',')} ${ASSETS[t.atype].birim}` : 'TL birikim') : t.cat ? catName(t.cat) : (t.kind === 'gider' ? 'Belirsiz' : t.from ? trName(t) : ''), num(t.amount), t.from ? `${payName(t.from)} → ${payName(t.pay)}` : payName(t.pay), t.inst > 1 ? t.inst : '', t.inst > 1 ? (() => { const ct = Math.round(t.amount * 100), pc = Math.floor(ct / t.inst), f = ct - pc * (t.inst - 1); return f === pc ? num(pc / 100) : `${num(f / 100)} (ilk), ${num(pc / 100)}`; })() : '', s0 ? ymLabel(s0) : (t.stmt ? ymLabel(t.stmt) : ''), c ? dueDate(c, s0) : '', t.note || '', t.paidBefore ? 'Evet' : ''];
  });
  const line = r => r.map((v, i) => q(v, [1, 2, 4, 7, 9, 10].includes(i))).join(';'), txt = r => r.map(v => /^-?\d+(,\d+)?$/.test(String(v)) ? String(v) : q(v, true)).join(';');
  const sec = (title, h, rs) => ['', '', txt([title]), txt(h)].concat(rs.length ? rs.map(txt) : [txt(['(yok)'])]);
  const T = today(), out = [line(head)].concat(rows.map(line));
  out.push(...sec('KREDİ KARTLARI', ['Kart', 'Kesim günü', 'Son ödeme günü', 'Limit', 'Güncel borç (tüm ekstreler)', 'Aylık faiz %'], S.cards.map(c => [c.name, c.cut, c.due, num(c.limit || 0), num(cardDebt(c)), c.rate ? num(c.rate) : ''])));
  out.push(...sec('ESNEK HESAPLAR (KMH)', ['Hesap', 'Bugünkü bakiye', 'Ek hesap limiti', 'Aylık faiz %', 'Açılış bakiyesi', 'Açılış tarihi'], (S.accts || []).map(a => [a.name, num(acctBal(a, T)), num(a.limit || 0), num(a.rate || 0), num(a.open || 0), a.openDate])));
  out.push(...sec('KREDİLER', ['Kredi', 'Aylık taksit', 'Kalan taksit sayısı', 'Kalan taksitler toplamı', 'Sonraki taksit', 'Son taksit', 'Aylık faiz %', 'Ödeme hesabı', 'Durum'], (S.loans || []).map(l => { const sc = loanSched(l); return [l.name, num(l.amount), sc.length, num(loanRemain(l)), sc.length ? sc[0].date : '', sc.length ? sc[sc.length - 1].date : '', l.rate ? num(l.rate) : '', payName(l.pay), l.closed ? 'Erken kapatıldı' : sc.length ? 'Sürüyor' : 'Bitti']; })));
  const asRow = a => { const pr = priceOf(a.type, (a.dir || 'var') === 'borc' ? 'sell' : 'buy'); return [a.kisi || '', ASSETS[a.type].ad, String(a.qty).replace('.', ','), ASSETS[a.type].birim, pr == null ? '' : num(a.qty * pr), a.cost ? num(a.cost) : '', a.date || '', a.note || '']; };
  const ah = ['Kişi', 'Tür', 'Miktar', 'Birim', 'Bugünkü TL değeri', 'Maliyet', 'Tarih', 'Not'];
  out.push(...sec('BİRİKİMLER', ah, S.assets.filter(a => (a.dir || 'var') === 'var').map(asRow)));
  out.push(...sec('KİŞİLERE BORÇLARIM', ah, S.assets.filter(a => a.dir === 'borc').map(asRow)));
  out.push(...sec('ALACAKLARIM', ah, S.assets.filter(a => a.dir === 'alacak').map(asRow)));
  out.push(...sec('DÜZENLİ ÖDEMELER VE GELİRLER', ['Ad', 'Tür', 'Ayın günü', 'Tutar', 'Kategori', 'Ödeme', 'Durum'], S.recur.map(r => [r.name, r.kind === 'gelir' ? 'Gelir' : 'Gider', r.day, num(r.amount), catName(r.cat), payName(r.pay), r.active ? 'Aktif' : 'Durduruldu'])));
  out.push(...sec('KATEGORİ LİMİTLERİ', ['Kategori', 'Tür', 'Aylık limit'], S.cats.map(c => [c.name, c.kind === 'gelir' ? 'Gelir' : 'Gider', c.limit ? num(c.limit) : ''])));
  out.push(...sec('NET VARLIK GEÇMİŞİ', ['Ay', 'Net varlık', 'Kaynak'], (S.nw || []).map(x => [x.ym, num(x.v), x.m ? 'Elle girildi' : 'Uygulama'])));
  if (S.goal) out.push(...sec('AYLIK BİRİKİM HEDEFİ', ['Tutar'], [[num(S.goal.amt)]]));
  const csv = '\ufeff' + out.join('\r\n');
  shareFile(`butce-${today()}.csv`, csv, 'text/csv', 'Bütçe kayıtları (Excel)');
}
async function exportData() {
  const name = `butce-yedek-${today()}.json`;
  const old = S.lastBackup; S.lastBackup = Date.now(); const data = JSON.stringify(Object.assign({}, S, { app: 'Bütçe Defteri', exported: new Date().toISOString() }));
  if (await shareFile(name, data, 'application/json', 'Yedeği nereye kaydedeyim?')) { save(); toast('Yedek hazır. Drive veya WhatsApp\'ta sakla.'); if (TAB === 'ekle') vEkle(); }
  else { S.lastBackup = old; }
}
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || typeof d !== 'object' || !Array.isArray(d.tx) || !Array.isArray(d.cats) || !Array.isArray(d.cards) || !d.cats.length) throw new Error('format');
    const nd = normalize(JSON.parse(JSON.stringify(d)));
    if (!window.confirm(`Yedekte:\n${backupRows(nd).filter(r => r[1] !== 0 && r[1] !== 'yok').slice(0, 11).map(([k, v]) => `• ${k}: ${v}`).join('\n')}\n\nMevcut verilerin yerine geçsin mi?`)) return;
    if (!snapOrAsk('yedek geri yüklenmeden önce')) return;
    BROKEN = null; setState(d); go('diger'); toast('Yedek geri yüklendi', false, () => { if (restoreSnapshot()) go('diger'); });
  } catch (err) { toast('Bu dosya geçerli bir yedek değil', true); }
};

/* ---------- AYARLAR: kilit + bildirimler ---------- */
const NATIVE = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const PL = n => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins[n];
function vAyarlar() {
  const n = S.notif || { on: true, days: 3 };
  $('#view').innerHTML = `<button class="link" id="back">‹ Diğer</button>
  <div class="box"><h3>Görünüm</h3><div class="chips" id="th">${[['auto', 'Telefona göre'], ['light', 'Açık'], ['dark', 'Koyu']].map(([k, l]) => `<button class="chip ${(S.theme || 'auto') === k ? 'on' : ''}" data-th="${k}">${l}</button>`).join('')}</div><div class="mute" style="margin-top:6px">“Telefona göre”: telefon karanlık moddaysa uygulama da koyu olur.</div></div>
  <div class="box"><h3>Yazı boyutu</h3><div class="chips" id="fz">${[['1', 'Normal'], ['1.12', 'Büyük'], ['1.25', 'Çok büyük']].map(([k, l]) => `<button class="chip ${String(S.zoom || 1) === k ? 'on' : ''}" data-z="${k}">${l}</button>`).join('')}</div></div>
  <div class="box"><h3>Uygulama kilidi</h3>
    <div class="row"><span>Açılışta parmak izi / yüz / ekran kilidi iste</span><input type="checkbox" id="lk" ${S.lock ? 'checked' : ''} style="width:22px;height:22px;flex:none"></div>
    <div class="mute" style="margin-top:6px">Telefonda parmak izi yoksa telefonun kendi şifresi/deseni sorulur.</div></div>
  <div class="box"><h3>Birikim türleri</h3>
    ${Object.entries(GROUPS).map(([g, ad]) => `<div class="row" style="margin-bottom:8px"><span>${ad}<div class="mute">${Object.keys(ASSETS).filter(k => ASSETS[k].g === g).map(k => ASSETS[k].y || ASSETS[k].birim).join(', ')}</div></span><input type="checkbox" data-og="${g}" ${S.opt && S.opt[g] ? 'checked' : ''} style="width:22px;height:22px;flex:none"></div>`).join('')}
    <div class="mute">Açınca Birikim sekmesinde bu türler de çıkar, canlı fiyatla TL'ye çevrilir ve toplam varlığa eklenir. Kapatınca girdiğin kayıtlar silinmez, yalnız gizlenir ve toplamlardan çıkar; fiyatları da çekilmez.</div></div>
  <div class="box"><h3>Ödeme hatırlatması</h3>
    <div class="row"><span>Kart son ödeme günü, kredi taksiti ve düzenli ödeme bildirimi</span><input type="checkbox" id="no" ${n.on ? 'checked' : ''} style="width:22px;height:22px;flex:none"></div>
    <div class="lbl">Kaç gün önce</div><div class="chips" id="nd">${[1, 2, 3, 5, 7].map(d => `<button class="chip ${n.days === d ? 'on' : ''}" data-d="${d}">${d} gün</button>`).join('')}</div>
    <div class="mute" style="margin-top:8px">Ödenmemiş her ekstre, her kredi taksiti ve nakit/hesaptan ödenen her düzenli gider için seçtiğin gün önce saat 10:00'da ve ödeme günü sabah 09:30'da bildirim gelir (internet gerekmez, telefon yeniden başlasa da kalır). Haftada bir de yedek hatırlatması gelir.</div>
    <div class="row" style="margin-top:12px"><span>7 gün kayıt girmezsem eşitlemeyi hatırlat</span><input type="checkbox" id="nsy" ${n.sync !== false ? 'checked' : ''} ${n.on ? '' : 'disabled'} style="width:22px;height:22px;flex:none"></div>
    <button class="btn sec" id="nt">Deneme bildirimi gönder</button></div>`;
  $('#back').onclick = () => go('diger');
  $$('#fz .chip').forEach(b => b.onclick = () => { S.zoom = +b.dataset.z; save(); applyZoom(); vAyarlar(); });
  $$('#th .chip').forEach(b => b.onclick = () => { S.theme = b.dataset.th; save(); applyTheme(); vAyarlar(); });
  $('#lk').onchange = async e => {
    if (e.target.checked) {
      const B = PL('NativeBiometric');
      if (!NATIVE() || !B) { toast('Kilit yalnız telefondaki uygulamada çalışır', true); e.target.checked = false; return; }
      try { await B.verifyIdentity({ reason: 'Kilidi açmak için doğrula', title: 'Bütçe Defteri', subtitle: 'Kilidi açmak için doğrula', useFallback: true, negativeButtonText: 'Vazgeç' }); S.lock = true; save(); toast('Kilit açıldı'); }
      catch (err) { e.target.checked = false; toast('Doğrulama yapılamadı', true); }
    } else { S.lock = false; save(); }
  };
  $$('[data-og]').forEach(el => el.onchange = () => { S.opt = Object.assign({ kripto: false, etf: false }, S.opt, { [el.dataset.og]: el.checked }); save(); if (el.checked) { toast(`${GROUPS[el.dataset.og]} açıldı · fiyatlar alınıyor`); fetchPrices(true); } else { recordNW(); toast(`${GROUPS[el.dataset.og]} gizlendi (kayıtların duruyor)`); } });
  $('#no').onchange = e => { S.notif = Object.assign({ days: 3 }, S.notif, { on: e.target.checked }); save(); scheduleNotifs(true); $('#nsy').disabled = !e.target.checked; };
  $('#nsy').onchange = e => { S.notif = Object.assign({ on: true, days: 3 }, S.notif, { sync: e.target.checked }); save(); scheduleNotifs(true); };
  $$('#nd .chip').forEach(b => b.onclick = () => { S.notif = Object.assign({ on: true }, S.notif, { days: +b.dataset.d }); save(); scheduleNotifs(true); vAyarlar(); });
  $('#nt').onclick = async () => {
    const L = PL('LocalNotifications'); if (!NATIVE() || !L) { toast('Bildirim yalnız telefonda çalışır', true); return; }
    if (!(await notifPerm(true))) return;
    await L.schedule({ notifications: [{ id: 999, title: 'Bütçe Defteri', body: 'Bildirimler çalışıyor ✓', schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true } }] });
    toast('3 saniye içinde bildirim gelecek');
  };
}
async function notifPerm(ask) {
  const L = PL('LocalNotifications'); if (!L) return false;
  try {
    let p = await L.checkPermissions();
    if (p.display !== 'granted' && ask) p = await L.requestPermissions();
    if (p.display !== 'granted') { if (ask) toast('Bildirim izni verilmedi. Telefon ayarlarından açabilirsin.', true); return false; }
    return true;
  } catch (e) { return false; }
}
// Haftalık yedek hatırlatması: son yedekten (yoksa ilk kayıttan) başlayan sabit 7 günlük takvim. Uygulamayı açmak tarihi ötelemez.
function backupTimes(now) {
  let a = S.lastBackup || 0; if (!a) for (const t of S.tx) { const x = addedAt(t); if (x && (!a || x < a)) a = x; }
  if (!a || a > now) a = now;
  const d = new Date(a); d.setHours(20, 0, 0, 0); d.setDate(d.getDate() + 7);
  while (d.getTime() <= now) d.setDate(d.getDate() + 7);
  const e = new Date(d); e.setDate(e.getDate() + 7); return [d, e];
}
let notifAsked = false, notifQ = Promise.resolve();
const nid = str => { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return 1000 + (Math.abs(h) % 1000000); };
function scheduleNotifs(ask) { return (notifQ = notifQ.then(() => _scheduleNotifs(ask)).catch(() => { })); }
async function _scheduleNotifs(ask) {
  const L = PL('LocalNotifications'); if (!NATIVE() || !L || locked) return;
  const n = S.notif || { on: true, days: 3 };
  try {
    const pend = await L.getPending();
    const pendIds = (pend.notifications || []).map(x => x.id).filter(id => id !== 999);
    if (!n.on) { if (pendIds.length) await L.cancel({ notifications: pendIds.map(id => ({ id })) }); return; }
    const hasCards = S.cards.length > 0 || (S.loans || []).length > 0 || S.recur.some(r => r.active && r.kind === 'gider');
    if (!hasCards && !S.tx.length) { if (pendIds.length) await L.cancel({ notifications: pendIds.map(id => ({ id })) }); return; }
    if (!(await notifPerm(ask || !notifAsked))) { notifAsked = true; return; }
    notifAsked = true;
    const list = [], now = Date.now(), lim = now + 70 * 864e5;
    const at = (d, h, m) => { const [y, mo, da] = d.split('-').map(Number); return new Date(y, mo - 1, da, h, m); };
    for (const c of S.cards) {
      const o = openStmt(c);
      for (let k = -3; k <= 2; k++) {
        const ym = addM(o, k), rem = stmtRemain(c, ym); if (rem < 0.01) continue;
        const due = dueDate(c, ym), dDue = at(due, 9, 30), [yy, mm, dd] = due.split('-').map(Number), dPre = new Date(yy, mm - 1, dd - n.days, 10, 0);
        if (dPre.getTime() > now && dPre.getTime() < lim) list.push({ id: nid(c.id + ym + 'p'), title: `${c.name}: son ödeme ${n.days} gün sonra`, body: `${ymLabel(ym)} ekstresi · ödenecek ${fmtTL(rem)} · son gün ${dLabelY(due)}`, schedule: { at: dPre, allowWhileIdle: true } });
        if (dDue.getTime() > now && dDue.getTime() < lim) list.push({ id: nid(c.id + ym + 'd'), title: `${c.name}: bugün son ödeme günü`, body: `${ymLabel(ym)} ekstresi · ödenecek ${fmtTL(rem)}`, schedule: { at: dDue, allowWhileIdle: true } });
      }
    }
    for (const l of S.loans || []) {
      const T0 = today(), todays = S.tx.filter(t => t.loan === l.id && t.date >= T0).map(t => ({ date: t.date, amt: t.amount }));
      for (const x of todays.concat(loanSched(l).slice(0, 3))) {
        const [yy, mm, dd] = x.date.split('-').map(Number), dPre = new Date(yy, mm - 1, dd - n.days, 10, 0), dDay = new Date(yy, mm - 1, dd, 9, 30);
        if (dPre.getTime() > now && dPre.getTime() < lim) list.push({ id: nid(l.id + x.date + 'p'), title: `${l.name}: taksit ${n.days} gün sonra`, body: `${fmtTL(x.amt)} · ${dLabelY(x.date)}`, schedule: { at: dPre, allowWhileIdle: true } });
        if (dDay.getTime() > now && dDay.getTime() < lim) list.push({ id: nid(l.id + x.date + 'd'), title: `${l.name}: bugün kredi taksiti`, body: `${fmtTL(x.amt)} hesabından çekilecek`, schedule: { at: dDay, allowWhileIdle: true } });
      }
    }
    for (const r of S.recur) {
      if (!r.active || r.kind !== 'gider' || card(r.pay)) continue; // kartla ödenen ekstre hatırlatmasına girer
      const T0 = ymOf(today());
      for (const ym of [T0, addM(T0, 1), addM(T0, 2)]) {
        if (r.start && r.start > ym) continue;
        const d = ymd(ym, r.day), pt = S.tx.find(t => t.recur === r.id && ymOf(t.date) === ym);
        if ((pt || (r.last && r.last >= ym)) && !(pt && pt.date === d)) continue; // bu ay zaten ödendi ya da işlendi
        const [yy, mm, dd] = d.split('-').map(Number), dPre = new Date(yy, mm - 1, dd - n.days, 10, 0), dDay = new Date(yy, mm - 1, dd, 9, 30);
        if (dPre.getTime() > now && dPre.getTime() < lim) list.push({ id: nid(r.id + d + 'p'), title: `${r.name}: ödeme ${n.days} gün sonra`, body: `${fmtTL(r.amount)} · ${dLabelY(d)}`, schedule: { at: dPre, allowWhileIdle: true } });
        if (dDay.getTime() > now && dDay.getTime() < lim) list.push({ id: nid(r.id + d + 'd'), title: `${r.name}: bugün ödeme günü`, body: `${fmtTL(r.amount)} · düzenli ödeme`, schedule: { at: dDay, allowWhileIdle: true } });
      }
    }
    if (S.tx.length >= 5) {
      backupTimes(now).forEach((d, i) => list.push({ id: i ? 903 : 900, title: 'Yedek alma zamanı', body: 'Bütçe Defteri verilerinin yedeğini al: Diğer › Yedekle', schedule: { at: d, allowWhileIdle: true } }));
    }
    if (n.sync !== false) syncNotifs(now).forEach(x => list.push(x));
    const keep = new Set(list.map(x => x.id)), stale = pendIds.filter(id => !keep.has(id));
    if (stale.length) await L.cancel({ notifications: stale.map(id => ({ id })) });
    // Yalnız yeni ya da değişen bildirimleri kur: aynı kimlikle yeniden kurmak çubukta görünen bildirimi siler.
    const pmap = {}; (pend.notifications || []).forEach(x => pmap[x.id] = x);
    const fresh = list.filter(x => { const p = pmap[x.id]; return !p || p.title !== x.title || p.body !== x.body || (p.schedule && p.schedule.at && new Date(p.schedule.at).getTime() !== x.schedule.at.getTime()); });
    if (fresh.length) await L.schedule({ notifications: fresh });
  } catch (e) { console.warn('bildirim', e); }
}
/* ---------- ana ekran widget verisi ---------- */
function widgetSnap() {
  const dues = [];
  for (const c of S.cards) {
    const o = openStmt(c);
    for (let k = -12; k <= 0; k++) {
      const ym = addM(o, k), rem = stmtRemain(c, ym); if (rem < 0.01) continue;
      dues.push({ n: c.name, d: sonGunG(c, ym), a: fmtTL0(rem), r: rem });
    }
  }
  for (const l of S.loans || []) { const nx = loanSched(l)[0]; if (nx) dues.push({ n: l.name, d: nx.date, a: fmtTL0(nx.amt), r: nx.amt, loan: 1 }); }
  dues.sort((a, b) => a.d.localeCompare(b.d));
  const T = today(), late = dues.filter(x => x.d < T), up = dues.filter(x => x.d >= T);
  const pick = up.slice(0, late.length ? 2 : 3);
  if (late.length) pick.unshift(late.length === 1 ? late[0] : { n: `${late.length} gecikmiş ödeme`, d: late[0].d, a: fmtTL0(late.reduce((a, x) => a + x.r, 0)) });
  dues.length = 0; pick.forEach(x => { delete x.r; dues.push(x); });
  const M = ymOf(today()), m = monthCalc(M);
  let top = null;
  S.cats.filter(c => c.kind === 'gider' && c.limit > 0).forEach(c => { const p = limUsed(c.id, ymOf(today())) / c.limit; if (!top || p > top.p) top = { n: c.name, p }; });
  return { dues: dues.slice(0, 3), m: { ym: M, l: ymLabel(M), g: fmtTL0(m.gider), i: fmtTL0(m.gelir), k: fmtTL0(m.kalanSonra), neg: m.kalanSonra < 0,
    lim: top ? `${top.n} limiti %${Math.round(top.p * 100)}` : '', limOver: !!top && top.p >= 1, limWarn: !!top && top.p >= 0.8 } };
}
function pushWidget() {
  const C = window.Capacitor; if (!NATIVE()) return;
  const W = (C.Plugins && C.Plugins.WidgetBridge) || (C.registerPlugin && C.registerPlugin('WidgetBridge'));
  if (!W || !W.update) return;
  try { W.update({ data: JSON.stringify(widgetSnap()) }).catch(() => { }); } catch (e) { }
}
let locked = false, pausedAt = 0;
async function unlock() {
  const B = PL('NativeBiometric'); if (!S.lock || !NATIVE() || !B) return;
  if (locked) return; locked = true;
  let ov = $('#lockov');
  if (!ov) { ov = document.createElement('div'); ov.id = 'lockov'; ov.innerHTML = `<div style="text-align:center"><div style="font-size:42px">🔒</div><div style="font-size:18px;font-weight:700;margin:10px 0 18px">Bütçe Defteri kilitli</div><button class="btn" id="ulb" style="width:220px">Kilidi aç</button></div>`; document.body.appendChild(ov); }
  ov.hidden = false;
  const ok = () => { ov.hidden = true; locked = false; pausedAt = Date.now(); scheduleNotifs(); };
  const tryIt = async () => {
    try { await B.verifyIdentity({ reason: 'Bütçe Defteri', title: 'Kilidi aç', subtitle: 'Bütçe Defteri', useFallback: true, negativeButtonText: 'Vazgeç' }); ok(); }
    catch (e) {
      try { const a = await B.isAvailable({ useFallback: true }); if (!a || !a.isAvailable) { S.lock = false; save(); ok(); toast('Telefonda ekran kilidi kalmadığı için uygulama kilidi kapatıldı', true); } } catch (_) { }
    }
  };
  $('#ulb').onclick = tryIt; tryIt();
}
let lastR = { u: '', t: 0 };
function route(url) {
  if (!url || (url === lastR.u && Date.now() - lastR.t < 3000)) return; lastR = { u: url, t: Date.now() };
  const m = String(url || '').match(/butcedefteri:\/\/(\w+)/); if (!m) return;
  const t = m[1]; if (t === 'ekle') { resetForm(); go('ekle'); setTimeout(() => $('#amt') && $('#amt').focus(), 350); }
  else if (['ozet', 'kartlar', 'birikim'].includes(t)) go(t);
}

let LAST_DAY = today();
function dayRollover() {
  const t = today(); if (t === LAST_DAY) return false;
  const old = LAST_DAY; LAST_DAY = t;
  if (MONTH === ymOf(old)) MONTH = ymOf(t);
  if (!EDIT && form.date === old) form.date = t;
  return true;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && dayRollover()) { runRecurring(); runLoans(); if ($('#sheet').hidden) go(TAB); pushWidget(); scheduleNotifs(); } });
setInterval(() => { if (dayRollover()) { runRecurring(); runLoans(); if ($('#sheet').hidden) go(TAB); pushWidget(); scheduleNotifs(); } }, 60000);
// Klavye açıkken (ekran yüksekliği belirgin küçülünce) alt sekme çubuğunu gizle
let VH_MAX = window.innerHeight;
function kbCheck() { const h = (window.visualViewport ? window.visualViewport.height : window.innerHeight); if (h > VH_MAX) VH_MAX = h; document.body.classList.toggle('kb', VH_MAX - h > 150); }
window.addEventListener('resize', kbCheck); if (window.visualViewport) window.visualViewport.addEventListener('resize', kbCheck);
window.addEventListener('orientationchange', () => { VH_MAX = 0; setTimeout(kbCheck, 300); });
/* ---------- Android geri tuşu ---------- */
function setupNative() {
  const C = window.Capacitor; if (!C || !C.Plugins || !C.Plugins.App) return;
  C.Plugins.App.addListener('backButton', () => {
    if (locked) return C.Plugins.App.minimizeApp();
    if (!$('#sheet').hidden) return closeSheet();
    if (['islemler', 'duzenli', 'kategoriler', 'yedek', 'ayarlar', 'neolur'].includes(TAB)) return go('diger');
    if (TAB === 'ekle' && (form.amount || '').trim() && !window.confirm('Yazdığın tutar kaydedilmedi. Çıkılsın mı?')) return;
    if (TAB !== 'ozet') { if (EDIT) resetForm(); return go('ozet'); }
    C.Plugins.App.exitApp();
  });
  C.Plugins.App.addListener('resume', () => { const dc = dayRollover(), made = runRecurring() + runLoans(); if ((dc || made) && $('#sheet').hidden) go(TAB); pushWidget(); scheduleNotifs(); if (Date.now() - pausedAt > 30000) unlock(); });
  const LN = PL('LocalNotifications'); if (LN && LN.addListener) LN.addListener('localNotificationActionPerformed', e => { if (e && e.notification && e.notification.extra && e.notification.extra.go === 'esitle') { go('kartlar'); syncSheet(); } });
  C.Plugins.App.addListener('pause', () => { pausedAt = Date.now(); });
  C.Plugins.App.addListener('appUrlOpen', e => route(e.url));
  C.Plugins.App.getLaunchUrl().then(r => r && route(r.url)).catch(() => { });
}

/* ---------- başlat ---------- */
function applyZoom() { document.documentElement.style.zoom = S.zoom && S.zoom !== 1 ? S.zoom : ''; }
applyZoom();
/* ---------- Sürüm numarası ve elle güncelleme kontrolü (yalnız kullanıcı dokununca) ---------- */
let VER = '';
const REL_URL = 'https://github.com/Suleymanugur1/Butce-takibi-/releases/latest/download/ButceDefteri.apk';
const verNum = v => (String(v || '').replace(/^v/, '').match(/^(\d+)\.(\d+)/) || []).slice(1).map(Number);
const newer = (a, b) => { const x = verNum(a), y = verNum(b); return x.length === 2 && y.length === 2 && (x[0] > y[0] || (x[0] === y[0] && x[1] > y[1])); };
async function installUpdate() {
  const U = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Updater, btn = $('#updGo'), out = $('#updOut');
  const fallback = msg => { if ($('#updOut')) { $('#updOut').insertAdjacentHTML('beforeend', `<div class="red" style="margin-top:6px">${esc(msg)}</div><button class="link" id="updWeb">Tarayıcıyla indir ›</button>`); $('#updWeb').onclick = () => { location.href = REL_URL; }; } };
  if (!U || !U.downloadAndInstall) { location.href = REL_URL; return; }
  try {
    const ok = (await U.canInstall()).ok;
    if (!ok) { if (out) out.insertAdjacentHTML('beforeend', '<div class="hint" style="margin-top:8px">Android bir kereliğine izin istiyor: açılan ekranda <b>“Bu kaynaktan izin ver”</b>i aç, geri gel ve “İndir ve güncelle”ye tekrar bas.</div>'); await U.openInstallSettings(); return; }
    if (btn) { btn.disabled = true; btn.textContent = 'İndiriliyor…'; }
    const h = await U.addListener('progress', e => { if ($('#updGo')) $('#updGo').textContent = `İndiriliyor %${e.pct}`; });
    try { await U.downloadAndInstall(); } finally { try { h.remove(); } catch (e) {} }
    if ($('#updGo')) { $('#updGo').disabled = false; $('#updGo').textContent = 'İndir ve güncelle'; }
  } catch (e) {
    if ($('#updGo')) { $('#updGo').disabled = false; $('#updGo').textContent = 'İndir ve güncelle'; }
    fallback('İndirilemedi' + (e && e.message ? ': ' + e.message : '') + '. İnternetini kontrol et ya da tarayıcıyla indir.');
  }
}
async function checkUpdate() {
  const out = $('#updOut'); if (!out) return; out.innerHTML = '<span class="mute">Kontrol ediliyor…</span>';
  try {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 10000);
    const r = await fetch('https://api.github.com/repos/Suleymanugur1/Butce-takibi-/releases/latest', { signal: ac.signal, headers: { Accept: 'application/vnd.github+json' } }); clearTimeout(to);
    if (!r.ok) throw new Error('http'); const j = await r.json(); const tag = j && typeof j.tag_name === 'string' && /^v?\d+\.\d+$/.test(j.tag_name) ? j.tag_name.replace(/^v/, '') : null; if (!tag) throw new Error('tag');
    if (!$('#updOut')) return;
    $('#updOut').innerHTML = !VER ? `En son sürüm: <b>${esc(tag)}</b> <button class="btn sm" id="updGo">İndir</button>`
      : newer(tag, VER) ? `<b>Yeni sürüm var: ${esc(tag)}</b> (sende ${esc(VER)})<button class="btn" id="updGo" style="margin-top:8px">İndir ve güncelle</button><div class="mute" style="margin-top:4px">Android'in açtığı ekranda “Güncelle”ye bas; verilerin silinmez.</div>`
      : `<span class="grn">Son sürümü kullanıyorsun (${esc(VER)}).</span>`;
    if ($('#updGo')) $('#updGo').onclick = installUpdate;
  } catch (e) { if ($('#updOut')) $('#updOut').innerHTML = '<span class="red">Kontrol edilemedi; internet bağlantını kontrol et.</span>'; }
}
(async () => { try { const A = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (A && A.getInfo && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) { VER = (await A.getInfo()).version || ''; if (TAB === 'diger' && $('#sheet').hidden) go('diger'); } } catch (e) {} })();
const DARKQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme() { const d = S.theme === 'dark' || (S.theme !== 'light' && DARKQ && DARKQ.matches); document.body.classList.toggle('dark', !!d); document.documentElement.classList.toggle('dark', !!d); const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = d ? '#0b1220' : '#0f1b2d'; }
applyTheme();
if (DARKQ) { const f = () => applyTheme(); DARKQ.addEventListener ? DARKQ.addEventListener('change', f) : DARKQ.addListener && DARKQ.addListener(f); }
// Grafiklerde dokununca değer
document.addEventListener('click', e => { const t = e.target && e.target.closest && e.target.closest('[data-tip]'); if (t) toast(t.getAttribute('data-tip')); });
runRecurring(); runLoans(); settlePays();
setupNative();
unlock();
setTimeout(() => { if (!locked) scheduleNotifs(); }, 2500);
setTimeout(pushWidget, 1200);
go('ozet');
if (BROKEN) setTimeout(() => toast(BROKEN.nosave ? 'Kayıtların okunamadı ve ayrı saklanamadı; üstüne yazmamak için kaydetmiyorum. Diğer › Yedek’e bak.' : 'Kayıtların okunamadı; eski hâli silinmeden ayrı saklandı. Diğer › Yedek’ten bakabilirsin.', true), 800);
if (!S.prices || Date.now() - S.prices.got > 30 * 60 * 1000) fetchPrices(false); else setTimeout(recordNW, 500);
newsOnStart();
setTimeout(() => { if (!visA().some(a => a.type !== 'TL')) recordNW(); }, 1200);

// test için dışa aç
if (!NATIVE()) window.__B = { acctBal, cardDebt, nkBal, idx, syncPlan, applySync, syncNotifs, normalize, spendByCat, widgetSnap, S: () => S, today, stmtFor, cutDate, dueDate, cardItems, monthCalc, debtCalc, setPer, save, runRecurring };
