import type { ChangeEvent } from 'react';
import { useEffect, useRef, useState } from '../../lib/teact/teact';
import { getActions, getGlobal } from '../../global';

import type { PluginView, PluginViewStyle } from '../../plugins/pluginHost';

import { selectPeer } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import buildStyle from '../../util/buildStyle';
import { getAndroidIcon } from '../../plugins/androidIcons';

import useLastCallback from '../../hooks/useLastCallback';

import Avatar from '../common/Avatar';
import Icon from '../common/icons/Icon';
import PluginWebView from './PluginWebView';

import styles from './PluginWindows.module.scss';

type Direction = 'row' | 'column' | 'frame' | 'grid' | 'side';

type OwnProps = {
  node: PluginView;
  parentDirection: Direction;
  parentGravity?: number;
  onEvent: (viewId: number, event: string, value?: unknown) => void;
};

const MATCH = -1;
const LONG_PRESS_TIME = 500;
const MAX_SIZE = 4000;
const COLOR_REGEX = /^#[0-9a-f]{8}$/;
const HORIZONTAL_MASK = 7;
const VERTICAL_MASK = 112;

// Everything here comes from a plugin, so only numbers and colors get into the styles
function px(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${Math.max(-MAX_SIZE, Math.min(value, MAX_SIZE))}px` : undefined;
}

function color(value: unknown) {
  return typeof value === 'string' && COLOR_REGEX.test(value) ? value : undefined;
}

function pxList(value: unknown) {
  return Array.isArray(value) && value.length <= 4 ? value.map((item) => px(item) || 0).join(' ') : undefined;
}

function rule(name: string, value: string | number | undefined) {
  return value === undefined ? undefined : `${name}: ${value}`;
}

function getHorizontal(gravity: number) {
  const value = gravity & HORIZONTAL_MASK;
  return value === 1 ? 'center' : value === 5 ? 'end' : value === 3 ? 'start' : undefined;
}

function getVertical(gravity: number) {
  const value = gravity & VERTICAL_MASK;
  return value === 16 ? 'center' : value === 80 ? 'end' : value === 48 ? 'start' : undefined;
}

function buildSize(style: PluginViewStyle, direction: Direction, parentGravity: number, kind: string) {
  const isInColumn = direction === 'column';
  const isInFrame = direction === 'frame';
  const width = style.w ?? (isInColumn || isInFrame ? MATCH : undefined);
  const height = style.h ?? (isInFrame && kind !== 'text' ? MATCH : undefined);
  const gravity = Number(style.at) || 0;
  const horizontal = getHorizontal(gravity) || getHorizontal(parentGravity);
  const vertical = getVertical(gravity) || getVertical(parentGravity);
  const grow = Number(style.grow) || 0;
  const fixedWidth = typeof width === 'number' && width >= 0 && !(grow && !isInColumn) ? px(width) : undefined;
  const fixedHeight = typeof height === 'number' && height >= 0 && !(grow && isInColumn) ? px(height) : undefined;

  if (isInFrame) {
    return [
      'grid-area: 1 / 1',
      rule('width', width === MATCH ? undefined : fixedWidth || 'fit-content'),
      rule('height', height === MATCH ? undefined : fixedHeight || 'fit-content'),
      rule('justify-self', width === MATCH ? 'stretch' : getHorizontal(gravity) || 'start'),
      rule('align-self', height === MATCH ? 'stretch' : getVertical(gravity) || 'start'),
    ];
  }
  const cross = isInColumn ? width : height;
  return [
    rule('width', fixedWidth),
    rule('height', fixedHeight),
    rule('align-self', cross === MATCH ? 'stretch' : (isInColumn ? horizontal : vertical) || 'start'),
    grow ? `flex: ${grow} 1 0` : (isInColumn ? height : width) === MATCH ? 'flex: 1 1 auto' : 'flex: 0 1 auto',
    !isInColumn && 'min-width: 0',
  ];
}

function buildShape(style: PluginViewStyle) {
  const gradient = Array.isArray(style.grad) ? style.grad as [number, string[]] : undefined;
  const gradientColors = gradient?.[1].map(color).filter(Boolean) || [];
  const border = Array.isArray(style.bd) ? style.bd as [number, string] : undefined;
  return [
    rule('background-color', color(style.bg)),
    gradientColors.length > 1
      ? `background-image: linear-gradient(${Number(gradient![0]) || 0}deg, ${gradientColors.join(', ')})` : undefined,
    rule('border-radius', style.oval ? '50%' : pxList(style.rad)),
    border && color(border[1]) ? `border: ${px(border[0])} solid ${border[1]}` : undefined,
  ];
}

function buildText(style: PluginViewStyle) {
  const gravity = Number(style.g) || 0;
  const vertical = getVertical(gravity);
  return [
    rule('font-size', px(style.fs)),
    rule('color', color(style.col)),
    rule('font-weight', style.fw ? '600' : undefined),
    rule('font-style', style.fi ? 'italic' : undefined),
    rule('font-family', style.mono ? 'var(--font-family-monospace)' : undefined),
    rule('text-align', getHorizontal(gravity)),
    vertical && vertical !== 'start' ? `display: grid; align-content: ${vertical}` : undefined,
    rule('line-height', Number(style.lh) > 1 ? Math.min(Number(style.lh), 3) * 1.25 : undefined),
    rule('text-transform', style.caps ? 'uppercase' : undefined),
    style.strike || style.under
      ? `text-decoration: ${[style.strike && 'line-through', style.under && 'underline'].filter(Boolean).join(' ')}`
      : undefined,
  ];
}

function PluginText({ node }: { node: PluginView }) {
  const text = node.x || '';
  if (!node.sp?.length) return <>{text}</>;

  const borders = new Set([0, text.length]);
  node.sp.forEach(([start, end]) => {
    borders.add(Math.max(0, Math.min(start, text.length)));
    borders.add(Math.max(0, Math.min(end, text.length)));
  });
  const points = [...borders].sort((a, b) => a - b);
  return (
    <>
      {points.slice(0, -1).map((start, index) => {
        const end = points[index + 1];
        const look: PluginViewStyle = Object.assign({}, ...node.sp!
          .filter(([from, to]) => from <= start && to >= end).map(([, , part]) => part));
        const part = text.slice(start, end);
        const { url } = look;
        const style = buildStyle(
          ...buildText(look), rule('background-color', color(look.bg)),
          rule('font-size', Number(look.em) ? `${Math.min(Number(look.em), 4)}em` : undefined),
        );
        return typeof url === 'string' ? (
          <span
            key={start}
            role="link"
            tabIndex={0}
            className={styles.link}
            style={style}
            onClick={(e) => {
              e.stopPropagation();
              getActions().openUrl({ url });
            }}
          >
            {part}
          </span>
        ) : <span key={start} style={style}>{part}</span>;
      })}
    </>
  );
}

// A tree comes from the sandbox anew after each change, so there is nothing to memoize
const PluginViewNode = ({ node, parentDirection, parentGravity = 0, onEvent }: OwnProps) => {
  const { i: id, t: kind, s: style } = node;
  const longPressRef = useRef<number>();
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement>();
  // The field answers at once, and the plugin learns about it later
  const [draft, setDraft] = useState<{ text: string; revision?: number }>({ text: node.x || '', revision: node.r });
  const value = draft.revision === node.r ? draft.text : node.x || '';

  useEffect(() => {
    if (style.focus) fieldRef.current?.focus();
  }, [style.focus]);

  const handleClick = useLastCallback((e: React.UIEvent) => {
    e.stopPropagation();
    if (longPressRef.current === -1) {
      longPressRef.current = undefined;
      return;
    }
    onEvent(id, 'click');
  });

  const handlePressStart = useLastCallback(() => {
    longPressRef.current = window.setTimeout(() => {
      longPressRef.current = -1;
      onEvent(id, 'long');
    }, LONG_PRESS_TIME);
  });

  const handlePressEnd = useLastCallback(() => {
    if (longPressRef.current !== -1) window.clearTimeout(longPressRef.current);
  });

  const handleInput = useLastCallback((e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const text = e.currentTarget.value;
    setDraft({ text, revision: node.r });
    onEvent(id, 'input', text);
  });

  const isPressable = Boolean(node.click || node.long) && !node.off;
  const direction = (style.dir as Direction | undefined) || 'frame';
  const gravity = Number(style.g) || 0;
  const isTextual = ['text', 'button', 'input', 'check', 'switch', 'radio', 'main'].includes(kind);

  const base = [
    ...buildSize(style, parentDirection, parentGravity, kind),
    ...buildShape(style),
    ...(isTextual ? buildText(style) : []),
    rule('padding', pxList(style.pd)),
    rule('margin', pxList(style.mg)),
    rule('opacity', typeof style.al === 'number' ? Math.max(0, Math.min(style.al, 1)) : undefined),
    rule('min-height', px(style.minH)),
    rule('min-width', px(style.minW)),
    rule('max-height', px(style.maxH)),
    rule('transform', style.rot ? `rotate(${Number(style.rot) || 0}deg)` : undefined),
    style.hide === 2 ? 'visibility: hidden' : undefined,
    style.clip ? 'overflow: hidden' : undefined,
  ];

  const pressProps = {
    onClick: node.click && !node.off ? handleClick : undefined,
    onTouchStart: node.long ? handlePressStart : undefined,
    onTouchEnd: node.long ? handlePressEnd : undefined,
    onTouchMove: node.long ? handlePressEnd : undefined,
    role: isPressable ? 'button' : undefined,
    tabIndex: isPressable ? 0 : undefined,
  };
  const className = buildClassName(isPressable && styles.pressable, node.off && styles.disabled);

  function renderChildren() {
    return node.c?.map((child) => (
      <PluginViewNode
        key={child.i}
        node={child}
        parentDirection={direction === 'side' ? 'row' : direction}
        parentGravity={direction === 'row' || direction === 'column' ? gravity : 0}
        onEvent={onEvent}
      />
    ));
  }

  function renderIcon(name?: string, tint?: string) {
    const icon = getAndroidIcon(name);
    return icon && <Icon name={icon} style={buildStyle(rule('color', color(tint)))} />;
  }

  function renderMark(shape: 'check' | 'switch' | 'radio') {
    return <span className={buildClassName(styles.mark, styles[shape], Boolean(node.v) && styles.on)} aria-hidden />;
  }

  switch (kind) {
    case 'text':
    case 'button':
    case 'main': {
      const lines = Number(style.ml) || 0;
      return (
        <div
          className={buildClassName(
            className, styles.text, kind !== 'text' && !style.bg && styles[kind],
            Boolean(style.sel) && styles.selectable,
          )}
          style={buildStyle(...base)}
          dir="auto"
          {...pressProps}
        >
          <span
            className={lines === 1 ? styles.oneLine : lines ? styles.clamped : undefined}
            style={lines > 1 ? `-webkit-line-clamp: ${lines}` : undefined}
          >
            {renderIcon(style.icon as string)}
            <PluginText node={node} />
          </span>
          {renderChildren()}
        </div>
      );
    }
    case 'input': {
      const props = {
        className: buildClassName(
          styles.input, !style.bg && !style.bd && styles.plainInput, Boolean(style.secret) && styles.secret,
        ),
        style: buildStyle(
          ...base, color(style.hcol) ? `--plugin-hint-color: ${color(style.hcol)}` : undefined,
        ),
        value,
        placeholder: node.hint,
        dir: 'auto' as const,
        disabled: Boolean(node.off),
        autoComplete: 'off',
        onChange: handleInput,
      };
      return style.multi || (style.ml !== 1 && !style.num && !style.secret && value.includes('\n')) ? (
        <textarea {...props} rows={Math.min(Math.max(value.split('\n').length, 3), 8)} />
      ) : <input {...props} type="text" inputMode={style.num ? 'numeric' : undefined} />;
    }
    case 'check':
    case 'switch':
    case 'radio':
      if (node.pass) return <span style={buildStyle(...base)}>{renderMark(kind)}</span>;
      return (
        <div
          className={buildClassName(styles.checkRow, styles.pressable, node.off && styles.disabled)}
          style={buildStyle(...base)}
          role={kind === 'radio' ? 'radio' : kind === 'switch' ? 'switch' : 'checkbox'}
          aria-checked={Boolean(node.v)}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            if (!node.off) onEvent(id, 'check', !node.v);
          }}
        >
          {kind !== 'switch' && renderMark(kind)}
          {node.x && <span className={styles.checkText}><PluginText node={node} /></span>}
          {kind === 'switch' && renderMark(kind)}
        </div>
      );
    case 'image': {
      const peer = typeof style.peer === 'string' ? selectPeer(getGlobal(), style.peer) : undefined;
      return (
        <div
          className={buildClassName(className, styles.image)}
          style={buildStyle(...base, ...(node.shape ? buildShape(node.shape) : []))}
          {...pressProps}
        >
          {peer ? <Avatar peer={peer} className={styles.avatar} />
            : renderIcon(node.icon, node.tint) || (node.click ? <Icon name="more" /> : undefined)}
        </div>
      );
    }
    case 'web':
      return <PluginWebView node={node} style={buildStyle(...base)} onEvent={onEvent} />;
    case 'cell':
      return (
        <div
          className={buildClassName(className, styles.cell, Boolean(node.red) && styles.red)}
          style={buildStyle(...base)}
          {...pressProps}
        >
          {renderIcon(node.icon)}
          <span className={styles.cellText}>
            {node.x}
            {node.sub && <span className={styles.cellNote}>{node.sub}</span>}
          </span>
          {node.val && <span className={styles.cellValue}>{node.val}</span>}
          {node.v !== undefined && renderMark('switch')}
        </div>
      );
    case 'header':
    case 'note':
      return <div className={styles[kind]} style={buildStyle(...base)}>{node.x}</div>;
    case 'progress':
      return typeof node.v !== 'number' ? (
        <div className={styles.spinner} style={buildStyle(...base)} />
      ) : (
        <div className={styles.progress} style={buildStyle(...base)}>
          <span style={`width: ${Math.max(0, Math.min(node.v, 1)) * 100}%`} />
        </div>
      );
    case 'seek':
      return (
        <input
          type="range"
          className={styles.seek}
          style={buildStyle(...base)}
          min={0}
          max={1}
          step="any"
          value={node.v || 0}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onEvent(id, 'seek', Number(e.currentTarget.value))}
        />
      );
    default: {
      const isScrolling = kind === 'scroll';
      return (
        <div
          className={buildClassName(
            className, styles[direction] || styles.frame,
            isScrolling && (direction === 'side' ? styles.sideScroll : styles.scroll),
          )}
          style={buildStyle(
            ...base,
            direction === 'row' ? rule('justify-content', getHorizontal(gravity)) : undefined,
            direction === 'column' ? rule('justify-content', getVertical(gravity)) : undefined,
            direction === 'grid'
              ? `grid-template-columns: repeat(${Math.min(Number(style.cols) || 2, 12)}, auto)` : undefined,
          )}
          {...pressProps}
        >
          {renderChildren()}
        </div>
      );
    }
  }
};

export default PluginViewNode;
