import type { PlaceLook } from '../../../plugins/looks/look';

import { AVATAR_SHAPE_OPTIONS, GRADIENT_OPTIONS, RING_STYLE_OPTIONS } from '../../../plugins/features';
import { OWN_PICTURE } from '../../../plugins/looks/look';
import { getOwnPlaceLook, setOwnPlaceLook } from '../../../plugins/looks/ownDecors';
import { getHasOwnMedia } from '../../../plugins/profileLook';

import Island, { IslandDescription } from '../../gili/layout/Island';
import Slider from '../../gili/primitives/Slider';
import SliderField from '../../gili/templates/SliderField';
import ColorChoice from './ColorChoice';
import DecorEditor from './DecorEditor';

type OwnProps = {
  place: 'list' | 'chat';
};

const MODE_OPTIONS: Record<OwnProps['place'], [value: string, label: string][]> = {
  list: [['', 'Как в профиле'], ['own', 'Своя'], ['none', 'Без украшений']],
  chat: [['', 'Как в списке чатов'], ['own', 'Своя'], ['none', 'Без украшений']],
};
const MAX_RING_WIDTH = 12;

// Reads the look on every render: the screen redraws it after each change
const AvatarPlaceEditor = ({ place }: OwnProps) => {
  const {
    mode, shape, ring, ringStyle, ringWidth,
  } = getOwnPlaceLook(place);

  const change = (changes: Partial<PlaceLook>) => setOwnPlaceLook(place, changes);

  return (
    <>
      <Island>
        <ColorChoice
          title={place === 'list' ? 'Аватарка в списке чатов' : 'Аватарка в чатах'}
          options={MODE_OPTIONS[place]}
          value={mode}
          onChange={(value) => change({ mode: value as PlaceLook['mode'] })}
        />
        {mode === 'own' && (
          <>
            <ColorChoice
              title="Форма аватарки"
              options={AVATAR_SHAPE_OPTIONS}
              value={shape}
              onChange={(value) => change({ shape: value })}
            />
            <ColorChoice
              title="Рамка аватарки"
              options={getHasOwnMedia('avatarRing') ? [...GRADIENT_OPTIONS, [OWN_PICTURE, 'Своя']] : GRADIENT_OPTIONS}
              colors="several"
              value={ring}
              onChange={(value) => change({ ring: value })}
            />
            <ColorChoice
              title="Вид рамки"
              options={RING_STYLE_OPTIONS}
              value={ringStyle}
              onChange={(value) => change({ ringStyle: value })}
            />
            <SliderField label="Толщина рамки" value={`${ringWidth}%`}>
              <Slider
                min={1}
                max={MAX_RING_WIDTH}
                step={1}
                value={ringWidth}
                onChange={(value) => change({ ringWidth: value })}
              />
            </SliderField>
          </>
        )}
      </Island>
      <IslandDescription>
        {place === 'list' ? 'Большая аватарка в списке чатов.' : 'Маленькая аватарка в шапке чата и в группах.'}
      </IslandDescription>
      {mode === 'own' && <DecorEditor key={place} place={place} />}
    </>
  );
};

export default AvatarPlaceEditor;
