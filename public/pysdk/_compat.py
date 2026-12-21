# Makes the parts of the standard library that plugins rely on behave in a browser worker:
# threads become scheduled callbacks and urllib goes through the same HTTP bridge as `requests`.

import io
import threading
import urllib.error
import urllib.request

import _web


def _thread_start(self):
    target = self.run
    _web.schedule(target, 0)


def _timer_start(self):
    _web.schedule(lambda: None if getattr(self, "_cancelled", False) else self.function(*self.args, **self.kwargs),
                  int(self.interval * 1000))


def _timer_cancel(self):
    self._cancelled = True


threading.Thread.start = _thread_start
threading.Thread.join = lambda self, timeout=None: None
threading.Thread.is_alive = lambda self: False
threading.Timer.start = _timer_start
threading.Timer.cancel = _timer_cancel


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

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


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
