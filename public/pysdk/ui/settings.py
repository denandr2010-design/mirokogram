# Web emulation of the exteraGram plugins SDK `ui.settings` module.
# The public API follows exteraGram's SDK (GPL-3.0-or-later, https://github.com/exteraSquad/exteraGram).

from dataclasses import dataclass, field
from typing import Any, Callable, List


@dataclass
class Switch:
    key: str
    text: str
    default: bool
    subtext: str = None
    icon: str = None
    on_change: Callable[[bool], None] = field(default=None, compare=False, repr=False)
    type: str = field(default="switch", init=False)
    on_long_click: Callable = field(default=None, compare=False, repr=False)
    link_alias: str = None


@dataclass
class Selector:
    key: str
    text: str
    default: int
    items: List[str]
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
    def __init__(self, *args, **kwargs):
        pass

    def release(self):
        pass

    def __call__(self, *args, create_sub_fragment=None, link_alias=None):
        return Custom(factory=self, create_sub_fragment=create_sub_fragment)
