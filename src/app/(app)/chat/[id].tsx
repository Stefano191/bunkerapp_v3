import { Redirect, useLocalSearchParams } from 'expo-router';

import { Conversation } from '@/features/chat/conversation';

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Route parameters are untrusted text.
  const groupId = Number(id);
  if (!Number.isInteger(groupId) || groupId <= 0) return <Redirect href="/chat" />;
  return <Conversation key={groupId} groupId={groupId} />;
}
