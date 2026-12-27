package app.mirokogram;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

final class Installer {
    private Installer() {}

    static void install(Context context, File file) throws IOException {
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params =
            new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        params.setSize(file.length());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // From the second time on the system lets an app update itself without a question
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream input = new FileInputStream(file);
                OutputStream output = session.openWrite("base.apk", 0, file.length())) {
                Http.copy(input, output, null);
                session.fsync(output);
            }
            Intent intent = new Intent(context, ActionReceiver.class).setAction(ActionReceiver.INSTALL);
            int mutability = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
            session.commit(PendingIntent.getBroadcast(context, id, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | mutability).getIntentSender());
        }
    }

    @SuppressWarnings("deprecation")
    static void handleResult(Context context, Intent result) {
        int status = result.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_SUCCESS) return;
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent question = result.getParcelableExtra(Intent.EXTRA_INTENT);
            if (question != null) context.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        String message = result.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        Updates.get(context).fail(status == PackageInstaller.STATUS_FAILURE_ABORTED ? "canceled" : message);
    }
}
