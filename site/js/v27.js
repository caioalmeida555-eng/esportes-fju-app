/* Esportes FJU v2.7 + v2.8 (site) — v2.8: contagem de jovens da região,
   desafio dos amigos (código/link ?convite=CODIGO), versículo do dia
   automático pela data, ranking das regiões (coleção rankingRegioes),
   foto da torcida com moldura, lembrete de treino Sim/Não, histórico
   pessoal e modo offline (banner + dados guardados no aparelho).
   v2.7: todas as ideias anotadas (IDEIAS.md 1–50,
   exceto aniversariantes removida e 34/37/38/39 rejeitadas), mais
   presença, placar/súmula e banner completo.
   Assistir torneio ao vivo foi REMOVIDO em 2026-12-31 por decisão do
   mestre Caio (gargalo de leituras do plano grátis); ideia guardada
   no QUADRO.md/IDEIAS.md. Sorteio/telão da liderança usam só o
   torneio local do organizador, sem ler lista pública nem polling.
   Modelo de dados compartilhado com o aplicativo:
   - regioes/{regiaoId}/v27/estado  {json, atualizadoEm} — só líder/ADM/dono
     escreve (regra da central); JSON com eventos, resultados, enquete,
     versiculo, fotoDia, mural, campeoes, galeria, desafio, quiz,
     quemSouEu, missao, treinos, amistosos, presencas, espera, uniforme,
     escalacao, sumulas, melhorJogador, torneioData, satisfacao e extras
     (versiculos, liderWhats, campeaoAtual, medalhasCodigos, tabelaAno).
   - regioes/{regiaoId}/v27/u_{uid} {json, atualizadoEm} — documento
     próprio: nome, queroIr, votoEnquete, votoMelhor, palpite, torcida,
     quizSemana, quizAcertou, quemSemana, missaoSemana, desafioSemana,
     avaliacao, pontos, figurinhas (só os CÓDIGOS; a imagem é gerada no
     aparelho), medalhas e extras (espera, muralPendente, ano, palpitePremio).
     Como a pessoa comum não escreve no "estado", o que ela envia para
     aprovação (mural, lista de espera) fica no documento dela e o
     líder/ADM aprova a partir da lista de documentos da região.
   CONTRATO: o formato gravado pelo SITE é o canônico (documentado em
   CENTRAL.md). A leitura é tolerante ao formato antigo do app
   (normalizarEstado/normalizarMeu/normalizarAgregados): opção de
   enquete {texto}, voto em texto, semana "2026-S5", evento
   nome/quando/ms, resultado a/pa/b/pb, foto em base64 cru,
   torneioData em ms, versículo "referencia", mural "de",
   esperaPedido, campeão time/ano em texto, medalha "icone|nome" e
   agregados do app (enquete/torcida em mapa, satisfacaoSoma,
   rankingQuiz) são lidos e convertidos — nunca zerados. */
(function () {
  "use strict";

  /* globais do app.js (mesmo escopo global): S, tela, $, esc, toast,
     abrirModal, fecharModal, confirmar, dbGet, dbSet, dbList, DEMO,
     demoDB, LS, faixa, telaInicio, escolherImagem, comprimirImagem,
     normalizarLinkGrupoWhatsApp, whatsappDigitos, rotuloGenero,
     copiarTextoSite, estadoTorneio, siteParaCanonicoTorneio */
  const V = {
    estado: null, meu: null, usuarios: null, usuariosEm: 0,
    carregando: null, regiaoCarregada: "", timers: [], telaV27: "",
    avisoInscricaoFeito: false,
    rankingRegioes: null, rankingEm: 0, processandoConvite: false,
    estadoRev: 0, estadoBase: null, agregados: null, usuariosRegiao: "",
    minhasPresencasDias: [], meuBase: null, meuCodigoHash: "",
    espelhosPresenca: {}, premiando: false,
  };
  const DIA = 86400e3;

  /* ---------------- utilidades ---------------- */
  const regiaoId = () => (S.perfil && S.perfil.regiaoId) || "";
  const regiaoNome = () => (S.perfil && S.perfil.regiaoNome)
    || (S.regiao && S.regiao.nome) || "";
  const uid = () => (S.user && S.user.uid) || "";
  const meuNome = () => (S.perfil && S.perfil.nomeCompleto) || (V.meu && V.meu.nome) || "";
  const ehAdmin = () => !!(S.papel || S.ehDono);
  const novoId = p => {
    const rnd = new Uint32Array(2);
    crypto.getRandomValues(rnd);
    return (p || "i") + Date.now().toString(36)
      + rnd[0].toString(36) + rnd[1].toString(36).slice(0, 4);
  };
  const norm = t => String(t || "").trim().toLowerCase().normalize("NFD")
    .replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
  function semanaAtual(d) {
    const data = d ? new Date(d) : new Date();
    const quinta = new Date(Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()));
    const diaSem = (quinta.getUTCDay() + 6) % 7;
    quinta.setUTCDate(quinta.getUTCDate() - diaSem + 3);
    const ano = quinta.getUTCFullYear();
    const primeira = new Date(Date.UTC(ano, 0, 4));
    const semana = 1 + Math.round(((quinta - primeira) / DIA
      - 3 + ((primeira.getUTCDay() + 6) % 7)) / 7);
    return ano + "-S" + String(semana).padStart(2, "0");
  }
  const hojeISO = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")
      + "-" + String(d.getDate()).padStart(2, "0");
  };
  function dataBR(iso) {
    if (!iso) return "";
    const p = String(iso).slice(0, 10).split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : String(iso);
  }
  function caixaData(iso) {
    const meses = ["jan", "fev", "mar", "abr", "mai", "jun",
      "jul", "ago", "set", "out", "nov", "dez"];
    const p = String(iso || "").slice(0, 10).split("-");
    if (p.length !== 3) return `<div class="v27-data"><strong>•</strong><span>data</span></div>`;
    return `<div class="v27-data"><strong>${esc(p[2])}</strong>`
      + `<span>${meses[Number(p[1]) - 1] || ""}/${esc(p[0].slice(2))}</span></div>`;
  }
  function limparTimers() {
    V.timers.forEach(t => { clearInterval(t); clearTimeout(t); });
    V.timers = [];
  }
  function baixarArquivo(nome, conteudo, tipo) {
    const blob = conteudo instanceof Blob ? conteudo
      : new Blob([conteudo], { type: tipo || "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function baixarCanvas(canvas, nome) {
    if (canvas.toBlob) canvas.toBlob(b => baixarArquivo(nome, b), "image/png");
    else baixarArquivo(nome, canvas.toDataURL("image/png"));
  }
  /* imagem pequena p/ caber no JSON do estado (limite da central) */
  function imagemPequena(dataUrl, maxDim, qualidade) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const esc2 = Math.min(1, (maxDim || 640) / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * esc2));
        c.height = Math.max(1, Math.round(img.height * esc2));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", qualidade || 0.62));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  /* ---------------- modelo padrão ---------------- */
  function estadoPadrao() {
    return {
      eventos: [], resultados: [], enquete: null, versiculo: null,
      versiculos: [], fotoDia: null, mural: [], campeoes: [], galeria: [],
      desafio: null, quiz: null, quemSouEu: null, missao: null,
      treinos: [], amistosos: [], presencas: {}, espera: [],
      uniforme: {}, escalacao: {}, sumulas: [], melhorJogador: null,
      torneioData: "", satisfacao: { media: 0, total: 0 },
      liderWhats: "", campeaoAtual: "", medalhasCodigos: {},
      muralRecusados: [],   /* [{hash}] recados recusados (sem uid/texto) */
      tabelaAno: { ano: new Date().getFullYear() },
      agendaSemana: [],   /* [{id,dia(0=dom..6=sab),hora,titulo,local}] */
    };
  }
  function meuPadrao() {
    return {
      nome: meuNome(), queroIr: [], votoEnquete: -1, votoEnqueteId: "",
      votoMelhor: "", votoMelhorId: "", premios: [],
      palpite: "", torcida: 0, quizSemana: "", quizAcertou: false,
      quemSemana: "", missaoSemana: "", desafioSemana: "", avaliacao: 0,
      pontos: 0, figurinhas: [], medalhas: [], espera: null,
      muralPendente: null, ano: new Date().getFullYear(), palpitePremio: "",
      /* v2.8: desafio dos amigos, lembrete de treino e histórico */
      codigoConviteAmigo: "", convidadoPor: "", conviteResgatadoEm: 0,
      treinoRespostas: {}, historico: [],
    };
  }
  function completar(base, padrao) {
    const o = (base && typeof base === "object") ? base : {};
    for (const k of Object.keys(padrao)) if (o[k] === undefined) o[k] = padrao[k];
    return o;
  }
  function lerJsonDoc(doc) {
    if (!doc) return null;
    if (typeof doc.json === "string") {
      try { return JSON.parse(doc.json); } catch (e) { return null; }
    }
    if (doc.json && typeof doc.json === "object") return doc.json;
    return null;
  }

  /* ---------------- contrato: leitura tolerante (app antigo) ----------------
     O site GRAVA sempre o formato canônico (CENTRAL.md); ao LER, aceita
     também o formato antigo do app e converte em memória. Campos
     desconhecidos são preservados (nada do app é apagado na leitura). */
  const ehObjeto = v => !!v && typeof v === "object" && !Array.isArray(v);
  const textoDe = v => {
    if (v === null || v === undefined) return "";
    if (typeof v === "object")
      return String(v.texto || v.nome || v.titulo || v.de || "");
    return String(v);
  };
  const semanaNorm = v => {
    const m = /^(\d{4})-S(\d{1,2})$/.exec(String(v || "").trim());
    return m ? m[1] + "-S" + String(Number(m[2])).padStart(2, "0")
      : String(v || "");
  };
  const tsNum = v => {
    if (typeof v === "number" && isFinite(v) && v > 0) return v;
    if (typeof v === "string" && v.trim()) {
      const n = Number(v);
      if (isFinite(n) && n > 0 && /^\d+$/.test(v.trim())) return n;
      const d = Date.parse(v);
      if (isFinite(d) && d > 0) return d;
    }
    return 0;
  };
  const dataHoraDeTs = ts => {
    const d = new Date(ts);
    if (isNaN(d)) return { data: "", hora: "" };
    const dois = n => String(n).padStart(2, "0");
    return { data: d.getFullYear() + "-" + dois(d.getMonth() + 1) + "-"
        + dois(d.getDate()),
      hora: dois(d.getHours()) + ":" + dois(d.getMinutes()) };
  };
  const dataBRdeTs = ts => {
    const t = tsNum(ts);
    return t ? dataBR(dataHoraDeTs(t).data) : "";
  };
  const dataHoraBRdeTs = ts => {
    const t = tsNum(ts);
    if (!t) return "";
    try { return new Date(t).toLocaleString("pt-BR"); } catch (e) { return ""; }
  };
  /* foto: só dataURL de imagem válido entra no src (XSS). Base64 cru do
     app antigo vira dataURL pelo prefixo mágico; qualquer outra coisa
     (javascript:, http:, texto) é descartada. */
  function fotoSegura(v) {
    const t = String(v || "").trim();
    if (!t || t.length > 900000) return "";
    const m = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(t);
    if (m) return "data:image/" + m[1].toLowerCase() + ";base64,"
      + m[2].replace(/\s/g, "");
    if (/^[A-Za-z0-9+/=]+$/.test(t)) {
      if (t.startsWith("/9j/")) return "data:image/jpeg;base64," + t;
      if (t.startsWith("iVBOR")) return "data:image/png;base64," + t;
      if (t.startsWith("R0lGOD")) return "data:image/gif;base64," + t;
      if (t.startsWith("UklGR")) return "data:image/webp;base64," + t;
    }
    return "";
  }
  const corSegura = (v, reserva) =>
    /^#[0-9a-fA-F]{6}$/.test(String(v || "").trim())
      ? String(v).trim().toLowerCase() : (reserva || "#0b6b34");
  const opcoesNorm = lista => (Array.isArray(lista) ? lista : [])
    .map(o => textoDe(o).trim()).filter(Boolean);
  const idEstavel = (prefixo, partes) => prefixo + "-"
    + slug(partes.filter(Boolean).join("-")).slice(0, 60);
  function itemAgendaNorm(ev, prefixo) {
    if (!ehObjeto(ev)) return null;
    const o = Object.assign({}, ev);
    o.titulo = textoDe(o.titulo || o.nome);
    const ms = tsNum(o.ms || o.quandoMs || o.ts);
    if (!o.data && ms) {
      const dh = dataHoraDeTs(ms);
      o.data = dh.data; if (!o.hora) o.hora = dh.hora;
    }
    if (!o.data && typeof o.quando === "string"
        && /^\d{4}-\d{2}-\d{2}/.test(o.quando)) {
      o.data = o.quando.slice(0, 10);
      if (!o.hora && o.quando.length > 15) o.hora = o.quando.slice(11, 16);
    }
    if (!o.data && tsNum(o.quando)) {
      const dh = dataHoraDeTs(tsNum(o.quando));
      o.data = dh.data; if (!o.hora) o.hora = dh.hora;
    }
    o.data = String(o.data || "").slice(0, 10);
    o.hora = String(o.hora || o.horario || "");
    o.local = textoDe(o.local);
    o.modalidade = textoDe(o.modalidade);
    if (o.placarA === undefined && o.pa !== undefined) o.placarA = o.pa;
    if (o.placarB === undefined && o.pb !== undefined) o.placarB = o.pb;
    if (!o.id) o.id = idEstavel(prefixo,
      [o.titulo || o.regiaoAdversaria, o.data, o.hora, o.modalidade]);
    return o;
  }
  function resultadoNorm(r, prefixo) {
    if (!ehObjeto(r)) return null;
    const o = Object.assign({}, r);
    o.timeA = textoDe(o.timeA || o.a);
    o.timeB = textoDe(o.timeB || o.b);
    o.placarA = Number(o.placarA !== undefined ? o.placarA : o.pa) || 0;
    o.placarB = Number(o.placarB !== undefined ? o.placarB : o.pb) || 0;
    const ms = tsNum(o.ms || o.ts || o.quando);
    if (!o.data && ms) o.data = dataHoraDeTs(ms).data;
    o.data = String(o.data || "").slice(0, 10);
    o.modalidade = textoDe(o.modalidade);
    o.gols = (Array.isArray(o.gols) ? o.gols : []).filter(ehObjeto)
      .map(g => ({ nome: textoDe(g.nome || g.de), time: textoDe(g.time),
        qtd: Number(g.qtd !== undefined ? g.qtd : g.gols) || 0 }));
    if (!o.id) o.id = idEstavel(prefixo, [o.timeA, o.timeB, o.data]);
    return o;
  }
  const versiculoNorm = v => ehObjeto(v)
    ? { texto: textoDe(v.texto), ref: textoDe(v.ref || v.referencia) }
    : (typeof v === "string" && v ? { texto: v, ref: "" } : null);
  function perguntaNorm(d, ehQuem) {
    if (!ehObjeto(d)) return null;
    const o = Object.assign({}, d);
    o.opcoes = opcoesNorm(o.opcoes);
    if (ehQuem) o.dica = textoDe(o.dica || o.pergunta);
    else o.pergunta = textoDe(o.pergunta || o.dica);
    if (typeof o.correta === "string" && o.correta.trim()
        && isNaN(Number(o.correta))) {
      const i = o.opcoes.findIndex(op => norm(op) === norm(o.correta));
      if (i >= 0) o.correta = i; else delete o.correta;
    } else if (o.correta !== undefined && o.correta !== null && o.correta !== "")
      o.correta = Number(o.correta);
    if (typeof o.resposta === "number") { o.correta = o.resposta; delete o.resposta; }
    o.semana = semanaNorm(o.semana);
    return o;
  }
  const medalhaNome = m => {
    if (ehObjeto(m)) return textoDe(m.nome || m.titulo);
    const t = String(m || "");
    return t.includes("|") ? t.split("|").slice(1).join("|").trim() : t.trim();
  };
  function normalizarEstado(bruto) {
    const est = completar(ehObjeto(bruto) ? bruto : {}, estadoPadrao());
    for (const [chave, prefixo] of [["eventos", "ev"], ["treinos", "tr"],
        ["amistosos", "am"]])
      est[chave] = (Array.isArray(est[chave]) ? est[chave] : [])
        .map(ev => itemAgendaNorm(ev, prefixo)).filter(Boolean);
    est.resultados = (Array.isArray(est.resultados) ? est.resultados : [])
      .map(r => resultadoNorm(r, "r")).filter(Boolean);
    est.sumulas = (Array.isArray(est.sumulas) ? est.sumulas : [])
      .map(r => resultadoNorm(r, "s")).filter(Boolean);
    if (ehObjeto(est.enquete)) {
      est.enquete = Object.assign({}, est.enquete);
      est.enquete.pergunta = textoDe(est.enquete.pergunta);
      est.enquete.opcoes = opcoesNorm(est.enquete.opcoes);
      est.enquete.ts = tsNum(est.enquete.ts);
      if (!est.enquete.id && est.enquete.ts)
        est.enquete.id = "legado-" + est.enquete.ts;
    } else est.enquete = null;
    est.versiculo = versiculoNorm(est.versiculo);
    est.versiculos = (Array.isArray(est.versiculos) ? est.versiculos : [])
      .map(versiculoNorm).filter(v => v && v.texto);
    const fotoNorm = f => {
      if (typeof f === "string") f = { img: f };
      if (!ehObjeto(f)) return null;
      const img = fotoSegura(f.img || f.foto || f.base64 || f.dataUrl);
      if (!img) return null;
      return Object.assign({}, f, { img, legenda: textoDe(f.legenda),
        ts: tsNum(f.ts || f.ms) });
    };
    est.fotoDia = fotoNorm(est.fotoDia);
    est.galeria = (Array.isArray(est.galeria) ? est.galeria : [])
      .map(f => {
        const o = fotoNorm(f);
        if (o && !o.id) o.id = idEstavel("g", [o.legenda, String(o.ts)]);
        return o;
      }).filter(Boolean);
    est.mural = (Array.isArray(est.mural) ? est.mural : [])
      .filter(ehObjeto).map(m => {
        const o = Object.assign({}, m);
        o.nome = textoDe(o.nome || o.de || o.autor);
        o.texto = textoDe(o.texto || o.mensagem);
        o.ts = tsNum(o.ts || o.ms);
        if (!o.id) o.id = idEstavel("m", [o.nome, o.texto.slice(0, 40), String(o.ts)]);
        return o;
      }).filter(m => m.texto);
    est.muralRecusados = (Array.isArray(est.muralRecusados)
      ? est.muralRecusados : []).filter(ehObjeto)
      .map(r => ({ hash: String(r.hash || "") })).filter(r => r.hash)
      .slice(-100);
    est.campeoes = (Array.isArray(est.campeoes) ? est.campeoes : [])
      .filter(ehObjeto).map(c => {
        const o = Object.assign({}, c);
        o.nome = textoDe(o.nome || o.time || o.campeao);
        o.ano = Number(o.ano) || o.ano || "";
        o.modalidade = textoDe(o.modalidade);
        o.regiao = textoDe(o.regiao);
        o.ts = tsNum(o.ts || o.ms);
        if (!o.id) o.id = idEstavel("c", [o.nome, o.modalidade, String(o.ano)]);
        return o;
      }).filter(c => c.nome);
    est.quiz = perguntaNorm(est.quiz, false);
    est.quemSouEu = perguntaNorm(est.quemSouEu, true);
    for (const chave of ["desafio", "missao"]) {
      if (ehObjeto(est[chave])) {
        est[chave] = Object.assign({}, est[chave]);
        est[chave].titulo = textoDe(est[chave].titulo);
        est[chave].descricao = textoDe(est[chave].descricao || est[chave].texto);
        est[chave].semana = semanaNorm(est[chave].semana);
      } else est[chave] = null;
    }
    if (ehObjeto(est.melhorJogador)) {
      est.melhorJogador = Object.assign({}, est.melhorJogador);
      est.melhorJogador.rodada = textoDe(est.melhorJogador.rodada);
      est.melhorJogador.candidatos =
        opcoesNorm(est.melhorJogador.candidatos);
      est.melhorJogador.ts = tsNum(est.melhorJogador.ts);
      if (!est.melhorJogador.id)
        est.melhorJogador.id = "legado-" + (est.melhorJogador.ts
          || slug(est.melhorJogador.rodada + "-"
            + est.melhorJogador.candidatos.join("-")));
    } else est.melhorJogador = null;
    est.presencas = ehObjeto(est.presencas) ? est.presencas : {};
    est.espera = (Array.isArray(est.espera) ? est.espera : [])
      .filter(ehObjeto).map(e => {
        const o = Object.assign({}, e);
        o.nome = textoDe(o.nome || o.de);
        o.modalidade = textoDe(o.modalidade);
        o.genero = textoDe(o.genero);
        o.ts = tsNum(o.ts || o.ms);
        if (!o.id) o.id = idEstavel("e", [o.nome, o.modalidade, o.genero]);
        return o;
      }).filter(e => e.nome);
    est.uniforme = ehObjeto(est.uniforme) ? est.uniforme : {};
    for (const nome of Object.keys(est.uniforme)) {
      const u = ehObjeto(est.uniforme[nome]) ? est.uniforme[nome] : {};
      est.uniforme[nome] = Object.assign({}, u, {
        cor1: corSegura(u.cor1 || u.cor, "#0b6b34"),
        cor2: corSegura(u.cor2 || u.detalhe, "#2e9e5b"),
        escudo: textoDe(u.escudo) });
    }
    est.escalacao = ehObjeto(est.escalacao) ? est.escalacao : {};
    for (const nome of Object.keys(est.escalacao))
      est.escalacao[nome] = (Array.isArray(est.escalacao[nome])
        ? est.escalacao[nome] : []).map(textoDe).filter(Boolean);
    const td = est.torneioData;
    if (typeof td === "number" || (typeof td === "string" && /^\d+$/.test(td.trim()))) {
      const t = tsNum(td);
      est.torneioData = t ? new Date(t).toISOString() : "";
    } else if (td && isNaN(Date.parse(td))) est.torneioData = "";
    else est.torneioData = td || "";
    est.campeaoAtual = textoDe(est.campeaoAtual);
    est.liderWhats = textoDe(est.liderWhats).replace(/\D/g, "");
    est.medalhasCodigos = ehObjeto(est.medalhasCodigos)
      ? est.medalhasCodigos : {};
    for (const cod of Object.keys(est.medalhasCodigos)) {
      const m = est.medalhasCodigos[cod];
      est.medalhasCodigos[cod] = ehObjeto(m)
        ? Object.assign({}, m, { titulo: medalhaNome(m),
            pontos: Number(m.pontos) || 0 })
        : { titulo: medalhaNome(m), pontos: 0 };
    }
    if (ehObjeto(est.satisfacao)) {
      const soma = Number(est.satisfacao.soma !== undefined
        ? est.satisfacao.soma : est.satisfacao.satisfacaoSoma) || 0;
      const total = Number(est.satisfacao.total) || 0;
      est.satisfacao = { media: total ? soma / total
        : (Number(est.satisfacao.media) || 0), total, soma };
    }
    est.agendaSemana = (Array.isArray(est.agendaSemana)
      ? est.agendaSemana : []).filter(ehObjeto).map(i =>
        Object.assign({}, i, { titulo: textoDe(i.titulo || i.nome) }));
    return est;
  }
  function normalizarMeu(bruto, estado) {
    const meu = completar(ehObjeto(bruto) ? bruto : {}, meuPadrao());
    meu.nome = textoDe(meu.nome);
    meu.queroIr = (Array.isArray(meu.queroIr) ? meu.queroIr : [])
      .map(textoDe).filter(Boolean);
    const opcoes = (estado && estado.enquete && estado.enquete.opcoes) || [];
    if (typeof meu.votoEnquete === "string") {
      const t = meu.votoEnquete.trim();
      if (!t) meu.votoEnquete = -1;
      else if (/^-?\d+$/.test(t)) meu.votoEnquete = Number(t);
      else {
        const i = opcoes.findIndex(op => norm(op) === norm(t));
        meu.votoEnquete = i;   /* texto -> índice; não achou = sem voto */
      }
    }
    meu.votoEnquete = Number.isInteger(meu.votoEnquete)
      ? meu.votoEnquete : -1;
    meu.votoEnqueteId = String(meu.votoEnqueteId || "");
    meu.votoMelhor = textoDe(meu.votoMelhor);
    meu.votoMelhorId = String(meu.votoMelhorId || "");
    meu.palpite = textoDe(meu.palpite);
    meu.torcida = Number(meu.torcida) || 0;
    meu.pontos = Number(meu.pontos) || 0;
    meu.avaliacao = Number(meu.avaliacao) || 0;
    for (const chave of ["quizSemana", "quemSemana", "missaoSemana",
        "desafioSemana"]) meu[chave] = semanaNorm(meu[chave]);
    meu.figurinhas = (Array.isArray(meu.figurinhas) ? meu.figurinhas : [])
      .map(c => String(c || "").replace(/-(\d{4}-S\d{1,2})$/,
        (m, sem) => "-" + semanaNorm(sem))).filter(Boolean);
    meu.medalhas = (Array.isArray(meu.medalhas) ? meu.medalhas : [])
      .map(medalhaNome).filter(Boolean);
    meu.premios = (Array.isArray(meu.premios) ? meu.premios : [])
      .map(String).filter(Boolean);
    if (!meu.espera && meu.esperaPedido) {
      const p = meu.esperaPedido;
      meu.espera = ehObjeto(p)
        ? { modalidade: textoDe(p.modalidade), genero: textoDe(p.genero),
            ts: tsNum(p.ts || p.ms) }
        : { modalidade: typeof p === "string" ? p : "", genero: "", ts: 0 };
    }
    if (ehObjeto(meu.espera)) {
      meu.espera = { modalidade: textoDe(meu.espera.modalidade),
        genero: textoDe(meu.espera.genero),
        ts: tsNum(meu.espera.ts || meu.espera.ms) };
      if (!meu.espera.modalidade) meu.espera = null;
    } else meu.espera = null;
    delete meu.esperaPedido;
    if (ehObjeto(meu.muralPendente)) {
      meu.muralPendente = { texto: textoDe(meu.muralPendente.texto
          || meu.muralPendente.mensagem),
        ts: tsNum(meu.muralPendente.ts || meu.muralPendente.ms) };
      if (!meu.muralPendente.texto) meu.muralPendente = null;
    } else meu.muralPendente = null;
    meu.treinoRespostas = ehObjeto(meu.treinoRespostas)
      ? meu.treinoRespostas : {};
    for (const tid of Object.keys(meu.treinoRespostas)) {
      const r = norm(meu.treinoRespostas[tid]);
      meu.treinoRespostas[tid] = (r === "sim" || r === "s") ? "sim"
        : (r === "nao" || r === "n") ? "nao" : meu.treinoRespostas[tid];
    }
    meu.historico = (Array.isArray(meu.historico) ? meu.historico : [])
      .filter(ehObjeto);
    meu.codigoConviteAmigo = normalizarCodigoConvite(
      meu.codigoConviteAmigo || meu.codigoConvite);
    meu.convidadoPor = normalizarCodigoConvite(meu.convidadoPor);
    return meu;
  }
  /* agregados do app antigo -> canônico, sem zerar: enquete em mapa
     {texto: votos} ou {índice: votos}, torcida em mapa, satisfacaoSoma,
     rankingQuiz (lista ou mapa nome->pontos). Campos desconhecidos
     ficam; uid/código puro não são republicados (ver publicar). */
  function normalizarAgregados(bruto, estado) {
    if (!ehObjeto(bruto)) return null;
    const ag = Object.assign({}, bruto);
    const opcoes = (estado && estado.enquete && estado.enquete.opcoes) || [];
    if (!Array.isArray(ag.votosEnquete) && ehObjeto(ag.enquete)) {
      ag.votosEnquete = [];
      for (const [chave, qtd] of Object.entries(ag.enquete)) {
        const i = /^\d+$/.test(chave) ? Number(chave)
          : opcoes.findIndex(op => norm(op) === norm(chave));
        if (i >= 0) ag.votosEnquete[i] =
          (ag.votosEnquete[i] || 0) + (Number(qtd) || 0);
      }
    }
    ag.votosEnquete = (Array.isArray(ag.votosEnquete)
      ? ag.votosEnquete : []).map(n => Number(n) || 0);
    ag.votoMelhor = ehObjeto(ag.votoMelhor) ? ag.votoMelhor : {};
    if (!ag.torcidaTotal && ehObjeto(ag.torcida))
      ag.torcidaTotal = Object.values(ag.torcida)
        .reduce((s, n) => s + (Number(n) || 0), 0);
    ag.torcidaTotal = Number(ag.torcidaTotal) || 0;
    if (ag.avaliacaoSoma === undefined)
      ag.avaliacaoSoma = Number(ag.satisfacaoSoma) || 0;
    if (ag.avaliacaoTotal === undefined)
      ag.avaliacaoTotal = Number(ag.satisfacaoTotal) || 0;
    ag.avaliacaoSoma = Number(ag.avaliacaoSoma) || 0;
    ag.avaliacaoTotal = Number(ag.avaliacaoTotal) || 0;
    const rankingDe = lista => {
      if (Array.isArray(lista)) return lista.filter(ehObjeto).map(r => ({
        nome: textoDe(r.nome || r.de) || "Sem nome",
        pontos: Number(r.pontos) || 0,
        figurinhas: Number(r.figurinhas) || 0,
        medalhas: Number(r.medalhas) || 0 }));
      if (ehObjeto(lista)) return Object.entries(lista).map(([nome, v]) => ({
        nome, pontos: Number(ehObjeto(v) ? v.pontos : v) || 0,
        figurinhas: Number(ehObjeto(v) ? v.figurinhas : 0) || 0,
        medalhas: Number(ehObjeto(v) ? v.medalhas : 0) || 0 }));
      return [];
    };
    ag.rankingPontos = rankingDe(ag.rankingPontos);
    if (!ag.rankingPontos.length && ag.rankingQuiz)
      ag.rankingPontos = rankingDe(ag.rankingQuiz);
    ag.rankingPontos.sort((a, b) => b.pontos - a.pontos);
    ag.rankingPresenca = (Array.isArray(ag.rankingPresenca)
      ? ag.rankingPresenca : []).filter(ehObjeto).map(r => ({
        nome: textoDe(r.nome) || "Sem nome",
        presencas: Number(r.presencas) || 0 }));
    ag.treinos = ehObjeto(ag.treinos) ? ag.treinos : {};
    for (const tid of Object.keys(ag.treinos)) {
      const t = ag.treinos[tid];
      ag.treinos[tid] = ehObjeto(t)
        ? { sim: Number(t.sim) || 0, nao: Number(t.nao) || 0 }
        : { sim: Number(t) || 0, nao: 0 };
    }
    ag.queroIr = ehObjeto(ag.queroIr) ? ag.queroIr : {};
    ag.jovens = Number(ag.jovens) || ag.rankingPontos.length;
    ag.codigosHash = ehObjeto(ag.codigosHash) ? ag.codigosHash : {};
    ag.convitesHash = ehObjeto(ag.convitesHash) ? ag.convitesHash : {};
    return ag;
  }
  const hashCodigoAmigo = codigo =>
    sha256("convite-amigo:" + normalizarCodigoConvite(codigo));
  /* versão publicável dos agregados: sem código puro, sem convites em
     claro e sem uid — só totais e nomes de ranking. Mantém espelhos
     de leitura do app (enquete em mapa, satisfacaoSoma, rankingQuiz
     só com nome/pontos) atualizados, para o app não zerar. */
  function agregadosParaPublicar(ag, estado) {
    const o = Object.assign({}, ag);
    delete o.codigos; delete o.convites; delete o.torcida;
    o.rankingPontos = (o.rankingPontos || []).map(r => ({
      nome: r.nome, pontos: r.pontos || 0,
      figurinhas: r.figurinhas || 0, medalhas: r.medalhas || 0 }));
    o.rankingPresenca = (o.rankingPresenca || []).map(r => ({
      nome: r.nome, presencas: r.presencas || 0 }));
    o.rankingQuiz = o.rankingPontos.map(r =>
      ({ nome: r.nome, pontos: r.pontos }));
    o.satisfacaoSoma = o.avaliacaoSoma || 0;
    o.satisfacaoTotal = o.avaliacaoTotal || 0;
    const opcoes = (estado && estado.enquete && estado.enquete.opcoes) || [];
    o.enquete = {};
    opcoes.forEach((op, i) => { o.enquete[op] = (o.votosEnquete || [])[i] || 0; });
    return o;
  }

  /* ---------------- demonstração (?demo): dados de exemplo ---------------- */
  function semearDemo(id) {
    const agora = Date.now(), sem = semanaAtual();
    const emDias = n => new Date(agora + n * DIA).toISOString().slice(0, 10);
    if (!demoDB[`regioes/${id}/v27/estado`]) {
      const est = estadoPadrao();
      est.eventos = [
        { id: "ev1", titulo: "Amistoso de futsal masculino", data: emDias(2), hora: "19:30", local: "Quadra da igreja", modalidade: "Futsal" },
        { id: "ev2", titulo: "Encontro esportivo da região", data: emDias(6), hora: "15:00", local: "Ginásio municipal", modalidade: "" },
      ];
      est.resultados = [
        { id: "r1", modalidade: "Futsal", timeA: "Guerreiros da Fé", timeB: "Águias", placarA: 5, placarB: 3, data: emDias(-2) },
        { id: "r2", modalidade: "Vôlei", timeA: "Estrelas da Fé", timeB: "Leões", placarA: 2, placarB: 1, data: emDias(-1) },
      ];
      est.enquete = { pergunta: "Qual modalidade você quer no próximo torneio?",
        opcoes: ["Futsal", "Vôlei", "Basquete", "Queimada"], ativa: true, ts: agora };
      est.versiculo = { texto: "Tudo posso naquele que me fortalece.", ref: "Filipenses 4:13" };
      est.versiculos = [
        est.versiculo,
        { texto: "O Senhor é a minha força e o meu escudo.", ref: "Salmos 28:7" },
        { texto: "Correi de tal maneira que o alcanceis.", ref: "1 Coríntios 9:24" },
        { texto: "Esforça-te e tem bom ânimo.", ref: "Josué 1:9" },
      ];
      est.mural = [{ id: "m1", nome: "Maria Clara Souza", texto: "Sábado foi bênção demais! Quem vai no próximo jogo?", ts: agora - 3600e3 }];
      est.campeoes = [{ id: "c1", nome: "Guerreiros da Fé", modalidade: "Futsal", regiao: regiaoNome(), ano: new Date().getFullYear(), ts: agora - 20 * DIA }];
      est.desafio = { titulo: "Desafio da semana", descricao: "Convide um amigo para o treino e poste no mural contando como foi.", semana: sem };
      est.quiz = { pergunta: "Quem venceu Golias?", opcoes: ["Saul", "Davi", "Sansão", "Josué"], correta: 1, semana: sem };
      est.quemSouEu = { dica: "Fui lançado na cova dos leões e Deus fechou a boca deles.", opcoes: ["Daniel", "Jonas", "Elias", "Noé"], correta: 0, semana: sem };
      est.missao = { titulo: "Missão secreta", descricao: "Ajude a arrumar a quadra antes do jogo sem ninguém pedir.", semana: sem };
      est.treinos = [{ id: "t1", titulo: "Treino de futsal", data: emDias(1), hora: "18:00", local: "Quadra da igreja", modalidade: "Futsal" }];
      est.amistosos = [{ id: "a1", regiaoAdversaria: "Alhandra", modalidade: "Futsal", data: emDias(9), hora: "16:00", local: "Quadra da igreja", placarA: null, placarB: null }];
      est.presencas = {
        "pedro silva": { nome: "Pedro Silva", dias: [emDias(-7), emDias(-2)] },
        "maria clara": { nome: "Maria Clara", dias: [emDias(-7), emDias(-5), emDias(-2)] },
      };
      est.uniforme = { Futsal: { cor1: "#0b6b34", cor2: "#ffd54d", escudo: "GF" } };
      est.escalacao = { Futsal: ["Pedro Silva (goleiro)", "João Santos", "Lucas Gabriel", "Rafael Lima", "Tiago Alves"] };
      est.sumulas = [{ id: "s1", modalidade: "Futsal", data: emDias(-2), timeA: "Guerreiros da Fé", timeB: "Águias",
        placarA: 5, placarB: 3,
        gols: [{ nome: "João Santos", time: "Guerreiros da Fé", qtd: 3 }, { nome: "Pedro Silva", time: "Guerreiros da Fé", qtd: 2 }, { nome: "Marcos Reis", time: "Águias", qtd: 2 }] }];
      est.melhorJogador = { rodada: "Rodada 1", candidatos: ["João Santos", "Maria Clara", "Pedro Silva"], ativa: true };
      est.torneioData = new Date(agora + 12 * DIA).toISOString();
      est.agendaSemana = [
        { id: "ag1", dia: 3, hora: "19:30", titulo: "Encontro da FJU", local: "Igreja" },
        { id: "ag2", dia: 6, hora: "15:00", titulo: "Esportes FJU — treinos e jogos", local: "Quadra da igreja" },
        { id: "ag3", dia: 0, hora: "09:00", titulo: "Reunião de domingo", local: "Igreja" },
      ];
      est.medalhasCodigos = { "FJU2026": { titulo: "Participou do torneio", pontos: 20 } };
      demoDB[`regioes/${id}/v27/estado`] = { json: JSON.stringify(est), atualizadoEm: agora };
    }
    const usuariosDemo = [
      ["demo-maria", { nome: "Maria Clara Souza", votoEnquete: 1, votoMelhor: "Maria Clara", torcida: 12, pontos: 180, avaliacao: 5, figurinhas: ["mod:Futsal", "mod:Vôlei", "esp:convite"], medalhas: ["Participou do torneio"],
        codigoConviteAmigo: "MARIA2", convidadoPor: "DEMO26", conviteResgatadoEm: agora - 5 * DIA,
        treinoRespostas: { t1: "sim" }, queroIr: ["ev1", "t1"],
        historico: [{ ts: agora - 5 * DIA, tipo: "convite", texto: "Entrou pelo convite de um amigo e ganhou a figurinha do convite" }] }],
      ["demo-pedro", { nome: "Pedro Silva Santos", votoEnquete: 0, votoMelhor: "João Santos", torcida: 8, pontos: 260, avaliacao: 4, figurinhas: ["mod:Futsal", "esp:convite"], medalhas: [],
        codigoConviteAmigo: "PEDRO3", convidadoPor: "DEMO26", conviteResgatadoEm: agora - 3 * DIA,
        treinoRespostas: { t1: "sim" }, queroIr: ["t1"] }],
      ["demo-ana", { nome: "Ana Beatriz Lima", votoEnquete: 0, votoMelhor: "João Santos", torcida: 5, pontos: 90, avaliacao: 5, figurinhas: [], medalhas: [],
        codigoConviteAmigo: "ANA456", treinoRespostas: { t1: "nao" } }],
    ];
    for (const [u, dados] of usuariosDemo) {
      const chave = `regioes/${id}/v27/u_${u}`;
      if (!demoDB[chave]) {
        demoDB[chave] = { json: JSON.stringify(completar(dados, meuPadrao())), atualizadoEm: agora };
      }
    }
    /* v2.8 demo: meu documento com código DEMO26 (Maria e Pedro já
       entraram por ele), resposta Sim ao treino e histórico — a
       figurinha esp:amigos fica por resgatar, para mostrar o botão */
    if (uid() && !demoDB[`regioes/${id}/v27/u_${uid()}`]) {
      const meuDemo = completar({
        nome: meuNome(), codigoConviteAmigo: "DEMO26", pontos: 140,
        figurinhas: ["mod:Futsal"], medalhas: ["Participou do torneio"],
        votoEnquete: 0, torcida: 10, avaliacao: 5, queroIr: ["ev1", "t1"],
        treinoRespostas: { t1: "sim" },
        historico: [
          { ts: agora - 6 * DIA, tipo: "convite", texto: "Criou o código de convite DEMO26 do desafio dos amigos" },
          { ts: agora - 2 * DIA, tipo: "presenca", texto: "Presença registrada no jogo da região" },
          { ts: agora - DIA, tipo: "treino", texto: "Respondeu Sim ao lembrete do treino de futsal" },
        ],
      }, meuPadrao());
      demoDB[`regioes/${id}/v27/u_${uid()}`] = {
        json: JSON.stringify(meuDemo), atualizadoEm: agora };
    }
    if (uid() && !demoDB[`regioes/${id}/v27/presenca_${uid()}`]) {
      demoDB[`regioes/${id}/v27/presenca_${uid()}`] = {
        json: JSON.stringify({ nome: meuNome(),
          dias: [emDias(-7), emDias(-2)] }),
        atualizadoEm: agora };
    }
    /* v2.8 demo: ranking das regiões do mês atual */
    const mesDemo = agora ? new Date(agora).getFullYear() + "-"
      + String(new Date(agora).getMonth() + 1).padStart(2, "0") : "";
    const rankingDemo = {
      alhandra: { regiaoId: "alhandra", regiaoNome: "Alhandra", mes: mesDemo, total: 37, jovens: 37, pontos: 1240, atualizadoEm: agora - DIA },
      "pedras-de-fogo": { regiaoId: "pedras-de-fogo", regiaoNome: "Pedras de Fogo", mes: mesDemo, total: 29, jovens: 29, pontos: 980, atualizadoEm: agora - DIA },
    };
    rankingDemo[id] = { regiaoId: id, regiaoNome: regiaoNome() || "Minha região",
      mes: mesDemo, total: 4, jovens: 4, pontos: 670, atualizadoEm: agora };
    for (const [rid, doc] of Object.entries(rankingDemo)) {
      if (!demoDB[`rankingRegioes/${rid}`]) demoDB[`rankingRegioes/${rid}`] = doc;
    }
    if (!demoDB[`regioes/${id}/v27/agregados`]) {
      const listaDemo = Object.keys(demoDB)
        .filter(k => k.startsWith(`regioes/${id}/v27/u_`))
        .map(k => ({ uid: k.split("/u_")[1],
          dados: completar(lerJsonDoc(demoDB[k]), meuPadrao()) }));
      demoDB[`regioes/${id}/v27/agregados`] = {
        json: "{}", atualizadoEm: agora };
      calcularAgregados(listaDemo).then(ag => {
        demoDB[`regioes/${id}/v27/agregados`] = {
          json: JSON.stringify(ag), atualizadoEm: agora };
        if (V.regiaoCarregada === id) V.agregados = ag;
      }).catch(() => {});
    }
    const cfg = demoDB["config/app"];
    if (cfg && Array.isArray(cfg.regioes) && cfg.regioes.length < 2) {
      cfg.regioes = cfg.regioes.concat([
        { id: "alhandra", nome: "Alhandra" },
        { id: "pedras-de-fogo", nome: "Pedras de Fogo" },
      ]);
    }
  }

  /* ---------------- dados guardados no aparelho (offline, v2.8) ----------------
     Última cópia boa de estado/meu/usuários/ranking fica no
     localStorage; sem internet o site mostra essa cópia (com banner)
     em vez de telas vazias. */
  /* Estado que pode ficar no aparelho: só a parte pública. Presenças,
     espera completa, códigos de medalha, resposta/correta e a
     descrição da missão NUNCA vão para o localStorage — nem no cache
     do líder/ADM (aparelho compartilhado não vaza a liderança). */
  function estadoParaCache(estado) {
    if (!estado) return null;
    const o = normalizarEstado(JSON.parse(JSON.stringify(estado)));
    o.presencas = {};
    o.espera = (o.espera || []).map(e => ({ nome: e.nome,
      modalidade: e.modalidade, genero: e.genero,
      ...(e.avisoVagaEm ? { avisoVagaEm: e.avisoVagaEm } : {}) }));
    delete o.medalhasCodigos;
    for (const chave of ["quiz", "quemSouEu"]) {
      if (o[chave]) { delete o[chave].resposta; delete o[chave].correta; }
    }
    if (o.missao) o.missao = { titulo: o.missao.titulo || "",
      semana: o.missao.semana || "" };
    return o;
  }
  function lerCacheLocal(idRegiao) {
    const cache = LS.get("v28DadosGuardados", null);
    if (!cache || cache.regiaoId !== (idRegiao || regiaoId())) return null;
    /* cache antigo pode ter estado completo: sanitiza já na leitura */
    if (cache.estado) cache.estado = estadoParaCache(cache.estado);
    return cache;
  }
  function guardarCacheLocal() {
    if (!regiaoId()) return;
    const antes = lerCacheLocal() || {};
    const estadoCache = estadoParaCache(V.estado) || antes.estado || null;
    LS.set("v28DadosGuardados", {
      regiaoId: regiaoId(), regiaoNome: regiaoNome(),
      estado: estadoCache,
      meu: V.meu || antes.meu || null,
      usuarios: null,   /* documento u_* dos outros nunca fica guardado no aparelho */
      rankingRegioes: V.rankingRegioes || antes.rankingRegioes || null,
      ts: Date.now(),
    });
    if (estadoCache) LS.set("v27EstadoCache",
      { regiaoId: regiaoId(), regiaoNome: regiaoNome(),
        estado: estadoCache, ts: Date.now() });
  }
  /* sair da conta / trocar de região: apaga o cache das Novidades
     deste aparelho. Chamado por trocarRegiao() (app.js chama no sair
     e na troca) e exposto como V27.limparCache p/ o app.js. */
  function limparCacheLocal() {
    LS.del("v28DadosGuardados");
    LS.del("v27EstadoCache");
    LS.del("v28MeuPendente");
    LS.del("avisoVagaEspera");
  }



  /* ---------------- presença: meus dias x confirmação ----------------
     Confirmar é só do líder/ADM (área de Administração, tela
     presenca). O usuário normal só vê os dias em que ELE foi e o
     lugar dele no ranking: a liderança espelha os dias de cada
     pessoa no documento privado presenca_{uid} (só ela lê), porque
     a lista completa mora em v27/lideranca. */
  function diasPresencaValor(valor) {
    const arr = Array.isArray(valor) ? valor
      : (valor && Array.isArray(valor.dias) ? valor.dias : []);
    return [...new Set(arr.filter(Boolean).map(String))].sort();
  }
  function nomePresencaValor(chave, valor) {
    if (valor && valor.nome) return valor.nome;
    return String(chave || "").split("|")[0].replace(/-/g, " ");
  }
  /* Melhoria 13: presença por PESSOA (uid), não por nome — homônimo
     não funde. Registro novo: chave "uid:{uid}" (ou "nome:{slug}"
     quando a inscrição não tem uid conhecido), valor {nome, uid?,
     modalidade?, genero?, dias}. Leitura tolerante ao antigo
     (chave slug|modalidade|gênero do app, norm(nome) do site, valor
     lista de dias ou {nome,dias}): registro antigo sem uid só é
     atribuído a uma pessoa quando o nome é ÚNICO na lista conhecida;
     com homônimo, fica separado (não entra no espelho de ninguém)
     até a liderança confirmar cada um pelo uid. */
  function uidPresencaValor(chave, valor) {
    if (valor && valor.uid) return String(valor.uid);
    const c = String(chave || "");
    return c.startsWith("uid:") ? c.slice(4) : "";
  }
  function chavePresencaPessoa(pessoa) {
    return pessoa && pessoa.uid ? "uid:" + pessoa.uid
      : "nome:" + slug((pessoa && pessoa.nome) || "");
  }
  function presencaEhDe(chave, valor, nome) {
    if (!nome || uidPresencaValor(chave, valor)) return false;
    return String(chave || "").startsWith(slug(nome) + "|")
      || slug(nomePresencaValor(chave, valor)) === slug(nome)
      || norm(nomePresencaValor(chave, valor)) === norm(nome);
  }
  /* dias de UMA pessoa {uid?, nome}: registro do uid dela + registro
     antigo por nome somente se ela é a única com esse nome em
     `pessoas` (sem lista, o antigo por nome continua valendo — é o
     caso de quem ainda não tem homônimo conhecido). */
  function diasPresencaDaPessoa(presencas, pessoa, pessoas) {
    const dias = new Set();
    const homonimos = (pessoas || []).filter(p =>
      slug(p.nome || "") === slug((pessoa && pessoa.nome) || "")).length;
    for (const [chave, valor] of Object.entries(presencas || {})) {
      const uidRegistro = uidPresencaValor(chave, valor);
      const meu = pessoa && pessoa.uid && uidRegistro
        ? uidRegistro === pessoa.uid
        : !uidRegistro && homonimos <= 1
          && presencaEhDe(chave, valor, pessoa && pessoa.nome);
      if (meu) diasPresencaValor(valor).forEach(d => dias.add(d));
    }
    return [...dias].sort();
  }
  /* ranking agrupado por identidade (uid ou registro antigo), nunca
     por nome: dois homônimos são duas linhas. */
  function rankingPresencaDe(presencas, mes) {
    const porIdentidade = {};
    for (const [chave, valor] of Object.entries(presencas || {})) {
      const uidRegistro = uidPresencaValor(chave, valor);
      const identidade = uidRegistro ? "uid:" + uidRegistro : "antigo:" + chave;
      const nome = nomePresencaValor(chave, valor);
      porIdentidade[identidade] = porIdentidade[identidade]
        || { nome, uid: uidRegistro, dias: new Set(),
             modalidade: (valor && valor.modalidade) || "" };
      diasPresencaValor(valor).forEach(d => porIdentidade[identidade].dias.add(d));
    }
    return Object.values(porIdentidade)
      .map(p => ({ nome: p.nome, uid: p.uid, modalidade: p.modalidade,
        dias: [...p.dias].sort(),
        qtd: [...p.dias].filter(d => !mes || d.startsWith(mes)).length }))
      .filter(p => p.qtd > 0)
      .sort((a, b) => b.qtd - a.qtd);
  }
  function meusDiasPresenca() {
    const dias = new Set(V.minhasPresencasDias || []);
    /* local (liderança): só o registro do MEU uid; o antigo por nome
       só entra se ainda não existe espelho meu (senão o espelho,
       gravado por uid, já é a verdade e homônimo não vaza) */
    const presencas = (V.estado && V.estado.presencas) || {};
    const temRegistroUid = Object.entries(presencas)
      .some(([c, v]) => uidPresencaValor(c, v) === uid() && uid());
    diasPresencaDaPessoa(presencas,
      { uid: uid(), nome: meuNome() },
      V.temEspelhoPresenca || temRegistroUid
        ? [{ nome: meuNome() }, { nome: meuNome() }] : null)
      .forEach(d => dias.add(d));
    return [...dias].sort();
  }
  function meuRankingPresenca() {
    const mes = hojeISO().slice(0, 7);
    const minhas = meusDiasPresenca()
      .filter(d => d.startsWith(mes)).length;
    const ranking = (V.agregados && V.agregados.mes === mes
      && V.agregados.rankingPresenca) || [];
    /* posição pela contagem (sem casar nome: homônimo não rouba o
       lugar); fora da lista publicada, posição desconhecida */
    if (!minhas || !ranking.length
        || minhas < Math.min(...ranking.map(r => r.presencas || 0))
          && ranking.length >= 20)
      return { posicao: 0, presencas: minhas };
    return { posicao: 1 + ranking.filter(r =>
        (r.presencas || 0) > minhas).length,
      presencas: minhas };
  }
  /* liderança: espelha os dias de cada pessoa no presenca_{uid}
     dela, pelo uid do registro; registro antigo por nome só espelha
     se o nome é único entre quem entrou nas Novidades (homônimo não
     recebe o dia do outro). Quem foi REMOVIDO tem o espelho apagado
     (dias: []), senão continuaria vendo dias que a liderança tirou. */
  async function espelharPresencas() {
    if (!ehAdmin()) return;
    try {
      if (!V.usuarios) await carregarUsuarios().catch(() => {});
      const pessoas = (V.usuarios || []).filter(u => u.uid && u.dados && u.dados.nome)
        .map(u => ({ uid: u.uid, nome: u.dados.nome }));
      const vistos = new Set();
      for (const pessoa of pessoas) {
        vistos.add(pessoa.uid);
        const dias = diasPresencaDaPessoa(V.estado.presencas, pessoa, pessoas);
        const espelhoAntes = V.espelhosPresenca[pessoa.uid];
        if (!dias.length && !(espelhoAntes
            && (espelhoAntes.dias || []).length)) continue;
        await dbSet(`regioes/${regiaoId()}/v27/presenca_${pessoa.uid}`,
          { json: JSON.stringify({ nome: pessoa.nome, dias }),
            atualizadoEm: Date.now() }).catch(() => {});
        V.espelhosPresenca[pessoa.uid] = { nome: pessoa.nome, dias };
      }
      /* espelho de quem nem está mais na lista de usuários: apaga */
      for (const [uidEspelho, espelho] of
          Object.entries(V.espelhosPresenca || {})) {
        if (vistos.has(uidEspelho) || !(espelho.dias || []).length) continue;
        await dbSet(`regioes/${regiaoId()}/v27/presenca_${uidEspelho}`,
          { json: JSON.stringify({ nome: espelho.nome || "", dias: [] }),
            atualizadoEm: Date.now() }).catch(() => {});
        V.espelhosPresenca[uidEspelho] =
          { nome: espelho.nome || "", dias: [] };
      }
    } catch (e) { /* espelho é leitura da pessoa; tenta no próximo salvar */ }
  }

  /* ---------------- agregados (1 documento de totais) ----------------
     regioes/{id}/v27/agregados {json, atualizadoEm}: votos da enquete,
     melhor jogador, torcida, satisfação, jovens, ranking de pontos,
     respostas de treino, quero-ir e amigos por HASH de código
     (codigosHash/convitesHash: sha256("convite-amigo:"+CODIGO)).
     Código puro, convite em claro e uid NÃO vão para os agregados:
     só totais e nomes de ranking. Home/hub leem SÓ esse documento.
     Quem escreve é só líder/ADM (regra da central): recalcula tudo
     quando lista as pessoas; delta de não-admin vale só na tela dele.
     Voto só conta na rodada dele (enqueteId/melhorId): rodada nova
     zera os votos sem apagar o documento de ninguém. */
  const votoContaEnquete = d => {
    const e = V.estado && V.estado.enquete;
    if (!e || !(d.votoEnquete >= 0)) return false;
    if (!d.votoEnqueteId) return String(e.id || "").startsWith("legado-");
    return d.votoEnqueteId === e.id;
  };
  const votoContaMelhor = d => {
    const mj = V.estado && V.estado.melhorJogador;
    if (!mj || !d.votoMelhor) return false;
    if (!d.votoMelhorId) return String(mj.id || "").startsWith("legado-");
    return d.votoMelhorId === mj.id;
  };
  async function calcularAgregados(usuarios) {
    const anterior = normalizarAgregados(V.agregados, V.estado) || {};
    if (!(usuarios || []).length && anterior.rankingPontos
        && anterior.rankingPontos.length) {
      /* sem lista de pessoas não zera o que o app já agregou */
      return agregadosParaPublicar(Object.assign({}, anterior,
        { atualizadoEm: Date.now() }), V.estado);
    }
    const ag = Object.assign({}, anterior, {
      votosEnquete: [], votoMelhor: {}, torcidaTotal: 0,
      avaliacaoSoma: 0, avaliacaoTotal: 0, jovens: 0, rankingPontos: [],
      treinos: {}, queroIr: {}, codigosHash: {}, convitesHash: {},
      enqueteId: (V.estado && V.estado.enquete && V.estado.enquete.id) || "",
      melhorId: (V.estado && V.estado.melhorJogador
        && V.estado.melhorJogador.id) || "",
      atualizadoEm: Date.now() });
    delete ag.codigos; delete ag.convites; delete ag.torcida;
    for (const u of usuarios || []) {
      const d = normalizarMeu(u.dados || {}, V.estado);
      ag.jovens++;
      if (votoContaEnquete(d)) ag.votosEnquete[d.votoEnquete] =
        (ag.votosEnquete[d.votoEnquete] || 0) + 1;
      if (votoContaMelhor(d)) ag.votoMelhor[d.votoMelhor] =
        (ag.votoMelhor[d.votoMelhor] || 0) + 1;
      ag.torcidaTotal += d.torcida || 0;
      if (d.avaliacao > 0) { ag.avaliacaoSoma += d.avaliacao; ag.avaliacaoTotal++; }
      ag.rankingPontos.push({ nome: d.nome || "Sem nome",
        pontos: d.pontos || 0, figurinhas: (d.figurinhas || []).length,
        medalhas: (d.medalhas || []).length });
      for (const [tid, r] of Object.entries(d.treinoRespostas || {})) {
        ag.treinos[tid] = ag.treinos[tid] || { sim: 0, nao: 0 };
        if (r === "sim" || r === "nao") ag.treinos[tid][r]++;
      }
      for (const evId of d.queroIr || []) ag.queroIr[evId] = (ag.queroIr[evId] || 0) + 1;
      const cod = normalizarCodigoConvite(d.codigoConviteAmigo);
      if (cod) ag.codigosHash[await hashCodigoAmigo(cod)] =
        d.nome || "Sem nome";
      const por = normalizarCodigoConvite(d.convidadoPor);
      if (por) {
        const h = await hashCodigoAmigo(por);
        (ag.convitesHash[h] = ag.convitesHash[h] || [])
          .push({ nome: d.nome || "Sem nome", ts: d.conviteResgatadoEm || 0 });
      }
    }
    ag.rankingPontos.sort((a, b) => b.pontos - a.pontos);
    /* presença: total do mês + ranking do mês (só nome e contagem;
       os dias de cada um ficam no espelho privado presenca_{uid}).
       Sem presenças em memória (não-admin), preserva o anterior. */
    ag.mes = hojeISO().slice(0, 7);
    const presencas = (V.estado && V.estado.presencas) || {};
    if (Object.keys(presencas).length || ehAdmin()) {
      /* por identidade (uid/registro antigo), homônimo separado;
         uid nunca vai para os agregados, só nome + contagem */
      const ranking = rankingPresencaDe(presencas, ag.mes);
      ag.presencasMes = ranking.reduce((s, p) => s + p.qtd, 0);
      ag.rankingPresenca = ranking.slice(0, 20)
        .map(p => ({ nome: p.nome, presencas: p.qtd }));
    }
    return agregadosParaPublicar(ag, V.estado);
  }
  async function publicarAgregados() {
    if (!ehAdmin() || !V.usuarios) return false;
    V.agregados = await calcularAgregados(V.usuarios);
    try {
      await dbSet(`regioes/${regiaoId()}/v27/agregados`,
        { json: JSON.stringify(agregadosParaPublicar(V.agregados, V.estado)),
          atualizadoEm: Date.now() });
      return true;
    } catch (e) { return false; }
  }
  /* delta do próprio documento nos agregados (sem reler todo mundo).
     "antes" é a foto de antes da mudança (V.meuBase), não o documento
     já mexido — senão o delta nunca aparece na tela. */
  async function ajustarAgregadosProprio(antes, depois) {
    if (!V.agregados || DEMO) return;
    const ag = V.agregados;
    ag.votosEnquete = ag.votosEnquete || [];
    ag.votoMelhor = ag.votoMelhor || {};
    ag.treinos = ag.treinos || {};
    ag.queroIr = ag.queroIr || {};
    ag.codigosHash = ag.codigosHash || {};
    ag.convitesHash = ag.convitesHash || {};
    const somar = (obj, chave, delta) => {
      if (!chave && chave !== 0) return;
      obj[chave] = Math.max(0, (obj[chave] || 0) + delta);
    };
    const antesEnquete = votoContaEnquete(antes) ? antes.votoEnquete : -1;
    const depoisEnquete = votoContaEnquete(depois) ? depois.votoEnquete : -1;
    if (antesEnquete !== depoisEnquete) {
      if (antesEnquete >= 0) somar(ag.votosEnquete, antesEnquete, -1);
      if (depoisEnquete >= 0) somar(ag.votosEnquete, depoisEnquete, 1);
    }
    const antesMelhor = votoContaMelhor(antes) ? antes.votoMelhor : "";
    const depoisMelhor = votoContaMelhor(depois) ? depois.votoMelhor : "";
    if (antesMelhor !== depoisMelhor) {
      somar(ag.votoMelhor, antesMelhor, -1);
      somar(ag.votoMelhor, depoisMelhor, 1);
    }
    ag.torcidaTotal = Math.max(0, (ag.torcidaTotal || 0)
      + (depois.torcida || 0) - (antes.torcida || 0));
    if ((antes.avaliacao || 0) !== (depois.avaliacao || 0)) {
      if (antes.avaliacao > 0) { ag.avaliacaoSoma -= antes.avaliacao; ag.avaliacaoTotal--; }
      if (depois.avaliacao > 0) { ag.avaliacaoSoma += depois.avaliacao; ag.avaliacaoTotal++; }
      ag.avaliacaoSoma = Math.max(0, ag.avaliacaoSoma || 0);
      ag.avaliacaoTotal = Math.max(0, ag.avaliacaoTotal || 0);
    }
    const treinosAntes = antes.treinoRespostas || {}, treinosDepois = depois.treinoRespostas || {};
    for (const tid of new Set([...Object.keys(treinosAntes), ...Object.keys(treinosDepois)])) {
      if (treinosAntes[tid] === treinosDepois[tid]) continue;
      ag.treinos[tid] = ag.treinos[tid] || { sim: 0, nao: 0 };
      if (treinosAntes[tid] === "sim" || treinosAntes[tid] === "nao")
        ag.treinos[tid][treinosAntes[tid]] =
          Math.max(0, (ag.treinos[tid][treinosAntes[tid]] || 0) - 1);
      if (treinosDepois[tid] === "sim" || treinosDepois[tid] === "nao")
        ag.treinos[tid][treinosDepois[tid]] =
          (ag.treinos[tid][treinosDepois[tid]] || 0) + 1;
    }
    const qiAntes = new Set(antes.queroIr || []), qiDepois = new Set(depois.queroIr || []);
    qiAntes.forEach(idEv => { if (!qiDepois.has(idEv)) somar(ag.queroIr, idEv, -1); });
    qiDepois.forEach(idEv => { if (!qiAntes.has(idEv)) somar(ag.queroIr, idEv, 1); });
    ag.rankingPontos = ag.rankingPontos || [];
    const nomeAntes = antes.nome || meuNome();
    let i = ag.rankingPontos.findIndex(r =>
      slug(r.nome || "") === slug(nomeAntes)
      && (r.pontos || 0) === (antes.pontos || 0));
    if (i < 0) i = ag.rankingPontos.findIndex(r =>
      slug(r.nome || "") === slug(nomeAntes));
    const entrada = { nome: depois.nome || meuNome(),
      pontos: depois.pontos || 0, figurinhas: (depois.figurinhas || []).length,
      medalhas: (depois.medalhas || []).length };
    if (i >= 0) ag.rankingPontos[i] = entrada;
    else { ag.rankingPontos.push(entrada); ag.jovens = (ag.jovens || 0) + 1; }
    ag.rankingPontos.sort((a, b) => b.pontos - a.pontos);
    const cod = normalizarCodigoConvite(depois.codigoConviteAmigo);
    if (cod) ag.codigosHash[await hashCodigoAmigo(cod)] = entrada.nome;
    if (normalizarCodigoConvite(antes.convidadoPor)
        !== normalizarCodigoConvite(depois.convidadoPor)
        && depois.convidadoPor) {
      const h = await hashCodigoAmigo(depois.convidadoPor);
      const lista = ag.convitesHash[h] = ag.convitesHash[h] || [];
      if (!lista.some(a => slug(a.nome || "") === slug(entrada.nome)))
        lista.push({ nome: entrada.nome, ts: depois.conviteResgatadoEm || Date.now() });
    }
    delete ag.codigos; delete ag.convites;
    ag.atualizadoEm = Date.now();
    /* modelo da central: agregados só líder/ADM escreve; para os
       outros o delta vale só nesta tela até o admin recalcular */
    if (!ehAdmin()) return;
    try {
      await dbSet(`regioes/${regiaoId()}/v27/agregados`,
        { json: JSON.stringify(agregadosParaPublicar(ag, V.estado)),
          atualizadoEm: ag.atualizadoEm });
    } catch (e) { /* agregado é economia: líder recalcula depois */ }
  }

  /* ---------------- carregar / salvar ---------------- */
  async function carregar(forcar) {
    const id = regiaoId();
    if (!id || !uid()) return false;
    if (!forcar && V.estado && V.regiaoCarregada === id) return true;
    if (V.carregando) return V.carregando;
    V.carregando = (async () => {
      try {
        if (DEMO) semearDemo(id);
        let falhou = false;
        const buscar = caminho => dbGet(caminho)
          .catch(() => { falhou = true; return null; });
        const [docEstado, docMeu, docAgregados, docLideranca,
            docMinhaPresenca] = await Promise.all([
          buscar(`regioes/${id}/v27/estado`),
          buscar(`regioes/${id}/v27/u_${uid()}`),
          buscar(`regioes/${id}/v27/agregados`),
          ehAdmin() ? buscar(`regioes/${id}/v27/lideranca`)
            : Promise.resolve(null),
          buscar(`regioes/${id}/v27/presenca_${uid()}`),
        ]);
        const espelhoPresenca = lerJsonDoc(docMinhaPresenca);
        V.temEspelhoPresenca = !!(espelhoPresenca
          && Array.isArray(espelhoPresenca.dias));
        if (V.temEspelhoPresenca)
          V.minhasPresencasDias = espelhoPresenca.dias;
        V.estadoRev = Number(docEstado && docEstado.rev) || 0;
        /* offline: usa a cópia guardada neste aparelho (v2.8) */
        const cache = (falhou || !navigator.onLine) ? lerCacheLocal(id) : null;
        V.estado = normalizarEstado(lerJsonDoc(docEstado)
          || (cache && cache.estado));
        /* presenças/espera completa/medalhas moram em v27/lideranca
           (só liderança lê); no estado público fica só o resumo da
           espera (nome/modalidade/gênero), coerente p/ todo mundo */
        const lidBruto = lerJsonDoc(docLideranca);
        if (ehAdmin() && lidBruto) {
          const lid = normalizarEstado(Object.assign({},
            V.estado, lidBruto));
          V.estado.presencas = lid.presencas;
          if (Array.isArray(lidBruto.espera)) V.estado.espera = lid.espera;
          for (const chave of ["quiz", "quemSouEu", "missao",
              "medalhasCodigos"])
            if (lidBruto[chave]) V.estado[chave] = lid[chave];
        }
        if (!ehAdmin() && !DEMO) {
          V.estado.presencas = {};
          delete V.estado.medalhasCodigos;
          for (const chave of ["quiz", "quemSouEu"])
            if (V.estado[chave]) {
              delete V.estado[chave].resposta;
              delete V.estado[chave].correta;
            }
        }
        V.agregados = normalizarAgregados(lerJsonDoc(docAgregados),
          V.estado) || V.agregados;
        V.meu = normalizarMeu(lerJsonDoc(docMeu)
          || (cache && cache.meu), V.estado);
        if (!V.meu.nome) V.meu.nome = meuNome();
        V.meuCodigoHash = V.meu.codigoConviteAmigo
          ? await hashCodigoAmigo(V.meu.codigoConviteAmigo) : "";
        V.regiaoCarregada = id;
        /* tabela de pontos do ano: zera em janeiro, com aviso */
        const anoAtual = new Date().getFullYear();
        if (V.meu.ano && V.meu.ano < anoAtual && (V.meu.pontos > 0)) {
          V.meu.pontos = 0; V.meu.ano = anoAtual;
          toast("Novo ano: a tabela de pontos zerou para todo mundo. Bora pontuar de novo!");
          salvarMeu().catch(() => {});
        } else if (!V.meu.ano) V.meu.ano = anoAtual;
        /* limpeza com aviso: galeria > 30 dias, campeões > 1 ano */
        const antesG = V.estado.galeria.length, antesC = V.estado.campeoes.length;
        V.estado.galeria = V.estado.galeria.filter(f => !f.ts || Date.now() - f.ts < 30 * DIA);
        V.estado.campeoes = V.estado.campeoes.filter(c => !c.ts || Date.now() - c.ts < 365 * DIA);
        if ((V.estado.galeria.length < antesG || V.estado.campeoes.length < antesC) && ehAdmin()) {
          toast("Limpeza automática: fotos da galeria com mais de 30 dias e campeões com mais de 1 ano foram apagados.");
          salvarEstado().catch(() => {});
        }
        /* recado aprovado/recusado pelo líder: limpa o pendente do meu
           documento (o líder não escreve no documento da pessoa; a
           recusa viaja como hash em muralRecusados, sem uid/texto) */
        if (V.meu.muralPendente && (V.estado.mural || []).some(m =>
            m.texto === V.meu.muralPendente.texto && norm(m.nome) === norm(meuNome()))) {
          V.meu.muralPendente = null;
          salvarMeu().catch(() => {});
          toast("Seu recado foi aprovado e já está no mural!");
        } else if (V.meu.muralPendente
            && (V.estado.muralRecusados || []).length) {
          const h = await sha256("mural-recusado:" + uid() + ":"
            + V.meu.muralPendente.texto + ":"
            + (V.meu.muralPendente.ts || 0));
          if (V.estado.muralRecusados.some(r => r.hash === h)) {
            V.meu.muralPendente = null;
            salvarMeu().catch(() => {});
            toast("Seu recado não foi aprovado pelo líder. Você já pode escrever outro.");
          }
        }
        V.estadoBase = JSON.parse(JSON.stringify(V.estado));
        V.meuBase = JSON.parse(JSON.stringify(V.meu));
        guardarCacheLocal();
        return true;
      } catch (e) {
        const cache = lerCacheLocal(id);
        V.estado = V.estado || normalizarEstado(cache && cache.estado);
        V.meu = V.meu || normalizarMeu(cache && cache.meu, V.estado);
        return false;
      } finally { V.carregando = null; }
    })();
    return V.carregando;
  }
  /* Mescla de coleção da liderança (presenças/medalhas = mapa;
     espera = lista por id): o que outro ADM/app gravou depois que eu
     carreguei é preservado; minha edição/remoção vale só onde o
     fresco continua igual à minha base. Ninguém apaga o outro. */
  function mesclarMapaLideranca(base, local, fresco) {
    const saida = Object.assign({}, fresco || {});
    const b = base || {}, l = local || {}, f = fresco || {};
    for (const chave of new Set([...Object.keys(b), ...Object.keys(l)])) {
      const mudouLocal = JSON.stringify(l[chave]) !== JSON.stringify(b[chave]);
      if (!mudouLocal) continue;
      const frescoMudou = JSON.stringify(f[chave]) !== JSON.stringify(b[chave]);
      if (l[chave] === undefined) {
        if (!frescoMudou) delete saida[chave];  /* removi e ninguém mexeu */
      } else if (!frescoMudou || JSON.stringify(f[chave]) === JSON.stringify(l[chave])) {
        saida[chave] = l[chave];
      }
      /* os dois mexeram na mesma chave: preserva o fresco */
    }
    return saida;
  }
  function mesclarEspera(base, local, fresco) {
    const chaveDe = e => String(e.id || idEstavel("e",
      [e.nome, e.modalidade, e.genero]));
    const mapaBase = new Map((base || []).map(e => [chaveDe(e), e]));
    const mapaLocal = new Map((local || []).map(e => [chaveDe(e), e]));
    const saida = new Map((fresco || []).map(e => [chaveDe(e), e]));
    for (const [chave, item] of mapaLocal) {
      const frescoItem = saida.get(chave);
      if (!frescoItem
          || JSON.stringify(frescoItem) === JSON.stringify(mapaBase.get(chave)))
        saida.set(chave, item);
    }
    for (const chave of mapaBase.keys()) {
      if (!mapaLocal.has(chave) && saida.has(chave)
          && JSON.stringify(saida.get(chave))
            === JSON.stringify(mapaBase.get(chave)))
        saida.delete(chave);
    }
    return [...saida.values()];
  }
  async function salvarEstado() {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return false; }
    if (JSON.stringify(V.estado).length > 880000) {
      toast("Ficou grande demais para a central. Apague fotos antigas da galeria e tente de novo.");
      return false;
    }
    try {
      /* Antes de gravar, relê estado E liderança: se outro ADM/app
         mexeu desde que carreguei, mescla só o que EU mudei sobre a
         versão fresca. Presenças, espera e códigos de medalha são
         mesclados item a item — salvar outra coisa nunca apaga
         presença/espera/medalha gravada por outra pessoa. */
      const [docAtual, docLidAtual] = await Promise.all([
        dbGet(`regioes/${regiaoId()}/v27/estado`).catch(() => null),
        dbGet(`regioes/${regiaoId()}/v27/lideranca`).catch(() => null),
      ]);
      const revAtual = Number(docAtual && docAtual.rev) || 0;
      const base = V.estadoBase || {};
      let mesclou = false;
      if (docAtual) {
        const fresco = normalizarEstado(lerJsonDoc(docAtual));
        const chavesLideranca = new Set(["presencas", "espera",
          "medalhasCodigos", "quiz", "quemSouEu", "missao"]);
        for (const chave of Object.keys(V.estado)) {
          if (chavesLideranca.has(chave)) continue;
          if (JSON.stringify(V.estado[chave]) !== JSON.stringify(base[chave])) {
            fresco[chave] = V.estado[chave];
          } else if (JSON.stringify(fresco[chave])
              !== JSON.stringify(base[chave])) {
            mesclou = true;   /* fresco diferente do que eu carreguei */
          }
        }
        /* recusa de mural: união, nunca perde recusa de outro ADM */
        const recusados = new Map();
        for (const r of [].concat(fresco.muralRecusados || [],
            V.estado.muralRecusados || []))
          if (r && r.hash) recusados.set(r.hash, r);
        fresco.muralRecusados = [...recusados.values()].slice(-100);
        for (const chave of chavesLideranca) fresco[chave] = V.estado[chave];
        V.estado = fresco;
        V.estadoRev = Math.max(V.estadoRev, revAtual);
      }
      const lidFrescoBruto = lerJsonDoc(docLidAtual);
      if (lidFrescoBruto) {
        const lidFresco = normalizarEstado(Object.assign({},
          V.estado, lidFrescoBruto));
        const presencasAntes = JSON.stringify(V.estado.presencas || {});
        V.estado.presencas = mesclarMapaLideranca(base.presencas,
          V.estado.presencas, lidFresco.presencas);
        if (JSON.stringify(V.estado.presencas) !== presencasAntes)
          mesclou = true;
        if (Array.isArray(lidFrescoBruto.espera)) {
          const esperaAntes = JSON.stringify(V.estado.espera || []);
          V.estado.espera = mesclarEspera(base.espera,
            V.estado.espera, lidFresco.espera);
          if (JSON.stringify(V.estado.espera) !== esperaAntes)
            mesclou = true;
        }
        const medalhasAntes = JSON.stringify(V.estado.medalhasCodigos || {});
        V.estado.medalhasCodigos = mesclarMapaLideranca(
          base.medalhasCodigos, V.estado.medalhasCodigos,
          lidFresco.medalhasCodigos);
        if (JSON.stringify(V.estado.medalhasCodigos) !== medalhasAntes)
          mesclou = true;
        for (const chave of ["quiz", "quemSouEu", "missao"]) {
          const mudei = JSON.stringify(V.estado[chave])
            !== JSON.stringify(base[chave]);
          if (!mudei && lidFrescoBruto[chave]
              && JSON.stringify(lidFresco[chave])
                !== JSON.stringify(V.estado[chave])) {
            V.estado[chave] = lidFresco[chave];
            mesclou = true;
          }
        }
      }
      if (mesclou)
        toast("Outro ADM/app alterou as novidades agora há pouco: juntei as alterações sem apagar nada.");
      const presencasMudaram = JSON.stringify(V.estado.presencas || {})
        !== JSON.stringify(base.presencas || {});
      const novaRev = V.estadoRev + 1;
      await dbSet(`regioes/${regiaoId()}/v27/lideranca`,
        { json: JSON.stringify({ presencas: V.estado.presencas || {},
            espera: V.estado.espera || [], quiz: V.estado.quiz || null,
            quemSouEu: V.estado.quemSouEu || null,
            missao: V.estado.missao || null,
            medalhasCodigos: V.estado.medalhasCodigos || {} }),
          atualizadoEm: Date.now() });
      if (presencasMudaram) await espelharPresencas();
      const estadoPublico = JSON.parse(JSON.stringify(V.estado));
      estadoPublico.presencas = {};
      /* espera pública coerente: resumo (nome/modalidade/gênero) p/
         todo mundo ver a lista; id/ts ficam só na liderança */
      estadoPublico.espera = (V.estado.espera || []).map(e => ({
        nome: e.nome, modalidade: e.modalidade, genero: e.genero,
        ...(e.avisoVagaEm ? { avisoVagaEm: e.avisoVagaEm } : {}) }));
      for (const chave of ["quiz", "quemSouEu"]) {
        const d = estadoPublico[chave];
        if (!d) continue;
        const pura = d.resposta
          || (d.opcoes && d.correta !== undefined && d.correta !== null
              ? d.opcoes[d.correta] : "");
        if (pura) d.respostaHash = await sha256("resposta:" + slug(pura));
        delete d.resposta; delete d.correta;
      }
      /* Missão secreta: a descrição precisa chegar ao membro p/ ele
         cumprir e o app antigo lê dela no estado — sem servidor não
         há como revelar só p/ quem clica sem quebrar o app (hash não
         revela texto). Fica no estado de membros (visitante e cache
         local não recebem); registrado em CENTRAL.md. */
      if (estadoPublico.medalhasCodigos) {
        estadoPublico.medalhasHashes = {};
        for (const [cod, med] of
            Object.entries(estadoPublico.medalhasCodigos))
          estadoPublico.medalhasHashes[
            await sha256("medalha:" + cod.trim().toUpperCase())] = med;
        delete estadoPublico.medalhasCodigos;
      }
      await dbSet(`regioes/${regiaoId()}/v27/estado`,
        { json: JSON.stringify(estadoPublico), rev: novaRev, atualizadoEm: Date.now() });
      V.estadoRev = novaRev;
      V.estadoBase = JSON.parse(JSON.stringify(V.estado));
    } catch (e) {
      guardarCacheLocal();
      toast(navigator.onLine
        ? "Não consegui salvar na central agora. Ficou guardado neste aparelho."
        : "Sem internet: ficou guardado neste aparelho e sobe quando a internet voltar.");
      return false;
    }
    guardarCacheLocal();
    return true;
  }
  async function salvarMeu() {
    if (!uid()) return false;
    const antesMeu = JSON.parse(JSON.stringify(V.meuBase || V.meu || {}));
    V.meu.nome = meuNome() || V.meu.nome;
    if (V.usuarios) {
      const i = V.usuarios.findIndex(u => u.uid === uid());
      if (i >= 0) V.usuarios[i].dados = JSON.parse(JSON.stringify(V.meu));
      else V.usuarios.push({ uid: uid(), dados: JSON.parse(JSON.stringify(V.meu)) });
    }
    try {
      await dbSet(`regioes/${regiaoId()}/v27/u_${uid()}`,
        { json: JSON.stringify(V.meu), atualizadoEm: Date.now() });
      LS.del("v28MeuPendente");
      await ajustarAgregadosProprio(antesMeu, V.meu).catch(() => {});
      V.meuBase = JSON.parse(JSON.stringify(V.meu));
    } catch (e) {
      /* offline: guarda no aparelho e tenta subir quando voltar (v2.8) */
      LS.set("v28MeuPendente", { regiaoId: regiaoId(), ts: Date.now() });
      /* delta local já vale na tela (totais certos offline); a base
         avança para não contar duas vezes quando subir */
      await ajustarAgregadosProprio(antesMeu, V.meu).catch(() => {});
      V.meuBase = JSON.parse(JSON.stringify(V.meu));
      guardarCacheLocal();
      return false;
    }
    guardarCacheLocal();
    return true;
  }
  /* documentos de todas as pessoas da região (votos, pontos, aprovações).
     Cache de 2 min para não pesar na central gratuita. */
  async function carregarUsuarios(forcar) {
    /* documento u_* de outra pessoa é só do líder/ADM (regra da central
       também fecha a leitura): usuário comum não lista ninguém e usa
       os totais prontos de v27/agregados. DEMO é dado de exemplo. */
    if (!ehAdmin() && !DEMO) {
      V.usuarios = (V.meu && uid()) ? [{ uid: uid(), dados: V.meu }] : [];
      V.usuariosRegiao = regiaoId();
      return V.usuarios;
    }
    if (!forcar && V.usuarios && V.usuariosRegiao === regiaoId()
        && Date.now() - V.usuariosEm < 120000) return V.usuarios;
    try {
      const docs = await dbList(`regioes/${regiaoId()}/v27`);
      V.usuarios = docs.filter(d => d._id && d._id.startsWith("u_"))
        .map(d => ({ uid: d._id.slice(2),
          dados: normalizarMeu(lerJsonDoc(d), V.estado) }));
      if (ehAdmin()) {
        V.espelhosPresenca = {};
        for (const d of docs.filter(x => x._id
            && x._id.startsWith("presenca_"))) {
          const espelho = lerJsonDoc(d) || {};
          V.espelhosPresenca[d._id.slice(9)] = {
            nome: espelho.nome || "",
            dias: Array.isArray(espelho.dias) ? espelho.dias : [] };
        }
      }
      if (uid() && !V.usuarios.some(u => u.uid === uid()) && V.meu) {
        V.usuarios.push({ uid: uid(), dados: V.meu });
      }
      V.usuariosEm = Date.now();
      V.usuariosRegiao = regiaoId();
      guardarCacheLocal();
      /* líder/ADM que já listou todo mundo semeia/corrige os agregados */
      if (ehAdmin()) publicarAgregados().catch(() => {});
    } catch (e) {
      /* offline/sem permissão: não usa documento de outra pessoa
         guardado no aparelho (não guardamos mais); fica o que já
         estava em memória nesta visita de líder/ADM */
      V.usuarios = V.usuarios || [];
    }
    return V.usuarios;
  }

  function rankingPontos() {
    if (V.agregados && (V.agregados.rankingPontos || []).length)
      return V.agregados.rankingPontos.slice()
        .sort((a, b) => (b.pontos || 0) - (a.pontos || 0));
    return (V.usuarios || []).map(u => ({
        nome: u.dados.nome || "Sem nome", pontos: u.dados.pontos || 0,
        figurinhas: (u.dados.figurinhas || []).length,
        medalhas: (u.dados.medalhas || []).length }))
      .sort((a, b) => b.pontos - a.pontos);
  }
  /* ---------------- pontos, nível, figurinhas, medalhas ---------------- */
  function nivelDe(pontos) {
    if (pontos >= 300) return { nome: "Ouro", classe: "v27-nivel-ouro", falta: 0 };
    if (pontos >= 100) return { nome: "Prata", classe: "v27-nivel-prata", falta: 300 - pontos, proximo: "Ouro" };
    return { nome: "Bronze", classe: "v27-nivel-bronze", falta: 100 - pontos, proximo: "Prata" };
  }
  function raridadeDe(codigo) {
    if (codigo.startsWith("camp:") || codigo.startsWith("esp:dourada")) return "dourada";
    if (codigo.startsWith("esp:") || codigo.startsWith("jogador:")) return "rara";
    return "comum";
  }
  function tituloFigurinha(codigo) {
    if (codigo.startsWith("mod:")) return codigo.slice(4);
    if (codigo.startsWith("jogador:")) return codigo.slice(8);
    if (codigo.startsWith("camp:")) {
      const c = (V.estado.campeoes || []).find(x => "camp:" + x.id === codigo);
      return c ? "Campeão: " + c.nome : "Figurinha de campeão";
    }
    const nomes = {
      "esp:quiz": "Quiz bíblico", "esp:quem": "Quem sou eu?",
      "esp:desafio": "Desafio da semana", "esp:missao": "Missão secreta",
      "esp:dourada-palpite": "Palpite certeiro",
      "esp:convite": "Entrei pelo convite de um amigo",
      "esp:amigos": "Desafio dos amigos",
    };
    const base = codigo.replace(/-\d{4}-S\d{2}$/, "");
    return nomes[base] || "Figurinha especial";
  }
  /* histórico pessoal (v2.8): fica no meu documento, máx. 100 registros */
  function registrarHistorico(tipo, texto) {
    if (!V.meu) return;
    if (!Array.isArray(V.meu.historico)) V.meu.historico = [];
    V.meu.historico.push({ ts: Date.now(), tipo: tipo || "geral", texto: String(texto || "") });
    if (V.meu.historico.length > 100) {
      V.meu.historico = V.meu.historico.slice(-100);
    }
  }
  function ganharFigurinha(codigo) {
    if (!V.meu.figurinhas.includes(codigo)) {
      V.meu.figurinhas.push(codigo);
      return true;
    }
    return false;
  }
  /* prêmio de atividade: pontos + figurinha especial da semana e,
     se ainda faltar, uma de modalidade que a pessoa não tem.
     Trava de clique duplo (V.premiando) + chave idempotente gravada
     em meu.premios: o mesmo prêmio nunca pontua duas vezes, nem se a
     liderança editar/republicar a atividade na mesma semana. */
  async function premiar(pontos, codigoEspecial, mensagem, chavePremio) {
    if (V.premiando) return false;
    V.meu.premios = V.meu.premios || [];
    if (chavePremio && V.meu.premios.includes(chavePremio)) return false;
    V.premiando = true;
    try {
      if (chavePremio) V.meu.premios.push(chavePremio);
      V.meu.pontos = (V.meu.pontos || 0) + pontos;
      const novas = [];
      if (codigoEspecial && ganharFigurinha(codigoEspecial)) novas.push(codigoEspecial);
      const faltam = (window.MODALIDADES || []).map(m => "mod:" + m.nome)
        .filter(c => !V.meu.figurinhas.includes(c));
      if (faltam.length && Math.random() < 0.7) {
        const sorteada = faltam[Math.floor(Math.random() * faltam.length)];
        if (ganharFigurinha(sorteada)) novas.push(sorteada);
      }
      registrarHistorico("pontos", (mensagem || "Parabéns!") + " +" + pontos + " pontos"
        + (novas.length ? " e figurinha: " + novas.map(tituloFigurinha).join(", ") : ""));
      await salvarMeu();
      toast((mensagem || "Parabéns!") + " +" + pontos + " pontos"
        + (novas.length ? " e figurinha nova no álbum: "
          + novas.map(tituloFigurinha).join(", ") + "!" : "!"));
      return true;
    } finally { V.premiando = false; }
  }

  /* ---------------- formulário genérico (modal) ---------------- */
  function formV27(titulo, campos, aoSalvar) {
    abrirModal(`<h2>${esc(titulo)}</h2>` + campos.map(c => {
      const valor = c.valor === undefined || c.valor === null ? "" : c.valor;
      if (c.tipo === "select") {
        return `<label class="rotulo">${esc(c.rotulo)}</label>
          <select class="campo" id="v27f-${c.id}">${(c.opcoes || []).map(o =>
            `<option value="${esc(o)}" ${String(o) === String(valor) ? "selected" : ""}>${esc(o) || "—"}</option>`).join("")}</select>`;
      }
      if (c.tipo === "textarea") {
        return `<label class="rotulo">${esc(c.rotulo)}</label>
          <textarea class="campo" id="v27f-${c.id}" rows="${c.linhas || 3}"
            placeholder="${esc(c.placeholder || "")}">${esc(valor)}</textarea>`;
      }
      return `<label class="rotulo">${esc(c.rotulo)}</label>
        <input class="campo" id="v27f-${c.id}" type="${c.tipo || "text"}"
          value="${esc(valor)}" placeholder="${esc(c.placeholder || "")}">`;
    }).join("")
      + `<button class="btn" id="v27f-salvar">Salvar</button>
         <button class="btn branco" id="v27f-cancelar">Cancelar</button>`);
    $("#v27f-cancelar").onclick = fecharModal;
    $("#v27f-salvar").onclick = async ev => {
      if (ev.target.disabled) return;
      ev.target.disabled = true;
      const valores = {};
      for (const c of campos) {
        const el = $("#v27f-" + c.id);
        valores[c.id] = c.tipo === "number" ? Number(el.value) || 0 : el.value.trim();
      }
      fecharModal();
      await aoSalvar(valores);
    };
  }
  function confirmarExcluir(oque, aoConfirmar) {
    if (typeof confirmar === "function") {
      confirmar("Excluir " + oque + "?", "Isso apaga para todo mundo da região.", aoConfirmar);
    } else if (window.confirm("Excluir " + oque + "?")) aoConfirmar();
  }
  /* Função de liderança só aparece no Organizar (área ADM), nunca
     nas telas públicas das Novidades — nem para quem é líder/ADM. */
  const emOrganizar = () => V.telaV27 === "admin";
  const botoesAdminItem = (acaoEditar, acaoExcluir, id) =>
    (ehAdmin() && emOrganizar())
    ? `<div class="v27-linha-acoes">
         <button class="btn pequeno claro" data-v27="${acaoEditar}" data-id="${esc(id)}">Editar</button>
         <button class="btn pequeno perigo" data-v27="${acaoExcluir}" data-id="${esc(id)}">Excluir</button>
       </div>` : "";
  const botaoNovoAdmin = (acao, rotulo) => (ehAdmin() && emOrganizar())
    ? `<button class="btn" data-v27="${acao}">${icone("add")} ${esc(rotulo)}</button>` : "";
  /* Ações só de líder/ADM/dono nas Novidades: os botões nem aparecem
     para usuário comum (ehAdmin() nas telas) e, se um botão for
     injetado na tela, a ação não roda. A trava de verdade é a central
     (firestore.rules: v27/estado e v27/agregados só podeAdministrar
     escreve) + salvarEstado(), que também confere ehAdmin(). */
  const ACOES_ADMIN = new Set([
    "evento-novo", "evento-editar", "evento-excluir",
    "treino-novo", "treino-editar", "treino-excluir",
    "amistoso-novo", "amistoso-editar", "amistoso-excluir",
    "espera-adicionar", "espera-remover",
    "resultado-novo", "resultado-editar", "resultado-excluir",
    "sumula-nova", "sumula-editar", "sumula-excluir",
    "enquete-editar", "enquete-excluir", "melhor-editar", "melhor-excluir",
    "campeao-atual", "campeao-novo", "campeao-excluir",
    "foto-dia", "foto-dia-remover", "mural-excluir", "mural-aprovar",
    "mural-recusar", "galeria-adicionar", "galeria-excluir",
    "quiz-editar", "quiz-excluir", "quem-editar", "quem-excluir",
    "desafio-editar", "desafio-excluir", "missao-editar", "missao-excluir",
    "time-editar", "time-outra", "lider-whats",
    "versiculo", "torneio-data", "torneio-data-remover",
    "medalha-nova", "medalha-excluir", "limpeza-velhos",
    "exportar-csv", "exportar-vcard", "espera-aprovar-pedido",
    "agenda-novo", "agenda-editar", "agenda-excluir",
    "ranking-publicar",
  ]);
  /* liga botões data-v27="acao" da tela atual */
  function ligarAcoes(acoes) {
    tela.querySelectorAll("[data-v27]").forEach(b => {
      b.onclick = ev => {
        if (ACOES_ADMIN.has(b.dataset.v27) && !ehAdmin()) {
          toast("Só líder/ADM pode alterar isso.");
          return;
        }
        const fn = acoes[b.dataset.v27];
        if (!fn) return;
        if (b.dataset.v27Ocupado) return;   /* clique duplo não repete */
        b.dataset.v27Ocupado = "1";
        Promise.resolve(fn(b.dataset.id || "", b, ev))
          .catch(() => {})
          .finally(() => { delete b.dataset.v27Ocupado; });
      };
    });
  }
  function cabecalho(titulo, sub, selo) {
    return `<div class="faixa"><button type="button" class="seta-voltar"
      aria-label="Voltar" title="Voltar" onclick="V27.voltar()">${icone("arrow_back")}</button>
      <div class="cresce"><h2>${tituloHtml(titulo)}</h2><p>${esc(sub)}</p></div>
      ${selo ? `<span class="selo">${esc(selo)}</span>` : ""}</div>`;
  }
  /* Rolagem por tela das Novidades: redesenhar a MESMA tela (apagar,
     salvar, sincronizar) mantém onde a pessoa estava; voltar restaura
     a posição do destino; tela nova abre no topo. Igual ao app. */
  const rolagemPorTelaV27 = {};
  let rolagemGuardadaV27 = null;
  function abrirTela(nome, html) {
    limparTimers();
    const jaEstavaV27 = S.telaAtual === "v27" && V.telaV27;
    const mesmaTela = jaEstavaV27 && V.telaV27 === nome;
    const carregando = html.indexOf("Buscando as novidades") >= 0;
    let restaurar = 0;
    if (mesmaTela) {
      /* não sobrescreve a posição guardada com o valor encolhido
         da tela curta de "carregando" (página curta limita a
         rolagem e o scrollY cai sozinho) */
      if (window.scrollY > 0
          && (rolagemGuardadaV27 == null
            || window.scrollY > rolagemGuardadaV27))
        rolagemGuardadaV27 = window.scrollY;
      restaurar = rolagemGuardadaV27 || 0;
      if (!carregando) rolagemGuardadaV27 = null;
    } else {
      if (jaEstavaV27) rolagemPorTelaV27[V.telaV27] = window.scrollY;
      rolagemGuardadaV27 = null;
      if (window.__v27Voltando && rolagemPorTelaV27[nome] > 0) {
        restaurar = rolagemPorTelaV27[nome];
        /* a tela curta de "carregando" encolhe a página e perderia
           a posição: guarda para restaurar no conteúdo de verdade */
        if (carregando) rolagemGuardadaV27 = restaurar;
      }
    }
    V.telaV27 = nome;
    S.telaAtual = "v27";
    /* cada tela das Novidades ganha entrada no histórico: o voltar
       do navegador anda tela a tela até o hub e depois ao início
       (redesenho da mesma tela não empilha entrada nova) */
    if (jaEstavaV27 && !mesmaTela && !window.__v27Voltando) {
      try { history.pushState({ v27: nome }, ""); } catch (e) {}
    }
    if (typeof mostrarTopo === "function") mostrarTopo(true);
    tela.innerHTML = html;
    window.scrollTo(0, restaurar);
    if (restaurar > 0)
      requestAnimationFrame(() => window.scrollTo(0, restaurar));
  }
  const carregandoHtml = titulo => cabecalho(titulo, "Carregando…")
    + `<div class="cartao"><p class="sub">Buscando as novidades da região…</p></div>`;

  /* ---------------- QR Code embutido (sem biblioteca externa) ----------------
     Gerador pequeno: modo byte, correção M, versões 1–6 (cabe o link do
     site com a região). Máscara fixa 0 — qualquer máscara é válida desde
     que a informação de formato combine, e ela é calculada aqui. */
  const QR_TABELA_M = [ /* [totalCodewords, ecPorBloco, blocos, centrosAlinhamento, bitsResto] */
    null,
    [26, 10, 1, [], 0], [44, 16, 1, [6, 18], 7], [70, 26, 1, [6, 22], 7],
    [100, 18, 2, [6, 26], 7], [134, 24, 2, [6, 30], 7], [172, 16, 4, [6, 34], 7],
  ];
  function qrMatriz(texto) {
    const bytes = [...new TextEncoder().encode(texto)];
    let versao = 0;
    for (let v = 1; v <= 6; v++) {
      const [total, ec, blocos] = QR_TABELA_M[v];
      if (bytes.length + 2 <= total - ec * blocos) { versao = v; break; }
    }
    if (!versao) return null;
    const [total, ecPorBloco, nBlocos, centros, bitsResto] = QR_TABELA_M[versao];
    const dadosTotal = total - ecPorBloco * nBlocos;
    /* fluxo de bits: modo 0100 + tamanho (8 bits) + bytes + terminador */
    const bits = [];
    const empurrar = (valor, n) => { for (let i = n - 1; i >= 0; i--) bits.push((valor >> i) & 1); };
    empurrar(0b0100, 4); empurrar(bytes.length, 8);
    bytes.forEach(b => empurrar(b, 8));
    empurrar(0, Math.min(4, dadosTotal * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const dados = [];
    for (let i = 0; i < bits.length; i += 8) {
      dados.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    }
    for (let i = 0; dados.length < dadosTotal; i++) dados.push(i % 2 ? 0x11 : 0xec);
    /* Reed–Solomon em GF(256) com polinômio 0x11d */
    const exp = new Array(512), log = new Array(256);
    for (let i = 0, x = 1; i < 255; i++) {
      exp[i] = x; log[x] = i;
      x <<= 1; if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) exp[i] = exp[i - 255];
    const mul = (a, b) => (a && b) ? exp[log[a] + log[b]] : 0;
    let gerador = [1];
    for (let i = 0; i < ecPorBloco; i++) {
      const novo = new Array(gerador.length + 1).fill(0);
      gerador.forEach((coef, j) => {
        novo[j] ^= coef;
        novo[j + 1] ^= mul(coef, exp[i]);
      });
      gerador = novo;
    }
    const restoEC = bloco => {
      const r = bloco.concat(new Array(ecPorBloco).fill(0));
      for (let i = 0; i < bloco.length; i++) {
        const coef = r[i];
        if (coef) gerador.forEach((g, j) => { r[i + j] ^= mul(g, coef); });
      }
      return r.slice(bloco.length);
    };
    const porBloco = dadosTotal / nBlocos;
    const blocosDados = [], blocosEC = [];
    for (let b = 0; b < nBlocos; b++) {
      const bloco = dados.slice(b * porBloco, (b + 1) * porBloco);
      blocosDados.push(bloco); blocosEC.push(restoEC(bloco));
    }
    const final = [];
    for (let i = 0; i < porBloco; i++) blocosDados.forEach(b => final.push(b[i]));
    for (let i = 0; i < ecPorBloco; i++) blocosEC.forEach(b => final.push(b[i]));
    const bitsFinais = [];
    final.forEach(b => { for (let i = 7; i >= 0; i--) bitsFinais.push((b >> i) & 1); });
    for (let i = 0; i < bitsResto; i++) bitsFinais.push(0);
    /* matriz */
    const n = versao * 4 + 17;
    const mod = Array.from({ length: n }, () => new Array(n).fill(null));
    const por = (x, y, v) => { if (x >= 0 && x < n && y >= 0 && y < n) mod[y][x] = v; };
    const buscador = (x0, y0) => {
      for (let dy = -1; dy <= 7; dy++) for (let dx = -1; dx <= 7; dx++) {
        const dentro = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const preto = dentro && (dx === 0 || dx === 6 || dy === 0 || dy === 6
          || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        por(x0 + dx, y0 + dy, preto ? 1 : 0);
      }
    };
    buscador(0, 0); buscador(n - 7, 0); buscador(0, n - 7);
    for (let i = 8; i < n - 8; i++) { por(i, 6, i % 2 ? 0 : 1); por(6, i, i % 2 ? 0 : 1); }
    for (const cy of centros) for (const cx of centros) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        por(cx + dx, cy + dy, (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) ? 1 : 0);
      }
    }
    por(8, n - 8, 1); /* módulo escuro */
    /* reserva da informação de formato */
    const reservaFormato = [];
    for (let i = 0; i <= 8; i++) { reservaFormato.push([8, i], [i, 8]); }
    for (let i = 0; i < 8; i++) reservaFormato.push([n - 1 - i, 8], [8, n - 1 - i]);
    reservaFormato.forEach(([x, y]) => { if (mod[y] && mod[y][x] === null) mod[y][x] = 0; });
    /* dados em zigue-zague, máscara 0: (linha+coluna) par inverte */
    let idx = 0, subindo = true;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col = 5;
      for (let passo = 0; passo < n; passo++) {
        const linha = subindo ? n - 1 - passo : passo;
        for (const c of [col, col - 1]) {
          if (mod[linha][c] === null) {
            let bit = idx < bitsFinais.length ? bitsFinais[idx++] : 0;
            if ((linha + c) % 2 === 0) bit ^= 1;
            mod[linha][c] = bit;
          }
        }
      }
      subindo = !subindo;
    }
    /* formato: ECC M = 00, máscara 000 -> BCH(15,5) + máscara 0x5412 */
    const dadosFormato = 0b00000;
    let resto = dadosFormato;
    for (let i = 0; i < 10; i++) resto = (resto << 1) ^ (((resto >> 9) & 1) ? 0x537 : 0);
    const formato = ((dadosFormato << 10) | (resto & 0x3ff)) ^ 0x5412;
    const bitF = i => (formato >> i) & 1;
    const posicoes1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],
      [7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    posicoes1.forEach(([x, y], i) => { mod[y][x] = bitF(i); });
    for (let i = 0; i < 8; i++) mod[8][n - 1 - i] = bitF(i);
    for (let i = 8; i < 15; i++) mod[n - 15 + i][8] = bitF(i);
    mod[n - 8][8] = 1;
    return mod;
  }
  function qrCanvas(texto, tamanho) {
    const mod = qrMatriz(texto);
    if (!mod) return null;
    const n = mod.length, margem = 4, celula = Math.floor((tamanho || 520) / (n + margem * 2));
    const lado = celula * (n + margem * 2);
    const c = document.createElement("canvas");
    c.width = lado; c.height = lado;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, lado, lado);
    ctx.fillStyle = "#0b2e1a";
    mod.forEach((linha, y) => linha.forEach((v, x) => {
      if (v) ctx.fillRect((x + margem) * celula, (y + margem) * celula, celula, celula);
    }));
    return c;
  }

  /* ---------------- arte em canvas (gerada no aparelho) ---------------- */
  function fundoGradiente(ctx, w, h, cores) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    cores.forEach((cor, i) => g.addColorStop(i / (cores.length - 1), cor));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const brilho = ctx.createLinearGradient(0, 0, w, h);
    brilho.addColorStop(0.3, "rgba(255,255,255,0)");
    brilho.addColorStop(0.46, "rgba(255,255,255,.5)");
    brilho.addColorStop(0.54, "rgba(150,220,255,.4)");
    brilho.addColorStop(0.62, "rgba(255,180,240,.35)");
    brilho.addColorStop(0.75, "rgba(255,255,255,0)");
    ctx.fillStyle = brilho; ctx.fillRect(0, 0, w, h);
  }
  function textoCentrado(ctx, texto, x, y, fonte, cor, maxLarg) {
    ctx.font = fonte; ctx.fillStyle = cor; ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let t = String(texto || "");
    if (maxLarg) while (ctx.measureText(t).width > maxLarg && t.length > 3) t = t.slice(0, -2);
    ctx.fillText(t, x, y);
  }
  function canvasFigurinha(codigo) {
    const raridade = raridadeDe(codigo);
    const cores = raridade === "dourada" ? ["#8a5a00", "#f5b301", "#ffe082", "#c9930a"]
      : raridade === "rara" ? ["#5e35b1", "#1e88e5", "#00acc1"]
      : ["#0b6b34", "#2e9e5b", "#07502a"];
    const c = document.createElement("canvas");
    c.width = 600; c.height = 840;
    const ctx = c.getContext("2d");
    fundoGradiente(ctx, 600, 840, cores);
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 10;
    ctx.strokeRect(22, 22, 556, 796);
    const escuro = raridade === "dourada";
    const corTexto = escuro ? "#4a3800" : "#ffffff";
    textoCentrado(ctx, "ESPORTES FJU", 300, 86, "900 40px system-ui,sans-serif", corTexto, 520);
    desenharIconeCanvas(ctx, "shield", 300, 330, 230, corTexto);
    textoCentrado(ctx, tituloFigurinha(codigo), 300, 560, "900 54px system-ui,sans-serif", corTexto, 520);
    textoCentrado(ctx, regiaoNome(), 300, 630, "600 34px system-ui,sans-serif", corTexto, 520);
    textoCentrado(ctx, raridade.toUpperCase(), 300, 712, "900 40px system-ui,sans-serif", corTexto);
    textoCentrado(ctx, codigo, 300, 778, "500 24px system-ui,sans-serif", corTexto, 520);
    return c;
  }
  function canvasCertificado(nome, modalidade, data) {
    const c = document.createElement("canvas");
    c.width = 1200; c.height = 850;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fffdf4"; ctx.fillRect(0, 0, 1200, 850);
    ctx.strokeStyle = "#c9930a"; ctx.lineWidth = 14; ctx.strokeRect(30, 30, 1140, 790);
    ctx.strokeStyle = "#0b6b34"; ctx.lineWidth = 4; ctx.strokeRect(58, 58, 1084, 734);
    desenharIconeCanvas(ctx, "emoji_events", 600, 170, 140, "#c9930a");
    textoCentrado(ctx, "CERTIFICADO DE CAMPEÃO", 600, 300, "900 62px Georgia,serif", "#07502a", 1050);
    textoCentrado(ctx, "Esportes FJU — " + regiaoNome(), 600, 362, "600 34px system-ui,sans-serif", "#5b6b60", 1050);
    textoCentrado(ctx, nome, 600, 480, "900 76px Georgia,serif", "#123524", 1050);
    textoCentrado(ctx, "Campeão(ã) de " + (modalidade || "Esportes FJU"), 600, 575,
      "600 42px system-ui,sans-serif", "#0b6b34", 1050);
    textoCentrado(ctx, dataBR(data || hojeISO()), 600, 680, "500 34px system-ui,sans-serif", "#5b6b60");
    textoCentrado(ctx, "Parabéns pela conquista!", 600, 745, "italic 600 34px Georgia,serif", "#c9930a");
    return c;
  }
  function canvasCartaJogador(nome, modalidade) {
    const nivel = nivelDe(V.meu ? V.meu.pontos || 0 : 0);
    const c = document.createElement("canvas");
    c.width = 700; c.height = 1000;
    const ctx = c.getContext("2d");
    const cores = nivel.nome === "Ouro" ? ["#8a5a00", "#f5b301", "#ffe082", "#c9930a"]
      : nivel.nome === "Prata" ? ["#5d6d7a", "#aebbc4", "#e6edf2", "#8d9aa5"]
      : ["#6e3f16", "#a05c2c", "#e0a266", "#cd7f32"];
    fundoGradiente(ctx, 700, 1000, cores);
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, 652, 952);
    const cor = nivel.nome === "Bronze" ? "#ffffff" : "#33270a";
    textoCentrado(ctx, "CARTA DO JOGADOR", 350, 92, "900 42px system-ui,sans-serif", cor, 600);
    desenharIconeCanvas(ctx, "star", 350, 320, 240, cor);
    textoCentrado(ctx, nome, 350, 540, "900 56px system-ui,sans-serif", cor, 610);
    textoCentrado(ctx, modalidade || "Esportes FJU", 350, 612, "700 38px system-ui,sans-serif", cor, 610);
    textoCentrado(ctx, regiaoNome(), 350, 668, "600 32px system-ui,sans-serif", cor, 610);
    textoCentrado(ctx, "Nível " + nivel.nome + " • " + (V.meu ? V.meu.pontos || 0 : 0) + " pontos",
      350, 780, "900 42px system-ui,sans-serif", cor, 610);
    textoCentrado(ctx, (V.meu ? V.meu.figurinhas.length : 0) + " figurinhas • "
      + (V.meu ? V.meu.medalhas.length : 0) + " medalhas",
      350, 848, "600 32px system-ui,sans-serif", cor, 610);
    textoCentrado(ctx, "ESPORTES FJU", 350, 930, "900 34px system-ui,sans-serif", cor);
    return c;
  }

  /* ---------------- modo escuro + visitante na entrada ---------------- */
  function aplicarEscuro() {
    const escuro = LS.get("v27Escuro", false);
    document.documentElement.classList.toggle("v27-escuro", !!escuro);
    let btn = document.querySelector("#v27-btn-escuro");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "v27-btn-escuro";
      btn.className = "v27-toggle-escuro";
      btn.type = "button";
      btn.onclick = () => {
        LS.set("v27Escuro", !LS.get("v27Escuro", false));
        aplicarEscuro();
        toast(LS.get("v27Escuro", false) ? "Modo escuro ligado" : "Modo claro ligado");
      };
      document.body.appendChild(btn);
    }
    btn.innerHTML = icone(escuro ? "light_mode" : "dark_mode");
    btn.title = escuro ? "Modo claro" : "Modo escuro";
    btn.setAttribute("aria-label", btn.title);
  }
  /* botão "Entrar como visitante" na tela de entrada (sem login) */
  function vigiarEntrada() {
    const inserir = () => {
      if (!document.querySelector(".entrada-titulo")) return;
      if (document.querySelector("#v27-visitante-btn")) return;
      const cartao = tela.querySelector(".cartao");
      if (!cartao) return;
      const btn = document.createElement("button");
      btn.id = "v27-visitante-btn";
      btn.className = "btn branco";
      btn.type = "button";
      btn.innerHTML = icone("visibility") + " Entrar como visitante (só olhar)";
      btn.onclick = () => telaVisitante();
      cartao.appendChild(btn);
      const ajuda = document.createElement("p");
      ajuda.className = "ajuda";
      ajuda.textContent = "Visitante vê eventos, resultados e o versículo sem fazer login. Para se inscrever e participar, entre com o Google.";
      cartao.appendChild(ajuda);
    };
    new MutationObserver(inserir).observe(tela, { childList: true });
    inserir();
  }

  /* ---------------- banner: toque abre completo, altura ajustável ---------------- */
  function ligarBanner() {
    const ajustado = LS.get("v27BannerAjustado", false);
    tela.classList.toggle("v27-banner-ajustado", !!ajustado);
    const banner = tela.querySelector(".banner, .banner-pilha");
    if (!banner || tela.querySelector(".v27-banner-controles")) return;
    tela.querySelectorAll(".banner img, .banner-carta img").forEach(img => {
      img.title = "Toque para ver a imagem completa";
      img.addEventListener("click", () => {
        abrirModal(`<h2>Banner do evento</h2>
          <img class="v27-img-completa" src="${esc(img.src)}" alt="Banner completo">
          <button class="btn" onclick="fecharModal()">Fechar</button>`);
      });
    });
    const controles = document.createElement("div");
    controles.className = "v27-banner-controles";
    controles.innerHTML = `<button type="button" id="v27-banner-altura">${
      ajustado ? icone("image") + " Banner: altura ajustada" : icone("image") + " Banner: imagem completa"}</button>`;
    banner.after(controles);
    controles.querySelector("#v27-banner-altura").onclick = () => {
      LS.set("v27BannerAjustado", !LS.get("v27BannerAjustado", false));
      tela.classList.toggle("v27-banner-ajustado", LS.get("v27BannerAjustado", false));
      controles.querySelector("#v27-banner-altura").innerHTML =
        LS.get("v27BannerAjustado", false)
          ? icone("image") + " Banner: altura ajustada" : icone("image") + " Banner: imagem completa";
    };
  }

  /* ---------------- avisos: inscrição nova (admin) e lembrete de jogo ---------------- */
  function notificar(titulo, texto) {
    toast(titulo + " — " + texto);
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(titulo, { body: texto, icon: "icons/icon-192.png" });
      }
    } catch (e) { /* sem permissão: fica só o toast */ }
  }
  async function conferirAvisos() {
    /* lembrete: evento/treino "quero ir" amanhã */
    const amanha = new Date(Date.now() + DIA).toISOString().slice(0, 10);
    const itens = (V.estado.eventos || []).concat(V.estado.treinos || []);
    for (const ev of itens) {
      if (ev.data === amanha && (V.meu.queroIr || []).includes(ev.id)) {
        const chave = "v27Lembrete_" + ev.id + "_" + ev.data;
        if (!LS.get(chave, false)) {
          LS.set(chave, true);
          notificar("Lembrete de jogo", "Amanhã tem " + ev.titulo
            + (ev.hora ? " às " + ev.hora : "") + (ev.local ? " — " + ev.local : "") + ".");
        }
      }
    }
    /* melhoria 5: abriu vaga na minha lista de espera? O remetente
       grava v27/aviso_{uid} ao avisar o próximo da fila; ao abrir o
       site, a pessoa vê aqui (1 leitura do próprio documento) e o
       aviso fica guardado p/ o cartão da home/minhas inscrições. */
    try {
      const docAviso = await dbGet(`regioes/${regiaoId()}/v27/aviso_${uid()}`);
      const aviso = lerJsonDoc(docAviso);
      if (aviso && aviso.modalidade && aviso.avisoVagaEm) {
        V.avisoVaga = aviso;
        LS.set("avisoVagaEspera", { regiaoId: regiaoId(),
          modalidade: aviso.modalidade, genero: aviso.genero || "",
          avisoVagaEm: aviso.avisoVagaEm });
        const chave = "v27AvisoVagaVisto_" + aviso.avisoVagaEm;
        if (!LS.get(chave, false)) {
          LS.set(chave, true);
          notificar("Abriu vaga na lista de espera!",
            "É a sua vez em " + aviso.modalidade
            + ": confirme se inscrevendo na modalidade (a vaga não"
            + " fica guardada sozinha).");
          if (S.telaAtual === "inicio" && typeof telaInicio === "function")
            telaInicio();
        }
      }
    } catch (e) { /* sem internet: confere na próxima abertura */ }
    /* inscrição nova para líder/ADM: compara a contagem de times */
    if (ehAdmin() && !V.avisoInscricaoFeito) {
      V.avisoInscricaoFeito = true;
      try {
        const times = await dbList(`regioes/${regiaoId()}/times`);
        const totalPessoas = times.reduce((soma, t) => soma + 1
          + (Array.isArray(t.jogadores) ? t.jogadores.length : 0), 0);
        const antes = LS.get("v27InscricoesVistas_" + regiaoId(), null);
        if (antes !== null && totalPessoas > antes) {
          notificar("Inscrição nova!",
            (totalPessoas - antes) + " pessoa(s) nova(s) se inscreveram na região (total: "
            + totalPessoas + "). Veja em Administração, em Inscrições.");
        }
        LS.set("v27InscricoesVistas_" + regiaoId(), totalPessoas);
      } catch (e) { /* sem internet: confere na próxima abertura */ }
    }
  }

  /* ---------------- home: hub Novidades + seções ---------------- */
  /* arte única por item: Material Symbols Rounded (Google, Apache
     2.0), SVGs livres em simbolos-fonte/material/ — nada de emoji.
     Novidades é só do usuário normal: o acesso de líder/ADM
     ("Organizar as Novidades") fica na área de Administração
     (app.js, telaAdmin), fora daqui. */
  const ATALHOS = [
    ["eventos", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M180-80q-24 0-42-18t-18-42v-620q0-24 18-42t42-18h65v-28q0-13.6 9.2-22.8 9.2-9.2 22.8-9.2 14.02 0 23.51 9.2Q310-861.6 310-848v28h340v-28q0-13.6 9.2-22.8 9.2-9.2 22.8-9.2 14.03 0 23.51 9.2Q715-861.6 715-848v28h65q24 0 42 18t18 42v620q0 24-18 42t-42 18H180Zm0-60h600v-430H180v430Zm0-490h600v-130H180v130Zm0 0v-130 130Zm300 230q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-160 0q-17 0-28.5-11.5T280-440q0-17 11.5-28.5T320-480q17 0 28.5 11.5T360-440q0 17-11.5 28.5T320-400Zm320 0q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-160 0q-17 0-28.5-11.5T280-280q0-17 11.5-28.5T320-320q17 0 28.5 11.5T360-280q0 17-11.5 28.5T320-240Zm320 0q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z"/></svg>', "Eventos e treinos"], ["resultados", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M608-365q-14 0-24.5-10.5T573-400v-160q0-14 10.5-24.5T608-595h99q14 0 24.5 10.5T742-560v160q0 14-10.5 24.5T707-365h-99Zm15-50h69v-130h-69v130Zm-355 0h94q10.83 0 17.92 7.12 7.08 7.11 7.08 18 0 10.88-7.08 17.88-7.09 7-17.92 7H253q-14 0-24.5-10.5T218-400v-69q0-14 10.5-24.5T253-504h84v-41h-94q-10.83 0-17.92-7.12-7.08-7.11-7.08-18 0-10.88 7.08-17.88 7.09-7 17.92-7h109q14 0 24.5 10.5T387-560v69q0 14-10.5 24.5T352-456h-84v41ZM140-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h150v-50q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v50h260v-50q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v50h150q24 0 42 18t18 42v520q0 24-18 42t-42 18H140Zm10-70h305v-35q0-10.83 7.12-17.92 7.11-7.08 18-7.08 10.88 0 17.88 7.08 7 7.09 7 17.92v35h305v-500H505v35q0 10.83-7.12 17.92-7.11 7.08-18 7.08-10.88 0-17.88-7.08-7-7.09-7-17.92v-35H150v500Zm0 0v-500 500Zm330-293q-13 0-21.5-8.5T450-553q0-13 8.5-21.5T480-583q13 0 21.5 8.5T510-553q0 13-8.5 21.5T480-523Zm0 146q-13 0-21.5-8.5T450-407q0-13 8.5-21.5T480-437q13 0 21.5 8.5T510-407q0 13-8.5 21.5T480-377Z"/></svg>', "Resultados"],
    ["votacoes", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M180-80q-24 0-42-18t-18-42v-175q0-10.57 4-21.13 4-10.57 12-18.87l98-109q9-10 21.5-10t21.37 8.87Q285-457 285.5-444.5 286-432 278-423l-98 108h600l-92-105q-8-9-7.28-20.93.72-11.92 8.64-20.12Q698-470 711-470t22 10l92 105q8 8 11.5 18.67Q840-325.67 840-315v175q0 24-18 42t-42 18H180Zm0-60h600v-115H180v115Zm262-245L283-544q-19-19-17-42.5t20-41.5l212-212q16.93-16.56 41.97-17.28Q565-858 583-840l159 159q17 17 17.5 40.5T740-597L528-385q-17 17-42 18t-44-18Zm249-257L541-792 333-584l150 150 208-208ZM180-140v-115 115Z"/></svg>', "Enquete e votação"], ["mural", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m506-413-56-72q-5-6-12-5.5t-12 6.5l-63 83q-5 8-1.1 16 3.89 8 13.1 8h331q9.21 0 13.1-8 3.9-8-1.1-16l-97-131q-5-6-12-6t-12 6l-91 119ZM260-200q-24 0-42-18t-18-42v-560q0-24 18-42t42-18h560q24 0 42 18t18 42v560q0 24-18 42t-42 18H260Zm0-60h560v-560H260v560ZM140-80q-24 0-42-18t-18-42v-590q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v590h590q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32Q742.75-80 730-80H140Zm120-740v560-560Z"/></svg>', "Mural e fotos"],
    ["diversao", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M543-340q16.6 0 28.8-12.2T584-381q0-16.6-12.2-28.8T543-422q-16.6 0-28.8 12.2T502-381q0 16.6 12.2 28.8T543-340Zm-1-126q10 0 16.5-6.5T567-489q3-16 10.8-27.62 7.8-11.62 28.2-31.38 28-27 38-45.95 10-18.95 10-44.56 0-46.1-31.5-75.29Q591-743 540.37-743q-32.76 0-59.57 15-26.8 15-42.8 42-5 8-1 17t14 14q9 4 18 .67 9-3.34 15-11.67 11-16 24.85-23.5Q522.69-697 540-697q29 0 48 17t19 43q0 20-9 35t-32 32q-28 25-36.5 40T519-489q-1 9.2 5.84 16.1 6.85 6.9 17.16 6.9ZM260-200q-24 0-42-18t-18-42v-560q0-24 18-42t42-18h560q24 0 42 18t18 42v560q0 24-18 42t-42 18H260Zm0-60h560v-560H260v560ZM140-80q-24 0-42-18t-18-42v-590q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v590h590q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32Q742.75-80 730-80H140Zm120-740v560-560Z"/></svg>', "Quiz e desafios"],
    ["album", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m152-145-23-7q-32-14-43.5-48t6.5-67l60-136v258Zm186 78q-34 0-58-24t-24-58v-207l92 262q2 8 6 14t10 13h-26Zm188-24q-21 9-44-4t-33-36L258-650q-10-23 2-45t37-32l318-115q23-8 45 4t32 36l191 513q7 25-3 49t-35 33L526-91Zm-82-495q12 0 21-9t9-21q0-12-9-21t-21-9q-12 0-21 9t-9 21q0 12 9 21t21 9Zm63 437 318-116-191-519-318 115 191 520ZM316-669l318-115-318 115Z"/></svg>', "Álbum de figurinhas"], ["perfil", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M232-247h239v-14q0-18-9-32t-23-19q-32-11-50-14.5t-35-3.5q-19 0-40.5 4.5T265-312q-15 5-24 19t-9 32v14Zm361-67h120q10.83 0 17.92-7.12 7.08-7.11 7.08-18 0-10.88-7.08-17.88-7.09-7-17.92-7H593q-10.83 0-17.92 7.12-7.08 7.11-7.08 18 0 10.88 7.08 17.88 7.09 7 17.92 7Zm-239-50q22.5 0 38.25-15.75T408-418q0-22.5-15.75-38.25T354-472q-22.5 0-38.25 15.75T300-418q0 22.5 15.75 38.25T354-364Zm239-63h120q10.83 0 17.92-7.12 7.08-7.11 7.08-18 0-10.88-7.08-17.88-7.09-7-17.92-7H593q-10.83 0-17.92 7.12-7.08 7.11-7.08 18 0 10.88 7.08 17.88 7.09 7 17.92 7ZM140-80q-24 0-42-18t-18-42v-480q0-24 18-42t42-18h250v-140q0-24 18-42t42.41-18h59.18Q534-880 552-862q18 18 18 42v140h250q24 0 42 18t18 42v480q0 24-18 42t-42 18H140Zm0-60h680v-480H570v30q0 28-18 44t-42.41 16h-59.18Q426-530 408-546q-18-16-18-44v-30H140v480Zm310-450h60v-230h-60v230Zm30 210Z"/></svg>', "Meu perfil"],
    ["amigos", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M474-486q26-32 38.5-66t12.5-79q0-45-12.5-79T474-776q76-17 133.5 23T665-631q0 82-57.5 122T474-486Zm202 326q5-15 9.5-29.5T690-220v-34q0-51-26-95t-90-74q173 22 236.5 64T874-254v34q0 24.75-17.62 42.37Q838.75-160 814-160H676Zm124-389h-70q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h70v-70q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v70h70q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5h-70v70q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-70Zm-485 68q-66 0-108-42t-42-108q0-66 42-108t108-42q66 0 108 42t42 108q0 66-42 108t-108 42ZM0-220v-34q0-35 18.5-63.5T68-360q72-32 128.5-46T315-420q62 0 118 14t128 46q31 14 50 42.5t19 63.5v34q0 24.75-17.62 42.37Q594.75-160 570-160H60q-24.75 0-42.37-17.63Q0-195.25 0-220Zm315-321q39 0 64.5-25.5T405-631q0-39-25.5-64.5T315-721q-39 0-64.5 25.5T225-631q0 39 25.5 64.5T315-541ZM60-220h510v-34q0-16-8-30t-25-22q-69-32-117-43t-105-11q-57 0-104.5 11T92-306q-15 7-23.5 21.5T60-254v34Zm255-411Zm0 411Z"/></svg>', "Desafio dos amigos"], ["ranking", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m480-483-76 57q-5 3-9.5 0t-2.5-8l29-93-78-61q-5-3-2.5-8t7.5-5h94l31-96q2-5 7-5t7 5l30 96h95q5 0 7.5 5t-2.5 8l-78 61 28 93q2 5-2 8t-9 0l-76-57Zm0 364L284-53q-14 5-27-4.5T244-82v-262q-45-47-64.5-103T160-560q0-136 92-228t228-92q136 0 228 92t92 228q0 57-19.5 113T716-344v262q0 15-13 24.5T676-53l-196-66Zm0-181q109 0 184.5-75.5T740-560q0-109-75.5-184.5T480-820q-109 0-184.5 75.5T220-560q0 109 75.5 184.5T480-300ZM304-124l176-55 176 55v-171q-40 29-86 42t-90 13q-44 0-90-13t-86-42v171Zm176-86Z"/></svg>', "Ranking das regiões"],
    ["torcida", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M479.5-267q72.5 0 121.5-49t49-121.5q0-72.5-49-121T479.5-607q-72.5 0-121 48.5t-48.5 121q0 72.5 48.5 121.5t121 49Zm0-60q-47.5 0-78.5-31.5t-31-79q0-47.5 31-78.5t78.5-31q47.5 0 79 31t31.5 78.5q0 47.5-31.5 79t-79 31.5ZM140-120q-24 0-42-18t-18-42v-513q0-23 18-41.5t42-18.5h147l55-66q8-11 20-16t26-5h184q14 0 26 5t20 16l55 66h147q23 0 41.5 18.5T880-693v513q0 24-18.5 42T820-120H140Zm0-60h680v-513H645l-73-87H388l-73 87H140v513Zm340-257Z"/></svg>', "Foto da torcida"], ["historico", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M477-120q-142 0-243.5-95.5T121-451q-1-12 7.5-21t21.5-9q12 0 20.5 8.5T181-451q11 115 95 193t201 78q127 0 215-89t88-216q0-124-89-209.5T477-780q-68 0-127.5 31T246-667h75q13 0 21.5 8.5T351-637q0 13-8.5 21.5T321-607H172q-13 0-21.5-8.5T142-637v-148q0-13 8.5-21.5T172-815q13 0 21.5 8.5T202-785v76q52-61 123.5-96T477-840q75 0 141 28t115.5 76.5Q783-687 811.5-622T840-482q0 75-28.5 141t-78 115Q684-177 618-148.5T477-120Zm34-374 115 113q9 9 9 21.5t-9 21.5q-9 9-21 9t-21-9L460-460q-5-5-7-10.5t-2-11.5v-171q0-13 8.5-21.5T481-683q13 0 21.5 8.5T511-653v159Z"/></svg>', "Meu histórico"],
    ["time", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m250-569-63 35q-14 8-29.5 4.5T136-546L67-665q-8-14-4.5-24T79-707l228-133h64q11 0 17.5 6.5T395-816v15q0 38 24 62t62 24q38 0 61.5-24t23.5-62v-15q0-11 6.5-17.5T590-840h64l228 133q13 8 16 18t-4 24l-70 119q-6 13-25 17t-30-3l-62-39v412q0 16-12 27.5T667-120H289q-16 0-27.5-11.5T250-159v-410Zm60-102v491h337v-491l138 77 45-78-187-107h-18q-8 54-47.5 89T481-655q-57 0-97-35t-48-89h-18L131-672l45 78 134-77Zm171 191Z"/></svg>', "Uniforme e escalação"],
    ["regioes", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m592-127-243-86-188 75q-8 3-15 1.5t-13-5.5q-6-4-9.5-10t-3.5-14v-565q0-13 7.5-23t19.5-15l182-64q5-2 10-2.5t10-.5q5 0 10 .5t10 2.5l243 85 187-75q8-3 15-2t13 5q6 4 9.5 10.5T840-795v572q0 11-7.5 19T814-192l-182 65q-5 2-10 2.5t-10 .5q-5 0-10-.5t-10-2.5Zm-14-68v-505l-196-66v505l196 66Zm60 0 142-47v-512l-142 54v505Zm-458-12 142-54v-505l-142 47v512Zm458-493v505-505Zm-316-66v505-505Z"/></svg>', "Regiões e convite"], ["projetos", '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-84q-5.32 0-9.88-1-4.56-1-9.12-3-139-47-220-168.5t-81-266.61V-719q0-19.26 10.88-34.66Q181.75-769.07 199-776l260-97q11-4 21-4t21 4l260 97q17.25 6.93 28.13 22.34Q800-738.26 800-719v195.89Q800-378 719-256.5T499-88q-4.56 2-9.12 3T480-84Zm0-59q115-38 187.5-143.5T740-523v-196l-260-98-260 98v196q0 131 72.5 236.5T480-143Zm0-337Z"/></svg>', "Projetos da FJU"],
    ["carteirinha", '<svg viewBox="0 0 960 960" fill="none" stroke="currentColor" stroke-width="64" aria-hidden="true"><rect x="90" y="190" width="780" height="580" rx="90"/><circle cx="330" cy="430" r="105" fill="currentColor" stroke="none"/><path d="M170 700c35-105 105-155 160-155s125 50 160 155" fill="currentColor" stroke="none"/><path d="M565 390h215M565 520h215" stroke-linecap="round"/></svg>', "Carteirinha do jovem"],
    ["agenda", '<svg viewBox="0 0 960 960" fill="none" stroke="currentColor" stroke-width="64" aria-hidden="true"><rect x="130" y="180" width="700" height="650" rx="80"/><path d="M130 380h700M300 110v150M660 110v150" stroke-linecap="round"/><circle cx="320" cy="540" r="42" fill="currentColor" stroke="none"/><circle cx="480" cy="540" r="42" fill="currentColor" stroke="none"/><circle cx="640" cy="540" r="42" fill="currentColor" stroke="none"/><circle cx="320" cy="700" r="42" fill="currentColor" stroke="none"/><circle cx="480" cy="700" r="42" fill="currentColor" stroke="none"/></svg>', "Agenda da semana"],
    ["minhas-presencas", '<svg viewBox="0 0 960 960" fill="none" stroke="currentColor" stroke-width="64" aria-hidden="true"><rect x="150" y="180" width="520" height="650" rx="80"/><path d="M150 380h520M300 110v150M520 110v150" stroke-linecap="round"/><path d="M330 610l95 95 185-205" stroke-linecap="round" stroke-linejoin="round"/></svg>', "Minhas presenças"],
  ];
  function gradeAtalhos(clara) {
    return `<div class="v27-grade${clara ? " v27-grade-clara" : ""}">`
      + ATALHOS.map(([nome, icone, rotulo]) =>
          `<button type="button" class="v27-atalho" data-v27-ir="${nome}">
             <span class="icone">${icone}</span><strong>${esc(rotulo)}</strong></button>`).join("")
      + `</div>`;
  }
  function ligarAtalhos(raiz) {
    (raiz || tela).querySelectorAll("[data-v27-ir]").forEach(b => {
      b.onclick = () => abrir(b.dataset.v27Ir);
    });
  }
  function htmlContagem() {
    if (!V.estado.torneioData) return "";
    const alvo = new Date(V.estado.torneioData).getTime();
    if (!alvo || alvo < Date.now() - DIA) return "";
    return `<div class="cartao v27-contagem">
      <h2>${icone("emoji_events")} Contagem regressiva pro torneio</h2>
      <div class="relogio" id="v27-relogio">
        <div><strong data-u="d">–</strong><span>dias</span></div>
        <div><strong data-u="h">–</strong><span>horas</span></div>
        <div><strong data-u="m">–</strong><span>min</span></div>
        <div><strong data-u="s">–</strong><span>seg</span></div>
      </div>
      <p class="sub">${esc(new Date(alvo).toLocaleString("pt-BR"))}</p></div>`;
  }
  let contagemTimer = null;
  function ligarContagem() {
    if (contagemTimer) { clearInterval(contagemTimer); contagemTimer = null; }
    const caixa = tela.querySelector("#v27-relogio");
    if (!caixa || !V.estado.torneioData) return;
    const alvo = new Date(V.estado.torneioData).getTime();
    const tick = () => {
      if (!document.body.contains(caixa)) return;
      let falta = Math.max(0, alvo - Date.now());
      const d = Math.floor(falta / DIA); falta -= d * DIA;
      const h = Math.floor(falta / 3600e3); falta -= h * 3600e3;
      const m = Math.floor(falta / 60e3);
      const s = Math.floor((falta - m * 60e3) / 1000);
      caixa.querySelector('[data-u="d"]').textContent = d;
      caixa.querySelector('[data-u="h"]').textContent = String(h).padStart(2, "0");
      caixa.querySelector('[data-u="m"]').textContent = String(m).padStart(2, "0");
      caixa.querySelector('[data-u="s"]').textContent = String(s).padStart(2, "0");
    };
    tick();
    contagemTimer = setInterval(() => {
      if (!document.body.contains(caixa)) {
        clearInterval(contagemTimer); contagemTimer = null; return;
      }
      tick();
    }, 1000);
    V.timers.push(contagemTimer);
  }
  /* versículo do dia automático pela data (v2.8): gira sozinho todo
     dia entre os versículos da região (roleta/versículo do líder) e,
     se a lista for curta, completa com esta lista embutida — o mesmo
     versículo para todo mundo no mesmo dia, sem o líder precisar trocar */
  const VERSICULOS_EMBUTIDOS = [
    { texto: "Tudo posso naquele que me fortalece.", ref: "Filipenses 4:13" },
    { texto: "O Senhor é a minha força e o meu escudo; nele o meu coração confia.", ref: "Salmos 28:7" },
    { texto: "Esforça-te e tem bom ânimo; não temas, nem te espantes.", ref: "Josué 1:9" },
    { texto: "Não sabeis vós que os que correm no estádio, todos, na verdade, correm, mas um só leva o prêmio? Correi de tal maneira que o alcanceis.", ref: "1 Coríntios 9:24" },
    { texto: "Os que esperam no Senhor renovarão as suas forças e subirão com asas como águias.", ref: "Isaías 40:31" },
    { texto: "O coração do homem planeja o seu caminho, mas o Senhor lhe dirige os passos.", ref: "Provérbios 16:9" },
    { texto: "Seja forte e corajoso. Não se apavore, nem desanime, pois o Senhor, o seu Deus, estará com você.", ref: "Josué 1:9" },
    { texto: "Alegrem-se na esperança, sejam pacientes na tribulação, perseverem na oração.", ref: "Romanos 12:12" },
    { texto: "O Senhor é o meu pastor; nada me faltará.", ref: "Salmos 23:1" },
    { texto: "Entrega o teu caminho ao Senhor; confia nele, e ele tudo fará.", ref: "Salmos 37:5" },
    { texto: "Nenhum jovem despreze a tua mocidade; pelo contrário, torna-te padrão dos fiéis.", ref: "1 Timóteo 4:12" },
    { texto: "Combati o bom combate, acabei a carreira, guardei a fé.", ref: "2 Timóteo 4:7" },
    { texto: "Deleita-te também no Senhor, e ele te concederá o que deseja o teu coração.", ref: "Salmos 37:4" },
    { texto: "Porque eu bem sei os pensamentos que tenho a vosso respeito: pensamentos de paz e não de mal.", ref: "Jeremias 29:11" },
  ];
  function versiculosPool(estado) {
    const est = estado || V.estado || {};
    const pool = [];
    const vistos = new Set();
    const juntar = v => {
      if (v && v.texto && !vistos.has(norm(v.texto))) {
        vistos.add(norm(v.texto));
        pool.push({ texto: v.texto, ref: v.ref || "" });
      }
    };
    (est.versiculos || []).forEach(juntar);
    juntar(est.versiculo);
    VERSICULOS_EMBUTIDOS.forEach(juntar);
    return pool;
  }
  function versiculoDoDia(estado, data) {
    const pool = versiculosPool(estado);
    if (!pool.length) return null;
    const d = data ? new Date(data) : new Date();
    /* dias desde a época, na data local: muda à meia-noite */
    const dias = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DIA);
    return pool[((dias % pool.length) + pool.length) % pool.length];
  }
  function htmlVersiculo() {
    const v = versiculoDoDia();
    if (!v || !v.texto) return "";
    return `<div class="v27-versiculo"><div style="font-size:26px">${icone("menu_book")}</div>
      <p class="ref" style="margin:0 0 4px">Versículo do dia • ${dataBR(hojeISO())}</p>
      <p class="texto">“${esc(v.texto)}”</p>
      ${v.ref ? `<p class="ref">${esc(v.ref)}</p>` : ""}
      <p class="sub">Muda sozinho todo dia, pela data.</p>
      <button type="button" class="btn pequeno claro" data-v27-ir="diversao"
        style="margin-top:10px">${icone("attractions")} Roleta de versículos</button></div>`;
  }
  function htmlFotoDia() {
    const f = V.estado.fotoDia;
    const src = f && fotoSegura(f.img);
    if (!src) return "";
    return `<div class="cartao v27-foto-dia"><h2>${icone("photo_camera")} Foto do dia</h2>
      <img src="${esc(src)}" alt="Foto do dia">
      ${f.legenda ? `<p class="sub" style="margin-top:8px">${esc(f.legenda)}</p>` : ""}</div>`;
  }
  function itemEventoHtml(ev, tipo) {
    const quero = (V.meu.queroIr || []).includes(ev.id);
    const titulo = tipo === "amistoso"
      ? (ev.regiaoA && ev.regiaoB ? ev.regiaoA + " × " + ev.regiaoB
        : "Amistoso contra " + (ev.regiaoAdversaria || "outra região")) : ev.titulo;
    return `<div class="v27-item">${caixaData(ev.data)}
      <div class="cresce"><strong>${esc(titulo)}</strong>
        <div class="mini">${esc([ev.modalidade, ev.hora, ev.quando, ev.local, ev.status].filter(Boolean).join(" • "))}</div>
        ${tipo === "treino" ? `<div class="mini">${icone("sprint")} Treino — convite aberto</div>` : ""}
        ${tipo === "amistoso" && ev.placarA !== null && ev.placarA !== undefined
          ? `<div class="mini">Placar: ${esc(ev.placarA)} x ${esc(ev.placarB)}</div>`
          : ev.placar ? `<div class="mini">Placar: ${esc(ev.placar)}</div>` : ""}
      </div>
      <button type="button" class="btn pequeno ${quero ? "" : "claro"}"
        data-v27-quero="${esc(ev.id)}">${quero ? icone("check_circle") + " Vou!" : "Quero ir"}</button></div>`;
  }
  function ligarQueroIr(raiz, aoMudar) {
    (raiz || tela).querySelectorAll("[data-v27-quero]").forEach(b => {
      b.onclick = async () => {
        const id = b.dataset.v27Quero;
        V.meu.queroIr = V.meu.queroIr || [];
        const i = V.meu.queroIr.indexOf(id);
        if (i >= 0) V.meu.queroIr.splice(i, 1); else V.meu.queroIr.push(id);
        await salvarMeu();
        toast(i >= 0 ? "Removido da sua lista." : "Beleza! Você marcou que vai.");
        if (aoMudar) aoMudar();
        else montarHome(true);
      };
    });
  }
  function htmlEventosHome() {
    const hoje = hojeISO();
    const proximos = (V.estado.eventos || []).filter(e => e.data >= hoje)
      .sort((a, b) => String(a.data).localeCompare(String(b.data))).slice(0, 3);
    if (!proximos.length) return "";
    return `<div class="cartao"><h2>${icone("calendar_month")} Próximos eventos</h2>`
      + proximos.map(ev => itemEventoHtml(ev, "evento")).join("")
      + `<button type="button" class="btn claro" data-v27-ir="eventos">Ver calendário completo</button></div>`;
  }
  function htmlResultadosHome() {
    const recentes = (V.estado.resultados || []).slice()
      .sort((a, b) => String(b.data || "").localeCompare(String(a.data || ""))).slice(0, 3);
    if (!recentes.length) return "";
    return `<div class="cartao"><h2>${icone("sports_soccer")} Resultados da semana</h2>`
      + recentes.map(r => `<div class="v27-placar"><span>${esc(r.timeA)}</span>
          <span class="nums">${esc(r.placarA)} x ${esc(r.placarB)}</span>
          <span>${esc(r.timeB)}</span></div>
          <p class="sub" style="text-align:center">${esc([r.modalidade, dataBR(r.data)].filter(Boolean).join(" • "))}</p>`).join("")
      + `<button type="button" class="btn claro" data-v27-ir="resultados">Ver resultados e artilharia</button></div>`;
  }
  function htmlEnquete(compacta) {
    const e = V.estado.enquete;
    if (!e || !e.pergunta || !(e.opcoes || []).length) return "";
    const agregadosDaRodada = V.agregados
      && (!V.agregados.enqueteId || V.agregados.enqueteId === e.id);
    const votos = e.opcoes.map((_, i) => agregadosDaRodada
      ? ((V.agregados.votosEnquete || [])[i] || 0)
      : (V.usuarios || []).filter(u => votoContaEnquete(u.dados)
          && u.dados.votoEnquete === i).length);
    const total = votos.reduce((a, b) => a + b, 0);
    const meuVoto = (V.meu && votoContaEnquete(V.meu))
      ? V.meu.votoEnquete : -1;
    return `<div class="cartao"><h2>${icone("how_to_vote")} Enquete da região</h2>
      <p class="sub">${esc(e.pergunta)}</p>`
      + e.opcoes.map((op, i) => {
        const pct = total ? Math.round(votos[i] * 100 / total) : 0;
        return `<button type="button" class="v27-opcao ${meuVoto === i ? "sel" : ""}"
            data-v27-voto="${i}">${meuVoto === i ? icone("check_circle") + " " : ""}${esc(op)}
            <span style="float:right;color:var(--cinza)">${votos[i]} voto(s) • ${pct}%</span></button>
          <div class="v27-barra"><i style="width:${pct}%"></i></div>`;
      }).join("")
      + `<p class="sub">${total} voto(s)${meuVoto >= 0 ? " — toque em outra opção para trocar seu voto" : ""}</p>`
      + `</div>`;
  }
  function ligarVotos(raiz, aoMudar) {
    (raiz || tela).querySelectorAll("[data-v27-voto]").forEach(b => {
      b.onclick = async () => {
        V.meu.votoEnquete = Number(b.dataset.v27Voto);
        V.meu.votoEnqueteId = (V.estado.enquete && V.estado.enquete.id) || "";
        await salvarMeu();
        toast("Voto registrado!");
        if (aoMudar) aoMudar(); else montarHome(true);
      };
    });
  }
  async function montarHome(remontar) {
    ligarBanner();
    if (!uid() || !regiaoId()) return;
    /* v2.11: projetos logo abaixo do vídeo da semana e Novidades
       EXPANDIDAS (parte verde grande, grade visível) logo abaixo
       dos projetos; a inscrição fica por último (app.js coloca os
       lugares #v211-projetos e #v211-novidades nessa ordem). */
    let caixaProjetos = tela.querySelector("#v211-projetos");
    let caixa = tela.querySelector("#v211-novidades");
    if (!caixa) {
      caixa = document.createElement("div");
      caixa.id = "v27-home";
      const banner = tela.querySelector(".banner, .banner-pilha");
      const controles = tela.querySelector(".v27-banner-controles");
      if (controles) controles.after(caixa);
      else if (banner) banner.after(caixa);
      else tela.prepend(caixa);
    }
    if (!remontar && caixa.dataset.pronto) return;
    /* remontar na sincronização não joga a pessoa pro topo da home */
    const rolagemHome = caixa.dataset.pronto ? window.scrollY : 0;
    caixa.innerHTML = `<div class="v27-hub"><h2>Novidades</h2>
      <p>Carregando as novidades da região…</p></div>`;
    const ok = await carregar();
    if (!document.body.contains(caixa)) return;
    /* sem agregados semeados ainda (admin nunca abriu), lista uma vez
       como antes; com agregados, home lê só o documento de totais */
    if (!V.agregados) await carregarUsuarios().catch(() => {});
    await garantirCodigoConvite().catch(() => {});
    await processarConvitePendente().catch(() => {});
    await carregarRankingRegioes().catch(() => {});
    if (!document.body.contains(caixa)) return;
    caixa.dataset.pronto = "1";
    if (caixaProjetos) caixaProjetos.innerHTML = htmlProjetosHome();
    /* ordem aprovada, sem blocos extras quebrando: vídeo > projetos >
       Novidades expandidas (grade com ícones próprios) > inscrição.
       Contagem/versículo/eventos/enquete etc. vivem no hub Novidades. */
    caixa.innerHTML =
      `<div class="v27-hub"><h2>Novidades</h2>
           <p>Desafio dos amigos, ranking das regiões, foto da torcida e muito mais:</p>
           ${gradeAtalhos(false)}</div>`
      + (caixaProjetos ? "" : htmlProjetosHome());
    ligarAtalhos(caixa);
    if (caixaProjetos) { ligarAtalhos(caixaProjetos); ligarProjetos(caixaProjetos); }
    ligarProjetos(caixa);
    if (rolagemHome > 0 && S.telaAtual === "inicio") {
      window.scrollTo(0, rolagemHome);
      requestAnimationFrame(() => {
        if (S.telaAtual === "inicio") window.scrollTo(0, rolagemHome);
      });
    }
    conferirAvisos().catch(() => {});
    if (!ok) toast("Sem internet agora: mostrando o que já estava guardado.");
  }


  /* ---------------- Conheça os projetos da FJU ----------------
     Textos pesquisados nas fontes oficiais (universal.org) em
     2026-12-23. Escudos separados em icons/escudos/<id>.jpg. */
  const PROJETOS_FJU = [
    {
        "id": "esportes",
        "nome": "Esportes",
        "lema": "O esporte como caminho de vida",
        "paraQuem": "Para jovens que gostam de se movimentar, competir e fazer amigos — e também para quem quer sair do sedentarismo e das más companhias.",
        "oQueFaz": "Treinos e campeonatos de várias modalidades (futebol, futsal, vôlei, basquete, jiu-jítsu, atletismo e outras), gincanas e as Olimpíadas FJU. O projeto usa o esporte para desenvolver disciplina, saúde e talentos, e para afastar os jovens das drogas."
    },
    {
        "id": "cultura",
        "nome": "Cultura",
        "lema": "A arte de salvar",
        "paraQuem": "Para quem tem ou quer descobrir um talento artístico: música, dança, teatro, canto e instrumentos.",
        "oQueFaz": "Aulas, ensaios e apresentações de dança, teatro, coral, banda e canto. Os jovens desenvolvem o talento e usam a arte para levar uma mensagem de fé e superação, como no Mega Dance."
    },
    {
        "id": "midia",
        "nome": "Mídia",
        "lema": "A voz da FJU",
        "paraQuem": "Para quem gosta de fotografia, vídeo, design, redes sociais e comunicação.",
        "oQueFaz": "Funciona como uma agência de comunicação feita por voluntários: fotografia, jornalismo, audiovisual, design e marketing. Cobre e divulga reuniões, eventos e ações da FJU, e ainda forma os jovens para o mercado de trabalho."
    },
    {
        "id": "help",
        "nome": "Help",
        "lema": "Não te julgo, te ajudo",
        "paraQuem": "Para jovens que enfrentam tristeza, ansiedade, depressão, bullying, automutilação ou pensamentos de desistir da vida.",
        "oQueFaz": "Oferece escuta sem julgamento, apoio emocional e aconselhamento, com o Cantinho do Desabafo nos eventos e o Mega Help. Ninguém precisa sofrer sozinho: sempre tem alguém pronto para ouvir e ajudar."
    },
    {
        "id": "assistentes",
        "nome": "Assistentes",
        "lema": "Sempre prontas para ajudar",
        "paraQuem": "Para jovens organizadas e prestativas, que gostam de cuidar das pessoas e dos detalhes.",
        "oQueFaz": "Apoiam a coordenação e a organização das atividades da FJU, acompanham os participantes nos encontros e oferecem suporte e atenção a quem chega. É um trabalho de responsabilidade, disciplina e cuidado com cada jovem."
    },
    {
        "id": "uniforca",
        "nome": "Uniforça",
        "lema": "Unidos somos mais fortes",
        "paraQuem": "Para quem gosta de servir, organizar e estar na linha de frente ajudando os outros.",
        "oQueFaz": "Voluntários que organizam e apoiam reuniões, grandes eventos e campeonatos. Também fazem ações sociais — doação de sangue, cestas básicas — e apoiam em emergências e desastres, em parceria com a Defesa Civil e o Corpo de Bombeiros."
    },
    {
        "id": "arcanjos",
        "nome": "Arcanjos",
        "lema": "Sem limites para resgatar",
        "paraQuem": "Para jovens que querem ir atrás de quem se afastou e ajudar essa pessoa a voltar.",
        "oQueFaz": "Resgatam quem um dia fez parte da FJU ou da igreja e se afastou da fé, com visitas, mensagens e acompanhamento. Também participam de ações sociais em comunidades, ajudando no combate aos vícios."
    },
    {
        "id": "universitarios",
        "nome": "Universitários",
        "lema": "Formando jovens visionários",
        "paraQuem": "Para estudantes e para quem sonha entrar na faculdade ou se preparar para o mercado de trabalho.",
        "oQueFaz": "Incentiva e auxilia jovens a ingressar na vida acadêmica, com palestras vocacionais, feiras, debates sobre carreira, cursos e apoio nos estudos — unindo fé, conhecimento e visão de futuro."
    },
    {
        "id": "atalaia",
        "nome": "Atalaia",
        "lema": "Todos somos atalaias",
        "paraQuem": "Para jovens comunicativos, que gostam de convidar e apresentar a FJU para quem ainda não conhece.",
        "oQueFaz": "Evangelizam e aproximam da FJU os jovens que ainda não conhecem o grupo, apresentando os trabalhos para quem acabou de chegar. Também realizam ações para ajudar moradores de rua e a comunidade."
    }
];
  const CORES_PROJETOS = {
    esportes:{cor:"#009444",escura:"#063d1e",clara:"#e8f6ec",sobre:"#ffffff"},
    cultura:{cor:"#f59e00",escura:"#1a1200",clara:"#fff3df",sobre:"#1a1200"},
    midia:{cor:"#24476e",escura:"#0d1f33",clara:"#e8eff7",sobre:"#ffffff"},
    help:{cor:"#f2c200",escura:"#2b2b2b",clara:"#f7f3df",sobre:"#1a1a1a"},
    assistentes:{cor:"#ec407a",escura:"#5e0f2c",clara:"#fdeef4",sobre:"#ffffff"},
    uniforca:{cor:"#f59e00",escura:"#1a1200",clara:"#fff3df",sobre:"#1a1200"},
    arcanjos:{cor:"#1e88c7",escura:"#0b3550",clara:"#e9f4fb",sobre:"#ffffff"},
    universitarios:{cor:"#e30613",escura:"#1a1a1a",clara:"#fdecec",sobre:"#ffffff"},
    atalaia:{cor:"#c62828",escura:"#14213d",clara:"#f3ecec",sobre:"#ffffff"}
  };
  function htmlProjetosHome() {
    return `<div class="cartao v29-projetos-home"><h2>Conheça os projetos da FJU</h2>
      <p class="sub">Esportes, Cultura, Mídia, Help e muito mais: descubra um
      pouquinho de cada projeto e encontre o seu.</p>
      <div class="v29-escudos-faixa">${PROJETOS_FJU.map(p =>
        `<button type="button" class="v29-escudo-mini" data-projeto="${p.id}"
          aria-label="Conhecer o projeto ${esc(p.nome)}">
          <img src="icons/escudos/${p.id}.jpg" alt="Escudo ${esc(p.nome)}">
          <strong>${esc(p.nome)}</strong></button>`).join("")}</div>
      <button type="button" class="btn" data-v27-ir="projetos">Conhecer os projetos</button></div>`;
  }
  function ligarProjetos(raiz) {
    (raiz || tela).querySelectorAll("[data-projeto]").forEach(b => {
      b.onclick = () => telaProjeto(b.dataset.projeto);
    });
  }
  function telaProjetos() {
    abrirTela("projetos", cabecalho(icone("shield") + "Projetos da FJU",
      "Conheça um pouquinho de cada um")
      + `<div class="cartao"><h2>Cada projeto, um propósito</h2>
         <p class="sub">A Força Jovem Universal tem projetos para todos os
         estilos. Toque em um escudo para conhecer o que ele faz, para quem
         é e quais são as atividades.</p></div>`
      + `<div class="v29-grade-projetos">${PROJETOS_FJU.map(p =>
        `<button type="button" class="v29-cartao-projeto" data-projeto="${p.id}"
          aria-label="Conhecer o projeto ${esc(p.nome)}">
          <img src="icons/escudos/${p.id}.jpg" alt="Escudo ${esc(p.nome)}">
          <strong>${esc(p.nome)}</strong><span>${esc(p.lema)}</span></button>`).join("")}</div>`
      + `<div class="cartao"><p class="sub">Quer participar de algum? Fale com
         o líder da sua região no próximo encontro da FJU.</p></div>`);
    ligarProjetos(tela);
  }
  function telaProjeto(id) {
    const p = PROJETOS_FJU.find(x => x.id === id) || PROJETOS_FJU[0];
    const c = CORES_PROJETOS[p.id] || CORES_PROJETOS.esportes;
    abrirTela("projeto",
      `<div class="v29-cantinho" style="--pc:${c.cor};--pd:${c.escura};--pl:${c.clara};--ps:${c.sobre}">
         <div class="v29-faixa-projeto">
           <img class="v29-logo-topo" src="icons/logo.png?v=2" alt="Esportes FJU">
           <div class="cresce"><h2>${esc(p.nome)}</h2><p>${esc(p.lema)}</p></div>
           <button type="button" class="v29-voltar" data-v27-ir="projetos" aria-label="Voltar">${icone("arrow_back")}</button>
         </div>
         <div class="v29-risco"></div>
         <div class="cartao v29-projeto-detalhe">
           <img src="icons/escudos/${p.id}.jpg" alt="Escudo ${esc(p.nome)}">
           <h2>${esc(p.nome)}</h2><p class="v29-lema">${esc(p.lema)}</p></div>
         <div class="v29-texto-wrap"><div class="v29-barra"></div>
           <div class="cartao v29-texto-cartao">
             <span class="v29-selo">Para quem é</span>
             <p class="sub">${esc(p.paraQuem)}</p>
             <span class="v29-selo">O que faz</span>
             <p class="sub">${esc(p.oQueFaz)}</p>
             <button type="button" class="btn v29-btn-projeto" data-v27-ir="projetos">${icone("arrow_back")} Ver todos os projetos</button>
           </div></div>
       </div>`);
    ligarAtalhos(tela);
  }


  /* ---------------- carteirinha do jovem + agenda da semana ---------------- */
  function canvasCarteirinha(fotoImg, logoImg) {
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 680;
    const ctx = c.getContext("2d");
    fundoGradiente(ctx, 1080, 680, ["#07502a", "#0b6b34", "#2e9e5b"]);
    ctx.strokeStyle = "#ffd54d"; ctx.lineWidth = 10;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(28, 28, 1024, 624, 56); else ctx.rect(28, 28, 1024, 624);
    ctx.stroke();
    if (logoImg) {
      ctx.save();
      ctx.beginPath(); ctx.arc(150, 150, 78, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = "#ffffff"; ctx.fillRect(72, 72, 156, 156);
      ctx.drawImage(logoImg, 72, 72, 156, 156);
      ctx.restore();
    }
    ctx.fillStyle = "#ffd54d"; ctx.textAlign = "left";
    ctx.font = "900 52px system-ui,sans-serif";
    ctx.fillText("ESPORTES FJU", 260, 138);
    ctx.fillStyle = "#d9f5e3"; ctx.font = "700 36px system-ui,sans-serif";
    ctx.fillText("Carteirinha do jovem", 262, 192);
    /* foto ou inicial */
    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(80, 270, 300, 300, 40); else ctx.rect(80, 270, 300, 300);
    ctx.clip();
    if (fotoImg) {
      const escala = Math.max(300 / fotoImg.width, 300 / fotoImg.height);
      ctx.drawImage(fotoImg, 80 + (300 - fotoImg.width * escala) / 2,
        270 + (300 - fotoImg.height * escala) / 2,
        fotoImg.width * escala, fotoImg.height * escala);
    } else {
      ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(80, 270, 300, 300);
      textoCentrado(ctx, (meuNome() || "?").trim()[0].toUpperCase(),
        230, 470, "900 170px system-ui,sans-serif", "#ffffff");
    }
    ctx.restore();
    const nivel = nivelDe(V.meu.pontos || 0);
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "left";
    ctx.font = "900 56px system-ui,sans-serif";
    const nome = meuNome() || "Jovem FJU";
    ctx.fillText(nome.length > 26 ? nome.slice(0, 26) + "…" : nome, 430, 345);
    ctx.font = "600 40px system-ui,sans-serif"; ctx.fillStyle = "#d9f5e3";
    ctx.fillText(regiaoNome(), 430, 412);
    ctx.fillText("Nível " + nivel.nome + " • " + (V.meu.pontos || 0) + " pontos", 430, 478);
    ctx.fillText((V.meu.figurinhas || []).length + " figurinha(s) • "
      + (V.meu.medalhas || []).length + " medalha(s)", 430, 544);
    if (V.meu.codigoConviteAmigo) {
      ctx.fillStyle = "#ffd54d"; ctx.font = "800 38px system-ui,sans-serif";
      ctx.fillText("Meu código: " + V.meu.codigoConviteAmigo, 430, 610);
    }
    return c;
  }
  async function telaCarteirinha() {
    abrirTela("carteirinha", carregandoHtml("Carteirinha do jovem"));
    await carregar(); await garantirCodigoConvite().catch(() => {});
    const nivel = nivelDe(V.meu.pontos || 0);
    abrirTela("carteirinha", cabecalho(icone("badge") + "Carteirinha do jovem",
        "Gerada no seu aparelho, com sua foto, região e nível")
      + `<div class="cartao" style="text-align:center">
           <div class="avatar" style="width:96px;height:96px;font-size:42px;margin:0 auto">
             ${S.perfil && S.perfil.fotoPerfil
               ? (fotoSegura(S.perfil.fotoPerfil)
                   ? `<img src="${esc(fotoSegura(S.perfil.fotoPerfil))}" alt="">`
                   : esc((meuNome() || "?").trim()[0].toUpperCase()))
               : esc((meuNome() || "?").trim()[0].toUpperCase())}</div>
           <h2 style="margin-top:10px">${esc(meuNome())}</h2>
           <p class="sub">${esc(regiaoNome())} •
             <span class="v27-selo-nivel ${nivel.classe}">Nível ${nivel.nome}</span>
             • ${V.meu.pontos || 0} pontos</p>
           <div id="v211-carteirinha-previa"></div>
           <div class="v27-linha-acoes" style="justify-content:center">
             <button class="btn pequeno" data-v211="carteirinha-baixar">${icone("download")} Baixar carteirinha (PNG)</button>
             <button class="btn pequeno claro" data-v211="carteirinha-compartilhar">${icone("share")} Compartilhar</button>
           </div>
           <p class="sub">A foto é a do seu perfil. Para trocar, toque na sua foto no topo do site.</p>
         </div>`);
    let canvasAtual = null;
    const gerar = (fotoImg, logoImg) => {
      canvasAtual = canvasCarteirinha(fotoImg, logoImg);
      canvasAtual.className = "v27-canvas-previa";
      const previa = tela.querySelector("#v211-carteirinha-previa");
      if (previa) { previa.innerHTML = ""; previa.appendChild(canvasAtual); }
    };
    let fotoImg = null, logoImg = null, prontos = 0;
    const aoPronto = () => { if (++prontos >= 2) gerar(fotoImg, logoImg); };
    if (S.perfil && S.perfil.fotoPerfil) {
      const img = new Image();
      img.onload = () => { fotoImg = img; aoPronto(); };
      img.onerror = aoPronto;
      img.src = fotoSegura(S.perfil.fotoPerfil);
    } else aoPronto();
    const logo = new Image();
    logo.onload = () => { logoImg = logo; aoPronto(); };
    logo.onerror = aoPronto;
    logo.src = "icons/logo.png?v=2";
    gerar(null, null);
    tela.querySelectorAll("[data-v211]").forEach(b => {
      b.onclick = async () => {
        if (!canvasAtual) gerar(fotoImg, logoImg);
        if (b.dataset.v211 === "carteirinha-baixar") {
          baixarCanvas(canvasAtual, "carteirinha-fju.png");
          toast("Carteirinha baixada!");
        } else {
          await compartilharCanvas(canvasAtual, "carteirinha-fju.png",
            "Minha carteirinha do Esportes FJU!");
        }
      };
    });
  }
  const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  /* Aceita os dois formatos já gravados: app antigo
     {dia:"Sábado", horario:"16h"} e site {dia:6, hora:"16:00"}.
     Ao editar, grava o formato único {id, dia:0-6, hora}. */
  const agendaDiaNumero = item => {
    if (!item) return -1;
    if (typeof item.dia === "number") return item.dia;
    const texto = String(item.dia || "").trim().toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return DIAS_SEMANA.findIndex(d => texto.startsWith(
      d.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
  };
  const agendaHora = item => (item && (item.hora || item.horario)) || "";
  const agendaItens = () => (V.estado.agendaSemana || []).slice()
    .sort((a, b) => agendaDiaNumero(a) - agendaDiaNumero(b)
      || String(agendaHora(a)).localeCompare(String(agendaHora(b))));
  /* Agenda nas Novidades: só leitura, para todo mundo (nem líder/ADM
     edita aqui). Editar mora no Organizar, dentro da área ADM. */
  async function telaAgenda() {
    abrirTela("agenda", carregandoHtml("Agenda da semana"));
    await carregar();
    const hoje = new Date().getDay();
    const itens = agendaItens();
    const ordem = [1, 2, 3, 4, 5, 6, 0];
    abrirTela("agenda", cabecalho(icone("calendar_month") + "Agenda da semana da FJU",
        "Dias e horários fixos da região, sempre visíveis")
      + ordem.map(dia => {
          const doDia = itens.filter(i => agendaDiaNumero(i) === dia);
          return `<div class="cartao"><h2>${DIAS_SEMANA[dia]}${dia === hoje ? " • hoje" : ""}</h2>`
            + (doDia.length ? doDia.map(i => `<div class="v27-item">
                <div class="cresce"><strong>${esc(i.titulo)}</strong>
                  <div class="mini">${esc([agendaHora(i), i.local].filter(Boolean).join(" • "))}</div></div>
              </div>`).join("")
              : `<p class="sub">Nada fixo neste dia.</p>`)
            + `</div>`;
        }).join("")
      + `<p class="sub">Horários fixos da sua região. Eventos especiais ficam em Eventos e treinos.</p>`);
  }
  /* Editor da agenda: chamado só do Organizar (área líder/ADM). */
  function formAgenda(item) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    const hoje = new Date().getDay();
    formV27(item ? "Editar agenda" : "Novo item da agenda", [
      { id: "dia", rotulo: "Dia da semana", tipo: "select",
        opcoes: DIAS_SEMANA,
        valor: DIAS_SEMANA[item ? agendaDiaNumero(item) : hoje] },
      { id: "hora", rotulo: "Hora", tipo: "time", valor: agendaHora(item) },
      { id: "titulo", rotulo: "O que acontece", valor: item && item.titulo,
        placeholder: "Ex.: Encontro da FJU" },
      { id: "local", rotulo: "Local", valor: item && item.local },
    ], async v => {
      if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
      if (!v.titulo) { toast("Escreva o que acontece."); return; }
      const dados = { dia: DIAS_SEMANA.indexOf(v.dia), hora: v.hora,
        titulo: v.titulo, local: v.local };
      V.estado.agendaSemana = V.estado.agendaSemana || [];
      if (item) { Object.assign(item, dados); delete item.horario; }
      else V.estado.agendaSemana.push(Object.assign({ id: novoId("ag") }, dados));
      if (await salvarEstado()) { toast("Agenda salva!"); telaAdminV27(); }
    });
  }
  function ligarAgendaAdmin() {
    const btnNovo = tela.querySelector("[data-v211-agenda-novo]");
    if (btnNovo) btnNovo.onclick = () => formAgenda(null);
    tela.querySelectorAll("[data-v211-agenda-editar]").forEach(b => {
      b.onclick = () => formAgenda((V.estado.agendaSemana || [])
        .find(i => String(i.id) === b.dataset.v211AgendaEditar)
        || (V.estado.agendaSemana || [])[Number(b.dataset.v211AgendaIdx)]);
    });
    tela.querySelectorAll("[data-v211-agenda-excluir]").forEach(b => {
      b.onclick = () => {
        if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
        confirmarExcluir("este item da agenda", async () => {
          const lista = V.estado.agendaSemana || [];
          const alvo = lista.find(i => String(i.id) === b.dataset.v211AgendaExcluir)
            || lista[Number(b.dataset.v211AgendaIdx)];
          V.estado.agendaSemana = lista.filter(i => i !== alvo);
          if (await salvarEstado()) telaAdminV27();
        });
      };
    });
  }

  /* ---------------- hub (tela Novidades) ---------------- */
  async function telaHub() {
    abrirTela("hub", carregandoHtml("Novidades"));
    await carregar();
    await garantirCodigoConvite().catch(() => {});
    await processarConvitePendente().catch(() => {});
    await carregarRankingRegioes().catch(() => {});
    const nivel = nivelDe(V.meu.pontos || 0);
    abrirTela("hub", cabecalho(icone("auto_awesome") + "Novidades", "Tudo das novidades na sua região")
      + `<div class="cartao"><h2>Olá, ${esc((meuNome() || "").split(" ")[0])}! ${icone("waving_hand")}</h2>
           <p class="sub">Você tem <strong>${V.meu.pontos || 0} pontos</strong>
           <span class="v27-selo-nivel ${nivel.classe}">${nivel.nome}</span>
           • ${V.meu.figurinhas.length} figurinha(s) • ${V.meu.medalhas.length} medalha(s)</p>
           ${gradeAtalhos(true)}</div>`
      + htmlJovensRegiao() + htmlAmigosHome() + htmlLembreteTreinoHome()
      + htmlRankingRegioesHome() + htmlEventosHome() + htmlResultadosHome()
      + htmlEnquete(true) + htmlFotoDia()
      + htmlContagem() + htmlVersiculo() + htmlOfflineCard());
    ligarAtalhos(tela);
    ligarQueroIr(tela, telaHub);
    ligarVotos(tela, telaHub);
    ligarTreinoRespostas(tela, telaHub);
    ligarContagem();
  }
  function voltar() {
    limparTimers();
    const telao = document.querySelector("#v27-telao");
    if (telao) { telao.remove(); return; }
    /* Organizar as Novidades mora na área de Administração: o voltar
       de lá retorna para a Administração, não para as Novidades */
    if ((V.telaV27 === "admin" || V.telaV27 === "presenca")
        && window.__v27AdminDaAdministracao) {
      window.__v27AdminDaAdministracao = false;
      V.telaV27 = "";
      if (typeof telaAdmin === "function") { telaAdmin(); return; }
    }
    window.__v27Voltando = true;
    try {
      if (V.telaV27 === "projeto") telaProjetos();
      else if (V.telaV27 && V.telaV27 !== "hub" && V.telaV27 !== "visitante") telaHub();
      else if (typeof telaInicio === "function" && uid()) telaInicio();
      else if (typeof telaEntrada === "function") telaEntrada();
      return;
    } finally { window.__v27Voltando = false; }
  }
  function abrir(nome) {
    const telas = {
      hub: telaHub, eventos: telaEventos, resultados: telaResultados,
      votacoes: telaVotacoes, mural: telaMural, presenca: telaPresenca,
      diversao: telaDiversao, album: telaAlbum, perfil: telaPerfil,
      amigos: telaAmigos, ranking: telaRankingRegioes,
      torcida: telaFotoTorcida, historico: telaHistorico,
      time: telaTime, regioes: telaRegioes,
      admin: telaAdminV27, visitante: telaVisitante, projetos: telaProjetos,
      carteirinha: telaCarteirinha, agenda: telaAgenda,
      "minhas-presencas": telaMinhasPresencas,
    };
    (telas[nome] || telaHub)();
  }

  /* ---------------- eventos, treinos, amistosos, espera ---------------- */
  function formEvento(tipo, item, voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    const ehAmistoso = tipo === "amistoso";
    formV27((item ? "Editar " : "Novo ") + tipo, [
      ehAmistoso
        ? { id: "regiaoAdversaria", rotulo: "Região adversária", valor: item && item.regiaoAdversaria }
        : { id: "titulo", rotulo: "Título", valor: item && item.titulo,
            placeholder: tipo === "treino" ? "Ex.: Treino de futsal" : "Ex.: Amistoso de futsal" },
      { id: "modalidade", rotulo: "Modalidade", tipo: "select",
        opcoes: [""].concat((window.MODALIDADES || []).map(m => m.nome)),
        valor: item && item.modalidade },
      { id: "data", rotulo: "Data", tipo: "date", valor: (item && item.data) || hojeISO() },
      { id: "hora", rotulo: "Hora", tipo: "time", valor: item && item.hora },
      { id: "local", rotulo: "Local", valor: item && item.local },
      ...(ehAmistoso ? [
        { id: "placarA", rotulo: "Placar da nossa região (vazio = ainda não jogou)", tipo: "number", valor: item && item.placarA },
        { id: "placarB", rotulo: "Placar da outra região", tipo: "number", valor: item && item.placarB },
      ] : []),
    ], async v => {
      if (ehAmistoso && !v.regiaoAdversaria) { toast("Escreva a região adversária."); return; }
      if (!ehAmistoso && !v.titulo) { toast("Escreva o título."); return; }
      if (ehAmistoso) {
        v.placarA = v.placarA === 0 && !(item && item.placarA !== null) && !v.placarB ? null : v.placarA;
      }
      const lista = V.estado[tipo === "evento" ? "eventos" : tipo === "treino" ? "treinos" : "amistosos"];
      if (item) Object.assign(item, v);
      else lista.push(Object.assign({ id: novoId(tipo[0]) }, v));
      if (await salvarEstado()) { toast("Salvo!"); if (voltarAdmin) telaAdminV27(); else telaEventos(); }
    });
  }
  async function telaEventos() {
    abrirTela("eventos", carregandoHtml("Eventos"));
    await carregar(); await carregarUsuarios().catch(() => {});
    const hoje = hojeISO();
    const ordenar = lista => (lista || []).slice()
      .sort((a, b) => String(a.data).localeCompare(String(b.data)));
    const eventos = ordenar(V.estado.eventos);
    const treinos = ordenar(V.estado.treinos);
    const amistosos = ordenar(V.estado.amistosos);
    /* Desafiar outra região é da liderança: na tela pública o
       amistoso marcado só aparece com "Quero ir"; propor/editar/
       excluir fica na área do líder/ADM (Organizar as Novidades). */
    /* editar evento/treino/amistoso é só no Organizar (área ADM) */
    const secao = (titulo, lista, tipo, vazio) => `<div class="cartao"><h2>${titulo}</h2>`
      + (lista.length ? lista.map(ev => itemEventoHtml(ev, tipo)).join("")
        : `<p class="sub">${vazio}</p>`)
      + `</div>`;
    abrirTela("eventos", cabecalho(icone("calendar_month") + "Eventos da região",
        "Calendário, treinos e amistosos — toque em Quero ir")
      + htmlContagem()
      + secao(icone("calendar_month") + "Calendário de eventos", eventos, "evento",
          "Nenhum evento marcado ainda.")
      + secao(icone("sprint") + "Convites para treino", treinos, "treino", "Nenhum treino marcado ainda.")
      + (proximosTreinos().length
          ? `<div class="cartao"><h2>${icone("alarm")} Lembrete de treino — você vai?</h2>
               <p class="sub">Responda Sim ou Não para o líder saber quantos vão.</p>`
            + proximosTreinos().map(htmlLembreteTreino).join("") + `</div>`
          : "")
      + secao(icone("handshake") + "Desafio/amistoso entre regiões", amistosos, "amistoso",
          "Nenhum amistoso marcado ainda.")
      + `<div class="cartao"><h2>${icone("alarm")} Lembrete do jogo</h2>
           <p class="sub">Nos eventos que você marcou "Quero ir", o site avisa um dia antes
           (ao abrir o site; com permissão, também por notificação).</p>
           <button class="btn claro" data-v27="notificacao">Ativar notificações neste aparelho</button></div>`
      + htmlEspera());
    ligarContagem();
    ligarQueroIr(tela, telaEventos);
    ligarTreinoRespostas(tela, telaEventos);
    const acoes = { notificacao: async () => {
      if (!("Notification" in window)) { toast("Este navegador não tem notificação."); return; }
      const p = await Notification.requestPermission();
      toast(p === "granted" ? "Notificações ativadas!" : "Permissão não concedida.");
    } };
    ligarAcoesEspera(acoes, telaEventos);
    ligarAcoes(acoes);
  }
  /* confirmado na lista: pelo uid quando a entrada tem uid
     (melhoria 5/13); entrada antiga/manual, pelo nome */
  const esperaConfirmadaDe = (nome, espera, uidPessoa) =>
    (V.estado.espera || []).some(e =>
      norm(e.modalidade) === norm((espera && espera.modalidade) || "")
      && norm(e.genero) === norm((espera && espera.genero) || "")
      && (e.uid && uidPessoa ? e.uid === uidPessoa
          : slug(e.nome) === slug(nome || "")));
  const minhaEntradaEspera = () => {
    const minha = V.meu && V.meu.espera;
    if (!minha) return null;
    return (V.estado.espera || []).find(e =>
      norm(e.modalidade) === norm(minha.modalidade)
      && norm(e.genero) === norm(minha.genero)
      && (e.uid ? e.uid === uid() : slug(e.nome) === slug(meuNome()))) || null;
  };
  /* Lista de espera pública: meu pedido (aguardando/confirmado) + a
     lista confirmada pelo líder (resumo público do estado). Pedidos
     aguardando e adicionar/remover são só no Organizar. */
  function htmlEspera() {
    const minha = V.meu.espera;
    const confirmada = minha && esperaConfirmadaDe(meuNome(), minha, uid());
    const aprovados = (V.estado.espera || []).map(e =>
      `<div class="v27-item"><div class="cresce"><strong>${esc(e.nome)}</strong>
        <div class="mini">${esc(e.modalidade)} (${esc(rotuloGenero(e.genero))})</div></div></div>`).join("");
    return `<div class="cartao"><h2>${icone("hourglass_top")} Lista de espera</h2>
      <p class="sub">Modalidade lotou? Entre na lista de espera que o líder chama quando abrir vaga.</p>
      ${minha ? `<p class="sub">${icone("check_circle")} Você está na espera de <strong>${esc(minha.modalidade)}</strong>
          (${esc(rotuloGenero(minha.genero))}) — ${confirmada
            ? "<strong>confirmado pelo líder</strong> na lista abaixo."
            : "pedido aguardando o líder confirmar."}</p>
        ${(V.avisoVaga && norm(V.avisoVaga.modalidade) === norm(minha.modalidade))
          || (minhaEntradaEspera() && minhaEntradaEspera().avisoVagaEm)
          ? `<p class="sub"><strong>Abriu vaga!</strong> É a sua vez:
              confirme se inscrevendo na modalidade — a vaga não fica
              guardada sozinha e ninguém inscreve por você.</p>
             <button class="btn" data-v27="espera-inscrever">Ir para a inscrição de ${esc(minha.modalidade)}</button>`
          : ""}
        <button class="btn branco" data-v27="espera-sair">Sair da lista de espera</button>`
        : `<button class="btn claro" data-v27="espera-entrar">Entrar na lista de espera</button>`}
      ${aprovados ? `<h2 style="margin-top:14px">Na lista (confirmados pelo líder)</h2>${aprovados}` : ""}
      </div>`;
  }
  function htmlEsperaAdmin() {
    const pedidos = (V.usuarios || [])
      .filter(u => u.dados.espera
        && !esperaConfirmadaDe(u.dados.nome, u.dados.espera, u.uid));
    const aprovados = V.estado.espera || [];
    return `<div class="cartao"><h2>${icone("hourglass_top")} Lista de espera (liderança)</h2>
      <p class="sub">Pedidos aguardando confirmação e lista confirmada
        (o resumo confirmado aparece para todo mundo em Eventos).</p>`
      + (pedidos.length ? pedidos.map(u => `<div class="v27-item">
          <div class="cresce"><strong>${esc(u.dados.nome || "Sem nome")}</strong>
          <div class="mini">esperando vaga em ${esc(u.dados.espera.modalidade)}
            (${esc(rotuloGenero(u.dados.espera.genero))})${
            u.dados.espera.ts ? " desde " + dataBRdeTs(u.dados.espera.ts) : ""}</div></div>
          <button class="btn pequeno" data-v27="espera-aprovar-pedido"
            data-id="${esc(u.uid)}">Confirmar na lista</button></div>`).join("")
        : `<p class="sub">Nenhum pedido aguardando.</p>`)
      + (aprovados.length ? `<h2 style="margin-top:14px">Confirmados</h2>`
          + aprovados.map(e => `<div class="v27-item"><div class="cresce">
              <strong>${esc(e.nome)}</strong>
              <div class="mini">${esc(e.modalidade)} (${esc(rotuloGenero(e.genero))})${e.avisoVagaEm
                ? " • avisado de vaga em " + dataBRdeTs(e.avisoVagaEm) : ""}${e.uid
                ? "" : " • sem conta ligada (aviso só dentro do app/site)"}</div></div>
              <button class="btn pequeno perigo" data-v27="espera-remover"
                data-id="${esc(e.id)}">Remover</button></div>`).join("") : "")
      + `<button class="btn" data-v27="espera-adicionar">${icone("add")} Adicionar pessoa à lista</button>
      </div>`;
  }
  function ligarAcoesEspera(acoes, redesenhar) {
    acoes["espera-entrar"] = () => formV27("Lista de espera", [
      { id: "modalidade", rotulo: "Modalidade", tipo: "select",
        opcoes: (window.MODALIDADES || []).map(m => m.nome) },
      { id: "genero", rotulo: "Masculino ou feminino?", tipo: "select",
        opcoes: ["masculino", "feminino"] },
    ], async v => {
      V.meu.espera = { modalidade: v.modalidade, genero: v.genero, ts: Date.now() };
      await salvarMeu();
      toast("Você entrou na lista de espera de " + v.modalidade + ".");
      redesenhar();
    });
    acoes["espera-inscrever"] = () => {
      if (V.meu.espera && typeof telaEscolhaGenero === "function")
        telaEscolhaGenero(V.meu.espera.modalidade);
    };
    acoes["espera-sair"] = async () => {
      V.meu.espera = null; await salvarMeu(); toast("Você saiu da lista de espera."); redesenhar();
    };
    acoes["espera-adicionar"] = () => formV27("Adicionar à lista de espera", [
      { id: "nome", rotulo: "Nome da pessoa" },
      { id: "modalidade", rotulo: "Modalidade", tipo: "select",
        opcoes: (window.MODALIDADES || []).map(m => m.nome) },
      { id: "genero", rotulo: "Masculino ou feminino?", tipo: "select",
        opcoes: ["masculino", "feminino"] },
    ], async v => {
      if (!v.nome) { toast("Escreva o nome."); return; }
      if (!esperaConfirmadaDe(v.nome, v))
        V.estado.espera.push({ id: novoId("e"), nome: v.nome,
          modalidade: v.modalidade, genero: v.genero, ts: Date.now() });
      if (await salvarEstado()) redesenhar();
    });
    acoes["espera-aprovar-pedido"] = async pessoaUid => {
      const u = (V.usuarios || []).find(x => x.uid === pessoaUid);
      if (!u || !u.dados.espera) return;
      const existente = (V.estado.espera || []).find(e =>
        slug(e.nome) === slug(u.dados.nome || "")
        && norm(e.modalidade) === norm(u.dados.espera.modalidade)
        && norm(e.genero) === norm(u.dados.espera.genero));
      if (existente && !existente.uid) existente.uid = u.uid;
      else if (!existente)
        V.estado.espera.push({ id: novoId("e"),
          nome: u.dados.nome || "Sem nome", uid: u.uid,
          modalidade: u.dados.espera.modalidade,
          genero: u.dados.espera.genero,
          ts: u.dados.espera.ts || Date.now() });
      if (await salvarEstado()) {
        toast("Confirmado na lista de espera!"); redesenhar();
      }
    };
    acoes["espera-remover"] = id => confirmarExcluir("da lista de espera", async () => {
      V.estado.espera = V.estado.espera.filter(e => e.id !== id);
      if (await salvarEstado()) redesenhar();
    });
  }

  /* ---------------- resultados, súmulas e artilharia ---------------- */
  function artilharia() {
    const mapa = new Map();
    for (const s of V.estado.sumulas || []) {
      for (const g of s.gols || []) {
        const chave = norm(g.nome);
        if (!chave) continue;
        const atual = mapa.get(chave) || { nome: g.nome, time: g.time || "", qtd: 0 };
        atual.qtd += Number(g.qtd) || 0;
        if (g.time) atual.time = g.time;
        mapa.set(chave, atual);
      }
    }
    return [...mapa.values()].sort((a, b) => b.qtd - a.qtd);
  }
  function formResultado(item, voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    formV27(item ? "Editar resultado" : "Novo resultado", [
      { id: "modalidade", rotulo: "Modalidade", tipo: "select",
        opcoes: [""].concat((window.MODALIDADES || []).map(m => m.nome)),
        valor: item && item.modalidade },
      { id: "timeA", rotulo: "Time A", valor: item && item.timeA },
      { id: "placarA", rotulo: "Pontos/gols do time A", tipo: "number", valor: item && item.placarA },
      { id: "timeB", rotulo: "Time B", valor: item && item.timeB },
      { id: "placarB", rotulo: "Pontos/gols do time B", tipo: "number", valor: item && item.placarB },
      { id: "data", rotulo: "Data do jogo", tipo: "date", valor: (item && item.data) || hojeISO() },
    ], async v => {
      if (!v.timeA || !v.timeB) { toast("Escreva os dois times."); return; }
      if (item) Object.assign(item, v);
      else V.estado.resultados.push(Object.assign({ id: novoId("r") }, v));
      if (await salvarEstado()) { toast("Resultado salvo!");
        if (voltarAdmin) telaAdminV27(); else telaResultados(); }
    });
  }
  function formSumula(item, voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    const golsTexto = item ? (item.gols || [])
      .map(g => g.nome + " | " + (g.time || "") + " | " + g.qtd).join("\n") : "";
    formV27(item ? "Editar súmula" : "Nova súmula do jogo", [
      { id: "modalidade", rotulo: "Modalidade", tipo: "select",
        opcoes: [""].concat((window.MODALIDADES || []).map(m => m.nome)),
        valor: item && item.modalidade },
      { id: "data", rotulo: "Data", tipo: "date", valor: (item && item.data) || hojeISO() },
      { id: "timeA", rotulo: "Time A", valor: item && item.timeA },
      { id: "placarA", rotulo: "Placar A", tipo: "number", valor: item && item.placarA },
      { id: "timeB", rotulo: "Time B", valor: item && item.timeB },
      { id: "placarB", rotulo: "Placar B", tipo: "number", valor: item && item.placarB },
      { id: "gols", rotulo: "Gols/pontos — um por linha: Nome | Time | Quantidade",
        tipo: "textarea", linhas: 5, valor: golsTexto,
        placeholder: "João Santos | Guerreiros da Fé | 3" },
    ], async v => {
      if (!v.timeA || !v.timeB) { toast("Escreva os dois times."); return; }
      const gols = v.gols.split("\n").map(linha => {
        const p = linha.split("|").map(x => x.trim());
        return p[0] ? { nome: p[0], time: p[1] || "", qtd: Number(p[2]) || 1 } : null;
      }).filter(Boolean);
      const dados = { modalidade: v.modalidade, data: v.data, timeA: v.timeA,
        placarA: v.placarA, timeB: v.timeB, placarB: v.placarB, gols };
      if (item) Object.assign(item, dados);
      else V.estado.sumulas.push(Object.assign({ id: novoId("s") }, dados));
      if (await salvarEstado()) { toast("Súmula salva!");
        if (voltarAdmin) telaAdminV27(); else telaResultados(); }
    });
  }
  async function telaResultados() {
    abrirTela("resultados", carregandoHtml("Resultados"));
    await carregar();
    const resultados = (V.estado.resultados || []).slice()
      .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const sumulas = (V.estado.sumulas || []).slice()
      .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    const art = artilharia();
    abrirTela("resultados", cabecalho(icone("scoreboard") + "Resultados e súmulas",
        "Placares da semana, súmula do jogo e artilharia")
      + `<div class="cartao"><h2>${icone("sports_soccer")} Resultados dos jogos</h2>`
      + (resultados.length ? resultados.map(r =>
          `<div class="v27-placar"><span>${esc(r.timeA)}</span>
             <span class="nums">${esc(r.placarA)} x ${esc(r.placarB)}</span>
             <span>${esc(r.timeB)}</span></div>
           <p class="sub" style="text-align:center">${esc([r.modalidade, dataBR(r.data)].filter(Boolean).join(" • "))}</p>`
          ).join("")
        : `<p class="sub">Nenhum resultado publicado ainda.</p>`)
      + `</div>`
      + `<div class="cartao"><h2>${icone("assignment")} Súmulas</h2>`
      + (sumulas.length ? sumulas.map(s =>
          `<div class="v27-item"><div class="cresce">
             <strong>${esc(s.timeA)} ${esc(s.placarA)} x ${esc(s.placarB)} ${esc(s.timeB)}</strong>
             <div class="mini">${esc([s.modalidade, dataBR(s.data)].filter(Boolean).join(" • "))}</div>
             ${(s.gols || []).length ? `<div class="mini">${icone("sports_soccer")} ${s.gols.map(g =>
               esc(g.nome) + " (" + esc(g.qtd) + ")").join(", ")}</div>` : ""}
           </div></div>`
          ).join("")
        : `<p class="sub">Nenhuma súmula ainda. A súmula guarda o placar e quem fez os gols/pontos.</p>`)
      + `</div>`
      + `<div class="cartao"><h2>${icone("sports_soccer")} Artilharia</h2>`
      + (art.length ? `<div class="v27-ranking">` + art.slice(0, 15).map((a, i) =>
          `<div class="v27-item"><span class="pos">${i + 1}º</span>
             <div class="cresce"><strong>${esc(a.nome)}</strong>
             <div class="mini">${esc(a.time)}</div></div>
             <strong>${a.qtd} gol(s)/ponto(s)</strong></div>`).join("") + `</div>`
        : `<p class="sub">A artilharia aparece aqui a partir das súmulas.</p>`)
      + `</div>`);
    /* publicar resultado/súmula é só no Organizar (área ADM) */
  }

  /* ---------------- votações: enquete, melhor jogador, palpite, torcida, satisfação ---------------- */
  /* Enquete estilo WhatsApp (pedido do mestre Caio): campo da pergunta,
     opção 1 e, ao escrever nela, aparece a opção 2 (e assim por diante),
     botão "Adicionar opção" e botão de remover em cada opção. Nada de
     separar por vírgula/linha: cada opção é um campo. Os dados salvos
     continuam os mesmos de antes ({pergunta, opcoes:[...], ativa, ts}),
     então os votos já registrados (pelo número da opção) seguem valendo. */
  function formEnquete(voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode criar a enquete."); return; }
    const e = V.estado.enquete || {};
    const MAX_OPCOES = 12;
    abrirModal(`<h2>${icone("how_to_vote")} Enquete da região</h2>
      <label class="rotulo" for="enquete-pergunta">Pergunta</label>
      <input class="campo" id="enquete-pergunta" value="${esc(e.pergunta || "")}"
        placeholder="Ex.: Qual modalidade você quer no próximo torneio?">
      <label class="rotulo">Opções</label>
      <div id="enquete-opcoes"></div>
      <button type="button" class="enquete-adicionar" id="enquete-adicionar">
        ${icone("add")} Adicionar opção</button>
      <p class="sub">Escreva a opção 1 e a próxima aparece sozinha.
        Pode ter até ${MAX_OPCOES} opções.</p>
      <button class="btn" id="enquete-salvar">Publicar enquete</button>
      <button class="btn branco" id="enquete-cancelar">Cancelar</button>`);
    const caixa = $("#enquete-opcoes");
    const linhas = () => [...caixa.querySelectorAll(".enquete-opcao-linha")];
    const valores = () => linhas().map(l => l.querySelector("input").value);
    const renumerar = () => linhas().forEach((l, i) => {
      l.querySelector("input").placeholder = "Opção " + (i + 1);
      l.querySelector(".enquete-opcao-remover").hidden = linhas().length < 2;
    });
    const adicionarLinha = (valor, focar) => {
      if (linhas().length >= MAX_OPCOES) return null;
      const linha = document.createElement("div");
      linha.className = "enquete-opcao-linha";
      linha.innerHTML = `<input class="campo" value="${esc(valor || "")}">
        <button type="button" class="enquete-opcao-remover"
          aria-label="Remover esta opção" title="Remover esta opção">${icone("close")}</button>`;
      caixa.appendChild(linha);
      const input = linha.querySelector("input");
      input.addEventListener("input", () => {
        /* escreveu na última opção: a próxima aparece sozinha */
        if (input.value.trim() && linha === linhas()[linhas().length - 1]) {
          adicionarLinha("");
        }
        renumerar();
      });
      input.addEventListener("keydown", ev => {
        if (ev.key !== "Enter") return;
        ev.preventDefault();
        const proxima = linhas()[linhas().indexOf(linha) + 1]
          || adicionarLinha("");
        if (proxima) (proxima.querySelector ? proxima.querySelector("input") : proxima).focus();
      });
      linha.querySelector(".enquete-opcao-remover").onclick = () => {
        linha.remove();
        if (!linhas().length) adicionarLinha("");
        /* se a última ficou preenchida, volta a ter uma vazia no fim */
        const vs = valores();
        if (vs.length && vs[vs.length - 1].trim()) adicionarLinha("");
        renumerar();
      };
      renumerar();
      if (focar) input.focus();
      return linha;
    };
    const existentes = (e.opcoes || []).filter(o => String(o || "").trim());
    existentes.forEach(o => adicionarLinha(o));
    adicionarLinha("");   /* opção 1 vazia, ou a próxima depois das atuais */
    $("#enquete-adicionar").onclick = () => {
      if (linhas().length >= MAX_OPCOES) {
        toast("A enquete pode ter no máximo " + MAX_OPCOES + " opções.");
        return;
      }
      const vazia = linhas().find(l => !l.querySelector("input").value.trim());
      if (vazia) vazia.querySelector("input").focus();
      else adicionarLinha("", true);
    };
    $("#enquete-cancelar").onclick = fecharModal;
    $("#enquete-salvar").onclick = async ev => {
      if (ev.target.disabled) return;
      const pergunta = $("#enquete-pergunta").value.trim();
      const opcoes = valores().map(x => x.trim()).filter(Boolean);
      if (!pergunta || opcoes.length < 2) {
        toast("Escreva a pergunta e pelo menos 2 opções.");
        return;
      }
      ev.target.disabled = true;
      fecharModal();
      /* rodada nova (pergunta/opções mudaram) = id novo: votos da
         rodada anterior não contam mais. Só corrigir sem mudar nada
         mantém a rodada e os votos. */
      const mesmaRodada = e.id && e.pergunta === pergunta
        && JSON.stringify(e.opcoes || []) === JSON.stringify(opcoes);
      V.estado.enquete = { pergunta, opcoes, ativa: true,
        id: mesmaRodada ? e.id : novoId("enq"),
        ts: mesmaRodada ? (e.ts || Date.now()) : Date.now() };
      if (await salvarEstado()) {
        toast(mesmaRodada ? "Enquete salva!" : "Enquete publicada! Votos zerados para a nova rodada.");
        if (voltarAdmin) telaAdminV27(); else telaVotacoes();
      }
    };
  }
  function formMelhorJogador(voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    const mj = V.estado.melhorJogador;
    formV27("Melhor jogador da rodada", [
      { id: "rodada", rotulo: "Rodada (ex.: Rodada 3)", valor: mj && mj.rodada },
      { id: "candidatos", rotulo: "Candidatos (um por linha)", tipo: "textarea", linhas: 4,
        valor: mj ? (mj.candidatos || []).join("\n") : "" },
    ], async v => {
      const candidatos = v.candidatos.split("\n").map(x => x.trim()).filter(Boolean);
      if (candidatos.length < 2) { toast("Coloque pelo menos 2 candidatos."); return; }
      const mesmaRodada = mj && mj.id && mj.rodada === v.rodada
        && JSON.stringify(mj.candidatos || []) === JSON.stringify(candidatos);
      V.estado.melhorJogador = { rodada: v.rodada, candidatos, ativa: true,
        id: mesmaRodada ? mj.id : novoId("mj"),
        ts: mesmaRodada ? (mj.ts || Date.now()) : Date.now() };
      if (await salvarEstado()) {
        toast(mesmaRodada ? "Votação salva!" : "Nova rodada publicada! Votos zerados.");
        if (voltarAdmin) telaAdminV27(); else telaVotacoes();
      }
    });
  }
  function formCampeaoAtual(voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    formV27("Campeão definido", [
      { id: "campeao", rotulo: "Nome do time campeão (vazio reabre o palpite)",
        valor: V.estado.campeaoAtual || "" },
    ], async v => {
      V.estado.campeaoAtual = v.campeao;
      if (await salvarEstado()) {
        toast(v.campeao
          ? "Campeão definido! Palpite fechado; quem acertou já pode resgatar."
          : "Campeão removido: palpite reaberto.");
        if (voltarAdmin) telaAdminV27(); else telaVotacoes();
      }
    });
  }
  async function telaVotacoes() {
    abrirTela("votacoes", carregandoHtml("Votações"));
    await carregar();
    const mj = V.estado.melhorJogador;
    const agregadosMelhorDaRodada = V.agregados && mj
      && (!V.agregados.melhorId || V.agregados.melhorId === mj.id);
    const votosMelhor = nome => agregadosMelhorDaRodada
      ? ((V.agregados.votoMelhor || {})[nome] || 0)
      : (V.usuarios || []).filter(u => votoContaMelhor(u.dados)
          && u.dados.votoMelhor === nome).length;
    const meuVotoMelhor = votoContaMelhor(V.meu) ? V.meu.votoMelhor : "";
    const totalTorcida = V.agregados ? (V.agregados.torcidaTotal || 0)
      : (V.usuarios || []).reduce((s, u) => s + (u.dados.torcida || 0), 0);
    const avaliacaoTotal = V.agregados ? (V.agregados.avaliacaoTotal || 0)
      : (V.usuarios || []).filter(u => u.dados.avaliacao > 0).length;
    const media = avaliacaoTotal
      ? ((V.agregados ? V.agregados.avaliacaoSoma
          : (V.usuarios || []).reduce((s, u) => s + (u.dados.avaliacao > 0 ? u.dados.avaliacao : 0), 0))
        / avaliacaoTotal) : 0;
    const campeaoAtual = V.estado.campeaoAtual || "";
    const palpiteCerto = campeaoAtual && V.meu.palpite
      && norm(V.meu.palpite) === norm(campeaoAtual);
    const jaPremiou = V.meu.palpitePremio === campeaoAtual && campeaoAtual;
    abrirTela("votacoes", cabecalho(icone("how_to_vote") + "Enquete e votações",
        "Sua opinião conta na região")
      + (htmlEnquete(false) || `<div class="cartao"><h2>${icone("how_to_vote")} Enquete da região</h2>
           <p class="sub">Nenhuma enquete aberta agora.</p></div>`)
      + `<div class="cartao"><h2>${icone("star")} Melhor jogador da rodada</h2>`
      + (mj && (mj.candidatos || []).length
          ? `<p class="sub">${esc(mj.rodada || "Vote no destaque da rodada")}</p>`
            + mj.candidatos.map(nome =>
              `<button type="button" class="v27-opcao ${meuVotoMelhor === nome ? "sel" : ""}"
                 data-v27-melhor="${esc(nome)}">${meuVotoMelhor === nome ? icone("check_circle") + " " : icone("star") + " "}${esc(nome)}
                 <span style="float:right;color:var(--cinza)">${votosMelhor(nome)} voto(s)</span></button>`).join("")
          : `<p class="sub">Nenhuma votação de melhor jogador aberta.</p>`)
      + `</div>`
      + `<div class="cartao"><h2>${icone("auto_awesome")} Palpite do campeão</h2>
           <p class="sub">Acerte quem vai ser o campeão e ganhe a figurinha dourada + 50 pontos!</p>
           ${campeaoAtual ? `<p class="sub">${icone("emoji_events")} Campeão definido: <strong>${esc(campeaoAtual)}</strong></p>` : ""}
           ${V.meu.palpite ? `<p class="sub">Seu palpite: <strong>${esc(V.meu.palpite)}</strong></p>` : ""}
           ${palpiteCerto && !jaPremiou
             ? `<button class="btn" data-v27="palpite-premio">${icone("celebration")} Você acertou! Pegar figurinha dourada</button>`
             : jaPremiou ? `<p class="sub">${icone("check_circle")} Prêmio do palpite já resgatado.</p>`
             : campeaoAtual
               ? `<p class="sub">${icone("lock")} Palpite fechado: o campeão já foi definido${V.meu.palpite ? " e seu palpite ficou registrado" : ""}.</p>`
               : `<button class="btn claro" data-v27="palpite">${V.meu.palpite ? "Trocar meu palpite" : "Dar meu palpite"}</button>`}
         </div>`
      + `<div class="cartao" style="text-align:center"><h2>${icone("campaign")} Contador de torcida</h2>
           <p style="font-size:44px;font-weight:900;color:var(--verde-escuro)">${totalTorcida}</p>
           <p class="sub">gritos de torcida da região • você já torceu ${V.meu.torcida || 0} vez(es)</p>
           <button class="btn" data-v27="torcida">${icone("campaign")} Torcer!</button></div>`
      + `<div class="cartao" style="text-align:center"><h2>${icone("star")} Pesquisa de satisfação</h2>
           <p class="sub">Como foi o último evento? Toque nas estrelas.</p>
           <div class="v27-estrelas">${[1, 2, 3, 4, 5].map(n =>
             `<button type="button" data-v27-estrela="${n}"
                class="${(V.meu.avaliacao || 0) >= n ? "acesa" : ""}"
                aria-label="${n} estrela(s)">${icone("star")}</button>`).join("")}</div>
           <p class="sub">${avaliacaoTotal
             ? "Média da região: " + media.toFixed(1).replace(".", ",")
               + " de 5 (" + avaliacaoTotal + " avaliação(ões))"
             : "Ninguém avaliou ainda."}</p></div>`);
    ligarVotos(tela, telaVotacoes);
    tela.querySelectorAll("[data-v27-melhor]").forEach(b => {
      b.onclick = async () => {
        V.meu.votoMelhor = b.dataset.v27Melhor;
        V.meu.votoMelhorId = (mj && mj.id) || "";
        await salvarMeu();
        toast("Voto registrado!"); telaVotacoes();
      };
    });
    tela.querySelectorAll("[data-v27-estrela]").forEach(b => {
      b.onclick = async () => {
        V.meu.avaliacao = Number(b.dataset.v27Estrela);
        await salvarMeu();
        toast("Obrigado pela avaliação!"); telaVotacoes();
      };
    });
    ligarAcoes({
      "palpite": async () => {
        if (V.estado.campeaoAtual) {
          toast("Palpite fechado: o campeão já foi definido.");
          telaVotacoes(); return;
        }
        let times = [];
        try {
          const publicos = await dbList(`regioes/${regiaoId()}/timesPublicos`);
          times = [...new Set(publicos.map(t => t.nomeTime).filter(Boolean))];
        } catch (e) { /* sem lista: digita livre */ }
        formV27("Palpite do campeão", [
          times.length
            ? { id: "palpite", rotulo: "Quem vai ser o campeão?", tipo: "select",
                opcoes: times, valor: V.meu.palpite }
            : { id: "palpite", rotulo: "Quem vai ser o campeão?", valor: V.meu.palpite },
        ], async v => {
          if (V.estado.campeaoAtual) {
            toast("Palpite fechado: o campeão já foi definido.");
            telaVotacoes(); return;
          }
          V.meu.palpite = v.palpite;
          await salvarMeu();
          toast("Palpite registrado: " + v.palpite);
          telaVotacoes();
        });
      },
      "palpite-premio": async () => {
        if (!palpiteCerto || jaPremiou) { telaVotacoes(); return; }
        const ganhou = await premiar(50, "esp:dourada-palpite",
          "Palpite certeiro!", "palpite:" + slug(campeaoAtual));
        if (ganhou || (V.meu.premios || [])
            .includes("palpite:" + slug(campeaoAtual))) {
          V.meu.palpitePremio = campeaoAtual;
          await salvarMeu();
        }
        telaVotacoes();
      },
      "torcida": async () => {
        V.meu.torcida = (V.meu.torcida || 0) + 1;
        await salvarMeu();
        telaVotacoes();
      },
    });
  }

  /* ---------------- mural, foto do dia, galeria, campeões ---------------- */
  function escolherFotoV27(aoEscolher) {
    if (typeof escolherImagem === "function") {
      escolherImagem(900, 900, async img => {
        aoEscolher(await imagemPequena(img.dataUrl, 640, 0.62));
      });
    } else toast("Escolha de imagem indisponível neste navegador.");
  }
  const hashMuralPendente = (pessoaUid, pendente) =>
    sha256("mural-recusado:" + pessoaUid + ":" + pendente.texto
      + ":" + (pendente.ts || 0));
  const hashMuralAprovado = (pessoaUid, pendente) =>
    sha256("mural-aprovado:" + pessoaUid + ":" + pendente.texto
      + ":" + (pendente.ts || 0));
  /* pendentes de verdade: fora os já aprovados (origemHash no mural)
     e os já recusados (hash em muralRecusados) */
  async function pendentesMuralAdmin() {
    const lista = [];
    for (const u of V.usuarios || []) {
      const pendente = u.dados.muralPendente;
      if (!pendente) continue;
      const [hRecusa, hAprovado] = await Promise.all([
        hashMuralPendente(u.uid, pendente),
        hashMuralAprovado(u.uid, pendente)]);
      if ((V.estado.muralRecusados || []).some(r => r.hash === hRecusa))
        continue;
      if ((V.estado.mural || []).some(m => m.origemHash === hAprovado))
        continue;
      lista.push(u);
    }
    return lista;
  }
  async function aprovarMural(pessoaUid, redesenhar) {
    const u = (V.usuarios || []).find(x => x.uid === pessoaUid);
    if (!u || !u.dados.muralPendente) return;
    const pendente = u.dados.muralPendente;
    const origemHash = await hashMuralAprovado(pessoaUid, pendente);
    const jaEsta = (V.estado.mural || []).some(m =>
      m.origemHash === origemHash
      || (norm(m.nome) === norm(u.dados.nome || "")
        && m.texto === pendente.texto));
    if (!jaEsta) {
      V.estado.mural.push({ id: novoId("m"),
        nome: u.dados.nome || "Sem nome", texto: pendente.texto,
        ts: Date.now(), origemHash });
    }
    if (await salvarEstado()) {
      toast(jaEsta ? "Esse recado já estava no mural (não duplicou)."
        : "Recado aprovado e publicado!");
      if (redesenhar) redesenhar();
    }
  }
  async function recusarMural(pessoaUid, redesenhar) {
    const u = (V.usuarios || []).find(x => x.uid === pessoaUid);
    if (!u || !u.dados.muralPendente) return;
    const hash = await hashMuralPendente(pessoaUid, u.dados.muralPendente);
    V.estado.muralRecusados = V.estado.muralRecusados || [];
    if (!V.estado.muralRecusados.some(r => r.hash === hash))
      V.estado.muralRecusados.push({ hash });
    V.estado.muralRecusados = V.estado.muralRecusados.slice(-100);
    if (await salvarEstado()) {
      toast("Recado recusado. A pessoa é avisada ao abrir o site e já pode escrever outro.");
      if (redesenhar) redesenhar();
    }
  }
  function formCampeao(voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    formV27("Registrar campeão", [
      { id: "nome", rotulo: "Nome do time/pessoa campeã" },
      { id: "modalidade", rotulo: "Modalidade", tipo: "select",
        opcoes: [""].concat((window.MODALIDADES || []).map(m => m.nome)) },
      { id: "ano", rotulo: "Ano", tipo: "number", valor: new Date().getFullYear() },
    ], async v => {
      if (!v.nome) { toast("Escreva o nome do campeão."); return; }
      V.estado.campeoes.push({ id: novoId("c"), nome: v.nome,
        modalidade: v.modalidade, regiao: regiaoNome(), ano: v.ano, ts: Date.now() });
      if (await salvarEstado()) {
        toast("Campeão registrado! (fica no histórico por 1 ano)");
        if (voltarAdmin) telaAdminV27(); else telaMural();
      }
    });
  }
  async function telaMural() {
    abrirTela("mural", carregandoHtml("Mural e fotos"));
    await carregar();
    const mural = (V.estado.mural || []).slice()
      .sort((a, b) => tsNum(b.ts) - tsNum(a.ts));
    const galeria = (V.estado.galeria || []).slice()
      .sort((a, b) => tsNum(b.ts) - tsNum(a.ts));
    const campeoes = (V.estado.campeoes || []).slice()
      .sort((a, b) => tsNum(b.ts) - tsNum(a.ts));
    abrirTela("mural", cabecalho(icone("photo_library") + "Mural e fotos",
        "Recados da região, foto do dia e galeria do torneio")
      + htmlFotoDia()
      + `<div class="cartao"><h2>${icone("chat_bubble")} Mural de recados</h2>`
      + (mural.length ? mural.map(m =>
          `<div class="v27-item"><div class="avatar" style="width:44px;height:44px;font-size:19px">
             ${esc((m.nome || "?").trim()[0].toUpperCase())}</div>
           <div class="cresce"><strong>${esc(m.nome)}</strong>
             <div class="mini">${esc(dataHoraBRdeTs(m.ts))}</div>
             <p>${esc(m.texto)}</p></div>
           </div>`).join("")
        : `<p class="sub">Nenhum recado ainda. Seja o primeiro!</p>`)
      + (V.meu.muralPendente
          ? `<p class="sub">${icone("hourglass_top")} Seu recado está aguardando aprovação do líder: “${esc(V.meu.muralPendente.texto)}”</p>`
          : `<textarea class="campo" id="v27-mural-texto" rows="3" maxlength="500"
               placeholder="Escreva um recado para a região…"></textarea>
             <button class="btn claro" data-v27="mural-postar">Postar no mural (passa pelo líder)</button>`)
      + `</div>`
      + `<div class="cartao"><h2>${icone("image")} Galeria do torneio</h2>
           <div class="v27-aviso">${icone("warning")} As fotos da galeria são apagadas automaticamente depois de
             <strong>30 dias</strong>. Salve no seu aparelho as que quiser guardar.</div>`
      + (galeria.length ? `<div class="v27-galeria">` + galeria.map(f => {
          const src = fotoSegura(f.img);
          if (!src) return "";
          return `<figure><img src="${esc(src)}" alt="${esc(f.legenda || "Foto do torneio")}" data-v27-foto="${esc(f.id)}">
             <figcaption>${esc(f.legenda || "")} ${esc(dataBRdeTs(f.ts))}
             </figcaption></figure>`;
        }).join("") + `</div>`
        : `<p class="sub">Nenhuma foto na galeria ainda.</p>`)
      + `</div>`
      + `<div class="cartao"><h2>${icone("emoji_events")} Histórico de campeões</h2>
           <div class="v27-aviso">${icone("warning")} O histórico guarda os campeões por <strong>1 ano</strong>;
             depois disso é apagado automaticamente.</div>`
      + (campeoes.length ? campeoes.map(c =>
          `<div class="v27-item"><span style="font-size:30px">${icone("emoji_events")}</span>
             <div class="cresce"><strong>${esc(c.nome)}</strong>
               <div class="mini">${esc([c.modalidade, c.regiao, c.ano].filter(Boolean).join(" • "))}</div></div>
             <button class="btn pequeno claro" data-v27="certificado" data-id="${esc(c.id)}">Certificado PNG</button>
           </div>`).join("")
        : `<p class="sub">Nenhum campeão registrado ainda.</p>`)
      + `<button class="btn branco" data-v27="certificado-meu">${icone("school")} Gerar meu certificado de campeão</button>
         </div>`);
    tela.querySelectorAll("[data-v27-foto]").forEach(img => {
      img.onclick = () => abrirModal(`<h2>Foto do torneio</h2>
        <img class="v27-img-completa" src="${esc(fotoSegura(img.src))}" alt="Foto completa">
        <button class="btn" onclick="fecharModal()">Fechar</button>`);
    });
    ligarAcoes({
      "mural-postar": async () => {
        const texto = (tela.querySelector("#v27-mural-texto").value || "").trim();
        if (!texto) { toast("Escreva o recado primeiro."); return; }
        if (ehAdmin()) {
          V.estado.mural.push({ id: novoId("m"), nome: meuNome(), texto, ts: Date.now() });
          if (await salvarEstado()) { toast("Recado publicado no mural!"); telaMural(); }
        } else {
          V.meu.muralPendente = { texto, ts: Date.now() };
          await salvarMeu();
          toast("Recado enviado! Ele aparece depois que o líder aprovar.");
          telaMural();
        }
      },
      "certificado": id => {
        const c = (V.estado.campeoes || []).find(x => x.id === id);
        if (c) baixarCanvas(canvasCertificado(c.nome, c.modalidade,
          new Date(tsNum(c.ts) || Date.now()).toISOString()), "certificado-campeao.png");
      },
      "certificado-meu": () => formV27("Meu certificado de campeão", [
        { id: "nome", rotulo: "Nome no certificado", valor: meuNome() },
        { id: "modalidade", rotulo: "Modalidade", tipo: "select",
          opcoes: (window.MODALIDADES || []).map(m => m.nome) },
      ], v => {
        baixarCanvas(canvasCertificado(v.nome || meuNome(), v.modalidade, hojeISO()),
          "certificado-campeao.png");
        toast("Certificado gerado no seu aparelho!");
      }),
    });
  }

  /* ---------------- presença na igreja + ranking ---------------- */
  async function pessoasInscritas() {
    const times = await dbList(`regioes/${regiaoId()}/times`).catch(() => []);
    if (!V.usuarios) await carregarUsuarios().catch(() => {});
    /* Melhoria 13: pessoa = uid quando conhecido (capitão/jogador da
       inscrição, ou quem entrou nas Novidades); sem uid, pelo nome.
       Homônimos com uids diferentes NÃO fundem; inscrição sem uid só
       liga ao uid das Novidades se o nome é único lá. */
    const usuariosPorNome = {};
    for (const u of V.usuarios || []) {
      if (!u.uid || !u.dados || !u.dados.nome) continue;
      const k = slug(u.dados.nome);
      usuariosPorNome[k] = usuariosPorNome[k] || [];
      usuariosPorNome[k].push(u);
    }
    const pessoas = new Map();
    const adicionar = (nome, uidPessoa, extra) => {
      if (!nome) return;
      let uidFinal = uidPessoa || "";
      if (!uidFinal) {
        const candidatos = usuariosPorNome[slug(nome)] || [];
        if (candidatos.length === 1) uidFinal = candidatos[0].uid;
      }
      const chave = uidFinal ? "uid:" + uidFinal : "nome:" + slug(nome);
      if (!pessoas.has(chave))
        pessoas.set(chave, { chave, nome, uid: uidFinal, modalidades: [] });
      const pessoa = pessoas.get(chave);
      if (extra && !pessoa.modalidades.includes(extra))
        pessoa.modalidades.push(extra);
    };
    for (const t of times) {
      const rotulo = (t.modalidade || "") + " " + rotuloGenero(t.genero).toLowerCase()
        + (!t.individual && t.nomeTime ? " • " + t.nomeTime : "");
      if (t.individual) {
        adicionar((t.capitao && t.capitao.nome) || t.nome || t.nomeTime,
          (t.capitao && t.capitao.uid) || t.criadoPorUid || "",
          rotulo + " (individual)");
      } else if (t.capitao && t.capitao.nome)
        adicionar(t.capitao.nome, t.capitao.uid || t.criadoPorUid || "", rotulo);
      else if (t.capitaoNome) adicionar(t.capitaoNome, t.criadoPorUid || "", rotulo);
      for (const j of t.jogadores || []) adicionar(j.nome, j.uid || "", rotulo);
    }
    /* quem já entrou nas Novidades e quem já tem presença registrada
       também aparece p/ confirmar/desfazer, mesmo sem inscrição */
    for (const u of V.usuarios || [])
      if (u.dados && u.dados.nome) adicionar(u.dados.nome, u.uid, "");
    for (const [chave, valor] of Object.entries(V.estado.presencas || {}))
      adicionar(nomePresencaValor(chave, valor),
        uidPresencaValor(chave, valor), "");
    return [...pessoas.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }
  function rankingPresenca(mesAtual) {
    return rankingPresencaDe(V.estado.presencas || {},
      mesAtual ? hojeISO().slice(0, 7) : "");
  }
  /* Minhas presenças (usuário normal): só os dias em que EU fui e
     o meu lugar no ranking. Sem confirmar e sem lista dos outros. */
  async function telaMinhasPresencas() {
    abrirTela("minhas-presencas", carregandoHtml("Minhas presenças"));
    await carregar();
    const dias = meusDiasPresenca();
    const mes = hojeISO().slice(0, 7);
    const noMes = dias.filter(d => d.startsWith(mes)).length;
    const ranking = meuRankingPresenca();
    abrirTela("minhas-presencas",
      cabecalho(icone("how_to_reg") + "Minhas presenças",
        regiaoNome() + " • Esportes FJU")
      + `<div class="cartao"><h2>${icone("check_circle")} Dias em que você foi</h2>`
      + (dias.length
        ? dias.slice().reverse().map(d =>
            `<div class="v27-item"><div class="cresce">
               <strong>${dataBR(d)}</strong></div>
               <strong>${icone("check_circle")}</strong></div>`).join("")
        : `<p class="sub">Nenhuma presença registrada ainda. Quando a
             liderança confirmar sua presença na igreja, o dia
             aparece aqui.</p>`)
      + `</div>`
      + `<div class="cartao"><h2>${icone("workspace_premium")} Seu ranking de presença</h2>
           <p class="sub"><strong>${noMes} presença(s)</strong> neste mês
             • ${dias.length} no total</p>`
      + (ranking.posicao
        ? `<p class="sub">Você está em <strong>${ranking.posicao}º</strong>
             no ranking de presença do mês.</p>`
        : (noMes
          ? `<p class="sub">Seu lugar no ranking do mês aparece quando
               a liderança sincronizar.</p>` : ""))
      + `</div>`);
  }
  async function telaPresenca() {
    if (!ehAdmin()) {
      toast("Presença é só do líder/ADM/dono, na área de Administração.");
      telaHub(); return;
    }
    abrirTela("presenca", carregandoHtml("Presença"));
    await carregar();
    const hoje = hojeISO();
    let inscritos = [];
    if (ehAdmin()) inscritos = await pessoasInscritas();
    const rankingMes = rankingPresenca(true);
    const rankingGeral = rankingPresenca(false);
    const listaRanking = (lista, vazio) => lista.length
      ? `<div class="v27-ranking">` + lista.slice(0, 20).map((p, i) =>
          `<div class="v27-item"><span class="pos">${i + 1}º</span>
             <div class="cresce"><strong>${esc(p.nome)}</strong>
               <div class="mini">dias: ${p.dias.slice().sort().map(dataBR).join(", ")}</div></div>
             <strong>${p.qtd} presença(s)</strong></div>`).join("") + `</div>`
      : `<p class="sub">${vazio}</p>`;
    abrirTela("presenca", cabecalho(icone("how_to_reg") + "Presença na igreja",
        "Confirmação de quem compareceu")
      + (ehAdmin() ? `<div class="cartao"><h2>${icone("check_circle")} Confirmar presença de hoje (${dataBR(hoje)})</h2>
           <p class="sub">Botão ao lado do nome de cada inscrito. Cada dia que a pessoa vier,
             confirme de novo: os dias ficam registrados na conta dela (homônimo não mistura).</p>`
          + (inscritos.length ? inscritos.map(p => {
              const dias = diasPresencaDaPessoa(V.estado.presencas, p, inscritos);
              const veioHoje = dias.includes(hoje);
              return `<div class="v27-item"><div class="cresce">
                  <strong>${esc(p.nome)}</strong>
                  <div class="mini">${esc([...new Set(p.modalidades)].join(", "))}</div>
                  <div class="mini">${dias.length
                    ? "Presenças: " + dias.slice().sort().map(dataBR).join(", ")
                    : "Nenhuma presença registrada ainda."}</div></div>
                <button type="button" class="btn pequeno ${veioHoje ? "" : "claro"}"
                  data-v27-presenca="${esc(p.chave)}" data-nome="${esc(p.nome)}"
                  data-uid="${esc(p.uid || "")}">
                  ${veioHoje ? icone("check_circle") + " Veio hoje" : "Confirmar presença"}</button></div>`;
            }).join("")
            : `<p class="sub">Nenhum inscrito encontrado na região ainda.</p>`)
          + `</div>` : "")
      + `<div class="cartao"><h2>${icone("workspace_premium")} Ranking de presença do mês</h2>`
      + listaRanking(rankingMes, "Nenhuma presença registrada neste mês ainda.") + `</div>`
      + `<div class="cartao"><h2>${icone("assignment")} Presenças registradas (geral)</h2>`
      + listaRanking(rankingGeral, "Nenhuma presença registrada ainda.") + `</div>`
      + `<div class="cartao"><h2>${icone("campaign")} Avisos da liderança</h2>
           <p class="sub">Inscrições novas e contatos ficam só aqui,
             na área do líder/ADM — confira em Administração, em Inscrições.</p>
           <label class="rotulo" for="v27-export-modalidade">Modalidade (exportar)</label>
           <select class="campo" id="v27-export-modalidade">
             <option value="">Todas as modalidades</option>
             ${(window.MODALIDADES || []).map(m =>
               `<option value="${esc(m.nome)}">${esc(m.nome)}</option>`).join("")}
           </select>
           <div class="linha-botoes">
             <button type="button" class="btn" data-v27-exportar="vcf">Exportar contatos (.vcf)</button>
             <button type="button" class="btn claro" data-v27-exportar="csv">Exportar (.csv)</button>
           </div></div>`);
    tela.querySelectorAll("[data-v27-exportar]").forEach(b => {
      b.onclick = () => exportarContatos(b.dataset.v27Exportar);
    });
    tela.querySelectorAll("[data-v27-presenca]").forEach(b => {
      b.onclick = async () => {
        if (!ehAdmin()) { toast("Só líder/ADM confirma presença."); return; }
        const pessoa = { nome: b.dataset.nome, uid: b.dataset.uid || "" };
        const chave = chavePresencaPessoa(pessoa);
        V.estado.presencas = V.estado.presencas || {};
        const registro = { nome: pessoa.nome,
          dias: diasPresencaDaPessoa(V.estado.presencas, pessoa, inscritos) };
        if (pessoa.uid) registro.uid = pessoa.uid;
        if (registro.dias.includes(hoje)) {
          registro.dias = registro.dias.filter(d => d !== hoje);
          toast("Presença de hoje desfeita para " + registro.nome + ".");
        } else {
          registro.dias.push(hoje);
          toast("Presença confirmada: " + registro.nome);
        }
        registro.dias.sort();
        /* consome só os registros DESTA pessoa: o do uid dela e, se o
           nome é único, o antigo por nome (migra p/ a chave nova).
           Registro de homônimo nunca é apagado/fundido aqui. */
        const homonimos = inscritos.filter(p =>
          slug(p.nome) === slug(pessoa.nome)).length;
        for (const c of Object.keys(V.estado.presencas)) {
          const uidRegistro = uidPresencaValor(c, V.estado.presencas[c]);
          if (c !== chave && ((pessoa.uid && uidRegistro === pessoa.uid)
              || (!uidRegistro && homonimos <= 1
                  && presencaEhDe(c, V.estado.presencas[c], pessoa.nome))))
            delete V.estado.presencas[c];
        }
        V.estado.presencas[chave] = registro;
        if (await salvarEstado()) telaPresenca();
      };
    });
  }

  /* ---------------- diversão: versículo, quiz, quem sou eu, desafio, missão, medalha ---------------- */
  function formPergunta(tipo, atual, voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    const ehQuiz = tipo === "quiz";
    formV27(ehQuiz ? "Quiz bíblico da semana" : "Quem sou eu? bíblico", [
      { id: "pergunta", rotulo: ehQuiz ? "Pergunta" : "Dica (sem falar o nome)",
        valor: atual && (atual.pergunta || atual.dica) },
      { id: "opcoes", rotulo: "Opções (uma por linha)", tipo: "textarea", linhas: 4,
        valor: atual ? (atual.opcoes || []).join("\n") : "" },
      { id: "correta", rotulo: "Número da opção certa (1, 2, 3…)", tipo: "number",
        valor: atual ? (atual.correta || 0) + 1 : 1 },
    ], async v => {
      const opcoes = v.opcoes.split("\n").map(x => x.trim()).filter(Boolean);
      if (!v.pergunta || opcoes.length < 2) { toast("Escreva a pergunta/dica e pelo menos 2 opções."); return; }
      const dados = { opcoes, correta: Math.min(opcoes.length - 1, Math.max(0, v.correta - 1)),
        semana: semanaAtual() };
      if (ehQuiz) V.estado.quiz = Object.assign({ pergunta: v.pergunta }, dados);
      else V.estado.quemSouEu = Object.assign({ dica: v.pergunta }, dados);
      if (await salvarEstado()) { toast("Publicado para esta semana! Quem já respondeu nesta semana não pontua de novo.");
        if (voltarAdmin) telaAdminV27(); else telaDiversao(); }
    });
  }
  function formDesafioMissao(tipo, voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    const atual = tipo === "desafio" ? V.estado.desafio : V.estado.missao;
    formV27(tipo === "desafio" ? "Desafio da semana" : "Missão secreta do líder", [
      { id: "titulo", rotulo: "Título", valor: atual && atual.titulo },
      { id: "descricao", rotulo: "Descrição", tipo: "textarea", linhas: 3,
        valor: atual && atual.descricao },
    ], async v => {
      if (!v.descricao) { toast("Escreva a descrição."); return; }
      const dados = { titulo: v.titulo, descricao: v.descricao, semana: semanaAtual() };
      if (tipo === "desafio") V.estado.desafio = dados; else V.estado.missao = dados;
      if (await salvarEstado()) { toast("Publicado para esta semana! Quem já concluiu nesta semana não pontua de novo.");
        if (voltarAdmin) telaAdminV27(); else telaDiversao(); }
    });
  }
  function htmlPergunta(tipo) {
    const dados = tipo === "quiz" ? V.estado.quiz : V.estado.quemSouEu;
    const titulo = tipo === "quiz" ? icone("psychology") + " Quiz bíblico da semana" : icone("person_search") + " Quem sou eu? bíblico";
    const jaRespondeu = tipo === "quiz"
      ? V.meu.quizSemana === (dados && dados.semana)
      : V.meu.quemSemana === (dados && dados.semana);
    let corpo;
    if (!dados || !(dados.opcoes || []).length
        || semanaNorm(dados.semana) !== semanaAtual()) {
      corpo = `<p class="sub">Nada publicado para esta semana ainda.</p>`;
    } else if (jaRespondeu) {
      const acertou = tipo === "quiz" ? V.meu.quizAcertou : V.meu.quemAcertou;
      corpo = `<p class="sub">${esc(dados.pergunta || dados.dica)}</p>
        <p class="sub">${acertou ? icone("check_circle") + " Você acertou esta semana! Volte na próxima."
          : icone("cancel") + " Não foi dessa vez. Semana que vem tem outra!"}</p>`;
    } else {
      corpo = `<p class="sub">${esc(dados.pergunta || dados.dica)}</p>
        <p class="sub">Valendo 20 pontos + figurinha. Só uma tentativa por semana!</p>`
        + dados.opcoes.map((op, i) =>
          `<button type="button" class="v27-opcao" data-v27-pergunta="${tipo}:${i}">${esc(op)}</button>`).join("");
    }
    return `<div class="cartao"><h2>${titulo}</h2>${corpo}</div>`;
  }
  function htmlDesafioMissao(tipo) {
    const dados = tipo === "desafio" ? V.estado.desafio : V.estado.missao;
    const titulo = tipo === "desafio" ? "Desafio da semana" : "Missão secreta do líder";
    const iconeTitulo = icone(tipo === "desafio" ? "local_fire_department" : "visibility_off");
    const feito = tipo === "desafio"
      ? V.meu.desafioSemana === (dados && dados.semana)
      : V.meu.missaoSemana === (dados && dados.semana);
    let corpo;
    if (!dados || !dados.descricao
        || semanaNorm(dados.semana) !== semanaAtual()) {
      corpo = `<p class="sub">Nada publicado para esta semana ainda.</p>`;
    } else if (feito) {
      corpo = `<p class="sub"><strong>${esc(dados.titulo || titulo)}</strong></p>
        <p class="sub">${esc(dados.descricao)}</p>
        <p class="sub">${icone("check_circle")} Concluído esta semana. Parabéns!</p>`;
    } else if (tipo === "missao") {
      corpo = `<p class="sub">O líder deixou uma missão secreta para esta semana,
          valendo 30 pontos + figurinha especial.</p>
        <button class="btn claro" data-v27="missao-revelar">${icone("visibility_off")} Revelar minha missão</button>
        <div id="v27-missao-texto" hidden>
          <p class="sub" style="margin-top:10px"><strong>${esc(dados.titulo || "Missão secreta")}</strong><br>
          ${esc(dados.descricao)}</p>
          <button class="btn" data-v27="missao-concluir">${icone("check_circle")} Cumpri a missão!</button>
        </div>`;
    } else {
      corpo = `<p class="sub"><strong>${esc(dados.titulo || "Desafio da semana")}</strong></p>
        <p class="sub">${esc(dados.descricao)}</p>
        <p class="sub">Valendo 30 pontos + figurinha especial.</p>
        <button class="btn" data-v27="desafio-concluir">${icone("check_circle")} Concluí o desafio!</button>`;
    }
    return `<div class="cartao"><h2>${iconeTitulo} ${titulo}</h2>${corpo}</div>`;
  }
  async function telaDiversao() {
    abrirTela("diversao", carregandoHtml("Quiz e desafios"));
    await carregar();
    const versiculos = versiculosPool(V.estado);
    const rankingQuiz = rankingPontos().slice(0, 10);
    abrirTela("diversao", cabecalho(icone("quiz") + "Quiz e desafios",
        "Pontos e figurinhas toda semana")
      + `<div class="v27-versiculo"><div style="font-size:26px">${icone("attractions")}</div>
           <p class="texto" id="v27-roleta-texto">${versiculos.length
             ? "Gire a roleta e receba um versículo para o seu dia."
             : "O líder ainda não colocou versículos na roleta."}</p>
           <p class="ref" id="v27-roleta-ref"></p>
           ${versiculos.length ? `<button type="button" class="btn pequeno" data-v27="roleta"
             style="margin-top:10px">${icone("attractions")} Girar a roleta de versículos</button>` : ""}
         </div>`
      + htmlPergunta("quiz") + htmlPergunta("quem")
      + htmlDesafioMissao("desafio") + htmlDesafioMissao("missao")
      + `<div class="cartao"><h2>${icone("military_tech")} Medalha por código</h2>
           <p class="sub">Recebeu um código do líder (em evento, torneio…)? Digite aqui para ganhar a medalha e os pontos.</p>
           <input class="campo" id="v27-medalha-codigo" placeholder="Ex.: FJU2026"
             style="text-transform:uppercase">
           <button class="btn claro" data-v27="medalha-resgatar">Resgatar medalha</button>
           ${V.meu.medalhas.length ? `<div class="v27-medalhas">${V.meu.medalhas.map(m =>
             `<span class="v27-medalha">${icone("military_tech")} ${esc(m)}</span>`).join("")}</div>` : ""}
         </div>`
      + `<div class="cartao"><h2>${icone("workspace_premium")} Ranking de pontos (quiz e desafios)</h2>`
      + (rankingQuiz.length ? `<div class="v27-ranking">` + rankingQuiz.map((u, i) =>
          `<div class="v27-item"><span class="pos">${i + 1}º</span>
             <div class="cresce"><strong>${esc(u.nome || "Sem nome")}</strong>
               <div class="mini">Nível ${nivelDe(u.pontos || 0).nome}</div></div>
             <strong>${u.pontos || 0} pts</strong></div>`).join("") + `</div>`
        : `<p class="sub">Ninguém pontuou ainda. Seja o primeiro!</p>`)
      + `</div>`);
    tela.querySelectorAll("[data-v27-pergunta]").forEach(b => {
      b.onclick = async () => {
        if (b.disabled) return;
        b.disabled = true;
        const [tipo, indice] = b.dataset.v27Pergunta.split(":");
        const dados = tipo === "quiz" ? V.estado.quiz : V.estado.quemSouEu;
        if (!dados || semanaNorm(dados.semana) !== semanaAtual()) {
          telaDiversao(); return;
        }
        const jaRespondeu = tipo === "quiz"
          ? V.meu.quizSemana === dados.semana
          : V.meu.quemSemana === dados.semana;
        if (jaRespondeu) { telaDiversao(); return; }
        const acertou = dados.correta !== undefined
          ? Number(indice) === dados.correta
          : dados.respostaHash === await sha256(
              "resposta:" + slug(dados.opcoes[Number(indice)] || ""));
        if (tipo === "quiz") { V.meu.quizSemana = dados.semana; V.meu.quizAcertou = acertou; }
        else { V.meu.quemSemana = dados.semana; V.meu.quemAcertou = acertou; }
        if (acertou) {
          await premiar(20, "esp:" + tipo + "-" + dados.semana,
            tipo === "quiz" ? "Resposta certa!" : "Você descobriu quem era!",
            tipo + ":" + dados.semana);
        } else {
          await salvarMeu();
          toast("Não foi dessa vez. Semana que vem tem outra!");
        }
        telaDiversao();
      };
    });
    ligarAcoes({
      "roleta": (id, botao) => {
        if (botao && botao.disabled) return;
        if (botao) botao.disabled = true;
        const texto = tela.querySelector("#v27-roleta-texto");
        const ref = tela.querySelector("#v27-roleta-ref");
        let giros = 0;
        const girar = setInterval(() => {
          const v = versiculos[Math.floor(Math.random() * versiculos.length)];
          texto.textContent = "“" + v.texto + "”";
          ref.textContent = v.ref || "";
          if (++giros >= 14) {
            clearInterval(girar);
            if (botao) botao.disabled = false;
            toast("Versículo para você: " + (v.ref || ""));
          }
        }, 110);
        V.timers.push(girar);
      },
      "desafio-concluir": async () => {
        const dados = V.estado.desafio;
        if (!dados || semanaNorm(dados.semana) !== semanaAtual()
            || V.meu.desafioSemana === dados.semana) {
          telaDiversao(); return;
        }
        V.meu.desafioSemana = dados.semana;
        await premiar(30, "esp:desafio-" + dados.semana,
          "Desafio concluído!", "desafio:" + dados.semana);
        telaDiversao();
      },
      "missao-revelar": () => {
        const caixa = tela.querySelector("#v27-missao-texto");
        if (caixa) caixa.hidden = false;
      },
      "missao-concluir": async () => {
        const dados = V.estado.missao;
        if (!dados || semanaNorm(dados.semana) !== semanaAtual()
            || V.meu.missaoSemana === dados.semana) {
          telaDiversao(); return;
        }
        V.meu.missaoSemana = dados.semana;
        await premiar(30, "esp:missao-" + dados.semana,
          "Missão cumprida!", "missao:" + dados.semana);
        telaDiversao();
      },
      "medalha-resgatar": async () => {
        const codigo = (tela.querySelector("#v27-medalha-codigo").value || "")
          .trim().toUpperCase();
        const medalha = (V.estado.medalhasCodigos || {})[codigo]
          || (V.estado.medalhasHashes || {})[
              await sha256("medalha:" + codigo)];
        if (!codigo || !medalha) { toast("Código não encontrado. Confira com o líder."); return; }
        if (V.meu.medalhas.includes(medalha.titulo)) {
          toast("Você já tem essa medalha."); return;
        }
        V.meu.medalhas.push(medalha.titulo);
        await premiar(Number(medalha.pontos) || 0, null,
          "Medalha conquistada: " + medalha.titulo + "!",
          "medalha:" + slug(medalha.titulo));
        telaDiversao();
      },
    });
  }

  /* ---------------- álbum de figurinhas, carta do jogador, foto com moldura ---------------- */
  function catalogoFigurinhas() {
    const catalogo = (window.MODALIDADES || []).map(m => "mod:" + m.nome);
    for (const c of V.estado.campeoes || []) catalogo.push("camp:" + c.id);
    for (const codigo of V.meu.figurinhas) {
      if (!catalogo.includes(codigo)) catalogo.push(codigo);
    }
    return catalogo;
  }
  function figurinhaHtml(codigo) {
    const tenho = V.meu.figurinhas.includes(codigo);
    const raridade = raridadeDe(codigo);
    return `<div class="v27-figurinha v27-fig-${tenho ? raridade : "bloqueada"}">
      <span class="escudo">${icone(tenho ? "shield" : "help")}</span>
      <strong>${tenho ? esc(tituloFigurinha(codigo)) : "Ainda não tem"}</strong>
      <span class="raridade">${tenho ? esc(raridade) : "bloqueada"}</span>
      ${tenho ? `<span class="cod">${esc(codigo)}</span>
        <button type="button" data-v27-fig-baixar="${esc(codigo)}">Baixar PNG</button>` : ""}
    </div>`;
  }
  async function telaAlbum() {
    abrirTela("album", carregandoHtml("Álbum de figurinhas"));
    await carregar();
    const catalogo = catalogoFigurinhas();
    const tenho = catalogo.filter(c => V.meu.figurinhas.includes(c)).length;
    abrirTela("album", cabecalho(icone("style") + "Álbum de figurinhas",
        "Geradas no seu aparelho — no servidor fica só o código de cada uma")
      + `<div class="cartao"><h2>Seu álbum: ${tenho} de ${catalogo.length}</h2>
           <div class="v27-barra"><i style="width:${catalogo.length ? Math.round(tenho * 100 / catalogo.length) : 0}%"></i></div>
           <p class="sub">Ganhe figurinhas no quiz, quem sou eu, desafio, missão e palpite do campeão.
             Comuns, raras e douradas, com brilho holográfico. Toque em Baixar PNG para guardar/compartilhar.</p>
           <div class="v27-album">${catalogo.map(figurinhaHtml).join("")}</div></div>`
      + `<div class="cartao"><h2>${icone("star")} Carta do jogador</h2>
           <p class="sub">Sua carta com nível, pontos, figurinhas e medalhas — gerada no aparelho.</p>
           <label class="rotulo">Sua modalidade</label>
           <select class="campo" id="v27-carta-modalidade">
             ${(window.MODALIDADES || []).map(m => `<option>${esc(m.nome)}</option>`).join("")}
           </select>
           <button class="btn" data-v27="carta">Gerar e baixar minha carta (PNG)</button>
           <div id="v27-carta-previa"></div></div>`
      + htmlFotoTorcida());
    tela.querySelectorAll("[data-v27-fig-baixar]").forEach(b => {
      b.onclick = () => baixarCanvas(canvasFigurinha(b.dataset.v27FigBaixar),
        "figurinha-" + b.dataset.v27FigBaixar.replace(/[^a-z0-9]+/gi, "-") + ".png");
    });
    ligarAcoes({
      "carta": () => {
        const modalidade = tela.querySelector("#v27-carta-modalidade").value;
        const canvas = canvasCartaJogador(meuNome(), modalidade);
        const previa = tela.querySelector("#v27-carta-previa");
        previa.innerHTML = "";
        canvas.className = "v27-canvas-previa";
        previa.appendChild(canvas);
        baixarCanvas(canvas, "carta-do-jogador.png");
        toast("Carta gerada!");
      }
    });
    ligarFotoTorcida(tela);
  }

  /* ---------------- perfil do jogador + tabela de pontos do ano ---------------- */
  async function telaPerfil() {
    abrirTela("perfil", carregandoHtml("Meu perfil"));
    await carregar();
    const nivel = nivelDe(V.meu.pontos || 0);
    const diasPresenca = meusDiasPresenca();
    const tabela = rankingPontos();
    abrirTela("perfil", cabecalho(icone("badge") + "Perfil do jogador",
        "Pontos, nível, medalhas e presenças")
      + `<div class="cartao" style="text-align:center">
           <div class="avatar" style="width:84px;height:84px;font-size:36px;margin:0 auto">
             ${S.perfil && S.perfil.fotoPerfil
               ? (fotoSegura(S.perfil.fotoPerfil)
                   ? `<img src="${esc(fotoSegura(S.perfil.fotoPerfil))}" alt="">`
                   : esc((meuNome() || "?").trim()[0].toUpperCase()))
               : esc((meuNome() || "?").trim()[0].toUpperCase())}</div>
           <h2 style="margin-top:10px">${esc(meuNome())}</h2>
           <p class="sub">${esc(regiaoNome())}</p>
           <p><span class="v27-selo-nivel ${nivel.classe}">Nível ${nivel.nome}</span></p>
           <p style="font-size:40px;font-weight:900;color:var(--verde-escuro)">${V.meu.pontos || 0} pontos</p>
           ${nivel.falta ? `<p class="sub">Faltam ${nivel.falta} pontos para o nível ${nivel.proximo}</p>
             <div class="v27-barra"><i style="width:${Math.min(100, Math.round((V.meu.pontos || 0) * 100 / (nivel.nome === "Bronze" ? 100 : 300)))}%"></i></div>`
             : `<p class="sub">Nível máximo! ${icone("emoji_events")}</p>`}
           <p class="sub">${icone("style")} ${V.meu.figurinhas.length} figurinha(s) • ${icone("military_tech")} ${V.meu.medalhas.length} medalha(s)
             • ${icone("check_circle")} ${diasPresenca.length} presença(s) registrada(s)</p>
           ${V.meu.medalhas.length ? `<div class="v27-medalhas" style="justify-content:center">
             ${V.meu.medalhas.map(m => `<span class="v27-medalha">${icone("military_tech")} ${esc(m)}</span>`).join("")}</div>` : ""}
           ${diasPresenca.length ? `<p class="sub">Dias de presença: ${
             diasPresenca.slice().sort().map(dataBR).join(", ")}</p>` : ""}
           <div class="v27-linha-acoes" style="justify-content:center">
             <button class="btn pequeno claro" data-v27-ir="album">Meu álbum</button>
             <button class="btn pequeno claro" data-v27-ir="historico">${icone("history")} Meu histórico</button>
             <button class="btn pequeno claro" data-v27-ir="amigos">${icone("group")} Desafio dos amigos</button>
             <button class="btn pequeno claro" data-v27-ir="diversao">Ganhar pontos</button>
             <button class="btn pequeno claro" data-v27="escuro">${LS.get("v27Escuro", false) ? icone("light_mode") + " Modo claro" : icone("dark_mode") + " Modo escuro"}</button>
           </div></div>`
      + `<div class="cartao"><h2>${icone("bar_chart")} Tabela de pontos do ano (${new Date().getFullYear()})</h2>
           <div class="v27-aviso">${icone("warning")} A tabela de pontos <strong>zera todo ano em janeiro</strong>,
             para todo mundo começar junto de novo.</div>`
      + (tabela.length ? `<div class="v27-ranking">` + tabela.slice(0, 30).map((u, i) =>
          `<div class="v27-item"><span class="pos">${i + 1}º</span>
             <div class="cresce"><strong>${esc(u.nome || "Sem nome")}${slug(u.nome || "") === slug(meuNome()) ? " (você)" : ""}</strong>
               <div class="mini"><span class="v27-selo-nivel ${nivelDe(u.pontos || 0).classe}">
                 ${nivelDe(u.pontos || 0).nome}</span></div></div>
             <strong>${u.pontos || 0} pts</strong></div>`).join("") + `</div>`
        : `<p class="sub">Ninguém pontuou ainda neste ano.</p>`)
      + `</div>`);
    ligarAtalhos(tela);
    ligarAcoes({ "escuro": () => {
      LS.set("v27Escuro", !LS.get("v27Escuro", false));
      aplicarEscuro(); telaPerfil();
    } });
  }

  /* ---------------- uniforme e escalação ---------------- */
  function formUniforme(nome, voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    const u = (V.estado.uniforme || {})[nome] || {};
    formV27("Uniforme e escalação — " + nome, [
      { id: "cor1", rotulo: "Cor principal do uniforme", tipo: "color",
        valor: corSegura(u.cor1, "#0b6b34") },
      { id: "cor2", rotulo: "Cor do detalhe", tipo: "color",
        valor: corSegura(u.cor2, "#ffd54d") },
      { id: "escudo", rotulo: "Texto/sigla do escudo", valor: u.escudo || "" },
      { id: "escalacao", rotulo: "Escalação (um jogador por linha, na ordem)",
        tipo: "textarea", linhas: 7,
        valor: ((V.estado.escalacao || {})[nome] || []).join("\n") },
    ], async v => {
      V.estado.uniforme[nome] = { cor1: corSegura(v.cor1, "#0b6b34"),
        cor2: corSegura(v.cor2, "#ffd54d"), escudo: v.escudo };
      V.estado.escalacao[nome] = v.escalacao.split("\n")
        .map(x => x.trim()).filter(Boolean);
      if (await salvarEstado()) { toast("Uniforme e escalação salvos!");
        if (voltarAdmin) telaAdminV27(); else telaTime(); }
    });
  }
  async function telaTime() {
    abrirTela("time", carregandoHtml("Uniforme e escalação"));
    await carregar();
    const modalidades = (window.MODALIDADES || []).map(m => m.nome)
      .filter(nome => (V.estado.uniforme || {})[nome] || (V.estado.escalacao || {})[nome]);
    const mostrar = modalidades.length ? modalidades : ["Futsal"];
    abrirTela("time", cabecalho(icone("apparel") + "Uniforme e escalação",
        "Cor, escudo e quem entra em campo")
      + mostrar.map(nome => {
          const u = (V.estado.uniforme || {})[nome] || {};
          const escalacao = (V.estado.escalacao || {})[nome] || [];
          return `<div class="cartao"><h2>${esc(nome)}</h2>
            <div class="v27-uniforme">
              <div class="v27-camisa" style="background:linear-gradient(150deg,${corSegura(u.cor1, "#0b6b34")},${corSegura(u.cor2, "#2e9e5b")})">${icone("apparel")}</div>
              <div><strong>Uniforme</strong>
                <div class="mini" style="color:var(--cinza)">Cor principal ${esc(u.cor1 || "verde")}
                  • detalhe ${esc(u.cor2 || "verde claro")}${u.escudo ? " • escudo " + esc(u.escudo) : ""}</div></div>
            </div>
            ${escalacao.length ? `<h2 style="margin-top:14px">Escalação</h2>
              <ol class="v27-escalacao">${escalacao.map((jogador, i) =>
                `<li><span class="num">${i + 1}</span><span>${esc(jogador)}</span></li>`).join("")}</ol>`
              : `<p class="sub" style="margin-top:10px">Escalação ainda não publicada.</p>`}
          </div>`;
        }).join(""));
    /* editar uniforme/escalação é só no Organizar (área ADM) */
  }

  /* ---------------- regiões, falar com o líder, convite QR ---------------- */
  function linkConvite() {
    return location.origin + location.pathname + "?regiao=" + encodeURIComponent(regiaoId());
  }
  function formLiderWhats(voltarAdmin) {
    if (!ehAdmin()) { toast("Só líder/ADM pode alterar isso."); return; }
    formV27("WhatsApp do líder", [
      { id: "numero", rotulo: "Número com DDD (só números)",
        valor: V.estado.liderWhats || "", placeholder: "83999990000" },
    ], async v => {
      V.estado.liderWhats = v.numero.replace(/\D/g, "");
      if (await salvarEstado()) { toast("WhatsApp do líder salvo!");
        if (voltarAdmin) telaAdminV27(); else telaRegioes(); }
    });
  }
  async function telaRegioes() {
    abrirTela("regioes", carregandoHtml("Regiões e convite"));
    await carregar();
    let regioes = [];
    try {
      const cfg = await dbGet("config/app");
      regioes = (cfg && cfg.regioes) || [];
    } catch (e) { regioes = []; }
    if (!regioes.length && regiaoId()) regioes = [{ id: regiaoId(), nome: regiaoNome() }];
    const whatsLider = String(V.estado.liderWhats || (S.regiao && S.regiao.liderWhats) || "")
      .replace(/\D/g, "");
    const grupo = typeof normalizarLinkGrupoWhatsApp === "function"
      ? normalizarLinkGrupoWhatsApp(S.regiao && S.regiao.linkWhatsApp) : "";
    const link = linkConvite();
    abrirTela("regioes", cabecalho(icone("map") + "Regiões ativas e convite",
        "Onde o Esportes FJU está acontecendo")
      + `<div class="cartao"><h2>${icone("map")} Mapa das regiões ativas</h2>
           <p class="sub">${regioes.length} região(ões) ativa(s) no Esportes FJU.
             A sua está destacada.</p>
           <div class="v27-regioes">${regioes.map(r =>
             `<div class="v27-regiao ${r.id === regiaoId() ? "atual" : ""}">
                <div class="pin">${icone("location_on")}</div><strong>${esc(r.nome)}</strong>
                <span>${r.id === regiaoId() ? "você está aqui" : "região ativa"}</span></div>`).join("")}
           </div></div>`
      + `<div class="cartao"><h2>${icone("chat_bubble")} Falar com o líder no WhatsApp</h2>
           ${whatsLider ? `<a class="btn" style="text-decoration:none" target="_blank" rel="noopener noreferrer"
               href="https://wa.me/${esc(typeof whatsappDigitos === "function" ? whatsappDigitos(whatsLider) : whatsLider)}?text=${encodeURIComponent("Olá! Sou do Esportes FJU (" + regiaoNome() + ") e preciso falar com o líder.")}">
               Chamar o líder no WhatsApp</a>`
             : grupo ? `<p class="sub">O número direto do líder ainda não foi cadastrado;
                 fale pelo grupo da região:</p>
               <a class="btn" style="text-decoration:none" target="_blank" rel="noopener noreferrer"
                 href="${esc(grupo)}">Entrar no grupo do WhatsApp</a>`
             : `<p class="sub">O líder ainda não cadastrou o WhatsApp nem o grupo da região.</p>`}
         </div>`
      + `<div class="cartao" style="text-align:center"><h2>${icone("qr_code_2")} Convite com QR Code</h2>
           <p class="sub">Mostre este código para um amigo entrar no Esportes FJU da sua região,
             ou compartilhe o link.</p>
           <div id="v27-qr-caixa"></div>
           <p class="v27-codigo" style="font-size:15px">${esc(link)}</p>
           <div class="v27-linha-acoes" style="justify-content:center">
             <button class="btn pequeno claro" data-v27="convite-copiar">Copiar link</button>
             <button class="btn pequeno claro" data-v27="convite-compartilhar">Compartilhar</button>
             <button class="btn pequeno claro" data-v27="convite-baixar">Baixar QR (PNG)</button>
           </div></div>`);
    const canvasQr = qrCanvas(link, 520);
    const caixaQr = tela.querySelector("#v27-qr-caixa");
    if (canvasQr && caixaQr) {
      canvasQr.className = "v27-qr";
      caixaQr.appendChild(canvasQr);
    } else if (caixaQr) {
      caixaQr.innerHTML = `<p class="sub">Link comprido demais para o QR: use o botão Copiar link.</p>`;
    }
    ligarAcoes({
      "convite-copiar": () => {
        if (typeof copiarTextoSite === "function") copiarTextoSite(link);
        else if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => toast("Copiado!"));
      },
      "convite-compartilhar": async () => {
        const dados = { title: "Esportes FJU", text: "Vem pro Esportes FJU da nossa região!", url: link };
        if (navigator.share) { try { await navigator.share(dados); } catch (e) { /* cancelou */ } }
        else if (typeof copiarTextoSite === "function") copiarTextoSite(link);
      },
      "convite-baixar": () => {
        if (canvasQr) baixarCanvas(canvasQr, "qr-convite-fju.png");
        else toast("QR indisponível para este link.");
      },
    });
  }

  /* ================= v2.8 ================= */

  /* ---- 2. contagem de jovens da região (documentos u_* carregados) ---- */
  function totalJovensRegiao() {
    if (V.agregados && V.agregados.jovens) return V.agregados.jovens;
    const vistos = new Set();
    for (const u of V.usuarios || []) if (u && u.uid) vistos.add(u.uid);
    if (uid()) vistos.add(uid());
    return vistos.size;
  }
  function htmlJovensRegiao() {
    const total = totalJovensRegiao();
    const comFigurinha = (V.usuarios || [])
      .filter(u => (u.dados.figurinhas || []).length).length;
    return `<div class="cartao v28-jovens">
      <div class="v28-jovens-numero">${total}</div>
      <div class="cresce"><h2>${icone("group")} Jovens na região</h2>
        <p class="sub">${total === 1
          ? "1 jovem já entrou no Esportes FJU de " + esc(regiaoNome()) + "."
          : total + " jovens já entraram no Esportes FJU de " + esc(regiaoNome()) + "."}
          ${comFigurinha ? comFigurinha + " já têm figurinha no álbum." : ""}
          Convide um amigo e esse número cresce!</p>
        <button type="button" class="btn pequeno claro" data-v27-ir="amigos">
          ${icone("group")} Desafio dos amigos</button></div></div>`;
  }

  /* ---- 3. desafio dos amigos: código próprio + link ?convite=CODIGO ---- */
  function normalizarCodigoConvite(codigo) {
    return String(codigo || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  }
  async function garantirCodigoConvite() {
    if (!V.meu || !uid()) return "";
    if (V.meu.codigoConviteAmigo) {
      if (!V.meuCodigoHash)
        V.meuCodigoHash = await hashCodigoAmigo(V.meu.codigoConviteAmigo);
      return V.meu.codigoConviteAmigo;
    }
    const hashesUsados = new Set(Object.keys(
      (V.agregados && V.agregados.codigosHash) || {}));
    const codigosUsados = new Set(Object.keys(
      (V.agregados && V.agregados.codigos) || {})
      .concat((V.usuarios || [])
        .map(u => normalizarCodigoConvite(u.dados.codigoConviteAmigo))
        .filter(Boolean)));
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let codigo = "", hash = "";
    do {
      codigo = "";
      const rnd = new Uint32Array(6);
      crypto.getRandomValues(rnd);
      for (const v of rnd) codigo += chars[v % chars.length];
      hash = await hashCodigoAmigo(codigo);
    } while (codigosUsados.has(codigo) || hashesUsados.has(hash));
    V.meu.codigoConviteAmigo = codigo;
    V.meuCodigoHash = hash;
    registrarHistorico("convite",
      "Criou o código de convite " + codigo + " do desafio dos amigos");
    await salvarMeu().catch(() => {});
    return codigo;
  }
  function linkDesafioAmigos() {
    return location.origin + location.pathname
      + "?convite=" + encodeURIComponent(V.meu ? V.meu.codigoConviteAmigo || "" : "");
  }
  function amigosQueEntraram() {
    const meuCodigo = normalizarCodigoConvite(V.meu && V.meu.codigoConviteAmigo);
    if (!meuCodigo) return [];
    if (ehAdmin() || DEMO) {
      if (V.usuarios && V.usuariosRegiao === regiaoId()
          && V.usuarios.length > 1) {
        return V.usuarios.filter(u => u.uid !== uid()
          && normalizarCodigoConvite(u.dados.convidadoPor) === meuCodigo);
      }
    }
    /* público: só pelo hash do meu código nos agregados (código puro
       não fica exposto); convites em claro só de agregados antigos */
    const porHash = V.meuCodigoHash
      && ((V.agregados && V.agregados.convitesHash) || {})[V.meuCodigoHash];
    if (porHash) return porHash.map(a =>
      ({ dados: { nome: a.nome, conviteResgatadoEm: a.ts } }));
    return (((V.agregados && V.agregados.convites) || {})[meuCodigo] || [])
      .map(a => ({ dados: { nome: a.nome, conviteResgatadoEm: a.ts } }));
  }
  /* lê o convite guardado (veio da URL ou digitado) e resgata uma vez:
     grava convidadoPor no meu documento + figurinha esp:convite */
  async function processarConvitePendente() {
    if (!V.meu || !uid() || V.processandoConvite) return false;
    const pendente = normalizarCodigoConvite(LS.get("v28ConvitePendente", ""));
    if (!pendente) return false;
    if (V.meu.convidadoPor) { LS.del("v28ConvitePendente"); return false; }
    if (pendente === normalizarCodigoConvite(V.meu.codigoConviteAmigo)) {
      LS.del("v28ConvitePendente");
      return false;
    }
    let dono = (V.usuarios || []).find(u => u.uid !== uid()
      && normalizarCodigoConvite(u.dados.codigoConviteAmigo) === pendente);
    if (!dono && V.agregados) {
      const h = await hashCodigoAmigo(pendente);
      const nomeDono = (V.agregados.codigosHash || {})[h]
        || (V.agregados.codigos || {})[pendente];
      if (nomeDono) dono = { dados: { nome: nomeDono } };
    }
    if (!dono) return false; /* código de outra região: fica guardado */
    V.processandoConvite = true;
    try {
      V.meu.convidadoPor = pendente;
      V.meu.conviteResgatadoEm = Date.now();
      const nova = ganharFigurinha("esp:convite");
      V.meu.pontos = (V.meu.pontos || 0) + 20;
      registrarHistorico("convite", "Entrou pelo convite de "
        + (dono.dados.nome || "um amigo") + " (código " + pendente + ")"
        + (nova ? " e ganhou a figurinha do convite" : "") + " +20 pontos");
      const salvou = await salvarMeu();
      if (salvou) LS.del("v28ConvitePendente");
      toast("Convite resgatado! Você entrou pelo convite de "
        + (dono.dados.nome || "um amigo") + ": +20 pontos"
        + (nova ? " e figurinha nova no álbum!" : "!"));
      return true;
    } finally { V.processandoConvite = false; }
  }
  function htmlAmigosHome() {
    const amigos = amigosQueEntraram();
    const podeResgatar = amigos.length >= 1
      && !(V.meu.figurinhas || []).includes("esp:amigos");
    return `<div class="cartao"><h2>${icone("group")} Desafio dos amigos</h2>
      <p class="sub">Seu código de convite é
        <strong class="v28-codigo-inline">${esc(V.meu.codigoConviteAmigo || "…")}</strong>.
        ${amigos.length
          ? amigos.length + " amigo(s) já entraram pelo seu convite: "
            + esc(amigos.map(u => u.dados.nome || "Sem nome").join(", ")) + "."
          : "Nenhum amigo entrou pelo seu convite ainda. Compartilhe seu link!"}
        ${podeResgatar ? "Você já pode resgatar a figurinha do desafio!" : ""}</p>
      <button type="button" class="btn claro" data-v27-ir="amigos">
        ${podeResgatar ? icone("style") + " Resgatar minha figurinha" : "Compartilhar meu convite"}</button></div>`;
  }
  async function telaAmigos() {
    abrirTela("amigos", carregandoHtml("Desafio dos amigos"));
    await carregar();
    await garantirCodigoConvite().catch(() => {});
    await processarConvitePendente().catch(() => {});
    const amigos = amigosQueEntraram();
    const link = linkDesafioAmigos();
    const temFigurinhaAmigos = (V.meu.figurinhas || []).includes("esp:amigos");
    let quemMeConvidou = null;
    if (V.meu.convidadoPor) {
      quemMeConvidou = (V.usuarios || []).find(u =>
        normalizarCodigoConvite(u.dados.codigoConviteAmigo)
          === normalizarCodigoConvite(V.meu.convidadoPor)) || null;
      if (!quemMeConvidou && V.agregados) {
        const h = await hashCodigoAmigo(V.meu.convidadoPor);
        const nomeDono = (V.agregados.codigosHash || {})[h]
          || (V.agregados.codigos || {})[normalizarCodigoConvite(V.meu.convidadoPor)];
        if (nomeDono) quemMeConvidou = { dados: { nome: nomeDono } };
      }
    }
    abrirTela("amigos", cabecalho(icone("group_add") + "Desafio dos amigos",
        "Convide amigos e ganhem figurinha juntos")
      + `<div class="cartao" style="text-align:center">
           <h2>Seu código de convite</h2>
           <p class="v27-codigo">${esc(V.meu.codigoConviteAmigo || "…")}</p>
           <p class="sub">Mande este link para um amigo. Quando ele entrar
             com o Google e escolher a região, o convite é resgatado
             sozinho: ele ganha a figurinha do convite e você libera a
             figurinha do desafio dos amigos.</p>
           <p class="v28-link-convite">${esc(link)}</p>
           <div class="v27-linha-acoes" style="justify-content:center">
             <button class="btn pequeno claro" data-v28="convite-copiar">Copiar link</button>
             <button class="btn pequeno claro" data-v28="convite-compartilhar">Compartilhar</button>
             <button class="btn pequeno claro" data-v28="codigo-copiar">Copiar código</button>
           </div></div>`
      + `<div class="cartao"><h2>${icone("celebration")} Amigos que entraram pelo seu convite: ${amigos.length}</h2>`
      + (amigos.length
          ? amigos.map(u => `<div class="v27-item"><div class="cresce">
              <strong>${esc(u.dados.nome || "Sem nome")}</strong>
              <div class="mini">entrou pelo seu código ${esc(V.meu.codigoConviteAmigo)}${
                u.dados.conviteResgatadoEm
                  ? " em " + dataBRdeTs(u.dados.conviteResgatadoEm) : ""}</div>
              </div><span>${icone("check_circle")}</span></div>`).join("")
          : `<p class="sub">Ainda nenhum. Compartilhe seu link no WhatsApp
              e chame a galera pro próximo jogo!</p>`)
      + (temFigurinhaAmigos
          ? `<p class="sub">${icone("style")} Você já resgatou a figurinha
              <strong>${esc(tituloFigurinha("esp:amigos"))}</strong>. Veja no álbum!</p>
             <button class="btn claro" data-v27-ir="album">Ver meu álbum</button>`
          : amigos.length >= 1
            ? `<button class="btn" data-v28="amigos-resgatar">
                 ${icone("style")} Resgatar figurinha do desafio (+30 pontos)</button>`
            : `<p class="sub">Quando o primeiro amigo entrar pelo seu convite,
                 o botão de resgatar a figurinha aparece aqui.</p>`)
      + `</div>`
      + (V.meu.convidadoPor
          ? `<div class="cartao"><h2>${icone("handshake")} Quem me convidou</h2>
               <p class="sub">Você entrou pelo convite de
               <strong>${esc(quemMeConvidou ? quemMeConvidou.dados.nome || "um amigo" : "um amigo")}</strong>
               (código ${esc(V.meu.convidadoPor)})${
                 V.meu.conviteResgatadoEm
                   ? " em " + dataBRdeTs(V.meu.conviteResgatadoEm) : ""}.
               A figurinha do convite já está no seu álbum.</p></div>`
          : `<div class="cartao"><h2>${icone("confirmation_number")} Recebeu um código de convite?</h2>
               <p class="sub">Digite o código do amigo que te convidou para
                 resgatar sua figurinha (uma vez só).</p>
               <input class="campo" id="v28-convite-manual" maxlength="12"
                 placeholder="Ex.: ABC234" style="text-transform:uppercase">
               <button class="btn claro" data-v28="convite-manual">Resgatar convite</button></div>`));
    ligarAtalhos(tela);
    tela.querySelectorAll("[data-v28]").forEach(b => {
      b.onclick = async () => {
        const acao = b.dataset.v28;
        if (acao === "convite-copiar") {
          if (typeof copiarTextoSite === "function") copiarTextoSite(link);
          else if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => toast("Copiado!"));
        } else if (acao === "codigo-copiar") {
          if (typeof copiarTextoSite === "function") copiarTextoSite(V.meu.codigoConviteAmigo);
        } else if (acao === "convite-compartilhar") {
          const dados = { title: "Esportes FJU",
            text: "Vem pro Esportes FJU comigo! Entra pelo meu convite (código "
              + V.meu.codigoConviteAmigo + ") e a gente ganha figurinha:",
            url: link };
          if (navigator.share) { try { await navigator.share(dados); } catch (e) { /* cancelou */ } }
          else if (typeof copiarTextoSite === "function") copiarTextoSite(link);
        } else if (acao === "amigos-resgatar") {
          if (!amigosQueEntraram().length) { toast("Nenhum amigo entrou pelo seu convite ainda."); return; }
          if (ganharFigurinha("esp:amigos")) {
            V.meu.pontos = (V.meu.pontos || 0) + 30;
            registrarHistorico("convite",
              "Resgatou a figurinha do desafio dos amigos (+30 pontos)");
            await salvarMeu();
            toast("Figurinha do desafio dos amigos resgatada! +30 pontos");
          } else toast("Você já resgatou essa figurinha.");
          telaAmigos();
        } else if (acao === "convite-manual") {
          const codigo = normalizarCodigoConvite(
            tela.querySelector("#v28-convite-manual").value);
          if (!codigo) { toast("Digite o código do convite."); return; }
          if (codigo === normalizarCodigoConvite(V.meu.codigoConviteAmigo)) {
            toast("Esse é o seu próprio código. Peça o código de um amigo.");
            return;
          }
          LS.set("v28ConvitePendente", codigo);
          const ok = await processarConvitePendente();
          if (!ok) {
            LS.del("v28ConvitePendente");
            toast("Código não encontrado nesta região. Confira o código e a região escolhida.");
          } else telaAmigos();
        }
      };
    });
  }

  /* ---- 6. ranking das regiões (coleção rankingRegioes) ---- */
  const mesAtualISO = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  };
  async function carregarRankingRegioes(forcar) {
    if (!forcar && V.rankingRegioes && Date.now() - V.rankingEm < 300000) {
      return V.rankingRegioes;
    }
    try {
      const docs = await dbList("rankingRegioes");
      V.rankingRegioes = docs.map(d => ({
        regiaoId: d.regiaoId || d._id,
        regiaoNome: d.regiaoNome || d.nome || d.regiaoId || d._id,
        mes: d.mes || "",
        total: Number(d.presencas !== undefined ? d.presencas : (d.total !== undefined ? d.total : d.jovens)) || 0,
        pontos: Number(d.pontos) || 0,
        atualizadoEm: d.atualizadoEm || 0,
      }));
      V.rankingEm = Date.now();
      guardarCacheLocal();
    } catch (e) {
      const cache = lerCacheLocal();
      V.rankingRegioes = V.rankingRegioes
        || (cache && Array.isArray(cache.rankingRegioes) ? cache.rankingRegioes : []);
    }
    return V.rankingRegioes;
  }
  function rankingDoMes() {
    const lista = (V.rankingRegioes || []).slice();
    const mes = mesAtualISO();
    const doMes = lista.filter(r => r.mes === mes);
    const usar = doMes.length ? doMes : lista;
    return {
      mes: doMes.length ? mes : (usar[0] && usar[0].mes) || mes,
      itens: usar.sort((a, b) => b.total - a.total || b.pontos - a.pontos),
    };
  }
  function htmlRankingRegioesHome() {
    const { mes, itens } = rankingDoMes();
    if (!itens.length) return "";
    return `<div class="cartao"><h2>${icone("workspace_premium")} Ranking das regiões (${esc(mes)})</h2>`
      + itens.slice(0, 3).map((r, i) =>
          `<div class="v27-item"><span class="pos" style="font-weight:900;color:var(--verde);min-width:34px;text-align:center">${i + 1}º</span>
             <div class="cresce"><strong>${esc(r.regiaoNome)}${r.regiaoId === regiaoId() ? " (sua região)" : ""}</strong>
               <div class="mini">${r.total} presença(s) no mês${r.pontos ? " • " + r.pontos + " pontos" : ""}</div></div>
             <strong>${r.total}</strong></div>`).join("")
      + `<button type="button" class="btn claro" data-v27-ir="ranking">
           Ver ranking completo</button></div>`;
  }
  async function publicarRankingRegiao() {
    if (!ehAdmin()) { toast("Só líder/ADM publica o total da região."); return false; }
    const mesISO = mesAtualISO();
    const totalMinha = (V.agregados && V.agregados.mes === mesISO
        && V.agregados.presencasMes)
      || rankingPresenca(true).reduce((soma, p) => soma + p.qtd, 0);
    const pontosMinha = rankingPontos()
      .reduce((soma, u) => soma + (u.pontos || 0), 0);
    const doc = {
      regiaoId: regiaoId(), regiaoNome: regiaoNome(), mes: mesISO,
      presencas: totalMinha, total: totalMinha,
      jovens: totalJovensRegiao(), pontos: pontosMinha,
      atualizadoEm: Date.now(),
    };
    try {
      await dbSet(`rankingRegioes/${regiaoId()}`, doc);
      V.rankingRegioes = (V.rankingRegioes || [])
        .filter(r => r.regiaoId !== regiaoId()).concat([doc]);
      V.rankingEm = Date.now();
      guardarCacheLocal();
      toast("Total do mês publicado no ranking das regiões!");
      return true;
    } catch (e) {
      toast(navigator.onLine
        ? "Não consegui publicar agora (a central pode ainda não ter liberado o ranking). Tente de novo depois."
        : "Sem internet: publique quando a internet voltar.");
      return false;
    }
  }
  async function telaRankingRegioes() {
    abrirTela("ranking", carregandoHtml("Ranking das regiões"));
    await carregar();
    await carregarRankingRegioes(true).catch(() => {});
    const { mes, itens } = rankingDoMes();
    const mesISO = mesAtualISO();
    const totalMinha = (V.agregados && V.agregados.mes === mesISO
        && V.agregados.presencasMes)
      || rankingPresenca(true).reduce((soma, p) => soma + p.qtd, 0);
    const pontosMinha = rankingPontos()
      .reduce((s, u) => s + (u.pontos || 0), 0);
    const minhaPublicada = itens.find(r => r.regiaoId === regiaoId());
    abrirTela("ranking", cabecalho(icone("workspace_premium") + "Ranking das regiões",
        "Presenças por região no mês de " + mes)
      + `<div class="cartao"><h2>Regiões no mês (${esc(mes)})</h2>
           <p class="sub">Cada líder publica o total de presenças da sua região
             no mês. Quem tem mais presença fica na frente!</p>`
      + (itens.length
          ? `<div class="v27-ranking">` + itens.map((r, i) =>
              `<div class="v27-item"><span class="pos">${i + 1}º</span>
                 <div class="cresce"><strong>${esc(r.regiaoNome)}${r.regiaoId === regiaoId() ? " (sua região)" : ""}</strong>
                   <div class="mini">${r.total} presença(s) no mês${r.pontos ? " • " + r.pontos + " pontos somados" : ""}${
                     r.atualizadoEm ? " • publicado em "
                       + dataBRdeTs(r.atualizadoEm) : ""}</div></div>
                 <strong>${r.total}</strong></div>`).join("") + `</div>`
          : `<p class="sub">Nenhuma região publicou o total deste mês ainda.</p>`)
      + `</div>`
      + `<div class="cartao"><h2>${icone("location_on")} ${esc(regiaoNome())} agora</h2>
           <p class="sub">Presenças neste mês: <strong>${totalMinha}</strong>
             • pontos somados da galera: <strong>${pontosMinha}</strong>
             ${minhaPublicada
               ? "• publicado no ranking: <strong>" + minhaPublicada.total + "</strong>"
               : "• ainda não publicado neste mês"}</p>`
      + `<p class="sub">O líder/ADM publica o total da região no ranking
           pelo Organizar as Novidades (área ADM).</p>`
      + `</div>`);
  }

  /* ---- 7. foto da torcida com moldura (foto + nome do time) ---- */
  function canvasFotoTorcida(img, nomeTime, logo) {
    const c = document.createElement("canvas");
    c.width = 1080; c.height = 1350;
    const ctx = c.getContext("2d");
    fundoGradiente(ctx, 1080, 1350, ["#07502a", "#0b6b34", "#2e9e5b"]);
    const x = 70, y = 70, w = 940, h = 940;
    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 52); else ctx.rect(x, y, w, h);
    ctx.clip();
    if (img) {
      const escala = Math.max(w / img.width, h / img.height);
      const iw = img.width * escala, ih = img.height * escala;
      ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    } else {
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ctx.fillRect(x, y, w, h);
      desenharIconeCanvas(ctx, "photo_camera", 540, 470, 220, "#ffffff");
      textoCentrado(ctx, "Sua foto da torcida aqui", 540, 640,
        "800 52px system-ui,sans-serif", "#ffffff", 860);
    }
    ctx.restore();
    ctx.strokeStyle = "#ffd54d"; ctx.lineWidth = 12;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 52); else ctx.rect(x, y, w, h);
    ctx.stroke();
    /* logo real do Esportes FJU no canto da moldura */
    if (logo) {
      ctx.save();
      ctx.beginPath(); ctx.arc(168, 168, 86, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = "#ffffff"; ctx.fillRect(82, 82, 172, 172);
      ctx.drawImage(logo, 82, 82, 172, 172);
      ctx.restore();
      ctx.strokeStyle = "#ffd54d"; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(168, 168, 86, 0, Math.PI * 2); ctx.stroke();
    }
    desenharIconeCanvas(ctx, "campaign", 392, 1078, 56, "#ffd54d");
    textoCentrado(ctx, "TORCIDA", 566, 1078,
      "900 46px system-ui,sans-serif", "#ffd54d", 960);
    textoCentrado(ctx, (nomeTime || "Meu time").toUpperCase(), 540, 1168,
      "900 84px system-ui,sans-serif", "#ffffff", 960);
    textoCentrado(ctx, "ESPORTES FJU • " + regiaoNome().toUpperCase(), 540, 1268,
      "800 42px system-ui,sans-serif", "#ffffff", 960);
    return c;
  }
  async function compartilharCanvas(canvas, nomeArquivo, texto) {
    try {
      const blob = await new Promise(res => canvas.toBlob(res, "image/png"));
      const arquivo = blob && window.File
        ? new File([blob], nomeArquivo, { type: "image/png" }) : null;
      if (arquivo && navigator.share
          && (!navigator.canShare || navigator.canShare({ files: [arquivo] }))) {
        await navigator.share({ title: "Foto da torcida — Esportes FJU",
          text: texto || "Minha foto da torcida no Esportes FJU!",
          files: [arquivo] });
        return true;
      }
    } catch (e) { if (e && e.name === "AbortError") return true; }
    baixarCanvas(canvas, nomeArquivo);
    toast("Compartilhar direto não deu neste aparelho: baixei a foto para você enviar.");
    return false;
  }
  function htmlFotoTorcida() {
    return `<div class="cartao"><h2>${icone("photo_camera")} Foto da torcida com moldura</h2>
      <p class="sub">Escolha sua foto, escreva o nome do seu time e baixe ou
        compartilhe com a moldura do Esportes FJU. A foto
        <strong>não sobe</strong> para a central: fica só no seu aparelho.</p>
      <label class="rotulo">Sua foto</label>
      <input class="campo" type="file" id="v28-torcida-foto" accept="image/*">
      <label class="rotulo">Nome do seu time</label>
      <input class="campo" id="v28-torcida-time" maxlength="40"
        placeholder="Ex.: Guerreiros da Fé"
        value="${esc(LS.get("v28TimeTorcida", ""))}">
      <div id="v28-torcida-previa"></div>
      <div class="v27-linha-acoes">
        <button class="btn pequeno claro" data-v28-torcida="gerar">${icone("image")} Gerar moldura</button>
        <button class="btn pequeno claro" data-v28-torcida="baixar">${icone("download")} Baixar foto</button>
        <button class="btn pequeno claro" data-v28-torcida="compartilhar">${icone("share")} Compartilhar</button>
      </div></div>`;
  }
  function ligarFotoTorcida(raiz) {
    const fotoInput = raiz.querySelector("#v28-torcida-foto");
    const timeInput = raiz.querySelector("#v28-torcida-time");
    const previa = raiz.querySelector("#v28-torcida-previa");
    if (!fotoInput || !timeInput || !previa) return;
    let fotoImg = null, logoImg = null, canvasAtual = null, registrou = false;
    const gerar = () => {
      const nomeTime = timeInput.value.trim();
      LS.set("v28TimeTorcida", nomeTime);
      canvasAtual = canvasFotoTorcida(fotoImg, nomeTime, logoImg);
      canvasAtual.className = "v27-canvas-previa";
      previa.innerHTML = "";
      previa.appendChild(canvasAtual);
      return canvasAtual;
    };
    const registrarSeFoto = () => {
      if (fotoImg && !registrou && V.meu) {
        registrou = true;
        registrarHistorico("torcida", "Criou a foto da torcida com moldura"
          + (timeInput.value.trim() ? " do time " + timeInput.value.trim() : ""));
        salvarMeu().catch(() => {});
      }
    };
    const logo = new Image();
    logo.onload = () => { logoImg = logo; if (document.body.contains(previa)) gerar(); };
    logo.onerror = () => { if (document.body.contains(previa)) gerar(); };
    logo.src = "icons/logo.png?v=2";
    gerar();
    fotoInput.onchange = () => {
      const arquivo = fotoInput.files && fotoInput.files[0];
      if (!arquivo) return;
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        fotoImg = img; registrou = false;
        gerar();
        toast("Foto na moldura! Confira e baixe ou compartilhe.");
      };
      img.onerror = () => { URL.revokeObjectURL(url); toast("Não consegui ler essa foto."); };
      img.src = url;
    };
    timeInput.oninput = () => gerar();
    raiz.querySelectorAll("[data-v28-torcida]").forEach(b => {
      b.onclick = async () => {
        const canvas = gerar();
        if (b.dataset.v28Torcida === "gerar") {
          registrarSeFoto();
          toast(fotoImg ? "Moldura gerada!" : "Escolha sua foto para completar a moldura.");
        } else if (b.dataset.v28Torcida === "baixar") {
          registrarSeFoto();
          baixarCanvas(canvas, "foto-torcida-fju.png");
          toast("Foto da torcida baixada!");
        } else if (b.dataset.v28Torcida === "compartilhar") {
          registrarSeFoto();
          await compartilharCanvas(canvas, "foto-torcida-fju.png",
            "Torcendo pelo " + (timeInput.value.trim() || "meu time")
            + " no Esportes FJU!");
        }
      };
    });
  }
  async function telaFotoTorcida() {
    abrirTela("torcida", carregandoHtml("Foto da torcida"));
    await carregar();
    abrirTela("torcida", cabecalho(icone("photo_camera") + "Foto da torcida",
        "Sua foto com a moldura do Esportes FJU")
      + htmlFotoTorcida()
      + `<div class="cartao"><h2>${icone("style")} Quer mais?</h2>
           <p class="sub">No álbum tem sua carta do jogador e as figurinhas
             para baixar e compartilhar também.</p>
           <button class="btn claro" data-v27-ir="album">Abrir meu álbum</button></div>`);
    ligarAtalhos(tela);
    ligarFotoTorcida(tela);
  }

  /* ---- 8. lembrete de treino: Sim/Não, contagens, nomes (admin) ---- */
  function proximosTreinos() {
    const hoje = hojeISO();
    return (V.estado.treinos || []).filter(t => t.data >= hoje)
      .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  }
  function contagensTreino(treinoId) {
    const nomesSim = [];
    for (const u of V.usuarios || []) {
      if ((u.dados.treinoRespostas || {})[treinoId] === "sim")
        nomesSim.push(u.dados.nome || "Sem nome");
    }
    const ag = V.agregados && (V.agregados.treinos || {})[treinoId];
    /* público conta pelos agregados (não só eu); nomes só p/ liderança.
       Admin/demo com a lista completa conta da lista, que é a fonte. */
    if (ag && !ehAdmin() && !DEMO)
      return { sim: ag.sim || 0, nao: ag.nao || 0, nomesSim: [] };
    if (ag && !(V.usuarios && V.usuarios.length > 1))
      return { sim: ag.sim || 0, nao: ag.nao || 0, nomesSim };
    let sim = 0, nao = 0;
    for (const u of V.usuarios || []) {
      const r = (u.dados.treinoRespostas || {})[treinoId];
      if (r === "sim") sim++; else if (r === "nao") nao++;
    }
    return { sim, nao, nomesSim };
  }
  function htmlLembreteTreino(treino) {
    const minha = (V.meu.treinoRespostas || {})[treino.id] || "";
    const c = contagensTreino(treino.id);
    return `<div class="v28-treino">
      <div class="v27-item">${caixaData(treino.data)}
        <div class="cresce"><strong>${icone("sprint")} ${esc(treino.titulo || "Treino")}</strong>
          <div class="mini">${esc([treino.modalidade, treino.hora, treino.local]
            .filter(Boolean).join(" • "))}</div>
          <div class="mini">Você vai? <strong>${c.sim} sim</strong> • ${c.nao} não</div>
        </div></div>
      <div class="v28-sim-nao">
        <button type="button" class="v28-btn-sim ${minha === "sim" ? "sel" : ""}"
          data-v28-treino="${esc(treino.id)}:sim">${icone("check_circle")} Sim, eu vou (${c.sim})</button>
        <button type="button" class="v28-btn-nao ${minha === "nao" ? "sel" : ""}"
          data-v28-treino="${esc(treino.id)}:nao">${icone("cancel")} Não vou (${c.nao})</button>
      </div>
      ${minha ? `<p class="sub">Sua resposta: <strong>${minha === "sim" ? "Sim " + icone("check_circle") : "Não " + icone("cancel")}</strong>
        — toque no outro botão para trocar.</p>` : ""}
      ${ehAdmin() && c.nomesSim.length
        ? `<p class="sub">${icone("check_circle")} Confirmados (só líder/ADM vê): ${esc(c.nomesSim.join(", "))}</p>` : ""}
    </div>`;
  }
  function htmlLembreteTreinoHome() {
    const treinos = proximosTreinos();
    if (!treinos.length) return "";
    return `<div class="cartao"><h2>${icone("alarm")} Lembrete de treino</h2>`
      + htmlLembreteTreino(treinos[0])
      + (treinos.length > 1
          ? `<button type="button" class="btn claro" data-v27-ir="eventos">
               Ver todos os treinos (${treinos.length})</button>` : "")
      + `</div>`;
  }
  function ligarTreinoRespostas(raiz, redesenhar) {
    (raiz || tela).querySelectorAll("[data-v28-treino]").forEach(b => {
      b.onclick = async () => {
        const [treinoId, resposta] = b.dataset.v28Treino.split(":");
        if (!V.meu.treinoRespostas) V.meu.treinoRespostas = {};
        const antes = V.meu.treinoRespostas[treinoId];
        V.meu.treinoRespostas[treinoId] = resposta;
        if (antes !== resposta) {
          const treino = (V.estado.treinos || []).find(t => t.id === treinoId);
          registrarHistorico("treino", "Respondeu " + (resposta === "sim" ? "Sim" : "Não")
            + " ao lembrete do " + ((treino && treino.titulo) || "treino")
            + (treino && treino.data ? " de " + dataBR(treino.data) : ""));
        }
        const salvou = await salvarMeu();
        toast(resposta === "sim"
          ? "Beleza! Você confirmou que vai ao treino."
          : "Resposta registrada. Na próxima você vai!");
        if (!salvou && !navigator.onLine) {
          toast("Sem internet: resposta guardada neste aparelho.");
        }
        if (redesenhar) redesenhar();
      };
    });
  }

  /* ---- 9. histórico pessoal ---- */
  function itensHistorico() {
    const itens = [];
    const juntar = (ts, icone, texto) => itens.push({ ts: ts || 0, icone, texto });
    for (const h of V.meu.historico || []) {
      juntar(h.ts, { convite: icone("group"), treino: icone("sprint"), torcida: icone("photo_camera"),
        pontos: icone("star"), presenca: icone("check_circle") }[h.tipo] || icone("history"), h.texto);
    }
    for (const dia of meusDiasPresenca()) {
      juntar(Date.parse(dia + "T12:00:00"), icone("check_circle"),
        "Presença registrada em " + dataBR(dia));
    }
    const porId = {};
    for (const ev of (V.estado.eventos || []).concat(V.estado.treinos || [],
        V.estado.amistosos || [])) porId[ev.id] = ev;
    for (const idEv of V.meu.queroIr || []) {
      const ev = porId[idEv];
      if (ev) juntar(Date.parse((ev.data || hojeISO()) + "T12:00:00"), icone("calendar_month"),
        "Marcou “Quero ir”: " + (ev.titulo || "Amistoso contra " + (ev.regiaoAdversaria || "outra região"))
        + " (" + dataBR(ev.data) + ")");
    }
    for (const [treinoId, resposta] of Object.entries(V.meu.treinoRespostas || {})) {
      const treino = porId[treinoId];
      if (treino && !(V.meu.historico || []).some(h => h.tipo === "treino"
          && h.texto.includes(dataBR(treino.data)))) {
        juntar(Date.parse((treino.data || hojeISO()) + "T12:00:00"), icone("sprint"),
          "Lembrete de treino (" + (treino.titulo || "Treino") + ", "
          + dataBR(treino.data) + "): respondeu " + (resposta === "sim" ? "Sim" : "Não"));
      }
    }
    if (V.meu.convidadoPor && !V.meu.conviteResgatadoEm) {
      juntar(0, icone("group"), "Entrou pelo convite de um amigo (código " + V.meu.convidadoPor + ")");
    }
    const amigos = amigosQueEntraram();
    if (amigos.length) {
      juntar(0, icone("celebration"), amigos.length + " amigo(s) entraram pelo seu convite: "
        + amigos.map(u => u.dados.nome || "Sem nome").join(", "));
    }
    if (V.meu.quizSemana) juntar(0, icone("psychology"), "Quiz bíblico da semana " + V.meu.quizSemana
      + (V.meu.quizAcertou ? " — acertou!" : " — participou"));
    if (V.meu.quemSemana) juntar(0, icone("person_search"), "Quem sou eu? da semana " + V.meu.quemSemana
      + (V.meu.quemAcertou ? " — acertou!" : " — participou"));
    if (V.meu.desafioSemana) juntar(0, icone("local_fire_department"), "Desafio da semana " + V.meu.desafioSemana + " concluído");
    if (V.meu.missaoSemana) juntar(0, icone("visibility_off"), "Missão secreta da semana " + V.meu.missaoSemana + " cumprida");
    if (V.meu.votoEnquete >= 0 && V.estado.enquete
        && (V.estado.enquete.opcoes || [])[V.meu.votoEnquete]) {
      juntar(0, icone("how_to_vote"), "Votou na enquete: " + V.estado.enquete.opcoes[V.meu.votoEnquete]);
    }
    if (V.meu.palpite) juntar(0, icone("auto_awesome"), "Palpite do campeão: " + V.meu.palpite);
    if (V.meu.torcida) juntar(0, icone("campaign"), V.meu.torcida + " toque(s) de torcida");
    if (V.meu.avaliacao) juntar(0, icone("star"), "Avaliou o evento com " + V.meu.avaliacao + " estrela(s)");
    if (V.meu.espera) juntar(V.meu.espera.ts, icone("hourglass_top"),
      "Entrou na lista de espera de " + V.meu.espera.modalidade);
    for (const codigo of V.meu.figurinhas || []) {
      juntar(0, icone("style"), "Figurinha no álbum: " + tituloFigurinha(codigo));
    }
    for (const medalha of V.meu.medalhas || []) {
      juntar(0, icone("military_tech"), "Medalha conquistada: " + medalha);
    }
    return itens.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }
  async function telaHistorico() {
    abrirTela("historico", carregandoHtml("Meu histórico"));
    await carregar();
    const nivel = nivelDe(V.meu.pontos || 0);
    const itens = itensHistorico();
    const minhaPresenca = { dias: meusDiasPresenca() };
    abrirTela("historico", cabecalho(icone("history") + "Meu histórico",
        "Tudo que você já fez no Esportes FJU")
      + `<div class="cartao"><h2>${esc(meuNome())}</h2>
           <p class="sub">${esc(regiaoNome())} •
             <span class="v27-selo-nivel ${nivel.classe}">Nível ${nivel.nome}</span></p>
           <div class="v28-resumo">
             <div><strong>${V.meu.pontos || 0}</strong><span>pontos</span></div>
             <div><strong>${(V.meu.figurinhas || []).length}</strong><span>figurinhas</span></div>
             <div><strong>${(V.meu.medalhas || []).length}</strong><span>medalhas</span></div>
             <div><strong>${minhaPresenca ? (minhaPresenca.dias || []).length : 0}</strong><span>presenças</span></div>
             <div><strong>${amigosQueEntraram().length}</strong><span>amigos convidados</span></div>
             <div><strong>${Object.keys(V.meu.treinoRespostas || {}).length}</strong><span>treinos respondidos</span></div>
           </div>
           <div class="v27-linha-acoes">
             <button class="btn pequeno claro" data-v27-ir="perfil">${icone("star")} Meu perfil</button>
             <button class="btn pequeno claro" data-v27-ir="album">${icone("style")} Meu álbum</button>
             <button class="btn pequeno claro" data-v27-ir="amigos">${icone("group")} Desafio dos amigos</button>
           </div></div>`
      + `<div class="cartao"><h2>${icone("history")} Linha do tempo</h2>`
      + (itens.length
          ? itens.map(item => `<div class="v27-item">
              <span class="v28-historico-icone">${item.icone}</span>
              <div class="cresce"><strong>${esc(item.texto)}</strong>
                ${item.ts ? `<div class="mini">${dataBRdeTs(item.ts)}</div>` : ""}
              </div></div>`).join("")
          : `<p class="sub">Seu histórico está começando: participe do quiz,
              confirme presença no treino e convide um amigo!</p>`)
      + `</div>`);
    ligarAtalhos(tela);
  }

  /* ---- 10. offline: banner + dados guardados ---- */
  function htmlOfflineCard() {
    const cache = lerCacheLocal();
    const online = navigator.onLine;
    return `<div class="cartao"><h2>${online ? icone("language") + " Você está online" : icone("wifi_off") + " Você está sem internet"}</h2>
      <p class="sub">${online
        ? "Tudo sincronizado com a central."
        : "Mostrando os dados guardados neste aparelho. O que você fizer fica guardado e sobe quando a internet voltar."}
        ${cache && cache.ts
          ? " Última cópia guardada: " + new Date(cache.ts).toLocaleString("pt-BR") + "."
          : ""}
        ${LS.get("v28MeuPendente", null)
          ? " Há alterações suas esperando a internet voltar para subir." : ""}</p></div>`;
  }
  function aplicarBannerOffline(voltouAgora) {
    let banner = document.querySelector("#v28-offline-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "v28-offline-banner";
      banner.setAttribute("role", "status");
      banner.setAttribute("aria-live", "polite");
      document.body.appendChild(banner);
    }
    if (!navigator.onLine) {
      banner.innerHTML = icone("wifi_off") + " Sem internet — mostrando os dados guardados neste aparelho";
      banner.className = "v28-offline-banner visivel";
      document.documentElement.classList.add("v28-sem-internet");
    } else if (voltouAgora) {
      banner.innerHTML = icone("check_circle") + " Internet voltou — sincronizando…";
      banner.className = "v28-offline-banner visivel voltou";
      /* mantém o espaço reservado enquanto o aviso está visível,
         para não cobrir o topo/logo */
      document.documentElement.classList.add("v28-sem-internet");
      clearTimeout(banner._timer);
      banner._timer = setTimeout(() => {
        banner.className = "v28-offline-banner";
        document.documentElement.classList.remove("v28-sem-internet");
      }, 3500);
    } else {
      banner.className = "v28-offline-banner";
      document.documentElement.classList.remove("v28-sem-internet");
    }
  }
  async function sincronizarPendente() {
    if (!navigator.onLine || !V.meu || !uid()) return;
    if (!LS.get("v28MeuPendente", null)) return;
    if (await salvarMeu()) toast("Suas alterações guardadas subiram para a central.");
  }
  function iniciarOffline() {
    aplicarBannerOffline(false);
    window.addEventListener("offline", () => aplicarBannerOffline(false));
    window.addEventListener("online", () => {
      aplicarBannerOffline(true);
      sincronizarPendente().catch(() => {});
      if (uid() && regiaoId()) {
        carregar(true).then(() => carregarUsuarios(true)).catch(() => {});
      }
    });
  }

  /* ---- sorteio/telão da liderança (torneio LOCAL do organizador) ----
     Sem tela de espectador, sem lista pública e sem polling: lê só o
     torneio guardado neste aparelho/central do organizador
     (estadoTorneio, app.js). Assistir ao vivo: ideia guardada. */
  function lerTorneioCanonico(canonicoBruto) {
    /* documento malformado é ignorado, nunca derruba a lista */
    try {
        let canonico = null;
      try {
        canonico = typeof canonicoBruto === "string"
          ? JSON.parse(canonicoBruto) : canonicoBruto;
      } catch (e) { return null; }
      if (!canonico || typeof canonico !== "object"
          || Array.isArray(canonico)) return null;
      const times = {};
      for (const t of (Array.isArray(canonico.times) ? canonico.times : []))
        if (t && typeof t === "object" && t.id) times[t.id] = t;
      const chaves = [];
      const chavesBrutas = (canonico.chaves
        && typeof canonico.chaves === "object"
        && !Array.isArray(canonico.chaves)) ? canonico.chaves : {};
      for (const [chave, c] of Object.entries(chavesBrutas)) {
        if (!c || typeof c !== "object") continue;
        const [modalidade, genero] = String(chave).split("|");
        const porRodada = new Map();
        for (const partida of (Array.isArray(c.partidas) ? c.partidas : [])) {
          if (!partida || typeof partida !== "object") continue;
          const rodada = Number(partida.rodada) || 1;
          if (!porRodada.has(rodada)) porRodada.set(rodada, []);
          porRodada.get(rodada).push(partida);
        }
        chaves.push({
          modalidade: modalidade || "", genero: genero || "masculino",
          rodadas: [...porRodada.keys()].sort((a, b) => a - b)
            .map(r => ({ numero: r, partidas: porRodada.get(r) })),
          campeao: c.campeao || "",
        });
      }
      return { regiaoNome: regiaoNome(),
        atualizadoEm: tsNum(canonico.atualizadoEm), times, chaves, canonico };
    } catch (e) { return null; }
  }
  const placarPartida = partida => {
    const a = partida.placarA !== undefined && partida.placarA !== null
      && partida.placarA !== "" ? partida.placarA : partida.pontosA;
    const b = partida.placarB !== undefined && partida.placarB !== null
      && partida.placarB !== "" ? partida.placarB : partida.pontosB;
    return (a === undefined || a === null || a === "")
      ? null : { a, b: (b === undefined || b === null || b === "") ? 0 : b };
  };
  function torneioLocal() {
    if (typeof estadoTorneio !== "function"
        || typeof siteParaCanonicoTorneio !== "function") return null;
    try { return lerTorneioCanonico(siteParaCanonicoTorneio(estadoTorneio())); }
    catch (e) { return null; }
  }
  const nomeTimeTorneio = (torneio, id) =>
    (torneio.times[id] && torneio.times[id].nome) || id || "—";
  function htmlChaveamento(torneio) {
    if (!torneio || !torneio.chaves.length) {
      return `<p class="sub">Nenhum chaveamento sorteado ainda. Organize o torneio
        na Administração e sorteie os confrontos primeiro.</p>`;
    }
    return torneio.chaves.map(chave => {
      const campeao = chave.campeao ? nomeTimeTorneio(torneio, chave.campeao) : "";
      return `<h2 style="margin-top:16px">${esc(chave.modalidade)} — ${esc(rotuloGenero(chave.genero))}</h2>`
        + chave.rodadas.map(rodada =>
          `<p class="sub" style="margin-top:10px"><strong>${rodada.numero}ª rodada</strong></p>`
          + rodada.partidas.map(p => {
            const a = nomeTimeTorneio(torneio, p.a);
            const b = p.b ? nomeTimeTorneio(torneio, p.b) : (p.folga ? "folga (avança direto)" : "aguardando");
            const pp = placarPartida(p);
            const placar = pp
              ? ` <span class="placar-num">${esc(pp.a)} x ${esc(pp.b)}</span>` : "";
            return `<div class="v27-confronto">
              <div class="linha ${p.vencedor && p.vencedor === p.a ? "venceu" : ""}">
                <span>${esc(a)}${p.repescagem ? "" : ""}</span>
                <span>${p.vencedor === p.a ? icone("check_circle") + " venceu" : ""}${placar}</span></div>
              <div class="linha ${p.vencedor && p.b && p.vencedor === p.b ? "venceu" : ""}">
                <span>${esc(b)}${p.repescagem ? " (repescagem)" : ""}</span>
                <span>${p.b && p.vencedor === p.b ? icone("check_circle") + " venceu" : ""}</span></div>
            </div>`;
          }).join("")).join("")
        + (campeao ? `<div class="v27-campeaobox"><div style="font-size:44px">${icone("emoji_events")}</div>
            <strong style="font-size:22px">CAMPEÃO: ${esc(campeao.toUpperCase())}</strong>
            <div>${esc(chave.modalidade)} ${esc(rotuloGenero(chave.genero))}</div></div>` : "");
    }).join("");
  }
  function canvasChaveamento(torneio) {
    const linhas = [];
    for (const chave of torneio.chaves) {
      linhas.push({ texto: chave.modalidade + " — " + rotuloGenero(chave.genero), titulo: true });
      for (const rodada of chave.rodadas) {
        linhas.push({ texto: rodada.numero + "ª rodada", sub: true });
        for (const p of rodada.partidas) {
          const pp = placarPartida(p);
          const placar = pp ? "  (" + pp.a + " x " + pp.b + ")" : "";
          const vencedor = p.vencedor ? "  — venceu: " + nomeTimeTorneio(torneio, p.vencedor) : "";
          linhas.push({ texto: nomeTimeTorneio(torneio, p.a) + "  x  "
            + (p.b ? nomeTimeTorneio(torneio, p.b) : "folga") + placar + vencedor });
        }
      }
      if (chave.campeao) linhas.push({ texto: "CAMPEÃO: " + nomeTimeTorneio(torneio, chave.campeao), titulo: true });
    }
    const altura = 240 + Math.max(1, linhas.length) * 52 + 60;
    const c = document.createElement("canvas");
    c.width = 1080; c.height = altura;
    const ctx = c.getContext("2d");
    fundoGradiente(ctx, 1080, altura, ["#07502a", "#0b6b34", "#2e9e5b"]);
    desenharIconeCanvas(ctx, "emoji_events", 148, 84, 62, "#ffd54d");
    textoCentrado(ctx, "CHAVEAMENTO DO TORNEIO", 572, 84, "900 52px system-ui,sans-serif", "#ffffff", 880);
    textoCentrado(ctx, "Esportes FJU" + (torneio.regiaoNome ? " — " + torneio.regiaoNome : ""),
      540, 148, "600 36px system-ui,sans-serif", "#d9f5e3", 1000);
    let y = 230;
    for (const linha of linhas) {
      textoCentrado(ctx, linha.texto, 540, y,
        linha.titulo ? "900 44px system-ui,sans-serif"
          : linha.sub ? "800 34px system-ui,sans-serif" : "600 36px system-ui,sans-serif",
        linha.titulo ? "#ffd54d" : "#ffffff", 1000);
      y += 52;
    }
    return c;
  }
  function telaSorteio(torneio) {
    if (!ehAdmin()) { toast("Sorteio é só da liderança."); return; }
    if (!torneio) return;
    const confrontos = [];
    for (const chave of torneio.chaves) {
      const primeira = chave.rodadas[0];
      if (!primeira) continue;
      for (const p of primeira.partidas) {
        confrontos.push({ modalidade: chave.modalidade + " " + rotuloGenero(chave.genero),
          a: nomeTimeTorneio(torneio, p.a),
          b: p.b ? nomeTimeTorneio(torneio, p.b) : "folga (avança direto)" });
      }
    }
    abrirTela("sorteio", cabecalho(icone("casino") + "Sorteio ao vivo",
        "Revelando os confrontos da primeira rodada", "LIDERANÇA")
      + `<div class="cartao" style="text-align:center">
           <p class="sub" id="v27-sorteio-info">${confrontos.length
             ? confrontos.length + " confronto(s) para revelar" : "Nenhum confronto sorteado ainda."}</p>
           <div class="v27-sorteio-nome" id="v27-sorteio-nome">${icone("casino")}</div>
           <div id="v27-sorteio-lista"></div>
           ${confrontos.length ? `<button class="btn" data-v27="sortear">${icone("casino")} Revelar próximo confronto</button>` : ""}
           <button class="btn branco" data-v27="voltar-organizar">Voltar ao Organizar</button>
         </div>`);
    let indice = 0;
    const nomes = [...new Set(confrontos.flatMap(c => [c.a, c.b]))];
    ligarAcoes({
      "voltar-organizar": () => telaAdminV27(),
      "sortear": (id, botao) => {
        if (indice >= confrontos.length) return;
        botao.disabled = true;
        const caixa = tela.querySelector("#v27-sorteio-nome");
        caixa.classList.remove("revelado");
        let giros = 0;
        const girar = setInterval(() => {
          caixa.textContent = nomes[Math.floor(Math.random() * nomes.length)] + "  x  "
            + nomes[Math.floor(Math.random() * nomes.length)];
          if (++giros >= 16) {
            clearInterval(girar);
            const c = confrontos[indice++];
            caixa.textContent = c.a + "  x  " + c.b;
            caixa.classList.add("revelado");
            tela.querySelector("#v27-sorteio-lista").innerHTML +=
              `<div class="v27-confronto"><div class="linha"><span>${esc(c.a)}</span><span>x</span><span>${esc(c.b)}</span></div>
                 <div class="mini" style="color:var(--cinza)">${esc(c.modalidade)}</div></div>`;
            tela.querySelector("#v27-sorteio-info").textContent =
              indice >= confrontos.length ? "Sorteio revelado! Boa sorte a todos!"
                : "Faltam " + (confrontos.length - indice) + " confronto(s)";
            botao.disabled = indice >= confrontos.length;
            botao.innerHTML = icone("casino") + (indice >= confrontos.length ? " Sorteio completo" : " Revelar próximo confronto");
          }
        }, 90);
        V.timers.push(girar);
      },
    });
  }
  function abrirTelao(torneio) {
    if (!ehAdmin()) { toast("Telão é só da liderança."); return; }
    if (!torneio) return;
    const antigo = document.querySelector("#v27-telao");
    if (antigo) antigo.remove();
    const caixa = document.createElement("div");
    caixa.id = "v27-telao";
    const desenhar = t => {
      caixa.innerHTML = `<button type="button" class="fechar" id="v27-telao-fechar">${icone("close")} Sair do telão</button>
        <h1>${icone("emoji_events")} Esportes FJU — Torneio</h1>
        <p class="sub">${esc(t.regiaoNome || "")} • chaveamento do organizador</p>`
        + htmlChaveamento(t);
      caixa.querySelector("#v27-telao-fechar").onclick = fechar;
    };
    const fechar = () => {
      caixa.remove();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
    desenhar(torneio);
    document.body.appendChild(caixa);
    if (caixa.requestFullscreen) caixa.requestFullscreen().catch(() => {});
  }

  /* ---------------- área do líder/ADM ---------------- */
  /* CSV: célula começando com = + - @ (ou tab/CR) vira texto, nunca
     fórmula na planilha de quem abre. */
  const escaparCsv = v => {
    let t = String(v === undefined || v === null ? "" : v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  };
  /* vCard: barra, ponto e vírgula, vírgula e quebra de linha escapados */
  const escaparVCard = v => String(v === undefined || v === null ? "" : v)
    .replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
  async function exportarContatos(formato) {
    if (!ehAdmin()) { toast("Só líder/ADM pode exportar contatos."); return; }
    const modalidadeFiltro = tela.querySelector("#v27-export-modalidade").value;
    const times = await dbList(`regioes/${regiaoId()}/times`).catch(() => []);
    const contatos = [];
    for (const t of times) {
      if (modalidadeFiltro && t.modalidade !== modalidadeFiltro) continue;
      const pessoas = [];
      if (t.individual) {
        const nomeInd = (t.capitao && t.capitao.nome) || t.nome || t.nomeTime;
        if (nomeInd) pessoas.push(Object.assign({}, t.capitao || {},
          { nome: nomeInd, papel: "Individual" }));
      } else if (t.capitao && t.capitao.nome) {
        pessoas.push(Object.assign({}, t.capitao, { papel: "Capitão" }));
      }
      for (const j of t.jogadores || []) pessoas.push(Object.assign({}, j, { papel: "Jogador" }));
      for (const p of pessoas) {
        contatos.push({ nome: p.nome, whats: p.whats || "", idade: p.idade || "",
          igreja: p.igreja || "", modalidade: t.modalidade || "",
          genero: rotuloGenero(t.genero),
          time: t.individual ? "" : (t.nomeTime || ""), papel: p.papel });
      }
    }
    if (!contatos.length) { toast("Nenhum contato encontrado para exportar."); return; }
    if (formato === "csv") {
      const linhas = [["Nome", "WhatsApp", "Idade", "Igreja", "Modalidade", "Gênero", "Time", "Papel"]
        .map(escaparCsv).join(";")]
        .concat(contatos.map(c => [c.nome, c.whats, c.idade, c.igreja,
          c.modalidade, c.genero, c.time, c.papel].map(escaparCsv).join(";")));
      baixarArquivo("contatos-fju.csv", "﻿" + linhas.join("\r\n"), "text/csv;charset=utf-8");
    } else {
      const vcards = contatos.map(c => [
        "BEGIN:VCARD", "VERSION:3.0",
        "FN:" + escaparVCard(c.nome),
        c.whats ? "TEL;TYPE=CELL:+" + (typeof whatsappDigitos === "function"
          ? whatsappDigitos(c.whats) : String(c.whats).replace(/\D/g, "")) : "",
        "NOTE:" + escaparVCard("Esportes FJU " + c.modalidade + " " + c.genero
          + (c.time ? " - " + c.time : "") + " (" + c.papel + ")"),
        "END:VCARD",
      ].filter(Boolean).join("\r\n")).join("\r\n");
      baixarArquivo("contatos-fju.vcf", vcards, "text/vcard;charset=utf-8");
    }
    toast(contatos.length + " contato(s) exportados!");
  }

  /* ---- seções de liderança do Organizar (nada disso fica no público) ---- */
  function htmlAdminEventos() {
    const bloco = (titulo, iconeNome, lista, tipo) =>
      `<div class="cartao"><h2>${icone(iconeNome)} ${titulo} (liderança)</h2>`
      + ((lista || []).length ? lista.map(ev =>
          itemEventoHtml(ev, tipo)
          + botoesAdminItem(tipo + "-editar", tipo + "-excluir", ev.id)).join("")
        : `<p class="sub">Nenhum cadastrado ainda.</p>`)
      + botaoNovoAdmin(tipo + "-novo",
          tipo === "treino" ? "Novo treino" : "Novo evento") + `</div>`;
    return bloco("Eventos", "event", V.estado.eventos, "evento")
      + bloco("Treinos", "sprint", V.estado.treinos, "treino");
  }
  function htmlAdminResultados() {
    const linha = (r, tipo) => `<div class="v27-item"><div class="cresce">
        <strong>${esc(r.timeA)} ${esc(r.placarA)} x ${esc(r.placarB)} ${esc(r.timeB)}</strong>
        <div class="mini">${esc([r.modalidade, dataBR(r.data)].filter(Boolean).join(" • "))}</div></div></div>`
      + botoesAdminItem(tipo + "-editar", tipo + "-excluir", r.id);
    return `<div class="cartao"><h2>${icone("scoreboard")} Resultados (liderança)</h2>`
      + ((V.estado.resultados || []).length
          ? V.estado.resultados.map(r => linha(r, "resultado")).join("")
          : `<p class="sub">Nenhum resultado lançado ainda.</p>`)
      + botaoNovoAdmin("resultado-novo", "Lançar resultado") + `</div>`
      + `<div class="cartao"><h2>${icone("assignment")} Súmulas (liderança)</h2>`
      + ((V.estado.sumulas || []).length
          ? V.estado.sumulas.map(r => linha(r, "sumula")).join("")
          : `<p class="sub">Nenhuma súmula lançada ainda.</p>`)
      + botaoNovoAdmin("sumula-nova", "Lançar súmula") + `</div>`;
  }
  function htmlAdminVotacoes() {
    const enq = V.estado.enquete, mel = V.estado.melhorJogador;
    return `<div class="cartao"><h2>${icone("how_to_vote")} Votações e palpite (liderança)</h2>
      <p class="sub">Enquete: ${enq && enq.pergunta
        ? "“" + esc(enq.pergunta) + "” (" + (enq.opcoes || []).length + " opções)"
        : "nenhuma publicada"}<br>
        Melhor jogador: ${mel && (mel.candidatos || []).length
          ? esc(mel.candidatos.join(", ")) : "nenhum publicado"}<br>
        Campeão definido (fecha o palpite): ${V.estado.campeaoAtual
          ? esc(V.estado.campeaoAtual) : "ainda não"}</p>
      <div class="v27-linha-acoes">
        <button class="btn pequeno claro" data-v27="enquete-editar">Criar/editar enquete</button>
        ${enq ? `<button class="btn pequeno perigo" data-v27="enquete-excluir">Excluir enquete</button>` : ""}
        <button class="btn pequeno claro" data-v27="melhor-editar">Editar melhor jogador</button>
        ${mel ? `<button class="btn pequeno perigo" data-v27="melhor-excluir">Excluir melhor jogador</button>` : ""}
        <button class="btn pequeno" data-v27="campeao-atual">Definir/remover campeão</button>
      </div>
      <p class="sub">Trocar a pergunta/opções (ou os candidatos) abre rodada
        nova e zera os votos; salvar sem mudar mantém os votos.</p></div>`;
  }
  function htmlAdminMural(pendentes) {
    const mural = (V.estado.mural || []).slice()
      .sort((a, b) => tsNum(b.ts) - tsNum(a.ts));
    return `<div class="cartao"><h2>${icone("chat_bubble")} Mural — aprovações (liderança)</h2>`
      + (pendentes.length ? pendentes.map(u => `<div class="v27-item">
          <div class="cresce"><strong>${esc(u.dados.nome || "Sem nome")}</strong>
          <div class="mini">${esc(dataHoraBRdeTs(u.dados.muralPendente.ts))}</div>
          <p>${esc(u.dados.muralPendente.texto)}</p></div>
          <button class="btn pequeno" data-v27="mural-aprovar"
            data-id="${esc(u.uid)}">Aprovar</button>
          <button class="btn pequeno perigo" data-v27="mural-recusar"
            data-id="${esc(u.uid)}">Recusar</button></div>`).join("")
        : `<p class="sub">Nenhum recado aguardando aprovação.</p>`)
      + (mural.length ? `<h2 style="margin-top:14px">Publicados</h2>`
          + mural.map(m => `<div class="v27-item"><div class="cresce">
              <strong>${esc(m.nome)}</strong>
              <div class="mini">${esc(dataHoraBRdeTs(m.ts))}</div>
              <p>${esc(m.texto)}</p></div>
              <button class="btn pequeno perigo" data-v27="mural-excluir"
                data-id="${esc(m.id)}">Apagar</button></div>`).join("") : "")
      + `</div>`;
  }
  function htmlAdminFotos() {
    const foto = fotoSegura(V.estado.fotoDia && V.estado.fotoDia.img);
    const galeria = (V.estado.galeria || []).slice()
      .sort((a, b) => tsNum(b.ts) - tsNum(a.ts));
    return `<div class="cartao"><h2>${icone("photo_camera")} Foto do dia e galeria (liderança)</h2>`
      + (foto ? `<img src="${esc(foto)}" alt="Foto do dia"
            style="width:100%;border-radius:14px;margin-bottom:10px">`
          : `<p class="sub">Nenhuma foto do dia publicada.</p>`)
      + `<div class="v27-linha-acoes">
           <button class="btn pequeno claro" data-v27="foto-dia">Escolher/trocar foto do dia</button>
           ${foto ? `<button class="btn pequeno perigo" data-v27="foto-dia-remover">Remover foto do dia</button>` : ""}
           <button class="btn pequeno claro" data-v27="galeria-adicionar">Adicionar foto à galeria</button>
         </div>`
      + (galeria.length ? galeria.map(f => {
          const img = fotoSegura(f.img);
          return `<div class="v27-item">
            ${img ? `<img src="${esc(img)}" alt="Foto da galeria"
              style="width:64px;height:64px;object-fit:cover;border-radius:10px">` : ""}
            <div class="cresce"><strong>${esc(f.legenda || "Foto da galeria")}</strong>
            <div class="mini">${esc(dataBRdeTs(f.ts))}</div></div>
            <button class="btn pequeno perigo" data-v27="galeria-excluir"
              data-id="${esc(f.id)}">Apagar</button></div>`;
        }).join("") : `<p class="sub">Galeria vazia.</p>`)
      + `</div>`;
  }
  function htmlAdminCampeoes() {
    const campeoes = (V.estado.campeoes || []).slice()
      .sort((a, b) => tsNum(b.ts) - tsNum(a.ts));
    return `<div class="cartao"><h2>${icone("emoji_events")} Campeões (liderança)</h2>`
      + (campeoes.length ? campeoes.map(c => `<div class="v27-item">
          <div class="cresce"><strong>${esc(c.nome)}</strong>
          <div class="mini">${esc([c.modalidade, c.ano].filter(Boolean).join(" • "))}</div></div>
          <button class="btn pequeno perigo" data-v27="campeao-excluir"
            data-id="${esc(c.id)}">Apagar</button></div>`).join("")
        : `<p class="sub">Nenhum campeão registrado ainda.</p>`)
      + botaoNovoAdmin("campeao-novo", "Registrar campeão")
      + `<button class="btn branco" data-v27="certificado-campeao">${icone("school")} Gerar certificado do campeão</button></div>`;
  }
  function htmlAdminDiversao() {
    const semana = semanaAtual();
    const linha = (rotulo, dados, acao) => {
      const atual = dados && semanaNorm(dados.semana) === semana;
      return `<div class="v27-item"><div class="cresce"><strong>${rotulo}</strong>
        <div class="mini">${dados
          ? (atual ? "publicado para esta semana" : "de semana antiga (não aparece)")
          : "nada publicado"}</div></div>
        <button class="btn pequeno claro" data-v27="${acao}-editar">Criar/trocar</button>
        ${dados ? `<button class="btn pequeno perigo" data-v27="${acao}-excluir">Excluir</button>` : ""}
        </div>`;
    };
    return `<div class="cartao"><h2>${icone("quiz")} Quiz e desafios da semana (liderança)</h2>
      <p class="sub">Só aparece para a galera o que for da semana atual
        (${esc(semana)}). Editar na mesma semana não repontua quem já fez.</p>`
      + linha("Quiz da semana", V.estado.quiz, "quiz")
      + linha("Quem sou eu?", V.estado.quemSouEu, "quem")
      + linha("Desafio da semana", V.estado.desafio, "desafio")
      + linha("Missão secreta", V.estado.missao, "missao")
      + `</div>`;
  }
  function htmlAdminUniformeWhats() {
    const modalidades = (window.MODALIDADES || []).map(m => m.nome)
      .filter(nome => (V.estado.uniforme || {})[nome]
        || ((V.estado.escalacao || {})[nome] || []).length);
    return `<div class="cartao"><h2>${icone("checkroom")} Uniforme, escalação e WhatsApp do líder</h2>
      <p class="sub">Editar uniforme/escalação e o WhatsApp do líder é só
        aqui, na área do líder/ADM. Para o público, aparece só para ver
        e falar com o líder.</p>`
      + modalidades.map(nome => `<div class="v27-item">
          <div class="cresce"><strong>${esc(nome)}</strong></div>
          <button class="btn pequeno claro" data-v27="time-editar"
            data-id="${esc(nome)}">Editar uniforme/escalação</button></div>`).join("")
      + `<div class="v27-linha-acoes">
           <button class="btn pequeno claro" data-v27="time-outra">Outra modalidade</button>
           <button class="btn pequeno claro" data-v27="lider-whats">
             ${V.estado.liderWhats ? "Trocar" : "Cadastrar"} WhatsApp do líder</button>
         </div>
      <p class="sub">WhatsApp do líder atual: ${V.estado.liderWhats
        ? esc(V.estado.liderWhats) : "não cadastrado"}</p></div>`
      + `<div class="cartao"><h2>${icone("workspace_premium")} Ranking das regiões (liderança)</h2>
           <p class="sub">Publicar o total de presenças do mês da região é
             só aqui. Publicar de novo atualiza o total.</p>
           <button class="btn" data-v27="ranking-publicar">
             ${icone("campaign")} Publicar total do mês da minha região</button></div>`;
  }
  async function telaAdminV27() {
    abrirTela("admin", carregandoHtml("Organizar as Novidades"));
    await carregar(); await carregarUsuarios().catch(() => {});
    if (!ehAdmin()) {
      abrirTela("admin", cabecalho(icone("admin_panel_settings") + "Organizar as Novidades", "Só líder/ADM/dono")
        + `<div class="cartao"><p class="sub">Entre como líder ou ADM (engrenagem ADM no topo)
             para usar esta área.</p></div>`);
      return;
    }
    const avaliacoes = (V.usuarios || []).map(u => u.dados.avaliacao).filter(a => a > 0);
    const media = avaliacoes.length
      ? (avaliacoes.reduce((a, b) => a + b, 0) / avaliacoes.length) : 0;
    const pendentes = await pendentesMuralAdmin().catch(() => []);
    const pendentesMural = pendentes.length;
    const pendentesEspera = (V.usuarios || []).filter(u => u.dados.espera
      && !esperaConfirmadaDe(u.dados.nome, u.dados.espera, u.uid)).length;
    const codigos = Object.entries(V.estado.medalhasCodigos || {});
    abrirTela("admin", cabecalho(icone("admin_panel_settings") + "Organizar as Novidades",
        "Configurações das novidades da região — só líder/ADM/dono", "ADM")
      + `<div class="cartao"><h2>${icone("keep")} Resumo rápido</h2>
           <p class="sub">${icone("star")} Satisfação: ${avaliacoes.length
             ? media.toFixed(1).replace(".", ",") + " de 5 (" + avaliacoes.length + " avaliação(ões))"
             : "sem avaliações ainda"}<br>
             ${icone("chat_bubble")} Recados aguardando aprovação: ${pendentesMural} (abaixo, neste Organizar)<br>
             ${icone("hourglass_top")} Pedidos de lista de espera: ${pendentesEspera} (abaixo, neste Organizar)<br>
             ${icone("group")} Pessoas nas Novidades: ${(V.usuarios || []).length}</p>
           <div class="v27-linha-acoes">
             <button class="btn pequeno claro" data-v27-ir="mural">Ver mural (público)</button>
             <button class="btn pequeno claro" data-v27-ir="presenca">Presença</button>
             <button class="btn pequeno claro" data-v27-ir="eventos">Ver eventos (público)</button>
           </div></div>`
      + `<div class="cartao"><h2>${icone("handshake")} Desafio/amistoso entre regiões</h2>
           <p class="sub">Propor, editar e excluir amistoso é só aqui, na área do
             líder/ADM. Para o público, o amistoso marcado aparece em Eventos
             só para ver e tocar em "Quero ir".</p>`
      + ((V.estado.amistosos || []).length ? (V.estado.amistosos || []).map(ev =>
          itemEventoHtml(ev, "amistoso")
          + botoesAdminItem("amistoso-editar", "amistoso-excluir", ev.id)).join("")
        : `<p class="sub">Nenhum amistoso marcado ainda.</p>`)
      + botaoNovoAdmin("amistoso-novo", "Propor amistoso") + `</div>`
      + `<div class="cartao"><h2>${icone("calendar_month")} Agenda da semana (editar)</h2>
           <p class="sub">Montar a agenda é só aqui, na área do líder/ADM.
             Para o público, ela aparece nas Novidades só para ver.</p>`
      + (agendaItens().length ? agendaItens().map(i => {
          const idx = (V.estado.agendaSemana || []).indexOf(i);
          return `<div class="v27-item"><div class="cresce">
            <strong>${esc(DIAS_SEMANA[agendaDiaNumero(i)] || i.dia)} — ${esc(i.titulo)}</strong>
            <div class="mini">${esc([agendaHora(i), i.local].filter(Boolean).join(" • "))}</div></div>
            <button class="btn pequeno claro" data-v211-agenda-editar="${esc(i.id || "")}" data-v211-agenda-idx="${idx}">Editar</button>
            <button class="btn pequeno perigo" data-v211-agenda-excluir="${esc(i.id || "")}" data-v211-agenda-idx="${idx}">Excluir</button></div>`;
        }).join("")
        : `<p class="sub">Nenhum dia/horário fixo cadastrado ainda.</p>`)
      + `<button class="btn" data-v211-agenda-novo>${icone("add")} Adicionar dia/horário fixo</button></div>`
      + `<div class="cartao"><h2>${icone("menu_book")} Versículo do dia (automático) e roleta</h2>
           <p class="sub">O versículo do dia muda sozinho pela data, girando
             entre os versículos da região (com lista embutida de reserva).
             Hoje: “${esc(versiculoDoDia().texto)}” (${esc(versiculoDoDia().ref || "")}).
             Roleta com ${(V.estado.versiculos || []).length} versículo(s) da região.</p>
           <button class="btn claro" data-v27="versiculo">Editar versículos da região</button></div>`
      + `<div class="cartao"><h2>${icone("emoji_events")} Data do torneio (contagem regressiva)</h2>
           <p class="sub">${V.estado.torneioData
             ? "Torneio em " + esc(new Date(V.estado.torneioData).toLocaleString("pt-BR"))
             : "Nenhuma data definida: a contagem não aparece na tela inicial."}</p>
           <div class="v27-linha-acoes">
             <button class="btn pequeno claro" data-v27="torneio-data">Definir data e hora</button>
             ${V.estado.torneioData ? `<button class="btn pequeno perigo" data-v27="torneio-data-remover">Remover</button>` : ""}
           </div></div>`
      + `<div class="cartao"><h2>${icone("emoji_events")} Sorteio e telão do torneio</h2>
           <p class="sub">Só liderança, neste aparelho: revela os confrontos da
             primeira rodada e mostra o chaveamento em tela cheia, a partir do
             torneio organizado na Administração. Sem transmissão para o público.</p>
           <div class="v27-linha-acoes">
             <button class="btn pequeno claro" data-v27="sorteio-local">${icone("casino")} Sorteio ao vivo</button>
             <button class="btn pequeno claro" data-v27="telao-local">${icone("live_tv")} Modo telão</button>
             <button class="btn pequeno claro" data-v27="chave-imagem-local">${icone("image")} Chaveamento como imagem</button>
           </div></div>`
      + `<div class="cartao"><h2>${icone("military_tech")} Medalhas por código</h2>
           <p class="sub">Crie um código, entregue para quem participou e a pessoa resgata
             a medalha + pontos em Quiz e desafios.</p>`
      + (codigos.length ? codigos.map(([codigo, m]) =>
          `<div class="v27-item"><div class="cresce">
             <strong class="v27-codigo" style="font-size:18px">${esc(codigo)}</strong>
             <div class="mini">${icone("military_tech")} ${esc(m.titulo)} • ${esc(m.pontos)} pontos</div></div>
             <button class="btn pequeno perigo" data-v27="medalha-excluir" data-id="${esc(codigo)}">Apagar</button></div>`).join("")
        : `<p class="sub">Nenhum código criado ainda.</p>`)
      + `<button class="btn" data-v27="medalha-nova">${icone("add")} Criar código de medalha</button></div>`
      + `<div class="cartao"><h2>${icone("contacts")} Exportar contatos/WhatsApps</h2>
           <p class="sub">Baixa os contatos dos inscritos de uma modalidade (ou de todas)
             em CSV (planilha) ou vCard (agenda do celular).</p>
           <label class="rotulo">Modalidade</label>
           <select class="campo" id="v27-export-modalidade">
             <option value="">Todas as modalidades</option>
             ${(window.MODALIDADES || []).map(m => `<option>${esc(m.nome)}</option>`).join("")}
           </select>
           <div class="v27-linha-acoes">
             <button class="btn pequeno" data-v27="exportar-csv">Baixar CSV</button>
             <button class="btn pequeno claro" data-v27="exportar-vcard">Baixar vCard</button>
           </div></div>`
      + `<div class="cartao"><h2>${icone("cleaning_services")} Limpeza de velhos</h2>
           <p class="sub">Automático (TTL da central): feedback some em 7 dias,
             erros em 30 dias, fila de recados em 7 dias.<br>
             Galeria: fotos apagadas após 30 dias. Campeões: após 1 ano.
             Tabela de pontos: zera em janeiro.</p>
           <button class="btn claro" data-v27="limpeza-velhos">${icone("cleaning_services")} Limpar velhos agora</button>
           <button class="btn claro" data-v27="limpeza-mural-espera">Limpar mural, espera e satisfação</button>
           <p class="sub">Apaga eventos/treinos/amistosos/resultados com mais de
             60 dias, recados do mural com mais de 90 dias e recalcula os
             totais (agregados) da região.</p></div>`
      + htmlAdminEventos() + htmlEsperaAdmin() + htmlAdminResultados()
      + htmlAdminVotacoes() + htmlAdminMural(pendentes) + htmlAdminFotos()
      + htmlAdminCampeoes() + htmlAdminDiversao()
      + htmlAdminUniformeWhats());
    ligarAtalhos(tela);
    ligarAgendaAdmin();
    ligarQueroIr(tela, telaAdminV27);
    const acoesAdmin = {
      "sorteio-local": () => {
        const t = torneioLocal();
        if (!t || !t.chaves.length) {
          toast("Sorteie os confrontos na Administração, em Torneio, primeiro.");
          return;
        }
        telaSorteio(t);
      },
      "telao-local": () => {
        const t = torneioLocal();
        if (!t || !t.chaves.length) {
          toast("Sorteie os confrontos na Administração, em Torneio, primeiro.");
          return;
        }
        abrirTelao(t);
      },
      "chave-imagem-local": () => {
        const t = torneioLocal();
        if (!t || !t.chaves.length) {
          toast("Sorteie os confrontos na Administração, em Torneio, primeiro.");
          return;
        }
        baixarCanvas(canvasChaveamento(t), "chaveamento-torneio.png");
        toast("Imagem do chaveamento gerada — compartilhe no WhatsApp/status!");
      },
      "amistoso-novo": () => formEvento("amistoso", null, true),
      "amistoso-editar": id => formEvento("amistoso",
        (V.estado.amistosos || []).find(x => x.id === id), true),
      "amistoso-excluir": id => confirmarExcluir("amistoso", async () => {
        V.estado.amistosos = (V.estado.amistosos || []).filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "versiculo": () => formV27("Versículos da região (dia automático + roleta)", [
        { id: "texto", rotulo: "Versículo em destaque da região", tipo: "textarea", linhas: 2,
          valor: V.estado.versiculo && V.estado.versiculo.texto },
        { id: "ref", rotulo: "Referência (ex.: Salmos 28:7)",
          valor: V.estado.versiculo && V.estado.versiculo.ref },
        { id: "roleta", rotulo: "Roleta: um versículo por linha — texto | referência",
          tipo: "textarea", linhas: 6,
          valor: (V.estado.versiculos || []).map(v => v.texto + " | " + (v.ref || "")).join("\n") },
      ], async v => {
        V.estado.versiculo = v.texto ? { texto: v.texto, ref: v.ref } : null;
        V.estado.versiculos = v.roleta.split("\n").map(linha => {
          const p = linha.split("|").map(x => x.trim());
          return p[0] ? { texto: p[0], ref: p[1] || "" } : null;
        }).filter(Boolean);
        if (V.estado.versiculo && !V.estado.versiculos.length) {
          V.estado.versiculos = [V.estado.versiculo];
        }
        if (await salvarEstado()) { toast("Versículo publicado!"); telaAdminV27(); }
      }),
      "torneio-data": () => formV27("Data do torneio", [
        { id: "data", rotulo: "Data e hora do torneio", tipo: "datetime-local",
          valor: V.estado.torneioData
            ? new Date(V.estado.torneioData).toISOString().slice(0, 16) : "" },
      ], async v => {
        V.estado.torneioData = v.data ? new Date(v.data).toISOString() : "";
        if (await salvarEstado()) { toast("Contagem regressiva ativada!"); telaAdminV27(); }
      }),
      "torneio-data-remover": async () => {
        V.estado.torneioData = "";
        if (await salvarEstado()) telaAdminV27();
      },
      "medalha-nova": () => formV27("Novo código de medalha", [
        { id: "codigo", rotulo: "Código (ex.: FJU2026)", placeholder: "FJU2026" },
        { id: "titulo", rotulo: "Nome da medalha", placeholder: "Participou do torneio" },
        { id: "pontos", rotulo: "Pontos que vale", tipo: "number", valor: 20 },
      ], async v => {
        const codigo = v.codigo.trim().toUpperCase();
        if (!codigo || !v.titulo) { toast("Escreva o código e o nome da medalha."); return; }
        V.estado.medalhasCodigos[codigo] = { titulo: v.titulo, pontos: v.pontos };
        if (await salvarEstado()) { toast("Código " + codigo + " criado!"); telaAdminV27(); }
      }),
      "medalha-excluir": codigo => confirmarExcluir("o código " + codigo, async () => {
        delete V.estado.medalhasCodigos[codigo];
        if (await salvarEstado()) telaAdminV27();
      }),
      "limpeza-velhos": () => confirmar(
        "Limpar os velhos da região?",
        "Eventos, treinos, amistosos e resultados com mais de 60 dias e "
        + "recados do mural com mais de 90 dias serão apagados para todo "
        + "mundo. Não tem como desfazer.",
        async () => {
          const limite60 = new Date(Date.now() - 60 * DIA).toISOString().slice(0, 10);
          let apagados = 0;
          for (const chave of ["eventos", "treinos", "amistosos", "resultados", "sumulas"]) {
            const antes = (V.estado[chave] || []).length;
            V.estado[chave] = (V.estado[chave] || [])
              .filter(i => !i.data || i.data >= limite60);
            apagados += antes - V.estado[chave].length;
          }
          const antesMural = (V.estado.mural || []).length;
          V.estado.mural = (V.estado.mural || [])
            .filter(m => !m.ts || Date.now() - m.ts < 90 * DIA);
          apagados += antesMural - V.estado.mural.length;
          const antesGaleria = (V.estado.galeria || []).length;
          V.estado.galeria = (V.estado.galeria || [])
            .filter(f => !f.ts || Date.now() - f.ts < 30 * DIA);
          apagados += antesGaleria - V.estado.galeria.length;
          if (await salvarEstado()) {
            await carregarUsuarios(true).catch(() => {});
            toast(apagados
              ? "Limpeza pronta: " + apagados + " item(ns) velho(s) apagado(s) e totais recalculados."
              : "Nada velho para apagar. Totais recalculados.");
            telaAdminV27();
          }
        }),
      "limpeza-mural-espera": () => confirmar(
        "Limpar mural, espera e satisfação?",
        "Apaga o mural aprovado, a lista de espera confirmada e zera "
        + "a satisfação guardada no estado da região. Não tem como desfazer.",
        async () => {
          V.estado.mural = [];
          V.estado.espera = [];
          V.estado.satisfacao = { soma: 0, votos: 0, media: 0, total: 0 };
          if (await salvarEstado()) {
            toast("Limpeza feita."); telaAdminV27();
          }
        }),
      "exportar-csv": () => exportarContatos("csv"),
      "exportar-vcard": () => exportarContatos("vcard"),
      "evento-novo": () => formEvento("evento", null, true),
      "evento-editar": id => formEvento("evento",
        (V.estado.eventos || []).find(x => x.id === id), true),
      "evento-excluir": id => confirmarExcluir("evento", async () => {
        V.estado.eventos = (V.estado.eventos || []).filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "treino-novo": () => formEvento("treino", null, true),
      "treino-editar": id => formEvento("treino",
        (V.estado.treinos || []).find(x => x.id === id), true),
      "treino-excluir": id => confirmarExcluir("treino", async () => {
        V.estado.treinos = (V.estado.treinos || []).filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "resultado-novo": () => formResultado(null, true),
      "resultado-editar": id => formResultado(
        (V.estado.resultados || []).find(x => x.id === id), true),
      "resultado-excluir": id => confirmarExcluir("resultado", async () => {
        V.estado.resultados = (V.estado.resultados || [])
          .filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "sumula-nova": () => formSumula(null, true),
      "sumula-editar": id => formSumula(
        (V.estado.sumulas || []).find(x => x.id === id), true),
      "sumula-excluir": id => confirmarExcluir("súmula", async () => {
        V.estado.sumulas = (V.estado.sumulas || []).filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "enquete-editar": () => formEnquete(true),
      "enquete-excluir": () => confirmarExcluir("enquete", async () => {
        V.estado.enquete = null;
        if (await salvarEstado()) telaAdminV27();
      }),
      "melhor-editar": () => formMelhorJogador(true),
      "melhor-excluir": () => confirmarExcluir("melhor jogador", async () => {
        V.estado.melhorJogador = null;
        if (await salvarEstado()) telaAdminV27();
      }),
      "campeao-atual": () => formCampeaoAtual(true),
      "campeao-novo": () => formCampeao(true),
      "certificado-campeao": () => formV27("Certificado do campeão", [
        { id: "nome", rotulo: "Nome no certificado",
          valor: V.estado.campeaoAtual || "" },
        { id: "modalidade", rotulo: "Modalidade", tipo: "select",
          opcoes: (window.MODALIDADES || []).map(m => m.nome) },
      ], v => {
        baixarCanvas(canvasCertificado(v.nome, v.modalidade, hojeISO()),
          "certificado-campeao.png");
        toast("Certificado gerado no seu aparelho!");
      }),
      "campeao-excluir": id => confirmarExcluir("campeão", async () => {
        V.estado.campeoes = (V.estado.campeoes || []).filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "mural-aprovar": id => aprovarMural(id, telaAdminV27),
      "mural-recusar": id => recusarMural(id, telaAdminV27),
      "mural-excluir": id => confirmarExcluir("recado", async () => {
        V.estado.mural = (V.estado.mural || []).filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "foto-dia": () => escolherFotoV27(async img => {
        if (!fotoSegura(img)) { toast("Foto inválida."); return; }
        V.estado.fotoDia = { img: fotoSegura(img), ts: Date.now() };
        if (await salvarEstado()) { toast("Foto do dia publicada!"); telaAdminV27(); }
      }),
      "foto-dia-remover": async () => {
        V.estado.fotoDia = null;
        if (await salvarEstado()) telaAdminV27();
      },
      "galeria-adicionar": () => escolherFotoV27(async img => {
        if (!fotoSegura(img)) { toast("Foto inválida."); return; }
        V.estado.galeria.push({ id: novoId("f"), img: fotoSegura(img),
          legenda: "", ts: Date.now() });
        if (await salvarEstado()) { toast("Foto na galeria!"); telaAdminV27(); }
      }),
      "galeria-excluir": id => confirmarExcluir("foto da galeria", async () => {
        V.estado.galeria = (V.estado.galeria || []).filter(x => x.id !== id);
        if (await salvarEstado()) telaAdminV27();
      }),
      "quiz-editar": () => formPergunta("quiz", V.estado.quiz, true),
      "quiz-excluir": () => confirmarExcluir("quiz", async () => {
        V.estado.quiz = null;
        if (await salvarEstado()) telaAdminV27();
      }),
      "quem-editar": () => formPergunta("quem", V.estado.quemSouEu, true),
      "quem-excluir": () => confirmarExcluir("quem sou eu", async () => {
        V.estado.quemSouEu = null;
        if (await salvarEstado()) telaAdminV27();
      }),
      "desafio-editar": () => formDesafioMissao("desafio", true),
      "desafio-excluir": () => confirmarExcluir("desafio", async () => {
        V.estado.desafio = null;
        if (await salvarEstado()) telaAdminV27();
      }),
      "missao-editar": () => formDesafioMissao("missao", true),
      "missao-excluir": () => confirmarExcluir("missão secreta", async () => {
        V.estado.missao = null;
        if (await salvarEstado()) telaAdminV27();
      }),
      "time-editar": nome => formUniforme(nome, true),
      "time-outra": () => formV27("Uniforme/escalação de outra modalidade", [
        { id: "modalidade", rotulo: "Modalidade", tipo: "select",
          opcoes: (window.MODALIDADES || []).map(m => m.nome) },
      ], v => formUniforme(v.modalidade, true)),
      "lider-whats": () => formLiderWhats(true),
      "ranking-publicar": async () => {
        if (await publicarRankingRegiao()) telaAdminV27();
      },
    };
    ligarAcoesEspera(acoesAdmin, telaAdminV27);
    ligarAcoes(acoesAdmin);
  }

  /* ---------------- modo visitante (sem login) ----------------
     A central só libera o estado v2.7 para membros logados da região
     (regra membro(regiaoId)); sem login, a leitura é recusada. Por isso
     o visitante vê: (1) no modo demonstração, o conteúdo de exemplo;
     (2) neste aparelho, o último estado guardado de uma visita logada;
     (3) a lista de regiões (config/app é leitura pública).
     Inscrição, votos e pontos pedem login com Google. */
  async function telaVisitante(regiaoEscolhida) {
    limparTimers();
    const rolagemVisitante = V.telaV27 === "visitante" ? window.scrollY : 0;
    V.telaV27 = "visitante";
    S.telaAtual = "v27";
    if (typeof mostrarTopo === "function") mostrarTopo(false);
    tela.innerHTML = `<div class="cartao"><h2>${icone("visibility")} Modo visitante</h2>
      <p class="sub">Carregando o que dá para ver sem login…</p></div>`;
    let regioes = [];
    try {
      const cfg = await dbGet("config/app");
      regioes = (cfg && cfg.regioes) || [];
    } catch (e) { regioes = []; }
    const cache = LS.get("v27EstadoCache", null);
    const id = regiaoEscolhida || (cache && cache.regiaoId)
      || (regioes[0] && regioes[0].id) || "";
    let estado = null, origem = "";
    if (DEMO && id) {
      semearDemo(id);
      estado = normalizarEstado(lerJsonDoc(demoDB[`regioes/${id}/v27/estado`]));
      origem = "conteúdo de demonstração";
    } else if (id) {
      try {
        const doc = await dbGet(`regioes/${id}/v27/estado`);
        estado = normalizarEstado(lerJsonDoc(doc));
        origem = "central";
      } catch (e) { estado = null; }
      if (!estado && cache && cache.regiaoId === id) {
        estado = normalizarEstado(cache.estado);
        origem = "última visita neste aparelho (" + new Date(cache.ts).toLocaleString("pt-BR") + ")";
      }
    }
    const nomeRegiao = (regioes.find(r => r.id === id) || {}).nome
      || (cache && cache.regiaoNome) || "sua região";
    const hoje = hojeISO();
    tela.innerHTML = cabecalho(icone("visibility") + "Modo visitante",
        "Olhando sem login — " + nomeRegiao, "VISITANTE")
      + (regioes.length > 1 ? `<div class="cartao"><label class="rotulo">Região</label>
           <select class="campo" id="v27-visitante-regiao">${regioes.map(r =>
             `<option value="${esc(r.id)}" ${r.id === id ? "selected" : ""}>${esc(r.nome)}</option>`).join("")}
           </select></div>` : "")
      + (estado ? `<p class="sub" style="margin:0 4px 10px">Mostrando: ${esc(origem)}.
             Para se inscrever, votar e ganhar pontos, entre com o Google.</p>`
          + (versiculoDoDia(estado)
            ? `<div class="v27-versiculo"><div style="font-size:26px">${icone("menu_book")}</div>
                 <p class="ref" style="margin:0 0 4px">Versículo do dia • ${dataBR(hojeISO())}</p>
                 <p class="texto">“${esc(versiculoDoDia(estado).texto)}”</p>
                 ${versiculoDoDia(estado).ref ? `<p class="ref">${esc(versiculoDoDia(estado).ref)}</p>` : ""}</div>` : "")
          + (estado.fotoDia && fotoSegura(estado.fotoDia.img)
            ? `<div class="cartao v27-foto-dia"><h2>${icone("photo_camera")} Foto do dia</h2>
                 <img src="${esc(fotoSegura(estado.fotoDia.img))}" alt="Foto do dia">
                 ${estado.fotoDia.legenda ? `<p class="sub">${esc(estado.fotoDia.legenda)}</p>` : ""}</div>` : "")
          + `<div class="cartao"><h2>${icone("calendar_month")} Próximos eventos</h2>`
          + ((estado.eventos || []).filter(e => e.data >= hoje).length
            ? (estado.eventos || []).filter(e => e.data >= hoje)
                .sort((a, b) => String(a.data).localeCompare(String(b.data)))
                .map(ev => `<div class="v27-item">${caixaData(ev.data)}
                  <div class="cresce"><strong>${esc(ev.titulo)}</strong>
                  <div class="mini">${esc([ev.modalidade, ev.hora, ev.quando, ev.local, ev.status].filter(Boolean).join(" • "))}</div></div></div>`).join("")
            : `<p class="sub">Nenhum evento marcado ainda.</p>`)
          + `</div>`
          + `<div class="cartao"><h2>${icone("sports_soccer")} Resultados recentes</h2>`
          + ((estado.resultados || []).length
            ? (estado.resultados || []).slice(-3).map(r =>
                `<div class="v27-placar"><span>${esc(r.timeA)}</span>
                   <span class="nums">${esc(r.placarA)} x ${esc(r.placarB)}</span>
                   <span>${esc(r.timeB)}</span></div>`).join("")
            : `<p class="sub">Nenhum resultado publicado ainda.</p>`)
          + `</div>`
        : `<div class="cartao"><h2>${icone("lock")} Conteúdo da região é para membros</h2>
             <p class="sub">Por segurança, a central só mostra eventos, resultados e o
               versículo de ${esc(nomeRegiao)} para quem entrou com o Google e é da região.
               Neste aparelho ainda não há uma visita guardada para mostrar.</p>
             <p class="sub">Regiões ativas: ${regioes.length
               ? regioes.map(r => esc(r.nome)).join(", ") : "—"}</p></div>`)
      + `<button class="btn" data-v27="visitante-entrar">Entrar com o Google</button>
         <button class="btn branco" data-v27="visitante-voltar">Voltar</button>`;
    const sel = tela.querySelector("#v27-visitante-regiao");
    if (sel) sel.onchange = () => telaVisitante(sel.value);
    ligarAcoes({
      "visitante-entrar": () => { if (typeof telaEntrada === "function") telaEntrada(); },
      "visitante-voltar": () => voltar(),
    });
    window.scrollTo(0, rolagemVisitante);
  }

  /* ---------------- início ---------------- */
  /* desafio dos amigos: guarda o convite da URL (?convite=CODIGO) no
     aparelho; ele é resgatado depois do login, na região escolhida */
  try {
    const conviteUrl = new URLSearchParams(location.search).get("convite");
    if (conviteUrl) LS.set("v28ConvitePendente", normalizarCodigoConvite(conviteUrl));
  } catch (e) { /* sem URL legível: segue sem convite */ }
  aplicarEscuro();
  iniciarOffline();
  vigiarEntrada();
  /* se a tela inicial abriu antes deste arquivo carregar (login rápido/
     demonstração), monta o hub agora; nas próximas aberturas o gancho
     na telaInicio do app.js cuida disso */
  if (S.telaAtual === "inicio" && uid()) montarHome();
  function trocarRegiao() {
    limparTimers();
    /* sair/trocar de região (app.js chama aqui): cache das Novidades
       apagado do aparelho, nada da liderança fica para o próximo */
    limparCacheLocal();
    V.estado = null; V.meu = null; V.usuarios = null; V.usuariosEm = 0;
    V.usuariosRegiao = ""; V.regiaoCarregada = ""; V.carregando = null;
    V.estadoRev = 0; V.estadoBase = null; V.agregados = null;
    V.meuBase = null; V.meuCodigoHash = ""; V.espelhosPresenca = {};
    V.minhasPresencasDias = [];
    V.avisoInscricaoFeito = false;
    V.telaV27 = "";
  }
  window.V27 = {
    montarHome, abrir, voltar, telaVisitante, trocarRegiao,
    limparCache: limparCacheLocal, aoSair: trocarRegiao,
    _telaAtual: () => V.telaV27,
  };
})();
