import type { ChangeEvent } from 'react';

import ChoiceRow from './ChoiceRow';

import styles from './ColorChoice.module.scss';

type OwnProps = {
  title: string;
  options: [value: string, label: string][];
  value: string;
  // Lets the user mix a color or a gradient of their own
  colors?: 'one' | 'several';
  onChange: (value: string) => void;
};

const FIRST_COLORS = { one: '#ff5fa8', several: '#ff5fa8, #7c4dff' };
const MAX_COLORS = 4;

const ColorChoice = ({
  title, options, value, colors, onChange,
}: OwnProps) => {
  const isOwn = Boolean(colors) && value.startsWith('#');
  const ownColors = isOwn ? value.split(/, ?/) : [];
  const labels = options.map(([, label]) => label);
  const selectedIndex = isOwn ? options.length : Math.max(0, options.findIndex(([option]) => option === value));

  function handleChange(index: number) {
    onChange(index === options.length ? FIRST_COLORS[colors!] : options[index][0]);
  }

  function handleColor(e: ChangeEvent<HTMLInputElement>, index: number) {
    const color = e.currentTarget.value;
    onChange(ownColors.map((current, i) => (i === index ? color : current)).join(', '));
  }

  return (
    <>
      <ChoiceRow
        title={title}
        options={colors ? [...labels, colors === 'one' ? 'Свой цвет' : 'Свои цвета'] : labels}
        selectedIndex={selectedIndex}
        onChange={handleChange}
      />
      {isOwn && (
        <div className={styles.colors}>
          {ownColors.map((color, index) => (
            <label key={index} className={styles.color} style={`background-color: ${color}`}>
              <input
                type="color"
                className={styles.input}
                value={color}
                aria-label={`${title}: цвет ${index + 1}`}
                onChange={(e) => handleColor(e, index)}
              />
            </label>
          ))}
          {colors === 'several' && ownColors.length < MAX_COLORS && (
            <button
              type="button"
              className={styles.button}
              aria-label="Добавить цвет"
              onClick={() => onChange([...ownColors, ownColors[0]].join(', '))}
            >
              +
            </button>
          )}
          {ownColors.length > 2 && (
            <button
              type="button"
              className={styles.button}
              aria-label="Убрать цвет"
              onClick={() => onChange(ownColors.slice(0, -1).join(', '))}
            >
              −
            </button>
          )}
        </div>
      )}
    </>
  );
};

export default ColorChoice;
