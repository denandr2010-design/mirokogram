package app.mirokogram;

import android.content.Context;
import android.content.SharedPreferences;

final class Prefs {
    /** Whether the connection stays on while the app is closed */
    static final String IS_LINK_ON = "isLinkOn";
    static final String IS_AUTHORIZED = "isAuthorized";
    static final String BACKGROUND = "background";
    static final String IS_DARK = "isDark";
    static final String CONFIRMED_BUILD = "confirmedBuild";
    static final String FAILED_BUILD = "failedBuild";
    static final String TRIALS = "trials";

    private Prefs() {}

    static SharedPreferences get(Context context) {
        return context.getSharedPreferences("app", Context.MODE_PRIVATE);
    }
}
