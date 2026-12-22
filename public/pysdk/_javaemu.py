# Emulates the Java side of exteraGram (Chaquopy packages, TLRPC objects, Android helpers)
# so that plugins written for Android can be imported and run in the browser.
# Anything not emulated resolves to a harmless stub instead of raising ImportError.

import importlib
import importlib.abc
import importlib.machinery
import sys
import types

import js

from _tl_schema import SCHEMA

SDK_STUB_MODULES = {"intents", "dev_server", "elyxcore"}
JAVA_ROOTS = ("java", "javax", "android", "androidx", "org", "com", "de", "kotlin", "kotlinx", "dalvik", "me", "cpb")


# Plugins climb to the parent or read to the end in a loop: a stub in place of the end would make it endless
_LOOP_ENDS = {
    "getSuperclass": None, "getParent": None, "getParentView": None, "getEnclosingClass": None, "getCause": None,
    "getBaseContext": None, "readLine": None, "poll": None, "read": -1, "indexOf": -1, "hasNext": False,
    "hasMoreElements": False, "moveToNext": False, "getNextEntry": None,
}


class JavaStub:
    """Stands in for any Java class, object or method that is not emulated."""

    def __init__(self, *args, **kwargs):
        object.__setattr__(self, "_attrs", {})

    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        attrs = object.__getattribute__(self, "_attrs")
        if name not in attrs:
            attrs[name] = _loop_end(name) if name in _LOOP_ENDS else JavaStub()
        return attrs[name]

    def __setattr__(self, name, value):
        object.__getattribute__(self, "_attrs")[name] = value

    def __call__(self, *args, **kwargs):
        return JavaStub()

    def __bool__(self):
        return False

    def __iter__(self):
        return iter(())

    def __len__(self):
        return 0

    def __int__(self):
        return 0

    def __float__(self):
        return 0.0

    def __index__(self):
        return 0

    def __str__(self):
        return ""

    def __repr__(self):
        return "<JavaStub>"

    def __eq__(self, other):
        return isinstance(other, JavaStub) or other is None

    def __hash__(self):
        return 0

    def __getitem__(self, item):
        return JavaStub()

    # Counts as zero in arithmetic: sizes and colors of views go nowhere
    def __add__(self, other):
        return other

    __radd__ = __or__ = __ror__ = __xor__ = __rxor__ = __add__

    def __sub__(self, other):
        return -other if isinstance(other, (int, float)) else JavaStub()

    def __rsub__(self, other):
        return other

    def __mul__(self, other):
        return 0

    __rmul__ = __and__ = __rand__ = __floordiv__ = __truediv__ = __mod__ = __lshift__ = __rshift__ = __mul__

    def __neg__(self):
        return 0

    __invert__ = __abs__ = __neg__

    def __lt__(self, other):
        return isinstance(other, (int, float)) and other > 0

    def __gt__(self, other):
        return isinstance(other, (int, float)) and other < 0

    def __le__(self, other):
        return not self > other

    def __ge__(self, other):
        return not self < other

    def __contains__(self, item):
        return False

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _loop_end(name):
    return lambda *args, **kwargs: _LOOP_ENDS[name]


class StubClassMeta(type):
    def __int__(cls):
        return 0

    __index__ = __len__ = __int__

    def __float__(cls):
        return 0.0

    def __iter__(cls):
        return iter(())

    def __or__(cls, other):
        return other if isinstance(other, int) else 0

    __ror__ = __add__ = __radd__ = __xor__ = __or__

    def __and__(cls, other):
        return 0

    __rand__ = __mul__ = __rmul__ = __and__

    def __sub__(cls, other):
        return -other if isinstance(other, (int, float)) else 0

    def __rsub__(cls, other):
        return other

    def __invert__(cls):
        return -1

    def __bool__(cls):
        return True

    def __getattr__(cls, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        value = _stub_class(name, cls.__module__ + "." + cls.__name__)
        setattr(cls, name, value)
        return value


def _stub_class(name, module="java"):
    return StubClassMeta(name, (JavaStub,), {"__module__": module})


class EmulatedMeta(type):
    """Members that an emulated class lacks resolve to stubs, as do whole classes that are not emulated."""

    def __getattr__(cls, name):
        if name.startswith("_"):
            raise AttributeError(name)
        if name == "getClass":
            return lambda: JavaClass(cls)
        value = _stub_class(name, f"{cls.__module__}.{cls.__name__}")
        setattr(cls, name, value)
        return value


class _GetClass:
    """getClass() works on objects and, as in Chaquopy, on classes."""

    def __get__(self, instance, owner):
        return lambda: JavaClass(owner)


class Emulated(metaclass=EmulatedMeta):
    getClass = _GetClass()

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return _loop_end(name) if name in _LOOP_ENDS else JavaStub()


class ReflectMember:
    """A method or a field found through Java reflection."""

    def __init__(self, cls, name):
        self._cls = cls
        self._name = name

    def getName(self):
        return self._name

    def getParameterTypes(self):
        return []

    def getParameterCount(self):
        return 0

    def getModifiers(self):
        return 1

    def getDeclaringClass(self):
        return JavaClass(self._cls)

    def setAccessible(self, *args):
        return True

    def invoke(self, target=None, args=None, *rest):
        if rest or not isinstance(args, (list, tuple, type(None))):
            args = (args, *rest)
        return getattr(self._cls if target is None else target, self._name)(*(args or ()))

    def get(self, target=None):
        return getattr(self._cls if target is None else target, self._name)

    getInt = getLong = getBoolean = getFloat = get

    def set(self, target, value):
        setattr(self._cls if target is None else target, self._name, value)

    setInt = setLong = setBoolean = setFloat = set


class JavaClass:
    """What getClass() returns for emulated objects."""

    def __init__(self, cls):
        self._cls = cls

    def _members(self, callables):
        # Classes that stand in for native code list their methods, everything else stays opaque
        if not getattr(self._cls, "_is_native_core", False):
            return []
        return [ReflectMember(self._cls, name) for name in dir(self._cls)
                if not name.startswith("_") and callable(getattr(self._cls, name)) == callables]

    def getDeclaredMethods(self):
        return self._members(True)

    getMethods = getDeclaredMethods

    def getDeclaredFields(self):
        return self._members(False)

    getFields = getDeclaredFields

    def _member(self, name, *types):
        if any(name in vars(base) for base in self._cls.__mro__):
            return ReflectMember(self._cls, name)
        return JavaStub()

    getDeclaredMethod = getMethod = getDeclaredField = getField = _member

    def getDeclaredConstructors(self):
        return []

    getConstructors = getInterfaces = getDeclaredConstructors

    def isAssignableFrom(self, other):
        return isinstance(other, JavaClass) and issubclass(other._cls, self._cls)

    def isPrimitive(self):
        return self._cls in (int, float, bool)

    def isInterface(self):
        return False

    def getClassLoader(self):
        return ClassLoader()

    def newInstance(self, *args):
        return self._cls()

    def getSimpleName(self):
        return self._cls.__name__

    def getName(self):
        return f"{self._cls.__module__}.{self._cls.__name__}"

    def getSuperclass(self):
        return JavaClass(self._cls.__mro__[1]) if len(self._cls.__mro__) > 1 else None

    def isInstance(self, obj):
        return isinstance(obj, self._cls)

    def __eq__(self, other):
        return isinstance(other, JavaClass) and other._cls is self._cls

    def __hash__(self):
        return hash(self._cls)

    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        return JavaStub()


def jclass(name):
    # "org.telegram.messenger.NotificationCenter$NotificationCenterDelegate"
    path, _, nested = str(name).partition("$")
    module_name, _, class_name = path.rpartition(".")
    try:
        value = getattr(importlib.import_module(module_name), class_name)
        for part in filter(None, nested.split("$")):
            value = getattr(value, part)
        return value
    except Exception:
        return _stub_class(str(name).split(".")[-1].split("$")[-1], "java")


def class_object(name):
    return JavaClass(jclass(name))


class ClassLoader(Emulated):
    """Compiled Android code has nothing to run on here. Known plugin cores are replaced with ones of our own."""

    def __init__(self, *args):
        pass

    def loadClass(self, name, *args):
        return class_object(name)

    findClass = loadClass

    def __bool__(self):
        return True


# ---------------------------------------------------------------- java collections

class ArrayList(list):
    def __init__(self, *args):
        if args and not isinstance(args[0], int):
            super().__init__(args[0])
        else:
            super().__init__()

    def add(self, *args):
        if len(args) == 2:
            self.insert(args[0], args[1])
        else:
            self.append(args[0])
        return True

    def addAll(self, items):
        self.extend(items)
        return True

    def get(self, index):
        return self[index]

    def set(self, index, value):
        self[index] = value

    def size(self):
        return len(self)

    def isEmpty(self):
        return len(self) == 0

    def contains(self, item):
        return item in self

    def toArray(self, *args):
        return list(self)

    def iterator(self):
        return iter(self)


class HashMap(dict):
    def put(self, key, value):
        self[key] = value

    def get(self, key, default=None):
        return super().get(key, default)

    def getOrDefault(self, key, default):
        return super().get(key, default)

    def containsKey(self, key):
        return key in self

    def remove(self, key):
        return self.pop(key, None)

    def size(self):
        return len(self)

    def isEmpty(self):
        return len(self) == 0

    def keySet(self):
        return ArrayList(self.keys())

    def entrySet(self):
        return list(self.items())

    def values(self):
        return ArrayList(super().values())


class LongSparseArray(HashMap):
    def indexOfKey(self, key):
        return list(self.keys()).index(key) if key in self else -1

    def keyAt(self, index):
        return list(self.keys())[index]

    def valueAt(self, index):
        return list(super().values())[index]

    def append(self, key, value):
        self[key] = value

    def delete(self, key):
        self.pop(key, None)


class JavaString(str):
    """Texts of messages are CharSequence objects on Android."""

    def toString(self):
        return str(self)

    def length(self):
        return len(self)

    def charAt(self, index):
        return self[index]

    def isEmpty(self):
        return not self


# ---------------------------------------------------------------- TLRPC

_schema = {}
for _line in SCHEMA.splitlines():
    _parts = _line.split("|")
    _schema[_parts[0]] = _parts


def _field_defaults(name):
    parts = _schema.get(name)
    if parts is None:
        return {}
    defaults = {field: ArrayList for field in parts[2].split(",") if field}
    defaults.update({field: int for field in parts[3].split(",") if field})
    defaults.update({field: bool for field in parts[4].split(",") if field})
    return defaults


class TLObject:
    """A TL object with Android-style snake_case fields. Unset numbers, flags and lists get the default
    values Java would give them, other unset fields read as None."""

    _defaults = {}

    def __init__(_obj, /, **fields):
        _obj.__dict__.update(fields)

    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        factory = type(self)._defaults.get(name)
        if factory is None:
            return None
        value = factory()
        if factory is ArrayList:
            self.__dict__[name] = value
        return value

    getClass = _GetClass()

    def __repr__(self):
        return f"{type(self).__name__}({self.__dict__})"


_PARENT_DEFAULTS = {
    "PhotoSize": {"w": int, "h": int, "size": int},
    "Document": {"size": int, "date": int, "attributes": ArrayList, "thumbs": ArrayList},
    "DocumentAttribute": {"w": int, "h": int, "duration": float},
}


class TLRPCMeta(type):
    def __getattr__(cls, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        parent = _schema[name][1] if name in _schema else ""
        base = getattr(cls, parent) if parent and parent != name else TLObject
        # Java objects have every field of their parent class, and unset numbers there are zeros
        defaults = {**base._defaults, **_PARENT_DEFAULTS.get(name, {}), **_field_defaults(name)}
        value = type(name, (base,), {"__module__": "org.telegram.tgnet.TLRPC", "_defaults": defaults})
        setattr(cls, name, value)
        return value


class TLRPC(metaclass=TLRPCMeta):
    pass


class _TLNamespaceMeta(type):
    """org.telegram.tgnet.tl.TL_account.updateStatus and similar resolve to the same classes as TLRPC."""

    def __getattr__(cls, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        for candidate in (name, f"{cls.__name__}_{name}", f"TL_{name}"):
            if candidate in _schema:
                return getattr(TLRPC, candidate)
        return getattr(TLRPC, name if name.startswith("TL_") else f"{cls.__name__}_{name}")


def tl_namespace(name):
    return _TLNamespaceMeta(name, (), {"__module__": "org.telegram.tgnet.tl"})


class TL_error(TLObject):
    pass


# ---------------------------------------------------------------- org.telegram.messenger emulation

_DOCUMENT_ATTRIBUTES = "TL_documentAttribute"


def document_attribute(document, name):
    for attribute in getattr(document, "attributes", None) or []:
        if type(attribute).__name__ == _DOCUMENT_ATTRIBUTES + name:
            return attribute
    return None


class MessageObject(Emulated):
    TYPE_TEXT = 0
    TYPE_PHOTO = 1
    TYPE_VOICE = 2
    TYPE_VIDEO = 3

    def __init__(self, account=0, message=None, *args, **kwargs):
        self.currentAccount = account
        self.messageOwner = message or TLRPC.TL_message()
        self.messageText = JavaString(getattr(self.messageOwner, "message", "") or "")
        self.caption = self.messageText if self.messageOwner.media is not None else None

    def getId(self):
        return self.messageOwner.id

    def isOut(self):
        return bool(self.messageOwner.out)

    def isOutOwner(self):
        return bool(self.messageOwner.out)

    def getFromChatId(self):
        return MessageObject.getPeerId(self.messageOwner.from_id) or self.getDialogId()

    def getSenderId(self):
        return self.getFromChatId()

    def getGroupId(self):
        return int(self.messageOwner.grouped_id or 0)

    def isUnread(self):
        return bool(self.messageOwner.unread)

    @property
    def replyMessageObject(self):
        header = self.messageOwner.reply_to
        reply_id = getattr(header, "reply_to_msg_id", None)
        if not reply_id:
            return None
        import _tg
        message = _tg.recent_messages.get((self.getDialogId(), int(reply_id)))
        return MessageObject(self.currentAccount, message) if message is not None else None

    # Media

    @property
    def _media(self):
        media = self.messageOwner.media
        webpage = getattr(media, "webpage", None)
        return webpage if webpage is not None else media

    @property
    def _photo(self):
        photo = getattr(self._media, "photo", None)
        return photo if type(photo).__name__ == "TL_photo" else None

    @property
    def photoThumbs(self):
        photo = self._photo
        if photo is not None:
            return ArrayList(photo.sizes or [])
        document = self.getDocument()
        return ArrayList(document.thumbs or []) if document is not None else None

    @property
    def photoThumbsObject(self):
        return self._photo or self.getDocument()

    def getDocument(self):
        document = getattr(self._media, "document", None)
        return document if type(document).__name__ == "TL_document" else None

    def _attribute(self, name):
        return document_attribute(self.getDocument(), name)

    def isPhoto(self):
        return self._photo is not None and type(self.messageOwner.media).__name__ == "TL_messageMediaPhoto"

    def isVoice(self):
        audio = self._attribute("Audio")
        return bool(audio and audio.voice)

    def isMusic(self):
        audio = self._attribute("Audio")
        return bool(audio and not audio.voice)

    def isRoundVideo(self):
        video = self._attribute("Video")
        return bool(video and video.round_message)

    def isSticker(self):
        document = self.getDocument()
        return bool(self._attribute("Sticker")) and document.mime_type == "image/webp"

    def isAnimatedSticker(self):
        return bool(self._attribute("Sticker")) and not self.isSticker()

    def isAnyKindOfSticker(self):
        return bool(self._attribute("Sticker"))

    def isGif(self):
        return bool(self._attribute("Animated")) and not self._attribute("Sticker")

    def isVideo(self):
        return bool(self._attribute("Video")) and not (self.isRoundVideo() or self.isGif()
                                                       or self._attribute("Sticker"))

    def isDocument(self):
        return self.getDocument() is not None

    def getMimeType(self):
        document = self.getDocument()
        return document.mime_type if document is not None else ("image/jpeg" if self._photo is not None else "")

    def getDocumentName(self):
        attribute = self._attribute("Filename")
        return attribute.file_name if attribute else ""

    def getFileName(self):
        import _tg
        return _tg.file_name_for(self.getDocument() or self._photo)

    def getStickerEmoji(self):
        attribute = self._attribute("Sticker") or self._attribute("CustomEmoji")
        return attribute.alt if attribute else None

    @staticmethod
    def getPeerId(peer):
        if peer is None:
            return 0
        if getattr(peer, "user_id", None):
            return peer.user_id
        if getattr(peer, "chat_id", None):
            return -peer.chat_id
        if getattr(peer, "channel_id", None):
            return -peer.channel_id
        return 0

    @staticmethod
    def getDialogId_(message):
        if message is None:
            return 0
        if getattr(message, "dialog_id", None):
            return message.dialog_id
        return MessageObject.getPeerId(getattr(message, "peer_id", None))


class _DialogIdAccessor:
    """MessageObject.getDialogId(message) is static on Android, getDialogId() is an instance method."""

    def __get__(self, instance, owner):
        def getDialogId(*args):
            target = args[0] if args else instance
            if isinstance(target, MessageObject):
                target = target.messageOwner
            return MessageObject.getDialogId_(target)

        return getDialogId


MessageObject.getDialogId = _DialogIdAccessor()


class _DialogObject(Emulated):
    @staticmethod
    def isUserDialog(dialog_id):
        return dialog_id > 0

    @staticmethod
    def isChatDialog(dialog_id):
        return dialog_id < 0

    @staticmethod
    def isEncryptedDialog(dialog_id):
        return False


class _UserObject(Emulated):
    @staticmethod
    def getUserName(user):
        if user is None:
            return ""
        return " ".join(filter(None, [user.first_name, user.last_name])) or (user.username or "")

    @staticmethod
    def getFirstName(user, *args):
        return (user.first_name or user.username or "") if user else ""

    @staticmethod
    def isUserSelf(user):
        return bool(user and user.self)

    @staticmethod
    def getPublicUsername(user, *args):
        return user.username if user else None


class _AndroidUtilities(Emulated):
    density = 3.0
    statusBarHeight = 72
    TYPEFACE_ROBOTO_MEDIUM = "fonts/rmedium.ttf"

    class displaySize(Emulated):
        x, y = 1080, 2340

    @staticmethod
    def openSharing(fragment, url):
        _AndroidUtilities.addToClipboard(url)

    @staticmethod
    def cancelRunOnUIThread(runnable):
        pass

    @staticmethod
    def runOnUIThread(runnable, delay=0):
        import _web
        fn = runnable.run if hasattr(runnable, "run") else runnable
        _web.schedule(fn, delay)

    @staticmethod
    def addToClipboard(text):
        import _web
        _web.host_call("copyToClipboard", [str(text)])
        return True

    @staticmethod
    def dp(value):
        return int(value * 3)


class _Locale:
    def __init__(self, language=None, country=""):
        tag = language or str(getattr(js.navigator, "language", "") or "en")
        self._language, _, region = tag.replace("_", "-").partition("-")
        self._country = country or region

    def getLanguage(self):
        return self._language.lower()

    def getCountry(self):
        return self._country.upper()

    def toLanguageTag(self):
        return "-".join(filter(None, (self.getLanguage(), self.getCountry())))

    def getDisplayLanguage(self, *args):
        return self.getLanguage()

    toString = __str__ = toLanguageTag

    @staticmethod
    def getDefault(*args):
        return _Locale()


_Locale.ENGLISH = _Locale.US = _Locale.ROOT = _Locale("en", "US")


class _LocaleInfo:
    def __init__(self):
        self.shortName = self.pluralLangCode = self.baseLangCode = _Locale().getLanguage()
        self.name = self.nameEnglish = self.shortName

    def getLangCode(self):
        return self.shortName


class _LocaleController(Emulated):
    isRTL = False

    @staticmethod
    def getCurrentLocale():
        return _Locale()

    @staticmethod
    def getCurrentLocaleInfo():
        return _LocaleInfo()

    @staticmethod
    def getLocaleStringIso639():
        return _Locale().getLanguage()

    @staticmethod
    def getSystemLocaleStringIso639():
        return _Locale().getLanguage()

    @staticmethod
    def formatDate(date):
        import datetime
        return datetime.datetime.fromtimestamp(int(date)).strftime("%d.%m.%Y")

    @staticmethod
    def getString(*args):
        return str(args[-1]) if args else ""

    @staticmethod
    def formatString(*args):
        return str(args[1]) if len(args) > 1 else ""

    @staticmethod
    def getInstance():
        return _LocaleController()


class _ClipboardManager:
    def setPrimaryClip(self, clip):
        _AndroidUtilities.addToClipboard(getattr(clip, "text", clip))


class _ClipData:
    def __init__(self, label="", text=""):
        self.label = label
        self.text = text

    @staticmethod
    def newPlainText(label, text):
        return _ClipData(label, text)


class _Context(JavaStub, metaclass=StubClassMeta):
    CLIPBOARD_SERVICE = "clipboard"
    VIBRATOR_SERVICE = "vibrator"

    def getSystemService(self, name):
        return _ClipboardManager() if name == "clipboard" else JavaStub()

    def _dir(self, name):
        import _tg
        folder = _tg.File("/storage", name)
        folder.mkdirs()
        return folder

    def getFilesDir(self):
        return self._dir("files")

    def getCacheDir(self):
        return self._dir("cache")

    getCodeCacheDir = getExternalCacheDir = getCacheDir

    def getExternalFilesDir(self, *args):
        return self._dir("files")

    def getDir(self, name, *args):
        return self._dir(str(name))

    def getApplicationContext(self):
        return self

    def getPackageName(self):
        return "com.exteragram.messenger"

    def getClassLoader(self):
        return ClassLoader()

    def __bool__(self):
        return True

    def __eq__(self, other):
        return self is other

    def __hash__(self):
        return id(self)


class _ApplicationLoaderMeta(type):
    @property
    def mainInterfacePaused(cls):
        import _tg
        return not _tg.state["visible"]

    isScreenOn = True


class _ApplicationLoader(metaclass=_ApplicationLoaderMeta):
    applicationContext = _Context()
    applicationHandler = JavaStub()

    @staticmethod
    def isNetworkOnline():
        return True

    @staticmethod
    def getFilesDirFixed():
        return _ApplicationLoader.applicationContext.getFilesDir()


class _UserConfig(Emulated):
    selectedAccount = 0
    MAX_ACCOUNT_COUNT = 1
    MAX_ACCOUNT_DEFAULT_COUNT = 1

    @staticmethod
    def getInstance(account=0):
        import _web
        return _web.UserConfigEmu()


class _MessagesController(Emulated):
    @staticmethod
    def getInstance(account=0):
        import _web
        return _web.MessagesControllerEmu()


class _SendMessagesHelper(Emulated):
    @staticmethod
    def getInstance(account=0):
        import _web
        return _web.SendMessagesHelperEmu()

    class SendMessageParams(TLObject):
        @staticmethod
        def of(*args):
            params = _SendMessagesHelper.SendMessageParams()
            if args:
                params.message = args[0]
            if len(args) > 1:
                params.peer = args[1]
            return params


class _StubModule(types.ModuleType):
    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        value = _stub_class(name, self.__name__)
        setattr(self, name, value)
        return value


def _module_with(name, **attrs):
    module = _StubModule(name)
    module.__path__ = []
    module.__dict__.update(attrs)
    return module


def _java_module():
    class ProxyBase:
        def __init__(self, *args, **kwargs):
            super().__init__()

    def dynamic_proxy(*interfaces):
        return ProxyBase

    def static_proxy(*args, **kwargs):
        return ProxyBase

    def identity(value=None, *args, **kwargs):
        return value

    def jarray(element_type):
        def create(values=(), *args):
            return [None] * values if isinstance(values, int) else list(values)

        return create

    def cast(cls, obj):
        return obj

    def method(*args, **kwargs):
        return lambda fn: fn

    return _module_with(
        "java",
        jclass=jclass,
        dynamic_proxy=dynamic_proxy,
        static_proxy=static_proxy,
        jarray=jarray,
        cast=cast,
        detach=identity,
        jboolean=identity, jbyte=identity, jchar=identity, jshort=identity,
        jint=identity, jlong=identity, jfloat=identity, jdouble=identity,
        jvoid=None,
        Override=method, constructor=method, method=method,
    )


def _lazy(module_name, attribute):
    return getattr(importlib.import_module(module_name), attribute)


# ---------------------------------------------------------------- views

class View(JavaStub):
    """Keeps only what a dialog needs: texts, hints and children. Everything else is ignored."""

    def __init__(self, *args, **kwargs):
        super().__init__()
        object.__setattr__(self, "children", [])
        object.__setattr__(self, "text", "")
        object.__setattr__(self, "hint", "")
        object.__setattr__(self, "checked", False)
        object.__setattr__(self, "click_listener", None)

    def addView(self, child, *args):
        self.children.append(child)

    def removeAllViews(self):
        self.children.clear()

    def setText(self, text, *args):
        object.__setattr__(self, "text", "" if text is None else str(text))

    def append(self, text):
        self.setText(self.text + str(text))

    def getText(self):
        return JavaString(self.text)

    def length(self):
        return len(self.text)

    def setHint(self, hint):
        object.__setattr__(self, "hint", str(hint or ""))

    def setChecked(self, checked):
        object.__setattr__(self, "checked", bool(checked))

    def getChildCount(self):
        return len(self.children)

    def getChildAt(self, index):
        return self.children[index] if 0 <= index < len(self.children) else None

    def removeView(self, child):
        if child in self.children:
            self.children.remove(child)

    def setOnClickListener(self, listener):
        object.__setattr__(self, "click_listener", listener)

    def performClick(self):
        listener = self.click_listener
        if listener is not None:
            getattr(listener, "onClick", listener)(self)
        return True

    def getContext(self):
        import _tg
        return _tg._activity

    def isChecked(self):
        return self.checked

    def post(self, runnable, *args):
        _AndroidUtilities.runOnUIThread(runnable)
        return True

    postDelayed = post

    def walk(self):
        yield self
        for child in self.children:
            if isinstance(child, View):
                yield from child.walk()

    def __bool__(self):
        return True

    def __eq__(self, other):
        return self is other

    def __hash__(self):
        return id(self)


class _ViewMeta(StubClassMeta):
    pass


def _views(*names):
    return {name: _ViewMeta(name, (View,), {"__module__": "android.widget"}) for name in names}


_EMULATED = {
    "java": _java_module,
    "java.util": lambda: _module_with("java.util", ArrayList=ArrayList, HashMap=HashMap,
                                      List=ArrayList, Map=HashMap, LinkedList=ArrayList,
                                      HashSet=set, Collections=JavaStub(), Locale=_Locale),
    "java.lang": lambda: _module_with("java.lang", Integer=int, Long=int, Boolean=bool, String=str,
                                      Double=float, Float=float, Runnable=Emulated,
                                      Object=Emulated, System=JavaStub(), Thread=JavaStub(), CharSequence=str,
                                      Class=_stub_class("Class")),
    "java.io": lambda: _module_with("java.io", File=_lazy("_tg", "File")),
    "android.content": lambda: _module_with("android.content", Context=_Context, ClipData=_ClipData),
    "android.widget": lambda: _module_with("android.widget", **_views(
        "LinearLayout", "FrameLayout", "RelativeLayout", "ScrollView", "TextView", "EditText", "Button", "ImageView",
        "CheckBox", "Switch", "HorizontalScrollView", "GridLayout")),
    "android.view": lambda: _module_with("android.view", View=_ViewMeta("View", (View,), {
        "__module__": "android.view", "VISIBLE": 0, "INVISIBLE": 4, "GONE": 8,
        "OnClickListener": Emulated, "OnLongClickListener": Emulated, "OnTouchListener": Emulated,
    })),
    "dalvik.system": lambda: _module_with(
        "dalvik.system", DexClassLoader=ClassLoader, InMemoryDexClassLoader=ClassLoader, PathClassLoader=ClassLoader),
    "com.textanimation": lambda: _module_with(
        "com.textanimation", TextAnimationCore=_lazy("_cores", "TextAnimationCore")),
    "cpb": lambda: _module_with("cpb", CpbNative=_lazy("_cores", "CpbNative")),
    "org.telegram.tgnet": lambda: _module_with("org.telegram.tgnet", TLRPC=TLRPC, TLObject=TLObject,
                                               ConnectionsManager=_lazy("_tg", "ConnectionsManager")),
    "org.telegram.tgnet.tl": lambda: _module_with("org.telegram.tgnet.tl", **{
        name: tl_namespace(name) for name in (
            "TL_account", "TL_stories", "TL_bots", "TL_stars", "TL_payments", "TL_phone", "TL_stats", "TL_update",
            "TL_channels", "TL_messages", "TL_users", "TL_contacts",
        )
    }),
    "org.telegram.messenger": lambda: _module_with(
        "org.telegram.messenger",
        MessageObject=MessageObject,
        DialogObject=_DialogObject,
        UserObject=_UserObject,
        AndroidUtilities=_AndroidUtilities,
        LocaleController=_LocaleController,
        ApplicationLoader=_ApplicationLoader,
        UserConfig=_UserConfig,
        MessagesController=_MessagesController,
        SendMessagesHelper=_SendMessagesHelper,
        NotificationCenter=_lazy("_tg", "NotificationCenter"),
        FileLoader=_lazy("_tg", "FileLoader"),
        ImageLocation=_lazy("_tg", "ImageLocation"),
        MediaDataController=_lazy("_tg", "MediaDataController"),
        Utilities=_stub_class("Utilities"),
        FileLog=_stub_class("FileLog"),
        R=_stub_class("R"),
    ),
    "org.telegram.ui.ActionBar": lambda: _module_with(
        "org.telegram.ui.ActionBar", AlertDialog=_lazy("ui.alert", "AlertDialog")),
    "org.telegram.ui": lambda: _module_with("org.telegram.ui", ChatActivity=_lazy("_tg", "ChatActivity"),
                                            LaunchActivity=_lazy("_tg", "LaunchActivity")),
}


class JavaFinder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, fullname, path=None, target=None):
        root = fullname.split(".")[0]
        if root in SDK_STUB_MODULES or fullname.startswith("extera_utils."):
            return importlib.machinery.ModuleSpec(fullname, self, is_package=True)
        if root not in JAVA_ROOTS:
            return None
        # A real Python package (e.g. installed with micropip) wins over the emulation
        if fullname not in _EMULATED and root not in ("java", "android", "androidx", "org", "com", "de",
                                                       "dalvik", "kotlin", "kotlinx", "cpb"):
            return None
        return importlib.machinery.ModuleSpec(fullname, self, is_package=True)

    def create_module(self, spec):
        factory = _EMULATED.get(spec.name)
        if factory:
            module = factory()
        else:
            module = _StubModule(spec.name)
            module.__path__ = []
        return module

    def exec_module(self, module):
        pass


def install():
    if not any(isinstance(finder, JavaFinder) for finder in sys.meta_path):
        sys.meta_path.insert(0, JavaFinder())
    importlib.import_module("_javalib")
