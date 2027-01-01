import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { WithFlag } from '@/components/flag';
import { Card } from '@/components/page';
import { Tappable } from '@/components/tappable';
import type { RemoteApi } from '@/data/remote/api';
import {
  listReports,
  listSubmittedLocations,
  listSubmittedPhotos,
  type PlacePhoto,
  type Report,
} from '@/data/remote/contributions';
import { useAsync } from '@/data/use-async';
import { Chips, openLocation, SignedInPage } from '@/features/contributions/common';
import { ListState, PlaceCard } from '@/features/contributions/lists';
import { usePhotoViewer } from '@/features/photos/viewer';
import { radius, space, TOUCH_TARGET } from '@/theme';

type Tab = 'open' | 'closed' | 'locations' | 'images';
const BATCH = 20;
const STATUS_KEYS = ['Open', 'In behandeling', 'Gesloten'];

export default function ContributionsScreen() {
  const { t } = useTranslation();
  return (
    <SignedInPage title={t('contributions.title')}>
      {(api) => <Contributions api={api} />}
    </SignedInPage>
  );
}

function Contributions({ api }: { api: RemoteApi }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('open');
  const [shown, setShown] = useState(BATCH);
  const [show, viewer] = usePhotoViewer();
  const reports = useAsync('reports', () => listReports(api));
  const places = useAsync('places', () => listSubmittedLocations(api));
  const photos = useAsync('photos', () => listSubmittedPhotos(api));

  const open = reportsWhere(reports, (r) => r.status !== 2);
  const closed = reportsWhere(reports, (r) => r.status === 2);
  const count = (state: { status: string; data?: unknown[] }) => state.data?.length ?? '…';
  const tabs: { value: Tab; label: string }[] = [
    { value: 'open', label: t('contributions.menu_items.open', { count: count(open) as number }) },
    {
      value: 'closed',
      label: t('contributions.menu_items.closed', { count: count(closed) as number }),
    },
    {
      value: 'locations',
      label: t('contributions.menu_items.locations', { count: count(places) as number }),
    },
    {
      value: 'images',
      label: t('contributions.menu_items.images', { count: count(photos) as number }),
    },
  ];

  const more = (total: number) =>
    total > shown && (
      <Button label={t('contributions.load_more')} onPress={() => setShown((n) => n + BATCH)} />
    );

  return (
    <>
      <AppText muted>{t('contributions.subtitle')}</AppText>
      <Chips
        options={tabs}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setShown(BATCH);
        }}
      />
      <Button
        label={t('app.common.refresh')}
        onPress={() => {
          reports.retry();
          places.retry();
          photos.retry();
        }}
      />

      {(tab === 'open' || tab === 'closed') && (
        <ListState state={tab === 'open' ? open : closed} empty={t('contributions.no_reports')}>
          {(items) => (
            <>
              {items.slice(0, shown).map((report) => (
                <ReportCard key={report.id} report={report} />
              ))}
              {more(items.length)}
            </>
          )}
        </ListState>
      )}

      {tab === 'locations' && (
        <ListState state={places} empty={t('profile.tabs.uploaded_locations.no_locations')}>
          {(items) => (
            <>
              {items.slice(0, shown).map((place) => (
                <PlaceCard key={place.id} place={place} />
              ))}
              {more(items.length)}
            </>
          )}
        </ListState>
      )}

      {tab === 'images' && (
        <ListState state={photos} empty={t('admin.pictures.no_pictures')}>
          {(items) => (
            <>
              {groupByPlace(items)
                .slice(0, shown)
                .map((group) => (
                  <Card key={group[0].locationId}>
                    <Pressable
                      accessibilityRole="link"
                      style={styles.link}
                      onPress={() => openLocation(group[0].locationId)}>
                      <AppText variant="heading">{group[0].name}</AppText>
                      <AppText variant="small" muted>
                        {group[0].detail}
                      </AppText>
                    </Pressable>
                    <View style={styles.photos}>
                      {group.map((photo, index) => (
                        <Tappable
                          key={photo.key}
                          accessibilityRole="button"
                          accessibilityLabel={t('app.place.photoOf', { name: photo.name })}
                          onPress={() =>
                            show(
                              group.map((p) => ({
                                key: p.key,
                                uri: p.url,
                                caption: p.name,
                                detail: p.detail,
                              })),
                              index,
                            )
                          }
                          style={styles.photoButton}>
                          <Image source={photo.url} style={styles.photo} />
                        </Tappable>
                      ))}
                    </View>
                  </Card>
                ))}
              {more(groupByPlace(items).length)}
            </>
          )}
        </ListState>
      )}
      {viewer}
    </>
  );
}

function reportsWhere(
  state: ReturnType<typeof useAsync<Report[]>>,
  match: (report: Report) => boolean,
): ReturnType<typeof useAsync<Report[]>> {
  return state.status === 'ready' ? { ...state, data: state.data.filter(match) } : state;
}

function groupByPlace(photos: PlacePhoto[]): PlacePhoto[][] {
  const groups = new Map<number, PlacePhoto[]>();
  for (const photo of photos) {
    groups.set(photo.locationId, [...(groups.get(photo.locationId) ?? []), photo]);
  }
  return [...groups.values()];
}

function ReportCard({ report }: { report: Report }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const status = STATUS_KEYS[report.status] ?? STATUS_KEYS[0];

  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.link}
        onPress={() => setExpanded((e) => !e)}>
        <AppText variant="heading">{report.name}</AppText>
        {report.place ? (
          <WithFlag place={report.place} size={14}>
            <AppText variant="small" muted>
              {report.place}
            </AppText>
          </WithFlag>
        ) : null}
        <AppText variant="small">
          {t(`admin.reports.reply.select_options.${status}`)} · {report.date}
        </AppText>
        {report.unapproved && (
          <AppText variant="small" muted>
            {t('admin.reports.reply.value_options.10')}
          </AppText>
        )}
      </Pressable>
      {expanded && (
        <>
          {report.message ? (
            <View>
              <AppText variant="small" muted>
                {t('contributions.Jouw melding')}
              </AppText>
              <AppText>{report.message}</AppText>
            </View>
          ) : null}
          {report.reply ? (
            <View>
              <AppText variant="small" muted>
                {t('contributions.Reactie van beheerder')}
              </AppText>
              <AppText>{report.reply}</AppText>
            </View>
          ) : null}
          <Button
            label={t('app.common.openLocation')}
            onPress={() => openLocation(report.locationId)}
          />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: TOUCH_TARGET, justifyContent: 'center', gap: space.xs },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  photoButton: { borderRadius: radius.s, overflow: 'hidden' },
  photo: { width: 112, height: 84 },
});
