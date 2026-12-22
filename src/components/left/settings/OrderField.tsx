import type { LayoutKey } from '../../../plugins/layoutItems';

import {
  getIsLayoutChanged, getShownLayout, setFeature, setShownLayout,
} from '../../../plugins/features';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import OrderList from './OrderList';

type OwnProps = {
  layoutKey: LayoutKey;
};

// Reads the order on every render, as the screens redraw it after each change
const OrderField = ({ layoutKey }: OwnProps) => (
  <>
    <OrderList items={getShownLayout(layoutKey)} onChange={(ids) => setShownLayout(layoutKey, ids)} />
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

export default OrderField;
