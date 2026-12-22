import { useState } from '../../../lib/teact/teact';

import type { LayoutKey } from '../../../plugins/layoutItems';

import {
  getIsLayoutChanged, getShownLayout, setFeature, setShownLayout,
} from '../../../plugins/features';

import useLastCallback from '../../../hooks/useLastCallback';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Draggable from '../../ui/Draggable';

import styles from './OrderField.module.scss';

type OwnProps = {
  layoutKey: LayoutKey;
};

const ROW_HEIGHT = 44;

// Reads the order on every render, as the screens redraw it after each change
const OrderField = ({ layoutKey }: OwnProps) => {
  const items = getShownLayout(layoutKey);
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
    if (draggedIds && draggedIds.join() !== ids.join()) setShownLayout(layoutKey, draggedIds);
    setDraggedId(undefined);
    setDraggedIds(undefined);
  });

  return (
    <>
      <div className={styles.list} style={`height: ${items.length * ROW_HEIGHT}px`}>
        {items.map(({ id, icon, title }) => (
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
              className={id === draggedId ? styles.dragged : styles.row}
            />
          </Draggable>
        ))}
      </div>
      {getIsLayoutChanged(layoutKey) && (
        <Row
          before={<RowIcon name="reload" color="blue" />}
          title="Вернуть обычный порядок"
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => setFeature(layoutKey, '')}
        />
      )}
    </>
  );
};

export default OrderField;
