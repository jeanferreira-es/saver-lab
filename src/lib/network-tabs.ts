import type Ionicons from '@expo/vector-icons/Ionicons';

import type { SocialNetwork } from './settings';

export type NetworkTab = {
  network: SocialNetwork;
  /** Nome do arquivo da rota em `src/app/(tabs)/`. */
  route: 'browser' | 'threads' | 'tiktok' | 'twitter' | 'facebook';
  href: '/browser' | '/threads' | '/tiktok' | '/twitter' | '/facebook';
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
};

/** Abas das redes sociais, na ordem da barra inferior. */
export const NETWORK_TABS: NetworkTab[] = [
  { network: 'instagram', route: 'browser', href: '/browser', title: 'Instagram', icon: 'logo-instagram' },
  { network: 'threads', route: 'threads', href: '/threads', title: 'Threads', icon: 'at' },
  { network: 'tiktok', route: 'tiktok', href: '/tiktok', title: 'TikTok', icon: 'logo-tiktok' },
  { network: 'twitter', route: 'twitter', href: '/twitter', title: 'X', icon: 'logo-x' },
  { network: 'facebook', route: 'facebook', href: '/facebook', title: 'Facebook', icon: 'logo-facebook' },
];
