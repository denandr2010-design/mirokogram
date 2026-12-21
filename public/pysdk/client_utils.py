# Web emulation of the exteraGram plugins SDK `client_utils` module.
# The public API follows exteraGram's SDK (GPL-3.0-or-later, https://github.com/exteraSquad/exteraGram).

import contextlib
from typing import Any, Optional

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

def _messages_response(result, chat_web_id):
    _web.remember(result.get("context"))
    messages = ArrayList([_web.build_message(message) for message in result.get("messages") or []])
    users = ArrayList([_web.build_user(user) for user in (result.get("context") or {}).get("users") or []])
    chats = ArrayList([_web.build_chat(chat) for chat in (result.get("context") or {}).get("chats") or []])
    return TLRPC.TL_messages_messages(messages=messages, users=users, chats=chats, count=len(messages))


def send_request(request: Any, fn, *, account: Optional[int] = None) -> int:
    name = type(request).__name__

    if name in ("TL_messages_getHistory", "TL_messages_search"):
        dialog_id = _web.android_id_from_input_peer(request.peer)
        chat_id = _web.android_to_web(dialog_id)

        def done(result, error):
            if error:
                fn(None, TLRPC.TL_error(code=400, text=str(error)))
            else:
                fn(_messages_response(result or {}, chat_id), None)

        _web.host_call("fetchHistory", [chat_id, int(request.limit or 20), int(request.offset_id or 0)], done)
        return 1

    if name == "TL_messages_sendMessage":
        dialog_id = _web.android_id_from_input_peer(request.peer)
        _send(dialog_id, request.message or "", reply_to=getattr(request.reply_to, "reply_to_msg_id", None))
        _web.schedule(lambda: fn(TLRPC.TL_updates(updates=ArrayList()), None))
        return 1

    if name == "TL_users_getFullUser":
        user_id = _web.android_id_from_input_peer(getattr(request, "id", None))
        user = _web.build_user(_web.users.get(str(user_id)))
        _web.schedule(lambda: fn(TLRPC.TL_users_userFull(users=ArrayList([user] if user else []),
                                                          full_user=TLRPC.TL_userFull(id=user_id)), None))
        return 1

    _web.log("warn", f"send_request: запрос {name} не поддерживается в веб-версии")
    _web.schedule(lambda: fn(None, TLRPC.TL_error(code=400, text=f"{name}_UNSUPPORTED")))
    return 0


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
    if reply_to_msg is None:
        return None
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
        if any(get(key) for key in ("photo", "document", "path", "poll", "location")):
            _web.log("warn", "send_message: отправка медиа не поддерживается в веб-версии")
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


def _unsupported_media(kind):
    _web.log("warn", f"{kind}: отправка файлов не поддерживается в веб-версии")


def send_photo(peer, file_path, caption="", high_quality=False, *, account=None, parse_mode=None, **kwargs):
    _unsupported_media("send_photo")


def send_document(peer, file_path, caption="", *, account=None, parse_mode=None, **kwargs):
    _unsupported_media("send_document")


def send_video(peer, file_path, caption="", *, account=None, parse_mode=None, **kwargs):
    _unsupported_media("send_video")


def send_audio(peer, file_path, caption="", *, account=None, parse_mode=None, **kwargs):
    _unsupported_media("send_audio")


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
    return JavaStub()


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
get_media_data_controller = _stub_getter
get_connections_manager = _stub_getter
get_location_controller = _stub_getter
get_notifications_controller = _stub_getter
get_messages_storage = _stub_getter
get_file_loader = _stub_getter
get_secret_chat_helper = _stub_getter
get_download_controller = _stub_getter
get_notifications_settings = _stub_getter
get_notification_center = _stub_getter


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
        return _stub_getter


def get_client(account: Optional[int] = None) -> AccountClient:
    return AccountClient(account or 0)


class RequestCallback:
    def __init__(self, fn, account=None):
        self.fn = fn

    def run(self, response, error):
        self.fn(response, error)


class NotificationCenterDelegate:
    def didReceivedNotification(self, id, account, args):
        pass
