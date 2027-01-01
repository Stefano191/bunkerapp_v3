/** The draggable markers of a new place on the phone map. */
import { ViewAnnotation } from '@maplibre/maplibre-react-native';
import { StyleSheet, Text, View } from 'react-native';

import type { Coordinates } from '@/domain/location';

import { HANDLE_LOOKS, type DrawingHandle, type HandlePhase } from './drawing';
import { PinShape } from './pin-shape';

type Props = {
  handles: readonly DrawingHandle[];
  onHandle: (phase: HandlePhase, handle: DrawingHandle, at: Coordinates) => void;
};

const toCoordinates = ([longitude, latitude]: readonly number[]) => ({ latitude, longitude });

export function DrawingHandles({ handles, onHandle }: Props) {
  return handles.map((handle) => (
    <ViewAnnotation
      key={handle.key}
      id={handle.key}
      lngLat={[handle.coordinates.longitude, handle.coordinates.latitude]}
      anchor={handle.kind === 'pin' ? 'bottom' : 'center'}
      draggable={!handle.fixed}
      onPress={() => onHandle('press', handle, handle.coordinates)}
      onDragStart={(e) => onHandle('start', handle, toCoordinates(e.nativeEvent.lngLat))}
      onDrag={(e) => onHandle('drag', handle, toCoordinates(e.nativeEvent.lngLat))}
      onDragEnd={(e) => onHandle('end', handle, toCoordinates(e.nativeEvent.lngLat))}>
      {handle.kind === 'pin' ? <PinShape /> : <Dot handle={handle} />}
    </ViewAnnotation>
  ));
}

// Android draws a marker from its view, so the outer one must not be optimised away.

function Dot({ handle }: { handle: DrawingHandle }) {
  const look = HANDLE_LOOKS[handle.selected ? 'selected' : handle.kind];
  return (
    <View collapsable={false} style={[styles.centre, { width: look.touch, height: look.touch }]}>
      <View
        style={[
          styles.centre,
          styles.dot,
          {
            width: look.size,
            height: look.size,
            borderRadius: look.size / 2,
            backgroundColor: look.fill,
            borderColor: look.border,
          },
        ]}>
        {look.glyph !== '' && (
          <Text
            allowFontScaling={false}
            style={[
              styles.glyph,
              {
                color: handle.kind === 'move' ? '#ffffff' : look.border,
                fontSize: look.size - 10,
                lineHeight: look.size - 6,
              },
            ]}>
            {look.glyph}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centre: { alignItems: 'center', justifyContent: 'center' },
  dot: { borderWidth: 3 },
  glyph: { fontWeight: '800', textAlign: 'center', includeFontPadding: false },
});
