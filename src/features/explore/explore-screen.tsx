import { useWindowDimensions } from 'react-native';

import { WIDE_BREAKPOINT } from '@/theme';

import { useAddPlace } from '../add-place/use-add-place';
import { ExploreDesktop } from './explore-desktop';
import { ExploreMobile } from './explore-mobile';
import { useExploreModel } from './use-explore-model';

export function ExploreScreen() {
  const { width } = useWindowDimensions();
  const model = useExploreModel();
  // Lives here so that resizing between layouts keeps what was typed.
  const add = useAddPlace();

  return width >= WIDE_BREAKPOINT ? (
    <ExploreDesktop model={model} add={add} />
  ) : (
    <ExploreMobile model={model} add={add} />
  );
}
