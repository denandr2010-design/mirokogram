import { memo, useEffect } from '../../lib/teact/teact';
import { getActions, getGlobal, withGlobal } from '../../global';

import type { TabState } from '../../global/types';
import { ApiMediaFormat } from '../../api/types';

import { selectChatMessage, selectTabState } from '../../global/selectors';
import { selectMessageDownloadableMedia } from '../../global/selectors/media';
import { IS_OPFS_SUPPORTED, IS_SERVICE_WORKER_SUPPORTED, MAX_BUFFER_SIZE } from '../../util/browser/windowEnvironment';
import download from '../../util/download';
import generateUniqueId from '../../util/generateUniqueId';
import * as mediaLoader from '../../util/mediaLoader';
import { shareFile } from '../../util/shareFile';
import { IS_NATIVE_APP } from '../../plugins/nativeApp/bridge';

import useLastCallback from '../../hooks/useLastCallback';
import useRunDebounced from '../../hooks/useRunDebounced';

type StateProps = {
  activeDownloads: TabState['activeDownloads'];
};

const GLOBAL_UPDATE_DEBOUNCE = 1000;
// A larger saved file is downloaded again when saved again, instead of staying in memory for the session
const MAX_KEPT_DOWNLOAD_SIZE = 50 * 1024 * 1024;

const READY_NOTICE_DURATION = 30000;

const processedHashes = new Set<string>();
const downloadedHashes = new Set<string>();

const DownloadManager = ({
  activeDownloads,
}: StateProps) => {
  const { cancelMediaHashDownloads, showNotification } = getActions();

  const runDebounced = useRunDebounced(GLOBAL_UPDATE_DEBOUNCE, true);

  const handleMediaDownloaded = useLastCallback((hash: string) => {
    downloadedHashes.add(hash);
    runDebounced(() => {
      if (downloadedHashes.size) {
        cancelMediaHashDownloads({ mediaHashes: Array.from(downloadedHashes) });
        downloadedHashes.clear();
      }
    });
  });

  const save = useLastCallback(async (url: string, mediaHash: string, onSave?: NoneToVoidFunction) => {
    const { filename, originChatId, originMessageId } = activeDownloads[mediaHash];
    const result = await shareFile(url, filename).catch(() => 'unsupported');
    if (result === 'done') {
      onSave?.();
      return;
    }

    const global = getGlobal();
    const message = originChatId && originMessageId
      ? selectChatMessage(global, originChatId, originMessageId) : undefined;
    const media = message && selectMessageDownloadableMedia(global, message);
    if (result === 'unsupported' || !media) {
      download(url, filename, onSave);
      return;
    }

    // The loaded file is still in memory, so the second time it is offered right after the touch
    processedHashes.delete(mediaHash);
    cancelMediaHashDownloads({ mediaHashes: [mediaHash] });
    showNotification({
      title: 'Файл загружен',
      message: 'Нажми «Сохранить», чтобы убрать его в Фото или Файлы',
      actionText: 'Сохранить',
      action: { action: 'downloadMedia', payload: { media, originMessage: message } },
      duration: READY_NOTICE_DURATION,
    });
  });

  useEffect(() => {
    if (!Object.keys(activeDownloads).length) {
      processedHashes.clear();
      return;
    }

    Object.entries(activeDownloads).forEach(([mediaHash, metadata]) => {
      if (processedHashes.has(mediaHash)) {
        return;
      }
      processedHashes.add(mediaHash);

      const { size, filename, format: mediaFormat } = metadata;
      // Only downloads read `?download` hashes, while `document{id}` is shared with the media viewer
      const releaseOnSave = size > MAX_KEPT_DOWNLOAD_SIZE && mediaHash.endsWith('?download')
        ? () => mediaLoader.release(mediaHash)
        : undefined;

      const mediaData = mediaLoader.getFromMemory(mediaHash);

      if (mediaData) {
        void save(mediaData, mediaHash, releaseOnSave);
        handleMediaDownloaded(mediaHash);
        return;
      }

      if (size > MAX_BUFFER_SIZE && !IS_OPFS_SUPPORTED && !IS_SERVICE_WORKER_SUPPORTED) {
        showNotification({
          message: { key: 'DownloadSizeUnsupported' },
        });
        handleMediaDownloaded(mediaHash);
        return;
      }

      const handleProgress = () => {
        const currentDownloads = selectTabState(getGlobal()).activeDownloads;
        if (!currentDownloads[mediaHash]) {
          mediaLoader.cancelProgress(handleProgress);
        }
      };

      mediaLoader.fetch(mediaHash, mediaFormat, handleProgress, generateUniqueId()).then(async (result) => {
        if (mediaFormat === ApiMediaFormat.DownloadUrl) {
          const url = new URL(result, window.document.baseURI);
          url.searchParams.set('filename', encodeURIComponent(filename));
          const signedUrl = await mediaLoader.signDownloadUrl(url.toString());
          if (IS_NATIVE_APP) {
            if (signedUrl) download(signedUrl, filename);
            handleMediaDownloaded(mediaHash);
            return;
          }
          const downloadWindow = signedUrl ? window.open(signedUrl) : undefined;

          downloadWindow?.addEventListener('beforeunload', () => {
            showNotification({
              message: { key: 'DownloadKeepAppOpen' },
            });
          }, { once: true });
        } else if (result) {
          void save(result, mediaHash, releaseOnSave);
        }

        handleMediaDownloaded(mediaHash);
      });
    });
  }, [activeDownloads]);

  return undefined;
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const activeDownloads = selectTabState(global).activeDownloads;

    return {
      activeDownloads,
    };
  },
)(DownloadManager));
