# Plugins that keep their logic in compiled Android code get cores of our own: they take the same calls and pass them
# to the page, which draws the effects itself. None of the original code is used.

import json

import _web
from _javaemu import Emulated


def _call(core, action, payload=None):
    _web.host_call("nativeCore", [_web.current_plugin_id(), core, action, payload or {}])


class TextAnimationCore(Emulated):
    """"Text Animation": letters appear, fall apart and the cursor glides in the input of the page."""

    _is_native_core = True
    _instance = None

    # Newer than any published core, so that the plugin doesn't look for updates that can't be used here
    VERSION_CODE = 10 ** 9

    @staticmethod
    def getInstance():
        if TextAnimationCore._instance is None:
            TextAnimationCore._instance = TextAnimationCore()
        return TextAnimationCore._instance

    def start(self):
        _call("textAnimation", "start")

    def updateSettings(self, settings_json):
        _call("textAnimation", "settings", json.loads(str(settings_json)))

    def onUnload(self):
        _call("textAnimation", "stop")


class CpbNative(Emulated):
    """"Custom Profile": the look of the own profile. The other side can't see it: that takes the author's server."""

    _is_native_core = True
    _FLAGS_ON = {"chat_decor", "chat_badges_enabled", "chat_bubbles", "haptic_enabled", "player_cover", "lyrics_plasma"}

    @staticmethod
    def load(context=None, legacy=None):
        _call("profile", "start", CpbNative._flags())

    @staticmethod
    def unload():
        _call("profile", "stop")

    @staticmethod
    def _flags():
        names = CpbNative._FLAGS_ON | {"bake_outside", "bake_profile"}
        return {name: CpbNative.flagOf(name) for name in names}

    @staticmethod
    def flagOf(key):
        return bool(_web.get_setting(_web.current_plugin_id(), f"cpb_{key}", key in CpbNative._FLAGS_ON))

    @staticmethod
    def flagSet(key, value):
        _web.set_setting(_web.current_plugin_id(), f"cpb_{key}", bool(value))
        _call("profile", "settings", CpbNative._flags())

    @staticmethod
    def langMode():
        return _web.get_setting(_web.current_plugin_id(), "cpb_lang_mode", "auto")

    @staticmethod
    def setLangMode(mode):
        _web.set_setting(_web.current_plugin_id(), "cpb_lang_mode", str(mode))

    @staticmethod
    def english():
        from _javaemu import _Locale
        mode = CpbNative.langMode()
        return mode == "en" or (mode == "auto" and _Locale().getLanguage() not in ("ru", "uk", "be", "kk"))

    @staticmethod
    def devMode():
        return False

    @staticmethod
    def diagBuild(*args):
        pass

    @staticmethod
    def _open_editor():
        _call("profile", "open")

    openBubbleSheet = openChatBadge = _open_editor

    @staticmethod
    def openStorageSettings():
        _web.toast("Здесь чистить нечего: плагин не хранит кэш на сайте")

    @staticmethod
    def checkUpdate():
        from _javalib import open_url
        open_url("https://t.me/RoflPlugins")

    openChangelog = openHelpForum = openThanks = checkUpdate

    @staticmethod
    def unskipRelease():
        _web.toast("Новые версии выходят в канале @RoflPlugins")
