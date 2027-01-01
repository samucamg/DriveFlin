package br.com.wtvplus;

import android.app.Activity;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebSettings;
import android.graphics.Color;

public class MainActivity extends Activity {
    private static final String SERVER_URL = "https://w.filmesbb.dpdns.org/web/";
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadsImagesAutomatically(true);
        settings.setSupportZoom(false);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        setContentView(web);
        if (state == null) web.loadUrl(SERVER_URL);
        else web.restoreState(state);
    }

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if (web != null && (event.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER ||
            event.getKeyCode() == KeyEvent.KEYCODE_ENTER ||
            event.getKeyCode() == KeyEvent.KEYCODE_DPAD_UP ||
            event.getKeyCode() == KeyEvent.KEYCODE_DPAD_DOWN ||
            event.getKeyCode() == KeyEvent.KEYCODE_DPAD_LEFT ||
            event.getKeyCode() == KeyEvent.KEYCODE_DPAD_RIGHT)) {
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
