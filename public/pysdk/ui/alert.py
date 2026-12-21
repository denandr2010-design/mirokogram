# Web emulation of the exteraGram plugins SDK `ui.alert` module: dialogs are shown by the host page.

import _web


class AlertDialogBuilder:
    ALERT_TYPE_MESSAGE = 0
    ALERT_TYPE_LOADING = 2
    ALERT_TYPE_SPINNER = 3

    BUTTON_POSITIVE = -1
    BUTTON_NEGATIVE = -2
    BUTTON_NEUTRAL = -3

    def __init__(self, context=None, progress_style=ALERT_TYPE_MESSAGE, *args, **kwargs):
        self._title = ""
        self._message = ""
        self._buttons = {}
        self._items = None
        self._items_listener = None
        self._dismiss_listener = None
        self._progress_style = progress_style
        self._shown = False

    def get_context(self):
        return None

    def set_title(self, title):
        self._title = str(title or "")
        return self

    def set_message(self, message):
        self._message = str(message or "")
        return self

    def set_message_text_view_clickable(self, clickable):
        return self

    def set_positive_button(self, text, listener=None):
        self._buttons[self.BUTTON_POSITIVE] = (str(text), listener)
        return self

    def set_negative_button(self, text, listener=None):
        self._buttons[self.BUTTON_NEGATIVE] = (str(text), listener)
        return self

    def set_neutral_button(self, text, listener=None):
        self._buttons[self.BUTTON_NEUTRAL] = (str(text), listener)
        return self

    def set_items(self, items, listener=None, *args):
        self._items = [str(item) for item in items]
        self._items_listener = listener
        return self

    def set_on_dismiss_listener(self, listener):
        self._dismiss_listener = listener
        return self

    def __getattr__(self, name):
        if name.startswith("set_") or name.startswith("make_"):
            return lambda *args, **kwargs: self
        raise AttributeError(name)

    def create(self):
        return self

    def show(self):
        if self._progress_style != self.ALERT_TYPE_MESSAGE:
            return self
        self._shown = True
        payload = {
            "title": self._title,
            "message": self._message,
            "items": self._items,
            "positive": self._buttons.get(self.BUTTON_POSITIVE, (None,))[0],
            "negative": self._buttons.get(self.BUTTON_NEGATIVE, (None,))[0],
            "neutral": self._buttons.get(self.BUTTON_NEUTRAL, (None,))[0],
        }

        def on_result(result, error):
            if not self._shown or result is None:
                return
            if result.get("item") is not None and self._items_listener:
                self._items_listener(self, int(result["item"]))
            button = result.get("button")
            if button is not None and button in self._buttons and self._buttons[button][1]:
                self._buttons[button][1](self, button)
            if self._dismiss_listener:
                self._dismiss_listener(self)

        _web.host_call("alert", [payload], on_result)
        return self

    def dismiss(self):
        self._shown = False

    def get_dialog(self):
        return None

    def get_button(self, button_type):
        return None

    def set_progress(self, progress):
        pass

    def set_cancelable(self, cancelable):
        pass

    def set_canceled_on_touch_outside(self, cancel):
        pass
