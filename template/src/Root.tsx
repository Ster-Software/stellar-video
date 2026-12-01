import { Composition } from 'remotion';
import { HelloWorld } from './HelloWorld';

export const RemotionRoot = () => (
  <Composition
    id="HelloWorld"
    component={HelloWorld}
    durationInFrames={150}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ title: 'Hallo wereld' }}
  />
);
