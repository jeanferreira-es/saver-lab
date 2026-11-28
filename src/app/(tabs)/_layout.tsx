import Ionicons from '@expo/vector-icons/Ionicons';
import { usePathname } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Text } from 'react-native';

import { MoreTabButton } from '@/components/more-tab-button';
import { NETWORK_TABS } from '@/lib/network-tabs';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';

// Tira o botão da barra sem esconder a rota. `href: null` não serve: no expo-router atual ele
// marca a aba como oculta e redireciona para a aba inicial quem tenta abri-la.
const NO_BUTTON = { tabBarButton: () => null, tabBarItemStyle: { display: 'none' } } as const;

export default function TabsLayout() {
  const t = useTheme();
  const settings = useSettings();
  const pathname = usePathname();
  // Redes desligadas em Ajustes saem da barra e vão para o menu do botão "Mais".
  const hidden = settings ? NETWORK_TABS.filter((n) => !settings.visibleNetworks[n.network]) : [];
  // Rede do menu aberta agora: o botão "Mais" mostra qual é, destacado como aba ativa.
  const activeHidden = hidden.find((n) => n.href === pathname);
  const moreColor = activeHidden ? t.accent : t.muted;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: t.bg },
        headerTintColor: t.text,
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.border },
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Baixar',
          tabBarIcon: ({ color, size }) => <Ionicons name="download-outline" color={color as string} size={size} />,
        }}
      />
      {NETWORK_TABS.map((n) => (
        <Tabs.Screen
          key={n.route}
          name={n.route}
          options={{
            title: n.title,
            headerShown: false,
            ...(hidden.includes(n) ? NO_BUTTON : {}),
            tabBarIcon: ({ color, size }) => <Ionicons name={n.icon} color={color as string} size={size} />,
          }}
        />
      ))}
      <Tabs.Screen
        name="more"
        options={{
          title: 'Mais',
          ...(hidden.length
            ? {
                tabBarButton: (props) => <MoreTabButton {...props} networks={hidden} />,
                tabBarIcon: ({ size }) => (
                  <Ionicons name={activeHidden?.icon ?? 'ellipsis-horizontal-circle-outline'} color={moreColor} size={size} />
                ),
                tabBarLabel: ({ position }) => (
                  <Text
                    numberOfLines={1}
                    style={
                      position === 'beside-icon'
                        ? { color: moreColor, fontSize: 13, marginStart: 5 }
                        : { color: moreColor, fontSize: 10, textAlign: 'center' }
                    }
                  >
                    {activeHidden?.title ?? 'Mais'}
                  </Text>
                ),
              }
            : NO_BUTTON),
        }}
      />
      <Tabs.Screen
        name="profiles"
        options={{
          title: 'Perfis',
          tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" color={color as string} size={size} />,
        }}
      />
    </Tabs>
  );
}
