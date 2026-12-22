import { getActions, getGlobal } from '../global';

import type { ApiMessage } from '../api/types';

import { getPeerTitle } from '../global/helpers/peers';
import { selectPeer } from '../global/selectors';
import { getTranslationFn } from '../util/localization';

const WIDTH = 1080;
const PADDING = 90;
const BUBBLE_PADDING = 48;
const FONT_SIZE = 44;
const LINE_HEIGHT = 60;
const SMALL_FONT_SIZE = 32;
const RADIUS = 48;
const MAX_LINES = 60;
const FONT_FAMILY = 'system-ui, -apple-system, sans-serif';

export async function shareMessagePicture(message: ApiMessage) {
  const { showNotification } = getActions();
  const blob = await drawMessage(message);
  if (!blob) {
    showNotification({ message: 'Не получилось нарисовать картинку' });
    return;
  }

  const file = new File([blob], 'message.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function drawMessage(message: ApiMessage) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const sender = message.senderId ? selectPeer(getGlobal(), message.senderId) : undefined;
  const name = (sender && getPeerTitle(getTranslationFn(), sender)) || '';
  const date = new Date(message.date * 1000)
    .toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const maxTextWidth = WIDTH - (PADDING + BUBBLE_PADDING) * 2;

  context.font = `${FONT_SIZE}px ${FONT_FAMILY}`;
  const lines = wrapText(context, message.content.text!.text, maxTextWidth);
  const textWidth = Math.max(...lines.map((line) => context.measureText(line).width));
  context.font = `600 ${SMALL_FONT_SIZE}px ${FONT_FAMILY}`;
  const nameWidth = Math.min(context.measureText(name).width, maxTextWidth);
  context.font = `${SMALL_FONT_SIZE}px ${FONT_FAMILY}`;
  const bubbleWidth = Math.max(textWidth, nameWidth, context.measureText(date).width) + BUBBLE_PADDING * 2;
  const nameHeight = name ? LINE_HEIGHT : 0;
  const bubbleHeight = nameHeight + lines.length * LINE_HEIGHT + LINE_HEIGHT + BUBBLE_PADDING * 1.5;

  canvas.width = WIDTH;
  canvas.height = bubbleHeight + PADDING * 2;

  const gradient = context.createLinearGradient(0, 0, WIDTH, canvas.height);
  gradient.addColorStop(0, '#8A76FF');
  gradient.addColorStop(1, '#2B2540');
  context.fillStyle = gradient;
  context.fillRect(0, 0, WIDTH, canvas.height);

  context.fillStyle = '#17151F';
  context.beginPath();
  context.roundRect(PADDING, PADDING, bubbleWidth, bubbleHeight, RADIUS);
  context.fill();

  context.textBaseline = 'middle';
  const x = PADDING + BUBBLE_PADDING;
  let y = PADDING + BUBBLE_PADDING * 0.75 + LINE_HEIGHT / 2;
  if (name) {
    context.font = `600 ${SMALL_FONT_SIZE}px ${FONT_FAMILY}`;
    context.fillStyle = '#B9A9FF';
    context.fillText(name, x, y, maxTextWidth);
    y += LINE_HEIGHT;
  }
  context.font = `${FONT_SIZE}px ${FONT_FAMILY}`;
  context.fillStyle = '#FFFFFF';
  lines.forEach((line) => {
    context.fillText(line, x, y);
    y += LINE_HEIGHT;
  });
  context.font = `${SMALL_FONT_SIZE}px ${FONT_FAMILY}`;
  context.fillStyle = '#8E8A9E';
  context.textAlign = 'right';
  context.fillText(date, PADDING + bubbleWidth - BUBBLE_PADDING, y);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png');
  });
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  text.split('\n').forEach((paragraph) => {
    let line = '';
    paragraph.split(' ').forEach((word) => {
      const next = line ? `${line} ${word}` : word;
      if (context.measureText(next).width <= maxWidth) {
        line = next;
        return;
      }
      if (line) lines.push(line);
      line = '';
      Array.from(word).forEach((letter) => {
        if (context.measureText(line + letter).width > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += letter;
      });
    });
    lines.push(line);
  });
  return lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), '…'] : lines;
}
