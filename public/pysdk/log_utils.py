# Web emulation of the exteraGram plugins SDK `log_utils` module.

import _web


class Logger:
    def __init__(self, plugin_id=None, *args, **kwargs):
        self.plugin_id = plugin_id

    def _log(self, level, message, *args):
        if args:
            try:
                message = str(message) % args
            except Exception:
                message = " ".join([str(message), *map(str, args)])
        _web.log(level, message, self.plugin_id)

    def debug(self, message, *args, **kwargs):
        self._log("info", message, *args)

    def info(self, message, *args, **kwargs):
        self._log("info", message, *args)

    def warning(self, message, *args, **kwargs):
        self._log("warn", message, *args)

    warn = warning

    def error(self, message, *args, **kwargs):
        self._log("error", message, *args)

    def exception(self, message, *args, **kwargs):
        import traceback
        self._log("error", f"{message}\n{traceback.format_exc()}", *args)

    def __call__(self, message, *args):
        self._log("info", message, *args)


def _plugin_logger(plugin_id=None):
    return Logger(plugin_id)


def _reset_plugin_logger(plugin_id=None):
    pass
