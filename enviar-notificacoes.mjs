// Remetente gratuito das notificações do Esportes FJU (site + aplicativo).
// Roda no GitHub Actions (grátis em repositório público) em LOOP: confere a
// central a cada 60 segundos por ~55 minutos por execução — o relógio do
// GitHub (cron) atrasa demais para conferir de 10 em 10 minutos, então quem
// espera é este script, e o cron só acorda ele de hora em hora.
// Recado novo de uma região avisa: assinaturas Web Push do site
// (assinaturasPush) e tokens FCM do aplicativo (tokensApp), removendo
// assinatura/token vencidos. São DOIS recados por região (v1.8): o do líder
// (mensagem/mensagemTs) e o do ADM (mensagemAdm/mensagemAdmNome/
// mensagemAdmTs, identificado como "ADM • nome"), cada um com a sua marca
// de "já visto" em config/remetentePush (regioes e regioesAdm) — estado
// antigo, só com regioes, continua valendo: na primeira conferência com o
// código novo o recado do ADM que já existir é marcado como visto, sem
// mandar recado antigo. Segredos ficam nos Secrets do GitHub
// (FIREBASE_SERVICE_ACCOUNT e VAPID_PRIVATE_KEY) — nunca no site/app.
// Configurável por ambiente: INTERVALO_SEGUNDOS (60), DURACAO_MINUTOS (55).
// MODO_SECO=1 simula com dados falsos, sem segredos e sem enviar nada.

export function recadoNovo(ts, jaVisto, primeiraVez) {
  return !primeiraVez && ts > 0 && ts > (jaVisto || 0);
}

export function tituloRecado(nomeRegiao) {
  return nomeRegiao ? `Recado do líder — ${nomeRegiao}` : "Recado do líder — Esportes FJU";
}

export function tituloRecadoAdm(nomeRegiao, nomeAdm) {
  const quem = nomeAdm ? `ADM • ${String(nomeAdm).trim().slice(0, 120)}` : "ADM";
  return nomeRegiao ? `Recado do ${quem} — ${nomeRegiao}` : `Recado do ${quem} — Esportes FJU`;
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Envia UM recado (do líder ou do ADM) para o site e para o aplicativo.
// Falha de uma assinatura/token isolado só registra (e remove se vencido);
// falha geral (ler assinaturas/tokens, FCM) sobe como exceção para quem
// chama NÃO marcar o recado como visto e tentar de novo depois.
async function enviarRecado({ db, webpush, messaging, regiaoId, tipo,
                              tituloSite, tituloApp, texto, ts, log }) {
  let enviadasSite = 0, enviadasApp = 0, removidas = 0;
  // ---- site (Web Push) ----
  const assinaturas = await db.collection("assinaturasPush")
    .where("regiaoId", "==", regiaoId).get();
  const payload = JSON.stringify({
    titulo: tituloSite,
    corpo: String(texto).slice(0, 180),
    url: "https://esportes-fju.web.app/",
    tipo,
    mensagemTs: String(ts),
    ...(tipo === "adm" ? { mensagemAdmTs: String(ts) } : {})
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
    .where("regiaoId", "==", regiaoId).get();
  const docsValidos = tokens.docs.filter((t) => t.data().token);
  for (let i = 0; i < docsValidos.length; i += 500) {
    const lote = docsValidos.slice(i, i + 500);
    const resposta = await messaging.sendEachForMulticast({
      tokens: lote.map((t) => t.data().token),
      data: {
        titulo: tituloApp,
        corpo: String(texto).slice(0, 1000),
        // mensagemTs vai nos dois (compatível com app antigo, que só
        // conhece esse carimbo); tipo/mensagemAdmTs identificam o do ADM.
        mensagemTs: String(ts),
        ...(tipo === "adm" ? { mensagemAdmTs: String(ts) } : {}),
        tipo,
        regiaoId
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
  return { enviadasSite, enviadasApp, removidas,
           aparelhosSite: assinaturas.size, aparelhosApp: docsValidos.length };
}

async function conferirUmaVez({ db, webpush, messaging, estado, log }) {
  estado.vistos = estado.vistos || {};
  estado.vistosAdm = estado.vistosAdm || {};
  const regioes = await db.collection("regioes").get();
  let enviadasSite = 0, enviadasApp = 0, removidas = 0;
  for (const doc of regioes.docs) {
    const r = doc.data();
    const nomeAdm = String(r.mensagemAdmNome || "").trim().slice(0, 120);
    // Dois canais independentes: marca, carimbo e falha de um não mexem
    // no outro (líder pode enviar e ADM falhar, e vice-versa).
    const canais = [
      {
        tipo: "lider",
        rotulo: "do líder",
        ts: Number(r.mensagemTs) || 0,
        texto: r.mensagem,
        marcas: estado.vistos,
        primeiraVez: estado.primeiraVez,
        tituloSite: "Mensagem do líder — Esportes FJU",
        tituloApp: tituloRecado(r.nome)
      },
      {
        tipo: "adm",
        rotulo: nomeAdm ? `do ADM • ${nomeAdm}` : "do ADM",
        ts: Number(r.mensagemAdmTs) || 0,
        texto: r.mensagemAdm,
        marcas: estado.vistosAdm,
        // Estado antigo (sem regioesAdm): primeira conferência só marca
        // o recado do ADM já existente como visto, sem enviar o antigo.
        primeiraVez: estado.primeiraVez || estado.primeiraVezAdm,
        tituloSite: nomeAdm
          ? `Mensagem do ADM • ${nomeAdm} — Esportes FJU`
          : "Mensagem do ADM — Esportes FJU",
        tituloApp: tituloRecadoAdm(r.nome, nomeAdm)
      }
    ];
    for (const canal of canais) {
      const jaVisto = canal.marcas[doc.id] || 0;
      if (recadoNovo(canal.ts, jaVisto, canal.primeiraVez) && canal.texto) {
        try {
          const envio = await enviarRecado({
            db, webpush, messaging, log,
            regiaoId: doc.id, tipo: canal.tipo,
            tituloSite: canal.tituloSite, tituloApp: canal.tituloApp,
            texto: canal.texto, ts: canal.ts
          });
          enviadasSite += envio.enviadasSite;
          enviadasApp += envio.enviadasApp;
          removidas += envio.removidas;
          log(`Região ${doc.id}: recado novo ${canal.rotulo}, `
            + `${envio.aparelhosSite} aparelho(s) do site, `
            + `${envio.aparelhosApp} do aplicativo.`);
        } catch (e) {
          // não marca como visto: tenta de novo na próxima conferência
          log(`Região ${doc.id}: falha ao notificar recado ${canal.rotulo} `
            + `(${e.message}); tenta de novo.`);
          continue;
        }
      }
      canal.marcas[doc.id] = Math.max(jaVisto, canal.ts);
    }
  }
  estado.primeiraVez = false;
  estado.primeiraVezAdm = false;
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
        ? [{ id: "alhandra", nome: "Alhandra",
             mensagem: "Recado de teste", mensagemTs: 200,
             mensagemAdm: "Recado de teste do ADM",
             mensagemAdmNome: "Fulano", mensagemAdmTs: 300 }]
        : []),
      where: () => ({ get: async () => docs(nome === "assinaturasPush"
        ? [{ id: "a1", endpoint: "https://exemplo.invalid/push", chaves: {} }]
        : [{ id: "t1", token: "token-falso" }]) })
    }) };
    const naoEnviar = {
      webpush: { sendNotification: async () => { throw new Error("não era para enviar"); } },
      messaging: { sendEachForMulticast: async () => { throw new Error("não era para enviar"); } }
    };
    const conferir = (estado, servicos) =>
      conferirUmaVez({ db, estado, log: console.log, ...servicos });
    const exigir = (condicao, mensagem) => {
      if (!condicao) throw new Error(`Modo seco FALHOU: ${mensagem}`);
    };

    // 1) primeira vez (sem estado salvo): não manda recado antigo de
    //    nenhum dos dois, só marca os dois carimbos como vistos.
    const estadoNovo = { primeiraVez: true, vistos: {}, vistosAdm: {} };
    const r0 = await conferir(estadoNovo, naoEnviar);
    exigir(r0.enviadasSite === 0 && r0.enviadasApp === 0,
      "primeira vez enviou recado antigo");
    exigir(estadoNovo.vistos.alhandra === 200 && estadoNovo.vistosAdm.alhandra === 300,
      "primeira vez não marcou os dois carimbos");

    // 2) estado antigo (só marcas do líder, sem regioesAdm): recado do
    //    ADM já existente não é enviado na primeira conferência do
    //    código novo; fica marcado para os próximos valerem.
    const estadoAntigo = { primeiraVez: false, primeiraVezAdm: true,
                           vistos: { alhandra: 200 }, vistosAdm: {} };
    const rAntigo = await conferir(estadoAntigo, naoEnviar);
    exigir(rAntigo.enviadasSite === 0 && rAntigo.enviadasApp === 0,
      "estado antigo enviou recado do ADM já existente");
    exigir(estadoAntigo.vistosAdm.alhandra === 300,
      "estado antigo não marcou o carimbo do ADM");

    // 3) recado novo dos dois: envia os dois, o do ADM identificado
    //    como "ADM • Fulano" no site e no aplicativo.
    const payloadsSite = [], payloadsApp = [];
    const servicos = {
      webpush: { sendNotification: async (assinatura, payload) => {
        payloadsSite.push(JSON.parse(payload)); } },
      messaging: { sendEachForMulticast: async (mensagem) => {
        payloadsApp.push(mensagem.data);
        return { successCount: 1, responses: [{}] }; } }
    };
    const estado = { primeiraVez: false,
                     vistos: { alhandra: 100 }, vistosAdm: { alhandra: 150 } };
    const r = await conferir(estado, servicos);
    exigir(r.enviadasSite === 2 && r.enviadasApp === 2,
      `esperava 2 envios de cada, veio site=${r.enviadasSite} app=${r.enviadasApp}`);
    exigir(payloadsSite.some((p) => p.titulo.includes("ADM • Fulano"))
        && payloadsApp.some((p) => p.titulo.includes("ADM • Fulano")
                                && p.tipo === "adm" && p.mensagemAdmTs === "300"),
      "recado do ADM não foi identificado como ADM • Fulano");
    exigir(estado.vistos.alhandra === 200 && estado.vistosAdm.alhandra === 300,
      "marcas dos dois canais não avançaram separadas");

    // 4) conferência seguinte não repete nenhum dos dois.
    const r2 = await conferir(estado, naoEnviar);
    exigir(r2.enviadasSite === 0 && r2.enviadasApp === 0,
      "segunda conferência repetiu recado");

    // 5) falha geral não marca como visto (nenhum dos dois canais):
    //    tenta de novo na próxima conferência.
    const estadoFalha = { primeiraVez: false,
                          vistos: { alhandra: 100 }, vistosAdm: { alhandra: 150 } };
    await conferir(estadoFalha, {
      webpush: { sendNotification: async () => {} },
      messaging: { sendEachForMulticast: async () => {
        throw new Error("falha simulada do FCM"); } }
    });
    exigir(estadoFalha.vistos.alhandra === 100
        && estadoFalha.vistosAdm.alhandra === 150,
      "falha marcou recado como visto");

    console.log(`Modo seco OK: primeira vez e estado antigo sem enviar antigo; `
      + `recados novos do líder e do ADM enviados (site=${r.enviadasSite} `
      + `app=${r.enviadasApp}); 2ª conferência não repetiu; `
      + `falha não marcou como visto.`);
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
  const dadosEstado = estadoSnap.exists ? estadoSnap.data() : {};
  const estado = {
    primeiraVez: !estadoSnap.exists,
    // estado salvo antes da v1.8 não tem regioesAdm: a primeira
    // conferência só marca o recado do ADM atual, sem enviar o antigo.
    primeiraVezAdm: estadoSnap.exists && dadosEstado.regioesAdm === undefined,
    vistos: dadosEstado.regioes || {},
    vistosAdm: dadosEstado.regioesAdm || {}
  };
  const primeiraVezAdmInicial = estado.primeiraVezAdm;
  console.log(`Remetente em loop: conferindo a cada ${intervaloMs / 1000}s `
    + `por ${Math.round(duracaoMs / 60000)} min (site + aplicativo).`);

  let ciclo = 0;
  while (true) {
    ciclo++;
    try {
      const r = await conferirUmaVez({ db, webpush, messaging, estado, log: console.log });
      await estadoRef.set({ regioes: estado.vistos, regioesAdm: estado.vistosAdm,
                            ultimaConferencia: Date.now() });
      if (ciclo === 1 && estadoSnap.exists === false)
        console.log("Primeira conferência: recados atuais marcados como vistos (sem enviar nada antigo).");
      if (ciclo === 1 && primeiraVezAdmInicial)
        console.log("Primeira conferência com recado do ADM: recado atual do ADM marcado como visto (sem enviar nada antigo).");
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
