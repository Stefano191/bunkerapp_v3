/**
 * The React Compiler moves callbacks that use nothing from around them out of their
 * function. Inside a worklet that leaves a plain function, and calling it on the UI
 * thread closes the app on devices. Neither the browser nor Jest notices by itself.
 */
import { transformSync } from '@babel/core';
import fs from 'node:fs';
import path from 'node:path';

const source = path.join(__dirname, '..');
const WORKLETS = /'worklet'|useAnimated\w+|useFrameCallback|useDerivedValue|\w+Gesture\(|Gesture\./;

/** The plain functions that worklets in this code take from outside. */
function movedOut(code: string, file: string): string[] {
  const output = transformSync(code, {
    filename: path.join(source, file),
    babelrc: false,
    configFile: false,
    presets: ['babel-preset-expo'],
    caller: {
      name: 'metro',
      platform: 'android',
      isDev: false,
      supportsReactCompiler: true,
    } as never,
  })!.code!;
  // A worklet lists what it takes from outside where it reads `this.__closure`.
  return [...output.matchAll(/[[{]([^[\]{}]*)[\]}]\s*=\s*this\.__closure/g)].flatMap(
    (match) => match[1].match(/\b_temp\d*\b/g) ?? [],
  );
}

const files = (fs.readdirSync(source, { recursive: true }) as string[]).filter(
  (file) =>
    /\.tsx?$/.test(file) &&
    !file.startsWith('__tests__') &&
    WORKLETS.test(fs.readFileSync(path.join(source, file), 'utf8')),
);

test('the check sees a callback moved out of a worklet', () => {
  const probe = `
    import { useAnimatedStyle } from 'react-native-reanimated';
    export function useProbe(values) {
      return useAnimatedStyle(() => ({ width: values.get().map((value) => value.size)[0] }));
    }`;
  expect(movedOut(probe, 'probe.ts')).not.toEqual([]);
});

test.each(files)('worklets in %s only call worklets', (file) => {
  expect(movedOut(fs.readFileSync(path.join(source, file), 'utf8'), file)).toEqual([]);
});
