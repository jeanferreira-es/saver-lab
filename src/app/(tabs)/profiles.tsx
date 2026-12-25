import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button, EmptyState } from '@/components/ui';
import { ensureAvatar } from '@/lib/avatars';
import { removeProfile, setFavorite, useProfiles, type ProfileEntry } from '@/lib/profiles';
import { loginAvailable, logout, useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

const USERNAME = /^[\w.]{1,30}$/;

type Filter = 'all' | 'favorites';

export default function ProfilesScreen() {
  const t = useTheme();
  const profiles = useProfiles();
  const session = useSession();
  const [input, setInput] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  // O campo de usuário também filtra a lista enquanto se digita (pelo @ ou pelo nome).
  const query = input.trim().replace(/^@/, '').toLowerCase();
  const matching = query
    ? profiles.filter((p) => p.username.toLowerCase().includes(query) || p.fullName?.toLowerCase().includes(query))
    : profiles;
  const favorites = matching.filter((p) => p.favorite);
  const recent = matching.filter((p) => !p.favorite);
  const favoriteCount = profiles.filter((p) => p.favorite).length;
  const sections =
    filter === 'favorites'
      ? [{ key: 'favorites', title: '', data: favorites }]
      : [
          { key: 'favorites', title: 'Favoritos', data: favorites },
          { key: 'recent', title: 'Recentes', data: recent },
        ].filter((section) => section.data.length);

  // Perfis sem foto (ou com a cópia antiga) buscam a deles, um por vez.
  useEffect(() => {
    profiles.forEach((p) => ensureAvatar(p.username));
  }, [profiles]);

  function open(username: string) {
    router.push({ pathname: '/profile/[username]', params: { username } });
  }

  function submit() {
    const username = input.trim().replace(/^@/, '');
    if (!USERNAME.test(username)) {
      Alert.alert('Usuário inválido', 'Digite só o nome de usuário, ex.: @instagram.');
      return;
    }
    setInput('');
    open(username);
  }

  function confirmRemove(entry: ProfileEntry) {
    const detail = entry.favorite ? 'O perfil sai da lista e dos favoritos.' : 'O perfil sai da lista de visitados.';
    Alert.alert(`Remover @${entry.username}?`, detail, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => removeProfile(entry.username) },
    ]);
  }

  function login() {
    if (!loginAvailable) {
      Alert.alert(
        'Login indisponível neste build',
        'O login do Instagram usa um módulo nativo que não existe no Expo Go. Gere um development build (npx expo run:android) e abra o app por ele.',
      );
      return;
    }
    router.push('/instagram-login');
  }

  function confirmLogout() {
    Alert.alert('Sair do Instagram?', 'O app apaga a sessão salva. Sem ela, stories e perfis privados não carregam.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => logout() },
    ]);
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={(p) => p.username}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      ListHeaderComponent={
        <View style={{ gap: 16, marginBottom: 16 }}>
          <View style={[styles.account, { backgroundColor: t.card, borderColor: t.border }]}>
            <Ionicons
              name={session ? 'checkmark-circle' : 'logo-instagram'}
              size={22}
              color={session ? t.success : t.muted}
            />
            <Text style={{ flex: 1, color: session ? t.text : t.muted, fontSize: 14, lineHeight: 19 }}>
              {session ? 'Conectado ao Instagram' : 'Entre no Instagram para baixar stories e navegar com a sua conta.'}
            </Text>
            {session ? (
              <Button compact label="Sair" variant="secondary" onPress={confirmLogout} />
            ) : (
              <Button compact label="Entrar" icon="log-in-outline" onPress={login} />
            )}
          </View>
          <View style={styles.search}>
            <TextInput
              value={input}
              onChangeText={setInput}
              onSubmitEditing={submit}
              placeholder="@usuario"
              placeholderTextColor={t.muted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.card }]}
            />
            <Button label="Abrir" icon="person-outline" onPress={submit} />
          </View>
          {profiles.length ? (
            <View style={[styles.segments, { borderColor: t.border }]} accessibilityRole="tablist">
              {(
                [
                  { value: 'all', label: 'Todos' },
                  { value: 'favorites', label: `Favoritos${favoriteCount ? ` (${favoriteCount})` : ''}` },
                ] as const
              ).map((o) => {
                const active = filter === o.value;
                return (
                  <Pressable
                    key={o.value}
                    onPress={() => setFilter(o.value)}
                    style={[styles.segment, active && { backgroundColor: t.accent }]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    {o.value === 'favorites' ? (
                      <Ionicons name="star" size={14} color={active ? t.accentText : t.muted} />
                    ) : null}
                    <Text style={{ color: active ? t.accentText : t.text, fontWeight: '600' }}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      }
      renderSectionHeader={({ section }) =>
        section.title ? (
          <Text style={[styles.sectionTitle, { color: t.muted }]}>{section.title}</Text>
        ) : null
      }
      SectionSeparatorComponent={() => <View style={{ height: 10 }} />}
      ListEmptyComponent={
        query ? (
          <EmptyState icon="search-outline" title="Nenhum perfil encontrado" text="Toque em Abrir para ver este perfil." />
        ) : filter === 'favorites' ? (
          <EmptyState
            icon="star-outline"
            title="Nenhum favorito"
            text="Toque na estrela de um perfil para guardá-lo aqui. Favoritos não saem da lista."
          />
        ) : (
          <EmptyState
            icon="people-outline"
            title="Nenhum perfil visitado"
            text="Os autores do que você baixar e os perfis que abrir aparecem aqui, com os seus downloads."
          />
        )
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => open(item.username)}
          onLongPress={() => confirmRemove(item)}
          style={({ pressed }) => [styles.row, { backgroundColor: t.card, borderColor: t.border, opacity: pressed ? 0.8 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={`Abrir perfil @${item.username}`}
          accessibilityHint="Toque e segure para remover"
        >
          <Avatar uri={item.avatar} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={{ color: t.text, fontWeight: '600' }}>
              @{item.username}
            </Text>
            <Text numberOfLines={1} style={{ color: t.muted, fontSize: 13 }}>
              {[item.fullName, new Date(item.visitedAt).toLocaleDateString()].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Pressable
            hitSlop={10}
            onPress={() => setFavorite(item.username, !item.favorite)}
            accessibilityRole="button"
            accessibilityLabel={item.favorite ? `Tirar @${item.username} dos favoritos` : `Favoritar @${item.username}`}
            accessibilityState={{ selected: Boolean(item.favorite) }}
          >
            <Ionicons name={item.favorite ? 'star' : 'star-outline'} size={22} color={item.favorite ? t.accent : t.muted} />
          </Pressable>
          <Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 48, flexGrow: 1 },
  search: { flexDirection: 'row', gap: 10 },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 3, gap: 3 },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: 4 },
  input: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 15, minHeight: 48 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
