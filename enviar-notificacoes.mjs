// Remetente gratuito das notificações do Esportes FJU (site + aplicativo).
// Roda no GitHub Actions (grátis em repositório público) em LOOP: confere a
// FILA de recados (filaPush) a cada 60 segundos por ~55 minutos por
// execução — o relógio do GitHub (cron) atrasa demais para conferir de 10
// em 10 minutos, então quem espera é este script, e o cron só acorda ele
// de hora em hora. v2.11 econômico: sem item na fila, nenhuma região é
// lida e nenhum estado é gravado (antes lia TODAS as regiões a cada
// minuto e gravava estado mesmo sem recado).
// Recado novo de uma região avisa: assinaturas Web Push do site
// (assinaturasPush) e tokens FCM do aplicativo (tokensApp), removendo
// assinatura/token vencidos. São DOIS recados por região (v1.8): o do líder
// (mensagem/mensagemTs) e o do ADM (mensagemAdm/mensagemAdmNome/
// mensagemAdmTs, identificado como "ADM • nome"), cada um com a sua marca
// de "já visto" em config/remetentePush (regioes e regioesAdm, mesmo
// formato de antes). Item na fila só existe quando um recado é postado,
// então recado antigo nunca é enviado; as marcas só evitam reenvio do
// mesmo carimbo. Segredos ficam nos Secrets do GitHub
// (FIREBASE_SERVICE_ACCOUNT e VAPID_PRIVATE_KEY) — nunca no site/app.
// Configurável por ambiente: INTERVALO_SEGUNDOS (60), DURACAO_MINUTOS (55).
// MODO_SECO=1 simula com dados falsos, sem segredos e sem enviar nada.

export function recadoNovo(ts, jaVisto, primeiraVez) {
  return !primeiraVez && ts > 0 && ts > (jaVisto || 0);
}

export function tituloRecado(nomeRegiao) {
  return nomeRegiao ? `Recado do líder — ${nomeRegiao}` : "Recado do líder — Esportes FJU";
}

/* Melhoria 5: próximos da lista de espera a avisar quando abre vaga.
   Fila da modalidade/gênero em ordem de entrada (ts); quem já foi
   avisado há menos de 24h segura 1 vaga livre (não avisa de novo nem
   passa a vez); avisa no máximo o número de vagas livres. Entrada
   sem uid (manual/antiga) não recebe push — segura a vez do mesmo
   jeito, e o aviso dentro do app/site continua valendo p/ ela. */
export const AVISO_VAGA_COOLDOWN_MS = 24 * 3600e3;
export function normTexto(t) {
  return String(t || "").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
}
export function slugTexto(t) {
  return normTexto(t).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
export function proximosDaEspera(espera, modalidade, genero, vagasLivres, agora) {
  const fila = (Array.isArray(espera) ? espera : [])
    .filter(e => e && normTexto(e.modalidade) === normTexto(modalidade)
      && normTexto(e.genero || "masculino") === normTexto(genero || "masculino"))
    .slice()
    .sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));
  const avisar = [];
  let livres = Math.max(0, Math.floor(vagasLivres) || 0);
  for (const entrada of fila) {
    if (livres <= 0) break;
    const avisadoEm = Number(entrada.avisoVagaEm) || 0;
    if (avisadoEm && agora - avisadoEm < AVISO_VAGA_COOLDOWN_MS) {
      livres--; /* vaga segurada p/ quem já foi avisado */
      continue;
    }
    if (!entrada.uid) { livres--; continue; } /* sem conta: sem push */
    avisar.push(entrada);
    livres--;
  }
  return avisar;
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
                              tituloSite, tituloApp, texto, ts, log,
                              uidAlvo }) {
  let enviadasSite = 0, enviadasApp = 0, removidas = 0;
  // recado vai p/ a região inteira; aviso de vaga, só p/ a pessoa
  const campoDestino = uidAlvo ? "uid" : "regiaoId";
  const valorDestino = uidAlvo || regiaoId;
  // ---- site (Web Push) ----
  const assinaturas = await db.collection("assinaturasPush")
    .where(campoDestino, "==", valorDestino).get();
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
    .where(campoDestino, "==", valorDestino).get();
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

// v2.11 econômico: lê SÓ a fila (filaPush). Sem item na fila, nenhuma
// região é lida e nenhum estado é gravado — a conferência vazia custa
// 1 leitura (a consulta vazia), contra ler todas as regiões a cada
// minuto como antes. Com item, lê só a região indicada (1x por região,
// mesmo com recado do líder e do ADM juntos), envia, apaga os itens
// processados e só marca estado como mudado se algum carimbo avançou
// (quem grava o estado é o principal(), e só se estadoMudou).
// Item repetido da mesma região/tipo (postou duas vezes antes da
// conferência) é agrupado: envia 1x o recado atual e apaga todos.
// Recado já visto, removido (texto vazio) ou de região que não existe:
// apaga o item sem enviar. Falha geral de envio: item FICA na fila e o
// carimbo não avança — tenta de novo na próxima conferência.
export async function processarFila({ db, webpush, messaging, estado, log }) {
  estado.vistos = estado.vistos || {};
  estado.vistosAdm = estado.vistosAdm || {};
  const fila = await db.collection("filaPush")
    .orderBy("criadoEm", "asc").limit(100).get();
  let enviadasSite = 0, enviadasApp = 0, removidas = 0, filaApagada = 0;
  let estadoMudou = false;
  if (fila.docs.length === 0)
    return { enviadasSite, enviadasApp, removidas, filaLida: 0,
             filaApagada, estadoMudou };

  // agrupa por região+tipo; item inválido (sem região ou tipo errado)
  // é apagado para não travar a fila para sempre
  const grupos = new Map();
  const gruposVaga = new Map();
  for (const doc of fila.docs) {
    const item = doc.data() || {};
    const regiaoId = String(item.regiaoId || "").trim();
    if (item.tipo === "vaga") {
      const modalidade = String(item.modalidade || "").trim();
      const genero = item.genero === "feminino" ? "feminino" : "masculino";
      if (!regiaoId || !modalidade) {
        await doc.ref.delete(); filaApagada++;
        log(`Fila: aviso de vaga inválido apagado (regiaoId="${regiaoId}").`);
        continue;
      }
      const chaveVaga = `${regiaoId}|${slugTexto(modalidade)}|${genero}`;
      if (!gruposVaga.has(chaveVaga))
        gruposVaga.set(chaveVaga, { regiaoId, modalidade, genero, docs: [] });
      gruposVaga.get(chaveVaga).docs.push(doc);
      continue;
    }
    const tipo = item.tipo === "adm" ? "adm"
      : item.tipo === "lider" ? "lider" : "";
    if (!regiaoId || !tipo) {
      await doc.ref.delete(); filaApagada++;
      log(`Fila: item inválido apagado (regiaoId="${regiaoId}", tipo="${item.tipo}").`);
      continue;
    }
    const chave = `${regiaoId}|${tipo}`;
    if (!grupos.has(chave)) grupos.set(chave, { regiaoId, tipo, docs: [] });
    grupos.get(chave).docs.push(doc);
  }

  /* Melhoria 5: aviso de vaga p/ o próximo da lista de espera.
     Confere na central (lista da liderança + contador): sem vaga
     aberta, sem próximo com conta ou já avisado há <24h, apaga o
     pedido sem enviar — pedido forjado não vira spam. Avisando,
     marca avisoVagaEm na lista e grava v27/aviso_{uid} p/ o aviso
     dentro do app/site ao abrir. Ninguém é inscrito automaticamente:
     a pessoa confirma se inscrevendo. */
  for (const grupo of gruposVaga.values()) {
    const apagarGrupo = async () => {
      for (const doc of grupo.docs) { await doc.ref.delete(); filaApagada++; }
    };
    try {
      const snapLid = await db.doc(
        `regioes/${grupo.regiaoId}/v27/lideranca`).get();
      const lid = snapLid.exists ? snapLid.data() : null;
      let espera = [];
      try { espera = JSON.parse((lid && lid.json) || "{}").espera || []; }
      catch (e) { espera = []; }
      const chaveContador = slugTexto(grupo.modalidade) + "_" + grupo.genero;
      const snapCont = await db.doc(
        `regioes/${grupo.regiaoId}/contadores/${chaveContador}`).get();
      const contador = snapCont.exists ? snapCont.data() : null;
      const vagasLivres = contador
        ? (Number(contador.vagas) || 0) - (Number(contador.total) || 0) : 0;
      const agora = Date.now();
      const avisar = proximosDaEspera(espera, grupo.modalidade,
        grupo.genero, vagasLivres, agora);
      if (!avisar.length) {
        await apagarGrupo();
        log(`Fila: vaga ${grupo.modalidade}/${grupo.genero} em `
          + `${grupo.regiaoId} sem próximo p/ avisar `
          + `(vagas livres=${vagasLivres}); pedido apagado sem enviar.`);
        continue;
      }
      for (const entrada of avisar) {
        const envio = await enviarRecado({
          db, webpush, messaging, log,
          regiaoId: grupo.regiaoId, tipo: "vaga", uidAlvo: entrada.uid,
          tituloSite: "Abriu vaga na lista de espera — Esportes FJU",
          tituloApp: "Abriu vaga na lista de espera!",
          texto: "É a sua vez em " + grupo.modalidade
            + ": confirme se inscrevendo na modalidade (a vaga não"
            + " fica guardada sozinha).",
          ts: agora
        });
        enviadasSite += envio.enviadasSite;
        enviadasApp += envio.enviadasApp;
        removidas += envio.removidas;
        entrada.avisoVagaEm = agora;
        await db.doc(`regioes/${grupo.regiaoId}/v27/aviso_${entrada.uid}`)
          .set({ json: JSON.stringify({ modalidade: grupo.modalidade,
              genero: grupo.genero, avisoVagaEm: agora }),
            atualizadoEm: agora });
      }
      /* marca na lista da liderança (preserva o resto do documento) */
      const lidJson = JSON.parse((lid && lid.json) || "{}");
      lidJson.espera = espera;
      await db.doc(`regioes/${grupo.regiaoId}/v27/lideranca`)
        .set({ json: JSON.stringify(lidJson), atualizadoEm: agora });
      await apagarGrupo();
      log(`Fila: vaga ${grupo.modalidade}/${grupo.genero} em `
        + `${grupo.regiaoId}: ${avisar.length} pessoa(s) avisada(s) `
        + `da lista de espera.`);
    } catch (e) {
      log(`Fila: falha ao avisar vaga ${grupo.modalidade} em `
        + `${grupo.regiaoId} (${e.message}); item fica na fila.`);
    }
  }

  const regioesLidas = new Map(); // regiaoId -> dados ou null
  for (const grupo of grupos.values()) {
    if (!regioesLidas.has(grupo.regiaoId)) {
      const snap = await db.doc(`regioes/${grupo.regiaoId}`).get();
      regioesLidas.set(grupo.regiaoId, snap.exists ? snap.data() : null);
    }
    const r = regioesLidas.get(grupo.regiaoId);
    const apagarGrupo = async () => {
      for (const doc of grupo.docs) { await doc.ref.delete(); filaApagada++; }
    };
    if (!r) {
      await apagarGrupo();
      log(`Fila: região ${grupo.regiaoId} não existe; item(ns) apagado(s) sem enviar.`);
      continue;
    }
    const nomeAdm = String(r.mensagemAdmNome || "").trim().slice(0, 120);
    const canal = grupo.tipo === "adm"
      ? { rotulo: nomeAdm ? `do ADM • ${nomeAdm}` : "do ADM",
          ts: Number(r.mensagemAdmTs) || 0, texto: r.mensagemAdm,
          marcas: estado.vistosAdm,
          tituloSite: nomeAdm
            ? `Mensagem do ADM • ${nomeAdm} — Esportes FJU`
            : "Mensagem do ADM — Esportes FJU",
          tituloApp: tituloRecadoAdm(r.nome, nomeAdm) }
      : { rotulo: "do líder",
          ts: Number(r.mensagemTs) || 0, texto: r.mensagem,
          marcas: estado.vistos,
          tituloSite: "Mensagem do líder — Esportes FJU",
          tituloApp: tituloRecado(r.nome) };
    const jaVisto = canal.marcas[grupo.regiaoId] || 0;
    if (!canal.texto || !recadoNovo(canal.ts, jaVisto, false)) {
      // já enviado antes, ou recado removido antes da conferência
      if (canal.ts > jaVisto) {
        canal.marcas[grupo.regiaoId] = canal.ts;
        estadoMudou = true;
      }
      await apagarGrupo();
      continue;
    }
    try {
      const envio = await enviarRecado({
        db, webpush, messaging, log,
        regiaoId: grupo.regiaoId, tipo: grupo.tipo,
        tituloSite: canal.tituloSite, tituloApp: canal.tituloApp,
        texto: canal.texto, ts: canal.ts
      });
      enviadasSite += envio.enviadasSite;
      enviadasApp += envio.enviadasApp;
      removidas += envio.removidas;
      canal.marcas[grupo.regiaoId] = canal.ts;
      estadoMudou = true;
      await apagarGrupo();
      log(`Região ${grupo.regiaoId}: recado novo ${canal.rotulo}, `
        + `${envio.aparelhosSite} aparelho(s) do site, `
        + `${envio.aparelhosApp} do aplicativo.`);
    } catch (e) {
      // não marca como visto e não apaga a fila: tenta de novo depois
      log(`Região ${grupo.regiaoId}: falha ao notificar recado ${canal.rotulo} `
        + `(${e.message}); item fica na fila.`);
    }
  }
  return { enviadasSite, enviadasApp, removidas, filaLida: fila.docs.length,
           filaApagada, estadoMudou };
}

async function principal() {
  const intervaloMs = Math.max(5, Number(process.env.INTERVALO_SEGUNDOS || 60)) * 1000;
  const duracaoMs = Math.max(1, Number(process.env.DURACAO_MINUTOS || 55)) * 60 * 1000;
  const fim = Date.now() + duracaoMs;

  if (process.env.MODO_SECO === "1") {
    // simulação sem segredos: dados falsos, nada é enviado de verdade
    const exigir = (condicao, mensagem) => {
      if (!condicao) throw new Error(`Modo seco FALHOU: ${mensagem}`);
    };
    const naoEnviar = {
      webpush: { sendNotification: async () => { throw new Error("não era para enviar"); } },
      messaging: { sendEachForMulticast: async () => { throw new Error("não era para enviar"); } }
    };
    // Banco falso: fila com itens apagáveis, regiões contando leituras,
    // 1 assinatura do site e 1 token do app por região.
    const bancoFalso = (filaItens, regioes, docsExtras) => {
      const contagem = { leiturasRegiao: 0 };
      const extras = docsExtras || {};
      const filaDocs = filaItens.map((item, i) => ({
        id: `f${i}`, data: () => item, apagado: false,
        ref: { delete: async function () { this.dono.apagado = true; } }
      }));
      filaDocs.forEach((d) => { d.ref.dono = d; });
      const docs = (lista) => ({
        docs: lista.map((d) => ({ id: d.id, data: () => d,
                                  ref: { delete: async () => {} } })),
        size: lista.length
      });
      const db = {
        collection: (nome) => nome === "filaPush"
          ? { orderBy: () => ({ limit: () => ({
                get: async () => ({ docs: filaDocs.filter((d) => !d.apagado),
                                    size: filaDocs.filter((d) => !d.apagado).length })
              }) }) }
          : { where: () => ({ get: async () => docs(nome === "assinaturasPush"
                ? [{ id: "a1", endpoint: "https://exemplo.invalid/push", chaves: {} }]
                : [{ id: "t1", token: "token-falso" }]) }) },
        doc: (caminho) => ({
          get: async () => {
            if (caminho in extras)
              return { exists: !!extras[caminho],
                data: () => extras[caminho] };
            contagem.leiturasRegiao++;
            const dados = regioes[caminho.replace("regioes/", "")];
            return { exists: !!dados, data: () => dados };
          },
          set: async (dados) => { extras[caminho] = dados; }
        })
      };
      return { db, filaDocs, contagem };
    };
    const regiaoTeste = { alhandra: { nome: "Alhandra",
      mensagem: "Recado de teste", mensagemTs: 200,
      mensagemAdm: "Recado de teste do ADM",
      mensagemAdmNome: "Fulano", mensagemAdmTs: 300 } };
    const processar = (banco, estado, servicos) => processarFila(
      { db: banco.db, estado, log: console.log, ...servicos });

    // 1) fila vazia: zero leitura de região, zero envio, estado intacto.
    const b1 = bancoFalso([], regiaoTeste);
    const e1 = { vistos: { alhandra: 100 }, vistosAdm: {} };
    const r1 = await processar(b1, e1, naoEnviar);
    exigir(r1.filaLida === 0 && b1.contagem.leiturasRegiao === 0
        && r1.estadoMudou === false && e1.vistos.alhandra === 100,
      "fila vazia leu região ou mexeu no estado");

    // 2) fila com líder + ADM + repetido do líder: envia os dois 1x,
    //    lê a região 1x só, apaga os 3 itens, ADM identificado.
    const b2 = bancoFalso([
      { regiaoId: "alhandra", tipo: "lider", criadoEm: 1 },
      { regiaoId: "alhandra", tipo: "adm", criadoEm: 2 },
      { regiaoId: "alhandra", tipo: "lider", criadoEm: 3 }
    ], regiaoTeste);
    const payloadsSite = [], payloadsApp = [];
    const servicos = {
      webpush: { sendNotification: async (assinatura, payload) => {
        payloadsSite.push(JSON.parse(payload)); } },
      messaging: { sendEachForMulticast: async (mensagem) => {
        payloadsApp.push(mensagem.data);
        return { successCount: 1, responses: [{}] }; } }
    };
    const e2 = { vistos: { alhandra: 100 }, vistosAdm: { alhandra: 150 } };
    const r2 = await processar(b2, e2, servicos);
    exigir(r2.enviadasSite === 2 && r2.enviadasApp === 2,
      `esperava 2 envios de cada, veio site=${r2.enviadasSite} app=${r2.enviadasApp}`);
    exigir(b2.contagem.leiturasRegiao === 1,
      `região lida ${b2.contagem.leiturasRegiao}x, esperava 1x`);
    exigir(b2.filaDocs.every((d) => d.apagado) && r2.filaApagada === 3,
      "fila não foi apagada depois de processar");
    exigir(payloadsSite.some((p) => p.titulo.includes("ADM • Fulano"))
        && payloadsApp.some((p) => p.titulo.includes("ADM • Fulano")
                                && p.tipo === "adm" && p.mensagemAdmTs === "300"),
      "recado do ADM não foi identificado como ADM • Fulano");
    exigir(e2.vistos.alhandra === 200 && e2.vistosAdm.alhandra === 300
        && r2.estadoMudou === true,
      "marcas dos dois canais não avançaram separadas");

    // 3) conferência seguinte (fila já vazia) não repete nem lê região.
    const r3 = await processar(b2, e2, naoEnviar);
    exigir(r3.filaLida === 0 && b2.contagem.leiturasRegiao === 1
        && r3.estadoMudou === false,
      "segunda conferência repetiu ou leu região sem fila");

    // 4) item de recado já visto: apaga sem enviar, estado não muda.
    const b4 = bancoFalso(
      [{ regiaoId: "alhandra", tipo: "lider", criadoEm: 1 }], regiaoTeste);
    const e4 = { vistos: { alhandra: 200 }, vistosAdm: {} };
    const r4 = await processar(b4, e4, naoEnviar);
    exigir(b4.filaDocs.every((d) => d.apagado) && r4.estadoMudou === false,
      "item já visto não foi apagado sem mexer no estado");

    // 5) falha geral: item fica na fila e a marca não avança.
    const b5 = bancoFalso(
      [{ regiaoId: "alhandra", tipo: "lider", criadoEm: 1 }], regiaoTeste);
    const e5 = { vistos: { alhandra: 100 }, vistosAdm: {} };
    const r5 = await processar(b5, e5, {
      webpush: { sendNotification: async () => {} },
      messaging: { sendEachForMulticast: async () => {
        throw new Error("falha simulada do FCM"); } }
    });
    exigir(!b5.filaDocs[0].apagado && e5.vistos.alhandra === 100
        && r5.estadoMudou === false,
      "falha apagou a fila ou marcou como visto");

    // 6) região inexistente e item inválido: apaga sem enviar.
    const b6 = bancoFalso([
      { regiaoId: "sumiu", tipo: "lider", criadoEm: 1 },
      { regiaoId: "", tipo: "lider", criadoEm: 2 }
    ], regiaoTeste);
    const r6 = await processar(b6, { vistos: {}, vistosAdm: {} }, naoEnviar);
    exigir(b6.filaDocs.every((d) => d.apagado) && r6.estadoMudou === false,
      "item de região inexistente/inválido não foi apagado");

    // 7) melhoria 5: vaga aberta avisa só o próximo com conta, marca
    // avisoVagaEm + aviso_{uid}; sem vaga livre, apaga sem enviar.
    const agoraTeste = Date.now();
    const esperaTeste = [
      { id: "e1", nome: "Ana", uid: "uid-ana", modalidade: "Futsal",
        genero: "feminino", ts: agoraTeste - 3000 },
      { id: "e2", nome: "Bia", uid: "uid-bia", modalidade: "Futsal",
        genero: "feminino", ts: agoraTeste - 2000 },
      { id: "e3", nome: "Cris", modalidade: "Futsal",
        genero: "feminino", ts: agoraTeste - 1000 }
    ];
    const extras7 = {
      "regioes/alhandra/v27/lideranca": {
        json: JSON.stringify({ espera: esperaTeste }), atualizadoEm: 1 },
      "regioes/alhandra/contadores/futsal_feminino":
        { total: 11, vagas: 12, atualizadoEm: 1 }
    };
    const b7 = bancoFalso(
      [{ regiaoId: "alhandra", tipo: "vaga", modalidade: "Futsal",
         genero: "feminino", criadoEm: 1 }],
      regiaoTeste, extras7);
    const payloads7 = [];
    const servicos7 = {
      webpush: { sendNotification: async (a, payload) => {
        payloads7.push(JSON.parse(payload)); } },
      messaging: { sendEachForMulticast: async () => {
        return { successCount: 1, responses: [{}] }; } }
    };
    const r7 = await processar(b7, { vistos: {}, vistosAdm: {} }, servicos7);
    exigir(r7.enviadasSite === 1 && payloads7[0].tipo === "vaga"
        && payloads7[0].corpo.includes("Futsal"),
      "vaga não avisou só o próximo da espera");
    const esperaDepois = JSON.parse(
      extras7["regioes/alhandra/v27/lideranca"].json).espera;
    exigir(esperaDepois[0].avisoVagaEm > 0
        && !esperaDepois[1].avisoVagaEm
        && !!extras7["regioes/alhandra/v27/aviso_uid-ana"]
        && b7.filaDocs.every((d) => d.apagado),
      "vaga não marcou avisoVagaEm/aviso_{uid} ou não apagou a fila");
    // de novo com a mesma vaga: Ana já avisada segura a vaga, ninguém
    // mais é avisado (cooldown) e o pedido é apagado sem enviar
    const b7b = bancoFalso(
      [{ regiaoId: "alhandra", tipo: "vaga", modalidade: "Futsal",
         genero: "feminino", criadoEm: 2 }],
      regiaoTeste, extras7);
    const r7b = await processar(b7b, { vistos: {}, vistosAdm: {} }, naoEnviar);
    exigir(r7b.enviadasSite === 0 && b7b.filaDocs.every((d) => d.apagado),
      "vaga repetida avisou de novo dentro do cooldown");
    // sem vaga livre (contador cheio): apaga sem enviar
    extras7["regioes/alhandra/contadores/futsal_feminino"] =
      { total: 12, vagas: 12, atualizadoEm: 1 };
    const lidSemAviso = JSON.parse(
      extras7["regioes/alhandra/v27/lideranca"].json);
    lidSemAviso.espera.forEach((e) => delete e.avisoVagaEm);
    extras7["regioes/alhandra/v27/lideranca"] =
      { json: JSON.stringify(lidSemAviso), atualizadoEm: 1 };
    const b7c = bancoFalso(
      [{ regiaoId: "alhandra", tipo: "vaga", modalidade: "Futsal",
         genero: "feminino", criadoEm: 3 }],
      regiaoTeste, extras7);
    const r7c = await processar(b7c, { vistos: {}, vistosAdm: {} }, naoEnviar);
    exigir(r7c.enviadasSite === 0 && b7c.filaDocs.every((d) => d.apagado),
      "vaga sem lugar livre avisou alguém");

    console.log(`Modo seco OK: fila vazia sem ler região nem gravar estado; `
      + `líder+ADM enviados 1x (site=${r2.enviadasSite} app=${r2.enviadasApp}) `
      + `lendo a região 1x e apagando a fila; já visto apaga sem enviar; `
      + `falha mantém item e marca; inválido/inexistente apaga.`);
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
  // Marcas de "já visto" por região/canal (mesmo formato de antes:
  // regioes e regioesAdm). Sem "primeira vez": item na fila só existe
  // quando um recado é postado, então recado antigo nunca é enviado.
  const estado = {
    vistos: dadosEstado.regioes || {},
    vistosAdm: dadosEstado.regioesAdm || {}
  };
  console.log(`Remetente em loop: conferindo a fila a cada ${intervaloMs / 1000}s `
    + `por ${Math.round(duracaoMs / 60000)} min (site + aplicativo).`);

  let ciclo = 0;
  while (true) {
    ciclo++;
    try {
      const r = await processarFila({ db, webpush, messaging, estado, log: console.log });
      // Grava o estado SÓ se algum carimbo avançou — conferência com a
      // fila vazia não lê região nem grava nada.
      if (r.estadoMudou)
        await estadoRef.set({ regioes: estado.vistos,
                              regioesAdm: estado.vistosAdm,
                              ultimaConferencia: Date.now() });
      if (r.enviadasSite || r.enviadasApp || r.removidas)
        console.log(`Conferência ${ciclo}: fila=${r.filaLida} item(ns), `
          + `enviadas site=${r.enviadasSite} app=${r.enviadasApp}, `
          + `vencidas removidas=${r.removidas}.`);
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
