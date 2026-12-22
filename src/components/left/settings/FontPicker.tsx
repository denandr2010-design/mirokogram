import type { ChangeEvent } from 'react';
import { getActions } from '../../../global';

import { getFeatureText, OWN_FONT, setFeature } from '../../../plugins/features';
import { addOwnFont, getOwnFontName, removeOwnFont } from '../../../plugins/ownFont';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';

import styles from './FontPicker.module.scss';

type OwnProps = {
  options: [value: string, label: string][];
};

const FontPicker = ({ options }: OwnProps) => {
  const selected = getFeatureText('font');
  const ownName = getOwnFontName();

  const handleFileChange = useLastCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await addOwnFont(file);
    } catch (err) {
      getActions().showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
  });

  return (
    <>
      {options.filter(([value]) => value !== OWN_FONT || ownName).map(([value, label]) => (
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
          title={value === OWN_FONT ? ownName : label}
          after={value === selected ? <Icon name="check" className={styles.check} /> : undefined}
          dividerInset={RowDividerInset.IconRegular}
          onClick={() => setFeature('font', value)}
        />
      ))}
      <div className={styles.fileRow}>
        <Row
          before={<RowIcon name="add" />}
          title={ownName ? 'Заменить свой шрифт' : 'Добавить свой шрифт'}
          subtitle="Файл TTF, OTF или WOFF2"
          dividerInset={RowDividerInset.IconRegular}
        />
        <input type="file" className={styles.file} aria-label="Добавить свой шрифт" onChange={handleFileChange} />
      </div>
      {ownName && (
        <Row
          before={<RowIcon name="delete" />}
          title="Удалить свой шрифт"
          tone="destructive"
          dividerInset={RowDividerInset.IconRegular}
          onClick={removeOwnFont}
        />
      )}
    </>
  );
};

export default FontPicker;
