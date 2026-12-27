package app.mirokogram;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Takes files from the page piece by piece, so that even a film doesn't have to fit into memory */
final class FileSaver {
    private static final String TAG = "FileSaver";
    private static final String FOLDER = "Mirokogram";
    private static final long SHARED_TTL = 24 * 60 * 60 * 1000L;

    private final Context context;
    private final WebHost host;
    private final Handler mainThread = new Handler(Looper.getMainLooper());
    private final ExecutorService thread = Executors.newSingleThreadExecutor();
    // The rest belongs to the thread above
    private OutputStream output;
    private Uri uri;
    private File file;
    private String name;
    private String type;
    private String folder;
    private boolean isForSharing;
    private String text;
    private boolean hasFailed;
    private final ArrayList<Uri> sharedUris = new ArrayList<>();

    FileSaver(Context context, WebHost host) {
        this.context = context;
        this.host = host;
    }

    void start(JSONObject request) {
        MainActivity activity = host.getActivity();
        boolean isAllowed = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q || request.optBoolean("isForSharing")
            || ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
        if (isAllowed || activity == null) {
            thread.execute(() -> open(request));
            return;
        }
        activity.askPermissions(new String[] {Manifest.permission.WRITE_EXTERNAL_STORAGE},
            (isGranted) -> thread.execute(() -> open(request)));
    }

    void write(byte[] bytes) {
        thread.execute(() -> {
            try {
                if (!hasFailed) output.write(bytes);
            } catch (IOException e) {
                fail(e);
            }
            answer("fileNext", !hasFailed);
        });
    }

    void writeText(String base64) {
        write(Base64.decode(base64, Base64.DEFAULT));
    }

    void finish(boolean isCanceled) {
        thread.execute(() -> {
            try {
                if (output != null) output.close();
            } catch (IOException e) {
                fail(e);
            }
            output = null;
            if (isCanceled || hasFailed) {
                discard();
            } else if (isForSharing) {
                sharedUris.add(FileProvider.getUriForFile(context, context.getPackageName() + ".files", file));
            } else {
                publish();
            }
            boolean isDone = !isCanceled && !hasFailed;
            answer("fileDone", isDone ? folder : false);
        });
    }

    private void open(JSONObject request) {
        hasFailed = false;
        uri = null;
        file = null;
        name = clean(request.optString("name"));
        type = request.optString("type", "application/octet-stream");
        isForSharing = request.optBoolean("isForSharing");
        text = request.optString("text");
        if (request.optInt("index") == 0) sharedUris.clear();
        try {
            if (isForSharing) {
                folder = "";
                File directory = new File(context.getCacheDir(), "shared/" + System.nanoTime());
                cleanShared(directory.getParentFile());
                directory.mkdirs();
                file = new File(directory, name);
                output = new FileOutputStream(file);
            } else {
                openPublic();
            }
        } catch (IOException | RuntimeException e) {
            fail(e);
        }
        answer("fileNext", !hasFailed);
    }

    private void openPublic() throws IOException {
        String kind = type.split("/")[0];
        String directory = switch (kind) {
            case "image" -> Environment.DIRECTORY_PICTURES;
            case "video" -> Environment.DIRECTORY_MOVIES;
            case "audio" -> Environment.DIRECTORY_MUSIC;
            default -> Environment.DIRECTORY_DOWNLOADS;
        };
        folder = directory + "/" + FOLDER;

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            File parent = new File(Environment.getExternalStoragePublicDirectory(directory), FOLDER);
            parent.mkdirs();
            file = findFreeName(parent, name);
            output = new FileOutputStream(file);
            return;
        }

        Uri collection = switch (kind) {
            case "image" -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            case "video" -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            case "audio" -> MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            default -> MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        };
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, type);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, folder);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        ContentResolver resolver = context.getContentResolver();
        uri = resolver.insert(collection, values);
        if (uri == null) throw new IOException("No room for " + name);
        output = resolver.openOutputStream(uri);
    }

    private void publish() {
        if (uri == null) {
            MediaScannerConnection.scanFile(context, new String[] {file.getPath()}, new String[] {type}, null);
            return;
        }
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.IS_PENDING, 0);
        context.getContentResolver().update(uri, values, null, null);
    }

    private void discard() {
        if (uri != null) context.getContentResolver().delete(uri, null, null);
        if (file != null) file.delete();
    }

    private void fail(Exception e) {
        Log.w(TAG, "Can't save " + name, e);
        hasFailed = true;
    }

    private void answer(String event, Object value) {
        boolean isShared = isForSharing && event.equals("fileDone") && !Boolean.FALSE.equals(value);
        String sharedText = text;
        String sharedType = type;
        ArrayList<Uri> uris = new ArrayList<>(sharedUris);
        mainThread.post(() -> {
            host.emit(event, "value", value);
            if (isShared) share(context, host.getActivity(), uris, sharedType, sharedText);
        });
    }

    static void share(Context context, Activity activity, ArrayList<Uri> uris, String type, String text) {
        boolean isMany = uris != null && uris.size() > 1;
        Intent intent = new Intent(isMany ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND);
        if (text != null && !text.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text);
        if (uris == null) {
            intent.setType("text/plain");
        } else {
            intent.setType(isMany ? "*/*" : type);
            if (isMany) intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            else intent.putExtra(Intent.EXTRA_STREAM, uris.get(0));
            intent.setClipData(ClipData.newRawUri(null, uris.get(0)));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        Intent chooser = Intent.createChooser(intent, null);
        if (activity != null) activity.startActivity(chooser);
        else context.startActivity(chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    private static void cleanShared(File directory) {
        File[] files = directory.listFiles();
        if (files == null) return;
        for (File folder : files) {
            if (System.currentTimeMillis() - folder.lastModified() < SHARED_TTL) continue;
            File[] content = folder.listFiles();
            if (content != null) for (File file : content) file.delete();
            folder.delete();
        }
    }

    private static File findFreeName(File directory, String name) {
        File file = new File(directory, name);
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; file.exists(); i++) file = new File(directory, base + " (" + i + ")" + extension);
        return file;
    }

    private static String clean(String name) {
        String result = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^\\.+", "").trim();
        return result.isEmpty() ? "file" : result;
    }
}
