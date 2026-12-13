// Remetente gratuito das notificações do Esportes FJU (site + aplicativo).
// Roda no GitHub Actions (grátis em repositório público) em LOOP: confere a
// central a cada 60 segundos por ~55 minutos por execução — o relógio do
// GitHub (cron) atrasa demais para conferir de 10 em 10 minutos, então quem
// espera é este script, e o cron só acorda ele de hora em hora.
// Recado novo de uma região avisa: assinaturas Web Push do site
// (assinaturasPush) e tokens FCM do aplicativo (tokensApp), removendo
// assinatura/token vencidos. Segredos ficam nos Secrets do GitHub
// (FIREBASE_SERVICE_ACCOUNT e VAPID_PRIVATE_KEY) — nunca no site/app.
// Configurável por ambiente: INTERVALO_SEGUNDOS (60), DURACAO_MINUTOS (55).
// MODO_SECO=1 simula com dados falsos, sem segredos e sem enviar nada.

export function recadoNovo(ts, jaVisto, primeiraVez) {
  return !primeiraVez && ts > 0 && ts > (jaVisto || 0);
}

export function tituloRecado(nomeRegiao) {
  return nomeRegiao ? `Recado do líder — ${nomeRegiao}` : "Recado do líder — Esportes FJU";
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function conferirUmaVez({ db, webpush, messaging, estado, log }) {
  const regioes = await db.collection("regioes").get();
  let enviadasSite = 0, enviadasApp = 0, removidas = 0;
  for (const doc of regioes.docs) {
    const r = doc.data();
    const ts = r.mensagemTs || 0;
    const jaVisto = estado.vistos[doc.id] || 0;
    if (recadoNovo(ts, jaVisto, estado.primeiraVez) && r.mensagem) {
      try {
        // ---- site (Web Push) ----
        const assinaturas = await db.collection("assinaturasPush")
          .where("regiaoId", "==", doc.id).get();
        const payload = JSON.stringify({
          titulo: "Mensagem do líder — Esportes FJU",
          corpo: String(r.mensagem).slice(0, 180),
          url: "https://esportes-fju.web.app/"
        });
        for (const a of assinaturas.docs) {
          const dados = a.data();
          try {
            await webpush.sendNotification(
              { endpoint: dados.endpoint, keys: dados.chaves }, payload, { TTL: 86400 });
            enviadasSite++;
          } catch (e) {
            if (e.statusCode === 404 || e.statusCode === 410) { await a.ref.delete(); removidas++; }
            else log(`Falha ao enviar para uma assinatura do site: ${e.statusCode || e.message}`);
          }
        }
        // ---- aplicativo (FCM, só dados: o app mostra com a logo) ----
        const tokens = await db.collection("tokensApp")
          .where("regiaoId", "==", doc.id).get();
        const docsValidos = tokens.docs.filter((t) => t.data().token);
        for (let i = 0; i < docsValidos.length; i += 500) {
          const lote = docsValidos.slice(i, i + 500);
          const resposta = await messaging.sendEachForMulticast({
            tokens: lote.map((t) => t.data().token),
            data: {
              titulo: tituloRecado(r.nome),
              corpo: String(r.mensagem).slice(0, 1000),
              mensagemTs: String(ts),
              regiaoId: doc.id
            },
            android: { priority: "high", ttl: 86400000 }
          });
          enviadasApp += resposta.successCount;
          for (let j = 0; j < resposta.responses.length; j++) {
            const erro = resposta.responses[j].error;
            if (!erro) continue;
            const codigo = erro.code || "";
            if (codigo.includes("registration-token-not-registered")
                || codigo.includes("invalid-registration-token")
                || codigo.includes("invalid-argument")) {
              await lote[j].ref.delete(); removidas++;
            } else {
              log(`Falha ao enviar para um aparelho do app: ${codigo || erro.message}`);
            }
          }
        }
        log(`Região ${doc.id}: recado novo, ${assinaturas.size} aparelho(s) do site, `
          + `${docsValidos.length} do aplicativo.`);
      } catch (e) {
        // não marca como visto: tenta de novo na próxima conferência
        log(`Região ${doc.id}: falha ao notificar (${e.message}); tenta de novo.`);
        continue;
      }
    }
    estado.vistos[doc.id] = Math.max(jaVisto, ts);
  }
  estado.primeiraVez = false;
  return { enviadasSite, enviadasApp, removidas };
}

async function principal() {
  const intervaloMs = Math.max(5, Number(process.env.INTERVALO_SEGUNDOS || 60)) * 1000;
  const duracaoMs = Math.max(1, Number(process.env.DURACAO_MINUTOS || 55)) * 60 * 1000;
  const fim = Date.now() + duracaoMs;

  if (process.env.MODO_SECO === "1") {
    // simulação sem segredos: dados falsos, nada é enviado de verdade
    const docs = (lista) => ({
      docs: lista.map((d) => ({ id: d.id, data: () => d, ref: { delete: async () => {} } })),
      size: lista.length
    });
    const db = { collection: (nome) => ({
      get: async () => docs(nome === "regioes"
        ? [{ id: "alhandra", nome: "Alhandra", mensagem: "Recado de teste", mensagemTs: 200 }]
        : []),
      where: () => ({ get: async () => docs(nome === "assinaturasPush"
        ? [{ id: "a1", endpoint: "https://exemplo.invalid/push", chaves: {} }]
        : [{ id: "t1", token: "token-falso" }]) })
    }) };
    const estado = { primeiraVez: false, vistos: { alhandra: 100 } };
    const r = await conferirUmaVez({
      db, estado, log: console.log,
      webpush: { sendNotification: async () => {} },
      messaging: { sendEachForMulticast: async () => ({
        successCount: 1, responses: [{}] }) }
    });
    const r2 = await conferirUmaVez({
      db, estado, log: console.log,
      webpush: { sendNotification: async () => { throw new Error("não era para enviar"); } },
      messaging: { sendEachForMulticast: async () => { throw new Error("não era para enviar"); } }
    });
    console.log(`Modo seco OK: 1ª conferência enviou site=${r.enviadasSite} app=${r.enviadasApp}; `
      + `2ª não repetiu (site=${r2.enviadasSite} app=${r2.enviadasApp}).`);
    return;
  }

  const admin = (await import("firebase-admin")).default;
  const webpush = (await import("web-push")).default;
  const contaServico = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
  const vapidPublica = process.env.VAPID_PUBLIC_KEY;
  const vapidPrivada = process.env.VAPID_PRIVATE_KEY;
  if (!contaServico.project_id || !vapidPublica || !vapidPrivada) {
    console.error("Faltam segredos: FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.");
    process.exit(1);
  }
  admin.initializeApp({ credential: admin.credential.cert(contaServico) });
  const db = admin.firestore();
  const messaging = admin.messaging();
  webpush.setVapidDetails("https://esportes-fju.web.app", vapidPublica, vapidPrivada);

  const estadoRef = db.doc("config/remetentePush");
  const estadoSnap = await estadoRef.get();
  const estado = {
    primeiraVez: !estadoSnap.exists,
    vistos: estadoSnap.exists ? (estadoSnap.data().regioes || {}) : {}
  };
  console.log(`Remetente em loop: conferindo a cada ${intervaloMs / 1000}s `
    + `por ${Math.round(duracaoMs / 60000)} min (site + aplicativo).`);

  let ciclo = 0;
  while (true) {
    ciclo++;
    try {
      const r = await conferirUmaVez({ db, webpush, messaging, estado, log: console.log });
      await estadoRef.set({ regioes: estado.vistos, ultimaConferencia: Date.now() });
      if (ciclo === 1 && estadoSnap.exists === false)
        console.log("Primeira conferência: recados atuais marcados como vistos (sem enviar nada antigo).");
      if (r.enviadasSite || r.enviadasApp || r.removidas)
        console.log(`Conferência ${ciclo}: enviadas site=${r.enviadasSite} `
          + `app=${r.enviadasApp}, vencidas removidas=${r.removidas}.`);
    } catch (e) {
      console.error(`Conferência ${ciclo} falhou (${e.message}); continua no loop.`);
    }
    const restante = fim - Date.now();
    if (restante <= 0) break;
    await dormir(Math.min(intervaloMs, restante));
  }
  console.log("Loop terminado; o próximo horário do cron acorda o remetente de novo.");
}

const executadoDireto = process.argv[1]
  && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (executadoDireto) {
  principal().catch((e) => { console.error(e); process.exit(1); });
}
