# Web emulation of the exteraGram plugins SDK `ui.alert` module: dialogs are shown by the host page.

import _web
from _javaemu import Emulated, View


def _texts(view):
    return [item.text for item in view.walk() if item.text and type(item).__name__ not in ("EditText", "CheckBox")]


def _collect_fields(view, fields, controls):
    """Turns a tree of Android views into the flat list of fields that the page can draw."""
    kind = type(view).__name__

    def add(**field):
        controls.append(view)
        fields.append({**field, "id": len(controls) - 1})

    if kind == "EditText":
        add(kind="input", value=view.text, hint=view.hint)
        return
    if kind in ("CheckBox", "Switch"):
        add(kind="check", value=view.isChecked(), label=view.text)
        return
    # A row with a check box and texts is one labelled field
    checks = [child for child in view.children if type(child).__name__ in ("CheckBox", "Switch")]
    if len(checks) == 1:
        labels = [text for child in view.children if child is not checks[0] for text in _texts(child)]
        view = checks[0]
        add(kind="check", value=view.isChecked(), label=view.text or (labels[0] if labels else ""),
            sublabel="\n".join(labels if view.text else labels[1:]))
        return
    if view.click_listener is not None:
        label = " · ".join(_texts(view)) or str(getattr(view, "hint", "") or "")
        if label:
            add(kind="button", text=label)
            return
    if view.text:
        fields.append({"kind": "text", "text": view.text})
    for child in view.children:
        if isinstance(child, View):
            _collect_fields(child, fields, controls)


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
        fields = []
        controls = []
        if isinstance(self._view, View):
            _collect_fields(self._view, fields, controls)
        payload = {
            "fields": fields,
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
            for index, value in (result.get("values") or {}).items():
                control = controls[int(index)]
                if isinstance(value, bool):
                    control.setChecked(value)
                else:
                    control.setText(value)
            if result.get("field") is not None:
                controls[int(result["field"])].performClick()
                return
            if result.get("item") is not None and self._items_listener:
                _call_listener(self._items_listener, self, int(result["item"]))
            button = result.get("button")
            if button is not None and button in self._buttons:
                _call_listener(self._buttons[button][1], self, button)
            if self._dismiss_listener:
                if hasattr(self._dismiss_listener, "onDismiss"):
                    self._dismiss_listener.onDismiss(self)
                else:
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
