# What only Mirokogram offers to plugins. It isn't a part of the exteraGram SDK, so import it inside `try`
# when the plugin has to work on Android too. The same methods of JS plugins are described in public/plugins/README.md.

import _web


def set_features(**values):
    """Changes settings of Mirokogram, for example set_features(hideStories=True, avatarRadius=20)."""
    _web.host_call("setFeatures", [_web.current_plugin_id(), values])


def get_features(callback):
    """Calls back with (values, error)."""
    _web.host_call("getFeatures", [], callback)


def set_presence(status=None, no_read=False, no_typing=False, no_story_views=False):
    """`status` is "online", "offline" or None for the usual one."""
    _web.host_call("setPresence", [_web.current_plugin_id(), {
        **({"status": status} if status else {}),
        "noRead": bool(no_read), "noTyping": bool(no_typing), "noStoryViews": bool(no_story_views),
    }])


def set_texts(texts):
    """Replaces labels of the app, for example {"Online": "here"}. An empty dict brings them back."""
    _web.host_call("setTexts", [_web.current_plugin_id(), dict(texts)])


def set_look(**look):
    """Takes colors, darkColors, lightColors, icons and css."""
    _web.host_call("setLook", [_web.current_plugin_id(), look])
