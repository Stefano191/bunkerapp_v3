import { useLocalSearchParams } from 'expo-router';

import { NewChat } from '@/features/chat/new-chat';

export default function NewChatScreen() {
  const params = useLocalSearchParams<{ type?: string; user?: string; username?: string }>();
  const userId = Number(params.user);
  const invite =
    Number.isInteger(userId) && userId > 0 && params.username
      ? { userId, username: params.username }
      : undefined;
  const type = params.type === 'support' || params.type === 'public' ? params.type : undefined;
  return <NewChat key={`${params.type}:${params.user}`} type={type} invite={invite} />;
}
