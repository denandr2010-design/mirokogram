# Makes blocking Python code work in a browser worker. Every plugin entry point runs on its own
# WebAssembly stack (JavaScript Promise Integration), so sleep(), locks, events and HTTP requests
# suspend only the calling "thread" while the others keep running.

import io
import queue
import threading
import time
import urllib.error
import urllib.request

import js
from pyodide.ffi import can_run_sync, run_sync

import _web

_POLL_START = 0.004
_POLL_MAX = 0.05


class ThreadsUnsupported(BaseException):
    """Ends a background thread in browsers that can't suspend Python code."""


class PluginStopped(BaseException):
    """Unwinds code of a plugin that was turned off or reloaded while it was waiting."""


def wait_promise(promise):
    """Suspends the current Python stack until the promise settles, keeping the plugin scope."""
    saved = list(_web._current_plugin)
    _web._current_plugin.clear()
    try:
        return run_sync(promise)
    finally:
        _web._current_plugin[:] = saved
        if saved and saved[-1][1] is not None and _web.plugins.get(saved[-1][0]) is not saved[-1][2]:
            raise PluginStopped()


def sleep(seconds):
    seconds = max(float(seconds), 0.0)
    if can_run_sync():
        wait_promise(js.pyHost.sleep(int(seconds * 1000)))
    elif seconds > 0.05:
        raise ThreadsUnsupported("sleep")


def _wait_until(predicate, timeout=None):
    """Polls the predicate cooperatively. Returns its last value."""
    if predicate():
        return True
    if timeout is not None and timeout <= 0:
        return False
    if not can_run_sync():
        raise ThreadsUnsupported("wait")
    end = None if timeout is None else time.monotonic() + timeout
    delay = _POLL_START
    while True:
        left = None if end is None else end - time.monotonic()
        if left is not None and left <= 0:
            return bool(predicate())
        sleep(delay if left is None else min(delay, left))
        if predicate():
            return True
        delay = min(delay * 1.5, _POLL_MAX)


class Lock:
    def __init__(self):
        self._locked = False

    def acquire(self, blocking=True, timeout=-1):
        if not self._locked:
            self._locked = True
            return True
        if not blocking:
            return False
        if not _wait_until(lambda: not self._locked, None if timeout is None or timeout < 0 else timeout):
            return False
        self._locked = True
        return True

    def release(self):
        if not self._locked:
            raise RuntimeError("release unlocked lock")
        self._locked = False

    def locked(self):
        return self._locked

    def _at_fork_reinit(self):
        self._locked = False

    def __enter__(self):
        self.acquire()
        return self

    def __exit__(self, *exc):
        self.release()


class RLock:
    def __init__(self):
        self._owner = None
        self._count = 0

    def acquire(self, blocking=True, timeout=-1):
        ident = current_ident()
        if self._owner in (None, ident):
            self._owner = ident
            self._count += 1
            return True
        if not blocking:
            return False
        if not _wait_until(lambda: self._owner is None, None if timeout is None or timeout < 0 else timeout):
            return False
        self._owner = ident
        self._count = 1
        return True

    def release(self):
        if not self._count:
            raise RuntimeError("cannot release un-acquired lock")
        self._count -= 1
        if not self._count:
            self._owner = None

    def __enter__(self):
        self.acquire()
        return self

    def __exit__(self, *exc):
        self.release()


class Event:
    def __init__(self):
        self._flag = False

    def is_set(self):
        return self._flag

    isSet = is_set

    def set(self):
        self._flag = True

    def clear(self):
        self._flag = False

    def wait(self, timeout=None):
        return _wait_until(lambda: self._flag, timeout)


class Condition:
    def __init__(self, lock=None):
        self._lock = lock if lock is not None else RLock()
        self.acquire = self._lock.acquire
        self.release = self._lock.release
        self._waiters = []

    def __enter__(self):
        self._lock.acquire()
        return self

    def __exit__(self, *exc):
        self._lock.release()

    def wait(self, timeout=None):
        ticket = [False]
        self._waiters.append(ticket)
        self._lock.release()
        try:
            return _wait_until(lambda: ticket[0], timeout)
        finally:
            if ticket in self._waiters:
                self._waiters.remove(ticket)
            self._lock.acquire()

    def wait_for(self, predicate, timeout=None):
        end = None if timeout is None else time.monotonic() + timeout
        result = predicate()
        while not result:
            left = None if end is None else end - time.monotonic()
            if left is not None and left <= 0:
                break
            self.wait(left)
            result = predicate()
        return result

    def notify(self, n=1):
        for ticket in self._waiters[:n]:
            ticket[0] = True
        del self._waiters[:n]

    def notify_all(self):
        self.notify(len(self._waiters))

    notifyAll = notify_all


# ---------------------------------------------------------------- threads



def current_ident():
    thread = _web.current_thread_object()
    return id(thread) if thread is not None else 1


def _thread_start(self):
    if getattr(self, "_web_started", False):
        raise RuntimeError("threads can only be started once")
    self._web_started = True
    self._web_done = False

    def body():
        try:
            self.run()
        except ThreadsUnsupported:
            _web.log("error", "Фоновые потоки требуют Safari 27 (iOS 27) или свежий Chrome")
        finally:
            self._web_done = True

    _web.schedule(body, 0, thread=self)


def _thread_join(self, timeout=None):
    if getattr(self, "_web_started", False):
        _wait_until(lambda: self._web_done, timeout)


def _thread_is_alive(self):
    return getattr(self, "_web_started", False) and not getattr(self, "_web_done", True)


class Timer(threading.Thread):
    def __init__(self, interval, function, args=None, kwargs=None):
        super().__init__(daemon=True)
        self.interval = interval
        self.function = function
        self.args = args or []
        self.kwargs = kwargs or {}
        self.finished = Event()

    def cancel(self):
        self.finished.set()

    def start(self):
        self._web_started = True
        self._web_done = False

        def fire():
            try:
                if not self.finished.is_set():
                    self.function(*self.args, **self.kwargs)
                self.finished.set()
            finally:
                self._web_done = True

        _web.schedule(fire, int(self.interval * 1000), thread=self)


class SimpleQueue(queue.Queue):
    def __init__(self):
        super().__init__()


_real_current_thread = threading.current_thread


def current_thread():
    return _web.current_thread_object() or _real_current_thread()


time.sleep = sleep
threading.Lock = Lock
threading.RLock = RLock
threading.Event = Event
threading.Condition = Condition
threading.Timer = Timer
threading.Thread.start = _thread_start
threading.Thread.join = _thread_join
threading.Thread.is_alive = _thread_is_alive
threading.current_thread = current_thread
threading.get_ident = current_ident
queue.SimpleQueue = SimpleQueue

try:
    import concurrent.futures
    import concurrent.futures.thread as _futures_thread

    concurrent.futures.ThreadPoolExecutor = _futures_thread.ThreadPoolExecutor
    concurrent.futures.thread = _futures_thread
except (ImportError, AttributeError):
    pass


# ---------------------------------------------------------------- urllib

class _HTTPResponse(io.BytesIO):
    def __init__(self, response):
        super().__init__(response.content)
        self.status = response.status_code
        self.code = response.status_code
        self.reason = response.reason
        self.headers = response.headers
        self.url = response.url

    def getcode(self):
        return self.status

    def geturl(self):
        return self.url

    def info(self):
        return self.headers

    def getheader(self, name, default=None):
        return self.headers.get(name, default)


def _urlopen(url, data=None, timeout=None, *args, **kwargs):
    import requests
    if isinstance(url, urllib.request.Request):
        method = url.get_method()
        headers = dict(url.header_items())
        body = url.data if data is None else data
        target = url.full_url
    else:
        method = "POST" if data is not None else "GET"
        headers = {}
        body = data
        target = url
    try:
        response = requests.request(method, target, data=body, headers=headers, timeout=timeout)
    except requests.RequestException as err:
        raise urllib.error.URLError(str(err))
    if response.status_code >= 400:
        raise urllib.error.HTTPError(target, response.status_code, response.reason, response.headers,
                                     io.BytesIO(response.content))
    return _HTTPResponse(response)


urllib.request.urlopen = _urlopen
