// cap add android sonrası: uygulama kısayolları + butcedefteri:// bağlantısı
const fs = require('fs'), path = require('path');
const cfg = JSON.parse(fs.readFileSync('capacitor.config.json', 'utf8'));
const app = cfg.appId, res = 'android/app/src/main/res';
fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
const sc = (id, label, long, target) => `  <shortcut android:shortcutId="${id}" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/sc_${id}" android:shortcutLongLabel="@string/sc_${id}_l">
    <intent android:action="android.intent.action.VIEW" android:data="butcedefteri://${target}" android:targetPackage="${app}" android:targetClass="${app}.MainActivity" />
  </shortcut>`;
fs.writeFileSync(path.join(res, 'xml/shortcuts.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${sc('ekle', 'Harcama ekle', 'Harcama ekle', 'ekle')}
${sc('ozet', 'Özet', 'Aylık özet', 'ozet')}
${sc('kartlar', 'Kartlar', 'Kartlar ve ekstreler', 'kartlar')}
</shortcuts>
`);
const strings = path.join(res, 'values/strings.xml');
let st = fs.readFileSync(strings, 'utf8');
st = st.replace('</resources>', `    <string name="sc_ekle">Harcama ekle</string>
    <string name="sc_ekle_l">Harcama ekle</string>
    <string name="sc_ozet">Özet</string>
    <string name="sc_ozet_l">Aylık özet</string>
    <string name="sc_kartlar">Kartlar</string>
    <string name="sc_kartlar_l">Kartlar ve ekstreler</string>
</resources>`);
fs.writeFileSync(strings, st);
const mf = 'android/app/src/main/AndroidManifest.xml';
let m = fs.readFileSync(mf, 'utf8');
const actEnd = m.indexOf('</activity>');
if (actEnd < 0) throw new Error('MainActivity bulunamadı');
m = m.slice(0, actEnd) + `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="butcedefteri" />
            </intent-filter>
            <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />
        ` + m.slice(actEnd);
fs.writeFileSync(mf, m);
console.log('android yaması uygulandı');

// Her derlemede aynı imza: repo'daki anahtarı açıkça kullan (yoksa runner her seferinde yeni anahtar üretiyor ve güncelleme kurulmuyor)
const bg = 'android/app/build.gradle';
let g = fs.readFileSync(bg, 'utf8');
g = g.replace(/android\s*\{/, `android {
    signingConfigs {
        fixed {
            storeFile file("../../keystore/debug.keystore")
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }
    buildTypes {
        debug { signingConfig signingConfigs.fixed }
    }`);
fs.writeFileSync(bg, g);
console.log('imza ayarı eklendi');
