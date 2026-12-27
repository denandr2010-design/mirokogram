package app.mirokogram;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.net.ConnectivityManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * There are two kinds of updates. The web part changes often: only its new files are loaded, and they work after a
 * reload of the page or from the next start. A new package comes seldom and goes through the installer of the system.
 */
final class Updates {
    private static final String TAG = "Updates";
    private static final String PACKAGE_INFO = "android.json";
    private static final long FIRST_CHECK_DELAY = 8_000;
    private static final long CHECK_INTERVAL = 4 * 60 * 60 * 1000L;
    /** So much may be loaded over a mobile network without asking */
    private static final long MAX_METERED_SIZE = 12 * 1024 * 1024;

    private static Updates instance;

    private final Context context;
    private final Handler mainThread = new Handler(Looper.getMainLooper());
    private final ExecutorService thread = Executors.newSingleThreadExecutor();
    private boolean isStarted;
    private boolean isWaitingForPermission;
    // The rest belongs to the thread above
    private String status = "idle";
    private String kind;
    private long size;
    private double progress;
    private JSONObject packageInfo;
    private long progressSentAt;
    private int announcedVersion;

    static Updates get(Context context) {
        if (instance == null) instance = new Updates(context.getApplicationContext());
        return instance;
    }

    private Updates(Context context) {
        this.context = context;
    }

    void start() {
        if (isStarted) return;
        isStarted = true;
        mainThread.postDelayed(this::checkRegularly, FIRST_CHECK_DELAY);
    }

    void check(boolean isManual) {
        thread.execute(() -> {
            if (status.equals("ready") && !isManual) {
                send();
                return;
            }
            setStatus("checking");
            try {
                boolean isWebReady = checkWeb(isManual);
                boolean isPackageFound = checkPackage();
                if (isPackageFound) return;
                if (isWebReady) {
                    kind = "web";
                    setStatus("ready");
                } else {
                    setStatus(kind != null ? "offered" : "latest");
                }
            } catch (IOException | JSONException | RuntimeException e) {
                Log.w(TAG, "Can't check", e);
                setStatus("failed");
            }
        });
    }

    /** The user has asked for the update that has been found */
    void apply() {
        thread.execute(() -> {
            try {
                if ("package".equals(kind)) {
                    File file = getPackageFile();
                    if (!file.exists()) loadPackage(true);
                    mainThread.post(this::install);
                    return;
                }
                if (!WebFiles.get(context).getHasNext()) checkWeb(true);
                kind = null;
                mainThread.post(() -> {
                    if (WebFiles.get(context).applyNext()) WebHost.get(context).reload();
                });
                setStatus("latest");
            } catch (IOException | JSONException | RuntimeException e) {
                Log.w(TAG, "Can't load", e);
                Notifier.closeUpdate(context);
                setStatus("failed");
            }
        });
    }

    /** Comes back from the screen where the user lets the app install packages */
    void resume() {
        if (isWaitingForPermission && context.getPackageManager().canRequestPackageInstalls()) install();
        isWaitingForPermission = false;
    }

    void fail(String message) {
        thread.execute(() -> {
            Log.w(TAG, "The installer says: " + message);
            setStatus("ready");
        });
        WebHost host = WebHost.peek();
        if (host != null) host.emit("installFailed", "message", message);
    }

    private void checkRegularly() {
        check(false);
        mainThread.postDelayed(this::checkRegularly, CHECK_INTERVAL);
    }

    private boolean checkWeb(boolean isManual) throws IOException, JSONException {
        WebFiles files = WebFiles.get(context);
        FileList list = new FileList(Http.loadText(FileList.NAME));
        FileList current = files.getCurrent();
        kind = null;
        if (list.time <= current.time || list.build.equals(current.build)
            || list.build.equals(Prefs.get(context).getString(Prefs.FAILED_BUILD, null))) return false;

        Map<String, FileList.Entry> missing = new HashMap<>();
        Map<String, String> paths = new HashMap<>();
        list.files.forEach((path, entry) -> {
            if (files.getHasContent(entry)) return;
            missing.put(entry.hash(), entry);
            paths.put(entry.hash(), path);
        });
        size = missing.values().stream().mapToLong(FileList.Entry::size).sum();
        if (!isManual && size > MAX_METERED_SIZE && getIsMetered()) {
            kind = "web";
            return false;
        }

        setStatus("loading");
        long loaded = 0;
        for (FileList.Entry entry : missing.values()) {
            long before = loaded;
            loadFile(paths.get(entry.hash()), files.getBlob(entry.hash()), entry.hash(),
                (count) -> setProgress(before + count));
            loaded += entry.size();
        }
        files.saveNext(list);
        return true;
    }

    private boolean checkPackage() throws IOException, JSONException {
        JSONObject info = new JSONObject(Http.loadText(PACKAGE_INFO));
        int version = info.getInt("versionCode");
        if (version <= BuildConfig.VERSION_CODE || info.optInt("minSdk") > Build.VERSION.SDK_INT) {
            cleanPackages(null);
            return false;
        }
        packageInfo = info;
        kind = "package";
        size = info.getLong("size");
        cleanPackages(getPackageFile());
        if (!getPackageFile().exists() && !getIsMetered()) loadPackage(false);
        setStatus(getPackageFile().exists() ? "ready" : "offered");

        WebHost host = WebHost.peek();
        if (announcedVersion != version && (host == null || !host.getIsForeground())) {
            Notifier.showUpdate(context, "Вышла Mirokogram " + info.optString("versionName"),
                info.optString("notes", "Нажми, чтобы обновить"));
        }
        announcedVersion = version;
        return true;
    }

    private void loadPackage(boolean isShown) throws IOException, JSONException {
        File file = getPackageFile();
        file.getParentFile().mkdirs();
        setStatus("loading");
        IOException failure = null;
        for (int i = 0; i < packageInfo.getJSONArray("urls").length(); i++) {
            try {
                Http.loadFile(packageInfo.getJSONArray("urls").getString(i), file, packageInfo.getString("sha256"),
                    (count) -> {
                        if (setProgress(count) && isShown) {
                            Notifier.showUpdateProgress(context, (int) Math.min(99, count * 100 / size));
                        }
                    });
                Notifier.closeUpdate(context);
                checkContent(file);
                return;
            } catch (IOException e) {
                failure = e;
            }
        }
        throw failure == null ? new IOException("No address") : failure;
    }

    private void checkContent(File file) throws IOException {
        PackageInfo content = context.getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
        if (content != null && context.getPackageName().equals(content.packageName)) return;
        file.delete();
        throw new IOException("Not a package of this app");
    }

    private void loadFile(String path, File file, String hash, Http.OnProgress onProgress) throws IOException {
        IOException failure = null;
        for (String source : WebFiles.SOURCES) {
            try {
                Http.loadFile(source + path + "?" + hash.substring(0, 8), file, hash, onProgress);
                return;
            } catch (IOException e) {
                failure = e;
            }
        }
        throw failure;
    }

    private void install() {
        if (!context.getPackageManager().canRequestPackageInstalls()) {
            MainActivity activity = WebHost.get(context).getActivity();
            isWaitingForPermission = activity != null;
            if (activity != null) activity.askInstallPermission();
            return;
        }
        thread.execute(() -> {
            setStatus("installing");
            try {
                Installer.install(context, getPackageFile());
            } catch (IOException | RuntimeException e) {
                fail(e.getMessage());
            }
        });
    }

    private File getPackageFile() {
        return new File(context.getCacheDir(), "package/" + packageInfo.optInt("versionCode") + ".apk");
    }

    private void cleanPackages(File kept) {
        File[] files = new File(context.getCacheDir(), "package").listFiles();
        if (files == null) return;
        for (File file : files) if (!file.equals(kept)) file.delete();
    }

    private boolean getIsMetered() {
        return context.getSystemService(ConnectivityManager.class).isActiveNetworkMetered();
    }

    private void setStatus(String value) {
        status = value;
        progress = 0;
        send();
    }

    private boolean setProgress(long loaded) {
        progress = size > 0 ? Math.min(1, (double) loaded / size) : 0;
        long now = SystemClock.elapsedRealtime();
        if (now - progressSentAt < 250) return false;
        progressSentAt = now;
        send();
        return true;
    }

    private void send() {
        try {
            JSONObject event = new JSONObject().put("t", "update").put("status", status).put("kind", kind)
                .put("size", size).put("progress", progress);
            if ("package".equals(kind)) {
                event.put("version", packageInfo.optString("versionName")).put("notes", packageInfo.optString("notes"));
            }
            mainThread.post(() -> {
                WebHost host = WebHost.peek();
                if (host != null) host.emit(event);
            });
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
