import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiAudio,
  ApiDocument,
  ApiPhoto,
  ApiRoundVideoEvent,
  ApiRoundVideoShape,
  ApiSticker,
  ApiVideo,
} from '../../types';

import { compact, pick } from '../../../util/iteratees';
import localDb from '../localDb';

export function buildInputDocument(media: ApiAudio | ApiSticker | ApiVideo | ApiDocument) {
  if (!media.id) {
    return undefined;
  }

  const document = localDb.documents[media.id];
  if (!document) {
    return undefined;
  }

  return new GramJs.InputDocument(pick(document, [
    'id',
    'accessHash',
    'fileReference',
  ]));
}

export function buildInputPhoto(photo: ApiPhoto) {
  const localPhoto = localDb.photos[photo.id];
  if (!localPhoto) {
    return undefined;
  }

  return new GramJs.InputPhoto(pick(localPhoto, [
    'id',
    'accessHash',
    'fileReference',
  ]));
}

export function buildVideoDisplayMetadata(events: ApiRoundVideoEvent[]) {
  return new GramJs.VideoMessageDisplayMetadata({
    events: compact(events.map((event) => {
      const data = buildVideoTrackEventData(event);
      return data && new GramJs.VideoMessageTrackEvent({
        pts: BigInt(event.pts),
        instant: event.isInstant || undefined,
        data,
      });
    })),
  });
}

/** Only for the events that the recorder makes */
function buildVideoTrackEventData(event: ApiRoundVideoEvent) {
  if (event.type === 'shape') {
    return new GramJs.VideoMessageTrackEventDataShape({ shape: buildVideoShape(event.shape) });
  }

  if (event.type === 'tracks') {
    const {
      x, y, width: w, height: h,
    } = event.primary;
    return new GramJs.VideoMessageTrackEventDataTrackMap({
      primary: new GramJs.VideoMessageMappedTrack({
        rect: new GramJs.Rect({
          x, y, w, h,
        }),
      }),
    });
  }

  return undefined;
}

function buildVideoShape(shape: ApiRoundVideoShape) {
  switch (shape) {
    case 'heart':
      return new GramJs.VideoMessageShapeHeart();
    case 'hexagon':
      return new GramJs.VideoMessageShapeHexagon();
    case 'squircle':
      return new GramJs.VideoMessageShapeSquircle();
    case 'circle':
      return new GramJs.VideoMessageShapeCircle();
  }
}
