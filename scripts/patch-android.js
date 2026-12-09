// cap add android sonrası: uygulama kısayolları + butcedefteri:// bağlantısı
const fs = require('fs'), path = require('path');
const cfg = JSON.parse(fs.readFileSync('capacitor.config.json', 'utf8'));
const app = cfg.appId, res = 'android/app/src/main/res';
fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
const sc = (id, label, long, target) => `  <shortcut android:shortcutId="${id}" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/sc_${id}" android:shortcutLongLabel="@string/sc_${id}_l">
    <intent android:action="android.intent.action.VIEW" android:data="butcedefteri://${target}" android:targetPackage="${app}" android:targetClass="${app}.ShortcutTrampoline" />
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
m = m.replace('<uses-permission android:name="android.permission.INTERNET" />', `$&
    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.USE_EXACT_ALARM" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />`);
m = m.replace('</application>', `    <activity android:name=".ShortcutTrampoline" android:exported="true" android:taskAffinity="" android:excludeFromRecents="true" android:noHistory="true" android:theme="@android:style/Theme.Translucent.NoTitleBar" />
    </application>`);
m = m.replace('android:allowBackup="true"', 'android:allowBackup="false"');
fs.writeFileSync(mf, m);
console.log('android yaması uygulandı');

// Her derlemede aynı imza: repo'daki anahtarı açıkça kullan (yoksa runner her seferinde yeni anahtar üretiyor ve güncelleme kurulmuyor)
const bg = 'android/app/build.gradle';
let g = fs.readFileSync(bg, 'utf8');
g = g.replace(/android\s*\{/, `android {
    lint {
        checkReleaseBuilds false
        abortOnError false
    }
    signingConfigs {
        fixed {
            storeFile file(System.getenv("BD_KS") ?: "../../keystore/missing.jks")
            storePassword System.getenv("BD_KS_PASS")
            keyAlias "butce"
            keyPassword System.getenv("BD_KS_PASS")
        }
    }
    buildTypes {
        debug { signingConfig signingConfigs.fixed }
        release { signingConfig signingConfigs.fixed }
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

// Veri gösteren widget'lar: Son ödemeler + Bu ay. Uygulama veriyi WidgetBridge eklentisiyle aktarır.
const J = (name, body) => fs.writeFileSync(path.join(pkgDir, name), `package ${pkg};\n\n${body}`);
fs.writeFileSync(path.join(pkgDir, 'MainActivity.java'), `package ${pkg};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridge.class);
        registerPlugin(Updater.class);
        super.onCreate(savedInstanceState);
    }
}
`);
J('ShortcutTrampoline.java', `import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

public class ShortcutTrampoline extends Activity {
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent i = new Intent(this, MainActivity.class);
        i.setAction(Intent.ACTION_VIEW);
        i.setData(getIntent().getData());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(i);
        finish();
    }
}
`);
J('WidgetBridge.java', `import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridge extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        ctx.getSharedPreferences("butce_widget", Context.MODE_PRIVATE).edit().putString("data", call.getString("data", "{}")).apply();
        WidgetUtil.refreshAll(ctx);
        call.resolve();
    }
}
`);
// Uygulama içinden güncelleme: son sürümü (yalnız sabit GitHub adresinden) indirir, Android kurulum ekranını açar.
// Android imzası farklı bir dosyayı güncelleme olarak kabul etmez; bu ayrıca güvenlik sağlar.
J('Updater.java', `import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "Updater")
public class Updater extends Plugin {
    static final String APK = "https://github.com/Suleymanugur1/Butce-takibi-/releases/latest/download/ButceDefteri.apk";

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(r);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject("ayar açılamadı"); }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                File dir = new File(getContext().getCacheDir(), "update");
                dir.mkdirs();
                File f = new File(dir, "ButceDefteri.apk");
                String u = APK;
                for (int k = 0; ; k++) {
                    if (k > 5) throw new IOException("çok fazla yönlendirme");
                    c = (HttpURLConnection) new URL(u).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400) {
                        u = c.getHeaderField("Location");
                        c.disconnect();
                        if (u == null || !u.startsWith("https://")) throw new IOException("geçersiz yönlendirme");
                        continue;
                    }
                    if (code != 200) throw new IOException("sunucu yanıtı " + code);
                    break;
                }
                long total = c.getContentLengthLong(), got = 0;
                int last = -1;
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                    byte[] b = new byte[65536];
                    int n;
                    while ((n = in.read(b)) > 0) {
                        out.write(b, 0, n);
                        got += n;
                        if (total > 0) {
                            int p = (int) (got * 100 / total);
                            if (p != last && p % 5 == 0) { last = p; JSObject e = new JSObject(); e.put("pct", p); notifyListeners("progress", e); }
                        }
                    }
                }
                if (f.length() < 100000 || (total > 0 && f.length() != total)) throw new IOException("dosya eksik indi");
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "indirilemedi" : e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }
}
`);
J('WidgetUtil.java', `import android.app.AlarmManager;
import android.app.PendingIntent;
import java.util.Calendar;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import org.json.JSONObject;

public class WidgetUtil {
    static PendingIntent open(Context ctx, String target, int code) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setAction(Intent.ACTION_VIEW);
        i.setData(Uri.parse("butcedefteri://" + target));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static JSONObject data(Context ctx) {
        try { return new JSONObject(ctx.getSharedPreferences("butce_widget", Context.MODE_PRIVATE).getString("data", "{}")); }
        catch (Exception e) { return new JSONObject(); }
    }
    static void refreshAll(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        DueWidget.render(ctx, m, m.getAppWidgetIds(new ComponentName(ctx, DueWidget.class)));
        MonthWidget.render(ctx, m, m.getAppWidgetIds(new ComponentName(ctx, MonthWidget.class)));
        scheduleMidnight(ctx);
    }
    // Gece yarısından hemen sonra widget'ları yenile (gün sayacı ve ay değişimi için). Telefonu uyandırmaz.
    static void scheduleMidnight(Context ctx) {
        try {
            Calendar c = Calendar.getInstance();
            c.add(Calendar.DAY_OF_YEAR, 1);
            c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 1); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
            Intent i = new Intent(ctx, MidnightReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, 401, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            ((AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE)).set(AlarmManager.RTC, c.getTimeInMillis(), pi);
        } catch (Exception e) { }
    }
}
`);
J('MidnightReceiver.java', `import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class MidnightReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) { WidgetUtil.refreshAll(ctx); }
}
`);
J('DueWidget.java', `import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class DueWidget extends AppWidgetProvider {
    private static final int[] ROW = { R.id.w_d_row1, R.id.w_d_row2, R.id.w_d_row3 };
    private static final int[] NAME = { R.id.w_d_n1, R.id.w_d_n2, R.id.w_d_n3 };
    private static final int[] AMT = { R.id.w_d_a1, R.id.w_d_a2, R.id.w_d_a3 };
    private static final int[] DAYS = { R.id.w_d_t1, R.id.w_d_t2, R.id.w_d_t3 };

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) { render(ctx, mgr, ids); WidgetUtil.scheduleMidnight(ctx); }

    static long daysUntil(String ymd) {
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date d = f.parse(ymd);
            Calendar t = Calendar.getInstance();
            t.set(Calendar.HOUR_OF_DAY, 0); t.set(Calendar.MINUTE, 0); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
            return Math.round((d.getTime() - t.getTimeInMillis()) / 86400000.0);
        } catch (Exception e) { return 999; }
    }

    static void render(Context ctx, AppWidgetManager mgr, int[] ids) {
        JSONObject data = WidgetUtil.data(ctx);
        JSONArray dues = data.optJSONArray("dues");
        int n = dues == null ? 0 : dues.length();
        for (int id : ids) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_due);
            v.setOnClickPendingIntent(R.id.w_d_root, WidgetUtil.open(ctx, "kartlar", 201));
            v.setViewVisibility(R.id.w_d_empty, n == 0 ? View.VISIBLE : View.GONE);
            v.setTextViewText(R.id.w_d_empty, data.has("dues") ? "Ödenecek ekstre yok ✓" : "Güncellemek için uygulamayı aç");
            for (int i = 0; i < 3; i++) {
                if (i >= n) { v.setViewVisibility(ROW[i], View.GONE); continue; }
                JSONObject o = dues.optJSONObject(i);
                v.setViewVisibility(ROW[i], View.VISIBLE);
                v.setTextViewText(NAME[i], o.optString("n"));
                v.setTextViewText(AMT[i], o.optString("a"));
                long d = daysUntil(o.optString("d"));
                String txt; int col;
                if (d < 0) { txt = (-d) + " gün gecikti"; col = Color.parseColor("#fca5a5"); }
                else if (d == 0) { txt = "Bugün"; col = Color.parseColor("#fca5a5"); }
                else if (d == 1) { txt = "Yarın"; col = Color.parseColor("#fcd34d"); }
                else if (d <= 3) { txt = d + " gün"; col = Color.parseColor("#fcd34d"); }
                else { txt = d + " gün"; col = Color.parseColor("#86efac"); }
                v.setTextViewText(DAYS[i], txt);
                v.setTextColor(DAYS[i], col);
            }
            mgr.updateAppWidget(id, v);
        }
    }
}
`);
J('MonthWidget.java', `import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class MonthWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) { render(ctx, mgr, ids); WidgetUtil.scheduleMidnight(ctx); }

    static void render(Context ctx, AppWidgetManager mgr, int[] ids) {
        JSONObject m = WidgetUtil.data(ctx).optJSONObject("m");
        if (m == null) m = new JSONObject();
        String nowYm = new java.text.SimpleDateFormat("yyyy-MM", java.util.Locale.US).format(new java.util.Date());
        boolean stale = !m.has("ym") || !nowYm.equals(m.optString("ym"));
        for (int id : ids) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_month);
            v.setOnClickPendingIntent(R.id.w_m_root, WidgetUtil.open(ctx, "ozet", 301));
            v.setOnClickPendingIntent(R.id.w_m_add, WidgetUtil.open(ctx, "ekle", 302));
            v.setTextViewText(R.id.w_m_title, m.optString("l", "Bu ay"));
            v.setTextViewText(R.id.w_m_spent, stale ? "—" : m.optString("g", "—"));
            v.setTextViewText(R.id.w_m_line, stale ? "Güncellemek için uygulamayı aç" : "Gelir " + m.optString("i", "—") + "  ·  Ay sonu " + m.optString("k", "—"));
            v.setTextColor(R.id.w_m_line, Color.parseColor(m.optBoolean("neg") ? "#fca5a5" : "#cbd5e1"));
            String lim = stale ? "" : m.optString("lim", "");
            v.setViewVisibility(R.id.w_m_lim, lim.isEmpty() ? View.GONE : View.VISIBLE);
            v.setTextViewText(R.id.w_m_lim, lim);
            v.setTextColor(R.id.w_m_lim, Color.parseColor(m.optBoolean("limOver") ? "#fca5a5" : m.optBoolean("limWarn") ? "#fcd34d" : "#86efac"));
            mgr.updateAppWidget(id, v);
        }
    }
}
`);
const row = i => `
    <LinearLayout android:id="@+id/w_d_row${i}" android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:paddingTop="5dp" android:visibility="gone">
        <TextView android:id="@+id/w_d_n${i}" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:singleLine="true" android:ellipsize="end" android:textColor="#ffffff" android:textSize="14sp" android:textStyle="bold"/>
        <TextView android:id="@+id/w_d_a${i}" android:layout_width="wrap_content" android:layout_height="wrap_content" android:paddingEnd="10dp" android:textColor="#e2e8f0" android:textSize="13sp"/>
        <TextView android:id="@+id/w_d_t${i}" android:layout_width="wrap_content" android:layout_height="wrap_content" android:textSize="13sp" android:textStyle="bold"/>
    </LinearLayout>`;
fs.writeFileSync(path.join(res, 'layout/widget_due.xml'), `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/w_d_root"
    android:layout_width="match_parent" android:layout_height="match_parent" android:orientation="vertical"
    android:background="@drawable/widget_bg" android:paddingStart="14dp" android:paddingEnd="14dp" android:paddingTop="10dp" android:paddingBottom="10dp">
    <TextView android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="Son ödemeler" android:textColor="#9fb0c8" android:textSize="12sp" android:textStyle="bold"/>
    <TextView android:id="@+id/w_d_empty" android:layout_width="wrap_content" android:layout_height="wrap_content" android:paddingTop="8dp" android:text="Ödenecek ekstre yok ✓" android:textColor="#86efac" android:textSize="14sp"/>${row(1)}${row(2)}${row(3)}
</LinearLayout>`);
fs.writeFileSync(path.join(res, 'layout/widget_month.xml'), `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/w_m_root"
    android:layout_width="match_parent" android:layout_height="match_parent" android:orientation="vertical"
    android:background="@drawable/widget_bg" android:paddingStart="14dp" android:paddingEnd="10dp" android:paddingTop="10dp" android:paddingBottom="10dp">
    <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center_vertical">
        <TextView android:id="@+id/w_m_title" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:text="Bu ay" android:textColor="#9fb0c8" android:textSize="12sp" android:textStyle="bold"/>
        <TextView android:id="@+id/w_m_add" android:layout_width="34dp" android:layout_height="34dp" android:gravity="center" android:background="@drawable/widget_btn" android:text="＋" android:textColor="#ffffff" android:textSize="18sp" android:textStyle="bold"/>
    </LinearLayout>
    <TextView android:layout_width="wrap_content" android:layout_height="wrap_content" android:text="Harcanan" android:textColor="#9fb0c8" android:textSize="11sp"/>
    <TextView android:id="@+id/w_m_spent" android:layout_width="wrap_content" android:layout_height="wrap_content" android:textColor="#ffffff" android:textSize="22sp" android:textStyle="bold"/>
    <TextView android:id="@+id/w_m_line" android:layout_width="wrap_content" android:layout_height="wrap_content" android:singleLine="true" android:ellipsize="end" android:textSize="12sp"/>
    <TextView android:id="@+id/w_m_lim" android:layout_width="wrap_content" android:layout_height="wrap_content" android:paddingTop="3dp" android:singleLine="true" android:ellipsize="end" android:textSize="12sp" android:textStyle="bold"/>
</LinearLayout>`);
const info = (layout, w, h) => `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="${w}dp" android:minHeight="${h}dp" android:targetCellWidth="3" android:targetCellHeight="2"
    android:minResizeWidth="150dp" android:minResizeHeight="80dp" android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="10800000" android:initialLayout="@layout/${layout}" android:previewLayout="@layout/${layout}"
    android:widgetCategory="home_screen"/>`;
fs.writeFileSync(path.join(res, 'xml/widget_due_info.xml'), info('widget_due', 200, 110));
fs.writeFileSync(path.join(res, 'xml/widget_month_info.xml'), info('widget_month', 180, 110));
const recv = (cls, label, infoName) => `    <receiver android:name=".${cls}" android:exported="true" android:label="${label}">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/${infoName}" />
        </receiver>
`;
let m3 = fs.readFileSync(mf, 'utf8');
m3 = m3.replace('</application>', `    <receiver android:name=".MidnightReceiver" android:exported="false" />
    ` + recv('DueWidget', 'Son ödemeler', 'widget_due_info') + recv('MonthWidget', 'Bu ay', 'widget_month_info') + '    </application>');
fs.writeFileSync(mf, m3);
fs.writeFileSync(path.join(res, 'drawable/ic_stat_butce.xml'), `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
    <path android:fillColor="#FFFFFFFF" android:pathData="M3,6h15a3,3 0 0,1 3,3v9a3,3 0 0,1 -3,3H6a3,3 0 0,1 -3,-3z M15,12a1.5,1.5 0 1,0 3,0a1.5,1.5 0 1,0 -3,0z M6,3h11v2H6z"/>
</vector>`);
console.log('veri widgetları eklendi');
