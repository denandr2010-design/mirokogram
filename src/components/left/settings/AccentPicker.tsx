import buildClassName from '../../../util/buildClassName';
import { getFeatureText, setFeature } from '../../../plugins/features';

import styles from './AccentPicker.module.scss';

type OwnProps = {
  options: [value: string, label: string][];
};

const AccentPicker = ({ options }: OwnProps) => {
  const selected = getFeatureText('accent');

  return (
    <div className={styles.root}>
      <div className={styles.title}>Цвет акцента</div>
      <div className={styles.list}>
        {options.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={buildClassName(styles.color, value === selected && styles.selected)}
            style={value ? `--accent: ${value}` : undefined}
            title={label}
            aria-label={label}
            aria-pressed={value === selected}
            onClick={() => setFeature('accent', value)}
          />
        ))}
      </div>
    </div>
  );
};

export default AccentPicker;
