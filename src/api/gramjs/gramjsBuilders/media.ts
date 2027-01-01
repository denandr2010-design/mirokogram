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

import { pick } from '../../../util/iteratees';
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
    events: events.filter((event) => event.type === 'shape').map(({ pts, isInstant, shape }) => (
      new GramJs.VideoMessageTrackEvent({
        pts: BigInt(pts),
        instant: isInstant || undefined,
        data: new GramJs.VideoMessageTrackEventDataShape({ shape: buildVideoShape(shape) }),
      })
    )),
  });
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
