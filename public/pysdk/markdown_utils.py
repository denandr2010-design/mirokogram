# Web emulation of the exteraGram plugins SDK `markdown_utils` module.

import html
import re
from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional


class TLEntityType(Enum):
    CODE = 'code'
    PRE = 'pre'
    STRIKETHROUGH = 'strikethrough'
    TEXT_LINK = 'text_link'
    BOLD = 'bold'
    ITALIC = 'italic'
    UNDERLINE = 'underline'
    SPOILER = 'spoiler'
    CUSTOM_EMOJI = 'custom_emoji'


@dataclass
class RawEntity:
    type: TLEntityType
    offset: int
    length: int
    language: Optional[str] = None
    url: Optional[str] = None
    document_id: Optional[int] = None

    def to_tlrpc_object(self):
        from _javaemu import TLRPC
        names = {
            TLEntityType.CODE: "TL_messageEntityCode",
            TLEntityType.PRE: "TL_messageEntityPre",
            TLEntityType.STRIKETHROUGH: "TL_messageEntityStrike",
            TLEntityType.TEXT_LINK: "TL_messageEntityTextUrl",
            TLEntityType.BOLD: "TL_messageEntityBold",
            TLEntityType.ITALIC: "TL_messageEntityItalic",
            TLEntityType.UNDERLINE: "TL_messageEntityUnderline",
            TLEntityType.SPOILER: "TL_messageEntitySpoiler",
            TLEntityType.CUSTOM_EMOJI: "TL_messageEntityCustomEmoji",
        }
        return getattr(TLRPC, names[self.type])(offset=self.offset, length=self.length, language=self.language,
                                                url=self.url, document_id=self.document_id)


@dataclass
class ParsedMessage:
    text: str
    entities: List[RawEntity] = field(default_factory=list)


def to_utf16_len(s: str) -> int:
    return len(s.encode("utf-16-le")) // 2


def count_chars_until(string: str, stop_chars: str, start_index: int = 0) -> int:
    count = 0
    for ch in string[start_index:]:
        if ch in stop_chars:
            break
        count += 1
    return count


_INLINE = [
    (re.compile(r"```(\w*)\n?([\s\S]+?)```"), lambda m: f"<pre>{html.escape(m.group(2))}</pre>"),
    (re.compile(r"`([^`\n]+)`"), lambda m: f"<code>{html.escape(m.group(1))}</code>"),
]
_SPANS = [
    (re.compile(r"\*\*([\s\S]+?)\*\*"), "b"),
    (re.compile(r"__([\s\S]+?)__"), "i"),
    (re.compile(r"~~([\s\S]+?)~~"), "s"),
    (re.compile(r"\|\|([\s\S]+?)\|\|"), "spoiler"),
]
_LINK = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)")


def markdown_to_html(markdown: str) -> str:
    placeholders = []

    def keep(fragment):
        placeholders.append(fragment)
        return f"\x00{len(placeholders) - 1}\x00"

    text = markdown
    for pattern, render in _INLINE:
        text = pattern.sub(lambda m: keep(render(m)), text)
    text = html.escape(text, quote=False)
    text = _LINK.sub(lambda m: f'<a href="{html.escape(m.group(2))}">{m.group(1)}</a>', text)
    for pattern, tag in _SPANS:
        if tag == "spoiler":
            text = pattern.sub(lambda m: f'<span data-entity-type="MessageEntitySpoiler">{m.group(1)}</span>', text)
        else:
            text = pattern.sub(lambda m, tag=tag: f"<{tag}>{m.group(1)}</{tag}>", text)
    return re.sub(r"\x00(\d+)\x00", lambda m: placeholders[int(m.group(1))], text)


def parse_markdown(markdown: str) -> ParsedMessage:
    """Returns plain text with entities; supports **bold**, __italic__, ~~strike~~, ||spoiler||, `code`,
    ```pre``` and [text](url)."""
    tokens = re.compile(r"```(\w*)\n?([\s\S]+?)```|`([^`\n]+)`|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|"
                        r"~~([\s\S]+?)~~|\|\|([\s\S]+?)\|\||\[([^\]]+)\]\(([^)\s]+)\)")
    result = ""
    entities = []
    position = 0
    for match in tokens.finditer(markdown):
        result += markdown[position:match.start()]
        offset = to_utf16_len(result)
        if match.group(2) is not None:
            content, entity = match.group(2), RawEntity(TLEntityType.PRE, offset, 0, language=match.group(1) or None)
        elif match.group(3) is not None:
            content, entity = match.group(3), RawEntity(TLEntityType.CODE, offset, 0)
        elif match.group(4) is not None:
            content, entity = match.group(4), RawEntity(TLEntityType.BOLD, offset, 0)
        elif match.group(5) is not None:
            content, entity = match.group(5), RawEntity(TLEntityType.ITALIC, offset, 0)
        elif match.group(6) is not None:
            content, entity = match.group(6), RawEntity(TLEntityType.STRIKETHROUGH, offset, 0)
        elif match.group(7) is not None:
            content, entity = match.group(7), RawEntity(TLEntityType.SPOILER, offset, 0)
        else:
            content, entity = match.group(8), RawEntity(TLEntityType.TEXT_LINK, offset, 0, url=match.group(9))
        result += content
        entity.length = to_utf16_len(content)
        entities.append(entity)
        position = match.end()
    result += markdown[position:]
    return ParsedMessage(result, entities)
