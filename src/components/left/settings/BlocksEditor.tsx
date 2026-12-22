import type { ChangeEvent } from 'react';
import { useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { BlockColor, OwnBlock, OwnBlockType } from '../../../plugins/looks/blocks';
import type { IconName } from '../../../types/icons';

import {
  BLOCK_COLORS, BLOCK_ICONS, buildOwnBlock, fillBlocks, getBlockUrl, MAX_OWN_BLOCKS, MAX_TEXT_LENGTH,
  MAX_TITLE_LENGTH, ROW_TITLES,
} from '../../../plugins/looks/blocks';
import { getOwnBlocks, setOwnBlocks } from '../../../plugins/looks/ownDecors';
import { addBlockPicture } from '../../../plugins/profileLook';

import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import SwitchField from '../../gili/templates/SwitchField';
import InputText from '../../ui/InputText';
import TextArea from '../../ui/TextArea';
import ColorChoice from './ColorChoice';
import OrderList from './OrderList';

import styles from './SettingsFeatures.module.scss';

const TYPE_ICONS: Record<OwnBlockType, IconName> = { text: 'text', link: 'link', picture: 'media' };
const TYPE_TITLES: Record<OwnBlockType, string> = { text: 'Текст', link: 'Кнопка', picture: 'Картинка' };

// Reads the blocks on every render, as the fields of features do: the screen redraws it after each change
const BlocksEditor = () => {
  const { showNotification } = getActions();

  const [selectedId, setSelectedId] = useState<string>();
  const savedBlocks = getOwnBlocks();
  const blocks = fillBlocks(savedBlocks);
  const selected = blocks.find(({ id }) => id === selectedId);
  const canAdd = blocks.filter(({ type }) => type !== 'row').length < MAX_OWN_BLOCKS;

  const change = (id: string, changes: Partial<Omit<OwnBlock, 'id' | 'type'>>) => {
    setOwnBlocks(fillBlocks(getOwnBlocks()).map((block) => (block.id === id ? { ...block, ...changes } : block)));
  };

  const handleOrder = useLastCallback((ids: string[]) => {
    setOwnBlocks(ids.map((id) => blocks.find((block) => block.id === id)!));
  });

  const handleSelect = useLastCallback((id: string) => {
    setSelectedId(id === selectedId ? undefined : id);
  });

  const handleAdd = useLastCallback((type: OwnBlockType) => {
    const block = buildOwnBlock(type, blocks);
    setOwnBlocks([block, ...blocks]);
    setSelectedId(block.id);
  });

  const handleRemove = useLastCallback((id: string) => {
    setOwnBlocks(blocks.filter((block) => block.id !== id));
    setSelectedId(undefined);
  });

  const handleReset = useLastCallback(() => {
    setOwnBlocks([]);
    setSelectedId(undefined);
  });

  const handleFile = useLastCallback(async (e: ChangeEvent<HTMLInputElement>, slot?: number) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await addBlockPicture(file, slot);
      if (!slot) setSelectedId(getOwnBlocks()[0].id);
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
  });

  function renderFile(title: string, slot?: number) {
    return (
      <div className={styles.fileRow}>
        <Row
          before={<RowIcon name="media" color="blue" />}
          title={title}
          dividerInset={RowDividerInset.IconCompact}
        />
        <input
          type="file"
          accept="image/*,video/*"
          className={styles.file}
          aria-label={title}
          onChange={(e) => handleFile(e, slot)}
        />
      </div>
    );
  }

  function renderFields(block: OwnBlock) {
    const { id, type } = block;
    return (
      <>
        <div className={styles.field}>
          <InputText
            value={block.title}
            placeholder={type === 'picture' ? 'Подпись' : 'Заголовок'}
            maxLength={MAX_TITLE_LENGTH}
            noMargin
            onChange={(e: ChangeEvent<HTMLInputElement>) => change(id, { title: e.currentTarget.value })}
          />
        </div>
        {type !== 'picture' && (
          <div className={styles.field}>
            <TextArea
              value={block.text}
              placeholder="Мелкий текст под ним"
              maxLength={MAX_TEXT_LENGTH}
              onChange={(e: ChangeEvent<HTMLTextAreaElement>) => change(id, { text: e.currentTarget.value })}
              noReplaceNewlines
            />
          </div>
        )}
        {type !== 'text' && (
          <div className={styles.field}>
            <InputText
              value={block.url}
              placeholder="Ссылка: miroko.fun или @ник"
              inputMode="url"
              noMargin
              onChange={(e: ChangeEvent<HTMLInputElement>) => change(id, { url: e.currentTarget.value })}
            />
            {Boolean(block.url) && !getBlockUrl(block.url) && (
              <div className={styles.warning}>Такая ссылка не откроется</div>
            )}
          </div>
        )}
        {type === 'link' && (
          <>
            <ColorChoice
              title="Значок"
              options={BLOCK_ICONS}
              value={block.icon}
              onChange={(icon) => change(id, { icon: icon as IconName })}
            />
            <ColorChoice
              title="Цвет значка"
              options={BLOCK_COLORS}
              value={block.color}
              onChange={(color) => change(id, { color: color as BlockColor })}
            />
          </>
        )}
        {type === 'text' && (
          <SwitchField
            label="По центру"
            checked={block.isCentered}
            onChange={(isCentered) => change(id, { isCentered })}
          />
        )}
        {type === 'picture' && renderFile('Заменить файл', block.slot)}
      </>
    );
  }

  return (
    <>
      <IslandTitle>Порядок блоков</IslandTitle>
      <Island>
        <OrderList
          items={blocks.map((block) => (block.type === 'row' ? {
            id: block.id, icon: ROW_TITLES[block.id][1], title: ROW_TITLES[block.id][0], isDimmed: block.isHidden,
          } : {
            id: block.id,
            icon: TYPE_ICONS[block.type],
            title: block.title || TYPE_TITLES[block.type],
            isDimmed: block.isHidden,
          }))}
          selectedId={selectedId}
          onChange={handleOrder}
          onClick={handleSelect}
        />
      </Island>
      {selected && (
        <Island>
          <SwitchField
            label={`Показывать «${selected.type === 'row' ? ROW_TITLES[selected.id][0] : TYPE_TITLES[selected.type]}»`}
            checked={!selected.isHidden}
            onChange={(isOn) => change(selected.id, { isHidden: !isOn })}
          />
          {selected.type !== 'row' && renderFields(selected)}
          {selected.type !== 'row' && (
            <Row
              before={<RowIcon name="delete" color="red" />}
              title="Удалить блок"
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => handleRemove(selected.id)}
            />
          )}
        </Island>
      )}
      <IslandDescription>
        Нажми на блок, чтобы скрыть или изменить его, а за край справа перетащи. Скрытый номер не увидят только в
        Mirokogram: в обычном Telegram его прячут в настройках приватности.
      </IslandDescription>
      <Island>
        {canAdd && (
          <>
            <Row
              before={<RowIcon name="text" color="green" />}
              title="Добавить текст"
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => handleAdd('text')}
            />
            <Row
              before={<RowIcon name="link" color="orange" />}
              title="Добавить кнопку"
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => handleAdd('link')}
            />
            {renderFile('Добавить картинку или видео')}
          </>
        )}
        {savedBlocks.length > 0 && (
          <Row
            before={<RowIcon name="reload" color="gray" />}
            title="Вернуть обычные блоки"
            dividerInset={RowDividerInset.IconCompact}
            onClick={handleReset}
          />
        )}
      </Island>
    </>
  );
};

export default BlocksEditor;
