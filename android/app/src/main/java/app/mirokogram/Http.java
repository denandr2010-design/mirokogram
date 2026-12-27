package app.mirokogram;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

final class Http {
    interface OnProgress {
        void onProgress(long loaded);
    }

    private static final int CONNECT_TIMEOUT = 15_000;
    private static final int READ_TIMEOUT = 30_000;
    private static final int BUFFER_SIZE = 64 * 1024;

    private Http() {}

    /** Asks the addresses of the app one after another, as either of them may be blocked by a provider */
    static byte[] loadFromSources(String path) throws IOException {
        IOException failure = null;
        for (String source : WebFiles.SOURCES) {
            try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                load(source + path, output, null);
                return output.toByteArray();
            } catch (IOException e) {
                failure = e;
            }
        }
        throw failure;
    }

    static String loadText(String path) throws IOException {
        return new String(loadFromSources(path + "?" + System.currentTimeMillis()), StandardCharsets.UTF_8);
    }

    /** Leaves the file only when its content is the promised one */
    static void loadFile(String url, File file, String hash, OnProgress onProgress) throws IOException {
        File part = new File(file.getPath() + ".part");
        MessageDigest digest = createDigest();
        try (FileOutputStream output = new FileOutputStream(part)) {
            load(url, new OutputStream() {
                @Override
                public void write(int value) throws IOException {
                    write(new byte[] {(byte) value}, 0, 1);
                }

                @Override
                public void write(byte[] bytes, int offset, int length) throws IOException {
                    digest.update(bytes, offset, length);
                    output.write(bytes, offset, length);
                }
            }, onProgress);
            output.getFD().sync();
        } catch (IOException e) {
            part.delete();
            throw e;
        }
        if (!toHex(digest.digest()).equals(hash)) {
            part.delete();
            throw new IOException("Another content of " + url);
        }
        if (!part.renameTo(file)) throw new IOException("Can't save " + file);
    }

    static MessageDigest createDigest() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String toHex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            result.append(Character.forDigit((value >> 4) & 15, 16)).append(Character.forDigit(value & 15, 16));
        }
        return result.toString();
    }

    static void copy(InputStream input, OutputStream output, OnProgress onProgress) throws IOException {
        byte[] buffer = new byte[BUFFER_SIZE];
        long loaded = 0;
        for (int count = input.read(buffer); count >= 0; count = input.read(buffer)) {
            output.write(buffer, 0, count);
            loaded += count;
            if (onProgress != null) onProgress.onProgress(loaded);
        }
    }

    private static void load(String url, OutputStream output, OnProgress onProgress) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(CONNECT_TIMEOUT);
        connection.setReadTimeout(READ_TIMEOUT);
        connection.setUseCaches(false);
        try {
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IOException(connection.getResponseCode() + " " + url);
            }
            try (InputStream input = connection.getInputStream()) {
                copy(input, output, onProgress);
            }
        } finally {
            connection.disconnect();
        }
    }
}
