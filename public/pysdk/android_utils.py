# Web emulation of the exteraGram plugins SDK `android_utils` module.

from typing import Any

import _web


class OnClickListener:
    def __init__(self, fn):
        self.fn = fn

    def onClick(self, view):
        self.fn(view)


class OnLongClickListener:
    def __init__(self, fn):
        self.fn = fn

    def onLongClick(self, view):
        self.fn(view)
        return True


def run_on_ui_thread(func, delay=0):
    _web.schedule(func, delay)


def log(data: Any):
    _web.log("info", data)


def copy_to_clipboard(text: str):
    _web.host_call("copyToClipboard", [str(text)])
    return True


def R(fn):
    class _Runnable:
        def run(self):
            fn()

    return _Runnable()
