import { Platform } from 'react-native';

export const Typography = {
  rounded: Platform.select({
    ios: 'ui-rounded',
    android: 'sans-serif-medium',
    default: 'sans-serif',
  }),
  roundedBold: Platform.select({
    ios: 'ui-rounded',
    android: 'sans-serif',
    default: 'sans-serif',
  }),
};
