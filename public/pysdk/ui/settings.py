# Web emulation of the exteraGram plugins SDK `ui.settings` module.
# The public API follows exteraGram's SDK (GPL-3.0-or-later, https://github.com/exteraSquad/exteraGram).

import dataclasses
from dataclasses import field
from typing import Any, Callable, List

from _javaemu import JavaStub


def dataclass(cls):
    """Skips arguments that newer versions of the SDK add, so that one of them doesn't break a whole screen."""
    cls = dataclasses.dataclass(cls)
    init = cls.__init__
    names = {item.name for item in dataclasses.fields(cls) if item.init}

    def __init__(self, *args, **kwargs):
        init(self, *args, **{name: value for name, value in kwargs.items() if name in names})

    cls.__init__ = __init__
    return cls


@dataclass
class Switch:
    key: str = ""
    text: str = ""
    default: bool = False
    subtext: str = None
    icon: str = None
    on_change: Callable[[bool], None] = field(default=None, compare=False, repr=False)
    type: str = field(default="switch", init=False)
    on_long_click: Callable = field(default=None, compare=False, repr=False)
    link_alias: str = None


@dataclass
class Selector:
    key: str = ""
    text: str = ""
    default: int = 0
    items: List[str] = ()
    icon: str = None
    on_change: Callable[[int], None] = field(default=None, compare=False, repr=False)
    type: str = field(default="selector", init=False)
    on_long_click: Callable = field(default=None, compare=False, repr=False)
    link_alias: str = None


@dataclass
class Input:
    key: str
    text: str
    default: str = ""
    subtext: str = None
    icon: str = None
    on_change: Callable[[str], None] = field(default=None, compare=False, repr=False)
    type: str = field(default="input", init=False)
    on_long_click: Callable = field(default=None, compare=False, repr=False)
    link_alias: str = None


@dataclass
class Text:
    text: str
    subtext: str = None
    icon: str = None
    accent: bool = False
    red: bool = False
    on_click: Callable = field(default=None, compare=False, repr=False)
    create_sub_fragment: Callable[[], List[Any]] = field(default=None, compare=False, repr=False)
    type: str = field(default="text", init=False)
    on_long_click: Callable = field(default=None, compare=False, repr=False)
    link_alias: str = None


@dataclass
class Header:
    text: str
    type: str = field(default="header", init=False)


@dataclass
class Divider:
    text: str = None
    type: str = field(default="divider", init=False)


@dataclass
class EditText:
    key: str
    hint: str
    default: str = ""
    multiline: bool = False
    max_length: int = 256
    mask: str = None
    on_change: Callable[[str], None] = field(default=None, compare=False, repr=False)
    type: str = field(default="edit_text", init=False)


@dataclass
class Custom:
    type: str = field(default="custom", init=False)
    item: Any = field(default=None, compare=False, repr=False)
    view: Any = field(default=None, compare=False, repr=False)
    factory: Any = field(default=None, compare=False, repr=False)
    factory_args: Any = field(default=None, compare=False, repr=False)
    on_click: Callable = field(default=None, compare=False, repr=False)
    on_long_click: Callable = field(default=None, compare=False, repr=False)
    create_sub_fragment: Callable[[], List[Any]] = field(default=None, compare=False, repr=False)
    link_alias: str = None


class SimpleSettingFactory:
    instance = JavaStub()

    def __init__(self, *args, **kwargs):
        pass

    def release(self):
        pass

    def __call__(self, *args, create_sub_fragment=None, link_alias=None):
        return Custom(factory=self, create_sub_fragment=create_sub_fragment)
