package app.mirokogram;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;

public final class MainActivity extends ComponentActivity {
    static final String OPEN_CHAT = "app.mirokogram.OPEN_CHAT";
    static final String SHORTCUT = "app.mirokogram.SHORTCUT";
    static final String CHAT_ID = "chatId";
    static final String MESSAGE_ID = "messageId";
    static final String THREAD_ID = "threadId";
    static final String IS_ANSWER = "isAnswer";

    private static final long MAX_SPLASH_TIME = 4000;
    private static final int MAX_FILES = 100;
    private static final int BUTTON_NAVIGATION_HEIGHT = 40;

    private WebHost host;
    private FrameLayout root;
    private WebView page;
    private View fullScreenView;
    private WebChromeClient.CustomViewCallback fullScreenCallback;
    private boolean isSplashShown = true;
    private boolean isKeyboardOverlay;

    private ValueCallback<Uri[]> filesCallback;
    private Uri cameraUri;
    private Consumer<Boolean> permissionsCallback;

    private final ActivityResultLauncher<String[]> permissionsLauncher = registerForActivityResult(
        new ActivityResultContracts.RequestMultiplePermissions(), (results) -> {
            Consumer<Boolean> callback = permissionsCallback;
            permissionsCallback = null;
            if (callback != null) callback.accept(!results.containsValue(false));
        });
    private final ActivityResultLauncher<Intent> filesLauncher = registerForActivityResult(
        new ActivityResultContracts.StartActivityForResult(), this::handleFiles);
    private final ActivityResultLauncher<PickVisualMediaRequest> mediaLauncher = registerForActivityResult(
        new ActivityResultContracts.PickVisualMedia(), (uri) -> finishFiles(uri == null ? null : List.of(uri)));
    private final ActivityResultLauncher<PickVisualMediaRequest> manyMediaLauncher = registerForActivityResult(
        new ActivityResultContracts.PickMultipleVisualMedia(MAX_FILES), this::finishFiles);

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) getWindow().setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        askHighestFrameRate();

        if (!WebHost.getIsSupported(this)) {
            showOldBrowser();
            return;
        }

        root = new FrameLayout(this);
        setContentView(root);
        applyTheme(WebHost.getBackground(this), Prefs.get(this).getBoolean(Prefs.IS_DARK, getIsNight()));
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            applyInsets(insets);
            return WindowInsetsCompat.CONSUMED;
        });

        WebHost existing = WebHost.peek();
        host = WebHost.get(this);
        showPage(host.attach(this));
        if (existing != null) isSplashShown = false;
        // Holds the first frame, so that the screen of the start goes right into the chats
        page.getViewTreeObserver().addOnPreDrawListener(() -> !isSplashShown);
        new Handler(Looper.getMainLooper()).postDelayed(this::hideSplash, MAX_SPLASH_TIME);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (fullScreenView != null) hideFullScreen();
                else if (page.canGoBack()) page.goBack();
                else moveTaskToBack(true);
            }
        });
        boolean isFromRecents = (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (state == null && !isFromRecents) handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (host == null) return;
        host.setIsForeground(true);
        LinkService.refresh(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (host == null) return;
        // The kind of navigation may have been changed in the settings meanwhile
        root.requestApplyInsets();
        Updates.get(this).resume();
    }

    @Override
    public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        if (host != null) root.requestApplyInsets();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (host != null) host.setIsForeground(false);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (filesCallback != null) filesCallback.onReceiveValue(null);
        if (host != null) host.detach(this);
    }

    void showPage(WebView newPage) {
        page = newPage;
        root.addView(page, 0);
        page.requestFocus();
    }

    void hideSplash() {
        if (!isSplashShown) return;
        isSplashShown = false;
        root.invalidate();
    }

    void applyTheme(int color, boolean isDark) {
        root.setBackgroundColor(color);
        getWindow().setBackgroundDrawable(new ColorDrawable(color));
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), root);
        bars.setAppearanceLightStatusBars(!isDark);
        bars.setAppearanceLightNavigationBars(!isDark);
    }

    void setIsKeyboardOverlay(boolean isOverlay) {
        if (isKeyboardOverlay == isOverlay) return;
        isKeyboardOverlay = isOverlay;
        root.requestApplyInsets();
    }

    void setIsScreenKept(boolean isKept) {
        if (isKept) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    void askPermissions(String[] permissions, Consumer<Boolean> callback) {
        boolean isGranted = Arrays.stream(permissions).allMatch((permission) ->
            ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED);
        if (isGranted || permissionsCallback != null) {
            callback.accept(isGranted);
            return;
        }
        permissionsCallback = callback;
        permissionsLauncher.launch(permissions);
    }

    void askNotifications(Consumer<Boolean> callback) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            askPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, callback);
        } else {
            callback.accept(true);
        }
    }

    @SuppressLint("BatteryLife")
    void askBattery() {
        open(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())),
            new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
    }

    void askInstallPermission() {
        open(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())),
            new Intent(Settings.ACTION_SECURITY_SETTINGS));
    }

    void answerPermissionRequest(PermissionRequest request) {
        List<String> resources = new ArrayList<>();
        List<String> permissions = new ArrayList<>();
        for (String resource : request.getResources()) {
            if (resource.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                permissions.add(Manifest.permission.RECORD_AUDIO);
            } else if (resource.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                permissions.add(Manifest.permission.CAMERA);
            } else {
                continue;
            }
            resources.add(resource);
        }
        if (resources.isEmpty()) {
            request.deny();
            return;
        }
        String what = permissions.size() > 1 ? "камеру и микрофон"
            : permissions.contains(Manifest.permission.CAMERA) ? "камеру" : "микрофон";
        askForSite(request.getOrigin(), what, (isAllowed) -> {
            if (!isAllowed) {
                request.deny();
                return;
            }
            askPermissions(permissions.toArray(new String[0]), (isGranted) -> {
                if (isGranted) request.grant(resources.toArray(new String[0]));
                else request.deny();
            });
        });
    }

    void answerLocationRequest(String origin, GeolocationPermissions.Callback callback) {
        askForSite(Uri.parse(origin), "место, где ты находишься", (isAllowed) -> {
            if (!isAllowed) {
                callback.invoke(origin, false, false);
                return;
            }
            askPermissions(new String[] {
                Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION,
            }, (isGranted) -> callback.invoke(origin, ContextCompat.checkSelfPermission(this,
                Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED, false));
        });
    }

    void chooseFiles(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (filesCallback != null) filesCallback.onReceiveValue(null);
        filesCallback = callback;
        List<String> types = readTypes(params.getAcceptTypes());
        boolean hasImages = types.stream().anyMatch((type) -> type.startsWith("image/"));
        boolean hasVideos = types.stream().anyMatch((type) -> type.startsWith("video/"));
        boolean isMediaOnly = !types.isEmpty()
            && types.stream().allMatch((type) -> type.startsWith("image/") || type.startsWith("video/"));
        boolean isMany = params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;

        if (params.isCaptureEnabled() && isMediaOnly) {
            askPermissions(new String[] {Manifest.permission.CAMERA}, (isGranted) -> {
                if (isGranted) openCamera(hasVideos && !hasImages);
                else finishFiles(null);
            });
            return;
        }
        try {
            if (isMediaOnly) {
                PickVisualMediaRequest request = new PickVisualMediaRequest.Builder().setMediaType(
                    !hasVideos ? ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE
                        : !hasImages ? ActivityResultContracts.PickVisualMedia.VideoOnly.INSTANCE
                            : ActivityResultContracts.PickVisualMedia.ImageAndVideo.INSTANCE).build();
                (isMany ? manyMediaLauncher : mediaLauncher).launch(request);
                return;
            }
            filesLauncher.launch(new Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(types.size() == 1 ? types.get(0) : "*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, types.isEmpty() ? null : types.toArray(new String[0]))
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, isMany));
        } catch (ActivityNotFoundException e) {
            finishFiles(null);
        }
    }

    void showFullScreen(View view, WebChromeClient.CustomViewCallback callback) {
        hideFullScreen();
        fullScreenView = view;
        fullScreenCallback = callback;
        view.setBackgroundColor(Color.BLACK);
        root.addView(view, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), root);
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }

    void hideFullScreen() {
        if (fullScreenView == null) return;
        root.removeView(fullScreenView);
        fullScreenView = null;
        WindowCompat.getInsetsController(getWindow(), root).show(WindowInsetsCompat.Type.systemBars());
        fullScreenCallback.onCustomViewHidden();
    }

    private void handleIntent(Intent intent) {
        if (host == null || intent == null) return;
        try {
            JSONObject event = readIntent(intent);
            if (event != null) host.emitLater(event);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    private JSONObject readIntent(Intent intent) throws JSONException {
        String action = String.valueOf(intent.getAction());
        if (action.equals(Intent.ACTION_VIEW) && intent.getData() != null) {
            return new JSONObject().put("t", "link").put("url", intent.getData().toString());
        }
        if (action.equals(Intent.ACTION_SEND) || action.equals(Intent.ACTION_SEND_MULTIPLE)) return readShare(intent);
        if (action.equals(SHORTCUT)) {
            return new JSONObject().put("t", "shortcut").put("name", intent.getStringExtra("name"));
        }
        if (intent.getBooleanExtra(IS_ANSWER, false)) {
            Notifier.closeCall(this);
            return new JSONObject().put("t", "answerCall");
        }
        if (intent.hasExtra(CHAT_ID)) {
            String chatId = intent.getStringExtra(CHAT_ID);
            Notifier.closeMessages(this, chatId, Long.MAX_VALUE);
            return new JSONObject().put("t", "openChat").put("chatId", chatId)
                .put("messageId", intent.getLongExtra(MESSAGE_ID, 0))
                .put("threadId", intent.getStringExtra(THREAD_ID));
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private JSONObject readShare(Intent intent) throws JSONException {
        List<Uri> uris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
        if (uris == null) {
            Uri uri = Intent.ACTION_SEND.equals(intent.getAction())
                ? intent.getParcelableExtra(Intent.EXTRA_STREAM) : null;
            uris = uri == null ? List.of() : List.of(uri);
        }
        JSONArray files = new JSONArray();
        for (Uri uri : uris) {
            JSONObject file = SharedFiles.add(this, uri);
            if (file != null) files.put(file);
        }
        return new JSONObject().put("t", "share")
            .put("text", intent.getStringExtra(Intent.EXTRA_TEXT))
            .put("title", intent.getStringExtra(Intent.EXTRA_SUBJECT))
            .put("chatId", intent.getStringExtra(ShortcutManagerCompat.EXTRA_SHORTCUT_ID))
            .put("files", files);
    }

    private void applyInsets(WindowInsetsCompat insets) {
        Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars()
            | WindowInsetsCompat.Type.displayCutout());
        boolean isKeyboardShown = insets.isVisible(WindowInsetsCompat.Type.ime());
        int keyboard = isKeyboardShown ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
        root.setPadding(0, 0, 0, isKeyboardOverlay ? 0 : keyboard);
        float density = getResources().getDisplayMetrics().density;
        try {
            host.setInsets(new JSONObject()
                .put("top", Math.round(bars.top / density))
                .put("right", Math.round(bars.right / density))
                .put("bottom", Math.round(bars.bottom / density))
                .put("left", Math.round(bars.left / density))
                .put("overlay", isKeyboardOverlay ? Math.round(keyboard / density) : 0)
                .put("hasKeyboard", isKeyboardShown)
                .put("hasButtons", bars.bottom / density >= BUTTON_NAVIGATION_HEIGHT));
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    // Some phones give 120 frames per second only to those who ask
    @SuppressWarnings("deprecation")
    private void askHighestFrameRate() {
        Display display = getWindowManager().getDefaultDisplay();
        Display.Mode current = display.getMode();
        float best = 0;
        for (Display.Mode mode : display.getSupportedModes()) {
            if (mode.getPhysicalWidth() == current.getPhysicalWidth()) best = Math.max(best, mode.getRefreshRate());
        }
        WindowManager.LayoutParams params = getWindow().getAttributes();
        params.preferredRefreshRate = best;
        getWindow().setAttributes(params);
    }

    // Mini apps are pages of strangers, so the user decides about each
    private void askForSite(Uri origin, String what, Consumer<Boolean> callback) {
        if (WebFiles.HOST.equals(origin.getHost())) {
            callback.accept(true);
            return;
        }
        new AlertDialog.Builder(this)
            .setMessage(origin.getHost() + " просит " + what)
            .setPositiveButton("Разрешить", (dialog, button) -> callback.accept(true))
            .setNegativeButton("Нет", (dialog, button) -> callback.accept(false))
            .setOnCancelListener((dialog) -> callback.accept(false))
            .show();
    }

    private void openCamera(boolean isVideo) {
        File directory = new File(getCacheDir(), "camera");
        directory.mkdirs();
        File file = new File(directory, System.currentTimeMillis() + (isVideo ? ".mp4" : ".jpg"));
        cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".files", file);
        try {
            filesLauncher.launch(new Intent(isVideo ? MediaStore.ACTION_VIDEO_CAPTURE
                : MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (ActivityNotFoundException e) {
            cameraUri = null;
            finishFiles(null);
        }
    }

    private void handleFiles(ActivityResult result) {
        Uri photo = cameraUri;
        cameraUri = null;
        Intent data = result.getData();
        if (result.getResultCode() != RESULT_OK) {
            finishFiles(null);
        } else if (photo != null) {
            finishFiles(List.of(photo));
        } else if (data != null && data.getClipData() != null) {
            List<Uri> uris = new ArrayList<>();
            for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                uris.add(data.getClipData().getItemAt(i).getUri());
            }
            finishFiles(uris);
        } else {
            finishFiles(data == null || data.getData() == null ? null : List.of(data.getData()));
        }
    }

    private void finishFiles(List<Uri> uris) {
        ValueCallback<Uri[]> callback = filesCallback;
        filesCallback = null;
        if (callback != null) callback.onReceiveValue(uris == null || uris.isEmpty() ? null : uris.toArray(new Uri[0]));
    }

    private static List<String> readTypes(String[] accept) {
        List<String> types = new ArrayList<>();
        for (String item : accept) {
            for (String part : item.split(",")) {
                String type = part.trim().toLowerCase();
                if (type.isEmpty()) continue;
                if (type.startsWith(".")) type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(type.substring(1));
                // Files of an unknown kind would not be shown at all
                if (type == null) return List.of();
                types.add(type);
            }
        }
        return types;
    }

    private boolean getIsNight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
    }

    private void open(Intent intent, Intent fallback) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            startActivity(fallback);
        }
    }

    private void showOldBrowser() {
        int padding = Math.round(32 * getResources().getDisplayMetrics().density);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER);
        column.setPadding(padding, padding, padding, padding);
        TextView text = new TextView(this);
        text.setTextSize(18);
        text.setGravity(Gravity.CENTER);
        text.setText("Mirokogram работает на «Android System WebView», а здесь он слишком старый. Обнови его в Google "
            + "Play и открой приложение ещё раз.");
        Button button = new Button(this);
        button.setText("Обновить");
        button.setOnClickListener((view) -> open(
            new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.webview")),
            new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview"))));
        column.addView(text);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = padding;
        column.addView(button, params);
        setContentView(column);
    }
}
