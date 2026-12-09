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
launch() {
  local o; o=$(adb shell am start -W -n $PKG/.MainActivity 2>&1 | tr -d '\r' | grep -E "Status|Error|Warning" | tr '\n' ' ')
  sleep 1; local f; f=$(focus); log "am start: $o | odak: $f"
  if [[ "$f" != *MainActivity* ]]; then sleep 3; f=$(focus); [[ "$f" != *MainActivity* ]] && { log "ön planda değil, yeniden başlat"; adb shell am start -W -n $PKG/.MainActivity >/dev/null; }; fi
  WV=""; fwd && return 0
  log "sayfa hazır değil; süreç=$(ash pidof $PKG) odak=$(focus) — bir kez daha başlatılıyor"
  adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 2; WV=""; fwd
}
restart() { adb shell am force-stop $PKG; sleep 2; launch; }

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
# sekmeye dokun, açılmazsa (ilk dokunuş kaybolabiliyor) iki kez daha dene
tabtap() {
  for i in 1 2 3; do
    tap "$(tabbtn $1)" "$1 sekmesi (deneme $i)"
    [ "$(curtab)" = "$1" ] && return 0
    log "sekme açılmadı: TAB=$(curtab) odak=$(focus)"; shot "tab_hata_${1}_$i"; WV=""; sleep 1
  done
  return 1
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
# açılıştan hemen sonra GMS süreçleri yeniden başlıyor ve bağımlı uygulamaları (WebView font sağlayıcısı) öldürüyor: oturmasını bekle
for i in $(seq 1 60); do [ "$(ash getprop sys.boot_completed)" = 1 ] && break; sleep 2; done; sleep 30
WSIZE=$(ash wm size | grep -o '[0-9]*x[0-9]*' | tail -1); SW=${WSIZE%x*}; SH=${WSIZE#*x}
# donan sistem uygulamalarının "yanıt vermiyor" pencerelerini kapat/gizle (dokunuşları yutuyor)
ash settings put global hide_error_dialogs 1 >/dev/null 2>&1
ash settings put secure anr_show_background 0 >/dev/null 2>&1
anrkapat() { for k in 1 2 3; do X=$(uifind text '^(Wait|Beklet|Bekle)$'); [ -n "$X" ] && { adb shell input tap $X; sleep 1; } || break; done; }

# ---------------------------------------------------------------- 0. release APK: açılış + yayımlanmış sürümün üstüne güncelleme
log "== T0 release"
if [ -f "$APKS/old/ButceDefteri.apk" ]; then
  o=$(adb install "$APKS/old/ButceDefteri.apk" 2>&1 | tail -1)
  adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 8; shot 00a_yayimlanan_surum
  OV=$(ash dumpsys package $PKG | grep -m1 -o "versionName=[^ ]*")
  # eski sürümde arayüzden bir harcama gir (release'de DevTools yok: uiautomator + adb input)
  [ "$API" -ge 33 ] && { P=$(uifind text '^Allow$|^İzin ver$'); [ -n "$P" ] && adb shell input tap $P; sleep 1; }
  P=$(uifind text '^[^a-zA-Z]*Ekle$'); OLDTX=""
  if [ -n "$P" ]; then
    adb shell input tap $P; sleep 2
    E=$(uifind class android.widget.EditText)
    if [ -n "$E" ]; then set -- $E; adb shell input tap $(( ($1+$3)/2 )) $(( ($2+$4)/2 )); sleep 1; typetext "1234"; adb shell input keyevent 4; sleep 1
      P=$(uifind text '^Kaydet$'); [ -n "$P" ] && { adb shell input tap $P; sleep 3; OLDTX=girildi; }
      [ "$API" -ge 33 ] && { P=$(uifind text '^Allow$|^İzin ver$'); [ -n "$P" ] && adb shell input tap $P; }
      sleep 6  # localStorage diske yazılsın
    fi
  fi
  shot 00c_yayimlanan_surum_kayit
  u=$(adb install -r "$APKS/release.apk" 2>&1 | tail -1)
  if [[ "$u" == *Success* ]]; then res PASS "10b-release-ustune-kurulum" "yayımlanan sürüm ($o) üstüne yeni release: $u"; else res FAIL "10b-release-ustune-kurulum" "$u"; fi
else
  u=$(adb install "$APKS/release.apk" 2>&1 | tail -1); res SKIP "10b-release-ustune-kurulum" "eski sürüm indirilemedi; düz kurulum: $u"
fi
adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 10; shot 00b_release_acilis
if [ "$OLDTX" = girildi ]; then
  uidump; if grep -q "1.234" "$OUT/ui.xml"; then res PASS "10c-yayimlanan-ustune-veri" "$OV sürümünde girilen 1.234 ₺ güncelleme sonrası Özet'te görünüyor (00c, 00b)"; else res FAIL "10c-yayimlanan-ustune-veri" "$OV sürümünde girilen 1.234 ₺ güncellemeden sonra görünmüyor (00c, 00b; ui.xml)"; cp "$OUT/ui.xml" "$OUT/ui_10c.xml"; fi
else res SKIP "10c-yayimlanan-ustune-veri" "eski sürümde ($OV) arayüzden kayıt girilemedi (00a, 00c)"; fi
if alive && ! grep -q "FATAL EXCEPTION" "$OUT/logcat.txt"; then res PASS "1a-release-acilis" "süreç ayakta, FATAL yok ($(focus))"; else res FAIL "1a-release-acilis" "süreç ölü ya da FATAL"; fi
adb uninstall $PKG >/dev/null

# ---------------------------------------------------------------- 1. debug: açılış, beyaz ekran
log "== T1 açılış"
adb install -r "$APKS/debug-v1.apk" | tail -1
if launch; then
  shot 01_acilis
  L=$(js 'return document.querySelector("#view").innerText.length')
  [ "$(js 'return /Kalan/.test(document.querySelector("#view").innerText)')" = "true" ] || L="$L (Özet çizilmedi)"
  BG=$(js 'return getComputedStyle(document.body).backgroundColor + " / tabs=" + document.querySelectorAll("#tabs button").length')
  [[ "$L" == *çizilmedi* ]] && res FAIL "1-acilis" "#view: $L, $BG" || res PASS "1-acilis" "DevTools bağlandı, #view metni $L karakter, $BG"
else
  shot 01_acilis_hata; res FAIL "1-acilis" "sayfa hazır olmadı ($(focus))"
fi

IN=$(js "const r=[]; for (const o of [{style:'currency',currency:'TRY',maximumFractionDigits:0},{style:'currency',currency:'TRY',minimumFractionDigits:0,maximumFractionDigits:0},{style:'currency',currency:'TRY',maximumFractionDigits:2}]) { try { r.push(new Intl.NumberFormat('tr-TR',o).format(1234.5)); } catch (e) { r.push('HATA ' + e.message); } } return r.join(' | ') + ' | UA ' + navigator.userAgent.match(/Chrome\\/[0-9.]+/)")
[[ "$IN" == *HATA* ]] && res FAIL "1e-intl-fmtTL0" "fmtTL0 seçenekleri (max0 | min0+max0 | max2): $IN" || res PASS "1e-intl-fmtTL0" "$IN"

# ---------------------------------------------------------------- 14. uygulama içinden indir ve güncelle
log "== T14 uygulama içi güncelleme"
anrkapat; launch >/dev/null; anrkapat
C14a=$(js 'return (await Capacitor.Plugins.Updater.canInstall()).ok')
adb shell appops set $PKG REQUEST_INSTALL_PACKAGES allow >/dev/null 2>&1
C14b=$(js 'return (await Capacitor.Plugins.Updater.canInstall()).ok')
R14=$(js 'try { await Capacitor.Plugins.Updater.downloadAndInstall(); return "ok" } catch (e) { return "ERR " + e.message }')
sleep 5; anrkapat; F14=$(focus); A14=$(adb shell dumpsys activity activities | grep -i -m1 -o "packageinstaller[^ ]*"); shot 40_kurulum_ekrani
if [ "$R14" = ok ] && { echo "$F14" | grep -qi "packageinstaller" || [ -n "$A14" ]; }; then res PASS "14-uygulama-ici-guncelleme" "izin önce=$C14a sonra=$C14b; indirildi, kurulum ekranı açıldı (odak=$F14 etkinlik=$A14)"; else res FAIL "14-uygulama-ici-guncelleme" "izin önce=$C14a sonra=$C14b sonuç=$R14 odak=$F14 etkinlik=$A14"; fi
adb shell input keyevent KEYCODE_BACK; sleep 1

# ---------------------------------------------------------------- 2. gezinme + harcama girme (adb input)
log "== T2 harcama"
tabtap ekle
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
sleep 3.5
FP=$(focus); shot 04a_ilk_kayit_sonrasi
if [ "$API" -ge 33 ]; then
  if [[ "$FP" == *ermission* ]]; then
    P=$(uifind text '^Allow$|^İzin ver$'); [ -n "$P" ] && adb shell input tap $P; sleep 2
    G=$(ash dumpsys package $PKG | grep -m1 -o "POST_NOTIFICATIONS: granted=true")
    res PASS "6d-bildirim-izni-istegi" "ilk kayıttan sonra izin penceresi: $FP; Allow sonrası: ${G:-izin yok}"
  else
    res FAIL "6d-bildirim-izni-istegi" "ilk kayıttan sonra izin penceresi çıkmadı: $FP"; adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS
  fi
else res SKIP "6d-bildirim-izni-istegi" "API $API: çalışma zamanı bildirim izni yok"; fi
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
  P4=$(uifind text '^Bütçe Defteri$')
  for k in 1 2 3 4; do [ -n "$P4" ] && break; adb shell input swipe $((SW/2)) $((SH*3/4)) $((SW/2)) $((SH/3)) 400; sleep 1.5; P4=$(uifind text '^Bütçe Defteri$'); done
  [ -n "$P4" ] && { adb shell input tap $P4; sleep 2.5; }
  adb shell input swipe $((SW/2)) $((SH*3/4)) $((SW/2)) $((SH/3)) 600; sleep 2
  shot 16c_widget_genisletildi
  P3=$(uifind text '^Bu ay$')
  [ -z "$P3" ] && { adb shell input swipe $((SW/2)) $((SH*3/4)) $((SW/2)) $((SH/2)) 600; sleep 2; P3=$(uifind text '^Bu ay$'); shot 16c2_widget_kaydirildi; }
  log "Bu ay etiketi: '$P3'"; cp "$OUT/ui.xml" "$OUT/ui_widget_listesi.xml"
  if [ -n "$P3" ]; then
    set -- $P3
    adb shell input draganddrop $1 $(( $2 - 200 )) $((SW/2)) $((SH/3)) 3000 || adb shell input swipe $1 $(( $2 - 200 )) $((SW/2)) $((SH/3)) 3000
    sleep 4; uifind text 'ADD|Ekle' >/dev/null && { P5=$(uifind text '^ADD$|^Ekle$'); [ -n "$P5" ] && adb shell input tap $P5; sleep 3; }
  fi
fi
adb shell input keyevent 4; sleep 1
shot 16d_ana_ekran_widget
ash dumpsys appwidget > "$OUT/dumpsys_appwidget_sonra.txt"
if sed -n '/^ *Widgets:/,/^ *Hosts:/p' "$OUT/dumpsys_appwidget_sonra.txt" | grep -q "MonthWidget"; then res PASS "5d-launcher-widget" "ana ekrana 'Bu ay' eklendi (dumpsys appwidget Widgets: MonthWidget), ekran 16d"; else res SKIP "5d-launcher-widget" "launcher otomasyonuyla eklenemedi (ekranlar 16a-16d)"; fi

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

# ---------------------------------------------------------------- 11. yeni özellikler: devir, tahmini faiz, Hangi borç pahalı?, kısmi ödeme, gelir, klavye, yazı boyutu
log "== T11 yeni özellikler"
launch
# gelir ekleme (UI)
tabtap ekle
tap "document.querySelector('.seg button[data-k=gelir]')" "Gelir"
tap "document.querySelector('#amt')" "tutar"; typetext "25000"
KB=$(js 'return JSON.stringify({kb: document.body.classList.contains("kb"), tabs: getComputedStyle(document.querySelector("#tabs")).display, ih: innerHeight, vv: window.visualViewport ? visualViewport.height : null})')
IMS=$(ash dumpsys input_method | grep -o 'mInputShown=[a-z]*' | head -1)
shot 21a_klavye_acik
hidekb; sleep 1
KB2=$(js 'return JSON.stringify({kb: document.body.classList.contains("kb"), tabs: getComputedStyle(document.querySelector("#tabs")).display})')
shot 21b_klavye_kapali
[[ "$KB" == *'"kb":true'* && "$KB" == *'"tabs":"none"'* && "$KB2" == *'"tabs":"flex"'* || "$KB" == *'"kb":true'* && "$KB2" == *'"kb":false'* ]] && res PASS "11a-klavye-sekme-gizleme" "açık: $KB ($IMS); kapalı: $KB2" || res FAIL "11a-klavye-sekme-gizleme" "açık: $KB ($IMS); kapalı: $KB2"
tap "document.querySelector('#saveTx')" "Kaydet (gelir)"; sleep 2
GL=$(js "return JSON.stringify(S.tx.filter(t=>t.kind==='gelir').map(t=>({a:t.amount,c:catName(t.cat),d:t.date})))")
[[ "$GL" == *25000* ]] && res PASS "11b-gelir-ekle" "$GL" || res FAIL "11b-gelir-ekle" "gelir kaydı yok: $GL; toast=$(js 'return document.querySelector("#toast").innerText')"

# veri tohumlama: geçen ekstresi kısmen ödenmiş kart (devir) + faizli kredi
SEED=$(js "
const T=today(), d=+T.slice(8), ym=ymOf(T), due=Math.max(1,d-3), cut=Math.min(28,d+10);
S.cards=S.cards.filter(c=>c.id!=='seedk'); S.tx=S.tx.filter(t=>t.pay!=='seedk'&&t.card!=='seedk'); S.loans=(S.loans||[]).filter(l=>l.id!=='seedl');
S.cards.push({id:'seedk',name:'SeedKart',cut,due,limit:40000,color:CARD_COLORS[2],rate:0,per:{}});
const mk=S.cats.find(c=>c.name==='Market').id;
S.tx.push({id:uid(),kind:'gider',amount:10000,date:ymd(addM(ym,-1),cut-5),cat:mk,pay:'seedk',inst:1,note:'seed harcama'});
S.tx.push({id:uid(),kind:'odeme',amount:3000,date:ymd(ym,Math.max(1,due-1)),cat:null,pay:'nakit',card:'seedk',stmt:addM(ym,-1),inst:1,note:'seed odeme'});
S.loans.push({id:'seedl',name:'SeedKredi',amount:2500,count:10,next:ymd(addM(ym,1),15),day:15,paid0:0,rate:3.2,pay:'nakit'});
save(); return JSON.stringify({T,cut,due,open:openStmt(card('seedk')),prev:addM(ym,-1),prevDue:dueDate(card('seedk'),addM(ym,-1))});")
log "tohum: $SEED"
sleep 7
restart
tabtap kartlar
KT=$(js 'return document.querySelector("#view").innerText')
echo "$KT" > "$OUT/kartlar_metni.txt"
js 'const b=[...document.querySelectorAll("#view .box")].find(x=>/SeedKart/.test(x.innerText)); if (b) b.scrollIntoView({block:"start"}); return 1' >/dev/null; sleep 1
shot 22a_kartlar_devir
DV=$(echo "$KT" | grep -c "Devretti"); FZ=$(echo "$KT" | grep -o "Faiz eklenmedi · tahmini [^›]*" | head -1); DI=$(echo "$KT" | grep -o "içinde önceki ekstreden devreden [^·]*" | head -1)
[ "$DV" -ge 1 ] && [ -n "$DI" ] && res PASS "11c-devretti-etiketi" "Devretti x$DV; '$DI'" || res FAIL "11c-devretti-etiketi" "Devretti=$DV; devreden='$DI'; tohum=$SEED (kartlar_metni.txt)"
[[ "$FZ" == *280,28* ]] && res PASS "11d-faiz-eklenmedi-link" "'$FZ' (beklenen 7.000 × %3,08 × 30/30 × 1,3 = 280,28)" || res FAIL "11d-faiz-eklenmedi-link" "link: '$FZ' (beklenen ~₺280,28)"
tap "document.querySelector('[data-kfz]')" "Faiz eklenmedi linki"; sleep 1
FS=$(js 'return document.querySelector("#sheet").hidden ? "KAPALI" : document.querySelector("#sheetBox").innerText.replace(/\n+/g," | ")')
shot 22b_faiz_sayfasi
[[ "$FS" == *"tahmini faiz"* && "$FS" == *"Faiz + vergi"* ]] && res PASS "11e-faiz-sayfasi" "$(echo "$FS" | cut -c1-400)" || res FAIL "11e-faiz-sayfasi" "$(echo "$FS" | cut -c1-400)"
hidekb
tap "document.querySelector('#fok')" "Faizi ekle"; sleep 1.5
FT=$(js 'return document.querySelector("#toast").innerText')
FX=$(js "return JSON.stringify(S.tx.filter(t=>t.cfz).map(t=>({a:t.amount,d:t.date,cfz:t.cfz,st:stmtFor(card(t.pay),t.date)})))")
KT2=$(js 'return document.querySelector("#view").innerText')
shot 22c_faiz_eklendi
[[ "$FX" == *280.28* ]] && ! echo "$KT2" | grep -q "Faiz eklenmedi" && res PASS "11f-faiz-ekle" "toast='$FT'; $FX; link kayboldu" || res FAIL "11f-faiz-ekle" "toast='$FT'; $FX; link hâlâ: $(echo "$KT2" | grep -c 'Faiz eklenmedi')"
# kısmi kart ödemesi (UI): açık ekstre için Öde ›
OP=$(js "return openStmt(card('seedk'))")
tap "document.querySelector('[data-st=\"seedk|$OP\"]')" "Öde ($OP)"; sleep 1
tap "document.querySelector('#sPay')" "Ödeme yap"; sleep 1
js 'document.querySelector("#pa").value=""; return 1' >/dev/null
tap "document.querySelector('#pa')" "ödeme tutarı"; typetext "1000"; hidekb
shot 23a_kismi_odeme_formu
tap "document.querySelector('#ps')" "Ödemeyi kaydet"; sleep 1
PT=$(js 'return document.querySelector("#toast").innerText')
PR=$(js "return JSON.stringify({paid:payRaw(card('seedk'),'$OP'), rem:stmtRemain(card('seedk'),'$OP'), tot:stmtTotal(card('seedk'),'$OP')})")
shot 23b_kismi_odeme_sonrasi
[[ "$PR" == *'"paid":1000'* ]] && res PASS "11g-kismi-kart-odemesi" "toast='$PT'; $PR" || res FAIL "11g-kismi-kart-odemesi" "toast='$PT'; $PR"
# Özet: Hangi borç pahalı?
tabtap ozet
OZ3=$(js 'const b=[...document.querySelectorAll("#view .box")].find(x=>/Hangi borç pahalı/.test(x.innerText)); if(!b) return "YOK"; b.scrollIntoView({block:"start"}); return b.innerText.replace(/\n+/g," | ")')
sleep 1; shot 24_hangi_borc_pahali
[[ "$OZ3" == *SeedKart* && "$OZ3" == *SeedKredi* ]] && res PASS "11h-hangi-borc-pahali" "$(echo "$OZ3" | cut -c1-600)" || res FAIL "11h-hangi-borc-pahali" "$(echo "$OZ3" | cut -c1-600)"
OZA=$(js 'return document.querySelector("#view").innerText.replace(/\n+/g," | ")'); echo "$OZA" > "$OUT/ozet_tohumlu.txt"
js 'window.scrollTo(0,0); return 1' >/dev/null; sleep 0.5; shot 24b_ozet_ust
# kart detayı: Devretti etiketi ekstre listesinde
tabtap kartlar
tap "document.querySelector('[data-det=seedk]')" "ekstre ayrıntısı"; sleep 1
DT=$(js 'return document.querySelector("#sheetBox").innerText.replace(/\n+/g," | ")')
shot 25_kart_ayrinti
log "kart ayrıntısı: $(echo "$DT" | cut -c1-500)"
adb shell input keyevent 4; sleep 1
# widget verisi tohumlu durumda
sleep 2; WP2=$(ash run-as $PKG cat shared_prefs/butce_widget.xml); echo "$WP2" > "$OUT/butce_widget_tohumlu.xml"
[[ "$WP2" == *SeedKart* ]] && res PASS "11i-widget-verisi-tohumlu" "$(echo "$WP2" | grep -o 'name="data">[^<]*' | head -c 500)" || res FAIL "11i-widget-verisi-tohumlu" "$(echo "$WP2" | head -c 300)"
for w in DueWidget MonthWidget; do adb shell am broadcast -a android.appwidget.action.APPWIDGET_UPDATE -n $PKG/.$w >/dev/null; done

# yazı boyutu
tabtap diger; tap "document.querySelector('[data-go=ayarlar]')" "Ayarlar"
tap "document.querySelector('#fz [data-z=\"1.25\"]')" "Çok büyük"; sleep 1
Z1=$(js 'return JSON.stringify({zoom: document.documentElement.style.zoom, S: S.zoom})')
shot 26a_yazi_cok_buyuk_ayarlar
js 'go("ozet"); return 1' >/dev/null; sleep 1
ZT=$(js 'const t=document.querySelector("#tabs").getBoundingClientRect(), e=document.elementFromPoint(innerWidth/2, innerHeight-5); return JSON.stringify({tabsTop:t.top, tabsBottom:t.bottom, ih:innerHeight, atBottom: e && (e.closest("#tabs") ? "tabs" : e.tagName+"#"+e.id+"."+e.className)})')
shot 26b_yazi_cok_buyuk_ozet
js 'go("kartlar"); return 1' >/dev/null; sleep 1; shot 26c_yazi_cok_buyuk_kartlar
restart; Z2=$(js 'return JSON.stringify({zoom: document.documentElement.style.zoom, S: S.zoom})'); shot 26d_yazi_yeniden_acilis
js 'S.zoom=1; save(); applyZoom(); go("ozet"); return 1' >/dev/null
[[ "$Z1" == *'"zoom":"1.25"'* && "$Z2" == *'"zoom":"1.25"'* && "$ZT" == *'"atBottom":"tabs"'* ]] && res PASS "11j-yazi-boyutu" "ayar: $Z1; yeniden açılış: $Z2; sekme çubuğu: $ZT" || res FAIL "11j-yazi-boyutu" "ayar: $Z1; yeniden açılış: $Z2; sekme çubuğu: $ZT"
# bütün sekmelerin ekran görüntüsü (tohumlu veri)
for t in ozet ekle kartlar krediler birikim diger; do tabtap $t >/dev/null; hidekb; sleep 0.5; shot "27_sekme_$t"; done

# ---------------------------------------------------------------- 12. kayıttan hemen sonra süreç ölürse veri kalıyor mu? (localStorage gecikmeli yazımı)
log "== T12 hızlı kapatma"
P12=""
for v in "1:yok" "1:home" "8:yok"; do
  w=${v%%:*}; h=${v##*:}
  launch >/dev/null
  b=$(txn)
  js "S.tx.push({id:uid(),kind:'gider',amount:77,date:today(),cat:null,pay:'nakit',inst:1,note:'hizli$w$h'}); save(); return S.tx.length" >/dev/null
  [ "$h" = home ] && adb shell input keyevent 3
  sleep $w; adb shell am force-stop $PKG; sleep 1
  launch >/dev/null; a=$(txn)
  P12="$P12 [${w}sn sonra force-stop, home=$h: önce=$b sonra=$a]"
done
log "T12: $P12"
[[ "$P12" == *"home=yok: önce="* ]] && true
L1=$(echo "$P12" | grep -o '\[1sn[^]]*home=yok[^]]*\]' | grep -o 'önce=[0-9]* sonra=[0-9]*')
b1=$(echo "$L1" | grep -o 'önce=[0-9]*' | cut -d= -f2); a1=$(echo "$L1" | grep -o 'sonra=[0-9]*' | cut -d= -f2)
[ -n "$a1" ] && [ "$a1" -gt "$b1" ] && res PASS "12-hizli-kapatma-kalicilik" "$P12" || res FAIL "12-hizli-kapatma-kalicilik" "kayıttan 1 sn sonra süreç ölünce kayıt kayboldu:$P12"

# ---------------------------------------------------------------- 13. yedekten geri yükleme (temiz kurulum + dosya seçici)
log "== T13 geri yükleme"
launch >/dev/null
js "S.tx.push({id:'geriyukle1',kind:'gider',amount:9876.5,date:today(),cat:null,pay:'nakit',inst:1,note:'geriyukle'}); save(); return 1" >/dev/null
N13=$(txn); C13=$(js 'return S.cards.length')
js 'return JSON.stringify(Object.assign({}, S, {exported: new Date().toISOString()}))' > "$OUT/yedek13.json"
adb shell mkdir -p /sdcard/Download; adb push "$OUT/yedek13.json" /sdcard/Download/butce-yedek-test.json >/dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/butce-yedek-test.json >/dev/null 2>&1
adb shell pm clear $PKG >/dev/null; sleep 2
launch >/dev/null; Z13=$(txn); log "temizlendi: tx=$Z13 (önce $N13, kart $C13)"
tabtap diger; tap "document.querySelector('[data-go=yedek]')" "Yedekle"
js 'document.querySelector("#im").scrollIntoView({block:"center"}); return 1' >/dev/null; sleep 1
tap "document.querySelector('#im')" "Geri yükle"; sleep 4; shot 30_dosya_secici; log "seçici odak: $(focus)"
XY=$(uifind text 'butce-yedek-test')
if [ -z "$XY" ]; then
  R=$(uifind text 'Show roots|Kökleri göster|roots'); [ -n "$R" ] && { adb shell input tap $R; sleep 2; }
  D=$(uifind text '^(Downloads|İndirilenler)$'); [ -n "$D" ] && { adb shell input tap $D; sleep 3; }
  shot 30b_indirilenler; XY=$(uifind text 'butce-yedek-test')
fi
if [ -n "$XY" ]; then adb shell input tap $XY; sleep 3; shot 31_onay; OK=$(uifind text '^(OK|Tamam|TAMAM)$'); [ -n "$OK" ] && { adb shell input tap $OK; sleep 3; }; fi
fwd >/dev/null; shot 32_geri_yuklendi
A13=$(txn); K13=$(js 'return S.cards.length'); G13=$(js "return S.tx.some(t=>t.id==='geriyukle1')"); TO13=$(js 'return document.querySelector("#toast").innerText')
if [ "$Z13" = 0 ] && [ "$A13" = "$N13" ] && [ "$K13" = "$C13" ] && [ "$G13" = true ]; then res PASS "13-yedekten-geri-yukleme" "temiz kurulum tx=0 -> dosya seçiciden geri yükleme tx=$A13 kart=$K13; toast='$TO13'"; else res FAIL "13-yedekten-geri-yukleme" "önce=$N13/$C13 temiz=$Z13 sonra=$A13/$K13 iz=$G13 dosya=$XY toast='$TO13' odak=$(focus)"; fi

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
