#!/usr/bin/env bash
# Bütçe Defteri — gerçek emülatörde uçtan uca test. Kullanım: run.sh <api>
# Ortam: APKS (apk klasörü), OUT (çıktı klasörü). Her test sonucu OUT/results.txt'ye yazılır.
API=${1:-34}
PKG=com.suleymanugur.butcedefteri
DIR=$(cd "$(dirname "$0")" && pwd)
APKS=${APKS:-$PWD/apks}
OUT=${OUT:-$PWD/out}
KEY=butce-defteri-v1
export CDP_PORT=9222
mkdir -p "$OUT/shots"
RES="$OUT/results.txt"; : > "$RES"
set +e

log() { echo "[$(date +%T)] $*"; }
res() { echo "$1 | $2 | $3" | tee -a "$RES"; }        # DURUM | test | kanıt
shot() { adb exec-out screencap -p > "$OUT/shots/$1.png"; log "ekran: $1"; }
ash() { adb shell "$@" | tr -d '\r'; }
js() { node "$DIR/cdp.js" eval "$1"; }
alive() { [ -n "$(ash pidof $PKG)" ]; }
curtab() { js 'return TAB'; }
txn() { js "return (JSON.parse(localStorage.getItem('$KEY'))||{tx:[]}).tx.length"; }
tabbtn() { echo "document.querySelector('#tabs button[data-tab=\"$1\"]')"; }
focus() { ash dumpsys window | grep -m1 mCurrentFocus; }
WV=""

uidump() { timeout 30 adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
uifind() { uidump; python3 "$DIR/uifind.py" "$OUT/ui.xml" "$1" "$2"; }

wvbounds() {
  WV=""
  for i in 1 2 3; do
    WV=$(uifind class android.webkit.WebView)
    [ -n "$WV" ] && { log "WebView sınırları: $WV"; return 0; }
    sleep 1
  done
  log "WebView sınırları alınamadı (dokunma JS click ile yapılacak)"; return 1
}

# DevTools bağlantısı: uygulama sürecinin webview_devtools_remote_<pid> soketine port yönlendir
fwd() {
  local pid=""
  for i in $(seq 1 40); do pid=$(ash pidof $PKG); [ -n "$pid" ] && break; sleep 1; done
  [ -z "$pid" ] && { log "süreç yok"; return 1; }
  adb forward --remove-all
  for i in $(seq 1 30); do ash cat /proc/net/unix | grep -q "webview_devtools_remote_$pid" && break; sleep 1; done
  adb forward tcp:$CDP_PORT localabstract:webview_devtools_remote_$pid >/dev/null
  for i in $(seq 1 30); do curl -s http://127.0.0.1:$CDP_PORT/json/list | grep -q '"page"' && break; sleep 1; done
  for i in $(seq 1 30); do
    [ "$(js 'return !!document.querySelector("#tabs button.on") && document.querySelector("#view").children.length > 0')" = "true" ] && { sleep 1; return 0; }
    sleep 1
  done
  log "sayfa hazır değil"; return 1
}
launch() { adb shell am start -W -n $PKG/.MainActivity >/dev/null; WV=""; fwd; }
restart() { adb shell am force-stop $PKG; sleep 1; launch; }

# Gerçek dokunma: öğenin DOM konumu + WebView ekran konumu -> adb shell input tap
tap() {
  local r; r=$(node "$DIR/cdp.js" rect "$1")
  if [ -z "$r" ] || [ "$r" = "null" ] || [[ "$r" == *ERR* ]]; then log "öğe yok: $2 ($r)"; return 1; fi
  [ -z "$WV" ] && wvbounds
  if [ -n "$WV" ]; then
    local xy; xy=$(node -e "const r=$r, w='$WV'.split(' ').map(Number); console.log(Math.round(w[0]+r.x*r.dpr)+' '+Math.round(w[1]+r.y*r.dpr))")
    adb shell input tap $xy; log "dokun $2 @ $xy ($(focus | grep -o '[^ ]*}$'))"
  else
    js "($1).click(); return 1" >/dev/null; log "dokun(js) $2"
  fi
  sleep 1.3
}
hidekb() { if ash dumpsys input_method | grep -q 'mInputShown=true'; then adb shell input keyevent 4; sleep 1; fi; }
typetext() { adb shell input text "$1"; sleep 0.8; }

# ---------------------------------------------------------------- hazırlık
adb logcat -G 16M >/dev/null 2>&1
adb logcat -c
adb logcat -v threadtime > "$OUT/logcat.txt" 2>&1 &
LOGPID=$!
ash svc power stayon true
ash input keyevent 82
ash settings put system screen_off_timeout 1800000
ash getprop ro.build.version.release > "$OUT/device.txt"
ash dumpsys package com.google.android.webview | grep -m2 versionName >> "$OUT/device.txt"
ash dumpsys package com.android.webview | grep -m2 versionName >> "$OUT/device.txt"
cat "$OUT/device.txt"
WSIZE=$(ash wm size | grep -o '[0-9]*x[0-9]*' | tail -1); SW=${WSIZE%x*}; SH=${WSIZE#*x}

# ---------------------------------------------------------------- 0. release APK: açılış + yayımlanmış sürümün üstüne güncelleme
log "== T0 release"
if [ -f "$APKS/old/ButceDefteri.apk" ]; then
  o=$(adb install "$APKS/old/ButceDefteri.apk" 2>&1 | tail -1)
  adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 8; shot 00a_yayimlanan_surum
  u=$(adb install -r "$APKS/release.apk" 2>&1 | tail -1)
  if [[ "$u" == *Success* ]]; then res PASS "10b-release-ustune-kurulum" "yayımlanan sürüm ($o) üstüne yeni release: $u"; else res FAIL "10b-release-ustune-kurulum" "$u"; fi
else
  u=$(adb install "$APKS/release.apk" 2>&1 | tail -1); res SKIP "10b-release-ustune-kurulum" "eski sürüm indirilemedi; düz kurulum: $u"
fi
adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 10; shot 00b_release_acilis
if alive && ! grep -q "FATAL EXCEPTION" "$OUT/logcat.txt"; then res PASS "1a-release-acilis" "süreç ayakta, FATAL yok ($(focus))"; else res FAIL "1a-release-acilis" "süreç ölü ya da FATAL"; fi
adb uninstall $PKG >/dev/null

# ---------------------------------------------------------------- 1. debug: açılış, beyaz ekran
log "== T1 açılış"
adb install -r "$APKS/debug-v1.apk" | tail -1
[ "$API" -ge 33 ] && adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS
if launch; then
  shot 01_acilis
  L=$(js 'return document.querySelector("#view").innerText.length')
  [ "$(js 'return /Kalan/.test(document.querySelector("#view").innerText)')" = "true" ] || L="$L (Özet çizilmedi)"
  BG=$(js 'return getComputedStyle(document.body).backgroundColor + " / tabs=" + document.querySelectorAll("#tabs button").length')
  [[ "$L" == *çizilmedi* ]] && res FAIL "1-acilis" "#view: $L, $BG" || res PASS "1-acilis" "DevTools bağlandı, #view metni $L karakter, $BG"
else
  shot 01_acilis_hata; res FAIL "1-acilis" "sayfa hazır olmadı ($(focus))"
fi

# ---------------------------------------------------------------- 2. gezinme + harcama girme (adb input)
log "== T2 harcama"
tap "$(tabbtn ekle)" "Ekle sekmesi"
[ "$(curtab)" = "ekle" ] && res PASS "2a-sekme-dokunma" "adb tap ile Ekle açıldı" || res FAIL "2a-sekme-dokunma" "TAB=$(curtab)"
shot 02_ekle
tap "document.querySelector('#amt')" "tutar"
typetext "4321,50"
AV=$(js 'return document.querySelector("#amt").value'); log "tutar alanı: $AV"
hidekb
tap "[...document.querySelectorAll('#cats .chip')].find(b => b.textContent.trim() === 'Market')" "Market"
tap "document.querySelector('#note')" "not"
typetext "emutest"
hidekb
shot 03_form_dolu
tap "document.querySelector('#saveTx')" "Kaydet"
sleep 2.5
N=$(txn)
TX=$(js "const t=JSON.parse(localStorage.getItem('$KEY')).tx; return JSON.stringify(t.map(x=>({a:x.amount,c:x.cat&&S.cats.find(c=>c.id===x.cat).name,n:x.note,d:x.date})))")
shot 04_kaydedildi
tap "$(tabbtn ozet)" "Özet"
OZ=$(js 'return document.querySelector("#view").innerText')
echo "$OZ" > "$OUT/ozet_metni.txt"
shot 05_ozet
if [ "$N" = "1" ] && echo "$OZ" | grep -q "Kalan" && echo "$OZ" | grep -q "4\.32[12]" && echo "$OZ" | grep -q "Market"; then res PASS "2-harcama-ozet" "alan='$AV' kayıt=$TX; Özet'te 4.32x ve Market görünüyor"; else res FAIL "2-harcama-ozet" "alan='$AV' tx=$N $TX"; fi

log "== T1b kalıcılık"
restart
N2=$(txn); OZ2=$(js 'return document.querySelector("#view").innerText')
shot 06_yeniden_acilis
if [ "$N2" = "1" ] && echo "$OZ2" | grep -q "Kalan" && echo "$OZ2" | grep -q "4\.32[12]"; then res PASS "1b-kalicilik-force-stop" "force-stop sonrası tx=$N2, Özet'te tutar var"; else res FAIL "1b-kalicilik-force-stop" "tx=$N2"; fi

# ---------------------------------------------------------------- 3. geri tuşu
log "== T3 geri tuşu"
BK=""
for t in ekle kartlar krediler birikim diger; do
  tap "$(tabbtn $t)" "$t"; hidekb
  a=$(curtab); shot "07_${t}_geri_oncesi"; adb shell input keyevent 4; sleep 1.5; b=$(curtab)
  [[ "$b" == *ERR* ]] && { b="KAPANDI[$(focus | grep -o '[^ /]*}$')]"; shot "07_${t}_geri_sonrasi"; launch >/dev/null; }
  BK="$BK $t:$a->$b"
done
tap "$(tabbtn diger)" "Diğer"; tap "document.querySelector('[data-go=ayarlar]')" "Kilit ve bildirimler"
a=$(curtab); adb shell input keyevent 4; sleep 1.5; b=$(curtab); adb shell input keyevent 4; sleep 1.5; c=$(curtab)
BK="$BK ayarlar:$a->$b->$c"
# sheet açıkken geri: sayfa kapanmalı, sekme değişmemeli
tap "$(tabbtn kartlar)" "Kartlar"; tap "document.querySelector('#nc')" "Kart ekle sayfası"
s1=$(js 'return !document.querySelector("#sheet").hidden'); hidekb; adb shell input keyevent 4; sleep 1.5
s2=$(js 'return !document.querySelector("#sheet").hidden'); t2=$(curtab)
BK="$BK sheet:$s1->$s2($t2)"
adb shell input keyevent 4; sleep 1.5
log "geri: $BK"
OKS=$(echo "$BK" | grep -o -- '->ozet' | wc -l)
adb shell input keyevent 4; sleep 2
RA=$(ash dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity')
shot 07_ozette_geri_sonrasi
if [ "$OKS" -ge 6 ] && [[ "$BK" == *"ayarlar:ayarlar->diger->ozet"* ]] && [[ "$BK" == *"sheet:true->false(kartlar)"* ]] && [[ "$RA" != *"$PKG"* ]]; then
  res PASS "3-geri-tusu" "$BK; Özet'te geri sonrası öndeki: $RA"
else res FAIL "3-geri-tusu" "$BK; Özet'te geri sonrası öndeki: $RA"; fi

# ---------------------------------------------------------------- 4. kısayollar / derin bağlantı
log "== T4 kısayollar"
launch
adb shell am start -a android.intent.action.VIEW -d "butcedefteri://ekle" >/dev/null; sleep 3; fwd >/dev/null
K1=$(curtab); KF=$(js 'return document.activeElement && document.activeElement.id'); shot 08_kisayol_ekle_acikken; hidekb
adb shell am start -n $PKG/.ShortcutTrampoline -d "butcedefteri://kartlar" >/dev/null; sleep 3; fwd >/dev/null
K2=$(curtab); shot 09_trampolin_kartlar_acikken
adb shell am force-stop $PKG; sleep 1
adb shell am start -W -a android.intent.action.VIEW -d "butcedefteri://birikim" >/dev/null; WV=""; fwd; sleep 2
K3=$(curtab); shot 10_kisayol_birikim_kapaliyken
adb shell am force-stop $PKG; sleep 1
adb shell am start -W -n $PKG/.ShortcutTrampoline -d "butcedefteri://ekle" >/dev/null; WV=""; fwd; sleep 2
K4=$(curtab); shot 11_trampolin_ekle_kapaliyken; hidekb
adb shell am start -W -n $PKG/.ShortcutTrampoline -d "butcedefteri://ozet" >/dev/null; sleep 3; fwd >/dev/null
K5=$(curtab)
SC=$(ash dumpsys shortcut | grep -c "butcedefteri")
KS="açıkken VIEW ekle->$K1 (odak=$KF); açıkken trampolin kartlar->$K2; kapalıyken VIEW birikim->$K3; kapalıyken trampolin ekle->$K4; açıkken trampolin ozet->$K5; dumpsys shortcut satır=$SC"
if [ "$K1" = ekle ] && [ "$K2" = kartlar ] && [ "$K3" = birikim ] && [ "$K4" = ekle ] && [ "$K5" = ozet ]; then res PASS "4-kisayollar" "$KS"; else res FAIL "4-kisayollar" "$KS"; fi

# ---------------------------------------------------------------- 6. bildirimler
log "== T6 bildirimler"
ICON=$(cat "$APKS/icon_id.txt" 2>/dev/null)
tap "$(tabbtn diger)" "Diğer"; tap "document.querySelector('[data-go=ayarlar]')" "Kilit ve bildirimler"
shot 12_ayarlar
tap "document.querySelector('#nt')" "Deneme bildirimi"
sleep 2; shot 13_deneme_sonrasi; sleep 5
ash dumpsys notification --noredact > "$OUT/dumpsys_notification.txt"
NREC=$(grep -n "pkg=$PKG" "$OUT/dumpsys_notification.txt" | head -3)
NTXT=$(grep -c "Bildirimler çalışıyor" "$OUT/dumpsys_notification.txt")
NICON=$(grep -o "icon=Icon(typ=RESOURCE pkg=$PKG id=0x[0-9a-f]*)" "$OUT/dumpsys_notification.txt" | head -1)
ash cmd statusbar expand-notifications; sleep 2; shot 14_bildirim_cekmecesi; ash cmd statusbar collapse; sleep 1
if [ "$NTXT" -ge 1 ]; then res PASS "6a-deneme-bildirimi" "dumpsys'te 'Bildirimler çalışıyor' $NTXT kez; $NICON"; else res FAIL "6a-deneme-bildirimi" "kayıt yok; $NREC"; fi
if [ -n "$ICON" ] && [[ "$NICON" == *"$ICON"* ]]; then res PASS "6b-bildirim-ikonu" "ikon $NICON = ic_stat_butce ($ICON)"; else res FAIL "6b-bildirim-ikonu" "bildirim ikonu '$NICON', ic_stat_butce='$ICON'"; fi

# kart + karta harcama -> son ödeme bildirimleri
tap "$(tabbtn kartlar)" "Kartlar"; tap "document.querySelector('#nc')" "Kart ekle"
tap "document.querySelector('#cn')" "kart adı"; typetext "TestKart"; hidekb
js "document.querySelector('#cc').value='28'; document.querySelector('#cd').value='10'; return 1" >/dev/null
tap "document.querySelector('#cs')" "kartı kaydet"
tap "$(tabbtn ekle)" "Ekle"
tap "document.querySelector('#amt')" "tutar"; typetext "1500"; hidekb
tap "[...document.querySelectorAll('#pays .chip')].find(b => b.textContent.trim() === 'TestKart')" "TestKart"
tap "document.querySelector('#saveTx')" "Kaydet"
sleep 5
PEND=$(js 'const p = await Capacitor.Plugins.LocalNotifications.getPending(); return JSON.stringify(p.notifications.map(n => n.id + ":" + n.title + " @ " + (n.schedule && n.schedule.at)))')
ash dumpsys alarm > "$OUT/dumpsys_alarm.txt"
NAL=$(grep -c "$PKG" "$OUT/dumpsys_alarm.txt")
grep -B1 -A6 "$PKG" "$OUT/dumpsys_alarm.txt" > "$OUT/alarm_uygulama.txt"
shot 15_kart_harcama
if [[ "$PEND" == *"son ödeme"* ]] && [ "$NAL" -ge 1 ]; then res PASS "6c-son-odeme-alarmlari" "getPending: $PEND; dumpsys alarm'da $PKG satır=$NAL"; else res FAIL "6c-son-odeme-alarmlari" "getPending: $PEND; alarm satır=$NAL"; fi

# ---------------------------------------------------------------- 5. widget'lar
log "== T5 widget"
ash dumpsys appwidget > "$OUT/dumpsys_appwidget.txt"
WP=$(grep -o "$PKG/[A-Za-z.]*Widget" "$OUT/dumpsys_appwidget.txt" | sort -u | tr '\n' ' ')
for w in DueWidget MonthWidget QuickAddWidget; do adb shell am broadcast -a android.appwidget.action.APPWIDGET_UPDATE -n $PKG/.$w | tr -d '\r' | tail -1; done
sleep 2
WPREF=$(ash run-as $PKG cat shared_prefs/butce_widget.xml)
echo "$WPREF" > "$OUT/butce_widget.xml"
[[ "$WP" == *DueWidget* && "$WP" == *MonthWidget* && "$WP" == *QuickAddWidget* ]] && res PASS "5a-widget-saglayicilar" "$WP" || res FAIL "5a-widget-saglayicilar" "'$WP'"
grep -q "FATAL EXCEPTION" "$OUT/logcat.txt" && res FAIL "5b-widget-broadcast" "FATAL var (logcat)" || res PASS "5b-widget-broadcast" "3 sağlayıcıya APPWIDGET_UPDATE, çökme yok"
[[ "$WPREF" == *dues* && "$WPREF" == *TestKart* ]] && res PASS "5c-widget-verisi" "$(echo "$WPREF" | grep -o 'name="data">[^<]*' | head -c 400)" || res FAIL "5c-widget-verisi" "$WPREF"

# launcher'a widget ekleme (en iyi çaba)
adb shell input keyevent 3; sleep 2
adb shell input swipe $((SW/2)) $((SH/2)) $((SW/2)) $((SH/2)) 1600; sleep 2; shot 16a_ana_ekran_uzun_bas
P=$(uifind text '^Widgets$|^Araçlar$')
if [ -n "$P" ]; then
  adb shell input tap $P; sleep 3; shot 16b_widget_listesi
  P2=$(uifind text 'search|ara')
  [ -n "$P2" ] && { adb shell input tap $P2; sleep 1; typetext "Defteri"; sleep 2; adb shell input keyevent 111; sleep 1; }
  shot 16c_widget_arama
  P3=$(uifind text '^Bu ay$')
  if [ -z "$P3" ]; then P4=$(uifind text 'Bütçe Defteri|Defteri'); [ -n "$P4" ] && { adb shell input tap $P4; sleep 2; P3=$(uifind text '^Bu ay$'); }; fi
  if [ -n "$P3" ]; then
    set -- $P3
    adb shell input draganddrop $1 $(( $2 - 120 )) $((SW/2)) $((SH/3)) 2500 || adb shell input swipe $1 $(( $2 - 120 )) $((SW/2)) $((SH/3)) 2500
    sleep 4; uifind text 'ADD|Ekle' >/dev/null && { P5=$(uifind text '^ADD$|^Ekle$'); [ -n "$P5" ] && adb shell input tap $P5; sleep 3; }
  fi
fi
adb shell input keyevent 4; sleep 1
shot 16d_ana_ekran_widget
ash dumpsys appwidget > "$OUT/dumpsys_appwidget_sonra.txt"
if grep -A4 "Widgets:" "$OUT/dumpsys_appwidget_sonra.txt" | grep -q "MonthWidget"; then res PASS "5d-launcher-widget" "ana ekrana 'Bu ay' eklendi (dumpsys appwidget Widgets: MonthWidget), ekran 16d"; else res SKIP "5d-launcher-widget" "launcher otomasyonuyla eklenemedi (ekranlar 16a-16d)"; fi

# ---------------------------------------------------------------- 8. fiyatlar
log "== T8 fiyatlar"
launch; tap "$(tabbtn birikim)" "Birikim"
PR=""
for i in $(seq 1 25); do PR=$(js 'return S.prices ? Object.keys(S.prices.items).length : 0'); [ "$PR" != "0" ] && [ -n "$PR" ] && break; [ "$i" = 8 ] && tap "document.querySelector('#rf')" "Yenile"; sleep 1; done
PD=$(js 'try { const r = await fetch(PRICE_URL, {cache: "no-store"}); return r.status + " " + (await r.text()).slice(0, 60); } catch (e) { return "ERR " + e.message; }')
log "doğrudan fetch: $PD"
PT=$(js 'return S.prices ? JSON.stringify({at:S.prices.at, GRA:S.prices.items.GRA, USD:S.prices.items.USD}) : "yok"')
BT=$(js 'return document.querySelector("#view").innerText.replace(/\n+/g," | ").slice(0,500)')
shot 17_birikim_fiyatlar
if [ -n "$PR" ] && [ "$PR" != "0" ]; then res PASS "8-fiyatlar" "$PR kalem; $PT"; else res FAIL "8-fiyatlar" "S.prices yok; doğrudan fetch: $PD; ekran: $BT"; fi

# ---------------------------------------------------------------- 9. yedek -> paylaş
log "== T9 yedek"
tap "$(tabbtn diger)" "Diğer"; tap "document.querySelector('[data-go=yedek]')" "Yedekle"
tap "document.querySelector('#ex')" "Yedek dosyası oluştur"
sleep 4; F9=$(focus); shot 18_paylas_penceresi
adb shell input keyevent 4; sleep 3
A9=$(alive && echo ayakta || echo ÖLÜ); fwd >/dev/null; T9=$(curtab); shot 18b_paylas_kapandi
if [[ "$F9" == *[Cc]hooser* || "$F9" == *Resolver* || "$F9" == *intentresolver* || "$F9" == *sharesheet* ]] && [ "$A9" = ayakta ]; then res PASS "9-yedek-paylas" "öndeki pencere: $F9; kapatınca süreç $A9, sekme=$T9"; else res FAIL "9-yedek-paylas" "öndeki pencere: $F9; süreç $A9; sekme=$T9"; fi

# ---------------------------------------------------------------- 7. biyometrik kilit
log "== T7 kilit"
launch; tap "$(tabbtn diger)" "Diğer"; tap "document.querySelector('[data-go=ayarlar]')" "Kilit ve bildirimler"
tap "document.querySelector('#lk')" "kilit anahtarı (PIN yok)"
sleep 3; F7=$(focus); shot 19a_kilit_pin_yok
[[ "$F7" != *MainActivity* ]] && { adb shell input keyevent 4; sleep 2; }
L7=$(js 'return JSON.stringify({lock: !!S.lock, checked: document.querySelector("#lk") && document.querySelector("#lk").checked, toast: document.querySelector("#toast").innerText})')
res INFO "7a-kilit-acma-pin-yok" "öndeki: $F7; durum: $L7"
# kilit açıkmış gibi kaydet, PIN yokken yeniden aç: uygulama kilitte kalmamalı
js "const s=JSON.parse(localStorage.getItem('$KEY')); s.lock=true; localStorage.setItem('$KEY', JSON.stringify(s)); return 1" >/dev/null
adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 6
F7b=$(focus); shot 19b_kilitli_acilis_pin_yok
[[ "$F7b" != *MainActivity* ]] && { adb shell input keyevent 4; sleep 2; }
WV=""; fwd
L7b=$(js 'const o=document.querySelector("#lockov"); return JSON.stringify({overlay: !!o && !o.hidden, lock: !!S.lock, toast: document.querySelector("#toast").innerText})')
shot 19c_kacis_sonrasi
[[ "$L7b" == *'"overlay":false'* ]] && res PASS "7b-pin-yokken-kacis" "öndeki: $F7b; sonra: $L7b" || res FAIL "7b-pin-yokken-kacis" "öndeki: $F7b; sonra: $L7b"
# PIN koyup gerçek kilit akışı
ash locksettings set-pin 1111
tap "$(tabbtn diger)" "Diğer"; tap "document.querySelector('[data-go=ayarlar]')" "Kilit ve bildirimler"
tap "document.querySelector('#lk')" "kilit anahtarı (PIN var)"
sleep 3; F7c=$(focus); shot 19d_pin_sorusu
typetext "1111"; adb shell input keyevent 66; sleep 3
L7c=$(js 'return JSON.stringify({lock: !!S.lock, toast: document.querySelector("#toast").innerText})')
adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 5
F7d=$(focus); shot 19e_acilista_pin
typetext "1111"; adb shell input keyevent 66; sleep 3
WV=""; fwd
L7d=$(js 'const o=document.querySelector("#lockov"); return JSON.stringify({overlay: !!o && !o.hidden, lock: !!S.lock})')
shot 19f_pin_sonrasi
[[ "$L7c" == *'"lock":true'* && "$L7d" == *'"overlay":false'* ]] && res PASS "7c-pin-ile-kilit" "etkinleştirme öndeki: $F7c -> $L7c; açılış öndeki: $F7d -> $L7d" || res FAIL "7c-pin-ile-kilit" "etkinleştirme öndeki: $F7c -> $L7c; açılış öndeki: $F7d -> $L7d"
# PIN'i kaldır: kilit açıkken kaçış yolu
ash locksettings clear --old 1111
adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 6
F7e=$(focus); [[ "$F7e" != *MainActivity* ]] && { adb shell input keyevent 4; sleep 2; }
WV=""; fwd
L7e=$(js 'const o=document.querySelector("#lockov"); return JSON.stringify({overlay: !!o && !o.hidden, lock: !!S.lock, toast: document.querySelector("#toast").innerText})')
shot 19g_pin_kaldirildi
[[ "$L7e" == *'"overlay":false'* ]] && res PASS "7d-pin-kaldirilinca-kacis" "öndeki: $F7e; $L7e" || res FAIL "7d-pin-kaldirilinca-kacis" "öndeki: $F7e; $L7e"

# ---------------------------------------------------------------- 10. güncelleme (aynı imza, versionCode 1 -> 2)
log "== T10 güncelleme"
B10=$(txn); V1=$(ash dumpsys package $PKG | grep -m1 versionCode)
U10=$(adb install -r "$APKS/debug-v2.apk" 2>&1 | tail -1)
V2=$(ash dumpsys package $PKG | grep -m1 versionCode)
launch; A10=$(txn); OZ10=$(js 'return document.querySelector("#view").innerText')
shot 20_guncelleme_sonrasi
if [[ "$U10" == *Success* ]] && [ "$A10" = "$B10" ] && [ -n "$A10" ] && [ "$A10" != 0 ]; then res PASS "10a-guncelleme-veri" "$V1 -> $V2 ($U10); tx önce=$B10 sonra=$A10"; else res FAIL "10a-guncelleme-veri" "$V1 -> $V2 ($U10); tx önce=$B10 sonra=$A10"; fi

# ---------------------------------------------------------------- günlük taraması
sleep 2; kill $LOGPID 2>/dev/null
grep -n -A25 "FATAL EXCEPTION" "$OUT/logcat.txt" > "$OUT/fatal.txt"
grep -E "Capacitor/Console|chromium" "$OUT/logcat.txt" | grep -E " [EW] |Uncaught|Error" > "$OUT/console_hatalari.txt"
grep -E "Capacitor/Console" "$OUT/logcat.txt" > "$OUT/console_tumu.txt"
NF=$(grep -c "FATAL EXCEPTION" "$OUT/logcat.txt"); NE=$(grep -c "Capacitor/Console" "$OUT/console_hatalari.txt")
[ "$NF" = 0 ] && res PASS "1c-logcat-FATAL" "FATAL EXCEPTION yok" || res FAIL "1c-logcat-FATAL" "$NF FATAL (fatal.txt)"
NRE=$(grep -c "Capacitor/Console.*Error" "$OUT/console_hatalari.txt")
[ "$NE" = 0 ] && res PASS "1d-console-hata" "Capacitor/Console E/W yok" || { [ "$NRE" -gt 0 ] && res FAIL "1d-console-hata" "$NRE JS hatası (console_hatalari.txt): $(grep 'Capacitor/Console.*Error' "$OUT/console_hatalari.txt" | sort -u -k6 | head -3 | cut -c1-300)"; } || res INFO "1d-console-hata" "$NE satır (console_hatalari.txt): $(grep Capacitor/Console "$OUT/console_hatalari.txt" | head -3 | cut -c1-300)"
echo "----"; cat "$RES"
echo "---- süreç olayları"; grep -E "ActivityManager|ActivityTaskManager|WindowManager|libprocessgroup|lowmemorykiller|PackageManager|BiometricService|InputDispatcher" "$OUT/logcat.txt" | grep -iE "butcedefteri|ANR|Killing|died|crash|dropped|Not responding" | cut -c1-260 | head -150
echo "---- FATAL"; head -60 "$OUT/fatal.txt"
echo "---- console"; cut -c1-400 "$OUT/console_hatalari.txt" | awk '!s[substr($0,32)]++' | head -40
exit 0
