package io.github.crisply2404.oldbilibili;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Shows the old-bilibili website that is bundled in the app's assets. Videos
 * play on the site's own play page, in Bilibili's official player for other
 * sites; the app lets that player play by itself (for 连播), go full screen,
 * and use a Bilibili login made in the app, which gets it 720P. That login is
 * made on Bilibili's own sign-in page and stays in the app's cookies.
 *
 * Every other link (an uploader, a search, 去 B 站看) goes to Android, which
 * opens it in the Bilibili app if it is installed and in the browser
 * otherwise.
 */
public class MainActivity extends Activity {
    private static final String HOME = "file:///android_asset/site/index.html";
    private static final int BAR_COLOR = 0xff2f97dc;
    private static final String LOGIN_HOST = "passport.bilibili.com";

    private WebView web;
    private WebChromeClient chrome;
    private FrameLayout root;
    /** The player's full-screen view, while it is showing. */
    private View fullScreen;
    private WebChromeClient.CustomViewCallback leaveFullScreen;
    /** On Bilibili's sign-in pages: the next page elsewhere means signing in is over. */
    private boolean signingIn;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // A copy built with --debuggable lets DevTools look into the page.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        // Remembers which videos the viewer has already been shown.
        settings.setDomStorageEnabled(true);
        // 连播 starts the next video without a tap.
        settings.setMediaPlaybackRequiresUserGesture(false);
        // Tells the site it is in the app, which shows 登录 B 站 on the play page.
        settings.setUserAgentString(settings.getUserAgentString() + " OldBilibiliApp/1");
        // The player sits in a frame from player.bilibili.com inside the
        // app's own page; it sees the Bilibili login only with these.
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // The player's own frame goes where it likes.
                if (!request.isForMainFrame()) return false;
                Uri uri = request.getUrl();
                if ("file".equals(uri.getScheme())) return false;
                if (LOGIN_HOST.equals(uri.getHost())) {
                    signingIn = true;
                    return false;
                }
                if (signingIn) {
                    // Signed in (or gave up): back to the site, with the login kept.
                    signingIn = false;
                    CookieManager.getInstance().flush();
                    view.loadUrl(HOME);
                    return true;
                }
                openOutside(uri);
                return true;
            }
        });
        chrome = new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullScreen != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullScreen = view;
                leaveFullScreen = callback;
                root.addView(view, new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                if (fullScreen == null) return;
                root.removeView(fullScreen);
                fullScreen = null;
                web.setVisibility(View.VISIBLE);
                leaveFullScreen.onCustomViewHidden();
                leaveFullScreen = null;
            }
        };
        web.setWebChromeClient(chrome);
        web.setBackgroundColor(0xffffffff);
        root = new FrameLayout(this);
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
        // Back leaves full screen first, then steps back through the pages
        // the viewer opened: a video's play page, the year tabs before it.
        if (fullScreen != null) {
            chrome.onHideCustomView();
        } else if (web.canGoBack()) {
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
