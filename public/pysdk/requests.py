# Minimal `requests` replacement for plugins running in the browser. Requests go through a synchronous
# XMLHttpRequest in the plugin worker, so the target server must allow CORS.

import base64
import json as _json
from urllib.parse import urlencode

import js

__version__ = "2.32.0-web"


class RequestException(IOError):
    def __init__(self, *args, response=None, request=None):
        super().__init__(*args)
        self.response = response
        self.request = request


class HTTPError(RequestException):
    pass


class ConnectionError(RequestException):
    pass


class Timeout(RequestException):
    pass


class ReadTimeout(Timeout):
    pass


class ConnectTimeout(ConnectionError, Timeout):
    pass


class TooManyRedirects(RequestException):
    pass


class JSONDecodeError(ValueError):
    pass


class exceptions:
    RequestException = RequestException
    HTTPError = HTTPError
    ConnectionError = ConnectionError
    Timeout = Timeout
    ReadTimeout = ReadTimeout
    ConnectTimeout = ConnectTimeout
    TooManyRedirects = TooManyRedirects
    JSONDecodeError = JSONDecodeError


class CaseInsensitiveDict(dict):
    def __init__(self, data=None):
        super().__init__()
        for key, value in (data or {}).items():
            self[key] = value

    def __setitem__(self, key, value):
        super().__setitem__(key.lower(), value)

    def __getitem__(self, key):
        return super().__getitem__(key.lower())

    def get(self, key, default=None):
        return super().get(key.lower(), default)

    def __contains__(self, key):
        return super().__contains__(key.lower())


class Response:
    def __init__(self, status_code, reason, headers, content, url):
        self.status_code = status_code
        self.reason = reason
        self.headers = CaseInsensitiveDict(headers)
        self.content = content
        self.url = url
        self.encoding = "utf-8"
        self.history = []

    @property
    def ok(self):
        return 200 <= self.status_code < 400

    @property
    def text(self):
        return self.content.decode(self.encoding or "utf-8", errors="replace")

    def json(self, **kwargs):
        try:
            return _json.loads(self.text, **kwargs)
        except ValueError as err:
            raise JSONDecodeError(str(err))

    def raise_for_status(self):
        if not self.ok:
            raise HTTPError(f"{self.status_code} {self.reason} for url: {self.url}", response=self)

    def iter_content(self, chunk_size=1024, decode_unicode=False):
        for index in range(0, len(self.content), chunk_size or len(self.content) or 1):
            chunk = self.content[index:index + chunk_size]
            yield chunk.decode("utf-8", errors="replace") if decode_unicode else chunk

    def iter_lines(self, decode_unicode=False, **kwargs):
        for line in self.content.splitlines():
            yield line.decode("utf-8", errors="replace") if decode_unicode else line

    def close(self):
        pass

    def __bool__(self):
        return self.ok

    def __repr__(self):
        return f"<Response [{self.status_code}]>"


def request(method, url, params=None, data=None, json=None, headers=None, timeout=None, files=None, **kwargs):
    headers = dict(headers or {})
    if params:
        url += ("&" if "?" in url else "?") + urlencode(params, doseq=True)

    body = None
    if json is not None:
        body = _json.dumps(json, ensure_ascii=False).encode("utf-8")
        headers.setdefault("Content-Type", "application/json")
    elif isinstance(data, dict):
        body = urlencode(data, doseq=True).encode("utf-8")
        headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
    elif isinstance(data, str):
        body = data.encode("utf-8")
    elif isinstance(data, (bytes, bytearray)):
        body = bytes(data)
    if files:
        raise RequestException("Загрузка файлов не поддерживается в веб-версии")

    timeout_ms = 0
    if isinstance(timeout, (int, float)):
        timeout_ms = int(timeout * 1000)
    elif isinstance(timeout, tuple) and timeout:
        timeout_ms = int(sum(t for t in timeout if t) * 1000)

    result = js.pyHost.http(
        method.upper(), url, _json.dumps(headers),
        base64.b64encode(body).decode("ascii") if body is not None else None,
        timeout_ms,
    )
    if result.error:
        message = str(result.error)
        if "timeout" in message.lower():
            raise Timeout(message)
        raise ConnectionError(f"{message} (сервер не ответил или не разрешает запросы из браузера — CORS)")

    response = Response(int(result.status), str(result.statusText), _json.loads(result.headers),
                        base64.b64decode(result.body), str(result.url or url))
    return response


def get(url, params=None, **kwargs):
    return request("GET", url, params=params, **kwargs)


def post(url, data=None, json=None, **kwargs):
    return request("POST", url, data=data, json=json, **kwargs)


def put(url, data=None, **kwargs):
    return request("PUT", url, data=data, **kwargs)


def patch(url, data=None, **kwargs):
    return request("PATCH", url, data=data, **kwargs)


def delete(url, **kwargs):
    return request("DELETE", url, **kwargs)


def head(url, **kwargs):
    return request("HEAD", url, **kwargs)


class Session:
    def __init__(self):
        self.headers = CaseInsensitiveDict()
        self.params = {}

    def request(self, method, url, headers=None, **kwargs):
        merged = dict(self.headers)
        merged.update(headers or {})
        return request(method, url, headers=merged, **kwargs)

    def get(self, url, **kwargs):
        return self.request("GET", url, **kwargs)

    def post(self, url, data=None, json=None, **kwargs):
        return self.request("POST", url, data=data, json=json, **kwargs)

    def put(self, url, data=None, **kwargs):
        return self.request("PUT", url, data=data, **kwargs)

    def delete(self, url, **kwargs):
        return self.request("DELETE", url, **kwargs)

    def close(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


session = Session
