# Telegram side of the emulation: real TL objects from the client, requests, notifications, dialogs and files.

import base64
import os
from collections import OrderedDict

import _web
from _javaemu import (
    ArrayList, Emulated, HashMap, JavaClass, JavaString, JavaStub, LongSparseArray, MessageObject, TLObject, TLRPC, _Context,
    document_attribute,
)

SAFE_INTEGER = 2 ** 53 - 1
MAX_RECENT_MESSAGES = 1500
FILES_DIR = "/files"
REQUEST_TIMEOUT = 20

state = {"visible": True, "chatId": None, "draft": ""}


class LazyEntities(dict):
    """Users and chats come by the thousand, and plugins look at a few: JSON turns into objects on first access."""

    def _unpack(self, key, value):
        if isinstance(value, dict):
            value = to_tl(value)
            super().__setitem__(key, value)
        return value

    def __getitem__(self, key):
        return self._unpack(key, super().__getitem__(key))

    def get(self, key, default=None):
        value = super().get(key, default)
        return self._unpack(key, value) if key in self else value

    def values(self):
        return [self[key] for key in list(self)]

    def items(self):
        return [(key, self[key]) for key in list(self)]

    def put(self, entity):
        is_raw = isinstance(entity, dict)
        entity_id = entity.get("id") if is_raw else entity.id
        if isinstance(entity_id, dict):
            entity_id = int(entity_id["$n"])
        # "Min" objects come without the contact flag and the name of the user in the address book
        if entity.get("min") if is_raw else entity.min:
            known = super().get(entity_id)
            if known is not None and not (known.get("min") if isinstance(known, dict) else known.min):
                return
        self[entity_id] = entity


tl_users = LazyEntities()
tl_chats = LazyEntities()
dialogs = LongSparseArray()
dialogs_read_inbox_max = HashMap()
recent_messages = OrderedDict()
_announced = OrderedDict()


# ---------------------------------------------------------------- TL <-> JSON

def to_tl(value):
    if isinstance(value, list):
        return ArrayList([to_tl(item) for item in value])
    if not isinstance(value, dict):
        return value
    if "$b" in value:
        return base64.b64decode(value["$b"])
    if "$n" in value:
        return int(value["$n"])
    name = value.get("_")
    if not name:
        return None
    obj = getattr(TLRPC, name)()
    fields = obj.__dict__
    for key, item in value.items():
        if key != "_":
            fields[key] = to_tl(item)
    if name == "TL_photo":
        # A photo size alone has to be enough to find the file, as on Android
        for size in fields.get("sizes") or []:
            size.__dict__["_photo"] = obj
    return obj


def from_tl(value):
    if value is None or isinstance(value, (bool, str, float)):
        return value
    if isinstance(value, int):
        return value if -SAFE_INTEGER <= value <= SAFE_INTEGER else str(value)
    if isinstance(value, (bytes, bytearray)):
        return {"$b": base64.b64encode(bytes(value)).decode("ascii")}
    if isinstance(value, TLObject):
        result = {"_": type(value).__name__}
        for key, item in value.__dict__.items():
            if key.startswith("_") or item is None or isinstance(item, JavaStub):
                continue
            result[key] = from_tl(item)
        return result
    if isinstance(value, (list, tuple, set)):
        return [from_tl(item) for item in value]
    return None


def is_basic_group(chat_id):
    return type(tl_chats.get(int(chat_id))).__name__ in ("TL_chat", "TL_chatForbidden")


def remember(users=None, chats=None):
    for user in users or []:
        tl_users.put(user)
    for chat in chats or []:
        tl_chats.put(chat)


def prepare_message(message):
    """Adds the fields that Android keeps in a message besides the ones from the server."""
    fields = message.__dict__
    if not fields.get("dialog_id"):
        fields["dialog_id"] = MessageObject.getPeerId(message.peer_id)
    dialog_id = fields["dialog_id"]
    if fields.get("message") is None:
        fields["message"] = ""
    if message.from_id is None and dialog_id > 0:
        fields["from_id"] = TLRPC.TL_peerUser(
            user_id=int(_web.me.get("id") or 0) if message.out else dialog_id)
    fields.setdefault("unread", not message.out and message.id > int(dialogs_read_inbox_max.get(dialog_id, 0)))
    if dialog_id and message.id:
        recent_messages[(dialog_id, message.id)] = message
        recent_messages.move_to_end((dialog_id, message.id))
        while len(recent_messages) > MAX_RECENT_MESSAGES:
            recent_messages.popitem(last=False)
    return message


# ---------------------------------------------------------------- requests

def _prepare_response(result):
    if result is True:
        return TLRPC.TL_boolTrue()
    if result is False:
        return TLRPC.TL_boolFalse()
    response = to_tl(result)
    if isinstance(response, list):
        return TLRPC.Vector(objects=response)
    if response is None:
        return TLRPC.TL_boolTrue()
    fields = response.__dict__
    remember(fields.get("users"), fields.get("chats"))
    if type(response).__name__.startswith("TL_messages_"):
        for message in fields.get("messages") or []:
            if isinstance(message, TLObject):
                prepare_message(message)
    return response


def request(tl_request, fn=None):
    name = type(tl_request).__name__

    def done(result, error):
        error = error or (result or {}).get("error")
        if error:
            _web.log("warn", f"{name}: {error}")
            if fn:
                fn(None, TLRPC.TL_error(code=400, text=str(error)))
        elif fn:
            fn(_prepare_response((result or {}).get("result")), None)

    _web.host_call("invokeTl", [from_tl(tl_request)], done)


def request_sync(tl_request, timeout=REQUEST_TIMEOUT):
    """Waits for the response. Returns None on errors or when waiting is impossible in this browser."""
    import threading

    import _compat
    done = threading.Event()
    box = {}

    def callback(response, error):
        box["response"] = response
        done.set()

    request(tl_request, callback)
    try:
        done.wait(timeout)
    except _compat.ThreadsUnsupported:
        return None
    return box.get("response")


def find_message(dialog_id, message_id):
    key = (int(dialog_id), int(message_id))
    if key in recent_messages:
        return recent_messages[key]
    ids = ArrayList([TLRPC.TL_inputMessageID(id=int(message_id))])
    if dialog_id < 0 and not is_basic_group(-dialog_id):
        tl_request = TLRPC.TL_channels_getMessages(channel=input_channel(-dialog_id), id=ids)
    else:
        tl_request = TLRPC.TL_messages_getMessages(id=ids)
    request_sync(tl_request, 5)
    return recent_messages.get(key)


def input_channel(channel_id):
    return TLRPC.TL_inputChannel(channel_id=int(channel_id), access_hash=0)


def input_user(user):
    user_id = user if isinstance(user, int) else (getattr(user, "id", None) or getattr(user, "user_id", 0))
    if int(user_id) == int(_web.me.get("id") or 0):
        return TLRPC.TL_inputUserSelf()
    return TLRPC.TL_inputUser(user_id=int(user_id), access_hash=0)


class ConnectionsManager(Emulated):
    RequestFlagFailOnServerErrors = 2
    RequestFlagInvokeAfter = 64

    @staticmethod
    def getInstance(account=0):
        return ConnectionsManager()

    def sendRequest(self, tl_request, delegate=None, *args):
        run = getattr(delegate, "run", delegate)
        request(tl_request, run if callable(run) else None)
        return 1

    def getCurrentTime(self):
        import time
        return int(time.time())

    def __getattr__(self, name):
        return JavaStub()


# ---------------------------------------------------------------- notifications

class _NotificationCenterMeta(type):
    _count = 0

    def __getattr__(cls, name):
        if name.startswith("_"):
            raise AttributeError(name)
        _NotificationCenterMeta._count += 1
        setattr(cls, name, _NotificationCenterMeta._count)
        return _NotificationCenterMeta._count


class NotificationCenter(metaclass=_NotificationCenterMeta):
    class NotificationCenterDelegate:
        def didReceivedNotification(self, id, account, args):
            pass

    observers = []

    @staticmethod
    def getInstance(account=0):
        return _notification_center

    @staticmethod
    def getGlobalInstance():
        return _notification_center

    def addObserver(self, observer, notification_id):
        entry = (_web.current_plugin_id(), observer, notification_id)
        if entry not in NotificationCenter.observers:
            NotificationCenter.observers.append(entry)

    def removeObserver(self, observer, notification_id):
        NotificationCenter.observers = [
            entry for entry in NotificationCenter.observers
            if entry[1] is not observer or entry[2] != notification_id
        ]

    def postNotificationName(self, notification_id, *args):
        for plugin_id, observer, wanted_id in list(NotificationCenter.observers):
            if wanted_id != notification_id:
                continue
            with _web.plugin_scope(plugin_id):
                try:
                    observer.didReceivedNotification(notification_id, 0, ArrayList(args))
                except Exception:
                    _web.log_exception("didReceivedNotification: ")

    postNotificationNameOnUIThread = postNotificationName

    def __getattr__(self, name):
        return JavaStub()


_notification_center = NotificationCenter()


def remove_plugin_observers(plugin_id):
    NotificationCenter.observers = [entry for entry in NotificationCenter.observers if entry[0] != plugin_id]


# ---------------------------------------------------------------- updates

def _announce(message):
    key = (message.dialog_id, message.id)
    if key in _announced:
        return
    _announced[key] = True
    while len(_announced) > MAX_RECENT_MESSAGES:
        _announced.popitem(last=False)
    _notification_center.postNotificationName(
        NotificationCenter.didReceiveNewMessages, message.dialog_id, ArrayList([MessageObject(0, message)]), False, 0)


def _touch_dialog(message):
    dialog = dialogs.get(message.dialog_id)
    if dialog is None:
        dialog = TLRPC.TL_dialog(id=message.dialog_id, unread_count=0, read_inbox_max_id=0,
                                 peer=message.peer_id, top_message=message.id)
        dialogs[message.dialog_id] = dialog
    dialog.top_message = max(int(dialog.top_message or 0), int(message.id or 0))
    dialog.last_message_date = message.date
    if message.out:
        dialog.unread_count = 0
        dialog.read_inbox_max_id = max(int(dialog.read_inbox_max_id or 0), int(message.id or 0))
        dialogs_read_inbox_max[message.dialog_id] = dialog.read_inbox_max_id
    else:
        dialog.unread_count = int(dialog.unread_count or 0) + 1


def _short_to_message(update):
    is_group = type(update).__name__ == "TL_updateShortChatMessage"
    fields = {key: value for key, value in update.__dict__.items()
              if key not in ("user_id", "chat_id", "from_id", "pts", "pts_count", "flags")}
    fields["peer_id"] = TLRPC.TL_peerChat(chat_id=update.chat_id) if is_group \
        else TLRPC.TL_peerUser(user_id=update.user_id)
    fields["from_id"] = TLRPC.TL_peerUser(user_id=update.from_id) if is_group else None
    return TLRPC.TL_message(**fields)


def process_update(update):
    name = type(update).__name__

    if name in ("TL_updateShortMessage", "TL_updateShortChatMessage"):
        message = prepare_message(_short_to_message(update))
        _new_message(TLRPC.TL_updateNewMessage(message=message, pts=update.pts, pts_count=update.pts_count))
        return

    if name in ("TL_updateNewMessage", "TL_updateNewChannelMessage"):
        prepare_message(update.message)
        _new_message(update)
        return

    if name in ("TL_updateEditMessage", "TL_updateEditChannelMessage"):
        prepare_message(update.message)
        _deliver_hooks(update)
        _notification_center.postNotificationName(
            NotificationCenter.replaceMessagesObjects, update.message.dialog_id,
            ArrayList([MessageObject(0, update.message)]))
        return

    _deliver_hooks(update)

    if name in ("TL_updateDeleteMessages", "TL_updateDeleteChannelMessages"):
        _notification_center.postNotificationName(
            NotificationCenter.messagesDeleted, ArrayList(update.messages), int(update.channel_id or 0), False)
    elif name in ("TL_updateReadHistoryInbox", "TL_updateReadChannelInbox"):
        dialog_id = -update.channel_id if update.channel_id else MessageObject.getPeerId(update.peer)
        set_dialog({"id": dialog_id, "unread": update.still_unread_count, "readInbox": update.max_id})


def _new_message(update):
    message = update.message
    is_new = (message.dialog_id, message.id) not in _announced
    if is_new:
        _touch_dialog(message)
    _deliver_hooks(update, message)
    _announce(message)


def _short_update(message):
    common = {
        "id": message.id, "message": message.message, "date": message.date, "out": message.out,
        "mentioned": message.mentioned, "silent": message.silent, "entities": message.entities,
        "reply_to": message.reply_to, "fwd_from": message.fwd_from, "via_bot_id": message.via_bot_id,
        "pts": 0, "pts_count": 0,
    }
    if type(message).__name__ != "TL_message" or message.media is not None:
        return None
    if message.dialog_id > 0:
        return TLRPC.TL_updateShortMessage(user_id=message.dialog_id, **common)
    if type(message.peer_id).__name__ == "TL_peerChat":
        return TLRPC.TL_updateShortChatMessage(
            chat_id=message.peer_id.chat_id, from_id=MessageObject.getPeerId(message.from_id), **common)
    return None


def _deliver_hooks(update, message=None):
    """The server sends the same message as a short update or within a container, so plugins hook either form."""
    name = type(update).__name__
    delivered = set()

    def deliver(hook_name, method, payload):
        for record in _web._plugins_with_hook(hook_name):
            if record.id in delivered or record.instance is None:
                continue
            delivered.add(record.id)
            with _web.plugin_scope(record.id):
                try:
                    getattr(record.instance, method)(hook_name, 0, payload)
                except Exception:
                    _web.log_exception(f"{hook_name}: ")

    short = _short_update(message) if message is not None else None
    if short is not None:
        deliver(type(short).__name__, "on_updates_hook", short)
    deliver(name, "on_update_hook", update)

    if _web._plugins_with_hook("TL_updates"):
        related = [tl_users.get(message.from_id.user_id)] \
            if message is not None and getattr(message.from_id, "user_id", None) else []
        chat = tl_chats.get(-message.dialog_id) if message is not None and message.dialog_id < 0 else None
        deliver("TL_updates", "on_updates_hook", TLRPC.TL_updates(
            updates=ArrayList([update]), users=ArrayList([user for user in related if user]),
            chats=ArrayList([chat] if chat else []), date=getattr(message, "date", 0) or 0, seq=0))


def handle_sent(message):
    """A message sent from this client: the server confirms it without the text, so it comes from the page."""
    tl_message = prepare_message(_web.build_message(message))
    if (tl_message.dialog_id, tl_message.id) in _announced:
        return
    _touch_dialog(tl_message)
    _announce(tl_message)


# ---------------------------------------------------------------- state of the client

def set_dialog(data):
    dialog_id = data["id"]
    dialog = dialogs.get(dialog_id)
    if dialog is None:
        dialog = TLRPC.TL_dialog(id=dialog_id, peer=_web.peer_for_web(_web.android_to_web(dialog_id)))
        dialogs[dialog_id] = dialog
    if data.get("unread") is not None:
        dialog.unread_count = int(data["unread"])
    if data.get("readInbox") is not None:
        dialog.read_inbox_max_id = max(int(data["readInbox"]), int(dialog.read_inbox_max_id or 0))
        dialogs_read_inbox_max[dialog_id] = dialog.read_inbox_max_id
    if data.get("readOutbox"):
        dialog.read_outbox_max_id = int(data["readOutbox"])
    if data.get("top"):
        dialog.top_message = int(data["top"])
    if data.get("date"):
        dialog.last_message_date = int(data["date"])
    if data.get("pinned") is not None:
        dialog.pinned = bool(data["pinned"])
    if data.get("folder") is not None:
        dialog.folder_id = int(data["folder"])


def update_state(data):
    if data.get("theme"):
        from _views import Theme
        Theme.colors = data["theme"]
    for key in ("visible", "chatId", "draft"):
        if key in data:
            state[key] = data[key]
    for dialog in data.get("dialogs") or []:
        set_dialog({**dialog, "id": _web.web_to_android(dialog["id"])})


def sorted_dialogs(folder_id=None):
    items = [dialog for dialog in dialogs.values() if folder_id is None or int(dialog.folder_id or 0) == folder_id]
    items.sort(key=lambda dialog: (bool(dialog.pinned), int(dialog.last_message_date or 0)), reverse=True)
    return ArrayList(items)


# ---------------------------------------------------------------- screens

class Activity(_Context):
    def setRequestedOrientation(self, value):
        from _views import set_orientation
        set_orientation(value)


class LaunchActivity(Activity):
    @staticmethod
    def getLastFragment():
        return last_fragment()

    getSafeLastFragment = getLastFragment


_activity = LaunchActivity()
LaunchActivity.instance = _activity


class _EditField:
    def length(self):
        return len(state["draft"] or "")

    def getText(self):
        return JavaString(state["draft"] or "")

    def getClass(self):
        return JavaClass(type(self))

    def __getattr__(self, name):
        return JavaStub()


class _EnterView:
    def getEditField(self):
        return _EditField()

    def getFieldText(self):
        return state["draft"] or None

    def setFieldText(self, text, *args):
        _web.host_call("setDraft", [str(text or "")])

    def __getattr__(self, name):
        return JavaStub()


class BaseFragment(Emulated):
    _bar = None
    _window = None

    def __init__(self, *args):
        pass

    @property
    def actionBar(self):
        if self._bar is None:
            from _views import _ActionBar
            self._bar = _ActionBar()
        return self._bar

    def getActionBar(self):
        return self.actionBar

    def finishFragment(self, *args):
        if self._window is not None:
            self._window.close()

    removeSelfFromStack = finishFragment

    def getParentActivity(self):
        return _activity

    def presentFragment(self, fragment, *args):
        import _javalib
        return _javalib.present_fragment(fragment, *args)

    def showDialog(self, dialog, *args):
        dialog.show()
        return dialog

    def getContext(self):
        return _activity

    def getCurrentAccount(self):
        return 0


class DialogsActivity(BaseFragment):
    pass


class ChatActivity(BaseFragment):
    def __init__(self, arguments=None, *args):
        # Plugins open a chat with ChatActivity(bundle)
        arguments = arguments if isinstance(arguments, dict) else {}
        user_id = arguments.get("user_id")
        chat_id = arguments.get("chat_id")
        self.dialog_id = int(user_id) if user_id else -int(chat_id) if chat_id else 0

    def getDialogId(self):
        return _web.web_to_android(state["chatId"])

    def getCurrentUser(self):
        return tl_users.get(self.getDialogId())

    def getCurrentChat(self):
        return tl_chats.get(-self.getDialogId())

    def getChatActivityEnterView(self):
        return _EnterView()

    @property
    def chatActivityEnterView(self):
        return _EnterView()


def last_fragment():
    return ChatActivity() if state["chatId"] else DialogsActivity()


# ---------------------------------------------------------------- files

class File(Emulated):
    def __init__(self, *parts):
        self._path = os.path.join(*[part.getAbsolutePath() if isinstance(part, File) else str(part)
                                    for part in parts if part is not None])

    def getAbsolutePath(self):
        return self._path

    getPath = getAbsolutePath
    toString = getAbsolutePath

    def getName(self):
        return os.path.basename(self._path)

    def getParentFile(self):
        return File(os.path.dirname(self._path))

    def getParent(self):
        return os.path.dirname(self._path)

    def getCanonicalPath(self):
        return os.path.realpath(self._path)

    def exists(self):
        return os.path.exists(self._path)

    canRead = canWrite = exists

    def createNewFile(self):
        if self.exists():
            return False
        open(self._path, "wb").close()
        return True

    def setReadOnly(self):
        return True

    def renameTo(self, target):
        os.replace(self._path, str(target))
        return True

    def isFile(self):
        return os.path.isfile(self._path)

    def isDirectory(self):
        return os.path.isdir(self._path)

    def length(self):
        return os.path.getsize(self._path) if self.exists() else 0

    def mkdirs(self):
        os.makedirs(self._path, exist_ok=True)
        return True

    mkdir = mkdirs

    def delete(self):
        if not self.exists():
            return False
        os.remove(self._path)
        return True

    def listFiles(self):
        return [File(self._path, name) for name in os.listdir(self._path)] if self.isDirectory() else None

    def __str__(self):
        return self._path

    __fspath__ = __str__


_EXTENSIONS = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "video/mp4": ".mp4",
    "video/webm": ".webm", "audio/ogg": ".ogg", "audio/mpeg": ".mp3", "audio/mp4": ".m4a",
    "application/x-tgsticker": ".tgs", "application/pdf": ".pdf",
}


def _describe_file(obj):
    """(file name, media address in the client) of a document, a photo or a photo size."""
    if isinstance(obj, ImageLocation):
        obj = obj.size or obj.owner
    name = type(obj).__name__
    if name == "TL_photo":
        obj = FileLoader.getClosestPhotoSizeWithSize(obj.sizes, 1280)
        name = type(obj).__name__
    photo = getattr(obj, "_photo", None) if obj is not None else None
    if photo is not None:
        return f"photo_{photo.id}_{obj.type}.jpg", f"photo{photo.id}?size={obj.type}"
    if name == "TL_document":
        attribute = document_attribute(obj, "Filename")
        extension = os.path.splitext(attribute.file_name or "")[1] if attribute else ""
        return f"doc_{obj.id}{extension or _EXTENSIONS.get(obj.mime_type, '')}", f"document{obj.id}"
    return None


def file_name_for(obj):
    described = _describe_file(obj)
    return described[0] if described else ""


class ImageLocation(Emulated):
    def __init__(self, size=None, owner=None):
        self.size = size
        self.owner = owner

    @staticmethod
    def getForObject(size, owner):
        return ImageLocation(size, owner)

    @staticmethod
    def getForDocument(document, *args):
        return ImageLocation(None, document)

    @staticmethod
    def getForPhoto(size, photo):
        return ImageLocation(size, photo)


class FileLoader(Emulated):
    _loading = set()

    PRIORITY_LOW = 0
    PRIORITY_NORMAL = 1
    PRIORITY_HIGH = 3
    MEDIA_DIR_CACHE = 4

    @staticmethod
    def getInstance(account=0):
        return FileLoader()

    @staticmethod
    def getDirectory(kind=0):
        os.makedirs(FILES_DIR, exist_ok=True)
        return File(FILES_DIR)

    @staticmethod
    def getClosestPhotoSizeWithSize(sizes, side, *args):
        candidates = [size for size in sizes or [] if max(int(size.w or 0), int(size.h or 0)) > 0]
        if not candidates:
            return None
        candidates.sort(key=lambda size: max(int(size.w or 0), int(size.h or 0)))
        fitting = [size for size in candidates if max(int(size.w or 0), int(size.h or 0)) <= side]
        return fitting[-1] if fitting else candidates[0]

    @staticmethod
    def getAttachFileName(obj, *args):
        return file_name_for(obj)

    @staticmethod
    def getDocumentFileName(document):
        attribute = document_attribute(document, "Filename")
        return attribute.file_name if attribute else ""

    def getPathToMessage(self, message):
        mo = MessageObject(0, message)
        return self.getPathToAttach(mo.getDocument() or mo._photo)

    def getPathToAttach(self, obj, *args):
        name = file_name_for(obj) if obj is not None else ""
        return File(FILES_DIR, name) if name else None

    def loadFile(self, obj, *args):
        described = _describe_file(obj)
        if not described:
            return
        name, address = described
        path = os.path.join(FILES_DIR, name)
        if name in FileLoader._loading or os.path.exists(path):
            return
        FileLoader._loading.add(name)

        def done(result, error):
            FileLoader._loading.discard(name)
            if error or not result:
                _web.log("warn", f"Файл {name} не скачался: {error or 'нет данных'}")
                _notification_center.postNotificationName(NotificationCenter.fileLoadFailed, name, 0)
                return
            os.makedirs(FILES_DIR, exist_ok=True)
            with open(path, "wb") as file:
                file.write(base64.b64decode(result))
            _notification_center.postNotificationName(NotificationCenter.fileLoaded, name, File(path))

        _web.host_call("downloadFile", [address], done)

    def isLoadingFile(self, name):
        return name in FileLoader._loading

    def cancelLoadFile(self, *args):
        pass

    def __getattr__(self, name):
        return JavaStub()


# ---------------------------------------------------------------- stickers and reactions

class MediaDataController(Emulated):
    TYPE_IMAGE = 0
    TYPE_MASK = 1
    TYPE_FAVE = 2

    _cache = {}

    @staticmethod
    def getInstance(account=0):
        return MediaDataController()

    def _cached(self, key, tl_request, pick):
        import time
        saved = MediaDataController._cache.get(key)
        if saved and time.time() - saved[0] < 600:
            return saved[1]
        response = request_sync(tl_request)
        if response is None:
            return None
        value = pick(response)
        MediaDataController._cache[key] = (time.time(), value)
        return value

    def getRecentStickers(self, kind=0, *args):
        tl_request = TLRPC.TL_messages_getFavedStickers(hash=0) if kind == self.TYPE_FAVE \
            else TLRPC.TL_messages_getRecentStickers(hash=0, attached=kind == self.TYPE_MASK)
        return self._cached(f"stickers{kind}", tl_request, lambda response: response.stickers) or ArrayList()

    def getDoubleTapReaction(self):
        def pick(response):
            reaction = response.reactions_default
            return (reaction.emoticon or str(reaction.document_id or "")) if reaction is not None else ""

        return self._cached("reaction", TLRPC.TL_help_getConfig(), pick) or None

    def __getattr__(self, name):
        return JavaStub()
