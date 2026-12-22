# Web emulation of the exteraGram plugins SDK `base_plugin` module.
# The public API follows exteraGram's SDK (GPL-3.0-or-later, https://github.com/exteraSquad/exteraGram).

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Dict, List, Optional

import _web
from _javaemu import JavaStub


class HookStrategy(Enum):
    CANCEL = 0
    MODIFY = 1
    DEFAULT = 2
    MODIFY_FINAL = 3


class IntentHookType(Enum):
    BEFORE = 0
    AFTER = 1


class AppEvent(Enum):
    START = 0
    STOP = 1
    PAUSE = 2
    RESUME = 3


class MenuItemType(Enum):
    MESSAGE_CONTEXT_MENU = 0
    DRAWER_MENU = 1
    MAIN_MENU = 2
    CHAT_ACTION_MENU = 3
    PROFILE_ACTION_MENU = 4


@dataclass
class HookResult:
    strategy: HookStrategy = HookStrategy.DEFAULT
    request: Any = None
    response: Any = None
    update: Any = None
    updates: Any = None
    error: Any = None
    params: Any = None


@dataclass
class PluginMetadata:
    id: str
    name: str
    description: str
    author: str
    version: str
    icon: str
    min_version: str
    requirements: List[str] = field(default_factory=list)


@dataclass
class MenuItemData:
    menu_type: MenuItemType
    text: str
    on_click: Callable[[Dict[str, Any]], None]
    item_id: Optional[str] = None
    icon: Optional[str] = None
    subtext: Optional[str] = None
    condition: Optional[str] = None
    priority: int = 0
    on_long_click: Optional[Callable[[Dict[str, Any]], None]] = None


class PluginError(Exception):
    def __init__(self, message: str, plugin_id: Optional[str] = None):
        super().__init__(message)
        self.plugin_id = plugin_id


class XposedHook:
    pass


class MethodReplacement(XposedHook):
    def replace_hooked_method(self, param):
        return None


class MethodHook(XposedHook):
    def before_hooked_method(self, param):
        pass

    def after_hooked_method(self, param):
        pass


class HookFilter(Enum):
    RESULT_IS_NULL = 0
    RESULT_IS_TRUE = 1
    RESULT_IS_FALSE = 2
    RESULT_NOT_NULL = 3

    @staticmethod
    def ResultIsInstanceOf(clazz):
        return None

    @staticmethod
    def ResultEqual(value):
        return None

    @staticmethod
    def ResultNotEqual(value):
        return None

    @staticmethod
    def ArgumentIsNull(index):
        return None

    @staticmethod
    def ArgumentIsTrue(index):
        return None

    @staticmethod
    def ArgumentIsFalse(index):
        return None

    @staticmethod
    def ArgumentNotNull(index):
        return None

    @staticmethod
    def ArgumentIsInstanceOf(index, clazz):
        return None

    @staticmethod
    def ArgumentEqual(index, value):
        return None

    @staticmethod
    def ArgumentNotEqual(index, value):
        return None

    @staticmethod
    def Condition(condition, object=None):
        return None

    @staticmethod
    def Or(*filters):
        return None


def hook_filters(*filters):
    return lambda func: func


def fn_hook_filters(field_name):
    return lambda func: func


class _StopEvent:
    def __init__(self):
        self._set = False

    def is_set(self):
        return self._set

    def set(self):
        self._set = True

    def wait(self, timeout=None):
        return self._set


class BasePlugin:
    # Some plugins skip the parent constructor
    _stop_event = _StopEvent()
    _cleanups = ()

    def __init__(self):
        self.id: str = ""
        self.name: str = ""
        self.description: str = ""
        self.author: str = ""
        self.min_version: str = ""
        self.version: str = ""
        self.requirements: List[str] = []
        self.icon: Optional[str] = None
        self.error_message: Optional[str] = None
        self.enabled: bool = False
        self.initialized: bool = False
        self._stop_event = _StopEvent()
        self._cleanups = []

    @property
    def stop_event(self):
        return self._stop_event

    def register_cleanup(self, cleanup):
        self._cleanups.append(cleanup)
        return cleanup

    # Lifecycle and hooks a plugin overrides

    def on_plugin_load(self):
        pass

    def on_plugin_unload(self):
        pass

    def _invoke_plugin_unload(self):
        self._stop_event.set()
        for cleanup in self._cleanups:
            try:
                cleanup()
            except Exception:
                _web.log_exception("cleanup: ")
        self.on_plugin_unload()

    def create_settings(self) -> List[Any]:
        return []

    def on_app_event(self, event_type: AppEvent):
        pass

    def pre_request_hook(self, request_name: str, account: int, request: Any) -> HookResult:
        return HookResult()

    def post_request_hook(self, request_name: str, account: int, response: Any, error: Any) -> HookResult:
        return HookResult()

    def on_update_hook(self, update_name: str, account: int, update: Any) -> HookResult:
        return HookResult()

    def on_updates_hook(self, container_name: str, account: int, updates: Any) -> HookResult:
        return HookResult()

    def on_send_message_hook(self, account: int, params: Any) -> HookResult:
        return HookResult()

    # Registration

    def add_hook(self, name: str, match_substring: bool = False, priority: int = 0):
        if self.id and name:
            _web.add_hook(self.id, name, match_substring, priority)

    def add_on_send_message_hook(self, priority: int = 0):
        if self.id:
            _web.add_hook(self.id, "on_send_message_hook", False, priority)

    def remove_hook(self, name: str):
        if self.id and name:
            _web.remove_hook(self.id, name)

    def add_file_hook(self, file_info):
        _web.log("warn", "add_file_hook: не поддерживается в веб-версии")

    def remove_file_hook(self, ext, secret):
        pass

    def add_intent_hook(self, info, type=None):
        _web.log("warn", "add_intent_hook: не поддерживается в веб-версии")
        return None

    def remove_intent_hook(self, handler_id):
        pass

    # Settings

    def get_setting(self, key: str, default: Any = None) -> Any:
        return _web.get_setting(self.id, key, default)

    def set_setting(self, key: str, value: Any, reload_settings: bool = False):
        _web.set_setting(self.id, key, value)
        if reload_settings:
            _web.emit("settingsChanged", {"pluginId": self.id})

    def export_settings(self) -> dict:
        record = _web.record_for(self.id)
        return dict(record.settings) if record else {}

    def import_settings(self, settings: dict, reload_settings: bool = True):
        _web.set_all_settings(self.id, settings)
        if reload_settings:
            _web.emit("settingsChanged", {"pluginId": self.id})

    # Java method hooking can't work outside Android

    def _unsupported_hook(self, kind):
        _web.log("warn", f"{kind}: перехват Java-методов не поддерживается в веб-версии")
        return None

    def hook_method(self, *args, **kwargs):
        return self._unsupported_hook("hook_method")

    def hook_all_methods(self, *args, **kwargs):
        self._unsupported_hook("hook_all_methods")
        return []

    def hook_all_constructors(self, *args, **kwargs):
        self._unsupported_hook("hook_all_constructors")
        return []

    def unhook_method(self, unhook):
        pass

    def hook_call_site(self, *args, **kwargs):
        return self._unsupported_hook("hook_call_site")

    def hook_field_read(self, *args, **kwargs):
        return self._unsupported_hook("hook_field_read")

    def hook_field_write(self, *args, **kwargs):
        return self._unsupported_hook("hook_field_write")

    def hook_string_constant(self, *args, **kwargs):
        return self._unsupported_hook("hook_string_constant")

    def hook_return_value(self, *args, **kwargs):
        return self._unsupported_hook("hook_return_value")

    def unhook_partial(self, handle):
        pass

    # Misc

    @property
    def logger(self):
        import log_utils
        return log_utils.Logger(self.id)

    @logger.setter
    def logger(self, value):
        pass

    def log(self, message: str):
        _web.log("info", message, self.id)

    def client(self, account: Optional[int] = None):
        import client_utils
        return client_utils.get_client(account)

    def add_menu_item(self, menu_item_data: MenuItemData) -> Optional[str]:
        if not self.id or not menu_item_data:
            return None
        return _web.add_menu_item(self.id, menu_item_data)

    def remove_menu_item(self, item_id: str) -> bool:
        return _web.remove_menu_item(self.id, item_id)


class BaseHook(MethodHook):
    def __init__(self, *args, **kwargs):
        pass
