# Windows of Android plugins. A plugin builds them from Android views; here the views only remember what they are told,
# and the page draws the tree in the style of the iPhone. Every change is sent again, every touch comes back.

import json

import _javaemu
import _web
from _javaemu import (
    ArrayList, Emulated, JavaString, JavaStub, StubClassMeta, _AndroidUtilities, _module_with, _stub_class,
)
from _javalib import Color, SpannableStringBuilder, StringBuilder, _signed

DENSITY = 3
MATCH, WRAP = -1, -2
MAX_DEPTH = 40
MAX_VIEWS = 1500
MAX_TEXT = 20000

_last_id = 0
_windows = {}
_is_flush_planned = False
_is_wide = False


def _put(target, name, value):
    object.__setattr__(target, name, value)


def _touch():
    """Several changes in a row reach the page as one."""
    global _is_flush_planned
    if _is_flush_planned or not _windows:
        return
    _is_flush_planned = True
    _web.schedule_page(_flush)


def _flush():
    global _is_flush_planned
    _is_flush_planned = False
    for window in list(_windows.values()):
        window.send()


def _number(value, default=0):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _css(px):
    return round(_number(px) / DENSITY, 2)


def _color(value):
    if value is None or isinstance(value, (JavaStub, type)):
        return None
    if isinstance(value, ColorStateList):
        value = value.color
    if isinstance(value, str):
        try:
            value = Color.parseColor(value)
        except ValueError:
            return None
    try:
        number = int(value) & 0xFFFFFFFF
    except (TypeError, ValueError):
        return None
    return f"#{number & 0xFFFFFF:06x}{number >> 24:02x}"


def _call(listener, method, *args):
    if listener is None:
        return None
    handler = getattr(listener, method, None) if not callable(listener) or hasattr(type(listener), method) else listener
    return handler(*args) if callable(handler) else None


# ---------------------------------------------------------------- how things look

class Gravity(Emulated):
    NO_GRAVITY = 0
    TOP, BOTTOM, LEFT, RIGHT = 48, 80, 3, 5
    START, END = 8388611, 8388613
    CENTER_VERTICAL, CENTER_HORIZONTAL, CENTER = 16, 1, 17
    FILL_VERTICAL, FILL_HORIZONTAL, FILL = 112, 7, 119


class Typeface(Emulated):
    NORMAL, BOLD, ITALIC, BOLD_ITALIC = 0, 1, 2, 3

    def __init__(self, family="", is_bold=False, is_italic=False):
        self.family = family
        self.is_bold = is_bold
        self.is_italic = is_italic

    @staticmethod
    def create(family, style=0, *args):
        base = family if isinstance(family, Typeface) else Typeface("mono" if "mono" in str(family) else "")
        style = int(_number(style))
        return Typeface(base.family, base.is_bold or bool(style & 1) or style >= 500, bool(style & 2) and style < 100)

    @staticmethod
    def defaultFromStyle(style):
        return Typeface.create("", style)

    def isBold(self):
        return self.is_bold

    def isItalic(self):
        return self.is_italic


Typeface.DEFAULT = Typeface.SANS_SERIF = Typeface.SERIF = Typeface()
Typeface.DEFAULT_BOLD = Typeface("", True)
Typeface.MONOSPACE = Typeface("mono")


class ColorStateList(Emulated):
    def __init__(self, states=None, colors=(0,)):
        colors = list(colors or (0,))
        # The last state is the ordinary one
        self.color = colors[-1]

    @staticmethod
    def valueOf(color):
        return ColorStateList(None, [color])

    def getDefaultColor(self):
        return self.color


class Drawable(Emulated):
    """Only a filled shape can be drawn, everything else is seen through."""

    def __init__(self, *args):
        self.color = None
        self.gradient = None
        self.radii = None
        self.stroke = None
        self.is_oval = False
        self.icon = None
        self.tint = None

    def style(self):
        result = {}
        if self.color is not None:
            result["bg"] = _color(self.color)
        if self.gradient:
            result["grad"] = self.gradient
        if self.is_oval:
            result["oval"] = 1
        elif self.radii:
            result["rad"] = [_css(radius) for radius in self.radii]
        if self.stroke and self.stroke[0]:
            result["bd"] = [_css(self.stroke[0]), _color(self.stroke[1])]
        return result

    def mutate(self):
        return self

    def setAlpha(self, alpha):
        if self.color is not None and not isinstance(self.color, ColorStateList):
            self.color = _signed(int(self.color) & 0xFFFFFF | (int(alpha) & 255) << 24)
        _touch()

    def setTint(self, color):
        self.tint = color
        _touch()

    def setColorFilter(self, color, *args):
        self.setTint(getattr(color, "color", color))

    def __bool__(self):
        return True


class ColorDrawable(Drawable):
    def __init__(self, color=0):
        super().__init__()
        self.color = color

    def setColor(self, color):
        self.color = color
        _touch()


class GradientDrawable(Drawable):
    RECTANGLE, OVAL, LINE, RING = 0, 1, 2, 3
    LINEAR_GRADIENT, RADIAL_GRADIENT, SWEEP_GRADIENT = 0, 1, 2

    class Orientation(Emulated):
        TOP_BOTTOM, TR_BL, RIGHT_LEFT, BR_TL = 180, 225, 270, 315
        BOTTOM_TOP, BL_TR, LEFT_RIGHT, TL_BR = 0, 45, 90, 135

    def __init__(self, orientation=180, colors=None):
        super().__init__()
        self.angle = orientation if isinstance(orientation, int) else 180
        if colors:
            self.setColors(colors)

    def setColor(self, color):
        self.color = color
        self.gradient = None
        _touch()

    def setColors(self, colors, *args):
        found = [_color(color) for color in colors or ()]
        self.gradient = [self.angle, [color for color in found if color]]
        _touch()

    def setOrientation(self, orientation):
        self.angle = orientation if isinstance(orientation, int) else 180
        if self.gradient:
            self.gradient = [self.angle, self.gradient[1]]
        _touch()

    def setShape(self, shape):
        self.is_oval = shape == 1
        _touch()

    def setCornerRadius(self, radius):
        self.radii = [radius] * 4
        _touch()

    def setCornerRadii(self, radii):
        radii = list(radii or ())
        self.radii = radii[::2] if len(radii) == 8 else None
        _touch()

    def setStroke(self, width, color, *args):
        self.stroke = (width, color)
        _touch()


class RippleDrawable(Drawable):
    def __init__(self, color=None, content=None, mask=None):
        super().__init__()
        self.content = content if isinstance(content, Drawable) else None

    def style(self):
        return self.content.style() if self.content else {}


class StateListDrawable(RippleDrawable):
    def addState(self, states, drawable):
        self.content = drawable if isinstance(drawable, Drawable) else self.content


class PorterDuffColorFilter(Emulated):
    def __init__(self, color=0, mode=None):
        self.color = color


def _rounded(radius, color):
    drawable = GradientDrawable()
    drawable.color = color
    drawable.radii = [radius] * 4
    return drawable


def _resource_name(resource):
    """`R.drawable.msg_copy` is a class with that name, as no real resources exist here."""
    if isinstance(resource, str):
        return resource
    return resource.__name__ if isinstance(resource, type) else ""


class _Icon(Drawable):
    def __init__(self, resource):
        super().__init__()
        self.icon = _resource_name(resource)


class ContextCompat(Emulated):
    @staticmethod
    def getDrawable(context, resource):
        return _Icon(resource)

    @staticmethod
    def getColor(context, resource):
        return -1


class Theme(Emulated):
    """Colors of the page under the names that Telegram for Android gives them."""

    colors = {}

    @staticmethod
    def getColor(key, *args):
        colors = Theme.colors
        name = _resource_name(key).lower()
        text = colors.get("text", -1)
        if "divider" in name or "shadow" in name:
            return colors.get("divider", 0x22888888)
        if "red" in name.replace("featured", "") or "destructive" in name or "error" in name:
            return colors.get("red", Color.RED)
        if "buttontext" in name or "checkboxcheck" in name or "badgetext" in name:
            return -1
        if "selector" in name:
            return 0
        if name.startswith("key_featuredstickers_addbutton") or "buttonbackground" in name or "badgebackground" in name:
            return colors.get("accent", text)
        if "background" in name and "text" not in name and "icon" not in name:
            is_secondary = "gray" in name or "secondary" in name or "search" in name or "field" in name
            return colors.get("secondaryBackground" if is_secondary else "background", Color.BLACK)
        if "gray" in name or "hint" in name or "subtitle" in name or "value" in name and "text2" in name:
            return colors.get("secondaryText", Color.GRAY)
        if any(word in name for word in ("blue", "link", "header", "accent", "checked", "active", "value")):
            return colors.get("accent", text)
        if "green" in name:
            return _signed(0xFF34C759)
        if "icon" in name:
            return colors.get("secondaryText", Color.GRAY)
        return text

    @staticmethod
    def isCurrentThemeDark():
        return bool(Theme.colors.get("isDark", True))

    @staticmethod
    def multAlpha(color, alpha):
        color = int(color) & 0xFFFFFFFF
        return _signed(color & 0xFFFFFF | int((color >> 24) * _number(alpha)) << 24)

    @staticmethod
    def createRoundRectDrawable(radius, color, *args):
        return _rounded(radius, args[-1] if args else color)

    @staticmethod
    def createSimpleSelectorRoundRectDrawable(radius, color, *args):
        return _rounded(radius, color)

    @staticmethod
    def createCircleDrawable(size, color):
        drawable = GradientDrawable()
        drawable.color = color
        drawable.is_oval = True
        return drawable

    createSimpleSelectorCircleDrawable = staticmethod(lambda size, color, *args: Theme.createCircleDrawable(size, color))

    class AdaptiveRipple(Emulated):
        @staticmethod
        def filledRect(color=0, *radii):
            return _rounded((_number(radii[0]) if radii else 0) * DENSITY, color)

        filledRectByKey = staticmethod(lambda key, *radii: Theme.AdaptiveRipple.filledRect(Theme.getColor(key), *radii))


# ---------------------------------------------------------------- places

class LayoutParams(Emulated):
    MATCH_PARENT = FILL_PARENT = MATCH
    WRAP_CONTENT = WRAP

    def __init__(self, width=WRAP, height=WRAP, extra=None, *args):
        source = width if isinstance(width, LayoutParams) else None
        self.width = source.width if source else width
        self.height = source.height if source else height
        self.weight = extra if isinstance(extra, float) else 0
        self.gravity = extra if isinstance(extra, int) and not isinstance(extra, bool) else 0
        self.leftMargin = self.topMargin = self.rightMargin = self.bottomMargin = 0

    def __setattr__(self, name, value):
        name = {"marginStart": "leftMargin", "marginEnd": "rightMargin"}.get(name, name)
        object.__setattr__(self, name, value)
        _touch()

    def setMargins(self, left, top, right, bottom):
        self.leftMargin, self.topMargin, self.rightMargin, self.bottomMargin = left, top, right, bottom

    def setMarginStart(self, value):
        self.leftMargin = value

    def setMarginEnd(self, value):
        self.rightMargin = value

    def style(self):
        margins = [_css(value) for value in (self.topMargin, self.rightMargin, self.bottomMargin, self.leftMargin)]
        return {
            "w": _size(self.width), "h": _size(self.height),
            **({"grow": _number(self.weight)} if _number(self.weight) else {}),
            **({"at": int(_number(self.gravity))} if _number(self.gravity) else {}),
            **({"mg": margins} if any(margins) else {}),
        }


def _size(value):
    value = _number(value, WRAP)
    return int(value) if value in (MATCH, WRAP) else _css(value)


def _dp_size(value):
    return value if value in (MATCH, WRAP) else _number(value) * DENSITY


class LayoutHelper(Emulated):
    MATCH_PARENT, WRAP_CONTENT = MATCH, WRAP

    @staticmethod
    def _create(width, height, args):
        params = LayoutParams(_dp_size(width), _dp_size(height))
        args = list(args)
        margins = args[-4:] if len(args) >= 4 else None
        for value in args[:-4] if margins else args:
            if isinstance(value, float):
                params.weight = value
            else:
                params.gravity = value
        if margins:
            params.setMargins(*(_number(value) * DENSITY for value in margins))
        return params

    @staticmethod
    def createLinear(width, height, *args):
        return LayoutHelper._create(width, height, args)

    @staticmethod
    def createFrame(width, height, gravity=0, *args):
        # The gravity may come as a float, but a frame has no weights
        return LayoutHelper._create(width, height, [int(_number(gravity)), *args])

    createScroll = createFrameRelatively = createFrame
    createLinearRelatively = createRelative = createLinear
    createFrameMatchParent = staticmethod(lambda: LayoutParams(MATCH, MATCH))


# ---------------------------------------------------------------- views

class _ViewMeta(StubClassMeta):
    pass


_COPIED = {"minH": "setMinimumHeight", "minW": "setMinimumWidth"}


class View(JavaStub, metaclass=_ViewMeta):
    VISIBLE, INVISIBLE, GONE = 0, 4, 8
    NO_ID = -1
    TEXT_ALIGNMENT_CENTER = 4
    kind = "box"

    LayoutParams = LayoutParams

    def __init__(self, *args, **kwargs):
        global _last_id
        super().__init__()
        _last_id += 1
        for name, value in {
            "view_id": _last_id, "children": [], "parent": None, "text": "", "text_style": {}, "revision": 0,
            "hint": "", "checked": False, "is_enabled": True, "visibility": 0, "look": {}, "background": None,
            "params": None, "listeners": {}, "tags": {}, "image": None, "tint": None, "own_id": -1,
        }.items():
            _put(self, name, value)

    # Tree

    def addView(self, child, *args):
        if not isinstance(child, View):
            return
        args = list(args)
        params = args.pop() if args and isinstance(args[-1], LayoutParams) else None
        index = int(args[0]) if len(args) == 1 and isinstance(args[0], int) else -1
        if len(args) >= 2 and params is None:
            params = LayoutParams(args[-2], args[-1])
        if params is not None:
            _put(child, "params", params)
        if child.parent is not None:
            child.parent.removeView(child)
        self.children.insert(index if 0 <= index <= len(self.children) else len(self.children), child)
        _put(child, "parent", self)
        _touch()

    def removeView(self, child):
        if child in self.children:
            self.children.remove(child)
            _put(child, "parent", None)
            _touch()

    def removeViewAt(self, index):
        if 0 <= index < len(self.children):
            self.removeView(self.children[index])

    def removeAllViews(self):
        for child in list(self.children):
            self.removeView(child)

    removeAllViewsInLayout = removeAllViews

    def getChildCount(self):
        return len(self.children)

    def getChildAt(self, index):
        return self.children[index] if 0 <= index < len(self.children) else None

    def indexOfChild(self, child):
        return self.children.index(child) if child in self.children else -1

    def getParent(self):
        return self.parent

    def getRootView(self):
        view = self
        while view.parent is not None:
            view = view.parent
        return view

    def walk(self):
        yield self
        for child in self.children:
            yield from child.walk()

    def setId(self, value):
        _put(self, "own_id", value)

    def getId(self):
        return self.own_id

    def findViewById(self, value):
        return next((view for view in self.walk() if view.own_id == value), None)

    def setTag(self, *args):
        self.tags[args[0] if len(args) > 1 else None] = args[-1]

    def getTag(self, key=None):
        return self.tags.get(key)

    findViewWithTag = lambda self, tag: next((view for view in self.walk() if view.getTag() == tag), None)  # noqa: E731

    def getContext(self):
        import _tg
        return _tg._activity

    # Texts and values

    def setText(self, text, *args):
        value = text if isinstance(text, StringBuilder) else "" if text is None or isinstance(text, JavaStub) else str(text)
        if str(value) != str(self.text) or isinstance(value, StringBuilder):
            _put(self, "text", value)
            _put(self, "revision", self.revision + 1)
            _touch()

    def append(self, text):
        self.setText(str(self.text) + str(text))

    def getText(self):
        return JavaString(str(self.text))

    def length(self):
        return len(str(self.text))

    def setHint(self, hint):
        self._set("hint", str(hint or ""))

    setHintText = setHint

    def getHint(self):
        return self.hint

    def setChecked(self, checked, *args):
        is_changed = self.checked != bool(checked)
        self._set("checked", bool(checked))
        if is_changed:
            _call(self.listeners.get("check"), "onCheckedChanged", self, self.checked)

    def isChecked(self):
        return self.checked

    def toggle(self):
        self.setChecked(not self.checked)

    def _set(self, name, value):
        if getattr(self, name) != value:
            _put(self, name, value)
            _touch()

    def _style(self, **values):
        self.look.update(values)
        _touch()

    # Look

    def setLayoutParams(self, params):
        if isinstance(params, LayoutParams):
            self._set("params", params)

    def getLayoutParams(self):
        if self.params is None:
            _put(self, "params", LayoutParams())
        return self.params

    def requestLayout(self):
        _touch()

    invalidate = postInvalidate = requestLayout

    def setPadding(self, left=0, top=0, right=0, bottom=0):
        self._style(pd=[_css(top), _css(right), _css(bottom), _css(left)])

    setPaddingRelative = setPadding

    def _padding(self, index):
        return int(self.look.get("pd", (0, 0, 0, 0))[index] * DENSITY)

    getPaddingTop = lambda self: self._padding(0)  # noqa: E731
    getPaddingRight = getPaddingEnd = lambda self: self._padding(1)  # noqa: E731
    getPaddingBottom = lambda self: self._padding(2)  # noqa: E731
    getPaddingLeft = getPaddingStart = lambda self: self._padding(3)  # noqa: E731

    def setBackground(self, drawable):
        self._set("background", drawable if isinstance(drawable, Drawable) else None)

    setBackgroundDrawable = setBackground

    def getBackground(self):
        return self.background

    def setBackgroundColor(self, color):
        self.setBackground(ColorDrawable(color))

    def setVisibility(self, visibility):
        self._set("visibility", int(_number(visibility)))

    def getVisibility(self):
        return self.visibility

    def isShown(self):
        return self.visibility == 0

    def setAlpha(self, alpha):
        self._style(al=round(_number(alpha, 1), 3))

    def getAlpha(self):
        return self.look.get("al", 1.0)

    def setEnabled(self, is_enabled):
        self._set("is_enabled", bool(is_enabled))

    def isEnabled(self):
        return self.is_enabled

    def setMinimumHeight(self, value):
        self._style(minH=_css(value))

    def setMinimumWidth(self, value):
        self._style(minW=_css(value))

    setMinHeight, setMinWidth = setMinimumHeight, setMinimumWidth

    def setMaxHeight(self, value):
        self._style(maxH=_css(value))

    def setRotation(self, value):
        self._style(rot=_number(value))

    def setClipToOutline(self, value):
        self._style(clip=1 if value else 0)

    # Sizes are known to the page alone; a phone is assumed for plugins that place things by hand
    def getWidth(self):
        width = self.params.width if self.params else MATCH
        return int(width) if _number(width) > 0 else _AndroidUtilities.displaySize.x

    def getHeight(self):
        height = self.params.height if self.params else WRAP
        return int(height) if _number(height) > 0 else 48 * DENSITY

    getMeasuredWidth, getMeasuredHeight = getWidth, getHeight

    # Touches

    def _listen(self, name, listener):
        self.listeners[name] = None if isinstance(listener, JavaStub) and not isinstance(listener, View) else listener
        _touch()

    def setOnClickListener(self, listener):
        self._listen("click", listener)

    def setOnLongClickListener(self, listener):
        self._listen("long", listener)

    def setOnCheckedChangeListener(self, listener):
        self._listen("check", listener)

    @property
    def click_listener(self):
        return self.listeners.get("click")

    def hasOnClickListeners(self):
        return self.click_listener is not None

    def performClick(self):
        _call(self.click_listener, "onClick", self)
        return True

    callOnClick = performClick

    def performLongClick(self):
        _call(self.listeners.get("long"), "onLongClick", self)
        return True

    def performHapticFeedback(self, *args):
        return True

    def handle(self, event, value):
        """Answers what the user has done on the page."""
        if event == "click":
            self.performClick()
        elif event == "long":
            self.performLongClick()

    def post(self, runnable, *args):
        _AndroidUtilities.runOnUIThread(runnable, *args)
        return True

    def postDelayed(self, runnable, delay=0):
        _AndroidUtilities.runOnUIThread(runnable, delay)
        return True

    def removeCallbacks(self, *args):
        return True

    def animate(self):
        return _Animator(self)

    # Sending

    def describe(self):
        return {}

    def serialize(self, budget, depth=0):
        budget[0] -= 1
        if budget[0] < 0 or depth > MAX_DEPTH:
            return None
        style = {**self.look, **(self.params.style() if self.params else {})}
        if self.background is not None:
            style.update(self.background.style())
        if self.visibility:
            style["hide"] = 1 if self.visibility == 8 else 2
        node = {"i": self.view_id, "t": self.kind, "s": style}
        if self.click_listener is not None:
            node["click"] = 1
        if self.listeners.get("long") is not None:
            node["long"] = 1
        if not self.is_enabled:
            node["off"] = 1
        node.update(self.describe())
        children = [child.serialize(budget, depth + 1) for child in self.children if child.visibility != 8]
        if children:
            node["c"] = [child for child in children if child]
        return node

    def __bool__(self):
        return True

    def __len__(self):
        return len(self.children)

    def __eq__(self, other):
        return self is other

    def __hash__(self):
        return id(self)


class _Animator:
    """Goes to the end at once: the page moves things on its own."""

    def __init__(self, view):
        self._view = view

    def alpha(self, value):
        self._view.setAlpha(value)
        return self

    def rotation(self, value):
        self._view.setRotation(value)
        return self

    def withEndAction(self, action):
        _AndroidUtilities.runOnUIThread(action)
        return self

    def withStartAction(self, action):
        return self.withEndAction(action)

    def setListener(self, listener):
        if listener is not None and hasattr(type(listener), "onAnimationEnd"):
            _web.schedule(lambda: listener.onAnimationEnd(None))
        return self

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return lambda *args: self


class LinearLayout(View):
    HORIZONTAL, VERTICAL = 0, 1

    def __init__(self, *args):
        super().__init__(*args)
        self.look["dir"] = "row"

    def setOrientation(self, orientation):
        self._style(dir="column" if orientation == 1 else "row")

    def getOrientation(self):
        return 1 if self.look["dir"] == "column" else 0

    def setGravity(self, gravity):
        self._style(g=int(_number(gravity)))


class FrameLayout(View):
    def __init__(self, *args):
        super().__init__(*args)
        self.look["dir"] = "frame"


class ScrollView(FrameLayout):
    kind = "scroll"


class HorizontalScrollView(ScrollView):
    def __init__(self, *args):
        super().__init__(*args)
        self.look["dir"] = "side"


class RecyclerView(View):
    """Lists made by an adapter are not supported: they stay empty."""

    kind = "scroll"


class GridLayout(View):
    def __init__(self, *args):
        super().__init__(*args)
        self.look.update(dir="grid", cols=2)

    def setColumnCount(self, count):
        self._style(cols=max(int(_number(count, 2)), 1))


class TextView(View):
    kind = "text"

    def setTextSize(self, *args):
        unit, size = args if len(args) > 1 else (1, args[0])
        self._style(fs=_css(size) if unit == 0 else round(_number(size, 16), 2))

    def setTextColor(self, color):
        self._style(col=_color(color))

    setLinkTextColor = lambda self, color: None  # noqa: E731

    def setHintTextColor(self, color):
        self._style(hcol=_color(color))

    setHintColor = setHintTextColor

    def setGravity(self, gravity):
        self._style(g=int(_number(gravity)))

    def setTextAlignment(self, alignment):
        if alignment == 4:
            self._style(g=17)

    def setTypeface(self, typeface, style=0):
        if not isinstance(typeface, Typeface):
            typeface = Typeface()
        style = int(_number(style))
        self._style(fw=1 if typeface.is_bold or style & 1 else 0, fi=1 if typeface.is_italic or style & 2 else 0,
                    mono=1 if typeface.family == "mono" else 0)

    def setMaxLines(self, count):
        self._style(ml=int(_number(count)))

    setLines = setMaxLines

    def setSingleLine(self, is_single=True):
        self._style(ml=1 if is_single else 0)

    def setLineSpacing(self, extra, multiplier=1):
        self._style(ls=_css(extra), lh=_number(multiplier, 1))

    def setAllCaps(self, is_on):
        self._style(caps=1 if is_on else 0)

    def setPaintFlags(self, flags):
        flags = int(_number(flags))
        self._style(strike=1 if flags & 16 else 0, under=1 if flags & 8 else 0)

    def getPaintFlags(self):
        return 0

    def setTextIsSelectable(self, is_on):
        self._style(sel=1 if is_on else 0)

    def setCompoundDrawablesWithIntrinsicBounds(self, left=None, *args):
        icon = left.icon if isinstance(left, Drawable) else _resource_name(left)
        self._style(icon=icon or None)

    def describe(self):
        text = str(self.text)[:MAX_TEXT]
        spans = _describe_spans(self.text) if isinstance(self.text, SpannableStringBuilder) else None
        return {"x": text, **({"sp": spans} if spans else {})}


class Button(TextView):
    kind = "button"

    def __init__(self, *args):
        super().__init__(*args)
        self.look["g"] = 17


class EditText(TextView):
    kind = "input"

    def setInputType(self, value):
        value = int(_number(value))
        self._style(num=1 if value & 15 == 2 else 0, multi=1 if value & 0x20000 else 0,
                    secret=1 if value & 0xFF0 in (0x80, 0x90, 0xE0) or value & 15 == 2 and value & 0x10 else 0)

    def setSelection(self, *args):
        pass

    def getSelectionStart(self):
        return self.length()

    getSelectionEnd = getSelectionStart

    def requestFocus(self, *args):
        self._style(focus=1)
        return True

    def clearFocus(self):
        self._style(focus=0)

    def addTextChangedListener(self, watcher):
        self.listeners.setdefault("text", []).append(watcher)

    def setFieldText(self, text, *args):
        self.setText(text)

    def setText(self, text, *args):
        old = str(self.text)
        super().setText(text)
        if str(self.text) != old:
            self._notify(old)

    def _notify(self, old):
        text = JavaString(str(self.text))
        for watcher in self.listeners.get("text", ()):
            _call_if_any(watcher, "beforeTextChanged", JavaString(old), 0, len(old), len(text))
            _call_if_any(watcher, "onTextChanged", text, 0, len(old), len(text))
            _call_if_any(watcher, "afterTextChanged", text)

    def handle(self, event, value):
        if event == "input":
            old = str(self.text)
            # The page has this text already, so the revision stays
            _put(self, "text", str(value))
            self._notify(old)
        else:
            super().handle(event, value)

    def describe(self):
        return {"x": str(self.text)[:MAX_TEXT], "r": self.revision, "hint": self.hint}


def _call_if_any(target, name, *args):
    if hasattr(type(target), name):
        getattr(target, name)(*args)


class CheckBox(TextView):
    kind = "check"

    def performClick(self):
        self.toggle()
        return super().performClick()

    def handle(self, event, value):
        if event == "check":
            self.setChecked(bool(value))
            super().performClick()
        else:
            super().handle(event, value)

    def describe(self):
        return {"x": str(self.text)[:MAX_TEXT], "v": 1 if self.checked else 0}


class Switch(CheckBox):
    kind = "switch"


class RadioButton(CheckBox):
    kind = "radio"


class PassiveSwitch(Switch):
    """Switches of Telegram only show a state, the row around them takes the touch."""

    def describe(self):
        return {**super().describe(), "pass": 1}


class PassiveCheck(CheckBox):
    def describe(self):
        return {**super().describe(), "pass": 1}

    setText = lambda self, *args: None  # noqa: E731


class ImageView(View):
    kind = "image"

    class ScaleType(Emulated):
        CENTER, CENTER_CROP, CENTER_INSIDE, FIT_CENTER, FIT_XY = "none", "cover", "contain", "contain", "fill"

    def setImageResource(self, resource):
        self._set("image", _Icon(resource))

    def setImageDrawable(self, drawable):
        self._set("image", drawable if isinstance(drawable, Drawable) else None)

    def setColorFilter(self, color, *args):
        self._set("tint", getattr(color, "color", color) if color is not None else None)

    def setImageTintList(self, colors):
        self._set("tint", colors)

    def setScaleType(self, kind):
        self._style(fit=kind if isinstance(kind, str) else "contain")

    def setForUserOrChat(self, peer, *args):
        peer_id = getattr(peer, "id", None)
        if isinstance(peer_id, int):
            is_user = "user" in type(peer).__name__.lower()
            self._style(peer=_web.android_to_web(peer_id if is_user else -peer_id))

    def setRoundRadius(self, *args):
        self._style(rad=[_css(args[0])] * 4)

    def describe(self):
        icon = self.image.icon if self.image is not None else None
        tint = self.tint if self.tint is not None else self.image.tint if self.image is not None else None
        shape = self.image.style() if self.image is not None and not icon else {}
        return {"icon": icon, "tint": _color(tint), **({"shape": shape} if shape else {})}


class ProgressBar(View):
    kind = "progress"

    def __init__(self, *args):
        super().__init__(*args)
        _put(self, "progress", None)
        _put(self, "limit", 100)

    def setProgress(self, value, *args):
        # Telegram counts from 0 to 1, Android up to `max`
        self._set("progress", _number(value))

    def getProgress(self):
        return int(self.progress or 0)

    def setMax(self, value):
        self._set("limit", _number(value, 100) or 100)

    def getMax(self):
        return int(self.limit)

    def describe(self):
        return {"v": None if self.progress is None else self.progress / self.limit}


class LineProgressView(ProgressBar):
    def __init__(self, *args):
        super().__init__(*args)
        _put(self, "progress", 0)
        _put(self, "limit", 1)


class SeekBar(ProgressBar):
    kind = "seek"

    def __init__(self, *args):
        super().__init__(*args)
        _put(self, "progress", 0)

    def setOnSeekBarChangeListener(self, listener):
        self._listen("seek", listener)

    def handle(self, event, value):
        if event != "seek":
            super().handle(event, value)
            return
        listener = self.listeners.get("seek")
        self._set("progress", round(_number(value) * self.limit))
        _call_if_any(listener, "onProgressChanged", self, self.getProgress(), True)
        _call_if_any(listener, "onStopTrackingTouch", self)


class WebView(View):
    """A page of a plugin. It is drawn apart from everything else, see `plugin-web.html`."""

    kind = "web"

    def __init__(self, *args):
        super().__init__(*args)
        _put(self, "interfaces", {})
        _put(self, "clients", {})
        _put(self, "page", 0)
        _put(self, "code", [])

    def getSettings(self):
        return JavaStub()

    def addJavascriptInterface(self, target, name):
        self.interfaces[str(name)] = target

    def setWebViewClient(self, client):
        self.clients["view"] = client

    def setWebChromeClient(self, client):
        self.clients["chrome"] = client

    def _show(self, content):
        _put(self, "page", self.page + 1)
        _web.host_call("setWindowPage", [self.view_id, {**content, "names": list(self.interfaces)}])
        _touch()

    def loadDataWithBaseURL(self, base, data, *args):
        self._show({"html": str(data)})

    def loadData(self, data, *args):
        self._show({"html": str(data)})

    def loadUrl(self, url, *args):
        url = str(url)
        if url.startswith("javascript:"):
            self.evaluateJavascript(url[11:])
        elif url.startswith("https://"):
            self._show({"url": url})

    def evaluateJavascript(self, code, callback=None):
        # Its result is not brought back
        self.code.append(str(code))
        _touch()

    def reload(self):
        _touch()

    def canGoBack(self):
        return False

    def handle(self, event, value):
        if event == "js":
            name, method, args = value
            handler = getattr(self.interfaces.get(name), str(method), None)
            if callable(handler) and not str(method).startswith("_"):
                handler(*args)
        elif event == "url":
            _call_if_any(self.clients.get("view"), "shouldOverrideUrlLoading", self, JavaString(value))
        elif event == "alert":
            _call_if_any(self.clients.get("chrome"), "onJsAlert", self, "", JavaString(value), JavaStub())
        elif event == "loaded":
            _call_if_any(self.clients.get("view"), "onPageFinished", self, "")

    def describe(self):
        return {"r": self.page, "js": self.code[-20:], "n": len(self.code)}


# ---------------------------------------------------------------- rows of the Telegram settings

class _Cell(LinearLayout):
    """A row with a title, a value or a second line, an icon and perhaps a switch."""

    kind = "cell"

    def __init__(self, *args):
        super().__init__(*args)
        _put(self, "cell", {})

    def _fill(self, **values):
        self.cell.update({name: value for name, value in values.items()})
        _touch()

    def setText(self, text, *args):
        self._fill(x=str(text or ""))

    def setTextAndIcon(self, text, icon=None, *args):
        self._fill(x=str(text or ""), icon=_resource_name(icon) or None)

    def setTextAndValue(self, text, value, *args):
        self._fill(x=str(text or ""), val=str(value or ""))

    def setTextAndValueAndIcon(self, text, value, icon=None, *args):
        self._fill(x=str(text or ""), val=str(value or ""), icon=_resource_name(icon) or None)

    def setTextAndCheck(self, text, checked, *args):
        self._fill(x=str(text or ""), v=1 if checked else 0)

    def setTextAndValueAndCheck(self, text, value, checked, *args):
        self._fill(x=str(text or ""), sub=str(value or ""), v=1 if checked else 0)

    def setColors(self, icon_color=None, text_color=None):
        self._fill(red=1 if "red" in _resource_name(text_color).lower() else 0)

    def setChecked(self, checked, *args):
        self._fill(v=1 if checked else 0)

    def isChecked(self):
        return bool(self.cell.get("v"))

    def getCheckBox(self):
        return self

    def describe(self):
        return dict(self.cell)


class HeaderCell(_Cell):
    kind = "header"


class NoteCell(_Cell):
    kind = "note"


class ButtonWithCounterView(TextView):
    kind = "main"

    def setLoading(self, is_loading):
        self.setEnabled(not is_loading)


# ---------------------------------------------------------------- styles of a part of the text

def _span_class(name, kind):
    def __init__(self, value=None, *args):
        self.value = value

    return type(name, (Emulated,), {
        "__init__": __init__, "span_kind": kind, "getURL": lambda self: self.value, "SPAN_EXCLUSIVE_EXCLUSIVE": 33,
    })


StyleSpan = _span_class("StyleSpan", "style")
ForegroundColorSpan = _span_class("ForegroundColorSpan", "color")
BackgroundColorSpan = _span_class("BackgroundColorSpan", "back")
RelativeSizeSpan = _span_class("RelativeSizeSpan", "scale")
URLSpan = _span_class("URLSpan", "url")
UnderlineSpan = _span_class("UnderlineSpan", "under")
StrikethroughSpan = _span_class("StrikethroughSpan", "strike")
TypefaceSpan = _span_class("TypefaceSpan", "face")


def _describe_spans(text):
    result = []
    for start, end, span in text._spans[:200]:
        kind, value = getattr(span, "span_kind", None), getattr(span, "value", None)
        if kind == "style":
            style = int(_number(value))
            look = {"fw": style & 1, "fi": 1 if style & 2 else 0}
        elif kind == "face":
            is_bold = isinstance(value, Typeface) and value.is_bold
            look = {"fw": 1 if is_bold else 0, "mono": 0 if is_bold else 1 if "mono" in str(value).lower() else 0}
        elif kind in ("color", "back"):
            look = {"col" if kind == "color" else "bg": _color(value)}
        elif kind == "scale":
            look = {"em": _number(value, 1)}
        elif kind == "url":
            look = {"url": str(value)}
        elif kind in ("under", "strike"):
            look = {kind: 1}
        else:
            continue
        result.append([start, end, look])
    return result


# ---------------------------------------------------------------- windows

class ActivityInfo(Emulated):
    SCREEN_ORIENTATION_UNSPECIFIED, SCREEN_ORIENTATION_LANDSCAPE, SCREEN_ORIENTATION_PORTRAIT = -1, 0, 1
    SCREEN_ORIENTATION_SENSOR_LANDSCAPE, SCREEN_ORIENTATION_REVERSE_LANDSCAPE = 6, 8
    SCREEN_ORIENTATION_USER_LANDSCAPE = 11


def set_orientation(value):
    global _is_wide
    _is_wide = _number(value, 1) in (0, 6, 8, 11)
    _touch()


class Window:
    """A tree on the screen: a dialog, a sheet from below or a whole screen."""

    _count = 0

    def __init__(self, kind, view, title="", buttons=None, message="", on_button=None, on_close=None, actions=None):
        Window._count += 1
        self.id = Window._count
        self.plugin_id = _web.current_plugin_id()
        self.kind = kind
        self.view = view
        self.title = title
        self.message = message
        self.buttons = buttons or {}
        self.on_button = on_button
        self.on_close = on_close
        self.actions = actions or []
        # A page needs the whole screen
        if view is not None and any(isinstance(item, WebView) for item in view.walk()):
            self.kind = "screen"
        self.is_cancelable = True
        self._sent = None

    def open(self):
        _windows[self.id] = self
        self.send()

    def send(self):
        payload = {
            "id": self.id, "pluginId": self.plugin_id, "kind": self.kind, "title": str(self.title or ""),
            "message": str(self.message or ""), "buttons": self.buttons, "isCancelable": self.is_cancelable,
            "isWide": self.kind == "screen" and _is_wide,
            "actions": self.actions, "view": self.view.serialize([MAX_VIEWS]) if self.view is not None else None,
        }
        text = json.dumps(payload, ensure_ascii=False, default=str)
        if text == self._sent:
            return
        self._sent = text
        _web.host_call("showWindow", [payload])

    def close(self, is_told=False):
        if _windows.pop(self.id, None) is None:
            return
        if not is_told:
            _web.host_call("closeWindow", [self.id])
        if self.on_close:
            self.on_close()


def handle_event(window_id, view_id, event, value):
    window = _windows.get(window_id)
    if window is None:
        return
    with _web.plugin_scope(window.plugin_id):
        try:
            if event == "close":
                window.close(True)
            elif event == "button":
                if window.on_button:
                    window.on_button(value)
            elif window.view is not None:
                view = next((view for view in window.view.walk() if view.view_id == view_id), None)
                if view is not None and view.is_enabled:
                    view.handle(event, value)
        except Exception:
            _web.log_exception("window: ")
    _touch()


def close_plugin_windows(plugin_id):
    for window in [window for window in _windows.values() if window.plugin_id == plugin_id]:
        window.on_close = None
        window.close()


class Dialog(Emulated):
    """android.app.Dialog and what grows from it."""

    BUTTON_POSITIVE, BUTTON_NEGATIVE, BUTTON_NEUTRAL = -1, -2, -3
    _kind = "dialog"

    def __init__(self, *args):
        from ui.alert import AlertDialogBuilder
        self._builder = AlertDialogBuilder()
        self._builder._kind = self._kind
        self._builder._owner = self
        self._builder.set_on_dismiss_listener(self._handle_dismiss)
        self._dismiss_listener = None

    def _handle_dismiss(self, *args):
        _call(self._dismiss_listener, "onDismiss", self)
        self.onDismissed()

    def onDismissed(self):
        pass

    def setCustomView(self, view, *args):
        self._builder.set_view(view)
        return self

    setContentView = setView = setCustomView

    def addContentView(self, view, params=None):
        self._builder.set_view(view)

    def setTitle(self, title, *args):
        self._builder.set_title(title)
        return self

    def setMessage(self, message):
        self._builder.set_message(message)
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
        self._dismiss_listener = listener
        return self

    def setCancelable(self, is_cancelable):
        self._builder.set_cancelable(is_cancelable)
        return self

    def show(self):
        self._builder.show()
        return self

    def create(self):
        return self

    def dismiss(self, *args):
        self._builder.dismiss()

    cancel = hide = dismiss

    def isShowing(self):
        return self._builder.is_shown()

    def getContext(self):
        import _tg
        return _tg._activity

    def getDismissRunnable(self):
        return self.dismiss

    def getWindow(self):
        return JavaStub()

    def findViewById(self, value):
        view = self._builder._view
        return view.findViewById(value) if isinstance(view, View) else None

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return (lambda *args: self) if name.startswith("set") else JavaStub()

    def __bool__(self):
        return True


class BottomSheet(Dialog):
    _kind = "sheet"


BottomSheet.Builder = BottomSheet


class _ActionBar(Emulated):
    def __init__(self):
        self.title = self.subtitle = ""
        self.items = []
        self.listener = None

    def setTitle(self, title, *args):
        self.title = str(title or "")
        _touch()

    def setSubtitle(self, subtitle, *args):
        self.subtitle = str(subtitle or "")
        _touch()

    def setActionBarMenuOnItemClick(self, listener):
        self.listener = listener

    def createMenu(self):
        return self

    def addItem(self, item_id, icon=None, *args):
        self.items.append({"id": item_id, "icon": _resource_name(icon)})
        return JavaStub()

    addItemWithWidth = addItem


def open_fragment(fragment):
    """A screen of a plugin: whatever its `createView` returns."""
    create = getattr(type(fragment), "createView", None)
    if not callable(create) or isinstance(create, type):
        return False
    if getattr(fragment, "onFragmentCreate", None) and hasattr(type(fragment), "onFragmentCreate"):
        fragment.onFragmentCreate()
    import _tg
    bar = fragment.actionBar
    view = fragment.createView(_tg._activity)
    view = view if isinstance(view, View) else getattr(fragment, "fragmentView", None)
    if not isinstance(view, View):
        return False

    def on_button(value):
        _call(bar.listener, "onItemClick", value)

    def on_close():
        if hasattr(type(fragment), "onFragmentDestroy"):
            fragment.onFragmentDestroy()

    window = Window("screen", view, bar.title, on_button=on_button, on_close=on_close, actions=bar.items)
    _put(fragment, "_window", window)
    window.open()
    return True


# ---------------------------------------------------------------- registration

_NAMES = {
    "android.view": {
        "View": View, "ViewGroup": View, "Gravity": Gravity, "TextureView": View,
    },
    "android.widget": {
        "LinearLayout": LinearLayout, "FrameLayout": FrameLayout, "RelativeLayout": FrameLayout,
        "ScrollView": ScrollView, "HorizontalScrollView": HorizontalScrollView, "GridLayout": GridLayout,
        "TextView": TextView, "Button": Button, "EditText": EditText, "CheckBox": CheckBox, "Switch": Switch,
        "RadioButton": RadioButton, "ToggleButton": Switch, "ImageView": ImageView, "ImageButton": ImageView,
        "ProgressBar": ProgressBar, "SeekBar": SeekBar, "Space": View,
    },
    "android.webkit": {"WebView": WebView},
    "android.content.pm": {"ActivityInfo": ActivityInfo},
    "androidx.core.widget": {"NestedScrollView": ScrollView},
    "androidx.core.content": {"ContextCompat": ContextCompat},
    "androidx.recyclerview.widget": {"RecyclerView": RecyclerView},
    "android.app": {"Dialog": Dialog},
    "android.graphics": {"Typeface": Typeface, "PorterDuffColorFilter": PorterDuffColorFilter},
    "android.graphics.drawable": {
        "Drawable": Drawable, "GradientDrawable": GradientDrawable, "ColorDrawable": ColorDrawable,
        "RippleDrawable": RippleDrawable, "StateListDrawable": StateListDrawable,
    },
    "android.content.res": {"ColorStateList": ColorStateList},
    "android.text.style": {
        "StyleSpan": StyleSpan, "ForegroundColorSpan": ForegroundColorSpan, "BackgroundColorSpan": BackgroundColorSpan,
        "RelativeSizeSpan": RelativeSizeSpan, "URLSpan": URLSpan, "UnderlineSpan": UnderlineSpan,
        "StrikethroughSpan": StrikethroughSpan, "TypefaceSpan": TypefaceSpan,
    },
    "org.telegram.ui.ActionBar": {"BottomSheet": BottomSheet, "Theme": Theme, "SimpleTextView": TextView},
    "org.telegram.ui.Components": {
        "LayoutHelper": LayoutHelper, "EditTextBoldCursor": EditText, "EditTextCaption": EditText,
        "EditTextEffects": EditText, "BackupImageView": ImageView, "RLottieImageView": ImageView,
        "Switch": PassiveSwitch, "CheckBox2": PassiveCheck, "CheckBoxSquare": PassiveCheck, "RadioButton": RadioButton,
        "LineProgressView": LineProgressView, "RadialProgressView": ProgressBar, "RecyclerListView": RecyclerView,
        "SizeNotifierFrameLayout": FrameLayout, "ScaleStateListAnimator": JavaStub(),
        "TypefaceSpan": TypefaceSpan, "ForegroundColorSpanThemable": ForegroundColorSpan,
    },
    "org.telegram.ui.Cells": {
        "TextCell": _Cell, "TextSettingsCell": _Cell, "TextCheckCell": _Cell, "TextCheckCell2": _Cell,
        "TextDetailSettingsCell": _Cell, "TextDetailCell": _Cell, "RadioCell": _Cell, "HeaderCell": HeaderCell,
        "TextInfoPrivacyCell": NoteCell, "ShadowSectionCell": NoteCell,
    },
    "org.telegram.ui.Stories.recorder": {"ButtonWithCounterView": ButtonWithCounterView},
}


def _lazy_screens():
    """Screens are emulated in `_tg`, which loads later."""
    import _tg
    return {"BaseFragment": _tg.BaseFragment}


def _register(name, attrs, more=None):
    factory = _javaemu._EMULATED.get(name)

    def build():
        module = factory() if factory else _module_with(name)
        module.__dict__.update(attrs)
        if more:
            module.__dict__.update(more())
        return module

    _javaemu._EMULATED[name] = build


for _name, _attrs in _NAMES.items():
    _register(_name, _attrs, _lazy_screens if _name == "org.telegram.ui.ActionBar" else None)

for _listener in ("OnClickListener", "OnLongClickListener", "OnTouchListener", "OnAttachStateChangeListener"):
    type.__setattr__(View, _listener, _stub_class(_listener, "android.view.View"))
