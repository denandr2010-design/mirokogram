import { memo, useState } from '../../../lib/teact/teact';

import { DECOR_GROUPS, getDecorImage } from '../../../plugins/looks/decor';

import Island from '../../gili/layout/Island';
import Row, { RowDividerInset } from '../../gili/layout/Row';
import Segments from './Segments';

import styles from './DecorPicker.module.scss';

type OwnProps = {
  onPick: (key: string) => void;
  onCancel: NoneToVoidFunction;
};

const GROUP_OPTIONS = DECOR_GROUPS.map(([title]) => [title, title] as const);

const DecorPicker = ({ onPick, onCancel }: OwnProps) => {
  const [group, setGroup] = useState(DECOR_GROUPS[0][0]);
  const [, options] = DECOR_GROUPS.find(([title]) => title === group)!;

  return (
    <>
      <Segments options={GROUP_OPTIONS} value={group} onChange={setGroup} />
      <Island>
        <div className={styles.grid}>
          {options.map(([key, title]) => (
            <button key={key} type="button" className={styles.item} onClick={() => onPick(key)}>
              <span className={styles.avatar}>
                <span className={styles.image} style={`background-image: ${getDecorImage(key)}`} />
              </span>
              <span className={styles.title}>{title}</span>
            </button>
          ))}
        </div>
        <Row title="Отмена" dividerInset={RowDividerInset.Edge} onClick={onCancel} />
      </Island>
    </>
  );
};

export default memo(DecorPicker);
