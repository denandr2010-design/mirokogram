# Web emulation of the exteraGram plugins SDK `file_utils` module: files live in the memory of the page.

import os
from typing import List, Optional

import _web

_ROOT = "/storage"


def _directory(name):
    path = os.path.join(_ROOT, name)
    os.makedirs(path, exist_ok=True)
    return path


def get_plugins_dir() -> str:
    return _directory("plugins")


def get_cache_dir() -> str:
    return _directory("cache")


def get_files_dir() -> str:
    return _directory("files")


def get_images_dir() -> str:
    return _directory("images")


def get_videos_dir() -> str:
    return _directory("videos")


def get_audios_dir() -> str:
    return _directory("audios")


def get_documents_dir() -> str:
    return _directory("documents")


def ensure_dir_exists(path: str):
    os.makedirs(path, exist_ok=True)


def list_dir(path: str, recursive: bool = False, include_files: bool = True, include_dirs: bool = False,
             extensions: Optional[List[str]] = None) -> List[str]:
    result = []
    for root, dirs, files in os.walk(path):
        if include_dirs:
            result.extend(os.path.join(root, name) for name in dirs)
        if include_files:
            result.extend(os.path.join(root, name) for name in files
                          if not extensions or any(name.endswith(extension) for extension in extensions))
        if not recursive:
            break
    return result


def _read(path, mode, **kwargs):
    try:
        with open(path, mode, **kwargs) as file:
            return file.read()
    except OSError as err:
        _web.log("error", f"read_file: {err}")
        return None


def _write(path, content, mode, **kwargs):
    os.makedirs(os.path.dirname(path) or "/", exist_ok=True)
    with open(path, mode, **kwargs) as file:
        file.write(content)


def read_file(file_path: str) -> Optional[str]:
    return _read(file_path, "r", encoding="utf-8")


def read_file_bytes(file_path: str) -> Optional[bytes]:
    return _read(file_path, "rb")


def write_file(file_path: str, content: str):
    _write(file_path, content, "w", encoding="utf-8")


def write_file_bytes(file_path: str, content: bytes):
    _write(file_path, content, "wb")


def delete_file(path: str) -> bool:
    try:
        os.remove(path)
        return True
    except OSError:
        return False
