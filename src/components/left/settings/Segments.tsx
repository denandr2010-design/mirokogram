import buildClassName from '../../../util/buildClassName';

import styles from './Segments.module.scss';

type OwnProps<T extends string> = {
  options: readonly (readonly [value: T, label: string])[];
  value: T;
  className?: string;
  onChange: (value: T) => void;
};

const Segments = <T extends string>({
  options, value, className, onChange,
}: OwnProps<T>) => (
  <div className={buildClassName(styles.root, 'no-scrollbar', className)} role="tablist">
    {options.map(([option, label]) => (
      <button
        key={option}
        type="button"
        role="tab"
        aria-selected={option === value}
        className={buildClassName(styles.segment, option === value && styles.selected)}
        onClick={() => onChange(option)}
      >
        {label}
      </button>
    ))}
  </div>
);

export default Segments;
