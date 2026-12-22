import type { ChangeEvent } from 'react';
import { useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { GLOW_OPTIONS } from '../../../plugins/features';
import { DECOR_OPTIONS } from '../../../plugins/looks/decor';
import {
  type AvatarPlace, type Decor, DEFAULT_DECOR, getIsOwnDecor, MAX_DECOR_SHIFT, MAX_DECOR_SIZE, MAX_DECORS,
  MIN_DECOR_SIZE,
} from '../../../plugins/looks/look';
import { getOwnDecors, setOwnDecors } from '../../../plugins/looks/ownDecors';
import { addOwnDecor } from '../../../plugins/profileLook';

import useFlag from '../../../hooks/useFlag';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Slider from '../../gili/primitives/Slider';
import SliderField from '../../gili/templates/SliderField';
import SwitchField from '../../gili/templates/SwitchField';
import ColorChoice from './ColorChoice';
import DecorPicker from './DecorPicker';

import styles from './SettingsFeatures.module.scss';

type OwnProps = {
  place: AvatarPlace;
};

type DecorSlider = [
  key: 'size' | 'x' | 'y' | 'angle' | 'hue' | 'opacity', title: string, min: number, max: number, step: number,
  unit: string,
];

const TITLES = Object.fromEntries(DECOR_OPTIONS);
const SLIDERS: DecorSlider[] = [
  ['size', 'Размер', MIN_DECOR_SIZE, MAX_DECOR_SIZE, 2, '%'],
  ['x', 'Влево и вправо', -MAX_DECOR_SHIFT, MAX_DECOR_SHIFT, 1, '%'],
  ['y', 'Вверх и вниз', -MAX_DECOR_SHIFT, MAX_DECOR_SHIFT, 1, '%'],
  ['angle', 'Поворот', -180, 180, 5, '°'],
  ['hue', 'Перекрасить', 0, 360, 5, '°'],
  ['opacity', 'Видимость', 10, 100, 5, '%'],
];
const MOTION_OPTIONS: [value: string, label: string][] = [
  ['', 'Плавает'], ['swing', 'Качается'], ['pulse', 'Дышит'], ['bounce', 'Прыгает'], ['spin', 'Крутится'],
  ['blink', 'Мигает'], ['still', 'Стоит'],
];
const DECOR_GLOW_OPTIONS = GLOW_OPTIONS.filter(([value]) => value !== 'auto');

// Reads the list on every render, as the fields of features do: the screen redraws it after each change
const DecorEditor = ({ place }: OwnProps) => {
  const { showNotification } = getActions();

  const [openIndex, setOpenIndex] = useState<number>();
  const [isPicking, startPicking, stopPicking] = useFlag();
  const decors = getOwnDecors(place);
  const isFull = decors.length >= MAX_DECORS;

  const handlePick = useLastCallback((key: string) => {
    const next = getOwnDecors(place);
    setOwnDecors([...next, { ...DEFAULT_DECOR, key }], place);
    setOpenIndex(next.length);
    stopPicking();
  });

  const handleFile = useLastCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await addOwnDecor(file, place);
      setOpenIndex(getOwnDecors(place).length - 1);
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
  });

  const change = (index: number, changes: Partial<Decor>) => {
    setOwnDecors(getOwnDecors(place).map((decor, i) => (i === index ? { ...decor, ...changes } : decor)), place);
  };

  const handleRemove = useLastCallback((index: number) => {
    setOwnDecors(getOwnDecors(place).filter((_, i) => i !== index), place);
    setOpenIndex(undefined);
  });

  return (
    <>
      <IslandTitle>Украшения</IslandTitle>
      {decors.map((decor, index) => {
        const isOpen = index === openIndex;
        return (
          <Island key={index}>
            <Row
              title={getIsOwnDecor(decor.key) ? 'Своё' : TITLES[decor.key]}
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
                {place === 'profile' && (
                  <ColorChoice
                    title="Движение"
                    options={MOTION_OPTIONS}
                    value={decor.motion}
                    onChange={(motion) => change(index, { motion })}
                  />
                )}
                <ColorChoice
                  title="Свечение"
                  options={DECOR_GLOW_OPTIONS}
                  colors="one"
                  value={decor.glow}
                  onChange={(glow) => change(index, { glow })}
                />
                <SwitchField
                  label="Отразить"
                  checked={decor.isFlipped}
                  onChange={(isFlipped) => change(index, { isFlipped })}
                />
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
      {!isFull && isPicking && <DecorPicker onPick={handlePick} onCancel={stopPicking} />}
      {!isFull && !isPicking && (
        <Island>
          <Row
            before={<RowIcon name="add" color="blue" />}
            title="Добавить готовое"
            dividerInset={RowDividerInset.IconCompact}
            onClick={startPicking}
          />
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
        </Island>
      )}
      <IslandDescription>
        {`Вместе можно носить до ${MAX_DECORS} украшений. Нажми на украшение, чтобы его подогнать.`}
      </IslandDescription>
    </>
  );
};

export default DecorEditor;
