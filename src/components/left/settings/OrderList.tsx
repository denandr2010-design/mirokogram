import { useState } from '../../../lib/teact/teact';

import type { IconName } from '../../../types/icons';

import buildClassName from '../../../util/buildClassName';

import useLastCallback from '../../../hooks/useLastCallback';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Draggable from '../../ui/Draggable';

import styles from './OrderList.module.scss';

export type OrderListItem = { id: string; icon: IconName; title: string; isDimmed?: boolean };

type OwnProps = {
  items: OrderListItem[];
  selectedId?: string;
  onChange: (ids: string[]) => void;
  onClick?: (id: string) => void;
};

const ROW_HEIGHT = 44;

const OrderList = ({
  items, selectedId, onChange, onClick,
}: OwnProps) => {
  const ids = items.map(({ id }) => id);

  const [draggedId, setDraggedId] = useState<string>();
  const [draggedIds, setDraggedIds] = useState<string[]>();
  const shownIds = draggedIds || ids;

  const handleDrag = useLastCallback((translation: { y: number }, id: string | number) => {
    const from = ids.indexOf(id as string);
    const to = Math.max(0, Math.min(ids.length - 1, from + Math.round(translation.y / ROW_HEIGHT)));
    const newIds = ids.filter((current) => current !== id);
    newIds.splice(to, 0, id as string);
    setDraggedId(id as string);
    if (newIds.join() !== shownIds.join()) setDraggedIds(newIds);
  });

  const handleDragEnd = useLastCallback(() => {
    if (draggedIds && draggedIds.join() !== ids.join()) onChange(draggedIds);
    setDraggedId(undefined);
    setDraggedIds(undefined);
  });

  return (
    <div className={styles.list} style={`height: ${items.length * ROW_HEIGHT}px`}>
      {items.map(({
        id, icon, title, isDimmed,
      }) => (
        <Draggable
          key={id}
          id={id}
          onDrag={handleDrag}
          onDragEnd={handleDragEnd}
          // The dragged row follows the finger from the place where it was taken
          style={`top: ${(id === draggedId ? ids : shownIds).indexOf(id) * ROW_HEIGHT}px`}
          knobStyle="inset-inline-end: 0.75rem"
          isDisabled={items.length < 2}
        >
          <Row
            before={<RowIcon name={icon} color="gray" />}
            title={title}
            dividerInset={RowDividerInset.IconCompact}
            className={buildClassName(
              id === draggedId ? styles.dragged : styles.row,
              id === selectedId && styles.selected,
              isDimmed && styles.dimmed,
            )}
            onClick={onClick && (() => onClick(id))}
          />
        </Draggable>
      ))}
    </div>
  );
};

export default OrderList;
