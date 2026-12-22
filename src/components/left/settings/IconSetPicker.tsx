import { useEffect } from '../../../lib/teact/teact';

import type { IconName } from '../../../types/icons';

import buildClassName from '../../../util/buildClassName';
import { getFeatureText, setFeature } from '../../../plugins/features';
import { getIconSampleFamily, loadIconSamples } from '../../../plugins/iconSets';

import Icon from '../../common/icons/Icon';

import styles from './IconSetPicker.module.scss';

type OwnProps = {
  options: [value: string, label: string][];
};

const SAMPLES: IconName[] = ['phone-filled', 'chat-badge', 'settings-filled', 'search', 'edit', 'attach'];

const IconSetPicker = ({ options }: OwnProps) => {
  const selected = getFeatureText('iconSet');

  useEffect(loadIconSamples, []);

  return (
    <div className={styles.root}>
      <div className={styles.title}>Иконки</div>
      <div className={styles.grid} role="radiogroup" aria-label="Иконки">
        {options.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === selected}
            className={buildClassName(styles.option, value === selected && styles.selected)}
            onClick={() => setFeature('iconSet', value)}
          >
            <span className={styles.samples}>
              {SAMPLES.map((name) => (
                <Icon key={name} name={name} style={`font-family: ${getIconSampleFamily(value)} !important`} />
              ))}
            </span>
            <span className={styles.label}>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default IconSetPicker;
