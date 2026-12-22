import { memo, useEffect, useRef, useState } from '../../lib/teact/teact';

import { getFeatureText } from '../../plugins/features';
import { convertCurrency } from '../../plugins/smartInput';

import useLastCallback from '../../hooks/useLastCallback';

import Portal from '../ui/Portal';

import styles from './MoneyAmount.module.scss';

type OwnProps = {
  text: string;
  amount: number;
  currency: string;
};

type Tip = { x: number; y: number; value: string };

const EDGE_GAP = 100;

const MoneyAmount = ({ text, amount, currency }: OwnProps) => {
  const ref = useRef<HTMLSpanElement>();
  const [tip, setTip] = useState<Tip | undefined>();

  useEffect(() => {
    if (!tip) return undefined;
    const close = () => setTip(undefined);
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('scroll', close, true);
    };
  }, [tip]);

  const handleClick = useLastCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const { left, width, top } = ref.current!.getBoundingClientRect();
    const ownCurrency = getFeatureText('moneyTo') || 'RUB';
    const target = ownCurrency === currency ? (currency === 'USD' ? 'EUR' : 'USD') : ownCurrency;
    const converted = await convertCurrency(amount, currency, target);
    setTip({
      x: Math.min(Math.max(left + width / 2, EDGE_GAP), window.innerWidth - EDGE_GAP),
      y: top,
      value: converted === undefined ? 'Нет курса' : `≈ ${converted.toLocaleString('ru-RU', {
        style: 'currency', currency: target, maximumFractionDigits: converted < 100 ? 2 : 0,
      })}`,
    });
  });

  return (
    <>
      <span ref={ref} className={styles.amount} role="button" tabIndex={0} data-nested-control onClick={handleClick}>
        {text}
      </span>
      {tip && (
        <Portal>
          <div className={styles.tip} style={`left: ${tip.x}px; top: ${tip.y}px`}>
            <div className={styles.value}>{tip.value}</div>
            <div className={styles.source}>{text}</div>
          </div>
        </Portal>
      )}
    </>
  );
};

export default memo(MoneyAmount);
