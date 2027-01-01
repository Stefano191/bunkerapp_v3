import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInRight, ZoomIn } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Flag, flagSource, WithFlag } from '@/components/flag';
import { Icon } from '@/components/icon';
import { Tappable } from '@/components/tappable';
import { toLiveId } from '@/data/remote/mappers';
import { formatCoordinates } from '@/domain/geo';
import { PLACE_TYPES, warKey, WARS } from '@/domain/live-map';
import { countryLabel, UNKNOWN_COUNTRY } from '@/domain/countries';
import { TextField } from '@/features/contributions/common';
import { useBuilders } from '@/state/countries';
import { radius, space, useTheme } from '@/theme';

import { describeDrawing } from './pick';
import { FORM_STEPS, type AddPlace, type FormStep } from './use-add-place';

const TITLES: Record<FormStep, string> = {
  details: 'new_location.picker.steps.1.title',
  war: 'default.war',
  type: 'default.type',
  review: 'new_location.picker.steps.5.title',
};

/** Heading for the panel or sheet that holds the form. */
export function usePlaceFormTitle(add: AddPlace): { title: string; subtitle?: string } {
  const { t } = useTranslation();
  if (add.stage === 'pick' || add.stage === 'done') {
    return { title: t('new_location.title') };
  }
  const number = FORM_STEPS.indexOf(add.stage) + 1;
  return {
    title: t(TITLES[add.stage]),
    subtitle: t('app.add.step', { number, total: FORM_STEPS.length }),
  };
}

/** The shared names for these fields are written as placeholders ("Description..."). */
const fieldLabel = (text: string) => text.replace(/\s*(\.{3}|…)$/, '');

type Props = {
  add: AddPlace;
  /** Lets the phone sheet make room for the keyboard. */
  onInputFocus?: () => void;
  onViewCreated: (id: string) => void;
};

/** The steps after the pin: details, war and builder, type and review. */
export function PlaceForm({ add, onInputFocus, onViewCreated }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { draft, stage } = add;

  if (stage === 'done') return <Done add={add} onViewCreated={onViewCreated} />;
  if (stage === 'pick') return null;

  const current = FORM_STEPS.indexOf(stage);
  return (
    <View style={styles.form}>
      <View style={styles.progress} aria-hidden>
        {FORM_STEPS.map((step, index) => (
          <View
            key={step}
            style={[
              styles.segment,
              { backgroundColor: index <= current ? theme.primary : theme.surfaceMuted },
            ]}
          />
        ))}
      </View>

      {add.discarding && (
        <Banner
          message={t('app.add.discard')}
          action={{ label: t('app.add.discardAction'), onPress: add.discard }}
          onDismiss={add.keep}
        />
      )}

      <Animated.View key={stage} entering={FadeInRight.duration(180)} style={styles.step}>
        {stage === 'details' && (
          <Details add={add} onInputFocus={onInputFocus} />
        )}
        {stage === 'war' && <WarAndBuilder add={add} onInputFocus={onInputFocus} />}
        {stage === 'type' && (
          <View style={styles.grid}>
            {PLACE_TYPES.map(({ value, key, color }) => {
              const stored = value || '';
              return (
                <Tile
                  key={key}
                  label={t(key)}
                  color={color}
                  selected={draft.type === stored}
                  onPress={() => add.change({ type: stored })}
                />
              );
            })}
          </View>
        )}
        {stage === 'review' && <Review add={add} />}
      </Animated.View>
    </View>
  );
}

/** Back and next (or send), kept in view below the form. */
export function PlaceFormFooter({ add }: { add: AddPlace }) {
  const { t } = useTranslation();
  if (add.stage === 'pick' || add.stage === 'done') return null;
  const last = add.stage === 'review';
  return (
    <>
      <Button label={t('app.common.back')} icon="back" pill onPress={add.back} />
      <Button
        label={t(last ? 'new_location.picker.buttons.finish' : 'app.add.next')}
        icon={last ? 'upload' : 'chevron'}
        variant="primary"
        pill
        loading={add.sending}
        disabled={!add.complete[add.stage]}
        onPress={last ? add.submit : add.next}
        style={styles.grow}
      />
    </>
  );
}

function PositionChip({ add }: { add: AddPlace }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: theme.surfaceMuted }]}>
      <Icon
        name={add.mode === 'area' ? 'area' : add.drawing ? 'edit' : 'pin'}
        color={theme.accent}
        size={18}
      />
      <AppText variant="small" style={styles.mono}>
        {add.drawing
          ? describeDrawing(add)
          : add.position
            ? formatCoordinates(add.position)
            : '—'}
      </AppText>
      <Button label={t('app.add.change')} pill small variant="ghost" onPress={add.repick} />
    </View>
  );
}

function Details({ add, onInputFocus }: { add: AddPlace; onInputFocus?: () => void }) {
  const { t } = useTranslation();
  const { draft } = add;
  const tooShort = (value: string) =>
    value.length > 0 && value.trim().length < 5
      ? t('default.min_input', { min: 5, count: value.trim().length })
      : undefined;
  return (
    <>
      <PositionChip add={add} />
      {add.nearby.length > 0 && (
        <Banner message={t('app.add.nearby', { names: add.nearby.join(', ') })} />
      )}
      <TextField
        label={fieldLabel(t('new_location.picker.steps.1.name'))}
        value={draft.name}
        maxLength={100}
        onFocus={onInputFocus}
        onChangeText={(name) => add.change({ name })}
        error={tooShort(draft.name)}
      />
      <TextField
        label={fieldLabel(t('new_location.picker.steps.1.description'))}
        value={draft.description}
        maxLength={1000}
        multiline
        onFocus={onInputFocus}
        onChangeText={(description) => add.change({ description })}
        error={tooShort(draft.description)}
      />
      <AppText variant="small" muted style={styles.counter}>
        {draft.description.length}/1000
      </AppText>
    </>
  );
}

function WarAndBuilder({ add, onInputFocus }: { add: AddPlace; onInputFocus?: () => void }) {
  const { t } = useTranslation();
  const { draft } = add;
  const [search, setSearch] = useState('');
  const builders = useBuilders(search);
  const unknown = { code: UNKNOWN_COUNTRY, label: t('location_flag_countries.onbekend') };

  return (
    <>
      <View style={styles.grid}>
        {WARS.map((war) => {
          const value = war || 'onbekend';
          return (
            <Tile
              key={value}
              label={t(warKey(war))}
              selected={draft.war === value}
              onPress={() => add.change({ war: value })}
            />
          );
        })}
      </View>
      <AppText variant="heading">{t('default.builder')}</AppText>
      <AppText variant="small" muted>
        {t('new_location.picker.steps.3.subtitle')}
      </AppText>
      <TextField
        label={t('new_location.picker.steps.3.builder.title')}
        value={search}
        autoCorrect={false}
        onFocus={onInputFocus}
        onChangeText={setSearch}
      />
      <View style={styles.flags}>
        {[...(search.trim() ? [] : [unknown]), ...builders].map(({ code, label }) => (
          <FlagChip
            key={code}
            code={code}
            label={label}
            selected={draft.builder === code}
            onPress={() => add.change({ builder: code })}
          />
        ))}
      </View>
    </>
  );
}

function Tile({
  label,
  color,
  selected,
  onPress,
}: {
  label: string;
  color?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      onDark={selected}
      style={[
        styles.tile,
        {
          borderColor: selected ? theme.accent : theme.border,
          backgroundColor: selected ? theme.primary : theme.surfaceMuted,
        },
      ]}>
      {color && <View style={[styles.swatch, { backgroundColor: color }]} />}
      <AppText
        variant="small"
        style={[styles.tileText, selected && { color: theme.onPrimary }]}>
        {label}
      </AppText>
      {selected && <Icon name="check" color={theme.onPrimary} size={16} />}
    </Tappable>
  );
}

function FlagChip({
  code,
  label,
  selected,
  onPress,
}: {
  code: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Tappable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      onDark={selected}
      style={[
        styles.flag,
        {
          borderColor: selected ? theme.accent : theme.border,
          backgroundColor: selected ? theme.primary : 'transparent',
        },
      ]}>
      {flagSource(code) === undefined ? (
        <Icon name="language" color={selected ? theme.onPrimary : theme.textMuted} size={22} />
      ) : (
        <Flag code={code} size={22} />
      )}
      <AppText variant="small" style={selected && { color: theme.onPrimary }}>
        {label}
      </AppText>
    </Tappable>
  );
}

function Review({ add }: { add: AddPlace }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { draft, check } = add;
  const labels = {
    position: t('app.place.coordinates'),
    name: fieldLabel(t('new_location.picker.steps.1.name')),
    description: fieldLabel(t('new_location.picker.steps.1.description')),
    war: t('default.war'),
    builder: t('default.builder'),
    type: t('default.type'),
  };
  const type = PLACE_TYPES.find((p) => p.value === draft.type);
  const rows: [keyof typeof labels, string, FormStep | null][] = [
    [
      'position',
      add.drawing
        ? `${t(add.mode === 'area' ? 'app.add.modeArea' : 'app.add.modeDraw')} · ${describeDrawing(add)} · ${t(`app.add.${add.lineKind}`)}`
        : add.position
          ? formatCoordinates(add.position)
          : '—',
      null,
    ],
    ['name', draft.name.trim() || '—', 'details'],
    ['description', draft.description.trim() || '—', 'details'],
    ['war', draft.war ? t(warKey(draft.war === 'onbekend' ? '' : draft.war)) : '—', 'war'],
    ['builder', draft.builder ? countryLabel(draft.builder, t, i18n.language) : '—', 'war'],
    ['type', type ? t(type.key) : '—', 'type'],
  ];

  return (
    <>
      {rows.map(([field, value, step]) => (
        <Tappable
          key={field}
          accessibilityRole="button"
          accessibilityLabel={`${labels[field]}: ${value}`}
          onPress={() => (step ? add.goTo(step) : add.repick())}
          style={[styles.summary, { borderBottomColor: theme.border }]}>
          <View style={styles.grow}>
            <AppText variant="small" muted>
              {labels[field]}
            </AppText>
            <WithFlag code={field === 'builder' ? (draft.builder ?? undefined) : undefined}>
              <AppText>{value}</AppText>
            </WithFlag>
          </View>
          <Icon name="edit" color={theme.textMuted} size={16} />
        </Tappable>
      ))}
      <AppText variant="small" muted>
        {t('app.newLocation.checked')}
      </AppText>
      {check.missing && (
        <AppText variant="small">
          {t('app.newLocation.missing', {
            fields: check.missing.map((field) => labels[field]).join(', '),
          })}
        </AppText>
      )}
      {add.failure !== null && (
        <Banner
          message={`${t('new_location.picker.errors.Er is een fout opgetreden')} ${add.failure}`}
        />
      )}
    </>
  );
}

function Done({ add, onViewCreated }: { add: AddPlace; onViewCreated: (id: string) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const id = add.createdId!;
  return (
    <View style={styles.done}>
      <Animated.View
        entering={ZoomIn.springify()}
        style={[styles.doneIcon, { backgroundColor: theme.primary }]}>
        <Icon name="check" color={theme.onPrimary} size={34} />
      </Animated.View>
      <AppText style={styles.centered} accessibilityLiveRegion="polite">
        {t('new_location.picker.uploaded')}
      </AppText>
      <Button
        label={t('app.upload.add')}
        icon="addPhoto"
        variant="primary"
        pill
        style={styles.stretch}
        onPress={() => router.push(`/upload/${toLiveId(id)}` as Href)}
      />
      <Button
        label={t('app.common.openLocation')}
        icon="pin"
        pill
        style={styles.stretch}
        onPress={() => onViewCreated(toLiveId(id))}
      />
      <Button
        label={t('new_location.menu_items.Locatie toevoegen')}
        icon="addPlace"
        pill
        variant="ghost"
        style={styles.stretch}
        onPress={add.addAnother}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.m },
  progress: { flexDirection: 'row', gap: space.xs },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  step: { gap: space.m },
  grow: { flex: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingLeft: space.m,
    borderRadius: radius.m,
  },
  mono: { flex: 1, fontVariant: ['tabular-nums'] },
  counter: { textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    borderWidth: 1.5,
    borderRadius: radius.m,
    overflow: 'hidden',
  },
  tileText: { flex: 1, fontWeight: '600' },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  flags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  flag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 40,
    paddingHorizontal: space.m,
    borderWidth: 1,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  done: { alignItems: 'center', gap: space.m },
  doneIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centered: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
});
