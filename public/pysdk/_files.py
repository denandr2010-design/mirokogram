# Files of plugins live in the memory of the page. Small ones, such as notes and settings, are handed to the page to keep
# and come back on the next start.

import base64
import builtins
import io
import os

import _web

ROOTS = ("/data", "/storage", "/files", "/sdcard")
SKIPPED = ("cache", ".plugin", ".part", ".tmp", ".dex", ".apk", ".so")
MAX_FILE = 256 * 1024
MAX_TOTAL = 2 * 1024 * 1024
SAVE_DELAY = 1500

_open = io.open
_remove, _rename, _replace = os.remove, os.rename, os.replace
_is_planned = False
_saved = None

for _path in ("/data/data/com.exteragram.messenger/files", "/data/data/com.exteragram.messenger/cache",
              "/data/user/0/com.exteragram.messenger/files", "/storage/emulated/0/Download", "/sdcard/Download"):
    os.makedirs(_path, exist_ok=True)


def _get_is_kept(path):
    path = str(path)
    return path.startswith(ROOTS) and not any(part in path.lower() for part in SKIPPED)


def _plan(path):
    global _is_planned
    if _is_planned or not _get_is_kept(path):
        return
    _is_planned = True
    _web.schedule_page(save, SAVE_DELAY)


def open_and_note(file, mode="r", *args, **kwargs):
    result = _open(file, mode, *args, **kwargs)
    if any(letter in mode for letter in "wax+") and not isinstance(file, int):
        _plan(os.fspath(file) if not isinstance(file, bytes) else "")
    return result


def _noted(function):
    def run(path, *args, **kwargs):
        result = function(path, *args, **kwargs)
        _plan(args[0] if args and isinstance(args[0], str) else path)
        return result

    return run


def save():
    global _is_planned, _saved
    _is_planned = False
    files = {}
    total = 0
    for root in ROOTS:
        for folder, _, names in os.walk(root):
            for name in names:
                path = os.path.join(folder, name)
                if not _get_is_kept(path) or os.path.islink(path):
                    continue
                size = os.path.getsize(path)
                if size > MAX_FILE or total + size > MAX_TOTAL:
                    continue
                total += size
                with _open(path, "rb") as file:
                    files[path] = base64.b64encode(file.read()).decode()
    if files != _saved:
        _saved = files
        _web.host_call("saveFiles", [files])


def restore(files):
    global _saved
    for path, content in files.items():
        if not _get_is_kept(path) or ".." in path:
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with _open(path, "wb") as file:
            file.write(base64.b64decode(content))
    _saved = files


builtins.open = io.open = open_and_note
os.remove = os.unlink = _noted(_remove)
os.rename, os.replace = _noted(_rename), _noted(_replace)
