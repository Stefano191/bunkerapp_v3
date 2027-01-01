import { Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Page } from '@/components/page';
import { StateView } from '@/components/state-view';
import type { RemoteApi } from '@/data/remote/api';
import {
  fetchNewsArticles,
  markNewsSeen,
  profilePictureUrl,
  setNewsOpinion,
  type NewsArticle,
  type Opinion,
} from '@/data/remote/support';
import { localized } from '@/data/remote/webshop';
import { useAsync } from '@/data/use-async';
import { Accordion } from '@/features/support/accordion';
import { Person } from '@/features/support/person';
import { useSession } from '@/state/session';
import { space } from '@/theme';

export default function NewsScreen() {
  const { t } = useTranslation();
  const { api } = useSession();
  const title = t('support.news.title');

  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      {api && <NewsList api={api} />}
    </Page>
  );
}

function NewsList({ api }: { api: RemoteApi }) {
  const { t, i18n } = useTranslation();
  const initial = useAsync('news-articles', () => fetchNewsArticles(api));
  /** A newer copy fetched after marking or voting, without flashing a loading state. */
  const [updated, setUpdated] = useState<NewsArticle[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voting, setVoting] = useState<number | null>(null);
  const latest = useRef(0);

  async function change(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      const request = ++latest.current;
      const articles = await fetchNewsArticles(api);
      if (request === latest.current) setUpdated(articles);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('app.common.somethingWrong'));
    }
  }

  async function vote(id: number, opinion: Opinion) {
    setVoting(id);
    await change(() => setNewsOpinion(api, id, opinion));
    setVoting(null);
  }

  function refresh() {
    latest.current++;
    setUpdated(null);
    setError(null);
    initial.retry();
  }

  if (initial.status === 'error') {
    return (
      <StateView
        title={t('support.news.title')}
        message={initial.message}
        action={{ label: t('default.retry'), onPress: refresh }}
      />
    );
  }
  if (initial.status !== 'ready') return <StateView loading title={t('support.news.title')} />;

  const articles = updated ?? initial.data;

  return (
    <>
      <Button label={t('app.common.refresh')} pill onPress={refresh} style={styles.refresh} />
      {error && <Banner message={error} onDismiss={() => setError(null)} />}
      {articles.length === 0 && <StateView title={t('support.news.no_news')} />}
      {articles.map((article) => {
        const title = localized(i18n.language, article.title, article.titleEn);
        return (
          <Accordion
            key={article.id}
            title={article.unseen ? `● ${title}` : title}
            subtitle={[article.author, article.date].filter(Boolean).join(' · ')}
            onOpen={
              article.unseen ? () => change(() => markNewsSeen(api, article.id)) : undefined
            }>
            <Person name={article.author} picture={profilePictureUrl(api, article.authorPicture)} />
            <AppText selectable>
              {localized(i18n.language, article.message, article.messageEn)}
            </AppText>
            <AppText variant="small" muted>
              {t('support.news.seen', { count: article.views })}
            </AppText>
            <View style={styles.votes}>
              <Button
                icon="like"
                pill
                label={`${t('support.news.like')} (${article.likes})`}
                selected={article.opinion === 'like'}
                disabled={voting === article.id}
                onPress={() => vote(article.id, 'like')}
              />
              <Button
                icon="dislike"
                pill
                label={`${t('support.news.dislike')} (${article.dislikes})`}
                selected={article.opinion === 'dislike'}
                disabled={voting === article.id}
                onPress={() => vote(article.id, 'dislike')}
              />
            </View>
          </Accordion>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  refresh: { alignSelf: 'flex-start' },
  votes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
