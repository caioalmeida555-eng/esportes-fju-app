// Service worker leve do Esportes FJU: guarda a casca do site para abrir
// rápido e funcionar como app na tela inicial. Dados vêm sempre da central.
/* Nome do cache muda a cada publicação (multidão 2026-12-31): ativar
   apaga o cache de nome antigo, então imagem guardada nunca atravessa
   uma versão. Ao publicar a v2.15, trocar este nome de novo. */
const CACHE = "esportes-fju-v215";
const CASCA = ["./", "index.html", "css/style.css", "js/config.js", "js/dados.js", "js/pdf-inscricoes.js", "js/jspdf.umd.min.js", "js/app.js", "js/v27.js", "css/v27.css",
  "manifest.webmanifest", "video.html", "icons/logo.png?v=2", "icons/icon-192.png?v=2", "icons/icon-512.png?v=2", "icons/escudos/esportes.jpg", "icons/escudos/cultura.jpg", "icons/escudos/midia.jpg", "icons/escudos/help.jpg", "icons/escudos/assistentes.jpg", "icons/escudos/uniforca.jpg", "icons/escudos/arcanjos.jpg", "icons/escudos/universitarios.jpg", "icons/escudos/atalaia.jpg"];
self.addEventListener("install", e => {
  /* Tolerante: arquivo faltando na casca não derruba a instalação
     inteira (addAll é tudo-ou-nada); guarda o que conseguir. */
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(CASCA.map(url => c.add(url).catch(() => {}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(chaves =>
    Promise.all(chaves.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", e => {
  if (e.data && e.data.tipo === "PULAR_ESPERA") self.skipWaiting();
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // central sempre ao vivo
  // HTML/JS/CSS/manifesto: rede primeiro SEM cache HTTP (no-store), para a
  // atualização aparecer na hora; o cache guardado serve só offline.
  // Cache NUNCA serve versão velha do site — só dado/imagem pode vir dele.
  const codigo = e.request.mode === "navigate" || /\.(?:html|js|css|webmanifest)$/.test(url.pathname);
  /* Imagem/ícone/escudo: cache primeiro (abre rápido, não gasta banda) e
     atualiza atrás — imagem trocada entra sozinha na visita seguinte, e
     o nome do cache por versão impede imagem velha atravessar publicação. */
  if (!codigo && /\.(?:png|jpg|jpeg|webp|svg|ico)$/.test(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(guardada => {
      const daRede = fetch(e.request).then(resp => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, copia));
        }
        return resp;
      }).catch(() => guardada
        || new Response("", { status: 504, statusText: "offline" }));
      return guardada || daRede;
    }));
    return;
  }
  const pedido = codigo ? new Request(e.request, { cache: "no-store" }) : e.request;
  e.respondWith(
    fetch(pedido).then(resp => {
      if (resp.ok) {
        const copia = resp.clone();
        caches.open(CACHE).then(c => c.put(e.request, copia));
      }
      return resp;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })
      .then(r => {
        if (r) return r;
        /* Fallback para a página inicial SÓ em navegação: imagem/
           script que falhou não recebe HTML no lugar. */
        if (e.request.mode === "navigate") return caches.match("index.html");
        return new Response("", { status: 504, statusText: "offline" });
      }))
  );
});

/* ---------- notificações (Web Push) ---------- */
self.addEventListener("push", e => {
  let dados = {};
  try { dados = e.data ? e.data.json() : {}; } catch (err) { dados = { corpo: e.data ? e.data.text() : "" }; }
  const titulo = dados.titulo || "Esportes FJU";
  e.waitUntil(self.registration.showNotification(titulo, {
    body: dados.corpo || "Tem recado novo do líder da sua região.",
    icon: "icons/icon-192.png?v=2",
    badge: "icons/icon-192.png?v=2",
    tag: "recado-fju",
    renotify: true,
    data: { url: urlMesmaOrigem(dados.url) }
  }));
});
/* Push só navega para a própria origem: URL de fora vira a inicial. */
function urlMesmaOrigem(bruta) {
  try {
    const u = new URL(bruta || "./", self.location.origin + "/");
    return u.origin === self.location.origin ? u.href : "./";
  } catch (err) { return "./"; }
}
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const destino = urlMesmaOrigem(e.notification.data && e.notification.data.url);
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(janelas => {
    for (const j of janelas) { if ("focus" in j) { j.navigate(destino).catch(() => {}); return j.focus(); } }
    return clients.openWindow(destino);
  }));
});
self.addEventListener("pushsubscriptionchange", e => {
  // O navegador trocou a assinatura: refaz com a mesma chave; o site salva
  // a nova na central na próxima abertura (precisa do login da pessoa).
  const chave = e.oldSubscription && e.oldSubscription.options
    ? e.oldSubscription.options.applicationServerKey : null;
  if (chave) e.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }).catch(() => {}));
});
