package app.mirokogram;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import org.json.JSONException;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Gives the page its own files from the phone. The package carries a full set, and newer files that came later lie
 * beside it under the names of their hashes, so an update brings only what has changed.
 */
final class WebFiles {
    static final String HOST = "mirokogram.miroko.fun";
    static final String ORIGIN = "https://" + HOST;
    static final String[] SOURCES = BuildConfig.SOURCE.isEmpty()
        ? new String[] {ORIGIN + "/", "https://denandr2010-design.github.io/mirokogram/"}
        : new String[] {BuildConfig.SOURCE};

    private static final String TAG = "WebFiles";
    private static final String ASSETS = "web/";
    private static final String BIG_EMOJI = "img-apple-160/";
    private static final String SMALL_EMOJI = "img-apple-64/";
    /** A version that never gets to its first screen is dropped after so many starts */
    private static final int MAX_TRIALS = 2;
    private static final Map<String, String> TYPES = new HashMap<>();

    static {
        String[] types = {
            "html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json",
            "wasm", "application/wasm", "svg", "image/svg+xml", "png", "image/png", "jpg", "image/jpeg",
            "webp", "image/webp", "avif", "image/avif", "ico", "image/x-icon", "woff2", "font/woff2",
            "mp3", "audio/mpeg", "mp4", "video/mp4", "txt", "text/plain", "webmanifest", "application/manifest+json",
        };
        for (int i = 0; i < types.length; i += 2) TYPES.put(types[i], types[i + 1]);
    }

    private static WebFiles instance;

    private final Context context;
    private final File directory;
    private final File blobs;
    private final File currentFile;
    private final File nextFile;
    private final FileList bundled;
    private final Map<String, String> bundledByHash = new HashMap<>();
    private volatile FileList current;

    static synchronized WebFiles get(Context context) {
        if (instance == null) instance = new WebFiles(context.getApplicationContext());
        return instance;
    }

    private WebFiles(Context context) {
        this.context = context;
        directory = new File(context.getFilesDir(), "web");
        blobs = new File(directory, "blobs");
        currentFile = new File(directory, "current.json");
        nextFile = new File(directory, "next.json");
        blobs.mkdirs();
        try (InputStream input = context.getAssets().open(ASSETS + FileList.NAME)) {
            bundled = new FileList(readText(input));
        } catch (IOException | JSONException e) {
            throw new IllegalStateException("The package has no web part", e);
        }
        bundled.files.forEach((path, entry) -> bundledByHash.put(entry.hash(), path));
        current = chooseCurrent();
    }

    FileList getCurrent() {
        return current;
    }

    boolean getHasNext() {
        return nextFile.exists();
    }

    boolean getHasContent(FileList.Entry entry) {
        return bundledByHash.containsKey(entry.hash()) || new File(blobs, entry.hash()).length() == entry.size();
    }

    File getBlob(String hash) {
        return new File(blobs, hash);
    }

    void saveNext(FileList list) throws IOException {
        write(nextFile, list.json);
    }

    /** The page has to be loaded anew after that */
    boolean applyNext() {
        FileList next = read(nextFile);
        nextFile.delete();
        if (next == null || !getIsWhole(next)) return false;
        try {
            write(currentFile, next.json);
        } catch (IOException e) {
            return false;
        }
        Prefs.get(context).edit().putInt(Prefs.TRIALS, 0).apply();
        current = next;
        return true;
    }

    /** The page has reached its first screen, so this version works */
    void confirm() {
        SharedPreferences prefs = Prefs.get(context);
        if (current.build.equals(prefs.getString(Prefs.CONFIRMED_BUILD, null))) return;
        prefs.edit().putString(Prefs.CONFIRMED_BUILD, current.build).putInt(Prefs.TRIALS, 0).apply();
        cleanBlobs();
    }

    /** Called by the browser on threads of its own */
    WebResourceResponse respond(WebResourceRequest request) {
        Uri url = request.getUrl();
        if (!HOST.equals(url.getHost()) || !"https".equals(url.getScheme())) return null;
        String path = url.getPath() == null ? "" : url.getPath().substring(1);
        if (path.startsWith(SharedFiles.PATH)) return SharedFiles.respond(context, path);
        if (path.isEmpty() || path.endsWith("/")) path += "index.html";
        try {
            InputStream content = open(path);
            if (content != null) return build(200, "OK", getType(path), content, true);
        } catch (IOException e) {
            Log.w(TAG, "Can't open " + path, e);
        }
        return build(404, "Not Found", "text/plain", new ByteArrayInputStream(new byte[0]), true);
    }

    /** Frames of plugins have no origin, so they get only what is marked as public */
    static WebResourceResponse build(int status, String reason, String type, InputStream content, boolean isPublic) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        if (isPublic) headers.put("Access-Control-Allow-Origin", "*");
        boolean isText = type.startsWith("text/") || type.endsWith("json") || type.endsWith("xml");
        return new WebResourceResponse(type, isText ? "utf-8" : null, status, reason, headers, content);
    }

    private InputStream open(String path) throws IOException {
        FileList.Entry entry = current.files.get(path);
        if (entry != null) {
            String bundledPath = bundledByHash.get(entry.hash());
            return bundledPath != null ? context.getAssets().open(ASSETS + bundledPath)
                : new FileInputStream(getBlob(entry.hash()));
        }
        if (path.startsWith(SMALL_EMOJI)) return context.getAssets().open(ASSETS + path);
        return path.startsWith(BIG_EMOJI) && path.indexOf("..") < 0 ? openBigEmoji(path) : null;
    }

    /** Big pictures of emoji take more room than the rest of the app, so each comes when it is needed first */
    private InputStream openBigEmoji(String path) throws IOException {
        File file = new File(context.getCacheDir(), path);
        if (!file.exists()) {
            byte[] content;
            try {
                content = Http.loadFromSources(path);
            } catch (IOException e) {
                return context.getAssets().open(ASSETS + path.replace(BIG_EMOJI, SMALL_EMOJI));
            }
            file.getParentFile().mkdirs();
            // Several threads may ask for the same picture at once
            File part = File.createTempFile("emoji", null, context.getCacheDir());
            try (FileOutputStream output = new FileOutputStream(part)) {
                output.write(content);
            }
            part.renameTo(file);
            return new ByteArrayInputStream(content);
        }
        return new FileInputStream(file);
    }

    private FileList chooseCurrent() {
        FileList next = read(nextFile);
        if (next != null) {
            nextFile.delete();
            if (next.time > bundled.time && getIsWhole(next)) {
                try {
                    write(currentFile, next.json);
                    Prefs.get(context).edit().putInt(Prefs.TRIALS, 0).commit();
                } catch (IOException e) {
                    Log.w(TAG, "Can't apply an update", e);
                }
            }
        }

        FileList saved = read(currentFile);
        if (saved == null) return bundled;
        if (saved.time <= bundled.time || !getIsWhole(saved) || getHasFailed(saved)) {
            currentFile.delete();
            return bundled;
        }
        return saved;
    }

    private boolean getHasFailed(FileList saved) {
        SharedPreferences prefs = Prefs.get(context);
        if (saved.build.equals(prefs.getString(Prefs.CONFIRMED_BUILD, null))) return false;
        int trials = prefs.getInt(Prefs.TRIALS, 0) + 1;
        boolean hasFailed = trials > MAX_TRIALS;
        SharedPreferences.Editor editor = prefs.edit().putInt(Prefs.TRIALS, hasFailed ? 0 : trials);
        if (hasFailed) editor.putString(Prefs.FAILED_BUILD, saved.build);
        // The process may die right after that, and the count would be lost
        editor.commit();
        return hasFailed;
    }

    private boolean getIsWhole(FileList list) {
        return list.files.values().stream().allMatch(this::getHasContent);
    }

    private void cleanBlobs() {
        Set<String> needed = new HashSet<>();
        current.files.values().forEach((entry) -> needed.add(entry.hash()));
        FileList next = read(nextFile);
        if (next != null) next.files.values().forEach((entry) -> needed.add(entry.hash()));
        File[] files = blobs.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (!needed.contains(file.getName()) && !file.getName().endsWith(".part")) file.delete();
        }
    }

    private static FileList read(File file) {
        if (!file.exists()) return null;
        try (InputStream input = new FileInputStream(file)) {
            return new FileList(readText(input));
        } catch (IOException | JSONException e) {
            file.delete();
            return null;
        }
    }

    private void write(File file, String text) throws IOException {
        File part = File.createTempFile("list", null, directory);
        Files.write(part.toPath(), text.getBytes(StandardCharsets.UTF_8));
        if (!part.renameTo(file)) throw new IOException("Can't save " + file);
    }

    private static String readText(InputStream input) throws IOException {
        java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
        Http.copy(input, output, null);
        return output.toString("UTF-8");
    }

    private static String getType(String path) {
        String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
        return type == null ? "application/octet-stream" : type;
    }
}
