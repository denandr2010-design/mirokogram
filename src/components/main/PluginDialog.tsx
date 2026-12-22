import type { ChangeEvent } from 'react';
import { memo, useEffect, useState } from '../../lib/teact/teact';

import buildClassName from '../../util/buildClassName';
import {
  closePluginDialog, getCurrentPluginDialog, type PluginDialog as Dialog, subscribeToPlugins,
} from '../../plugins/pluginHost';

import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useLastCallback from '../../hooks/useLastCallback';

import Icon from '../common/icons/Icon';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import Modal from '../ui/Modal';

import styles from './PluginDialog.module.scss';

const POSITIVE = -1;
const NEGATIVE = -2;
const NEUTRAL = -3;

const PluginDialog = () => {
  const [dialog, setDialog] = useState<Dialog | undefined>(getCurrentPluginDialog());
  const [values, setValues] = useState<Record<number, string | boolean>>({});
  const shown = useCurrentOrPrev(dialog, true);

  useEffect(() => subscribeToPlugins(() => {
    const current = getCurrentPluginDialog();
    if (current === dialog) return;
    setValues({});
    setDialog(current);
  }), [dialog]);

  const handleClose = useLastCallback(() => closePluginDialog({}));

  if (!shown) return undefined;

  const { positive, negative, neutral } = shown;
  const buttons: [string | undefined, number][] = [
    [neutral, NEUTRAL], [negative, NEGATIVE], [positive || (negative || neutral ? undefined : 'OK'), POSITIVE],
  ];

  return (
    <Modal isOpen={Boolean(dialog)} title={shown.title} isSlim onClose={handleClose}>
      <div className={buildClassName(styles.content, 'custom-scroll')}>
        {shown.message && <div className={styles.message}>{shown.message}</div>}
        {shown.fields?.map((field, index) => {
          switch (field.kind) {
            case 'input':
              return (
                <textarea
                  key={index}
                  className={styles.input}
                  dir="auto"
                  rows={3}
                  value={String(values[field.id] ?? field.value ?? '')}
                  placeholder={field.hint}
                  onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
                    setValues({ ...values, [field.id]: e.currentTarget.value });
                  }}
                />
              );
            case 'check':
              return (
                <Checkbox
                  key={index}
                  label={field.label || ''}
                  subLabel={field.sublabel}
                  checked={Boolean(values[field.id] ?? field.value)}
                  onCheck={(isChecked) => setValues({ ...values, [field.id]: isChecked })}
                />
              );
            case 'button':
              return (
                <button
                  key={index}
                  type="button"
                  className={styles.item}
                  onClick={() => closePluginDialog({ field: field.id, values })}
                >
                  <span dir="auto">{field.text}</span>
                </button>
              );
            default:
              return <div key={index} className={styles.text}>{field.text}</div>;
          }
        })}
        {shown.items?.map((item, index) => (
          <button
            key={index}
            type="button"
            className={styles.item}
            aria-pressed={shown.selectedItem === undefined ? undefined : shown.selectedItem === index}
            onClick={() => closePluginDialog({ item: index })}
          >
            <span dir="auto">{item}</span>
            {shown.selectedItem === index && <Icon name="check" className={styles.itemCheck} />}
          </button>
        ))}
      </div>
      <div className="dialog-buttons">
        {buttons.map(([text, button]) => text && (
          <Button key={button} isText onClick={() => closePluginDialog({ button, values })}>{text}</Button>
        ))}
      </div>
    </Modal>
  );
};

export default memo(PluginDialog);
