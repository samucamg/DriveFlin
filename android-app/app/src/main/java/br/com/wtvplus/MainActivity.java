package br.com.wtvplus;

import android.app.Activity;
import android.app.DownloadManager;
import android.app.UiModeManager;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String SERVER_URL = "https://w.filmesbb.dpdns.org/web/";
    private WebView web;
    private View splash;
    private boolean tvMode;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        UiModeManager ui = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        tvMode = ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(7, 8, 13));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(7, 8, 13));
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadsImagesAutomatically(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);

        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                if (tvMode) installTvExperience(view);
                if (splash != null) {
                    View old = splash;
                    splash = null;
                    old.animate().alpha(0f).setDuration(450)
                        .withEndAction(() -> root.removeView(old)).start();
                }
                view.requestFocus();
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.setDownloadListener((url, userAgent, disposition, mimeType, length) -> {
            try {
                String name = url.contains("WTV_PLUS_TV.apk")
                    ? "WTV_PLUS_TV.apk" : "WTV_PLUS_CELULAR.apk";
                DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                request.setTitle(name);
                request.setDescription("Baixando aplicativo WTV+");
                request.setMimeType("application/vnd.android.package-archive");
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                request.setAllowedOverMetered(true);
                request.setAllowedOverRoaming(true);
                DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                manager.enqueue(request);
                Toast.makeText(this, "Download iniciado. Acompanhe nas notificações.", Toast.LENGTH_LONG).show();
            } catch (Exception ex) {
                Toast.makeText(this, "Falha no download: " + ex.getMessage(), Toast.LENGTH_LONG).show();
            }
        });

        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout intro = new LinearLayout(this);
        intro.setOrientation(LinearLayout.VERTICAL);
        intro.setGravity(Gravity.CENTER);
        intro.setPadding(32, 32, 32, 32);
        intro.setBackgroundColor(Color.rgb(6, 6, 6));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.wtv_logo);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        intro.addView(logo, new LinearLayout.LayoutParams(240, 240));
        TextView brand = new TextView(this);
        brand.setText("WTV+");
        brand.setTextColor(Color.rgb(239, 195, 83));
        brand.setTextSize(30);
        brand.setGravity(Gravity.CENTER);
        brand.setLetterSpacing(.18f);
        brand.setTypeface(android.graphics.Typeface.DEFAULT, android.graphics.Typeface.BOLD);
        LinearLayout.LayoutParams brandParams = new LinearLayout.LayoutParams(-2, -2);
        brandParams.topMargin = 18;
        intro.addView(brand, brandParams);
        TextView sub = new TextView(this);
        sub.setText("CINEMA  •  SÉRIES  •  ENTRETENIMENTO");
        sub.setTextColor(Color.rgb(180, 160, 116));
        sub.setTextSize(11);
        sub.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subParams = new LinearLayout.LayoutParams(-2, -2);
        subParams.topMargin = 8;
        intro.addView(sub, subParams);
        ProgressBar progress = new ProgressBar(this);
        progress.setIndeterminate(true);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(54, 54);
        progressParams.topMargin = 34;
        intro.addView(progress, progressParams);
        TextView loading = new TextView(this);
        loading.setText("Preparando sua experiência…");
        loading.setTextColor(Color.LTGRAY);
        loading.setTextSize(13);
        loading.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams loadingParams = new LinearLayout.LayoutParams(-2, -2);
        loadingParams.topMargin = 12;
        intro.addView(loading, loadingParams);
        splash = intro;
        root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        web.loadUrl(SERVER_URL);
    }

    private void installTvExperience(WebView view) {
        String script = "(function(){"
            + "if(document.getElementById('wtv-tv-style'))return;"
            + "var s=document.createElement('style');s.id='wtv-tv-style';"
            + "s.textContent='html{font-size:112%;scroll-behavior:smooth}body{background:#080a10!important;color:#fff!important}'"
            + "+'a,button,[role=button],input,select,textarea,.card,.cardBox,.emby-button{outline-offset:5px}'"
            + "+'a:focus,button:focus,[role=button]:focus,.card:focus,.cardBox:focus,.emby-button:focus,input:focus,select:focus{outline:3px solid #e50924!important;box-shadow:0 0 0 5px #e5092440,0 12px 32px #000b!important;transform:scale(1.045);z-index:20;position:relative}'"
            + "+'.itemsContainer{scroll-padding:50px}.cardScalable:focus{transform:scale(1.07)}'"
            + "+'button,a,[role=button],.card,.cardBox{min-height:42px}::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-thumb{background:#e50924;border-radius:8px}'"
            + "+'@media(prefers-reduced-motion:reduce){*,*:before,*:after{scroll-behavior:auto!important;transition:none!important}}';"
            + "document.head.appendChild(s);"
            + "function prep(){document.querySelectorAll('a,button,[role=button],input,select,textarea,.card,.cardBox').forEach(function(el){if(!el.hasAttribute('tabindex')&&getComputedStyle(el).display!=='none')el.setAttribute('tabindex','0')})}"
            + "prep();new MutationObserver(prep).observe(document.body,{childList:true,subtree:true});"
            + "})();";
        view.evaluateJavascript(script, null);
    }

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if (web != null && (event.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER
            || event.getKeyCode() == KeyEvent.KEYCODE_ENTER
            || event.getKeyCode() == KeyEvent.KEYCODE_DPAD_UP
            || event.getKeyCode() == KeyEvent.KEYCODE_DPAD_DOWN
            || event.getKeyCode() == KeyEvent.KEYCODE_DPAD_LEFT
            || event.getKeyCode() == KeyEvent.KEYCODE_DPAD_RIGHT
            || event.getKeyCode() == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
            || event.getKeyCode() == KeyEvent.KEYCODE_MEDIA_PLAY
            || event.getKeyCode() == KeyEvent.KEYCODE_MEDIA_PAUSE)) {
            return web.dispatchKeyEvent(event) || super.dispatchKeyEvent(event);
        }
        return super.dispatchKeyEvent(event);
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
