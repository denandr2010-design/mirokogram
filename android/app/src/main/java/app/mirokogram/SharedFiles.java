package app.mirokogram;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.webkit.WebResourceResponse;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Files that other apps share. The page reads each of them from an address of its own origin */
final class SharedFiles {
    static final String PATH = "__native/shared/";

    private static final Map<String, Uri> FILES = new ConcurrentHashMap<>();

    private SharedFiles() {}

    static JSONObject add(Context context, Uri uri) throws JSONException {
        // Another app must not make this one read its own private files
        if (!"content".equals(uri.getScheme()) || (context.getPackageName() + ".files").equals(uri.getAuthority())) {
            return null;
        }
        String id = UUID.randomUUID().toString();
        FILES.put(id, uri);
        String name = null;
        try (Cursor cursor = context.getContentResolver()
            .query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
        } catch (RuntimeException e) {
            // The name is a courtesy of the other app
        }
        return new JSONObject()
            .put("url", "./" + PATH + id)
            .put("name", name == null ? "file" : name)
            .put("type", context.getContentResolver().getType(uri));
    }

    static WebResourceResponse respond(Context context, String path) {
        Uri uri = FILES.get(path.substring(PATH.length()));
        if (uri != null) {
            try {
                InputStream content = context.getContentResolver().openInputStream(uri);
                String type = context.getContentResolver().getType(uri);
                if (content != null) {
                    return WebFiles.build(200, "OK", type == null ? "application/octet-stream" : type, content,
                        false);
                }
            } catch (IOException | RuntimeException e) {
                // The file is gone, or the other app has taken its permission back
            }
        }
        return WebFiles.build(404, "Not Found", "text/plain", new ByteArrayInputStream(new byte[0]), false);
    }
}
