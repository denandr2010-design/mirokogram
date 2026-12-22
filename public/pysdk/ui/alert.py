# Web emulation of the exteraGram plugins SDK `ui.alert` module: dialogs are shown by the host page.

import _web
from _javaemu import Emulated, JavaStub
from _views import View, Window


def _call_listener(listener, dialog, which):
    """Listeners are plain functions in the SDK and objects with onClick/onDismiss in Java code."""
    if listener is None:
        return
    for name in ("onClick", "onDismiss"):
        method = getattr(type(listener), name, None)
        if method is not None:
            args = (dialog, which) if name == "onClick" else (dialog,)
            getattr(listener, name)(*args)
            return
    if callable(listener):
        listener(dialog, which)


class AlertDialogBuilder:
    ALERT_TYPE_MESSAGE = 0
    ALERT_TYPE_LOADING = 2
    ALERT_TYPE_SPINNER = 3

    BUTTON_POSITIVE = -1
    BUTTON_NEGATIVE = -2
    BUTTON_NEUTRAL = -3

    # `Dialog` and `BottomSheet` show themselves through a builder too
    _kind = "dialog"
    _owner = None

    def __init__(self, context=None, progress_style=ALERT_TYPE_MESSAGE, *args, **kwargs):
        self._title = ""
        self._message = ""
        self._buttons = {}
        self._items = None
        self._items_listener = None
        self._dismiss_listener = None
        self._view = None
        self._progress_style = progress_style
        self._shown = False
        self._window = None
        self._is_cancelable = True

    def get_context(self):
        import _tg
        return _tg._activity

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

    def set_view(self, view, *args):
        self._view = view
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
        if isinstance(self._view, View):
            self._show_window()
            return self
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
                _call_listener(self._items_listener, self, int(result["item"]))
            button = result.get("button")
            if button is not None and button in self._buttons:
                _call_listener(self._buttons[button][1], self._owner or self, button)
            self._handle_close()

        _web.host_call("alert", [payload], on_result)
        return self

    def _show_window(self):
        def on_button(button):
            # Listeners may open the next window, so this one goes first
            self._window.on_close = None
            self._window.close()
            if self._items is not None and button >= 0:
                _call_listener(self._items_listener, self._owner or self, button)
            elif button in self._buttons:
                _call_listener(self._buttons[button][1], self._owner or self, button)
            self._handle_close()

        buttons = {str(key): text for key, (text, _) in self._buttons.items() if text}
        self._window = Window(self._kind, self._view, self._title, buttons, self._message, on_button, self._handle_close)
        self._window.is_cancelable = self._is_cancelable
        self._window.open()

    def _handle_close(self):
        self._shown = False
        listener = self._dismiss_listener
        if listener is None:
            return
        if hasattr(listener, "onDismiss"):
            listener.onDismiss(self._owner or self)
        else:
            listener(self._owner or self)

    def is_shown(self):
        return self._shown

    def dismiss(self):
        self._shown = False
        if self._window is not None:
            self._window.close()

    def get_dialog(self):
        return self

    def get_button(self, button_type):
        return JavaStub()

    def set_progress(self, progress):
        pass

    def set_cancelable(self, cancelable):
        self._is_cancelable = bool(cancelable)
        return self

    def set_canceled_on_touch_outside(self, cancel):
        pass


class AlertDialog(Emulated):
    """org.telegram.ui.ActionBar.AlertDialog, which plugins build directly through Java."""

    def __init__(self, *args):
        pass

    class OnButtonClickListener:
        def onClick(self, dialog, which):
            pass

    class Builder:
        def __init__(self, *args):
            object.__setattr__(self, "_builder", AlertDialogBuilder())

        def setTitle(self, title):
            self._builder.set_title(title)
            return self

        def setMessage(self, message):
            self._builder.set_message(message)
            return self

        def setView(self, view, *args):
            self._builder.set_view(view)
            return self

        def setItems(self, items, *args):
            self._builder.set_items(items, args[-1] if args else None)
            return self

        def setPositiveButton(self, text, listener=None):
            self._builder.set_positive_button(text, listener)
            return self

        def setNegativeButton(self, text, listener=None):
            self._builder.set_negative_button(text, listener)
            return self

        def setNeutralButton(self, text, listener=None):
            self._builder.set_neutral_button(text, listener)
            return self

        def setOnDismissListener(self, listener):
            self._builder.set_on_dismiss_listener(listener)
            return self

        def create(self):
            return self

        def show(self):
            self._builder.show()
            return self

        def dismiss(self):
            self._builder.dismiss()

        def __getattr__(self, name):
            return lambda *args: self
