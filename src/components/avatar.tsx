import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme';

type Props = { uri: string | null | undefined; size: number };

/** Foto de perfil redonda; o ícone só aparece quando não há foto ou ela não carrega. */
export function Avatar({ uri, size }: Props) {
  const t = useTheme();
  // Guarda qual URI falhou: uma foto nova (renovada) tenta carregar de novo.
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = Boolean(uri) && failed !== uri;

  return (
    <View
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: t.border }]}
      accessibilityIgnoresInvertColors
    >
      {showPhoto ? (
        <Image
          source={{ uri: uri! }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          onError={() => setFailed(uri!)}
        />
      ) : (
        <Ionicons name="person" size={Math.round(size * 0.46)} color={t.muted} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
