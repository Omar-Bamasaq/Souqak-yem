import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useAppTheme } from '../design/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function AppIcon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useAppTheme();
  return <Ionicons accessible={false} importantForAccessibility="no" name={name} size={size} color={color ?? colors.text} />;
}
