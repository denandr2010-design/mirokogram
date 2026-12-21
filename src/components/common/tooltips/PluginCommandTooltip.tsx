import { memo, useEffect, useRef } from '../../../lib/teact/teact';

import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import { getPluginHintStyle, type PluginCommandHint } from '../../../plugins/pluginHost';

import useFrozenProps from '../../../hooks/useFrozenProps';

import RichEditorTooltipPanel from './RichEditorTooltipPanel';

import styles from './PluginCommandTooltip.module.scss';
import sharedStyles from './RichEditorTooltip.module.scss';

type OwnProps = {
  isOpen: boolean;
  selectedIndex: number;
  hints: PluginCommandHint[];
  onSelect: (hint: PluginCommandHint) => void;
};

const PluginCommandTooltip = ({ isOpen, ...props }: OwnProps) => {
  const { selectedIndex, hints, onSelect } = useFrozenProps(props, !isOpen);
  const containerRef = useRef<HTMLDivElement>();

  useEffect(() => {
    containerRef.current?.children[selectedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const size = getPluginHintStyle();
  const style = size && buildStyle(
    `--hint-row-height: ${size.rowHeight}px`,
    `--hint-max-rows: ${size.maxRows}`,
    `--hint-command-size: ${size.commandSize}px`,
    `--hint-description-size: ${size.descriptionSize}px`,
  );

  return (
    <RichEditorTooltipPanel isOpen={isOpen}>
      <div
        ref={containerRef}
        className={buildClassName(sharedStyles.root, styles.list, 'composer-tooltip custom-scroll')}
        style={style}
      >
        {hints.map((hint, index) => (
          <button
            key={hint.pluginCommand}
            type="button"
            className={buildClassName(styles.row, index === selectedIndex && styles.focused)}
            onClick={() => onSelect(hint)}
          >
            <span className={buildClassName(styles.command, hint.isPinned && styles.pinned)}>
              {hint.pluginCommand}
            </span>
            <span className={styles.description}>{hint.description}</span>
          </button>
        ))}
      </div>
    </RichEditorTooltipPanel>
  );
};

export default memo(PluginCommandTooltip);
