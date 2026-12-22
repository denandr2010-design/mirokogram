import type { ChangeEvent } from 'react';

import {
  type Feature, getFeatureNumber, getFeatureText, getIsFeatureOn, setFeature,
} from '../../../plugins/features';
import { OWN_PICTURE } from '../../../plugins/looks/look';
import { getHasOwnMedia } from '../../../plugins/profileLook';

import Slider from '../../gili/primitives/Slider';
import SliderField from '../../gili/templates/SliderField';
import SwitchField from '../../gili/templates/SwitchField';
import InputText from '../../ui/InputText';
import TextArea from '../../ui/TextArea';
import AccentPicker from './AccentPicker';
import ChoiceRow from './ChoiceRow';
import FontPicker from './FontPicker';
import IconSetPicker from './IconSetPicker';
import OrderField from './OrderField';

import styles from './SettingsFeatures.module.scss';

type OwnProps = {
  feature: Feature;
};

// Reads the values on every render, so it is not memoized: the screens redraw it after each change
const FeatureField = ({ feature }: OwnProps) => {
  const { key, title, description } = feature;

  if (key === 'accent' && feature.type === 'select') return <AccentPicker options={feature.options} />;
  if (key === 'iconSet' && feature.type === 'select') return <IconSetPicker options={feature.options} />;
  if (key === 'font' && feature.type === 'select') return <FontPicker options={feature.options} />;

  switch (feature.type) {
    case 'switch':
      return (
        <SwitchField
          label={title}
          description={description}
          checked={getIsFeatureOn(key)}
          onChange={(isChecked) => setFeature(key, isChecked)}
        />
      );
    case 'select': {
      const options = feature.options.filter(([value]) => value !== OWN_PICTURE || getHasOwnMedia(key));
      return (
        <ChoiceRow
          title={title}
          options={options.map(([, label]) => label)}
          selectedIndex={Math.max(0, options.findIndex(([value]) => value === getFeatureText(key)))}
          onChange={(index) => setFeature(key, options[index][0])}
        />
      );
    }
    case 'slider': {
      const value = getFeatureNumber(key, feature.defaultValue);
      return (
        <div>
          <SliderField label={title} value={`${value}${feature.unit}`}>
            <Slider
              min={feature.min}
              max={feature.max}
              step={feature.step}
              value={value}
              onChange={(newValue) => setFeature(key, newValue)}
            />
          </SliderField>
        </div>
      );
    }
    case 'order':
      return <OrderField layoutKey={feature.key} />;
    case 'text':
      return (
        <div className={styles.field}>
          <div className={styles.textTitle}>{title}</div>
          {description && <div className={styles.textDescription}>{description}</div>}
          {feature.isLine ? (
            <InputText
              value={getFeatureText(key)}
              placeholder={feature.placeholder}
              className={feature.isSecret ? styles.secret : undefined}
              noMargin
              onChange={(e: ChangeEvent<HTMLInputElement>) => setFeature(key, e.currentTarget.value)}
            />
          ) : (
            <TextArea
              value={getFeatureText(key)}
              placeholder={feature.placeholder}
              onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setFeature(key, e.currentTarget.value)}
              noReplaceNewlines
            />
          )}
        </div>
      );
  }
};

export default FeatureField;
