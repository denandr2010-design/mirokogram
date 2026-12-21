import { memo } from '../../../lib/teact/teact';

import { showPluginDialog } from '../../../plugins/pluginHost';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';
import Row, { RowDividerInset } from '../../gili/layout/Row';

import styles from './ChoiceRow.module.scss';

type OwnProps = {
  title: string;
  options: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
};

// The system list of a `<select>` does not always open in a web app on the iPhone home screen, so the list is our own
const ChoiceRow = ({
  title, options, selectedIndex, onChange,
}: OwnProps) => {
  const handleClick = useLastCallback(async () => {
    const { item } = await showPluginDialog({
      title, items: options, selectedItem: selectedIndex, negative: 'Отмена',
    });
    if (item !== undefined && item !== selectedIndex) onChange(item);
  });

  return (
    <Row
      title={title}
      after={(
        <span className={styles.value}>
          {options[selectedIndex]}
          <Icon name="next" className={styles.icon} />
        </span>
      )}
      dividerInset={RowDividerInset.Edge}
      onClick={handleClick}
    />
  );
};

export default memo(ChoiceRow);
