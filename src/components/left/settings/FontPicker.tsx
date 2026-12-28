import type { ChangeEvent } from 'react';
import { useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { getFeatureText, setFeature } from '../../../plugins/features';
import { addOwnFont, getOwnFonts, loadOwnFonts, removeOwnFont } from '../../../plugins/ownFont';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Button from '../../ui/Button';

import styles from './FontPicker.module.scss';

type OwnProps = {
  options: [value: string, label: string][];
};

const FontPicker = ({ options }: OwnProps) => {
  const forceUpdate = useForceUpdate();
  const selected = getFeatureText('font');
  const ownFonts = getOwnFonts();

  useEffect(() => {
    void loadOwnFonts().then(forceUpdate);
  }, [forceUpdate]);

  const handleFileChange = useLastCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const files = [...(input.files || [])];
    try {
      for (const file of files) await addOwnFont(file);
    } catch (err) {
      getActions().showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
    forceUpdate();
  });

  const handleRemove = useLastCallback(async (family: string) => {
    await removeOwnFont(family);
    forceUpdate();
  });

  function renderFont(value: string, label: string, isOwn?: boolean) {
    const isSelected = value === selected;

    return (
      <Row
        key={value}
        before={(
          <span
            className={styles.sample}
            style={value ? `font-family: ${value.replace(/"/g, '\'')}, system-ui` : undefined}
          >
            Aa
          </span>
        )}
        title={label}
        after={(isSelected || isOwn) && (
          <span className={styles.after}>
            {isSelected && <Icon name="check" className={styles.check} />}
            {isOwn && (
              <Button
                round
                size="smaller"
                color="translucent"
                iconName="delete"
                ariaLabel={`Удалить шрифт ${label}`}
                onClick={(e: React.MouseEvent) => {
                  e.stopPropagation();
                  void handleRemove(value);
                }}
              />
            )}
          </span>
        )}
        dividerInset={RowDividerInset.IconRegular}
        onClick={() => setFeature('font', value)}
      />
    );
  }

  return (
    <>
      {options.map(([value, label]) => renderFont(value, label))}
      {ownFonts.map(([family, name]) => renderFont(family, name, true))}
      <div className={styles.fileRow}>
        <Row
          before={<RowIcon name="add" />}
          title="Добавить свой шрифт"
          subtitle="Файлы TTF, OTF или WOFF2, можно сразу несколько"
          dividerInset={RowDividerInset.IconRegular}
        />
        <input
          type="file"
          multiple
          className={styles.file}
          aria-label="Добавить свой шрифт"
          onChange={handleFileChange}
        />
      </div>
    </>
  );
};

export default FontPicker;
