package app.mirokogram;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/** The files of one version of the web part, as `tools/listFiles.mjs` writes them down */
final class FileList {
    static final String NAME = "files.json";

    record Entry(String hash, long size) {}

    final String json;
    final String build;
    final long time;
    final Map<String, Entry> files = new HashMap<>();

    FileList(String json) throws JSONException {
        this.json = json;
        JSONObject root = new JSONObject(json);
        build = root.getString("build");
        time = root.getLong("time");
        JSONObject list = root.getJSONObject("files");
        for (Iterator<String> names = list.keys(); names.hasNext();) {
            String name = names.next();
            JSONArray entry = list.getJSONArray(name);
            files.put(name, new Entry(entry.getString(0), entry.getLong(1)));
        }
    }
}
