# Runtime that hosts exteraGram-style Python plugins inside the web client.
# The worker calls the functions at the bottom with JSON strings; plugins reach the client
# through `pyHost` (set up by the worker) via host_call().

import builtins
import json
import os
import sys
import traceback
import types

import js
from pyodide.ffi import create_proxy

import _javaemu
from _javaemu import ArrayList, MessageObject, TLRPC, TLObject

_javaemu.install()

CHANNEL_ID_BASE = 10 ** 12

plugins = {}
users = {}
chats = {}
me = {}
_pending_callbacks = {}
_callback_seq = 0
_current_plugin = []


# ---------------------------------------------------------------- bridge

def current_plugin_id():
    return _current_plugin[-1][0] if _current_plugin else None


def current_thread_object():
    return _current_plugin[-1][1] if _current_plugin else None


class plugin_scope:
    """Marks which plugin (and which emulated thread) the running code belongs to."""

    def __init__(self, plugin_id, thread=None):
        self.entry = (plugin_id, thread if thread is not None else current_thread_object(), plugins.get(plugin_id))

    def __enter__(self):
        _current_plugin.append(self.entry)

    def __exit__(self, *exc):
        _current_plugin.pop()
        return False


def host_call(method, args, callback=None):
    global _callback_seq
    cb_id = 0
    if callback is not None:
        _callback_seq += 1
        cb_id = _callback_seq
        _pending_callbacks[cb_id] = (current_plugin_id(), callback)
    js.pyHost.call(method, json.dumps(args, default=str, ensure_ascii=False), cb_id)


def log(level, text, plugin_id=None):
    js.pyHost.log(plugin_id or current_plugin_id() or "", level, str(text))


def log_exception(prefix="", plugin_id=None):
    log("error", f"{prefix}{traceback.format_exc()}", plugin_id)


def emit(event_type, payload):
    js.pyHost.emit(event_type, json.dumps(payload, default=str, ensure_ascii=False))


def schedule(fn, delay=0, thread=None):
    """Runs fn later on its own stack, so that it may sleep or wait without blocking anything else."""
    if not callable(fn):
        return
    plugin_id = current_plugin_id()
    record = plugins.get(plugin_id)

    def run(*args):
        try:
            # Work queued by a plugin that has been turned off or reloaded since is dropped
            if plugin_id is not None and plugins.get(plugin_id) is not record:
                return
            with plugin_scope(plugin_id, thread):
                try:
                    fn()
                except Exception:
                    log_exception("", plugin_id)
                except _compat.ThreadsUnsupported:
                    log("error", "Этому плагину нужны фоновые потоки: Safari 27 (iOS 27) или свежий Chrome")
        except _compat.PluginStopped:
            pass

    js.pyHost.spawn(create_proxy(run), max(int(delay or 0), 0))


def schedule_page(fn, delay=16):
    """Runs work of the emulation itself, which belongs to no plugin."""
    def run(*args):
        try:
            fn()
        except Exception:
            log_exception("page: ")

    js.pyHost.spawn(create_proxy(run), delay)


def toast(text):
    host_call("toast", [str(text)])


# ---------------------------------------------------------------- ids

def web_to_android(web_id):
    n = int(web_id)
    if n > 0:
        return n
    if n < -CHANNEL_ID_BASE:
        return -(-n - CHANNEL_ID_BASE)
    return n


def android_to_web(dialog_id):
    dialog_id = int(dialog_id)
    if dialog_id > 0:
        return str(dialog_id)
    basic = str(dialog_id)
    channel = str(-(CHANNEL_ID_BASE - dialog_id))
    if _tg.is_basic_group(-dialog_id) or chats.get(basic, {}).get("type") == "basic":
        return basic
    return channel


def peer_for_web(web_id):
    n = int(web_id)
    if n > 0:
        return TLRPC.TL_peerUser(user_id=n)
    if n < -CHANNEL_ID_BASE:
        return TLRPC.TL_peerChannel(channel_id=-n - CHANNEL_ID_BASE)
    return TLRPC.TL_peerChat(chat_id=-n)


def input_peer_for_android(dialog_id):
    dialog_id = int(dialog_id)
    if dialog_id > 0:
        return TLRPC.TL_inputPeerUser(user_id=dialog_id, access_hash=0, dialog_id=dialog_id)
    web_id = android_to_web(dialog_id)
    if int(web_id) < -CHANNEL_ID_BASE:
        return TLRPC.TL_inputPeerChannel(channel_id=-dialog_id, access_hash=0, dialog_id=dialog_id)
    return TLRPC.TL_inputPeerChat(chat_id=-dialog_id, dialog_id=dialog_id)


def android_id_from_input_peer(peer):
    if peer is None:
        return 0
    if getattr(peer, "dialog_id", None):
        return peer.dialog_id
    if getattr(peer, "user_id", None):
        return peer.user_id
    if getattr(peer, "chat_id", None):
        return -peer.chat_id
    if getattr(peer, "channel_id", None):
        return -peer.channel_id
    if isinstance(peer, int):
        return peer
    if type(peer).__name__ == "TL_inputPeerSelf":
        return int(me.get("id") or 0)
    return 0


# ---------------------------------------------------------------- TL builders

def build_user(user):
    if not user:
        return None
    if int(user["id"]) in _tg.tl_users:
        return _tg.tl_users[int(user["id"])]
    return TLRPC.TL_user(
        id=int(user["id"]),
        first_name=user.get("firstName") or "",
        last_name=user.get("lastName") or "",
        username=user.get("username"),
        bot=bool(user.get("isBot")),
        self=str(user["id"]) == str(me.get("id")),
        phone=None,
    )


def build_chat(chat):
    if not chat:
        return None
    web_id = int(chat["id"])
    known = _tg.tl_chats.get(abs(web_to_android(web_id)))
    if known is not None:
        return known
    if web_id < -CHANNEL_ID_BASE:
        return TLRPC.TL_channel(id=-web_id - CHANNEL_ID_BASE, title=chat.get("title") or "",
                                username=chat.get("username"), megagroup=chat.get("type") == "supergroup",
                                broadcast=chat.get("type") == "channel")
    return TLRPC.TL_chat(id=-web_id, title=chat.get("title") or "")


def build_message(message):
    chat_id = message["chatId"]
    sender_id = message.get("senderId")
    tl_message = TLRPC.TL_message(
        id=message["id"],
        message=message.get("text") or "",
        date=int(message.get("date") or 0),
        out=bool(message.get("isOutgoing")),
        peer_id=peer_for_web(chat_id),
        from_id=peer_for_web(sender_id) if sender_id else None,
        dialog_id=web_to_android(chat_id),
        entities=ArrayList(),
        media=TLRPC.TL_messageMediaDocument() if message.get("hasMedia") else None,
        reply_to=TLRPC.TL_messageReplyHeader(reply_to_msg_id=message["replyToId"])
        if message.get("replyToId") else None,
        flags=0,
    )
    return tl_message


def remember(context):
    if not context:
        return
    if context.get("me"):
        me.clear()
        me.update(context["me"])
        users[str(context["me"]["id"])] = context["me"]
    for user in context.get("users") or []:
        users[str(user["id"])] = user
    for chat in context.get("chats") or []:
        chats[str(chat["id"])] = chat


class UserConfigEmu:
    @property
    def clientUserId(self):
        return self.getClientUserId()

    def getClientUserId(self):
        return int(me.get("id") or 0)

    def getCurrentUser(self):
        return build_user(me) if me else None

    def isClientActivated(self):
        return bool(me)

    def __getattr__(self, name):
        return _javaemu.JavaStub()


class MessagesControllerEmu:
    @property
    def dialogs_dict(self):
        return _tg.dialogs

    @property
    def dialogs_read_inbox_max(self):
        return _tg.dialogs_read_inbox_max

    @property
    def allDialogs(self):
        return _tg.sorted_dialogs()

    def getAllDialogs(self):
        return _tg.sorted_dialogs()

    def getDialogs(self, folder_id=0):
        return _tg.sorted_dialogs(int(folder_id))

    def getDialog(self, dialog_id):
        return _tg.dialogs.get(int(dialog_id))

    def getUser(self, user_id):
        user_id = int(user_id)
        return _tg.tl_users.get(user_id) or build_user(users.get(str(user_id)))

    def getChat(self, chat_id):
        chat_id = int(chat_id)
        if chat_id in _tg.tl_chats:
            return _tg.tl_chats[chat_id]
        for web_id in (str(-chat_id), str(-(CHANNEL_ID_BASE + chat_id))):
            if web_id in chats:
                return build_chat(chats[web_id])
        return None

    def getUserOrChat(self, dialog_id):
        dialog_id = int(dialog_id)
        return self.getUser(dialog_id) if dialog_id > 0 else self.getChat(-dialog_id)

    def getInputPeer(self, dialog_id):
        if hasattr(dialog_id, "user_id") or hasattr(dialog_id, "chat_id") or hasattr(dialog_id, "channel_id"):
            dialog_id = MessageObject.getPeerId(dialog_id)
        return input_peer_for_android(dialog_id)

    def getPeer(self, dialog_id):
        return peer_for_web(android_to_web(dialog_id))

    def getInputUser(self, user):
        return _tg.input_user(user)

    def getInputChannel(self, channel):
        return _tg.input_channel(channel if isinstance(channel, int) else channel.id)

    def __getattr__(self, name):
        return _javaemu.JavaStub()


class SendMessagesHelperEmu:
    def generatePhotoSizes(self, path, *args):
        """The page prepares pictures itself when they are sent, so the photo only remembers its file."""
        return TLRPC.TL_photo(sizes=ArrayList(), _path=str(path))

    def sendMessage(self, params, *args):
        import client_utils
        client_utils._send_params(params)

    def __getattr__(self, name):
        return _javaemu.JavaStub()


class AccountInstanceEmu:
    currentAccount = 0

    def getMessagesController(self):
        return MessagesControllerEmu()

    def getUserConfig(self):
        return UserConfigEmu()

    def getSendMessagesHelper(self):
        return SendMessagesHelperEmu()

    def getCurrentAccount(self):
        return 0

    def __getattr__(self, name):
        return _javaemu.JavaStub()


# ---------------------------------------------------------------- plugin registry

class PluginRecord:
    def __init__(self, plugin_id, instance, module, settings):
        self.id = plugin_id
        self.instance = instance
        self.module = module
        self.settings = settings
        self.hooks = []
        self.send_hook_priority = None
        self.menu_items = {}
        self.callbacks = {}
        self.callback_seq = 0


def record_for(plugin_id):
    return plugins.get(plugin_id)


def get_setting(plugin_id, key, default=None):
    record = plugins.get(plugin_id)
    if record is None or key not in record.settings:
        return default
    return record.settings[key]


def set_setting(plugin_id, key, value):
    record = plugins.get(plugin_id)
    if record is None:
        return
    record.settings[key] = value
    host_call("setStorage", [plugin_id, record.settings])


def set_all_settings(plugin_id, values):
    record = plugins.get(plugin_id)
    if record is None:
        return
    record.settings = dict(values or {})
    host_call("setStorage", [plugin_id, record.settings])


def add_hook(plugin_id, name, match_substring=False, priority=0):
    record = plugins.get(plugin_id)
    if record is None:
        return
    if name == "on_send_message_hook":
        record.send_hook_priority = priority
        return
    record.hooks = [hook for hook in record.hooks if hook[0] != name]
    record.hooks.append((name, bool(match_substring), priority))


def remove_hook(plugin_id, name):
    record = plugins.get(plugin_id)
    if record is None:
        return
    if name == "on_send_message_hook":
        record.send_hook_priority = None
        return
    record.hooks = [hook for hook in record.hooks if hook[0] != name]


def add_menu_item(plugin_id, data):
    record = plugins.get(plugin_id)
    if record is None:
        return None
    item_id = data.item_id or f"item_{len(record.menu_items) + 1}"
    record.menu_items[item_id] = data
    emit_menu_items()
    return item_id


def remove_menu_item(plugin_id, item_id):
    record = plugins.get(plugin_id)
    if record is None or item_id not in record.menu_items:
        return False
    del record.menu_items[item_id]
    emit_menu_items()
    return True


def emit_menu_items():
    items = []
    for record in plugins.values():
        for item_id, data in record.menu_items.items():
            items.append({
                "pluginId": record.id,
                "itemId": item_id,
                "type": getattr(data.menu_type, "name", str(data.menu_type)),
                "text": data.text,
                "subtext": data.subtext,
            })
    emit("menuItems", items)


def _hook_matches(hook, name):
    hook_name, match_substring, _ = hook
    return hook_name in name if match_substring else hook_name == name


def _plugins_with_hook(name):
    matched = []
    for record in plugins.values():
        priority = None
        for hook in record.hooks:
            if _hook_matches(hook, name):
                priority = hook[2] if priority is None else max(priority, hook[2])
        if priority is not None:
            matched.append((priority, record))
    matched.sort(key=lambda pair: -pair[0])
    return [record for _, record in matched]


# ---------------------------------------------------------------- loading

def _extract_meta(module):
    meta = {}
    for key in ("id", "name", "description", "author", "version", "icon", "min_version"):
        value = module.__dict__.get(f"__{key}__")
        if isinstance(value, str):
            meta[key] = value
    return meta


def _find_plugin_class(module):
    import base_plugin
    for value in list(module.__dict__.values()):
        if isinstance(value, type) and issubclass(value, base_plugin.BasePlugin) and value is not base_plugin.BasePlugin:
            if value.__module__ == module.__name__:
                return value
    for value in list(module.__dict__.values()):
        if isinstance(value, type) and issubclass(value, base_plugin.BasePlugin) and value is not base_plugin.BasePlugin:
            return value
    return None


def requirements(code):
    """Packages that the author lists in `__requirements__`, without the ones that are here already."""
    import ast
    import re
    found = re.search(r"^__requirements__\s*=\s*(\[[^\]]*\]|\([^)]*\)|[\"'][^\"'\n]*[\"'])", code, re.M)
    if not found:
        return "[]"
    try:
        value = ast.literal_eval(found[1])
    except (SyntaxError, ValueError):
        return "[]"
    names = value.split(",") if isinstance(value, str) else value
    ready = {"requests", "pillow"}
    return json.dumps([str(name).strip() for name in names if str(name).strip() and str(name).lower() not in ready])


def missing_imports(code):
    """Top-level names that the plugin imports and that neither Python nor the SDK has."""
    import ast
    import importlib.util
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return "[]"
    names = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            names.add(node.module.split(".")[0])
    missing = []
    for name in sorted(names):
        try:
            if name not in sys.modules and importlib.util.find_spec(name) is None:
                missing.append(name)
        except (ImportError, ValueError):
            pass
    return json.dumps(missing)


def _forget_module(plugin_id, module):
    if sys.modules.get(plugin_id) is module:
        del sys.modules[plugin_id]


def load_plugin(plugin_id, code, storage_json):
    unload_plugin(plugin_id)
    settings = json.loads(storage_json or "{}")
    os.makedirs("/storage/plugins", exist_ok=True)
    with open(f"/storage/plugins/{plugin_id}.plugin", "w", encoding="utf-8") as file:
        file.write(code)
    module_name = f"_plugin_{plugin_id}"
    module = types.ModuleType(module_name)
    module.__file__ = f"/storage/plugins/{plugin_id}.plugin"
    record = PluginRecord(plugin_id, None, module, settings)
    plugins[plugin_id] = record

    with plugin_scope(plugin_id):
        try:
            sys.modules[module_name] = module
            # The SDK classes are at hand even without an import, as on Android
            import base_plugin
            for name in ("BasePlugin", "HookResult", "HookStrategy", "MethodHook", "MethodReplacement"):
                module.__dict__[name] = getattr(base_plugin, name)
            # Libraries such as zwylib are plugins that others import by id
            if plugin_id not in sys.modules and plugin_id.isidentifier():
                sys.modules[plugin_id] = module
            exec(compile(code, f"{plugin_id}.plugin", "exec"), module.__dict__)
            # Module-level `__name__ = "..."` metadata replaces the module name; keep the plugin's value
            meta = _extract_meta(module)
            cls = _find_plugin_class(module)
            if cls is None:
                raise RuntimeError("В плагине нет класса, унаследованного от BasePlugin")
            instance = cls()
            instance.id = plugin_id
            instance.name = meta.get("name", plugin_id)
            instance.description = meta.get("description", "")
            instance.author = meta.get("author", "")
            instance.version = meta.get("version", "")
            instance.icon = meta.get("icon")
            instance.enabled = True
            record.instance = instance
            instance.on_plugin_load()
            instance.initialized = True
        except BaseException:
            error = traceback.format_exc(limit=6)
            plugins.pop(plugin_id, None)
            sys.modules.pop(module_name, None)
            _forget_module(plugin_id, module)
            return json.dumps({"error": error})

    has_settings = False
    try:
        with plugin_scope(plugin_id):
            has_settings = bool(instance.create_settings())
    except Exception:
        log_exception("create_settings: ", plugin_id)

    emit_menu_items()
    return json.dumps({
        "hasSendHooks": record.send_hook_priority is not None
        or bool(_plugins_with_hook("TL_messages_sendMessage")),
        "hasSettings": has_settings,
        "hooks": [hook[0] for hook in record.hooks],
    })


def unload_plugin(plugin_id):
    record = plugins.pop(plugin_id, None)
    if record is None:
        return
    _tg.remove_plugin_observers(plugin_id)
    import _views
    _views.close_plugin_windows(plugin_id)
    if os.path.exists(f"/storage/plugins/{plugin_id}.plugin"):
        os.remove(f"/storage/plugins/{plugin_id}.plugin")
    with plugin_scope(plugin_id):
        try:
            if record.instance is not None:
                record.instance.enabled = False
                if hasattr(record.instance, "_invoke_plugin_unload"):
                    record.instance._invoke_plugin_unload()
                else:
                    record.instance.on_plugin_unload()
        except Exception:
            log_exception("on_plugin_unload: ", plugin_id)
    sys.modules.pop(record.module.__name__, None)
    _forget_module(plugin_id, record.module)
    emit_menu_items()


# ---------------------------------------------------------------- outgoing

def _reply_object(dialog_id, message_id):
    """The message being answered with its media: plugins edit pictures from replies."""
    try:
        tl_message = _tg.find_message(dialog_id, message_id)
    except Exception:
        tl_message = None
    return MessageObject(0, tl_message or TLRPC.TL_message(id=message_id, dialog_id=dialog_id))


def handle_outgoing(message_json):
    from base_plugin import HookStrategy

    message = json.loads(message_json)
    remember(message.get("context"))
    text = message["text"]
    dialog_id = web_to_android(message["chatId"])
    reply_to = message.get("replyToId")

    send_plugins = sorted(
        (record for record in plugins.values() if record.send_hook_priority is not None),
        key=lambda record: -record.send_hook_priority,
    )

    from org.telegram.messenger import SendMessagesHelper
    params = SendMessagesHelper.SendMessageParams(
        message=text,
        peer=dialog_id,
        replyToMsg=_reply_object(dialog_id, reply_to) if reply_to and send_plugins else None,
        replyToTopMsg=None,
        entities=ArrayList(),
        caption=None,
        notify=True,
        scheduleDate=0,
        searchLinks=True,
    )

    for record in send_plugins:
        with plugin_scope(record.id):
            try:
                result = record.instance.on_send_message_hook(0, params)
            except Exception:
                log_exception("on_send_message_hook: ")
                continue
        if result is None:
            continue
        strategy = getattr(result, "strategy", HookStrategy.DEFAULT)
        if strategy == HookStrategy.CANCEL:
            return json.dumps({"cancel": True})
        if strategy in (HookStrategy.MODIFY, HookStrategy.MODIFY_FINAL):
            params = result.params or params
            if strategy == HookStrategy.MODIFY_FINAL:
                break

    request = TLRPC.TL_messages_sendMessage(
        message=params.message, peer=input_peer_for_android(dialog_id), random_id=0,
        reply_to=TLRPC.TL_inputReplyToMessage(reply_to_msg_id=reply_to) if reply_to else None,
        entities=params.entities if params.entities is not None else ArrayList(), no_webpage=False, silent=False,
    )
    for record in _plugins_with_hook("TL_messages_sendMessage"):
        with plugin_scope(record.id):
            try:
                result = record.instance.pre_request_hook("TL_messages_sendMessage", 0, request)
            except Exception:
                log_exception("pre_request_hook: ")
                continue
        if result is None:
            continue
        strategy = getattr(result, "strategy", HookStrategy.DEFAULT)
        if strategy == HookStrategy.CANCEL:
            return json.dumps({"cancel": True})
        if strategy in (HookStrategy.MODIFY, HookStrategy.MODIFY_FINAL):
            request = result.request or request
            if strategy == HookStrategy.MODIFY_FINAL:
                break

    import client_utils
    final_text = request.message if request.message is not None else ""
    entities = client_utils.entities_to_web(request.entities) or client_utils.entities_to_web(params.entities)
    result = {}
    if final_text != text:
        result["text"] = final_text
    if entities:
        result["text"] = final_text
        result["entities"] = entities
    return json.dumps(result)


# ---------------------------------------------------------------- incoming

def handle_tl(payload_json):
    payload = json.loads(payload_json)
    _tg.remember(payload.get("users"), payload.get("chats"))
    if payload.get("update"):
        _tg.process_update(_tg.to_tl(payload["update"]))


def handle_sent(message_json):
    message = json.loads(message_json)
    remember(message.get("context"))
    _tg.handle_sent(message)


def command_hints():
    """Commands for the hint window above the input, in the order set by the "command_hints" plugin."""
    record = plugins.get("command_hints")
    instance = record.instance if record is not None else None
    if instance is not None and hasattr(instance, "_matching"):
        with plugin_scope(record.id):
            try:
                if not instance.get_setting("enabled", True):
                    return json.dumps({"isDisabled": True})
                pinned = instance._pinned()
                _, row_height, max_rows, command_size, description_size = instance._size()
                return json.dumps({
                    "items": [{"command": command, "description": description, "isPinned": command in pinned}
                              for command, description in instance._matching(".")],
                    "hidden": sorted(set(instance._found_commands()) - set(instance._all_commands())),
                    "style": {"rowHeight": row_height, "maxRows": max_rows, "commandSize": command_size,
                              "descriptionSize": description_size},
                }, ensure_ascii=False)
            except Exception:
                log_exception("command_hints: ")

    items = {}
    for source in dict(getattr(builtins, "EXTERA_COMMAND_HINTS", None) or {}).values():
        try:
            items.update(source() if callable(source) else source)
        except Exception:
            log_exception("EXTERA_COMMAND_HINTS: ")
    return json.dumps({
        "items": [{"command": str(command), "description": str(items[command] or "")} for command in sorted(items)],
    }, ensure_ascii=False)


def update_state(state_json):
    _tg.update_state(json.loads(state_json))


# ---------------------------------------------------------------- callbacks from host

def restore_files(files_json):
    _files.restore(json.loads(files_json))


def window_event(window_id, view_id, event, value_json):
    import _views
    _views.handle_event(window_id, view_id, event, json.loads(value_json) if value_json else None)


def on_call_result(cb_id, result_json, error):
    entry = _pending_callbacks.pop(int(cb_id), None)
    if entry is None:
        return
    plugin_id, callback = entry
    result = json.loads(result_json) if result_json else None
    with plugin_scope(plugin_id):
        try:
            callback(result, error or None)
        except Exception:
            log_exception("callback: ", plugin_id)


def update_cache(context_json):
    remember(json.loads(context_json))


# ---------------------------------------------------------------- settings UI

def _register_callback(record, fn):
    if fn is None:
        return None
    record.callback_seq += 1
    cb_id = record.callback_seq
    record.callbacks[cb_id] = fn
    return cb_id


def _serialize_settings(record, items):
    serialized = []
    for item in items or []:
        kind = type(item).__name__.lower()
        entry = {"kind": kind}
        if kind == "header":
            entry["text"] = item.text
        elif kind == "divider":
            entry["text"] = item.text
        elif kind == "switch":
            entry.update(key=item.key, text=item.text, subtext=item.subtext,
                         value=bool(get_setting(record.id, item.key, item.default)),
                         onChange=_register_callback(record, item.on_change))
        elif kind == "selector":
            entry.update(key=item.key, text=item.text, items=list(item.items),
                         value=int(get_setting(record.id, item.key, item.default) or 0),
                         onChange=_register_callback(record, item.on_change))
        elif kind == "input":
            entry.update(key=item.key, text=item.text, subtext=item.subtext,
                         value=str(get_setting(record.id, item.key, item.default) or ""),
                         onChange=_register_callback(record, item.on_change))
        elif kind == "edittext":
            entry.update(key=item.key, text=item.hint, multiline=bool(item.multiline),
                         value=str(get_setting(record.id, item.key, item.default) or ""),
                         onChange=_register_callback(record, item.on_change))
        elif kind == "text":
            entry.update(text=item.text, subtext=item.subtext, accent=bool(item.accent), red=bool(item.red),
                         onClick=_register_callback(record, item.on_click),
                         sub=_register_callback(record, item.create_sub_fragment))
        else:
            continue
        serialized.append(entry)
    return serialized


def get_settings(plugin_id, sub_cb_id=0):
    record = plugins.get(plugin_id)
    if record is None or record.instance is None:
        return json.dumps([])
    record.callbacks = {}
    with plugin_scope(plugin_id):
        try:
            if sub_cb_id:
                return json.dumps([])
            items = record.instance.create_settings()
        except Exception:
            log_exception("create_settings: ")
            items = []
    return json.dumps(_serialize_settings(record, items), ensure_ascii=False)


def get_sub_settings(plugin_id, cb_id):
    record = plugins.get(plugin_id)
    if record is None:
        return json.dumps([])
    fn = record.callbacks.get(int(cb_id))
    if fn is None:
        return json.dumps([])
    with plugin_scope(plugin_id):
        try:
            items = fn()
        except Exception:
            log_exception("create_sub_fragment: ")
            items = []
    return json.dumps(_serialize_settings(record, items), ensure_ascii=False)


def settings_event(plugin_id, key, value_json, cb_id):
    record = plugins.get(plugin_id)
    if record is None:
        return
    value = json.loads(value_json) if value_json else None
    if key:
        set_setting(plugin_id, key, value)
    fn = record.callbacks.get(int(cb_id or 0))
    if fn is None:
        return
    with plugin_scope(plugin_id):
        try:
            if key:
                fn(value)
            else:
                fn(_javaemu.JavaStub())
        except Exception:
            log_exception("settings: ")


def menu_click(plugin_id, item_id, context_json):
    record = plugins.get(plugin_id)
    if record is None or item_id not in record.menu_items:
        return
    context = json.loads(context_json or "{}")
    remember(context.get("cache"))
    data = record.menu_items[item_id]
    menu_context = {"account": 0}
    if context.get("chatId"):
        dialog_id = web_to_android(context["chatId"])
        menu_context["dialog_id"] = dialog_id
        chat = chats.get(str(context["chatId"]))
        if dialog_id > 0:
            menu_context["user"] = build_user(users.get(str(dialog_id)))
        elif chat:
            menu_context["chat"] = build_chat(chat)
    if context.get("message"):
        message_id = context["message"]["id"]
        tl_message = _tg.find_message(menu_context["dialog_id"], message_id) or build_message(context["message"])
        menu_context["message"] = MessageObject(0, tl_message)
    with plugin_scope(plugin_id):
        try:
            data.on_click(menu_context)
        except Exception:
            log_exception("menu: ")


import _compat  # noqa: E402,F401  (patches threading/urllib once the bridge exists)
import _files  # noqa: E402
import _tg  # noqa: E402
