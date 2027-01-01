/** The draggable markers of a new place on the web map. */
import { Marker, type Map as MapLibreMap } from 'maplibre-gl';

import type { Coordinates } from '@/domain/location';

import { HANDLE_LOOKS, type DrawingHandle, type HandlePhase } from './drawing';

type Report = (phase: HandlePhase, handle: DrawingHandle, at: Coordinates) => void;

function pinElement(handle: DrawingHandle) {
  const look = HANDLE_LOOKS.pin;
  const outer = document.createElement('div');
  outer.dataset.handle = handle.key;
  outer.style.cssText = `width:${look.touch}px;height:${look.height}px;display:flex;flex-direction:column;align-items:center;cursor:${handle.fixed ? 'default' : 'move'};touch-action:none`;
  const head = document.createElement('div');
  head.style.cssText = `box-sizing:border-box;width:${look.size}px;height:${look.size}px;border-radius:50%;background:${look.fill};border:3px solid ${look.border};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.4)`;
  const dot = document.createElement('div');
  dot.style.cssText = `width:10px;height:10px;border-radius:50%;background:${look.border}`;
  const stem = document.createElement('div');
  stem.style.cssText = `box-sizing:border-box;width:8px;height:${look.height - look.size}px;background:${look.fill};border:solid ${look.border};border-width:0 2px 2px;border-radius:0 0 4px 4px`;
  head.appendChild(dot);
  outer.append(head, stem);
  return outer;
}

function element(handle: DrawingHandle) {
  if (handle.kind === 'pin') return pinElement(handle);
  const look = HANDLE_LOOKS[handle.selected ? 'selected' : handle.kind];
  const outer = document.createElement('div');
  outer.dataset.handle = handle.key;
  outer.style.cssText = `width:${look.touch}px;height:${look.touch}px;display:flex;align-items:center;justify-content:center;cursor:move;touch-action:none`;
  const dot = document.createElement('div');
  dot.textContent = look.glyph;
  dot.style.cssText = `box-sizing:border-box;width:${look.size}px;height:${look.size}px;border-radius:50%;background:${look.fill};border:3px solid ${look.border};color:${handle.kind === 'move' ? '#ffffff' : look.border};display:flex;align-items:center;justify-content:center;font:700 ${look.size - 10}px/1 sans-serif;box-shadow:0 1px 5px rgba(0,0,0,0.45)`;
  outer.appendChild(dot);
  return outer;
}

export function createHandles(map: MapLibreMap, report: Report) {
  const markers = new globalThis.Map<string, { marker: Marker; handle: DrawingHandle }>();
  let dragged: string | null = null;

  function add(handle: DrawingHandle) {
    const node = element(handle);
    const marker = new Marker({
      element: node,
      draggable: !handle.fixed,
      anchor: handle.kind === 'pin' ? 'bottom' : 'center',
    })
      .setLngLat([handle.coordinates.longitude, handle.coordinates.latitude])
      .addTo(map);
    const entry = { marker, handle };
    const at = (): Coordinates => {
      const { lat, lng } = marker.getLngLat();
      return { latitude: lat, longitude: lng };
    };
    // A press that follows a drag is not meant as a press.
    let moved = false;
    node.addEventListener('pointerdown', () => {
      moved = false;
    });
    node.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!moved) report('press', entry.handle, at());
    });
    marker.on('dragstart', () => {
      moved = true;
      dragged = handle.key;
      report('start', entry.handle, entry.handle.coordinates);
    });
    marker.on('drag', () => report('drag', entry.handle, at()));
    marker.on('dragend', () => {
      dragged = null;
      report('end', entry.handle, at());
    });
    markers.set(handle.key, entry);
  }

  return {
    show(handles: readonly DrawingHandle[]) {
      const wanted = new Set(handles.map((handle) => handle.key));
      for (const [key, { marker }] of markers) {
        if (wanted.has(key)) continue;
        marker.remove();
        markers.delete(key);
      }
      for (const handle of handles) {
        const known = markers.get(handle.key);
        if (!known) add(handle);
        // The pointer places the marker being dragged.
        else if (handle.key !== dragged) {
          known.handle = handle;
          known.marker.setLngLat([handle.coordinates.longitude, handle.coordinates.latitude]);
        }
      }
    },
  };
}
