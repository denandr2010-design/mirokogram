import type { ChangeEvent } from 'react';
import type { TeactNode } from '../../../lib/teact/teact';
import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { MediaEditState } from '../../../types/mediaEditor';
import type { MediaEditorResult } from '../../ui/mediaEditor/MediaEditor';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { IS_IOS } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { formatMediaDuration } from '../../../util/dates/duration';
import { validateFiles } from '../../../util/files';
import { openSystemFilesDialog } from '../../../util/systemFilesDialog';
import {
  addToGallery, type GalleryItem, getThumbUrl, loadGallery, removeFromGallery,
} from '../../../plugins/gallery';
import {
  downloadTelegramPhoto, getTelegramPhotos, loadMoreTelegramPhotos, loadTelegramPhotos, type TelegramPhoto,
} from '../../../plugins/telegramPhotos';

import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransitionDeprecated from '../../../hooks/useShowTransitionDeprecated';

import Icon from '../../common/icons/Icon';
import MediaEditor from '../../ui/mediaEditor/MediaEditor.async';
import Portal from '../../ui/Portal';
import TelegramPhotoThumb from './TelegramPhotoThumb';

import styles from './GallerySheet.module.scss';

type OwnProps = {
  isOpen: boolean;
  accept: string;
  children: TeactNode;
  canSendViewOnce?: boolean;
  onSend: (files: File[], caption: string, isViewOnce?: boolean) => void;
  onEdit: (files: File[]) => void;
  onClose: NoneToVoidFunction;
};

type Album = 'recent' | 'own' | 'telegram';

const PHONE_ALBUM = IS_IOS ? 'Из айфона' : 'С телефона';
const ALBUMS: [album: Album, title: string][] = [
  ['recent', 'Недавние'], ['own', PHONE_ALBUM], ['telegram', 'Из Telegram'],
];
const EXPAND_DISTANCE = 50;
const SCROLL_THRESHOLD = 500;
const EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
const DRAG_SLOP = 8;
const CLOSE_DURATION = 300;
const CLOSE_DISTANCE = 90;
const MAX_SELECTED = 10;

type Edit = { file: File; url: string; editState: MediaEditState };

const GallerySheet = ({
  isOpen, accept, children, canSendViewOnce, onSend, onEdit, onClose,
}: OwnProps) => {
  const { showNotification } = getActions();

  const sheetRef = useRef<HTMLDivElement>();
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [isViewOnce, setIsViewOnce] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [photos, setPhotos] = useState<TelegramPhoto[]>(getTelegramPhotos);
  const [album, setAlbum] = useState<Album>('recent');
  const [isAlbumMenuOpen, setIsAlbumMenuOpen] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [editingId, setEditingId] = useState<string | undefined>();
  const [editorSource, setEditorSource] = useState<{ blobUrl: string; mimeType: string; filename: string }>();

  const { shouldRender, transitionClassNames } = useShowTransitionDeprecated(
    isOpen, undefined, undefined, 'slow', undefined, CLOSE_DURATION,
  );

  useHistoryBack({ isActive: isOpen, onBack: onClose, shouldBeReplaced: true });

  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds([]);
    setCaption('');
    setIsViewOnce(false);
    setIsFull(false);
    setIsPreparing(false);
    setIsAlbumMenuOpen(false);
    setEdits({});
    setEditingId(undefined);
    void loadGallery().then(setItems);
    void loadTelegramPhotos().then(setPhotos).catch(() => undefined);
  }, [isOpen]);

  // The height changes at once, and the sheet then slides to its new place
  const resize = (nextIsFull: boolean) => {
    if (nextIsFull === isFull) return;
    const { top } = sheetRef.current!.getBoundingClientRect();
    setIsFull(nextIsFull);
    requestMeasure(() => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      const shift = top - sheet.getBoundingClientRect().top;
      sheet.animate([{ translate: `0 ${shift}px` }, { translate: '0 0' }], { duration: 350, easing: EASING });
    });
  };

  const addFiles = useLastCallback(async (e: Event) => {
    const files = validateFiles((e.target as HTMLInputElement).files);
    if (!files?.length) return;
    setIsAdding(true);
    try {
      const picked = await addToGallery(files);
      setItems([...await loadGallery()]);
      const newIds = picked.map(({ id }) => id).filter((id) => !selectedIds.includes(id));
      setSelectedIds([...selectedIds, ...newIds].slice(0, MAX_SELECTED));
      if (picked.length < files.length) showNotification({ message: 'Часть файлов не открылась' });
    } finally {
      setIsAdding(false);
    }
  });

  const handleAdd = useLastCallback(() => openSystemFilesDialog(accept, addFiles));
  const handleCamera = useLastCallback(() => openSystemFilesDialog(accept, addFiles, true, true));

  const handleToggle = useLastCallback((id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((current) => current !== id));
    } else if (selectedIds.length < MAX_SELECTED) {
      setSelectedIds([...selectedIds, id]);
    } else {
      showNotification({ message: `За раз можно отправить ${MAX_SELECTED}` });
    }
  });

  const handleRemove = useLastCallback(async () => {
    await removeFromGallery(selectedIds);
    setSelectedIds(selectedIds.filter((id) => !items.some((item) => item.id === id)));
    setItems([...await loadGallery()]);
  });

  // Photos from Telegram are downloaded in full only when they are needed
  const loadFile = async (id: string) => {
    const own = items.find((item) => item.id === id);
    const photo = photos.find((item) => item.id === id);
    return own?.file || (photo && await downloadTelegramPhoto(photo));
  };

  const prepare = async (action: () => Promise<void>) => {
    if (isPreparing) return;
    setIsPreparing(true);
    try {
      await action();
    } catch {
      showNotification({ message: 'Не получилось скачать фото из Telegram. Проверь интернет.' });
    } finally {
      setIsPreparing(false);
    }
  };

  const passSelected = (callback: (files: File[]) => void) => prepare(async () => {
    const files = await Promise.all(selectedIds.map(async (id) => edits[id]?.file || await loadFile(id)));
    callback(files.filter(Boolean));
    onClose();
  });

  // Telegram has view-once media only in private chats and only one at a time
  const isOnceAvailable = Boolean(canSendViewOnce) && selectedIds.length === 1;
  const handleToggleViewOnce = useLastCallback(() => {
    if (!isViewOnce) showNotification({ message: 'Можно будет посмотреть один раз' });
    setIsViewOnce(!isViewOnce);
  });

  const handleSend = useLastCallback(() => passSelected((files) => (
    onSend(files, caption.trim(), isOnceAvailable && isViewOnce)
  )));
  const handleMore = useLastCallback(() => passSelected(onEdit));

  const handleEdit = useLastCallback((id: string) => {
    // Videos have more to change, and all of it is in the usual window
    if (items.find((item) => item.id === id)?.isVideo) {
      handleMore();
      return;
    }
    void prepare(async () => {
      const file = await loadFile(id);
      if (!file) return;
      setEditorSource({ blobUrl: URL.createObjectURL(file), mimeType: file.type, filename: file.name });
      setEditingId(id);
    });
  });

  const handleEditApply = useLastCallback((result: MediaEditorResult) => {
    if (result.kind === 'photo' && editingId) {
      const { file, editState } = result;
      setEdits({ ...edits, [editingId]: { file, editState, url: URL.createObjectURL(file) } });
    }
    setEditingId(undefined);
  });

  const handleEditClose = useLastCallback(() => setEditingId(undefined));

  const handleAlbum = useLastCallback((next: Album) => {
    setAlbum(next);
    setIsAlbumMenuOpen(false);
  });

  const handleScroll = useLastCallback((e: React.UIEvent<HTMLDivElement>) => {
    const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
    if (album === 'own' || scrollHeight - scrollTop - clientHeight > SCROLL_THRESHOLD) return;
    void loadMoreTelegramPhotos().then(setPhotos).catch(() => undefined);
  });

  // Pulling the header down closes the sheet, and pulling it up opens the sheet to the top
  const handlePointerDown = useLastCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const sheet = sheetRef.current!;
    const header = e.currentTarget;
    const startY = e.clientY;
    let offset = 0;
    let isDragged = false;
    const handleMove = (event: PointerEvent) => {
      offset = event.clientY - startY;
      if (!isDragged) {
        if (Math.abs(offset) < DRAG_SLOP) return;
        // Taken only now, or the buttons of the header would get no taps
        isDragged = true;
        header.setPointerCapture(e.pointerId);
      }
      requestMutation(() => {
        sheet.style.transition = 'none';
        sheet.style.translate = `0 ${Math.max(0, offset)}px`;
      });
    };
    const handleUp = () => {
      header.removeEventListener('pointermove', handleMove);
      header.removeEventListener('pointerup', handleUp);
      header.removeEventListener('pointercancel', handleUp);
      requestMutation(() => {
        sheet.style.transition = '';
        sheet.style.translate = '';
      });
      if (offset < -EXPAND_DISTANCE) resize(true);
      else if (offset > CLOSE_DISTANCE && !isFull) onClose();
      else if (offset > EXPAND_DISTANCE) resize(false);
    };
    header.addEventListener('pointermove', handleMove);
    header.addEventListener('pointerup', handleUp);
    header.addEventListener('pointercancel', handleUp);
  });

  if (!shouldRender) return undefined;

  const count = selectedIds.length;
  const hasOwnSelected = selectedIds.some((id) => items.some((item) => item.id === id));
  const shownItems = [
    ...(album !== 'telegram' ? items : []), ...(album !== 'own' ? photos : []),
  ].sort((a, b) => b.date - a.date);

  return (
    <>
      <Portal>
        <div className={buildClassName(styles.root, transitionClassNames)}>
          <div className={styles.scrim} onClick={onClose} />
          <div
            ref={sheetRef}
            className={buildClassName(styles.sheet, isFull && styles.full)}
            role="dialog"
            aria-label="Галерея"
          >
            <div className={styles.header} onPointerDown={handlePointerDown}>
              <button type="button" className={styles.round} aria-label="Закрыть" onClick={onClose}>
                <Icon name="close" />
              </button>
              <button
                type="button"
                className={styles.title}
                aria-haspopup="menu"
                aria-expanded={isAlbumMenuOpen}
                onClick={() => setIsAlbumMenuOpen(!isAlbumMenuOpen)}
              >
                {count ? `Выбрано: ${count}` : ALBUMS.find(([key]) => key === album)![1]}
                <Icon name="down" />
              </button>
              {hasOwnSelected ? (
                <button type="button" className={styles.round} aria-label="Убрать из галереи" onClick={handleRemove}>
                  <Icon name="delete" />
                </button>
              ) : <span className={styles.headerSpace} />}
            </div>
            {isAlbumMenuOpen && (
              <div className={styles.albums} role="menu">
                {ALBUMS.map(([key, title]) => (
                  <button
                    key={key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={key === album}
                    onClick={() => handleAlbum(key)}
                  >
                    {title}
                    {key === album && <Icon name="check" />}
                  </button>
                ))}
                {Boolean(count) && (
                  <button type="button" role="menuitem" onClick={handleMore}>
                    Другие способы
                    <Icon name="more" />
                  </button>
                )}
              </div>
            )}
            <div className={buildClassName(styles.grid, 'custom-scroll')} onScroll={handleScroll}>
              <button type="button" className={styles.action} disabled={isAdding} onClick={handleAdd}>
                <Icon name={isAdding ? 'reload' : 'add'} className={isAdding ? styles.spinning : undefined} />
                {isAdding ? 'Добавляю' : PHONE_ALBUM}
              </button>
              {shownItems.map((item) => {
                const order = selectedIds.indexOf(item.id) + 1;
                const editedUrl = edits[item.id]?.url;
                const url = editedUrl || ('file' in item ? getThumbUrl(item) : undefined);
                return (
                  <div key={item.id} className={buildClassName(styles.item, order && styles.selected)}>
                    <button
                      type="button"
                      className={styles.toggle}
                      aria-pressed={Boolean(order)}
                      aria-label={'file' in item ? item.file.name : 'Фото из Telegram'}
                      onClick={() => handleToggle(item.id)}
                    >
                      {url ? <img src={url} alt="" loading="lazy" draggable={false} />
                        : 'media' in item && <TelegramPhotoThumb photo={item} />}
                    </button>
                    {item.isVideo && (
                      <span className={styles.video}>
                        <Icon name="play" />
                        {'media' in item && item.media.mediaType === 'video'
                          && formatMediaDuration(item.media.duration)}
                      </span>
                    )}
                    <span className={styles.mark}>{order || undefined}</span>
                    {Boolean(order) && !item.isVideo && (
                      <button
                        type="button"
                        className={styles.editButton}
                        aria-label="Изменить фото"
                        onClick={() => handleEdit(item.id)}
                      >
                        <Icon name="edit" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {!shownItems.length && (
              <div className={styles.hint}>
                {`Сайту телефон не показывает всю медиатеку. Нажми «${PHONE_ALBUM}», отметь сразу много фото, `
                  + 'и они останутся здесь.'}
              </div>
            )}
            {!count ? (
              <div className={styles.footer}>
                <div className={styles.bar} onClick={onClose}>
                  <div className={buildClassName(styles.barItem, styles.active)} role="tab" aria-selected>
                    <Icon name="media" />
                    Галерея
                  </div>
                  {children}
                </div>
                <button type="button" className={styles.camera} aria-label="Камера" onClick={handleCamera}>
                  <Icon name="camera" />
                </button>
              </div>
            ) : (
              <div className={styles.footer} data-keyboard-bar>
                {!(isOnceAvailable && isViewOnce) && (
                  <button
                    type="button"
                    className={styles.round}
                    aria-label="Изменить фото"
                    onClick={() => handleEdit(selectedIds[selectedIds.length - 1])}
                  >
                    <Icon name="brush" />
                  </button>
                )}
                <input
                  className={styles.caption}
                  value={caption}
                  placeholder="Подпись"
                  enterKeyHint="send"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setCaption(e.currentTarget.value)}
                  onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter') handleSend(); }}
                />
                {isOnceAvailable && (
                  <button
                    type="button"
                    className={buildClassName(styles.round, isViewOnce && styles.onceActive)}
                    aria-label="Показать один раз"
                    aria-pressed={isViewOnce}
                    onClick={handleToggleViewOnce}
                  >
                    <Icon name="view-once" />
                  </button>
                )}
                <button
                  type="button"
                  className={styles.send}
                  aria-label="Отправить"
                  disabled={isPreparing}
                  onClick={handleSend}
                >
                  <Icon
                    name={isPreparing ? 'reload' : 'send'}
                    className={isPreparing ? styles.spinning : undefined}
                  />
                  <span className={styles.sendCount}>{count}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </Portal>
      <MediaEditor
        isOpen={Boolean(editingId)}
        source={editorSource}
        initialTabId="crop"
        initialEditState={editingId ? edits[editingId]?.editState : undefined}
        onClose={handleEditClose}
        onApply={handleEditApply}
      />
    </>
  );
};

export default memo(GallerySheet);
