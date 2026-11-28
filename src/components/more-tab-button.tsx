import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import type { BottomTabBarButtonProps } from 'expo-router/tabs';
import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View, type HostInstance } from 'react-native';

import type { NetworkTab } from '@/lib/network-tabs';
import { useTheme } from '@/lib/theme';

const MENU_WIDTH = 220;
const EDGE = 12;
const GAP = 8;

type Anchor = { x: number; y: number; width: number };

type Props = BottomTabBarButtonProps & {
  /** Redes que não têm aba própria na barra (desligadas em Ajustes). */
  networks: NetworkTab[];
};

/** Botão "Mais" da barra inferior: abre um menu flutuante com as redes que não têm aba própria. */
export function MoreTabButton({ networks, style, children }: Props) {
  const t = useTheme();
  const pathname = usePathname();
  const { width: screenWidth } = useWindowDimensions();
  const button = useRef<HostInstance>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [menuHeight, setMenuHeight] = useState(0);

  function open() {
    // A posição do botão na janela: o menu sai logo acima dele.
    button.current?.measureInWindow((x, y, width) => setAnchor({ x, y, width }));
  }

  function close() {
    setAnchor(null);
    setMenuHeight(0);
  }

  function select(tab: NetworkTab) {
    close();
    router.navigate(tab.href);
  }

  const left = anchor
    ? Math.min(Math.max(anchor.x + anchor.width / 2 - MENU_WIDTH / 2, EDGE), screenWidth - MENU_WIDTH - EDGE)
    : 0;

  return (
    <>
      <Pressable
        ref={button}
        style={style}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel="Mais redes"
        accessibilityHint="Abre as redes que não têm aba própria"
        accessibilityState={{ expanded: anchor !== null }}
      >
        {children}
      </Pressable>

      <Modal
        visible={anchor !== null}
        transparent
        animationType="fade"
        // Cobre a janela inteira: as coordenadas do botão (medidas na janela) valem dentro do menu.
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Fechar menu" />
        {anchor ? (
          <View
            onLayout={(e) => setMenuHeight(e.nativeEvent.layout.height)}
            style={[
              styles.menu,
              {
                left,
                top: anchor.y - menuHeight - GAP,
                // Invisível até medir a própria altura: sem pulo de posição ao abrir.
                opacity: menuHeight ? 1 : 0,
                backgroundColor: t.card,
                borderColor: t.border,
              },
            ]}
            accessibilityRole="menu"
          >
            {networks.map((tab, i) => {
              const active = pathname === tab.href;
              const color = active ? t.accent : t.text;
              return (
                <Pressable
                  key={tab.network}
                  onPress={() => select(tab)}
                  style={({ pressed }) => [
                    styles.item,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
                    pressed && { backgroundColor: t.border },
                  ]}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons name={tab.icon} size={22} color={color} />
                  <Text style={[styles.itemLabel, { color }]}>{tab.title}</Text>
                  {active ? <Ionicons name="checkmark" size={18} color={t.accent} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  itemLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
});
