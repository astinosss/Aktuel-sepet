package com.aktuelsepet.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Uygulamanın tamamı assets/www içindeki web arayüzüdür. Bu sınıf:
 *  - WebView'i güvenli ayarlarla açar,
 *  - fiyat listesini internetten çeker (CORS sorunu olmasın diye yerel kodla),
 *  - "Listeyi paylaş" için Android paylaşım menüsünü açar,
 *  - geri tuşunu ve ekran kenarı boşluklarını (edge-to-edge) yönetir.
 */
public class MainActivity extends Activity {

    private static final String START_URL = "file:///android_asset/www/index.html";
    private WebView web;
    private FrameLayout root;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private float density = 1f;
    private int insetTop = 0, insetBottom = 0;
    private boolean pageReady = false;
    private Object backCallback; // API 33+: OnBackInvokedCallback

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        density = getResources().getDisplayMetrics().density;

        root = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(isNight() ? Color.parseColor("#121212") : Color.parseColor("#F6F4EF"));
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // sepet ve bütçe localStorage'da
        s.setAllowFileAccess(false);           // assets yine de açılır
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100);
        s.setSupportZoom(false);

        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("file".equals(u.getScheme())) return false;
                openExternal(u);                // dış bağlantılar tarayıcıda açılır
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                pushInsets();
            }
        });

        setupEdgeToEdge();
        setupBack();

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        if (web.getUrl() == null) web.loadUrl(START_URL);
    }

    private boolean isNight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    // Android 15+ uygulamaları kenardan kenara çizer: üst/alt sistem çubuklarının yüksekliğini
    // CSS değişkeni olarak sayfaya veriyoruz; klavye açıkken de alanı küçültüyoruz.
    private void setupEdgeToEdge() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        getWindow().setDecorFitsSystemWindows(false);
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
            if (!isNight()) light |= WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            c.setSystemBarsAppearance(light, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }
        root.setBackgroundColor(Color.parseColor("#FFC531"));
        root.setOnApplyWindowInsetsListener((View v, WindowInsets in) -> {
            android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            android.graphics.Insets ime = in.getInsets(WindowInsets.Type.ime());
            boolean imeOpen = ime.bottom > bars.bottom;
            v.setPadding(bars.left, 0, bars.right, imeOpen ? ime.bottom : 0);
            insetTop = bars.top;
            insetBottom = imeOpen ? 0 : bars.bottom;
            pushInsets();
            return WindowInsets.CONSUMED;
        });
    }

    private void pushInsets() {
        if (!pageReady || web == null) return;
        String js = "document.documentElement.style.setProperty('--sat','" + Math.round(insetTop / density) + "px');"
                + "document.documentElement.style.setProperty('--sab','" + Math.round(insetBottom / density) + "px');";
        web.evaluateJavascript(js, null);
    }

    // Geri tuşu: önce sayfa kendisi kapatacak bir şey var mı bakar (açık pencere, sekme, filtre)
    private void setupBack() {
        if (Build.VERSION.SDK_INT >= 33) {
            OnBackInvokedCallback cb = this::handleBack;
            backCallback = cb;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, cb);
        }
    }

    private void handleBack() {
        if (!pageReady) { finish(); return; }
        web.evaluateJavascript("(window.appBack && window.appBack()) ? 'yes' : 'no'", r -> {
            if (r == null || !r.contains("yes")) finish();
        });
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (Build.VERSION.SDK_INT >= 33) { super.onBackPressed(); return; }
        handleBack();
    }

    private void openExternal(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException ignored) { }
    }

    /** Sayfadan çağrılan yöntemler (window.Android.*) */
    final class Bridge {
        @JavascriptInterface
        public void share(String text) {
            main.post(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text);
                try {
                    startActivity(Intent.createChooser(send, getString(R.string.share_title)));
                } catch (ActivityNotFoundException ignored) { }
            });
        }

        @JavascriptInterface
        public void fetchData(String url) {
            io.execute(() -> {
                String body = null;
                boolean ok = false;
                try {
                    Uri u = Uri.parse(url);
                    String host = u.getHost() == null ? "" : u.getHost();
                    // Yalnızca kendi veri adresimize izin ver
                    if ("https".equals(u.getScheme()) && (host.endsWith(".github.io") || host.equals("raw.githubusercontent.com"))) {
                        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                        c.setConnectTimeout(12000);
                        c.setReadTimeout(20000);
                        c.setRequestProperty("Accept", "application/json");
                        if (c.getResponseCode() == 200) {
                            try (InputStream in = c.getInputStream()) {
                                ByteArrayOutputStream out = new ByteArrayOutputStream();
                                byte[] buf = new byte[16384];
                                int n;
                                long total = 0;
                                while ((n = in.read(buf)) > 0) {
                                    total += n;
                                    if (total > 8_000_000) throw new IllegalStateException("too large");
                                    out.write(buf, 0, n);
                                }
                                body = out.toString(StandardCharsets.UTF_8.name());
                                ok = true;
                            }
                        }
                        c.disconnect();
                    }
                } catch (Exception ignored) { }
                final String js = "window.onNativeData && window.onNativeData(" + JSONObject.quote(body == null ? "" : body) + "," + ok + ")";
                main.post(() -> { if (web != null) web.evaluateJavascript(js, null); });
            });
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) backCallback);
        }
        io.shutdownNow();
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
