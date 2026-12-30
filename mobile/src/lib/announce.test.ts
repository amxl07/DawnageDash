import { AccessibilityInfo } from 'react-native';

import { announce } from './announce';

it('is read out once, after what is being said just now', () => {
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
  announce('Add 1,640 kcal to today’s check-in?');
  expect(say.mock.calls).toEqual([['Add 1,640 kcal to today’s check-in?', { queue: true }]]);
});
