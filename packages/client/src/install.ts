// Putting the game on the home screen: the browser's own offer when it makes one (Chrome, Edge, Samsung),
// and the way through the menus when it does not (Safari and Chrome on the iPhone).

/** Chrome's offer to install, kept until the player asks for it. */
interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallOffer | null = null;
let installed = false;
let panel: HTMLElement | null = null;

/** Called once when the page loads. */
export function setupInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    // The browser's own banner would cover the game; the button in the settings screen does the same.
    event.preventDefault();
    offer = event as InstallOffer;
    if (panel) renderInstallPanel(panel);
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    installed = true;
    if (panel) renderInstallPanel(panel);
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function standalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** How to get there by hand, in the words of each browser. */
function byHand(): string {
  const ua = navigator.userAgent;
  const end = ' Depois abra o jogo pelo ícone do Aurinor.';
  if (/iPhone|iPad|iPod/.test(ua)) {
    if (/CriOS/.test(ua)) return 'No Chrome do iPhone: toque em Compartilhar (o quadrado com a seta, no canto da barra de endereço), role a lista e escolha "Adicionar à Tela de Início".' + end;
    if (/FxiOS|EdgiOS|OPiOS/.test(ua)) return 'Toque em Compartilhar no menu do navegador e escolha "Adicionar à Tela de Início". Se a opção não aparecer, abra o jogo no Safari ou no Chrome.' + end;
    return 'No Safari: toque em Compartilhar (o quadrado com a seta) e escolha "Adicionar à Tela de Início".' + end;
  }
  if (/Android/.test(ua)) return 'No Chrome: toque nos três pontinhos, no alto da tela, e escolha "Adicionar à tela inicial" ou "Instalar app".' + end;
  return 'No Chrome do computador: clique no ícone de instalar, no fim da barra de endereço, ou abra o menu dos três pontinhos e escolha "Transmitir, salvar e compartilhar" e depois "Instalar página como app".' + end;
}

/** The part of the settings screen about the home screen. */
export function renderInstallPanel(host: HTMLElement): void {
  panel = host;
  const heading = document.createElement('h3');
  heading.textContent = 'Instalar na tela inicial';
  const text = document.createElement('p');
  text.className = 'dim';
  if (standalone()) {
    text.textContent = 'O jogo já está aberto pelo ícone, em tela cheia.';
    return host.replaceChildren(heading, text);
  }
  if (installed) {
    text.textContent = 'Instalado. Feche esta aba e abra o jogo pelo ícone do Aurinor.';
    return host.replaceChildren(heading, text);
  }
  const lead = 'Com o jogo instalado, ele abre em tela cheia, sem as barras do navegador. ';
  if (!offer) {
    text.textContent = lead + byHand();
    return host.replaceChildren(heading, text);
  }
  text.textContent = lead + 'Depois abra o jogo pelo ícone do Aurinor.';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'primary install';
  button.textContent = 'Instalar o jogo';
  button.addEventListener('click', () => {
    const asked = offer;
    if (!asked) return;
    // An offer is good for one question only.
    offer = null;
    void asked
      .prompt()
      .then(() => asked.userChoice)
      .catch(() => undefined)
      .then(() => renderInstallPanel(host));
  });
  host.replaceChildren(heading, text, button);
}
