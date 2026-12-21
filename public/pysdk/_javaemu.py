# Emulates the Java side of exteraGram (Chaquopy packages, TLRPC objects, Android helpers)
# so that plugins written for Android can be imported and run in the browser.
# Anything not emulated resolves to a harmless stub instead of raising ImportError.

import importlib.abc
import importlib.machinery
import sys
import types

SDK_STUB_MODULES = {"file_utils", "intents", "dev_server", "elyxcore"}
JAVA_ROOTS = ("java", "javax", "android", "androidx", "org", "com", "de", "kotlin", "kotlinx", "dalvik", "me")


class JavaStub:
    """Stands in for any Java class, object or method that is not emulated."""

    def __init__(self, *args, **kwargs):
        object.__setattr__(self, "_attrs", {})

    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        attrs = object.__getattribute__(self, "_attrs")
        if name not in attrs:
            attrs[name] = JavaStub()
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


class StubClassMeta(type):
    def __getattr__(cls, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        value = _stub_class(name, cls.__module__ + "." + cls.__name__)
        setattr(cls, name, value)
        return value


def _stub_class(name, module="java"):
    return StubClassMeta(name, (JavaStub,), {"__module__": module})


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
        return list(self.keys())

    def entrySet(self):
        return list(self.items())


# ---------------------------------------------------------------- TLRPC

class TLObject:
    """A TL object with Android-style snake_case fields. Unknown fields read as None."""

    def __init__(_obj, /, **fields):
        _obj.__dict__.update(fields)

    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        return None

    def __repr__(self):
        return f"{type(self).__name__}({self.__dict__})"


_TL_HIERARCHY = {
    "Message": ["TL_message", "TL_messageService", "TL_messageEmpty"],
    "Peer": ["TL_peerUser", "TL_peerChat", "TL_peerChannel"],
    "InputPeer": ["TL_inputPeerUser", "TL_inputPeerChat", "TL_inputPeerChannel", "TL_inputPeerSelf",
                  "TL_inputPeerEmpty"],
    "Update": ["TL_updateNewMessage", "TL_updateNewChannelMessage", "TL_updateEditMessage",
               "TL_updateEditChannelMessage", "TL_updateDeleteMessages"],
    "Updates": ["TL_updates", "TL_updatesCombined", "TL_updateShortMessage", "TL_updateShortChatMessage",
                "TL_updateShort"],
    "User": ["TL_user", "TL_userEmpty"],
    "Chat": ["TL_chat", "TL_channel", "TL_chatEmpty"],
    "MessageReplyHeader": ["TL_messageReplyHeader"],
    "messages_Messages": ["TL_messages_messages", "TL_messages_messagesSlice", "TL_messages_channelMessages"],
    "MessageEntity": ["TL_messageEntityBold", "TL_messageEntityItalic", "TL_messageEntityCode",
                      "TL_messageEntityPre", "TL_messageEntityTextUrl", "TL_messageEntityStrike",
                      "TL_messageEntityUnderline", "TL_messageEntitySpoiler", "TL_messageEntityCustomEmoji"],
}


class TLRPCMeta(type):
    def __getattr__(cls, name):
        if name.startswith("__") and name.endswith("__"):
            raise AttributeError(name)
        base = TLObject
        for parent, children in _TL_HIERARCHY.items():
            if name in children:
                base = getattr(cls, parent)
                break
        value = type(name, (base,), {"__module__": "org.telegram.tgnet.TLRPC"})
        setattr(cls, name, value)
        return value


class TLRPC(metaclass=TLRPCMeta):
    pass


class TL_error(TLObject):
    pass


# ---------------------------------------------------------------- org.telegram.messenger emulation

class MessageObject:
    def __init__(self, account=0, message=None, *args, **kwargs):
        self.currentAccount = account
        self.messageOwner = message or TLRPC.TL_message()
        self.messageText = getattr(self.messageOwner, "message", "") or ""

    def getId(self):
        return self.messageOwner.id

    def getDialogId(self):
        return MessageObject.getDialogId_(self.messageOwner)

    def isOut(self):
        return bool(self.messageOwner.out)

    def isOutOwner(self):
        return bool(self.messageOwner.out)

    def getFromChatId(self):
        return MessageObject.getPeerId(self.messageOwner.from_id) or self.getDialogId()

    def getSenderId(self):
        return self.getFromChatId()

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


def _message_object_get_dialog_id(*args):
    # MessageObject.getDialogId(message) is static on Android, getDialogId() is an instance method
    if len(args) == 1 and isinstance(args[0], MessageObject):
        return MessageObject.getDialogId_(args[0].messageOwner)
    return MessageObject.getDialogId_(args[0] if args else None)


MessageObject.getDialogId = staticmethod(_message_object_get_dialog_id)


class _DialogObject:
    @staticmethod
    def isUserDialog(dialog_id):
        return dialog_id > 0

    @staticmethod
    def isChatDialog(dialog_id):
        return dialog_id < 0

    @staticmethod
    def isEncryptedDialog(dialog_id):
        return False


class _UserObject:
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


class _AndroidUtilities:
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


class _LocaleController:
    @staticmethod
    def getString(*args):
        return str(args[-1]) if args else ""

    @staticmethod
    def formatString(*args):
        return str(args[1]) if len(args) > 1 else ""

    @staticmethod
    def getInstance():
        return _LocaleController()


class _ApplicationLoader:
    applicationContext = JavaStub()
    applicationHandler = JavaStub()


class _UserConfig:
    selectedAccount = 0

    @staticmethod
    def getInstance(account=0):
        import _web
        return _web.UserConfigEmu()


class _MessagesController:
    @staticmethod
    def getInstance(account=0):
        import _web
        return _web.MessagesControllerEmu()


class _SendMessagesHelper:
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
    def jclass(name):
        return _stub_class(name.split(".")[-1].split("$")[-1], "java")

    def dynamic_proxy(*interfaces):
        return object

    def static_proxy(*args, **kwargs):
        return object

    def identity(value=None, *args, **kwargs):
        return value

    def jarray(element_type):
        return lambda values=(), *args: list(values)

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


_EMULATED = {
    "java": _java_module,
    "java.util": lambda: _module_with("java.util", ArrayList=ArrayList, HashMap=HashMap,
                                      List=ArrayList, Map=HashMap, LinkedList=ArrayList,
                                      HashSet=set, Collections=JavaStub()),
    "java.lang": lambda: _module_with("java.lang", Integer=int, Long=int, Boolean=bool, String=str,
                                      Double=float, Float=float, Runnable=object,
                                      Object=object, System=JavaStub(), Thread=JavaStub(),
                                      Class=_stub_class("Class")),
    "org.telegram.tgnet": lambda: _module_with("org.telegram.tgnet", TLRPC=TLRPC, TLObject=TLObject,
                                               ConnectionsManager=_stub_class("ConnectionsManager")),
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
        Utilities=_stub_class("Utilities"),
        FileLog=_stub_class("FileLog"),
        R=_stub_class("R"),
    ),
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
                                                       "dalvik", "kotlin", "kotlinx"):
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
