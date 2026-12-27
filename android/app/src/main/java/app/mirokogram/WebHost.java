package app.mirokogram;

import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.MutableContextWrapper;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Message;
import android.os.PowerManager;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.ContextCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * The page outlives the screen: it keeps receiving messages and playing music while the app is closed, and comes back
 * at once when the app is opened again. Belongs to the main thread.
 */
final class WebHost {
    /** The first one with everything that the styles of the page need */
    static final int MIN_BROWSER_VERSION = 111;

    private static final String TAG = "WebHost";
    private static final Set<String> OWN_ORIGIN = Set.of(WebFiles.ORIGIN);
    private static final Set<String> FRAME_SCHEMES = Set.of("https", "http", "about", "blob", "data", "javascript");
    private static final Set<String> TELEGRAM_HOSTS = Set.of("t.me", "telegram.me", "telegram.dog");
    // A page that starts while nobody sees it gets no frames, and nothing would be drawn or loaded without them
    private static final String START_SCRIPT = "window.mgApp=%s;"
        + "if(document.hidden){const draw=window.requestAnimationFrame.bind(window);"
        + "window.requestAnimationFrame=(f)=>document.hidden&&!window.mgApp.isStarted"
        + "?setTimeout(()=>f(performance.now()),30):draw(f)}";

    private static WebHost instance;

    private final Context context;
    private final MutableContextWrapper wrapper;
    private final List<String> waiting = new ArrayList<>();
    private WebView webView;
    private ScriptHandler startScript;
    private JavaScriptReplyProxy page;
    private MainActivity activity;
    private JSONObject insets = new JSONObject();
    private boolean isForeground;

    static WebHost get(Context context) {
        if (instance == null) instance = new WebHost(context.getApplicationContext());
        return instance;
    }

    static WebHost peek() {
        return instance;
    }

    static boolean getIsSupported(Context context) {
        PackageInfo browser = WebViewCompat.getCurrentWebViewPackage(context);
        return browser != null && getBrowserVersion(browser) >= MIN_BROWSER_VERSION
            && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
            && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
    }

    private static int getBrowserVersion(PackageInfo browser) {
        try {
            return Integer.parseInt(browser.versionName.split("\\.")[0]);
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private WebHost(Context context) {
        this.context = context;
        wrapper = new MutableContextWrapper(context);
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        // The service worker asks for files apart from the page
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return WebFiles.get(context).respond(request);
            }
        });
        ContextCompat.registerReceiver(context, new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                emit("power", "isPowerSaving", context.getSystemService(PowerManager.class).isPowerSaveMode());
            }
        }, new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED), ContextCompat.RECEIVER_EXPORTED);
        create();
    }

    MainActivity getActivity() {
        return activity;
    }

    boolean getIsForeground() {
        return isForeground;
    }

    WebView attach(MainActivity newActivity) {
        activity = newActivity;
        wrapper.setBaseContext(newActivity);
        if (webView.getParent() instanceof ViewGroup parent) parent.removeView(webView);
        webView.setVisibility(View.VISIBLE);
        return webView;
    }

    void detach(MainActivity oldActivity) {
        if (activity != oldActivity) return;
        activity = null;
        if (webView.getParent() instanceof ViewGroup parent) parent.removeView(webView);
        // Without a window the browser takes a view for a visible one
        webView.setVisibility(View.GONE);
        wrapper.setBaseContext(context);
    }

    void setIsForeground(boolean value) {
        isForeground = value;
        updateStartScript();
        emit("foreground", "isForeground", value);
    }

    void setInsets(JSONObject value) {
        insets = value;
        updateStartScript();
        emit("insets", "insets", value);
    }

    void connect(JavaScriptReplyProxy newPage) {
        page = newPage;
        emit("info", "info", buildInfo());
        waiting.forEach(page::postMessage);
        waiting.clear();
    }

    /** Tells the page about something that makes sense only now */
    void emit(String type, String key, Object value) {
        try {
            emit(new JSONObject().put("t", type).put(key, value));
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    void emit(JSONObject event) {
        if (page != null) page.postMessage(event.toString());
    }

    /** The event waits for the page to load */
    void emitLater(JSONObject event) {
        if (page != null) emit(event);
        else waiting.add(event.toString());
    }

    void reload() {
        page = null;
        updateStartScript();
        webView.loadUrl(WebFiles.ORIGIN + "/");
    }

    void setBackground(int color) {
        webView.setBackgroundColor(color);
    }

    void openOutside(Uri url) {
        String scheme = String.valueOf(url.getScheme());
        if (scheme.equals("tg") || (scheme.startsWith("http") && TELEGRAM_HOSTS.contains(url.getHost()))) {
            emit("link", "url", url.toString());
            return;
        }
        try {
            Intent intent;
            if (scheme.equals("intent")) {
                intent = Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME);
                // A site may name only what any site could open
                intent.setComponent(null);
                intent.setSelector(null);
                intent.setFlags(0);
            } else {
                intent = new Intent(Intent.ACTION_VIEW, url);
            }
            intent.addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException | URISyntaxException e) {
            Toast.makeText(context, "Нечем открыть эту ссылку", Toast.LENGTH_SHORT).show();
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void create() {
        webView = new WebView(wrapper);
        webView.setVisibility(activity == null ? View.GONE : View.VISIBLE);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setBackgroundColor(getBackground(context));
        // The system would kill the page first as soon as the app is closed
        webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100);
        settings.setUserAgentString(settings.getUserAgentString() + " Mirokogram/" + BuildConfig.VERSION_NAME);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false);
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new PageClient());
        webView.setWebChromeClient(new ScreenClient());
        webView.setDownloadListener((url, userAgent, disposition, type, length) -> openOutside(Uri.parse(url)));
        WebViewCompat.addWebMessageListener(webView, "mgBridge", OWN_ORIGIN, new Bridge(context, this));
        updateStartScript();
        webView.loadUrl(WebFiles.ORIGIN + "/");
    }

    static int getBackground(Context context) {
        return Prefs.get(context).getInt(Prefs.BACKGROUND, context.getColor(R.color.background));
    }

    private void updateStartScript() {
        if (startScript != null) startScript.remove();
        startScript = WebViewCompat.addDocumentStartJavaScript(
            webView, String.format(START_SCRIPT, buildInfo()), OWN_ORIGIN);
    }

    private JSONObject buildInfo() {
        SharedPreferences prefs = Prefs.get(context);
        ActivityManager manager = context.getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        manager.getMemoryInfo(memory);
        try {
            JSONObject info = new JSONObject()
                .put("version", BuildConfig.VERSION_NAME)
                .put("versionCode", BuildConfig.VERSION_CODE)
                .put("sdk", Build.VERSION.SDK_INT)
                .put("android", Build.VERSION.RELEASE)
                .put("model", getModel())
                .put("memory", memory.totalMem / (1024 * 1024))
                .put("isLowMemory", manager.isLowRamDevice())
                .put("isPowerSaving", context.getSystemService(PowerManager.class).isPowerSaveMode())
                .put("isLinkOn", prefs.getBoolean(Prefs.IS_LINK_ON, true))
                .put("isForeground", isForeground)
                .put("canSendBuffers",
                    WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER))
                .put("insets", insets);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                info.put("accent", toHex(context.getColor(android.R.color.system_accent1_400)));
            }
            return info;
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String getModel() {
        String brand = Build.MANUFACTURER;
        String model = Build.MODEL;
        if (model.toLowerCase().startsWith(brand.toLowerCase())) return model;
        return Character.toUpperCase(brand.charAt(0)) + brand.substring(1) + " " + model;
    }

    static String toHex(int color) {
        return String.format("#%06x", color & 0xffffff);
    }

    private final class PageClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return WebFiles.get(context).respond(request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (request.isForMainFrame() ? WebFiles.HOST.equals(url.getHost())
                : FRAME_SCHEMES.contains(url.getScheme())) return false;
            // A mini app may not throw the user out of the app by itself
            if (request.isForMainFrame() || request.hasGesture()) openOutside(url);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap icon) {
            page = null;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            Log.w(TAG, "The page is gone, crashed: " + detail.didCrash());
            page = null;
            startScript = null;
            ViewGroup parent = (ViewGroup) view.getParent();
            if (parent != null) parent.removeView(view);
            view.destroy();
            create();
            if (activity != null) activity.showPage(webView);
            return true;
        }
    }

    private final class ScreenClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (activity == null) return false;
            activity.chooseFiles(callback, params);
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            if (activity == null) request.deny();
            else activity.answerPermissionRequest(request);
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (activity == null) callback.invoke(origin, false, false);
            else activity.answerLocationRequest(origin, callback);
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (activity == null) callback.onCustomViewHidden();
            else activity.showFullScreen(view, callback);
        }

        @Override
        public void onHideCustomView() {
            if (activity != null) activity.hideFullScreen();
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message result) {
            // The address of a new window becomes known only to the view given for it
            WebView probe = new WebView(context);
            probe.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    openOutside(request.getUrl());
                    view.post(view::destroy);
                    return true;
                }
            });
            ((WebView.WebViewTransport) result.obj).setWebView(probe);
            result.sendToTarget();
            return true;
        }

        @Override
        public Bitmap getDefaultVideoPoster() {
            // A gray sign of the system stands in otherwise
            return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage message) {
            if (BuildConfig.DEBUG) {
                Log.d("Page", message.message() + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
            }
            return true;
        }
    }
}
