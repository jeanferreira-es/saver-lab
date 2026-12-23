import { observerScript, type CapturedPost } from './instagram-web';

export const FACEBOOK_HOME = 'https://www.facebook.com/';

const HOST = String.raw`https://(?:(?:www|m|web|mbasic|touch)\.)?facebook\.com`;

/**
 * Links aceitos, do mais específico ao mais genérico:
 * - vídeos e reels: `/reel/<id>`, `/<página>/videos/[<título>/]<id>`, `/watch/?v=<id>`, `/video.php?v=<id>`;
 * - fotos: `/photo/?fbid=<id>`, `/photo.php?fbid=<id>`, `/<página>/photos/<álbum>/<id>`;
 * - stories: `/stories/<conjunto>/<story>` (um story) ou `/stories/<conjunto>` (todos do conjunto);
 * - links que só revelam a mídia ao abrir: `fb.watch/<código>`, `/share/(v|r|p)/<código>`,
 *   posts (`/<página>/posts/<id>`), `permalink.php` e `story.php`.
 */
const FACEBOOK_URL = new RegExp(
  String.raw`https://fb\.watch/[\w-]+/?|` +
    HOST +
    String.raw`/(?:stories/\d+(?:/[\w%=-]+)?|reel/\d+|[\w.-]+/videos/(?:[^\s/?#]+/)?\d+|watch/?\?\S*?\bv=\d+|video\.php\?\S*?\bv=\d+|` +
    String.raw`photo(?:\.php)?/?\?\S*?\bfbid=\d+|[\w.-]+/photos/[^\s/?#]+/\d+|share/(?:v|r|p)/[\w-]+|[\w.-]+/posts/[\w-]+|` +
    String.raw`(?:permalink|story)\.php\?\S*?\bstory_fbid=\S+)`,
  'i',
);

// Id da mídia (vídeo, reel ou foto) dentro do link; os mesmos padrões rodam na página (script abaixo).
const MEDIA_ID = [
  /\/reel\/(\d+)/i,
  /\/videos\/(?:[^\s/?#]+\/)?(\d+)/i,
  /\/(?:watch\/?|video\.php)\?\S*?\bv=(\d+)/i,
  /\/photo(?:\.php)?\/?\?\S*?\bfbid=(\d+)/i,
  /\/photos\/[^\s/?#]+\/(\d+)/i,
];

/** Primeiro link de vídeo, reel, foto ou post do Facebook no texto, sem o texto em volta. */
export function extractFacebookUrl(text: string | null | undefined): string | null {
  const link = text?.match(FACEBOOK_URL)?.[0];
  return link ? link.replace(/[).,;!]+$/, '') : null;
}

// Story: `/stories/<conjunto>/<story>`. O id do story é um código (base64) que também aparece nos dados.
const STORY_URL = /\/stories\/(\d+)(?:\/([\w%=-]{8,}))?/i;

/** Código de story como vem nos dados: sem o "=" de preenchimento, que o link às vezes traz codificado. */
export function storyCode(card: string) {
  let decoded = card;
  try {
    decoded = decodeURIComponent(card);
  } catch {}
  return decoded.replace(/=+$/, '');
}

/** O código de um post capturado é de story (um story ou o conjunto `bucket-<id>`), não de vídeo/foto. */
export function isFacebookStoryCode(code: string) {
  return code.startsWith('bucket-') || !/^\d+$/.test(code);
}

/**
 * Id da mídia no link: o do vídeo/foto, o código do story ou `bucket-<id>` para o conjunto de stories.
 * Null em link curto ou de post, que só revelam a mídia ao abrir.
 */
export function facebookId(text: string | null | undefined): string | null {
  const link = extractFacebookUrl(text);
  if (!link) return null;
  const story = link.match(STORY_URL);
  if (story) return story[2] ? storyCode(story[2]) : `bucket-${story[1]}`;
  for (const pattern of MEDIA_ID) {
    const id = link.match(pattern)?.[1];
    if (id) return id;
  }
  return null;
}

/** Link padrão de uma mídia capturada: abre o vídeo (ou a foto) pelo id; stories ficam com o link pedido. */
export function facebookLink(post: CapturedPost, requested?: string | null) {
  if (isFacebookStoryCode(post.code)) return requested ?? FACEBOOK_HOME;
  return post.items[0]?.video ? `${FACEBOOK_HOME}watch/?v=${post.code}` : `${FACEBOOK_HOME}photo/?fbid=${post.code}`;
}

/**
 * O Facebook não tem um link por post na página que dê para achar com segurança (o HTML é ofuscado):
 * em vez do post na tela, a página lê a mídia aberta pela URL. Quando os dados da rede não trazem o
 * arquivo, usa o próprio <video> (o site móvel toca um MP4 direto) ou a maior foto da página.
 */
const FACEBOOK_VISIBLE_LINK = `
  var MEDIA_ID = [${MEDIA_ID.map(String).join(', ')}];
  var STORY_URL = ${String(STORY_URL)};
  function storyCode(card) {
    try { card = decodeURIComponent(card); } catch (e) {}
    return card.replace(/=+$/, '');
  }
  function mediaId() {
    var story = location.href.match(STORY_URL);
    if (story) return story[2] ? storyCode(story[2]) : 'bucket-' + story[1];
    for (var i = 0; i < MEDIA_ID.length; i++) {
      var m = location.href.match(MEDIA_ID[i]);
      if (m) return m[1];
    }
    return null;
  }
  function largest(nodes, ok) {
    var best = null;
    var bestArea = 0;
    for (var i = 0; i < nodes.length; i++) {
      if (!ok(nodes[i])) continue;
      var r = nodes[i].getBoundingClientRect();
      var area = r.width * r.height;
      if (area > bestArea) { bestArea = area; best = nodes[i]; }
    }
    return best;
  }
  function domCapture() {
    var id = mediaId();
    // Os dados da rede já trouxeram esta mídia: são melhores (HD, legenda, autor).
    if (!id || postsSent[id]) return;
    var story = /\\/stories\\//.test(location.href);
    var video = largest(document.querySelectorAll('video'), function (v) { return /^https:/.test(v.currentSrc || v.src); });
    if (video) {
      postsSent[id] = 'dom';
      send('post', {
        code: id,
        story: story,
        caption: story ? '' : String(document.title || '').slice(0, 300),
        items: [{
          pk: id,
          video: video.currentSrc || video.src,
          image: /^https:/.test(video.poster) ? video.poster : undefined,
          duration: isFinite(video.duration) && video.duration > 0 ? video.duration : undefined,
          width: video.videoWidth || undefined,
          height: video.videoHeight || undefined
        }]
      });
      return;
    }
    if (!story && !/fbid=|\\/photos\\//.test(location.href)) return;
    var img = largest(document.images, function (i) { return /fbcdn/.test(i.currentSrc || i.src) && i.naturalWidth >= 300; });
    if (img) {
      postsSent[id] = 'dom';
      send('post', {
        code: id,
        story: story,
        caption: story ? '' : String(document.title || '').slice(0, 300),
        items: [{ pk: id, image: img.currentSrc || img.src, width: img.naturalWidth, height: img.naturalHeight }]
      });
    }
  }
  function visibleLink() {
    try { domCapture(); } catch (e) {}
    return null;
  }
`;

/**
 * Vídeos nas respostas do site: `{ id, browser_native_hd_url, browser_native_sd_url }` (às vezes dentro
 * de `videoDeliveryLegacyFields`), ou os nomes antigos `playable_url_quality_hd`/`playable_url` e
 * `hd_src`/`sd_src`. São MP4 com áudio; vale o HD quando houver. Fotos: `{ __typename: "Photo", image }`.
 * Stories vêm no viewer como conjuntos (`unified_stories`) de cards com a mídia em `attachments`.
 */
const FACEBOOK_CAPTURE = `
  function fbVideoUrl(o) {
    if (!o || typeof o !== 'object') return null;
    var url = o.browser_native_hd_url || o.playable_url_quality_hd || o.hd_src ||
      o.browser_native_sd_url || o.playable_url || o.sd_src;
    return typeof url === 'string' && /^https:/.test(url) ? url : null;
  }
  function fbText(o) {
    return (o && typeof o === 'object' && typeof o.text === 'string') ? o.text : typeof o === 'string' ? o : '';
  }
  /** Item baixável de um objeto de vídeo ou foto; \`anyImage\`: aceita imagem sem __typename (stories). */
  function fbMedia(m, anyImage) {
    if (!m || typeof m !== 'object') return null;
    var id = m.id != null ? String(m.id) : undefined;
    var url = fbVideoUrl(m) || fbVideoUrl(m.videoDeliveryLegacyFields) || fbVideoUrl(m.video_delivery_legacy_fields);
    if (url) {
      var thumb = (m.preferred_thumbnail && m.preferred_thumbnail.image && m.preferred_thumbnail.image.uri) ||
        (m.thumbnailImage && m.thumbnailImage.uri) || (m.previewImage && m.previewImage.uri) || (m.image && m.image.uri);
      var seconds = m.length_in_second || (m.playable_duration_in_ms ? m.playable_duration_in_ms / 1000 : undefined);
      return { pk: id || url, video: url, image: thumb, duration: seconds, width: m.width || m.original_width, height: m.height || m.original_height };
    }
    if (m.__typename !== 'Photo' && !anyImage) return null;
    var image = m.photo_image || m.image || m.viewer_image || m.previewImage;
    if (image && typeof image.uri === 'string' && /^https:/.test(image.uri)) {
      return { pk: id || image.uri, image: image.uri, width: image.width, height: image.height };
    }
    return null;
  }
  function fbSend(id, items, v, story) {
    var signature = items.length + ':' + (items[0].video || items[0].image);
    if (postsSent[id] === signature) return;
    postsSent[id] = signature;
    var owner = v.owner || v.creator || v.video_owner || v.story_bucket_owner || {};
    send('post', {
      code: id,
      story: story || undefined,
      fullName: typeof owner.name === 'string' ? owner.name : undefined,
      caption: story ? '' : (fbText(v.message) || fbText(v.title) || fbText(v.description) || fbText(v.savable_description)).slice(0, 300),
      items: items
    });
  }
  function fbStoryCode(id) {
    return String(id).replace(/=+$/, '');
  }
  /**
   * Story: \`{ id: "<código base64>", attachments: [{ media: <vídeo ou foto> }] }\` — o mesmo código do
   * link \`/stories/<conjunto>/<código>\`. O item leva o código como id: baixar o story sozinho ou dentro
   * do conjunto dá o mesmo arquivo nos downloads.
   */
  function fbStoryCard(node) {
    if (!node || typeof node !== 'object' || typeof node.id !== 'string' || /^[0-9]+$/.test(node.id)) return null;
    if (!Array.isArray(node.attachments)) return null;
    for (var i = 0; i < node.attachments.length; i++) {
      var a = node.attachments[i];
      var item = fbMedia(a && (a.media || a.target), true);
      if (item) { item.pk = fbStoryCode(node.id); return item; }
    }
    return null;
  }
  function captureSite(v) {
    // Conjunto de stories de um perfil/página: \`{ id, owner, unified_stories: { edges: [{ node }] } }\`.
    var edges = v.unified_stories && v.unified_stories.edges;
    if (Array.isArray(edges) && v.id != null) {
      var cards = [];
      for (var e = 0; e < edges.length; e++) {
        var card = fbStoryCard(edges[e] && edges[e].node);
        if (card) {
          cards.push(card);
          fbSend(card.pk, [card], v, true);
        }
      }
      if (cards.length) {
        fbSend('bucket-' + v.id, cards, v, true);
        // O link do conjunto às vezes usa o id do dono em vez do id do conjunto.
        if (v.owner && v.owner.id != null && String(v.owner.id) !== String(v.id)) fbSend('bucket-' + v.owner.id, cards, v, true);
      }
      return;
    }
    var single = fbStoryCard(v);
    if (single) { fbSend(single.pk, [single], v, true); return; }

    var id = v.videoId || v.video_id || v.id;
    if (id == null || !/^[0-9]+$/.test(String(id))) return;
    var item = fbMedia(v, false);
    if (item) { item.pk = String(id); fbSend(String(id), [item], v, false); }
  }
`;

export const FACEBOOK_OBSERVER_SCRIPT = observerScript(FACEBOOK_VISIBLE_LINK, {
  marker: ['browser_native_', 'playable_url', 'hd_src', 'sd_src', '"Photo"', 'unified_stories', '"attachments"'],
  capture: FACEBOOK_CAPTURE,
  maxDepth: 150,
});
