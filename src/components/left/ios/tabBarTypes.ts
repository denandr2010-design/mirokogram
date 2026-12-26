import type { IconName } from '../../../types/icons';

export type TabBarItem = {
  id: string;
  icon: IconName;
  title: string;
  isActive: boolean;
  onClick: NoneToVoidFunction;
};
