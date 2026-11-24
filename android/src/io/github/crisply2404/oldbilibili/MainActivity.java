package io.github.crisply2404.oldbilibili;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Shows the old-bilibili website that is bundled in the app's assets. The page
 * never plays anything itself: tapping a video, an uploader or a search hands
 * the link to Android, which opens it in the Bilibili app if it is installed
 * and in the browser otherwise.
 */
public class MainActivity extends Activity {
    private static final String HOME = "file:///android_asset/site/index.html";
    private static final int BAR_COLOR = 0xff2f97dc;

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        // Remembers which videos the viewer has already been shown.
        settings.setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("file".equals(uri.getScheme())) return false;
                openOutside(uri);
                return true;
            }
        });
        web.setBackgroundColor(0xffffffff);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BAR_COLOR);
        root.addView(web);
        fitBetweenSystemBars(root);
        setContentView(root);
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    /** Opens a link in whichever app handles it: the Bilibili app, or a browser. */
    private void openOutside(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            // Nothing on the phone opens web links; stay on the page.
        }
    }

    /**
     * From Android 15 apps draw under the status and navigation bars. Keep the
     * page between them, and colour the bars the site's blue on every version.
     */
    @SuppressWarnings("deprecation")
    private void fitBetweenSystemBars(FrameLayout root) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            getWindow().setStatusBarColor(BAR_COLOR);
            getWindow().setNavigationBarColor(BAR_COLOR);
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    // Still called on every Android version this app targets; the newer back
    // callbacks would only add code.
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // Back steps through the year tabs the viewer opened before leaving.
        if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }
}
