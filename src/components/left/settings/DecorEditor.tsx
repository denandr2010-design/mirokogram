import type { ChangeEvent } from 'react';
import { useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { DECOR_OPTIONS } from '../../../plugins/looks/decor';
import {
  type Decor, DEFAULT_DECOR, getIsOwnDecor, MAX_DECOR_SHIFT, MAX_DECOR_SIZE, MAX_DECORS, MIN_DECOR_SIZE,
} from '../../../plugins/looks/look';
import { getOwnDecors, setOwnDecors } from '../../../plugins/looks/ownDecors';
import { showPluginDialog } from '../../../plugins/pluginHost';
import { addOwnDecor } from '../../../plugins/profileLook';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Slider from '../../gili/primitives/Slider';
import SliderField from '../../gili/templates/SliderField';
import SwitchField from '../../gili/templates/SwitchField';

import styles from './SettingsFeatures.module.scss';

const TITLES = Object.fromEntries(DECOR_OPTIONS);
type DecorSlider = [
  key: 'size' | 'x' | 'y' | 'angle', title: string, min: number, max: number, step: number, unit: string,
];

const SLIDERS: DecorSlider[] = [
  ['size', 'Размер', MIN_DECOR_SIZE, MAX_DECOR_SIZE, 2, '%'],
  ['x', 'Влево и вправо', -MAX_DECOR_SHIFT, MAX_DECOR_SHIFT, 1, '%'],
  ['y', 'Вверх и вниз', -MAX_DECOR_SHIFT, MAX_DECOR_SHIFT, 1, '%'],
  ['angle', 'Поворот', -180, 180, 5, '°'],
];

// Reads the list on every render, as the fields of features do: the screen redraws it after each change
const DecorEditor = () => {
  const { showNotification } = getActions();

  const [openIndex, setOpenIndex] = useState<number>();
  const decors = getOwnDecors();
  const isFull = decors.length >= MAX_DECORS;

  const handleAdd = useLastCallback(async () => {
    const { item } = await showPluginDialog({
      title: 'Украшение', items: DECOR_OPTIONS.map(([, title]) => title), negative: 'Отмена',
    });
    if (item === undefined) return;
    const next = getOwnDecors();
    setOwnDecors([...next, { ...DEFAULT_DECOR, key: DECOR_OPTIONS[item][0] }]);
    setOpenIndex(next.length);
  });

  const handleFile = useLastCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await addOwnDecor(file);
      setOpenIndex(getOwnDecors().length - 1);
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
  });

  const change = (index: number, changes: Partial<Decor>) => {
    setOwnDecors(getOwnDecors().map((decor, i) => (i === index ? { ...decor, ...changes } : decor)));
  };

  const handleRemove = useLastCallback((index: number) => {
    setOwnDecors(getOwnDecors().filter((_, i) => i !== index));
    setOpenIndex(undefined);
  });

  return (
    <>
      <IslandTitle>Украшения аватарки</IslandTitle>
      {decors.map((decor, index) => {
        const isOpen = index === openIndex;
        return (
          <Island key={index}>
            <Row
              title={TITLES[decor.key] || 'Своё'}
              after={<Icon name={isOpen ? 'up' : 'down'} />}
              dividerInset={RowDividerInset.Edge}
              onClick={() => setOpenIndex(isOpen ? undefined : index)}
            />
            {isOpen && (
              <>
                {SLIDERS.map(([key, title, min, max, step, unit]) => (
                  <SliderField key={key} label={title} value={`${decor[key]}${unit}`}>
                    <Slider
                      min={min}
                      max={max}
                      step={step}
                      value={decor[key]}
                      onChange={(value) => change(index, { [key]: value })}
                    />
                  </SliderField>
                ))}
                <SwitchField
                  label="За аватаркой"
                  checked={decor.isBehind}
                  onChange={(isBehind) => change(index, { isBehind })}
                />
                <Row
                  title="Сбросить подгонку"
                  dividerInset={RowDividerInset.Edge}
                  onClick={() => change(index, { ...DEFAULT_DECOR, key: decor.key })}
                />
                <Row
                  before={<RowIcon name="delete" color="red" />}
                  title="Убрать"
                  dividerInset={RowDividerInset.IconCompact}
                  onClick={() => handleRemove(index)}
                />
              </>
            )}
          </Island>
        );
      })}
      {!isFull && (
        <Island>
          <Row
            before={<RowIcon name="add" color="blue" />}
            title="Добавить готовое"
            dividerInset={RowDividerInset.IconCompact}
            onClick={handleAdd}
          />
          {decors.filter(({ key }) => getIsOwnDecor(key)).length < 3 && (
            <div className={styles.fileRow}>
              <Row
                before={<RowIcon name="media" color="blue" />}
                title="Добавить свой PNG или гифку"
                dividerInset={RowDividerInset.IconCompact}
              />
              <input
                type="file"
                accept="image/*"
                className={styles.file}
                aria-label="Добавить своё украшение"
                onChange={handleFile}
              />
            </div>
          )}
        </Island>
      )}
      <IslandDescription>
        {`Вместе можно носить до ${MAX_DECORS} украшений. Нажми на украшение, чтобы его подогнать.`}
      </IslandDescription>
    </>
  );
};

export default DecorEditor;
