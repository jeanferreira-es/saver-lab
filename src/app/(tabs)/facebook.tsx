import { SiteBrowser, type Site } from '@/components/site-browser';
import { extractFacebookUrl, FACEBOOK_HOME, FACEBOOK_OBSERVER_SCRIPT, facebookId, facebookLink } from '@/lib/facebook-web';
import { cachedFacebookPost, rememberFacebookPost } from '@/lib/post-cache';

const FACEBOOK: Site = {
  home: FACEBOOK_HOME,
  observerScript: FACEBOOK_OBSERVER_SCRIPT,
  idleLabel: 'Baixar esta mídia',
  noMedia: 'Não encontrei vídeo ou foto neste link. Ele pode exigir login, ser privado ou ter sido removido.',
  extractUrl: extractFacebookUrl,
  code: facebookId,
  cachedPost: cachedFacebookPost,
  rememberPost: (post) => {
    // Aparece no log do Metro/logcat: mostra no teste se o site entregou os dados (e de que tipo).
    console.log('[facebook] mídia capturada', post.story ? 'story' : 'post', post.code, post.items.length, 'item(ns)');
    rememberFacebookPost(post);
  },
  // Post ou link compartilhado sem o id do vídeo: o primeiro vídeo que a página abrir é o dele.
  adoptPost: (post) => (!post.story && post.items[0]?.video ? facebookLink(post) : null),
  // Login dentro da aba: o Facebook recusa WebViews identificadas como tal e abre etapas em pop-up.
  browserUserAgent: true,
  singleWindow: true,
  // "Abrir no app" do site: o esquema `fb://` já é barrado; estes são os caminhos por https.
  blockedUrl: /^https:\/\/(apps\.apple\.com|play\.google\.com|[\w-]+\.onelink\.me)/i,
};

export default function FacebookScreen() {
  return <SiteBrowser site={FACEBOOK} />;
}
