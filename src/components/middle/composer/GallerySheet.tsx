import type { ChangeEvent } from 'react';
import type { TeactNode } from '../../../lib/teact/teact';
import {
  memo, useEffect, useRef, useState,
} from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';
import { validateFiles } from '../../../util/files';
import { openSystemFilesDialog } from '../../../util/systemFilesDialog';
import {
  addToGallery, type GalleryItem, getThumbUrl, loadGallery, removeFromGallery,
} from '../../../plugins/gallery';

import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';
import useShowTransitionDeprecated from '../../../hooks/useShowTransitionDeprecated';

import Icon from '../../common/icons/Icon';
import Portal from '../../ui/Portal';

import styles from './GallerySheet.module.scss';

type OwnProps = {
  isOpen: boolean;
  accept: string;
  children: TeactNode;
  onSend: (files: File[], caption: string) => void;
  onEdit: (files: File[]) => void;
  onClose: NoneToVoidFunction;
};

const CLOSE_DURATION = 300;
const CLOSE_DISTANCE = 90;
const MAX_SELECTED = 10;

const GallerySheet = ({
  isOpen, accept, children, onSend, onEdit, onClose,
}: OwnProps) => {
  const { showNotification } = getActions();

  const sheetRef = useRef<HTMLDivElement>();
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  const { shouldRender, transitionClassNames } = useShowTransitionDeprecated(
    isOpen, undefined, undefined, 'slow', undefined, CLOSE_DURATION,
  );

  useHistoryBack({ isActive: isOpen, onBack: onClose, shouldBeReplaced: true });

  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds([]);
    setCaption('');
    void loadGallery().then(setItems);
  }, [isOpen]);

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
    setSelectedIds([]);
    setItems([...await loadGallery()]);
  });

  const getSelectedFiles = () => selectedIds.map((id) => items.find((item) => item.id === id)?.file).filter(Boolean);

  const handleSend = useLastCallback(() => {
    onSend(getSelectedFiles(), caption.trim());
    onClose();
  });

  const handleEdit = useLastCallback(() => {
    onEdit(getSelectedFiles());
    onClose();
  });

  // Pulling the header down closes the sheet
  const handlePointerDown = useLastCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const sheet = sheetRef.current!;
    const header = e.currentTarget;
    if ((e.target as HTMLElement).closest('button')) return;
    const startY = e.clientY;
    let offset = 0;
    header.setPointerCapture(e.pointerId);
    const handleMove = (event: PointerEvent) => {
      offset = Math.max(0, event.clientY - startY);
      requestMutation(() => {
        sheet.style.transition = 'none';
        sheet.style.translate = `0 ${offset}px`;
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
      if (offset > CLOSE_DISTANCE) onClose();
    };
    header.addEventListener('pointermove', handleMove);
    header.addEventListener('pointerup', handleUp);
    header.addEventListener('pointercancel', handleUp);
  });

  if (!shouldRender) return undefined;

  const count = selectedIds.length;

  return (
    <Portal>
      <div className={buildClassName(styles.root, transitionClassNames)}>
        <div className={styles.scrim} onClick={onClose} />
        <div ref={sheetRef} className={styles.sheet} role="dialog" aria-label="Галерея">
          <div className={styles.header} onPointerDown={handlePointerDown}>
            <button type="button" className={styles.round} aria-label="Закрыть" onClick={onClose}>
              <Icon name="close" />
            </button>
            <div className={styles.title}>
              {count ? `Выбрано: ${count}` : 'Галерея'}
            </div>
            {count ? (
              <button type="button" className={styles.round} aria-label="Убрать из галереи" onClick={handleRemove}>
                <Icon name="delete" />
              </button>
            ) : (
              <button type="button" className={styles.round} aria-label="Добавить фото" onClick={handleAdd}>
                <Icon name="add" />
              </button>
            )}
          </div>
          <div className={buildClassName(styles.grid, 'custom-scroll')}>
            <button type="button" className={styles.action} disabled={isAdding} onClick={handleAdd}>
              <Icon name={isAdding ? 'reload' : 'add'} className={isAdding ? styles.spinning : undefined} />
              {isAdding ? 'Добавляю' : 'Из айфона'}
            </button>
            {items.map((item) => {
              const order = selectedIds.indexOf(item.id) + 1;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={buildClassName(styles.item, order && styles.selected)}
                  aria-pressed={Boolean(order)}
                  aria-label={item.file.name}
                  onClick={() => handleToggle(item.id)}
                >
                  <img src={getThumbUrl(item)} alt="" loading="lazy" draggable={false} />
                  {item.isVideo && <Icon name="play" className={styles.video} />}
                  <span className={styles.mark}>{order || undefined}</span>
                </button>
              );
            })}
          </div>
          {!items.length && (
            <div className={styles.hint}>
              Сайту айфон не показывает всю медиатеку. Нажми «Из айфона», отметь сразу
              много фото, и они останутся здесь.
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
            <div className={styles.footer}>
              <button type="button" className={styles.round} aria-label="Изменить перед отправкой" onClick={handleEdit}>
                <Icon name="edit" />
              </button>
              <input
                className={styles.caption}
                value={caption}
                placeholder="Подпись"
                enterKeyHint="send"
                onChange={(e: ChangeEvent<HTMLInputElement>) => setCaption(e.currentTarget.value)}
                onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter') handleSend(); }}
              />
              <button type="button" className={styles.send} aria-label="Отправить" onClick={handleSend}>
                <Icon name="send" />
                <span className={styles.sendCount}>{count}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
};

export default memo(GallerySheet);
