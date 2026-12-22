import { memo, useEffect, useRef } from '../../lib/teact/teact';

import { getPluginPage, type PluginView } from '../../plugins/pluginHost';

import useLastCallback from '../../hooks/useLastCallback';

import styles from './PluginWindows.module.scss';

type OwnProps = {
  node: PluginView;
  style: string;
  onEvent: (viewId: number, event: string, value?: unknown) => void;
};

const PAGE_URL = './plugin-web.html';
const EVENTS = new Set(['js', 'url', 'alert', 'loaded']);

const PluginWebView = ({ node, style, onEvent }: OwnProps) => {
  const frameRef = useRef<HTMLIFrameElement>();
  const ranRef = useRef(0);
  const { i: id, r: revision, js = [], n: count = 0 } = node;
  const page = getPluginPage(id);

  const runScripts = useLastCallback(() => {
    const fresh = js.slice(Math.max(0, js.length - (count - ranRef.current)));
    ranRef.current = count;
    fresh.forEach((code) => frameRef.current?.contentWindow?.postMessage({ type: 'run', code }, '*'));
  });

  const handleMessage = useLastCallback((e: MessageEvent) => {
    const frame = frameRef.current;
    if (!frame || e.source !== frame.contentWindow || e.data?.type !== 'pluginWeb') return;
    const { event, value } = e.data;
    if (event === 'ready' && page?.html) {
      frame.contentWindow!.postMessage({ type: 'html', html: page.html, names: page.names }, '*');
    } else if (EVENTS.has(event)) {
      if (event === 'loaded') runScripts();
      onEvent(id, event, value);
    }
  });

  useEffect(() => {
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    if (count > ranRef.current && ranRef.current) runScripts();
  }, [count, runScripts]);

  if (!page) return undefined;

  return (
    <iframe
      key={revision}
      ref={frameRef}
      className={styles.web}
      style={style}
      title="Страница плагина"
      src={page.url || PAGE_URL}
      // Without `allow-same-origin` the page can't reach the app or its storage
      sandbox="allow-scripts"
    />
  );
};

export default memo(PluginWebView);
