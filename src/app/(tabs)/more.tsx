import { Redirect } from 'expo-router';

/**
 * Rota só para o botão "Mais" da barra inferior: o botão abre o menu das redes ocultas e nunca
 * navega para cá. Se alguém chegar por link, volta para a aba Baixar.
 */
export default function MoreScreen() {
  return <Redirect href="/" />;
}
