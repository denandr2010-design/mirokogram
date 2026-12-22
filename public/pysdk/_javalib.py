# The Java and Android classes that plugins use most: boxed types, time, links, files, sheets and toasts.
# Registered on top of the emulation in `_javaemu`.

import base64
import math
import os
import time

import _javaemu
import _web
from _javaemu import (
    ArrayList, Emulated, HashMap, JavaClass, JavaStub, _AndroidUtilities, _Context, _module_with,
)


# ---------------------------------------------------------------- java.lang

class _BoxMeta(type):
    """`java.lang.Integer(5)` is a plain Python number, while the class keeps its Java constants and helpers."""

    def __call__(cls, value=0):
        return cls.python_type(value)

    def __instancecheck__(cls, value):
        if cls.python_type is int and isinstance(value, bool):
            return False
        return isinstance(value, cls.python_type)

    def __eq__(cls, other):
        return cls is other or other is cls.python_type

    def __hash__(cls):
        return type.__hash__(cls)

    def __getattr__(cls, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        return getattr(cls.python_type, name, None) or JavaStub()

    def getClass(cls):
        return JavaClass(cls)


def _box(name, python_type, **attrs):
    box = _BoxMeta(name, (), {"python_type": python_type, "__module__": "java.lang", **attrs})
    type.__setattr__(box, "TYPE", JavaClass(python_type))
    return box


def _parse_boolean(text):
    return str(text).lower() == "true"


Integer = _box("Integer", int, MAX_VALUE=2 ** 31 - 1, MIN_VALUE=-2 ** 31, parseInt=staticmethod(int),
               valueOf=staticmethod(int), toString=staticmethod(str), toHexString=staticmethod(lambda n: f"{n:x}"))
Long = _box("Long", int, MAX_VALUE=2 ** 63 - 1, MIN_VALUE=-2 ** 63, parseLong=staticmethod(int),
            valueOf=staticmethod(int), toString=staticmethod(str))
Short = _box("Short", int, valueOf=staticmethod(int))
Byte = _box("Byte", int, valueOf=staticmethod(int))
Float = _box("Float", float, parseFloat=staticmethod(float), valueOf=staticmethod(float), MAX_VALUE=3.4028235e38)
Double = _box("Double", float, parseDouble=staticmethod(float), valueOf=staticmethod(float))
Boolean = _box("Boolean", bool, TRUE=True, FALSE=False, parseBoolean=staticmethod(_parse_boolean),
               valueOf=staticmethod(bool))


class _StringMeta(_BoxMeta):
    def __call__(cls, value="", *args):
        return value.decode("utf-8", "replace") if isinstance(value, (bytes, bytearray)) else str(value)


String = _StringMeta("String", (), {
    "python_type": str, "__module__": "java.lang", "valueOf": staticmethod(str),
    "format": staticmethod(lambda *args: str(args[0]) % args[1:] if len(args) > 1 else str(args[0])),
    "join": staticmethod(lambda sep, items: str(sep).join(map(str, items))),
})
type.__setattr__(String, "TYPE", JavaClass(str))


class System(Emulated):
    @staticmethod
    def currentTimeMillis():
        return int(time.time() * 1000)

    @staticmethod
    def nanoTime():
        return time.monotonic_ns()

    @staticmethod
    def identityHashCode(obj):
        return id(obj) & 0x7FFFFFFF

    @staticmethod
    def getProperty(name, default=None):
        return default

    @staticmethod
    def getenv(name=None):
        return None

    @staticmethod
    def lineSeparator():
        return "\n"


class StringBuilder:
    def __init__(self, text=""):
        self._text = "" if isinstance(text, int) else str(text)

    def append(self, value, *args):
        self._text += str(value)
        return self

    def insert(self, index, value):
        self._text = self._text[:index] + str(value) + self._text[index:]
        return self

    def setLength(self, length):
        self._text = self._text[:length]

    def length(self):
        return len(self._text)

    __len__ = length

    def toString(self):
        return self._text

    __str__ = toString


class JavaThread(Emulated):
    def __init__(self, target=None, *args):
        self._target = target

    def start(self):
        fn = getattr(self._target, "run", self._target)
        if callable(fn):
            _web.schedule(fn, 0)

    @staticmethod
    def sleep(milliseconds, *args):
        time.sleep(milliseconds / 1000)

    @staticmethod
    def currentThread():
        return JavaStub()


class JavaMath(Emulated):
    PI = math.pi
    abs = staticmethod(abs)
    max = staticmethod(max)
    min = staticmethod(min)
    round = staticmethod(lambda value: math.floor(value + 0.5))
    floor = staticmethod(math.floor)
    ceil = staticmethod(math.ceil)
    pow = staticmethod(pow)
    sqrt = staticmethod(math.sqrt)
    sin = staticmethod(math.sin)
    cos = staticmethod(math.cos)
    random = staticmethod(lambda: __import__("random").random())


class JavaObject(Emulated):
    pass


class ClassForName(Emulated):
    @staticmethod
    def forName(name, *args):
        return _javaemu.class_object(name)


class ReflectArray(Emulated):
    @staticmethod
    def newInstance(kind, size, *args):
        return [None] * int(size)

    @staticmethod
    def set(array, index, value):
        array[index] = value

    @staticmethod
    def get(array, index):
        return array[index]

    @staticmethod
    def getLength(array):
        return len(array)


# ---------------------------------------------------------------- java.io, java.nio

class FileOutputStream:
    def __init__(self, file, append=False):
        self._file = open(str(file), "ab" if append else "wb")

    def write(self, data, offset=0, length=None):
        if isinstance(data, int):
            data = bytes([data & 255])
        data = bytes(value & 255 for value in data) if isinstance(data, list) else bytes(data)
        self._file.write(data[offset:] if length is None else data[offset:offset + length])

    def flush(self):
        self._file.flush()

    def close(self):
        self._file.close()


class FileInputStream:
    def __init__(self, file):
        self._file = open(str(file), "rb")

    def readAllBytes(self):
        return self._file.read()

    def read(self, buffer=None, *args):
        if buffer is None:
            byte = self._file.read(1)
            return byte[0] if byte else -1
        data = self._file.read(len(buffer))
        buffer[:len(data)] = data
        return len(data) or -1

    def available(self):
        return os.path.getsize(self._file.name) - self._file.tell()

    def close(self):
        self._file.close()


class ByteBuffer(Emulated):
    @staticmethod
    def wrap(data, *args):
        return data

    @staticmethod
    def allocate(size):
        return bytearray(size)

    allocateDirect = allocate


# ---------------------------------------------------------------- android.os

class Looper(Emulated):
    @staticmethod
    def getMainLooper():
        return _truthy_stub()

    myLooper = getMainLooper


class Handler(Emulated):
    def __init__(self, *args):
        self._dropped = set()

    def post(self, runnable, delay=0):
        self._dropped.discard(id(runnable))
        fn = getattr(runnable, "run", runnable)
        _web.schedule(lambda: None if id(runnable) in self._dropped else fn(), delay)
        return True

    postDelayed = post

    def removeCallbacks(self, runnable, *args):
        self._dropped.add(id(runnable))

    def removeCallbacksAndMessages(self, *args):
        pass


class Build(Emulated):
    MANUFACTURER = BRAND = "Apple"
    MODEL = DEVICE = PRODUCT = "iPhone"
    HARDWARE = BOARD = "web"
    SUPPORTED_ABIS = ["arm64-v8a"]

    class VERSION(Emulated):
        SDK_INT = 34
        RELEASE = "14"
        CODENAME = "REL"

    class VERSION_CODES(Emulated):
        M, N, O, P, Q, R, S, TIRAMISU, UPSIDE_DOWN_CAKE = 23, 24, 26, 28, 29, 30, 31, 33, 34


class Environment(Emulated):
    DIRECTORY_DOWNLOADS = "Download"
    DIRECTORY_PICTURES = "Pictures"
    DIRECTORY_MUSIC = "Music"
    DIRECTORY_DCIM = "DCIM"
    DIRECTORY_DOCUMENTS = "Documents"
    DIRECTORY_MOVIES = "Movies"
    MEDIA_MOUNTED = "mounted"

    @staticmethod
    def getExternalStorageDirectory():
        return _Context()._dir("external")

    @staticmethod
    def getExternalStoragePublicDirectory(name):
        return _Context()._dir(f"external/{name}")

    @staticmethod
    def getExternalStorageState(*args):
        return "mounted"

    @staticmethod
    def isExternalStorageManager():
        return True


class SystemClock(Emulated):
    @staticmethod
    def elapsedRealtime():
        return int(time.monotonic() * 1000)

    uptimeMillis = elapsedRealtime

    @staticmethod
    def sleep(milliseconds):
        time.sleep(milliseconds / 1000)


class Bundle(HashMap):
    def __getattr__(self, name):
        if name.startswith("put"):
            return self.put
        if name.startswith("get"):
            return self.get
        raise AttributeError(name)


# ---------------------------------------------------------------- android.content, android.net

class Uri(Emulated):
    def __init__(self, text="", file=None):
        self._text = str(text)
        self.file = file

    @staticmethod
    def parse(text):
        return Uri(text)

    @staticmethod
    def fromFile(file):
        return Uri(f"file://{file}", str(file))

    @staticmethod
    def encode(text, *args):
        from urllib.parse import quote
        return quote(str(text), safe="")

    @staticmethod
    def decode(text):
        from urllib.parse import unquote
        return unquote(str(text))

    def _parts(self):
        from urllib.parse import urlsplit
        return urlsplit(self._text)

    def getScheme(self):
        return self._parts().scheme or None

    def getHost(self):
        return self._parts().hostname

    def getPath(self):
        return self.file or self._parts().path

    def getQuery(self):
        return self._parts().query or None

    def getLastPathSegment(self):
        return self.getPath().rstrip("/").rsplit("/", 1)[-1]

    def getQueryParameter(self, name):
        from urllib.parse import parse_qs
        return (parse_qs(self._parts().query).get(name) or [None])[0]

    def toString(self):
        return self._text

    __str__ = toString

    def __bool__(self):
        return True


class Intent(Emulated):
    ACTION_VIEW = "android.intent.action.VIEW"
    ACTION_SEND = "android.intent.action.SEND"
    ACTION_CHOOSER = "android.intent.action.CHOOSER"
    EXTRA_TEXT = "android.intent.extra.TEXT"
    EXTRA_STREAM = "android.intent.extra.STREAM"
    EXTRA_SUBJECT = "android.intent.extra.SUBJECT"
    EXTRA_TITLE = "android.intent.extra.TITLE"
    FLAG_ACTIVITY_NEW_TASK = 0x10000000
    FLAG_GRANT_READ_URI_PERMISSION = 1

    def __init__(self, action=None, data=None, *args):
        self._action = action if isinstance(action, str) else ""
        self._data = data
        self._extras = {}

    def setAction(self, action):
        self._action = action
        return self

    def getAction(self):
        return self._action

    def setData(self, data):
        self._data = data
        return self

    def setDataAndType(self, data, kind):
        return self.setData(data)

    def getData(self):
        return self._data

    def setType(self, kind):
        return self

    def addFlags(self, flags):
        return self

    setFlags = setPackage = setClassName = addCategory = setClipData = addFlags

    def putExtra(self, key, value):
        self._extras[key] = value
        return self

    def getStringExtra(self, key):
        return self._extras.get(key)

    def resolveActivity(self, *args):
        return _truthy_stub()

    @staticmethod
    def createChooser(intent, *args):
        return intent

    def __bool__(self):
        return True


def open_url(url):
    _web.host_call("openUrl", [str(url)])


def share_file(path):
    import mimetypes
    path = str(path)
    if not os.path.isfile(path):
        return
    with open(path, "rb") as file:
        data = base64.b64encode(file.read()).decode("ascii")
    mime_type = mimetypes.guess_type(path)[0] or "application/octet-stream"
    _web.host_call("shareFile", [os.path.basename(path), mime_type, data])


def start_activity(context, intent, *args):
    if not isinstance(intent, Intent):
        return
    stream = intent._extras.get(Intent.EXTRA_STREAM)
    if getattr(stream, "file", None):
        share_file(stream.file)
    elif intent._extras.get(Intent.EXTRA_TEXT):
        _AndroidUtilities.addToClipboard(intent._extras[Intent.EXTRA_TEXT])
        _web.toast("Скопировано — вставь, куда нужно")
    elif getattr(intent._data, "file", None):
        share_file(intent._data.file)
    elif intent._data is not None:
        open_url(intent._data)


_Context.startActivity = start_activity
_Context.startActivityForResult = start_activity


class FileProvider(Emulated):
    @staticmethod
    def getUriForFile(context, authority, file):
        return Uri.fromFile(file)


class Browser(Emulated):
    @staticmethod
    def openUrl(context, url=None, *args):
        open_url(url if url is not None else context)

    openInTelegramBrowser = openInExternalBrowser = openUrl

    @staticmethod
    def isInternalUrl(url, *args):
        return "t.me/" in str(url) or str(url).startswith("tg:")


# ---------------------------------------------------------------- android.graphics, android.text, android.util

_COLOR_NAMES = {
    "black": 0xFF000000, "white": 0xFFFFFFFF, "red": 0xFFFF0000, "green": 0xFF00FF00, "blue": 0xFF0000FF,
    "yellow": 0xFFFFFF00, "cyan": 0xFF00FFFF, "magenta": 0xFFFF00FF, "gray": 0xFF888888, "grey": 0xFF888888,
}


def _signed(color):
    color = int(color) & 0xFFFFFFFF
    return color - 2 ** 32 if color >= 2 ** 31 else color


class Color(Emulated):
    BLACK, WHITE, TRANSPARENT = _signed(0xFF000000), -1, 0
    RED, GREEN, BLUE = _signed(0xFFFF0000), _signed(0xFF00FF00), _signed(0xFF0000FF)
    YELLOW, CYAN, MAGENTA = _signed(0xFFFFFF00), _signed(0xFF00FFFF), _signed(0xFFFF00FF)
    GRAY, DKGRAY, LTGRAY = _signed(0xFF888888), _signed(0xFF444444), _signed(0xFFCCCCCC)

    @staticmethod
    def parseColor(text):
        text = str(text).strip()
        if text.lower() in _COLOR_NAMES:
            return _signed(_COLOR_NAMES[text.lower()])
        if not text.startswith("#") or len(text) not in (7, 9):
            raise ValueError("Unknown color")
        value = int(text[1:], 16)
        return _signed(value | 0xFF000000 if len(text) == 7 else value)

    @staticmethod
    def argb(alpha, red, green, blue):
        return _signed((int(alpha) & 255) << 24 | (int(red) & 255) << 16 | (int(green) & 255) << 8 | int(blue) & 255)

    @staticmethod
    def rgb(red, green, blue):
        return Color.argb(255, red, green, blue)

    @staticmethod
    def alpha(color):
        return (int(color) >> 24) & 255

    @staticmethod
    def red(color):
        return (int(color) >> 16) & 255

    @staticmethod
    def green(color):
        return (int(color) >> 8) & 255

    @staticmethod
    def blue(color):
        return int(color) & 255


class TextUtils(Emulated):
    @staticmethod
    def isEmpty(text):
        return text is None or len(str(text)) == 0

    @staticmethod
    def equals(first, second):
        return first == second

    @staticmethod
    def join(separator, items):
        return str(separator).join(map(str, items))

    @staticmethod
    def concat(*items):
        return "".join(map(str, items))

    @staticmethod
    def htmlEncode(text):
        import html
        return html.escape(str(text))


class SpannableStringBuilder(StringBuilder):
    def setSpan(self, *args):
        pass

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self._text, name, None) or JavaStub()


class Html(Emulated):
    FROM_HTML_MODE_LEGACY = 0

    @staticmethod
    def fromHtml(text, *args):
        import html
        import re
        text = re.sub(r"<br\s*/?>|</p>", "\n", str(text))
        return html.unescape(re.sub(r"</?[a-zA-Z][^>]*>", "", text))


class TypedValue(Emulated):
    COMPLEX_UNIT_PX, COMPLEX_UNIT_DIP, COMPLEX_UNIT_SP = 0, 1, 2

    @staticmethod
    def applyDimension(unit, value, metrics=None):
        return value if unit == 0 else value * 3


class Log(Emulated):
    @staticmethod
    def _write(level):
        def write(tag, message="", *args):
            _web.log(level, f"[{tag}] {message}")
            return 0

        return staticmethod(write)


for _short, _level in (("d", "info"), ("i", "info"), ("v", "info"), ("w", "warn"), ("e", "error"), ("wtf", "error")):
    setattr(Log, _short, Log._write(_level))


class Base64(Emulated):
    DEFAULT, NO_PADDING, NO_WRAP, URL_SAFE = 0, 1, 2, 8

    @staticmethod
    def encodeToString(data, flags=0):
        encoded = (base64.urlsafe_b64encode if int(flags) & 8 else base64.b64encode)(bytes(data)).decode("ascii")
        return encoded.rstrip("=") if int(flags) & 1 else encoded

    @staticmethod
    def decode(text, flags=0):
        text = text.decode() if isinstance(text, (bytes, bytearray)) else str(text)
        text += "=" * (-len(text) % 4)
        return (base64.urlsafe_b64decode if int(flags) & 8 else base64.b64decode)(text)


# ---------------------------------------------------------------- toasts, bulletins and sheets

def _truthy_stub():
    return _TruthyStub()


class _TruthyStub(JavaStub):
    def __bool__(self):
        return True


class Toast(Emulated):
    LENGTH_SHORT, LENGTH_LONG = 0, 1

    def __init__(self, *args):
        self._text = ""

    @staticmethod
    def makeText(context, text, *args):
        toast = Toast()
        toast._text = str(text)
        return toast

    def setText(self, text):
        self._text = str(text)

    def show(self):
        if self._text:
            _web.toast(self._text)


class _Bulletin:
    def __init__(self, text=""):
        self._text = text

    def show(self, *args):
        if self._text:
            _web.toast(self._text)
        return self

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return lambda *args: self


class BulletinFactory(Emulated):
    @staticmethod
    def of(*args):
        return BulletinFactory()

    global_ = of

    @staticmethod
    def canShowBulletin(*args):
        return True

    def __getattr__(self, name):
        if not name.startswith("create"):
            raise AttributeError(name)
        return lambda *args: _Bulletin("\n".join(
            str(arg) for arg in args if isinstance(arg, (str, StringBuilder)) and str(arg).strip()))


type.__setattr__(BulletinFactory, "global", staticmethod(lambda: BulletinFactory()))


class Dialog(Emulated):
    """android.app.Dialog and the bottom sheets: texts, fields and buttons of their views are drawn by the page."""

    BUTTON_POSITIVE, BUTTON_NEGATIVE, BUTTON_NEUTRAL = -1, -2, -3

    def __init__(self, *args):
        from ui.alert import AlertDialogBuilder
        self._builder = AlertDialogBuilder()
        self._is_showing = False
        self._builder.set_on_dismiss_listener(self._handle_dismiss)
        self._dismiss_listener = None

    def _handle_dismiss(self, dialog):
        self._is_showing = False
        listener = self._dismiss_listener
        if listener is not None:
            getattr(listener, "onDismiss", listener)(self)

    def setCustomView(self, view, *args):
        self._builder.set_view(view)
        return self

    setContentView = setView = setCustomView

    def setTitle(self, title, *args):
        self._builder.set_title(title)
        return self

    def setMessage(self, message):
        self._builder.set_message(message)
        return self

    def setItems(self, items, *args):
        listener = args[-1] if args else None
        self._builder.set_items(items, listener)
        return self

    def setOnDismissListener(self, listener):
        self._dismiss_listener = listener
        return self

    def show(self):
        self._is_showing = True
        self._builder.show()
        return self

    def create(self):
        return self

    def dismiss(self, *args):
        self._is_showing = False
        self._builder.dismiss()

    cancel = hide = dismiss

    def isShowing(self):
        return self._is_showing

    def getContext(self):
        import _tg
        return _tg._activity

    def getWindow(self):
        return JavaStub()

    def findViewById(self, *args):
        return None

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return (lambda *args: self) if name.startswith("set") else JavaStub()

    def __bool__(self):
        return True


class BottomSheet(Dialog):
    pass


class _BottomSheetBuilder(BottomSheet):
    def create(self):
        return self

    def getDismissRunnable(self):
        return self.dismiss


BottomSheet.Builder = _BottomSheetBuilder


class ItemOptions(Emulated):
    """The popup menu of Telegram: drawn as a list of items in a dialog."""

    def __init__(self):
        self._entries = []

    @staticmethod
    def makeOptions(*args):
        return ItemOptions()

    def add(self, *args):
        text = next((str(arg) for arg in args if isinstance(arg, (str, StringBuilder))), "")
        run = next((arg for arg in reversed(args) if callable(arg) or hasattr(arg, "run")), None)
        if text:
            self._entries.append((text, run))
        return self

    def addIf(self, condition, *args):
        return self.add(*args) if condition else self

    addChecked = addIf

    def show(self):
        if self._entries:
            from ui.alert import AlertDialogBuilder

            def choose(dialog, index):
                run = self._entries[index][1]
                if run is not None:
                    getattr(run, "run", run)()

            AlertDialogBuilder().set_items([text for text, _ in self._entries], choose).show()
        return self

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return lambda *args: self

    def __bool__(self):
        return True


# ---------------------------------------------------------------- org.telegram

class ChatObject(Emulated):
    @staticmethod
    def isChannel(chat, *args):
        return type(chat).__name__ in ("TL_channel", "TL_channelForbidden")

    @staticmethod
    def isMegagroup(chat, *args):
        return bool(ChatObject.isChannel(chat) and chat.megagroup)

    @staticmethod
    def isChannelAndNotMegaGroup(chat, *args):
        return ChatObject.isChannel(chat) and not chat.megagroup

    @staticmethod
    def isForum(chat, *args):
        return bool(getattr(chat, "forum", False))

    @staticmethod
    def isPublic(chat):
        return bool(getattr(chat, "username", None))

    @staticmethod
    def isNotInChat(chat):
        return bool(chat is None or getattr(chat, "left", False) or getattr(chat, "kicked", False))

    @staticmethod
    def isInChat(chat):
        return not ChatObject.isNotInChat(chat)

    @staticmethod
    def hasAdminRights(chat):
        return bool(chat is not None and (chat.creator or chat.admin_rights is not None))

    @staticmethod
    def getPublicUsername(chat, *args):
        return getattr(chat, "username", None)


class Theme(Emulated):
    @staticmethod
    def getColor(key, *args):
        return -1

    @staticmethod
    def isCurrentThemeDark():
        import js
        return bool(getattr(js, "isDarkTheme", True))


class Utilities(Emulated):
    class random(Emulated):
        @staticmethod
        def nextInt(bound=2 ** 31):
            return __import__("random").randrange(bound)

        @staticmethod
        def nextLong():
            return __import__("random").getrandbits(63)

        @staticmethod
        def nextFloat():
            return __import__("random").random()

    @staticmethod
    def MD5(text):
        import hashlib
        return hashlib.md5(str(text).encode()).hexdigest()

    @staticmethod
    def parseInt(text):
        import re
        found = re.search(r"-?\d+", str(text or ""))
        return int(found[0]) if found else 0

    parseLong = parseInt


class _Queue:
    def postRunnable(self, runnable, delay=0):
        _web.schedule(getattr(runnable, "run", runnable), delay)
        return True

    def cancelRunnable(self, runnable):
        pass


for _name in ("globalQueue", "stageQueue", "searchQueue", "pluginsQueue", "themeQueue", "cacheClearQueue",
              "externalNetworkQueue"):
    setattr(Utilities, _name, _Queue())


class FileLog(Emulated):
    @staticmethod
    def d(message, *args):
        _web.log("info", message)

    @staticmethod
    def e(message, *args):
        _web.log("warn", message)


# ---------------------------------------------------------------- com.exteragram.messenger

class _PluginEntry:
    """What PluginsController knows about a plugin."""

    def __init__(self, record):
        self._record = record

    def getId(self):
        return self._record.id

    def isEnabled(self):
        return True

    def hasSettings(self):
        return True

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        instance = self._record.instance
        field = name[3:4].lower() + name[4:] if name.startswith("get") else name
        value = getattr(instance, field, None)
        if value is None:
            return JavaStub()
        return (lambda *args: value) if name.startswith("get") else value


class _PluginMap(HashMap):
    """The page keeps plugin ids in lower case, while plugins ask for them as they are written."""

    def get(self, key, default=None):
        return super().get(str(key).lower(), default)

    __getitem__ = get

    def containsKey(self, key):
        return self.get(key) is not None


class PluginsController(Emulated):
    engines = HashMap()

    @staticmethod
    def getInstance():
        return PluginsController()

    @property
    def plugins(self):
        return _PluginMap({plugin_id: _PluginEntry(record) for plugin_id, record in _web.plugins.items()})

    def getPlugins(self):
        return self.plugins

    def getPlugin(self, plugin_id):
        return self.plugins.get(plugin_id)

    def isPluginEnabled(self, plugin_id):
        return str(plugin_id).lower() in _web.plugins

    def getPluginPath(self, plugin_id):
        return f"/storage/plugins/{plugin_id}.plugin"

    @staticmethod
    def openPluginSettings(plugin_id, *args):
        plugin_id = plugin_id if isinstance(plugin_id, str) else getattr(plugin_id, "id", None)
        _web.host_call("openPluginSettings", [plugin_id or _web.current_plugin_id()])

    @staticmethod
    def getPluginSetting(plugin_id, key, default=None):
        return _web.get_setting(plugin_id, key, default)

    @staticmethod
    def setPluginSetting(plugin_id, key, value):
        _web.set_setting(plugin_id, key, value)

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return JavaStub()


class PluginSettingsActivity(_javaemu.JavaStub):
    def __init__(self, plugin=None, *args):
        super().__init__()
        plugin_id = plugin if isinstance(plugin, str) else getattr(plugin, "id", None)
        object.__setattr__(self, "plugin_id", plugin_id if isinstance(plugin_id, str) else _web.current_plugin_id())

    def __bool__(self):
        return True


def present_fragment(fragment, *args):
    if isinstance(fragment, PluginSettingsActivity):
        PluginsController.openPluginSettings(fragment.plugin_id)
        return True
    dialog_id = getattr(fragment, "dialog_id", None)
    if dialog_id:
        _web.host_call("openChat", [_web.android_to_web(dialog_id)])
        return True
    return False


# ---------------------------------------------------------------- registration

def _extend(name, **attrs):
    """Adds classes to an emulated module, or creates one."""
    factory = _javaemu._EMULATED.get(name)

    def build():
        module = factory() if factory else _module_with(name)
        module.__dict__.update(attrs)
        return module

    _javaemu._EMULATED[name] = build


def _lang():
    return {
        "Integer": Integer, "Long": Long, "Short": Short, "Byte": Byte, "Float": Float, "Double": Double,
        "Boolean": Boolean, "String": String, "CharSequence": String, "System": System, "StringBuilder": StringBuilder,
        "Thread": JavaThread, "Math": JavaMath, "Class": ClassForName, "Exception": Exception,
        "Throwable": BaseException, "Object": JavaObject,
    }


_extend("java.lang", **_lang())
_extend("java.lang.reflect", Array=ReflectArray)
_extend("java.io", FileOutputStream=FileOutputStream, FileInputStream=FileInputStream)
_extend("java.nio", ByteBuffer=ByteBuffer)
_extend("java.util", LinkedHashMap=HashMap, TreeMap=HashMap)
_extend("java.util.concurrent", ConcurrentHashMap=HashMap, CopyOnWriteArrayList=ArrayList)
_extend("android.os", Handler=Handler, Looper=Looper, Build=Build, Environment=Environment, SystemClock=SystemClock,
        Bundle=Bundle)
_extend("android.net", Uri=Uri)
_extend("android.content", Intent=Intent)
_extend("androidx.core.content", FileProvider=FileProvider)
_extend("android.graphics", Color=Color)
_extend("android.text", TextUtils=TextUtils, SpannableStringBuilder=SpannableStringBuilder,
        SpannableString=SpannableStringBuilder, Html=Html)
_extend("android.util", TypedValue=TypedValue, Log=Log, Base64=Base64)
_extend("android.widget", Toast=Toast)
_extend("android.app", Dialog=Dialog)
_extend("org.telegram.messenger", ChatObject=ChatObject, Utilities=Utilities, FileLog=FileLog)
_extend("org.telegram.messenger.browser", Browser=Browser)
_extend("org.telegram.ui.ActionBar", BottomSheet=BottomSheet, Theme=Theme)
_extend("org.telegram.ui.Components", BulletinFactory=BulletinFactory, ItemOptions=ItemOptions,
        EditTextBoldCursor=_javaemu._views("EditText")["EditText"])
_extend("com.exteragram.messenger.plugins", PluginsController=PluginsController)
_extend("com.exteragram.messenger.plugins.ui", PluginSettingsActivity=PluginSettingsActivity)
