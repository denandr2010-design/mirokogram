import type { TeactNode } from '../../../lib/teact/teact';
import { useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { LookMedia } from '../../../plugins/looks/look';

import buildClassName from '../../../util/buildClassName';
import { getIsFeatureOn } from '../../../plugins/features';
import {
  fillBlocks, getBlockUrl, type OwnBlock, type RowId,
} from '../../../plugins/looks/blocks';
import { getSharedPage, subscribeToLooks } from '../../../plugins/looks/sharedLooks';
import { BLOCK_KINDS, getOwnPage, subscribeToOwnMedia } from '../../../plugins/profileLook';
import renderText from '../helpers/renderText';

import useForceUpdate from '../../../hooks/useForceUpdate';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';

import styles from './LookBlocks.module.scss';

type OwnProps = {
  // Whose profile it is, when it isn't the user's own
  userId?: string;
  isOwn?: boolean;
  rows: Partial<Record<RowId, TeactNode>>;
};

// Reads the look on every render, and the rows are new each time, so it is not memoized
const LookBlocks = ({ userId, isOwn, rows }: OwnProps) => {
  const { openUrl } = getActions();
  const forceUpdate = useForceUpdate();

  useEffect(() => {
    if (isOwn) return subscribeToOwnMedia(forceUpdate);
    return userId ? subscribeToLooks(forceUpdate) : undefined;
  }, [isOwn, userId, forceUpdate]);

  const shown = isOwn ? getOwnPage() : userId ? getSharedPage(userId) : undefined;
  // The strip with music has its usual place above the blocks
  const { music: _music, ...plainRows } = rows;
  if (!shown?.look.blocks.length) return Object.values(plainRows);

  function open(url: string) {
    // The address of another person's button is always shown first
    openUrl({ url, shouldSkipModal: isOwn });
  }

  return fillBlocks(shown.look.blocks).filter(({ isHidden }) => !isHidden).map((block) => {
    if (block.type !== 'row') return renderBlock(block, shown.media[BLOCK_KINDS[block.slot - 1]], open);
    const row = rows[block.id];
    return row && <div key={block.id} className={styles.row}>{row}</div>;
  });
};

function renderBlock(block: OwnBlock, media: LookMedia | undefined, open: (url: string) => void) {
  const {
    id, type, title, text, icon, color, isCentered,
  } = block;
  const url = block.url ? getBlockUrl(block.url) : undefined;

  if (type === 'text') {
    if (!title && !text) return undefined;
    return (
      <div key={id} className={buildClassName(styles.text, isCentered && styles.centered)} dir="auto">
        {title && <div className={styles.title}>{renderText(title, ['emoji', 'links'])}</div>}
        {text && <div className={styles.subtitle}>{renderText(text, ['br', 'emoji', 'links'])}</div>}
      </div>
    );
  }

  if (type === 'link') {
    if (!title && !text) return undefined;
    return (
      <div key={id} className={styles.link}>
        <Row
          before={<RowIcon name={icon} color={color} />}
          title={renderText(title || text, ['emoji'])}
          titleDir="auto"
          subtitle={title && text ? renderText(text, ['emoji']) : undefined}
          subtitleDir="auto"
          dividerInset={RowDividerInset.IconCompact}
          isStatic={!url}
          onClick={url ? () => open(url) : undefined}
        />
      </div>
    );
  }

  if (!media) return undefined;
  const isMoving = media.isVideo && !getIsFeatureOn('profileStill');
  const picture = isMoving
    ? <video className={styles.picture} src={media.url} muted autoPlay loop playsInline disablePictureInPicture />
    : <img className={styles.picture} src={media.isVideo ? media.posterUrl : media.url} alt="" draggable={false} />;
  return (
    <div key={id} className={styles.media}>
      {url ? (
        <button type="button" className={styles.mediaButton} onClick={() => open(url)}>{picture}</button>
      ) : picture}
      {title && <div className={styles.caption} dir="auto">{renderText(title, ['emoji'])}</div>}
    </div>
  );
}

export function getHasBlocks(userId?: string) {
  return Boolean((userId ? getSharedPage(userId) : getOwnPage())?.look.blocks.length);
}

export default LookBlocks;
