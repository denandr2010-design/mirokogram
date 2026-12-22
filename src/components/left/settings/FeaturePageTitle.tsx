import { memo } from '../../../lib/teact/teact';

import { getFeaturePage, getFeaturePageKey } from '../../../plugins/featurePage';

import useDerivedState from '../../../hooks/useDerivedState';

const FeaturePageTitle = () => {
  const pageKey = useDerivedState(getFeaturePageKey);

  return <h3>{getFeaturePage(pageKey).title}</h3>;
};

export default memo(FeaturePageTitle);
