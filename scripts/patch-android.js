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

// Ana ekran widget'ı: "＋ Harcama ekle" ve "Özet"
const pkg = app, pkgDir = 'android/app/src/main/java/' + pkg.replace(/\./g, '/');
fs.mkdirSync(pkgDir, { recursive: true });
fs.writeFileSync(path.join(pkgDir, 'QuickAddWidget.java'), `package ${pkg};

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

public class QuickAddWidget extends AppWidgetProvider {
    private static PendingIntent open(Context ctx, String target, int code) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setAction(Intent.ACTION_VIEW);
        i.setData(Uri.parse("butcedefteri://" + target));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_quick);
            v.setOnClickPendingIntent(R.id.w_add, open(ctx, "ekle", 101));
            v.setOnClickPendingIntent(R.id.w_ozet, open(ctx, "ozet", 102));
            mgr.updateAppWidget(id, v);
        }
    }
}
`);
fs.mkdirSync(path.join(res, 'layout'), { recursive: true });
fs.mkdirSync(path.join(res, 'drawable'), { recursive: true });
fs.writeFileSync(path.join(res, 'drawable/widget_bg.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#0f1b2d"/><corners android:radius="22dp"/>
</shape>`);
fs.writeFileSync(path.join(res, 'drawable/widget_btn.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#0b6e4f"/><corners android:radius="16dp"/>
</shape>`);
fs.writeFileSync(path.join(res, 'layout/widget_quick.xml'), `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent" android:layout_height="match_parent"
    android:orientation="horizontal" android:gravity="center_vertical"
    android:background="@drawable/widget_bg" android:padding="6dp">
    <TextView android:id="@+id/w_add" android:layout_width="0dp" android:layout_weight="1"
        android:layout_height="match_parent" android:gravity="center"
        android:background="@drawable/widget_btn" android:text="＋  Harcama ekle"
        android:textColor="#ffffff" android:textSize="16sp" android:textStyle="bold"/>
    <TextView android:id="@+id/w_ozet" android:layout_width="wrap_content"
        android:layout_height="match_parent" android:gravity="center"
        android:paddingStart="14dp" android:paddingEnd="12dp" android:text="Özet"
        android:textColor="#cbd5e1" android:textSize="14sp"/>
</LinearLayout>`);
fs.writeFileSync(path.join(res, 'xml/widget_quick_info.xml'), `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="180dp" android:minHeight="40dp"
    android:targetCellWidth="3" android:targetCellHeight="1"
    android:minResizeWidth="110dp" android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="0" android:initialLayout="@layout/widget_quick"
    android:previewLayout="@layout/widget_quick"
    android:widgetCategory="home_screen"/>`);
let m2 = fs.readFileSync(mf, 'utf8');
m2 = m2.replace('</application>', `    <receiver android:name=".QuickAddWidget" android:exported="true" android:label="Harcama ekle">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_quick_info" />
        </receiver>
    </application>`);
fs.writeFileSync(mf, m2);
console.log('widget eklendi');
