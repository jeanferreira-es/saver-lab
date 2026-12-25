import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { DownloadList } from '@/components/download-list';
import { Button } from '@/components/ui';
import { ensureAvatar } from '@/lib/avatars';
import { useHistory, type HistoryEntry } from '@/lib/history';
import { INSTAGRAM_HOME } from '@/lib/instagram-web';
import { recordVisit, setFavorite, useProfiles } from '@/lib/profiles';
import { useTheme } from '@/lib/theme';

/** Downloads antigos não guardam o usuário; neles `author` costuma ser o usuário. */
function belongsTo(entry: HistoryEntry, username: string) {
  return (entry.username ?? entry.author)?.toLowerCase() === username.toLowerCase();
}

// Não consulta o Instagram: mostra só o que já foi baixado deste perfil.
export default function ProfileScreen() {
  const t = useTheme();
  const { username } = useLocalSearchParams<{ username: string }>();
  const saved = useProfiles().find((p) => p.username === username);
  const downloads = useHistory().filter((e) => belongsTo(e, username));

  useEffect(() => {
    // A visita põe o perfil na lista; só então a foto tem onde ser guardada.
    recordVisit(username).then(() => ensureAvatar(username));
  }, [username]);

  function openInBrowser() {
    // `t` faz a aba Navegar abrir o perfil mesmo se o mesmo link já foi pedido antes.
    router.navigate({ pathname: '/browser', params: { url: `${INSTAGRAM_HOME}${username}/`, t: String(Date.now()) } });
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: `@${username}`,
          headerRight: () => (
            <Pressable
              hitSlop={10}
              onPress={() => setFavorite(username, !saved?.favorite)}
              accessibilityRole="button"
              accessibilityLabel={saved?.favorite ? 'Tirar dos favoritos' : 'Favoritar perfil'}
              accessibilityState={{ selected: Boolean(saved?.favorite) }}
            >
              <Ionicons
                name={saved?.favorite ? 'star' : 'star-outline'}
                size={24}
                color={saved?.favorite ? t.accent : t.text}
              />
            </Pressable>
          ),
        }}
      />
      <DownloadList
        entries={downloads}
        emptyTitle="Nenhum download deste perfil"
        emptyText="Abra o perfil no Instagram para encontrar posts, reels e stories para baixar."
        header={
          <View style={styles.identity}>
            <Avatar uri={saved?.avatar} size={64} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.username, { color: t.text }]}>@{username}</Text>
              {saved?.fullName ? <Text style={{ color: t.muted, fontSize: 14 }}>{saved.fullName}</Text> : null}
              <Text style={{ color: t.muted, fontSize: 13 }}>
                {downloads.length} {downloads.length === 1 ? 'download' : 'downloads'}
              </Text>
            </View>
            <Button compact label="Instagram" icon="compass-outline" variant="secondary" onPress={openInBrowser} />
          </View>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  username: { fontSize: 17, fontWeight: '700' },
});
