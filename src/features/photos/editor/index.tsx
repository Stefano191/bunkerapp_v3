/** Full-screen photo editor. The editor itself, and Skia, load on first use. */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { space } from '@/theme';

import { loadEditor } from './load';
import type { EditorProps, PhotoEditorProps } from './types';

export type { EditorOptions, PhotoEditorProps } from './types';

export function PhotoEditor(props: PhotoEditorProps) {
  const { t } = useTranslation();
  const [Editor, setEditor] = useState<ComponentType<EditorProps> | null>(null);
  const [failed, setFailed] = useState(false);
  const back = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    loadEditor().then(
      (module) => active && setEditor(() => module.default),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <Modal
      visible
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => (back.current ?? props.onCancel)()}>
      <GestureHandlerRootView style={styles.root}>
        <StatusBar style="light" />
        {Editor ? (
          <Editor {...props} backRef={back} />
        ) : (
          <View style={styles.wait}>
            {failed ? (
              <>
                <AppText accessibilityRole="alert" style={styles.text}>
                  {t('app.editor.failed')}
                </AppText>
                <Button label={t('app.common.close')} pill onPress={props.onCancel} />
              </>
            ) : (
              <>
                <ActivityIndicator size="large" color="#ffffff" />
                <AppText style={styles.text}>{t('app.editor.loading')}</AppText>
              </>
            )}
          </View>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0d0f' },
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.l, padding: space.xl },
  text: { color: '#ffffff', textAlign: 'center' },
});
