import type { OwnProps } from './AudioPlaylistModal';

import { selectPlaybackItem, selectPlaybackMedia } from '../../../global/selectors/audioPlayer';
import { Bundles } from '../../../util/moduleLoader';
import { getIsFeatureOn } from '../../../plugins/features';

import useSelector from '../../../hooks/data/useSelector';
import useAppLayout from '../../../hooks/useAppLayout';
import useCurrentOrPrev from '../../../hooks/useCurrentOrPrev';
import useModuleLoader from '../../../hooks/useModuleLoader';

import MusicPlayer from '../musicPlayer/MusicPlayer';

const AudioPlaylistModalAsync = (props: OwnProps) => {
  const { modal } = props;
  const { isMobile } = useAppLayout();
  const isMusic = useSelector((global) => (
    selectPlaybackMedia(global, selectPlaybackItem(global))?.mediaType === 'audio'));
  const isMusicPlayer = useCurrentOrPrev(
    modal ? Boolean(isMobile && isMusic && getIsFeatureOn('iosUi')) : undefined, true,
  );
  const AudioPlaylistModal = useModuleLoader(Bundles.Extra, 'AudioPlaylistModal', !modal || isMusicPlayer);

  if (isMusicPlayer) return <MusicPlayer isOpen={Boolean(modal)} />;

  return AudioPlaylistModal ? <AudioPlaylistModal {...props} /> : undefined;
};

export default AudioPlaylistModalAsync;
