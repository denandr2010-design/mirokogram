import { memo } from '../../../lib/teact/teact';

const GEAR_TEETH = 6;
const GEAR_POINTS = 72;

type OwnProps = {
  name: string;
  className?: string;
};

// Outlines of one weight, which the icon font doesn't have
const PATHS: Record<string, string> = {
  chats: 'M12 3.5a8.5 8.5 0 0 1 0 17c-1.5 0-2.9-.4-4.1-1L3.6 20.4l1-4.2A8.5 8.5 0 0 1 12 3.5Z M8.7 10.2h6.6 '
    + 'M8.7 13.8h4.2',
  contacts: 'M12 11.2a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4Z M4.8 20.2v-1.4c0-2.5 3.7-4 7.2-4s7.2 1.5 7.2 4v1.4Z',
  settings: `${buildGear()} M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z`,
  calls: 'M7.9 3.8 5 4.3c-.7.1-1.2.8-1.1 1.5C4.7 13.7 10.3 19.3 18.2 20.1c.7.1 1.4-.4 1.5-1.1l.5-2.9-4.2-2-1.9 '
    + '1.9c-2.6-1.3-4.8-3.5-6.1-6.1l1.9-1.9Z',
  news: 'M4 5.5h12.5v11.3a2.2 2.2 0 0 0 2.2 2.2H6.2A2.2 2.2 0 0 1 4 16.8Z M16.5 9.5h4v7.3a1.9 1.9 0 0 1-3.9 0 '
    + 'M7.3 9h5.9 M7.3 12.3h5.9 M7.3 15.6h3.5',
  music: 'M9 17.5V5.7l10-2v11.8 M9 17.5a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 0 1 5.4 0Z M19 15.5a2.7 2.7 0 1 1-5.4 0 '
    + '2.7 2.7 0 0 1 5.4 0Z',
  profile: 'M12 13.2a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6Z M6.3 18.4c1.2-1.7 3.2-2.6 5.7-2.6s4.5.9 5.7 2.6 M12 '
    + '20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z',
  wave: 'M4 10.4v3.2 M8 7.2v9.6 M12 4v16 M16 8v8 M20 10.4v3.2',
  liked: 'M12 20.2C6.7 16.4 3.6 13 3.6 9.3a4.6 4.6 0 0 1 8.4-2.6 4.6 4.6 0 0 1 8.4 2.6c0 3.7-3.1 7.1-8.4 10.9Z',
  exit: 'M10.2 4.3H6.7a2.2 2.2 0 0 0-2.2 2.2v11a2.2 2.2 0 0 0 2.2 2.2h3.5 M15.3 7.8l4.2 4.2-4.2 4.2 M19.2 12H9.8',
  compose: 'M4.3 19.7l1-4.3L15.9 4.8a1.5 1.5 0 0 1 2.1 0l1.2 1.2a1.5 1.5 0 0 1 0 2.1L8.6 18.7Z M13.9 6.8l3.3 3.3',
};

const TabIcon = ({ name, className }: OwnProps) => {
  return (
    <svg className={className} viewBox="0 0 24 24" data-name={name} aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
};

function buildGear() {
  const points = Array.from({ length: GEAR_POINTS }, (_, index) => {
    const angle = (index / GEAR_POINTS) * Math.PI * 2;
    const radius = 8.2 + 1.15 * Math.tanh(2.2 * Math.cos(GEAR_TEETH * angle));
    return `${(12 + radius * Math.sin(angle)).toFixed(2)} ${(12 - radius * Math.cos(angle)).toFixed(2)}`;
  });
  return `M${points.join('L')}Z`;
}

export default memo(TabIcon);
