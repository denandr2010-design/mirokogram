# Web emulation of the exteraGram plugins SDK `client_utils` module.
# The public API follows exteraGram's SDK (GPL-3.0-or-later, https://github.com/exteraSquad/exteraGram).

import base64
import contextlib
import mimetypes
import os
from typing import Any, Optional

import _tg
import _web
from _javaemu import ArrayList, JavaStub, MessageObject, TLRPC

PLUGINS_QUEUE = "pluginsQueue"
STAGE_QUEUE = "stageQueue"
GLOBAL_QUEUE = "globalQueue"
CACHE_CLOCK_QUEUE = "cacheClockQueue"
SEARCH_QUEUE = "searchQueue"
PHONE_BOOK_QUEUE = "phoneBookQueue"
THEME_QUEUE = "themeQueue"
EXTERNAL_NETWORK_QUEUE = "externalNetworkQueue"


def get_selected_account() -> int:
    return 0


def get_hook_account() -> Optional[int]:
    return 0


@contextlib.contextmanager
def account_scope(account: Optional[int]):
    yield


def get_queue_by_name(queue_name: str):
    return JavaStub()


def run_on_queue(fn, queue_name: str = PLUGINS_QUEUE, delay: int = 0):
    _web.schedule(fn, delay)


# ---------------------------------------------------------------- requests

def send_request(request: Any, fn, *, account: Optional[int] = None) -> int:
    fn = getattr(fn, "run", fn)

    # Texts go through the client itself: this way the message appears in the chat at once
    if type(request).__name__ == "TL_messages_sendMessage":
        dialog_id = _web.android_id_from_input_peer(request.peer)
        _send(dialog_id, request.message or "", reply_to=getattr(request.reply_to, "reply_to_msg_id", None),
              entities=request.entities, silent=request.silent)
        _web.schedule(lambda: fn(TLRPC.TL_updates(updates=ArrayList()), None))
        return 1

    _tg.request(request, fn)
    return 1


# ---------------------------------------------------------------- sending

def _markdown_to_html(text: str) -> str:
    import markdown_utils
    return markdown_utils.markdown_to_html(text)


def entities_to_web(entities):
    """Converts TLRPC message entities (as plugins build them) into the client's entity format."""
    result = []
    for entity in entities or []:
        name = type(entity).__name__
        if not name.startswith("TL_messageEntity"):
            continue
        web_entity = {
            "type": "MessageEntity" + name[len("TL_messageEntity"):],
            "offset": int(entity.offset or 0),
            "length": int(entity.length or 0),
        }
        if entity.url:
            web_entity["url"] = entity.url
        if entity.language:
            web_entity["language"] = entity.language
        if entity.document_id:
            web_entity["documentId"] = str(entity.document_id)
        if web_entity["length"] > 0:
            result.append(web_entity)
    return result


def _send(dialog_id, text, *, reply_to=None, parse_mode=None, silent=False, entities=None):
    if not text:
        return
    chat_id = _web.android_to_web(dialog_id)
    options = {"replyTo": int(reply_to) if reply_to else None, "silent": bool(silent)}
    web_entities = entities_to_web(entities)
    if web_entities and not parse_mode:
        options["entities"] = web_entities
    if parse_mode:
        mode = parse_mode.lower()
        if mode not in ("html", "markdown"):
            raise ValueError(f"Invalid parse mode: {parse_mode}. Must be 'html' or 'markdown'.")
        options["html"] = text if mode == "html" else _markdown_to_html(text)
    _web.host_call("sendMessage", [chat_id, str(text), options])


def _reply_id(reply_to_msg):
    if reply_to_msg is None or isinstance(reply_to_msg, int):
        return reply_to_msg or None
    if isinstance(reply_to_msg, MessageObject):
        return reply_to_msg.getId()
    owner = getattr(reply_to_msg, "messageOwner", None)
    if owner is not None:
        return owner.id
    return getattr(reply_to_msg, "id", None)


def _send_params(params):
    get = params.get if isinstance(params, dict) else (lambda key, default=None: getattr(params, key, default))
    text = get("message") or get("caption")
    if not text:
        path = get("path") or get("file") or getattr(get("photo"), "_path", None)
        if path:
            _send_file(get("peer") or 0, path, "", reply_to=_reply_id(get("replyToMsg")))
        elif any(get(key) for key in ("photo", "document", "poll", "location")):
            _web.log("warn", "send_message: такое вложение в веб-версии не отправить")
        return
    path = get("path") or getattr(get("photo"), "_path", None)
    if path and os.path.isfile(str(path)):
        _send_file(get("peer") or 0, path, str(text), reply_to=_reply_id(get("replyToMsg")))
        return
    _send(get("peer") or 0, text, reply_to=_reply_id(get("replyToMsg")), silent=get("notify", True) is False,
          entities=get("entities"))


def send_message(params: dict, parse_mode: str = None, *, account: Optional[int] = None):
    if parse_mode:
        _send(params.get("peer") or 0, params.get("message") or params.get("caption") or "",
              reply_to=_reply_id(params.get("replyToMsg")), parse_mode=parse_mode)
        return
    _send_params(params)


def send_text(peer: int, text: str, *, account: Optional[int] = None, parse_mode: Optional[str] = None, **kwargs):
    _send(peer, text, reply_to=_reply_id(kwargs.get("replyToMsg")), parse_mode=parse_mode)


def _send_file(peer, file_path, caption, *, reply_to=None, parse_mode=None, as_file=False):
    path = str(file_path)
    with open(path, "rb") as file:
        data = base64.b64encode(file.read()).decode("ascii")
    options = {"replyTo": int(reply_to) if reply_to else None, "asFile": as_file}
    if parse_mode and caption:
        options["html"] = caption if parse_mode.lower() == "html" else _markdown_to_html(caption)
    mime_type = mimetypes.guess_type(path)[0] or "application/octet-stream"
    _web.host_call("sendFile", [_web.android_to_web(peer), os.path.basename(path), mime_type, data,
                                str(caption or ""), options])


def send_photo(peer, file_path, caption="", high_quality=False, *, account=None, parse_mode=None, **kwargs):
    _send_file(peer, file_path, caption, reply_to=_reply_id(kwargs.get("replyToMsg")), parse_mode=parse_mode)


def send_document(peer, file_path, caption="", *, account=None, parse_mode=None, **kwargs):
    _send_file(peer, file_path, caption, reply_to=_reply_id(kwargs.get("replyToMsg")), parse_mode=parse_mode,
               as_file=True)


def send_video(peer, file_path, caption="", *, account=None, parse_mode=None, **kwargs):
    _send_file(peer, file_path, caption, reply_to=_reply_id(kwargs.get("replyToMsg")), parse_mode=parse_mode)


def send_audio(peer, file_path, caption="", *, account=None, parse_mode=None, **kwargs):
    _send_file(peer, file_path, caption, reply_to=_reply_id(kwargs.get("replyToMsg")), parse_mode=parse_mode)


def edit_message(message_obj: Any, text: Optional[str] = None, file_path: Optional[str] = None,
                 with_spoiler: bool = False, *, account: Optional[int] = None, parse_mode: Optional[str] = None,
                 **kwargs):
    owner = getattr(message_obj, "messageOwner", message_obj)
    if owner is None or text is None:
        return
    dialog_id = owner.dialog_id or MessageObject.getPeerId(owner.peer_id)
    options = {}
    if parse_mode:
        options["html"] = text if parse_mode.lower() == "html" else _markdown_to_html(text)
    _web.host_call("editMessage", [_web.android_to_web(dialog_id), int(owner.id), str(text), options])


# ---------------------------------------------------------------- controllers

def get_last_fragment():
    return _tg.last_fragment()


def get_account_instance(account: Optional[int] = None):
    return _web.AccountInstanceEmu()


def get_messages_controller(account: Optional[int] = None):
    return _web.MessagesControllerEmu()


def get_user_config(account: Optional[int] = None):
    return _web.UserConfigEmu()


def get_send_messages_helper(account: Optional[int] = None):
    return _web.SendMessagesHelperEmu()


def _stub_getter(account: Optional[int] = None):
    return JavaStub()


get_contacts_controller = _stub_getter
get_location_controller = _stub_getter
get_notifications_controller = _stub_getter
get_messages_storage = _stub_getter
get_secret_chat_helper = _stub_getter
get_download_controller = _stub_getter
get_notifications_settings = _stub_getter


def get_media_data_controller(account: Optional[int] = None):
    return _tg.MediaDataController()


def get_connections_manager(account: Optional[int] = None):
    return _tg.ConnectionsManager()


def get_file_loader(account: Optional[int] = None):
    return _tg.FileLoader()


def get_notification_center(account: Optional[int] = None):
    return _tg.NotificationCenter.getInstance(account or 0)


def get_media_controller():
    return JavaStub()


class AccountClient:
    def __init__(self, account: int = 0):
        self.account = account

    def get_account_instance(self):
        return get_account_instance()

    def get_messages_controller(self):
        return get_messages_controller()

    def get_user_config(self):
        return get_user_config()

    def get_send_messages_helper(self):
        return get_send_messages_helper()

    def send_request(self, request, fn):
        return send_request(request, fn)

    def send_message(self, params, parse_mode=None):
        return send_message(params, parse_mode)

    def send_text(self, peer, text, *, parse_mode=None, **kwargs):
        return send_text(peer, text, parse_mode=parse_mode, **kwargs)

    def send_photo(self, *args, **kwargs):
        return send_photo(*args, **kwargs)

    def send_document(self, *args, **kwargs):
        return send_document(*args, **kwargs)

    def send_video(self, *args, **kwargs):
        return send_video(*args, **kwargs)

    def send_audio(self, *args, **kwargs):
        return send_audio(*args, **kwargs)

    def edit_message(self, *args, **kwargs):
        return edit_message(*args, **kwargs)

    def __getattr__(self, name):
        return globals().get(name, _stub_getter)


def get_client(account: Optional[int] = None) -> AccountClient:
    return AccountClient(account or 0)


class RequestCallback:
    def __init__(self, fn, account=None):
        self.fn = fn

    def run(self, response, error):
        self.fn(response, error)


NotificationCenterDelegate = _tg.NotificationCenter.NotificationCenterDelegate


def run_on_ui_thread(func, delay=0):
    _web.schedule(func, delay)


def log(data):
    _web.log("info", data)
