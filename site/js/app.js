"use strict";
/* Esportes FJU — site com a mesma aparência e as mesmas funções do app,
   falando com a MESMA central Firebase (projeto esportes-fju, Spark grátis).
   Mesmos documentos/campos do app (ver CENTRAL.md): app e site enxergam os
   mesmos dados. Sem Cloud Storage: imagens comprimidas em base64 no
   Firestore, como no app. */
const $ = (s, el) => (el || document).querySelector(s);
const tela = $("#tela");
const MAX_CARROSSEL = 15;
const MAX_BANNERS = 10;
/* FONTE ÚNICA de versão/tamanho/link (v2.11): o botão de baixar do
   index.html é preenchido daqui; até o APK novo sair, o aplicativo
   anunciado continua sendo o 2.10 (3,47 MB) já publicado. */
const VERSAO_SITE_NUM = "2.11";
const VERSAO_SITE = "site-" + VERSAO_SITE_NUM;
const VERSAO_APP_ATUAL = "2.10";
const TAMANHO_APK_ATUAL = "3,47 MB";
const LINK_APK_ATUAL = "https://github.com/caioalmeida555-eng/esportes-fju-app/releases/download/v"
  + VERSAO_APP_ATUAL + "/EsportesFJU-v" + VERSAO_APP_ATUAL + ".apk";
function aplicarVersaoBaixar() {
  const btn = document.getElementById("btn-baixar-app");
  const info = document.getElementById("baixar-versao");
  if (btn) btn.href = LINK_APK_ATUAL;
  if (info) info.textContent = "Site versão " + VERSAO_SITE_NUM
    + " • Aplicativo Android " + VERSAO_APP_ATUAL + " • " + TAMANHO_APK_ATUAL
    + " • Ao abrir o arquivo, toque em Permitir e depois em Instalar.";
}
const NOME_CAPITAL = "João Pessoa — Capital";
const ID_CAPITAL = "central-catedral";
const DONO_HASH = "57845615db4d21e928a66b65333a704d8eb1999bfbcfed188fa6f70dc332c6ed";
const PARAMS = new URLSearchParams(location.search);
const DEMO = PARAMS.has("demo");

/* v1.9: masculino/feminino em todas as modalidades; as individuais não
   têm capitão/time/link (inscrição direta). dados.js é gerado a partir
   dos símbolos e pode ser regenerado: por isso a lista de individuais
   fica embutida aqui como reserva e as 3 modalidades novas são
   acrescentadas se faltarem (símbolo vazio até o gerador incluí-las).
   Vale o campo "individual" de dados.js quando ele existe. */
const MODALIDADES_INDIVIDUAIS = ["Jiu-jitsu", "BMX", "Tênis de mesa",
  "Xadrez", "Dama", "Dominó", "Atletismo", "Natação", "Skate"];
const MODALIDADES_NOVAS_V19 = [
  { nome: "Cabo de guerra", campo: 12, reservas: 0, vagas: 12, individual: false, svg: "" },
  { nome: "Natação", campo: 1, reservas: 0, vagas: 20, individual: true, svg: "" },
  { nome: "Skate", campo: 1, reservas: 0, vagas: 20, individual: true, svg: "" },
];
(function garantirModalidades() {
  if (!Array.isArray(window.MODALIDADES)) window.MODALIDADES = [];
  for (const nova of MODALIDADES_NOVAS_V19) {
    if (!window.MODALIDADES.some(m => m.nome === nova.nome)) {
      window.MODALIDADES.push(Object.assign({}, nova));
    }
  }
  for (const m of window.MODALIDADES) {
    if (typeof m.individual !== "boolean") {
      m.individual = MODALIDADES_INDIVIDUAIS.includes(m.nome);
    }
  }
})();
function ehModalidadeIndividual(nome) {
  const m = window.MODALIDADES.find(x => x.nome === nome);
  if (m && typeof m.individual === "boolean") return m.individual;
  return MODALIDADES_INDIVIDUAIS.includes(nome);
}
/* Antigos sem "genero" contam como masculino. */
function generoDe(doc) { return doc && doc.genero === "feminino" ? "feminino" : "masculino"; }
function rotuloGenero(genero) { return genero === "feminino" ? "Feminino" : "Masculino"; }
function ehInscricaoIndividual(t) { return !!(t && t.individual === true); }

/* ---------------- regras puras (iguais às do app) ---------------- */
function nomeCompletoValido(b) {
  if (!b) return false;
  return b.trim().split(/\s+/).filter(w => (w.match(/\p{L}/gu) || []).length >= 2).length >= 2;
}
function whatsappValido(bruto) {
  let d = (bruto || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.substring(2);
  if (d.length !== 10 && d.length !== 11) return false;
  const ddd = parseInt(d.substring(0, 2), 10);
  if (ddd < 11 || ddd > 99) return false;
  if (d.length === 11 && d[2] !== "9") return false;
  const ass = d.substring(2);
  return ![...ass].every(c => c === ass[0]);
}
/* Link de convite do grupo de WhatsApp da região (igual ao app): aceita
   https://chat.whatsapp.com/CODIGO e devolve o link limpo; outro
   endereço devolve "" (não é link de grupo). */
function normalizarLinkGrupoWhatsApp(bruto) {
  const m = /^\s*(?:https?:\/\/)?(?:www\.)?chat\.whatsapp\.com\/([A-Za-z0-9_-]{10,64})(?:[/?#].*)?\s*$/i
    .exec(bruto || "");
  return m ? "https://chat.whatsapp.com/" + m[1] : "";
}
/* Vídeo da semana (v2.0): cada região cola o link do YouTube na
   administração (regioes.linkVideo, igual ao link do WhatsApp) e o vídeo
   toca embutido na tela inicial daquela região. Aceita watch, youtu.be,
   shorts, live e embed; devolve o ID de 11 caracteres ou "". */
function idVideoYouTube(bruto) {
  const t = (bruto || "").trim();
  if (!t) return "";
  let m = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$/i.exec(t);
  if (m) return m[1];
  m = /^([A-Za-z0-9_-]{11})$/.exec(t);   // ID puro colado também vale
  return m ? m[1] : "";
}
function normalizarLinkVideo(bruto) {
  const id = idVideoYouTube(bruto);
  return id ? "https://www.youtube.com/watch?v=" + id : "";
}
function whatsappFormatado(bruto) {
  let d = (bruto || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.substring(2);
  if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return bruto || "";
}
function whatsappDigitos(bruto) {
  let d = (bruto || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) return d;
  return "55" + d;
}
function slug(nome) {
  const s = (nome || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || "regiao";
}
function nomeExibicao(nome) {
  const n = (nome || "").trim();
  if (/^(central catedral|joão pessoa)$/i.test(n) || n === NOME_CAPITAL) return NOME_CAPITAL;
  return n;
}
function idRegiao(nome) { return nomeExibicao(nome) === NOME_CAPITAL ? ID_CAPITAL : slug(nome); }
function normalizarBusca(t) {
  return (t || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
}
function buscarCidades(termo) {
  const t = normalizarBusca(termo);
  const todas = [NOME_CAPITAL, ...window.CIDADES_PB.filter(c => c !== "João Pessoa")];
  if (!t) return todas;
  return todas.filter(nome => {
    const n = normalizarBusca(nome);
    return n.startsWith(t) || n.split(/[^a-z0-9]+/).some(p => p.startsWith(t));
  });
}
async function sha256(texto) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const hashConvite = cod => sha256("convite:" + (cod || "").trim().toUpperCase());
/* expireAt p/ TTL da central: Timestamp de verdade (demo: ms) */
function expiraEm(dias) {
  const ms = Date.now() + dias * 86400e3;
  return (typeof DEMO !== "undefined" && DEMO) || typeof firebase === "undefined"
    ? ms : firebase.firestore.Timestamp.fromMillis(ms);
}
const senhaHashAdm = (regiaoId, nome, senha) => sha256(`adm:${regiaoId}:${slug(nome)}:${senha}`);
function gerarCodigo(n, prefixo) {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const rnd = new Uint32Array(n); crypto.getRandomValues(rnd);
  return (prefixo || "") + [...rnd].map(v => chars[v % chars.length]).join("");
}
function limparErro(bruto) {
  let s = String(bruto || "");
  s = s.replace(/(senha|codigo|código|token|whats|whatsapp|email|e-mail)\s*[:=]\s*\S+/gi, "$1: [removido]");
  s = s.replace(/\b(FJU|DONO)-[A-Z0-9]{4,}\b/gi, "[código removido]");
  s = s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[e-mail removido]");
  s = s.replace(/\(?\d{2}\)?\s?9?\s?\d{4,5}[- ]\d{4}/g, "[número removido]");
  s = s.replace(/\d[\d .()-]{6,}\d/g, "[número removido]");
  s = s.replace(/\b[A-Za-z0-9_-]{28,}\b/g, "[removido]");
  s = s.trim().replace(/\s+/g, " ");
  return s.length > 500 ? s.slice(0, 500) : s;
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function horaMensagem(ts) {
  if (!ts) return "";
  const d = new Date(ts), hoje = new Date();
  const hh = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  return d.toDateString() === hoje.toDateString() ? "hoje, " + hh
    : d.toLocaleDateString("pt-BR") + ", " + hh;
}

/* ---------------- estado ---------------- */
const S = {
  user: null,            // {uid, email, photoURL}
  perfil: null,          // {nomeCompleto, regiaoId, regiaoNome}
  regiao: null,          // documento regioes/{id}
  banner: null,          // dataURL do 1º banner ou null (compatibilidade)
  banners: [],           // [dataURL] até 10, carrossel empilhado (v2.0)
  carrossel: [],         // [dataURL]
  papel: null,           // "dono" | "lider" | "adm" | null (sessão de administração)
  nomeAdm: "",           // nome do ADM logado (assina a mensagem do ADM)
  ehDono: false,
  telaAtual: "entrada",
  pendenteTime: null,    // {codigo, regiaoId} vindo do link de convite
};
const LS = {
  get(k, padrao) { try { const v = localStorage.getItem("fju_" + k); return v === null ? padrao : JSON.parse(v); } catch (e) { return padrao; } },
  set(k, v) { try { localStorage.setItem("fju_" + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem("fju_" + k); } catch (e) {} },
};
/* Segurança (v2.11): senha/código NUNCA fica guardado neste aparelho,
   nem ofuscado — só o NOME do ADM pode ser lembrado. Apaga o que
   versões antigas guardaram. */
["lembrar_adm", "lembrar_lider", "lembrar_dono"].forEach(k => LS.del(k));
function guardarNomeAdmLembrado(nome) { LS.set("nomeAdmLembrado", nome || ""); }
function lerNomeAdmLembrado() { return LS.get("nomeAdmLembrado", "") || ""; }

/* ---------------- erros: registro local + envio à central ---------------- */
function registrarErro(telaNome, mensagem) {
  const lista = LS.get("erros", []);
  lista.unshift({ tela: telaNome, mensagem: String(mensagem), dataHora: new Date().toLocaleString("pt-BR"), criadoEm: Date.now(), enviado: false });
  LS.set("erros", lista.slice(0, 100));
  enviarErros().catch(() => {});
}
async function enviarErros() {
  const lista = LS.get("erros", []);
  const pendentes = lista.filter(e => !e.enviado);
  if (!pendentes.length) return true;
  let ok = true;
  for (const e of pendentes) {
    try {
      const uid = S.user ? S.user.uid : "anonimo";
      await dbSet(`erros/${uid}_${e.criadoEm}`, {
        uid, nome: (S.perfil && S.perfil.nomeCompleto) || "", regiao: (S.perfil && S.perfil.regiaoNome) || "",
        regiaoId: (S.perfil && S.perfil.regiaoId) || "", versao: VERSAO_SITE, tela: e.tela.slice(0, 40),
        mensagem: limparErro(e.mensagem), criadoEm: e.criadoEm, dataHora: e.dataHora.slice(0, 40),
        expireAt: expiraEm(30),
      });
      e.enviado = true;
    } catch (err) { ok = false; break; }
  }
  // enviou: apaga os registros deste aparelho p/ não acumular;
  // se falhou, ficam só os que não foram enviados p/ tentar de novo
  LS.set("erros", ok ? [] : lista.filter(e => !e.enviado));
  return ok;
}
window.addEventListener("error", ev => registrarErro(S.telaAtual, "erro no site: " + (ev.message || ev.type)));
window.addEventListener("unhandledrejection", ev => registrarErro(S.telaAtual, "erro no site: " + (ev.reason && ev.reason.message || ev.reason)));

/* ---------------- camada de dados (Firestore ou demonstração) ---------------- */
let db = null, auth = null;
const demoDB = {};   // caminho -> documento (só no modo ?demo, para prévia sem login)
function demoSeed() {
  const agora = Date.now();
  demoDB["config/app"] = { regioes: [{ id: ID_CAPITAL, nome: "Central Catedral" }], atualizadoEm: agora };
  demoDB["config/dono"] = { uid: "demo-dono", email: "dono@exemplo.com" };
  demoDB[`regioes/${ID_CAPITAL}`] = {
    nome: NOME_CAPITAL, igrejas: [], mensagem: "Sábado tem jogo! Cheguem 30 min antes.",
    mensagemTs: agora - 3600e3, vagas: {}, liderUid: "demo-dono", liderNome: "Líder da região",
    mensagemAdm: "Não esqueçam o documento no dia do jogo!", mensagemAdmNome: "Carlos",
    mensagemAdmTs: agora - 1800e3,
    bannerVersao: 0, carrosselVersoes: [], versao: agora, atualizadoEm: agora,
    linkWhatsApp: "https://chat.whatsapp.com/ExemploGrupoFJU123456",
    linkVideo: "", qtdBanners: 0, versaoBanners: 0,
  };
  demoDB["usuarios/demo-dono"] = { nomeCompleto: "Dono da Central", email: "dono@exemplo.com",
    regiaoId: ID_CAPITAL, regiaoNome: NOME_CAPITAL, atualizadoEm: agora };
  demoDB["usuarios/demo-maria"] = { nomeCompleto: "Maria Clara Souza", email: "maria@exemplo.com",
    regiaoId: "alhandra", regiaoNome: "Alhandra", atualizadoEm: agora };
  demoDB["usuarios/demo-pedro"] = { nomeCompleto: "Pedro Silva Santos", email: "pedro@exemplo.com",
    regiaoId: "pedras-de-fogo", regiaoNome: "Pedras de Fogo", atualizadoEm: agora };
  demoDB["feedback/demo-1"] = { uid: "demo-maria", nome: "Maria Clara Souza", regiao: "Alhandra",
    regiaoId: "alhandra", texto: "O site ficou muito bom!", ts: agora - 86400e3 };
  demoDB["feedback/demo-velho"] = { uid: "demo-pedro", nome: "Pedro Silva Santos",
    regiao: "Pedras de Fogo", regiaoId: "pedras-de-fogo",
    texto: "Feedback antigo de exemplo (some na limpeza semanal).", ts: agora - 9 * 86400e3 };
  demoDB["regioes/alhandra"] = { nome: "Alhandra", igrejas: [], mensagem: "", mensagemTs: 0,
    mensagemAdm: "", mensagemAdmNome: "", mensagemAdmTs: 0, vagas: {}, liderUid: "",
    liderNome: "", bannerVersao: 0, carrosselVersoes: [], linkVideo: "",
    qtdBanners: 0, versaoBanners: 0, versao: agora, atualizadoEm: agora };
  demoDB["regioes/alhandra/privado/convite"] = { codigoHash: "demo", criadoEm: agora };
  demoDB["regioes/pedras-de-fogo"] = { nome: "Pedras de Fogo", igrejas: [], mensagem: "",
    mensagemTs: 0, mensagemAdm: "", mensagemAdmNome: "", mensagemAdmTs: 0, vagas: {},
    liderUid: "demo-pedro", liderNome: "Pedro Silva Santos", bannerVersao: 0,
    carrosselVersoes: [], linkVideo: "", qtdBanners: 0, versaoBanners: 0,
    versao: agora, atualizadoEm: agora };
  demoDB[`regioes/${ID_CAPITAL}/adms/carlos`] = { nome: "Carlos", senhaHash: "demo-hash-carlos", ativo: true, atualizadoEm: agora };
  demoDB[`regioes/${ID_CAPITAL}/adms/ana`] = { nome: "Ana", senhaHash: "demo-hash-ana", ativo: true, atualizadoEm: agora };
  demoDB[`regioes/${ID_CAPITAL}/times/ABC234`] = {
    modalidade: "Futsal", genero: "masculino", nomeTime: "Guerreiros da Fé", regiaoNome: NOME_CAPITAL,
    capitao: { nome: "Pedro Silva", idade: 19, igreja: "", whats: "(83) 9 9999-0001" },
    jogadores: [{ nome: "João Santos", idade: 16, igreja: "", whats: "(83) 9 9999-0002", regiao: NOME_CAPITAL, criadoEm: agora }],
    vagas: 12, criadoPorUid: "demo-dono", criadoEm: agora, atualizadoEm: agora,
  };
  demoDB[`regioes/${ID_CAPITAL}/timesPublicos/ABC234`] = {
    modalidade: "Futsal", genero: "masculino", nomeTime: "Guerreiros da Fé", capitaoNome: "Pedro Silva",
    membros: 2, vagas: 12, criadoPorUid: "demo-dono", atualizadoEm: agora,
  };
  demoDB[`regioes/${ID_CAPITAL}/times/DEF345`] = {
    modalidade: "Futsal", genero: "feminino", nomeTime: "Estrelas da Fé", regiaoNome: NOME_CAPITAL,
    capitao: { nome: "Maria Clara", idade: 21, igreja: "", whats: "(83) 9 9999-0003" },
    jogadores: [{ nome: "Ana Beatriz", idade: 17, igreja: "", whats: "(83) 9 9999-0004", regiao: NOME_CAPITAL, criadoEm: agora }],
    vagas: 12, criadoPorUid: "demo-dono", criadoEm: agora, atualizadoEm: agora,
  };
  demoDB[`regioes/${ID_CAPITAL}/timesPublicos/DEF345`] = {
    modalidade: "Futsal", genero: "feminino", nomeTime: "Estrelas da Fé", capitaoNome: "Maria Clara",
    membros: 2, vagas: 12, criadoPorUid: "demo-dono", atualizadoEm: agora,
  };
  demoDB[`regioes/${ID_CAPITAL}/times/demo-natacao-1`] = {
    modalidade: "Natação", genero: "feminino", individual: true,
    capitao: { nome: "Julia Santos", idade: 19, whats: "(83) 9 9999-0005" },
    jogadores: [], criadoPorUid: "demo-dono", atualizadoEm: agora,
  };
  demoDB[`regioes/${ID_CAPITAL}/times/demo-skate-1`] = {
    modalidade: "Skate", genero: "masculino", individual: true,
    capitao: { nome: "Lucas Gabriel", idade: 16, whats: "(83) 9 9999-0006" },
    jogadores: [], criadoPorUid: "demo-dono", atualizadoEm: agora,
  };
}
async function dbGet(path) {
  if (DEMO) return demoDB[path] ? JSON.parse(JSON.stringify(demoDB[path])) : null;
  const snap = await db.doc(path).get();
  return snap.exists ? snap.data() : null;
}
async function dbSet(path, dados) {
  if (DEMO) { demoDB[path] = JSON.parse(JSON.stringify(dados)); return; }
  await db.doc(path).set(dados);
}
async function dbUpdate(path, campos) {
  if (DEMO) { demoDB[path] = Object.assign({}, demoDB[path], JSON.parse(JSON.stringify(campos))); return; }
  await db.doc(path).update(campos);
}
async function dbDelete(path) {
  if (DEMO) { delete demoDB[path]; return; }
  await db.doc(path).delete();
}
async function dbList(colecao) {
  if (DEMO) {
    const prefixo = colecao + "/";
    return Object.keys(demoDB).filter(p => p.startsWith(prefixo) && !p.slice(prefixo.length).includes("/"))
      .map(p => Object.assign({ _id: p.slice(prefixo.length) }, JSON.parse(JSON.stringify(demoDB[p]))));
  }
  const snap = await db.collection(colecao).get();
  return snap.docs.map(d => Object.assign({ _id: d.id }, d.data()));
}
/* lote atômico: [{tipo:"set"|"update"|"delete"|"arrayUnion"|"increment"|
   "incrementSet"|"deleteField", path, dados, campo, valor}]
   incrementSet = set com merge + increment (cria o contador se não
   existir, sem apagar os outros campos); deleteField apaga um campo. */
async function dbBatch(ops) {
  if (DEMO) {
    for (const op of ops) {
      if (op.tipo === "set") await dbSet(op.path, op.dados);
      else if (op.tipo === "delete") await dbDelete(op.path);
      else if (op.tipo === "arrayUnion") { const d = demoDB[op.path]; d[op.campo] = [...(d[op.campo] || []), op.valor]; Object.assign(d, op.dados || {}); }
      else if (op.tipo === "increment" || op.tipo === "incrementSet") {
        if (!demoDB[op.path]) demoDB[op.path] = {};
        const d = demoDB[op.path]; d[op.campo] = (d[op.campo] || 0) + op.valor; Object.assign(d, op.dados || {});
      }
      else if (op.tipo === "deleteField") {
        const d = demoDB[op.path] || {};
        (Array.isArray(op.campo) ? op.campo : [op.campo]).forEach(c => delete d[c]);
        Object.assign(d, op.dados || {});
      }
      else await dbUpdate(op.path, op.dados);
    }
    return;
  }
  const batch = db.batch();
  for (const op of ops) {
    const ref = db.doc(op.path);
    if (op.tipo === "set") batch.set(ref, op.dados);
    else if (op.tipo === "delete") batch.delete(ref);
    else if (op.tipo === "arrayUnion") batch.update(ref, Object.assign({ [op.campo]: firebase.firestore.FieldValue.arrayUnion(op.valor) }, op.dados || {}));
    else if (op.tipo === "increment") batch.update(ref, Object.assign({ [op.campo]: firebase.firestore.FieldValue.increment(op.valor) }, op.dados || {}));
    else if (op.tipo === "incrementSet") batch.set(ref, Object.assign({ [op.campo]: firebase.firestore.FieldValue.increment(op.valor) }, op.dados || {}), { merge: true });
    else if (op.tipo === "deleteField") {
      const campos = Object.assign({}, op.dados || {});
      (Array.isArray(op.campo) ? op.campo : [op.campo])
        .forEach(c => { campos[c] = firebase.firestore.FieldValue.delete(); });
      batch.update(ref, campos);
    }
    else batch.update(ref, op.dados);
  }
  await batch.commit();
}


/* ---------------- vagas de verdade + fila de inscrição (v2.11) ----------------
   Modalidade INDIVIDUAL: o limite é por modalidade+gênero e quem
   bloqueia é o contador público regioes/{id}/contadores/{chave},
   chave = slug(modalidade)+"_"+genero (ex.: natacao_feminino),
   documento {total, vagas, atualizadoEm} — total = pessoas da
   modalidade/gênero (individual, capitão e jogador contam).
   Inscrição e contador sobem no MESMO lote atômico (+1; remoção -1);
   id individual determinístico ind_{modalidade}_{genero}_{uid} e
   marcador capitaes/{modalidade}_{genero}_{uid} (create-only) barram
   duplicado/toque duplo. Bloqueio por limite vale na individual;
   na equipe a vaga continua sendo o tamanho do time. */
function chaveContador(modalidade, genero) {
  return slug(modalidade) + "_" + (genero === "feminino" ? "feminino" : "masculino");
}
function idInscricaoIndividual(modalidade, genero, uid) {
  return "ind_" + chaveContador(modalidade, genero) + "_" + uid;
}
function pathMarcadorCapitao(regiaoId, modalidade, genero, uid) {
  return `regioes/${regiaoId}/capitaes/${chaveContador(modalidade, genero)}_${uid}`;
}
function opContador(regiaoId, modalidade, genero, delta, vagas) {
  return { tipo: "incrementSet",
    path: `regioes/${regiaoId}/contadores/${chaveContador(modalidade, genero)}`,
    campo: "total", valor: delta,
    dados: { vagas, atualizadoEm: Date.now() } };
}
async function contadorAtual(regiaoId, modalidade, genero) {
  try {
    const doc = await dbGet(`regioes/${regiaoId}/contadores/${chaveContador(modalidade, genero)}`);
    return doc ? (Number(doc.total) || 0) : 0;
  } catch (e) { return null; }   /* sem leitura: a central decide no lote */
}
/* Fila honesta: o que não subiu fica "aguardando confirmação" neste
   aparelho (nunca diz confirmado) e reenvia sozinho quando a internet
   volta / ao abrir o site. Item: {id, tipo, rotulo, ops, conferirPath,
   criadoEm, tentativas}. conferirPath = documento que, se já existir,
   prova que a inscrição já subiu (reenvio não duplica). */
const CHAVE_FILA_INSCRICAO = "filaInscricoes";
let processandoFilaInscricao = false;
function filaInscricoes() { return LS.get(CHAVE_FILA_INSCRICAO, []) || []; }
function guardarFilaInscricoes(fila) { LS.set(CHAVE_FILA_INSCRICAO, fila.slice(0, 20)); }
function enfileirarInscricao(item) {
  const fila = filaInscricoes().filter(i => i.id !== item.id);
  fila.push(Object.assign({ criadoEm: Date.now(), tentativas: 0 }, item));
  guardarFilaInscricoes(fila);
}
async function processarFilaInscricoes() {
  if (processandoFilaInscricao || DEMO || !S.user) return;
  let fila = filaInscricoes();
  if (!fila.length) return;
  processandoFilaInscricao = true;
  try {
    const restantes = [];
    for (const item of fila) {
      try {
        if (item.conferirPath && await dbGet(item.conferirPath)) {
          toast("✅ Inscrição confirmada na central: " + item.rotulo);
          continue;
        }
        await dbBatch(item.ops);
        toast("✅ Inscrição confirmada na central: " + item.rotulo);
      } catch (e) {
        item.tentativas = (item.tentativas || 0) + 1;
        restantes.push(item);
      }
    }
    guardarFilaInscricoes(restantes);
  } finally { processandoFilaInscricao = false; }
}
window.addEventListener("online", () => { processarFilaInscricoes().catch(() => {}); });
function telaInscricaoAguardando(rotulo) {
  voltandoSite = true;
  try { S.telaAtual = "inscAguardando"; } finally { voltandoSite = false; }
  pilhaSite.length = 0;
  mostrarTopo(true);
  tela.innerHTML = `
    ${faixa("Aguardando confirmação ⏳", rotulo)}
    <div class="cartao">
      <p class="sub">Sua inscrição ficou <strong>guardada neste aparelho</strong>,
        aguardando confirmação da central (a internet falhou agora).</p>
      <p class="sub">Ela <strong>reenvia sozinha</strong> quando a internet voltar —
        não precisa se inscrever de novo. Só considere confirmada quando
        aparecer o aviso de confirmação.</p>
      <button class="btn" id="aguard-inicio">Voltar ao início</button>
    </div>`;
  $("#aguard-inicio").onclick = telaInicio;
  window.scrollTo(0, 0);
}
/* anti-duplo-clique: trava o botão/formulário até terminar */
function travarEnvio(botao, texto) {
  if (!botao || botao.dataset.enviando) return false;
  botao.dataset.enviando = "1";
  botao.disabled = true;
  if (texto) botao.textContent = texto;
  return true;
}
function destravarEnvio(botao, texto) {
  if (!botao) return;
  delete botao.dataset.enviando;
  botao.disabled = false;
  if (texto) botao.textContent = texto;
}

/* ---------------- navegação: pilha para o voltar ----------------
   Setinha no topo das telas internas e botão voltar do navegador/
   celular voltam para a tela anterior; no início, o voltar sai. */
const pilhaSite = [];
let voltandoSite = false, telaAtualSite = S.telaAtual;
Object.defineProperty(S, "telaAtual", {
  get() { return telaAtualSite; },
  set(nova) {
    if (nova === telaAtualSite) return;
    const anterior = telaAtualSite;
    telaAtualSite = nova;
    if (anterior === "inicio" && nova !== "inicio"
        && typeof pararTimersHome === "function") pararTimersHome();
    if (!voltandoSite && anterior
        && !(anterior === "entrada" && nova === "inicio")) {
      pilhaSite.push(anterior);
      if (pilhaSite.length > 30) pilhaSite.shift();
      try { history.pushState({ tela: nova }, ""); } catch (e) {}
    }
  },
});
function abrirTelaSite(tela) {
  const d = {
    inicio: () => telaInicio(), entrada: () => telaEntrada(),
    escolhaGenero: () => telaEscolhaGenero(S.modalidadeAtual || ""),
    inscCapitao: () => telaCapitao(S.modalidadeAtual || "", S.generoAtual || "masculino"),
    inscIndividual: () => telaIndividual(S.modalidadeAtual || "", S.generoAtual || "masculino"),
    gerenciarTime: () => telaInicio(),
    convite: () => S.conviteAtual
      ? telaConvite(...S.conviteAtual) : telaInicio(),
    inscJogador: () => S.codigoJogadorAtual
      ? telaJogador(S.codigoJogadorAtual) : telaInicio(),
    admin: () => telaAdmin(), adms: () => telaAdms(),
    admInscricoes: () => telaInscricoesAdm(S.filtroInscAdmAtual, S.generoInscAdmAtual),
    erros: () => telaErros(), dono: () => telaDono(),
    torneio: () => telaTorneio(),
  };
  (d[tela] || d.inicio)();
}
function pararTimersHome() {
  if (typeof carrosselTimer !== "undefined" && carrosselTimer) {
    clearTimeout(carrosselTimer); carrosselTimer = null;
  }
  if (typeof bannerTimer !== "undefined" && bannerTimer) {
    clearTimeout(bannerTimer); bannerTimer = null;
  }
}
function voltarSite() {
  const destino = pilhaSite.length ? pilhaSite.pop()
    : (S.telaAtual === "inicio" || S.telaAtual === "entrada" ? null : "inicio");
  if (!destino) return false;
  voltandoSite = true;
  try { abrirTelaSite(destino); } finally { voltandoSite = false; }
  if (destino === "inicio") pilhaSite.length = 0;
  return true;
}
window.addEventListener("popstate", () => {
  /* Dentro das Novidades, o voltar do navegador volta para o hub
     (não pula direto para a tela inicial); no hub, volta ao início. */
  if (S.telaAtual === "v27" && window.V27 && V27._telaAtual) {
    const atual = V27._telaAtual();
    if (atual && atual !== "hub" && atual !== "visitante") {
      window.__v27Voltando = true;
      try { V27.voltar(); } finally { window.__v27Voltando = false; }
      return;
    }
  }
  voltarSite();
});

/* Campo de senha/código com olhinho no canto direito: nasce em
   pontinhos; tocar mostra para conferir, tocar de novo esconde. */
function campoComOlhinho(id, attrs) {
  return `<div class="campo-olho"><input class="campo" id="${id}" type="password" ${attrs || ""}>` +
    `<button type="button" class="olho" aria-label="Mostrar a senha" title="Mostrar a senha">👁</button></div>`;
}
function ligarOlhinhos(raiz) {
  (raiz || document).querySelectorAll(".campo-olho .olho").forEach(b => {
    b.onclick = () => {
      const inp = b.parentElement.querySelector("input");
      const mostrar = inp.type === "password";
      inp.type = mostrar ? "text" : "password";
      b.textContent = mostrar ? "🙈" : "👁";
      b.setAttribute("aria-label", mostrar ? "Esconder a senha" : "Mostrar a senha");
      inp.focus();
    };
  });
}
async function copiarTextoSite(textoCopiar) {
  try { await navigator.clipboard.writeText(textoCopiar); toast("Copiado!"); }
  catch (e) { toast("Não consegui copiar neste navegador."); }
}

/* ---------------- interface: utilidades ---------------- */
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(t._timer); t._timer = setTimeout(() => t.hidden = true, 3400);
}
function abrirModal(html) {
  $("#modal").innerHTML = html;
  $("#modal-fundo").hidden = false;
  ligarOlhinhos($("#modal"));
}
function fecharModal() { $("#modal-fundo").hidden = true; $("#modal").innerHTML = ""; }
$("#modal-fundo").addEventListener("click", e => { if (e.target.id === "modal-fundo") fecharModal(); });
function confirmar(titulo, texto, aoConfirmar) {
  abrirModal(`<h2>${esc(titulo)}</h2><p class="sub">${esc(texto)}</p>
    <button class="btn" id="m-sim">Sim, confirmar</button>
    <button class="btn branco" id="m-nao">Cancelar</button>`);
  $("#m-nao").onclick = fecharModal;
  $("#m-sim").onclick = () => { fecharModal(); aoConfirmar(); };
}
function mostrarTopo(mostrar) {
  $("#topo").hidden = !mostrar;
  $("#rodape").hidden = !mostrar;
  if (mostrar && S.perfil) {
    $("#topo-cidade").textContent = S.perfil.regiaoNome;
    const p = $("#btn-perfil");
    p.innerHTML = S.perfil.fotoPerfil ? `<img src="data:image/jpeg;base64,${S.perfil.fotoPerfil}" alt="">`
      : S.user && S.user.photoURL ? `<img src="${esc(S.user.photoURL)}" alt="">`
      : esc((S.perfil.nomeCompleto || "?").trim()[0].toUpperCase());
  }
}
function vagasDe(modalidade) {
  const v = S.regiao && S.regiao.vagas;
  if (v && typeof v[modalidade] === "number") return v[modalidade];
  const m = window.MODALIDADES.find(x => x.nome === modalidade);
  return m ? m.vagas : 12;
}
function seletorCidade(valorInicial) {
  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <button type="button" class="campo" style="text-align:left" data-campo>${esc(valorInicial || "Escolha sua cidade")}</button>
    <div data-lista hidden>
      <input class="campo" data-busca placeholder="Digite o começo do nome da cidade" autocomplete="off" style="margin-top:8px">
      <div class="lista-cidades" data-itens></div>
    </div>`;
  let selecionada = valorInicial || "";
  const campo = wrap.querySelector("[data-campo]"), lista = wrap.querySelector("[data-lista]"),
        busca = wrap.querySelector("[data-busca]"), itens = wrap.querySelector("[data-itens]");
  function desenhar() {
    itens.innerHTML = buscarCidades(busca.value).map(c =>
      `<button type="button" class="${c === NOME_CAPITAL ? "capital" : ""} ${c === selecionada ? "sel" : ""}" data-cidade="${esc(c)}">${esc(c)}</button>`).join("")
      || `<button type="button" disabled>Nenhuma cidade com esse começo</button>`;
    itens.querySelectorAll("[data-cidade]").forEach(b => b.onclick = () => {
      selecionada = b.dataset.cidade;
      campo.textContent = selecionada;
      lista.hidden = true;
      wrap.dispatchEvent(new CustomEvent("mudou", { detail: selecionada }));
    });
  }
  campo.onclick = () => { lista.hidden = !lista.hidden; if (!lista.hidden) { desenhar(); busca.focus(); } };
  busca.oninput = desenhar;
  return { el: wrap, get valor() { return selecionada; } };
}

/* ---------------- entrada ---------------- */
function telaEntrada() {
  S.telaAtual = "entrada"; mostrarTopo(false);
  const pendente = LS.get("entradaPendente", {});
  const cidadeInicial = (S.pendenteTime && S.pendenteTime.regiaoNome) || pendente.regiaoNome || "";
  tela.innerHTML = `
    <img class="entrada-logo" src="icons/logo.png?v=2" alt="Esportes FJU">
    <h1 class="entrada-titulo">Esportes FJU</h1>
    <p class="entrada-sub">Comunicação • Eventos • Jogos</p>
    <div class="cartao">
      <label class="rotulo" for="ent-nome">Seu nome completo</label>
      <input class="campo" id="ent-nome" placeholder="Ex.: Maria Silva" autocomplete="name" value="${esc(pendente.nome || "")}">
      <p class="ajuda">Coloque nome e sobrenome — é assim que seu nome fica registrado.</p>
      <label class="rotulo">Sua cidade/região</label>
      <div id="ent-cidade"></div>
      <button class="btn btn-google" id="ent-google" disabled><span class="g">G</span> Entrar com Google</button>
      <p class="ajuda" id="ent-ajuda">Preencha o nome completo e escolha a cidade para liberar a entrada.</p>
      <p class="erro-txt" id="ent-erro" hidden></p>
    </div>`;
  const seletor = seletorCidade(cidadeInicial);
  $("#ent-cidade").appendChild(seletor.el);
  const nome = $("#ent-nome"), botao = $("#ent-google"), ajuda = $("#ent-ajuda");
  function conferir() {
    const ok = nomeCompletoValido(nome.value) && seletor.valor;
    botao.disabled = !ok;
    ajuda.textContent = ok ? "Pronto! Agora é só entrar com a sua conta Google."
      : "Preencha o nome completo e escolha a cidade para liberar a entrada.";
  }
  nome.oninput = conferir;
  seletor.el.addEventListener("mudou", conferir);
  conferir();
  botao.onclick = async () => {
    LS.set("entradaPendente", { nome: nome.value.trim().replace(/\s+/g, " "), regiaoNome: seletor.valor, regiaoId: idRegiao(seletor.valor) });
    botao.disabled = true; botao.textContent = "Abrindo o Google…";
    try { await entrarComGoogle(); }
    catch (e) {
      registrarErro("entrada", "login Google: " + (e.code || "") + " " + (e.message || e));
      const erro = $("#ent-erro");
      erro.hidden = false;
      erro.textContent = "Não consegui entrar com o Google. Confira a internet e tente de novo.";
      botao.disabled = false; botao.innerHTML = '<span class="g">G</span> Entrar com Google';
    }
  };
}
async function entrarComGoogle() {
  if (DEMO) {
    S.user = { uid: "demo-dono", email: "dono@exemplo.com", photoURL: "" };
    await depoisDoLogin();
    return;
  }
  const provider = new firebase.auth.GoogleAuthProvider();
  try {
    await auth.signInWithPopup(provider);
  } catch (e) {
    // iPhone Safari e navegadores que bloqueiam pop-up: vai por redirecionamento
    if (["auth/popup-blocked", "auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/operation-not-supported-in-this-environment"].includes(e.code)
        && e.code !== "auth/popup-closed-by-user") {
      await auth.signInWithRedirect(provider);
      return;
    }
    throw e;
  }
}
function comTimeout(promessa, ms, reserva) {
  return Promise.race([promessa, new Promise(r => setTimeout(() => r(reserva), ms))]);
}
async function depoisDoLogin() {
  const pendente = LS.get("entradaPendente", null);
  let perfil = null;
  try { perfil = await comTimeout(dbGet(`usuarios/${S.user.uid}`), 2500, null); } catch (e) { /* sem internet: usa o guardado */ }
  if (pendente && pendente.nome && pendente.regiaoNome) {
    /* login NUNCA apaga a foto (nem outros campos) já guardados:
       mescla com o perfil existente e grava com update; set só se
       o documento ainda não existir. */
    const guardadoLocal = LS.get("perfil", null);
    const base = perfil || (guardadoLocal && guardadoLocal.uid === S.user.uid
      ? guardadoLocal.perfil : null) || {};
    perfil = Object.assign({}, base, { nomeCompleto: pendente.nome,
      email: S.user.email || base.email || "", regiaoId: pendente.regiaoId,
      regiaoNome: pendente.regiaoNome, atualizadoEm: Date.now() });
    try { await dbUpdate(`usuarios/${S.user.uid}`, perfil); }
    catch (e) {
      if (e && (e.code === "not-found" || /no document/i.test(e.message || "")))
        await dbSet(`usuarios/${S.user.uid}`, perfil);
      else if (!base.fotoPerfil) await dbSet(`usuarios/${S.user.uid}`, perfil);
      /* com foto conhecida e erro de rede: não sobrescreve nada */
    }
    LS.del("entradaPendente");
  } else if (!perfil) {
    const guardado = LS.get("perfil", null);
    if (guardado && guardado.uid === S.user.uid) perfil = guardado.perfil;
  }
  if (!perfil || !perfil.regiaoId) { telaEntrada(); return; }
  S.perfil = perfil;
  LS.set("perfil", { uid: S.user.uid, perfil });
  /* Entrada na hora: mostra o conteúdo guardado da última visita e
     sincroniza atrás; ninguém fica preso no "Entrando…". */
  const cacheRegiao = LS.get("regiaoCache", null);
  if (cacheRegiao && cacheRegiao.id === perfil.regiaoId && !S.pendenteTime) {
    S.regiao = cacheRegiao.doc; S.banner = null; S.banners = []; S.carrossel = [];
    telaInicio();
  }
  const pDono = comTimeout(dbGet("config/dono"), 2500, null)
    .then(dono => { S.ehDono = !!(dono && dono.uid === S.user.uid); })
    .catch(() => { S.ehDono = false; });
  await Promise.all([pDono, carregarRegiao()]);
  mostrarAvisoNotif(); sincronizarAssinaturaPush();
  processarFilaInscricoes().catch(() => {});
  if (S.pendenteTime) { const p = S.pendenteTime; S.pendenteTime = null; telaJogador(p.codigo); }
  else { telaInicio(); mostrarNovidadesSeAtualizou(); }
}

/* ---------------- região: conteúdo da central ---------------- */
async function carregarRegiao() {
  const id = S.perfil.regiaoId;
  let doc = null;
  try { doc = await comTimeout(dbGet(`regioes/${id}`), 3000, null); } catch (e) { registrarErro("inicio", "ler região: " + (e.message || e)); }
  if (doc) LS.set("regiaoCache", { id, doc });
  else { const c = LS.get("regiaoCache", null); if (c && c.id === id) doc = c.doc; }
  S.regiao = doc || { nome: S.perfil.regiaoNome, mensagem: "", mensagemTs: 0, mensagemAdm: "", mensagemAdmNome: "", mensagemAdmTs: 0, vagas: {}, liderUid: "", liderNome: "", bannerVersao: 0, carrosselVersoes: [], linkVideo: "", qtdBanners: 0, versaoBanners: 0 };
  S.banner = null; S.banners = []; S.carrossel = [];
  try {
    /* Imagens em paralelo com teto de tempo: antes eram uma a uma
       (banners + até 15 do carrossel) segurando a entrada.
       Banners empilhados (v2.0): regioes.qtdBanners (0..10) diz quantos
       há em imagens/ban0..ban9 e regioes.versaoBanners é a conferência
       leve — se a versão guardada neste navegador é a mesma, usa o cache
       local sem baixar de novo (economia da central gratuita). Região
       antiga, sem qtdBanners, cai no banner único de sempre
       (imagens/banner + bannerVersao) como reserva. */
    const versoes = S.regiao.carrosselVersoes || [];
    const pedidos = [];
    const qtdBanners = Math.max(0, Math.min(MAX_BANNERS,
      parseInt(S.regiao.qtdBanners, 10) || 0));
    const versaoBanners = S.regiao.versaoBanners || S.regiao.bannerVersao || 0;
    const cacheBanners = LS.get("bannersCache", null);
    if (cacheBanners && cacheBanners.id === id
        && cacheBanners.versao === versaoBanners && versaoBanners
        && Array.isArray(cacheBanners.banners)
        && cacheBanners.banners.length === Math.max(qtdBanners, S.regiao.bannerVersao ? 1 : 0)) {
      S.banners = cacheBanners.banners;
      S.banner = S.banners[0] || null;
    } else if (qtdBanners > 0) {
      const bans = [];
      for (let i = 0; i < qtdBanners; i++) {
        const idx = i;
        pedidos.push(comTimeout(dbGet(`regioes/${id}/imagens/ban${idx}`), 4000, null)
          .then(img => { if (img && img.base64) bans[idx] = "data:image/jpeg;base64," + img.base64; })
          .catch(() => {}));
      }
      pedidos.push(Promise.all(pedidos.slice()).then(() => {
        S.banners = bans.filter(Boolean);
        S.banner = S.banners[0] || null;
        if (S.banners.length === qtdBanners)
          LS.set("bannersCache", { id, versao: versaoBanners, banners: S.banners });
      }));
    } else if (S.regiao.bannerVersao) pedidos.push(
      comTimeout(dbGet(`regioes/${id}/imagens/banner`), 4000, null)
        .then(img => {
          if (img && img.base64) {
            S.banner = "data:image/jpeg;base64," + img.base64;
            S.banners = [S.banner];
            LS.set("bannersCache", { id, versao: versaoBanners, banners: S.banners });
          }
        })
        .catch(() => {}));
    /* carrossel com cache POR VERSÃO (igual aos banners): se as
       versões guardadas são as mesmas da central, usa o cache local
       e não baixa as 15 imagens de novo a cada login. */
    const versoesCar = versoes.slice(0, MAX_CARROSSEL);
    const cacheCar = LS.get("carrosselCache", null);
    const qtdCar = versoesCar.filter(Boolean).length;
    if (cacheCar && cacheCar.id === id && qtdCar > 0
        && JSON.stringify(cacheCar.versoes) === JSON.stringify(versoesCar)
        && Array.isArray(cacheCar.imagens)
        && cacheCar.imagens.length === qtdCar) {
      S.carrossel = cacheCar.imagens;
      await Promise.all(pedidos);
    } else {
      const car = [];
      for (let i = 0; i < versoesCar.length; i++) {
        if (!versoesCar[i]) continue;
        const idx = i;
        pedidos.push(comTimeout(dbGet(`regioes/${id}/imagens/car${idx}`), 4000, null)
          .then(img => { if (img && img.base64) car[idx] = "data:image/jpeg;base64," + img.base64; })
          .catch(() => {}));
      }
      await Promise.all(pedidos);
      S.carrossel = car.filter(Boolean);
      if (qtdCar > 0 && S.carrossel.length === qtdCar
          && S.carrossel.join("").length < 3500000) {
        LS.set("carrosselCache",
          { id, versoes: versoesCar, imagens: S.carrossel });
      }
    }
  } catch (e) { registrarErro("inicio", "ler imagens: " + (e.message || e)); }
  const vista = LS.get("msgVistaTs_" + id, LS.get("msgVistaTs", 0));
  const vistaAdm = LS.get("msgAdmVistaTs_" + id, LS.get("msgAdmVistaTs", 0));
  const novaLider = !!(S.regiao.mensagem && S.regiao.mensagemTs > vista);
  const novaAdm = !!(S.regiao.mensagemAdm && S.regiao.mensagemAdmTs > vistaAdm);
  $("#sino-ponto").hidden = !(novaLider || novaAdm);
  // pop-up de recado novo: vale para a mensagem do líder E a do ADM
  // (na primeira visita, sem carimbo guardado, não estoura pop-up)
  if ((novaLider && vista > 0) || (novaAdm && vistaAdm > 0)) mostrarPopRecado();
}
function assinaturaAdm(nome) { return "ADM • " + ((nome || "").trim() || "administrador"); }
function mostrarPopRecado() {
  const r = S.regiao || {};
  const partes = [];
  if (r.mensagem) partes.push(`<strong>Mensagem do líder</strong><p style="margin-top:4px">${esc(r.mensagem)}</p>`);
  if (r.mensagemAdm) partes.push(`<strong style="display:block;margin-top:${partes.length ? 12 : 0}px">Mensagem do ADM</strong>
    <div class="mini" style="color:var(--cinza)">${esc(assinaturaAdm(r.mensagemAdmNome))}</div>
    <p style="margin-top:4px">${esc(r.mensagemAdm)}</p>`);
  if (!partes.length) return;
  const pop = $("#pop-recado");
  pop.innerHTML = partes.join("") +
    `<button class="btn pequeno" style="margin-top:10px" onclick="fecharPopRecado()">Entendi</button>`;
  pop.hidden = false;
  requestAnimationFrame(() => pop.classList.add("mostrar"));
  const rid = S.perfil && S.perfil.regiaoId;
  if (r.mensagemTs) LS.set("msgVistaTs_" + rid, r.mensagemTs);
  if (r.mensagemAdmTs) LS.set("msgAdmVistaTs_" + rid, r.mensagemAdmTs);
  $("#sino-ponto").hidden = true;
}
function fecharPopRecado() {
  const pop = $("#pop-recado");
  pop.classList.remove("mostrar");
  // espera a animação de saída e tira da tela de vez (sem bloquear toques);
  // se reabrir nesse meio-tempo pelo sininho, não esconde de novo
  setTimeout(() => { if (!pop.classList.contains("mostrar")) pop.hidden = true; }, 460);
}

/* "O que tem de novo": ao entrar depois de atualizar, mensagenzinha
   resumida do que mudou, uma vez por versão. Na primeira visita só
   guarda a versão, sem mostrar nada. */
function mostrarNovidadesSeAtualizou() {
  const vista = LS.get("versaoVista", null);
  if (vista === VERSAO_SITE) return;
  LS.set("versaoVista", VERSAO_SITE);   // marca já: mostra uma vez só
  if (vista === null) return;           // primeira visita: sem aviso
  abrirModal(`
    <h2>O que tem de novo 🎉</h2>
    <p class="sub">Novidades da versão 2.11:</p>
    <ul style="text-align:left;line-height:1.65;margin:0 0 12px;padding-left:20px">
      <li>Tela inicial na <strong>nova ordem</strong>: vídeo da semana, Conheça os projetos, Novidades e a inscrição nas modalidades por último.</li>
      <li>As <strong>Novidades aparecem abertas</strong> na tela inicial — parte verde grande, com todos os itens visíveis, sem precisar clicar para abrir.</li>
    </ul>
    <button class="btn" onclick="fecharModal()">Entendi</button>`);
}

/* Menor de 18: a inscrição conclui normalmente; depois aparece o aviso
   para pegar a ficha de autorização dos pais com o líder da região
   (nome do líder na mensagem quando conhecido). */
function ehMenorIdade(pessoa) {
  const idade = window.PdfInscricoes.idadeValida(pessoa && pessoa.idade);
  return idade !== null && idade < 18;
}
function mostrarAvisoMenor(idade, regiaoNome) {
  if (!(idade < 18)) return false;
  const lider = (S.regiao && regiaoNome === S.perfil.regiaoNome && S.regiao.liderNome)
    ? `o líder da sua região, <strong>${esc(S.regiao.liderNome)}</strong>,`
    : `o líder da sua região${regiaoNome ? " (" + esc(regiaoNome) + ")" : ""}`;
  abrirModal(`
    <h2>Inscrição concluída! ⚠️</h2>
    <p class="sub">Como você tem <strong>${idade} anos</strong> (menor de 18), procure ${lider}
      para pegar a <strong>ficha de autorização dos pais</strong> (ou do responsável).
      Ela precisa ser assinada e entregue para você poder jogar.</p>
    <button class="btn" onclick="fecharModal()">Entendi</button>`);
  return true;
}


/* Aviso PERSISTENTE de torneio antigo (>30 dias), v2.2: cartão na tela
   inicial e na administração (além da tela do torneio), toda vez que o
   líder/organizador abrir o site, até excluir. Sem botão de dispensar:
   nada aqui grava "já vi" — o cartão só some com a exclusão do torneio.
   Fonte local (torneioV2) quando quem está vendo é dono/líder/ADM ou já
   está na administração/torneio; e conferência na central
   (torneios/{uid}, 1 leitura por abertura) para achar torneio criado no
   aplicativo ou em outro aparelho — documento na própria conta prova que
   a pessoa é a organizadora. */
let torneioVelhoCentral = null;      // {uid, dias, atualizadoEm}
let torneioVelhoConferidoUid = "";   // 1 conferência na central por abertura
function ehOrganizadorConhecido() {
  return !!(DEMO || S.ehDono || S.papel
    || S.telaAtual === "admin" || S.telaAtual === "torneio"
    || (S.user && S.regiao && S.regiao.liderUid === S.user.uid));
}
function diasTorneioVelho() {
  const estado = estadoTorneio();
  const diasLocal = estado.criadoEm
    ? Math.floor((Date.now() - estado.criadoEm) / 86400e3) : 0;
  if (diasLocal > 30 && ehOrganizadorConhecido()) return diasLocal;
  const c = torneioVelhoCentral;
  if (c && S.user && c.uid === S.user.uid && c.dias > 30
      && (!torneioTemConteudo(estado)
        || c.atualizadoEm >= (estado.atualizadoEm || 0))) return c.dias;
  return 0;
}
function avisoTorneioVelhoHtml(mostrarAbrir) {
  const dias = diasTorneioVelho();
  if (!dias) return "";
  return `
    <div class="cartao" id="aviso-torneio-velho" role="alert"
         style="border:2px solid #f5b921">
      <h2>⚠️ Torneio antigo (${dias} dias) — exclua para limpar</h2>
      <p class="sub">Este torneio foi criado há mais de 30 dias e continua
        guardado na central. <strong>Este aviso vai continuar aparecendo
        toda vez que você abrir o site até o torneio ser excluído.</strong>
        Quando ele terminar, exclua para não acumular torneio velho na
        sua conta.</p>
      <div class="linha-botoes">
        <button class="btn pequeno perigo"
          data-excluir-torneio-velho>Excluir este torneio</button>
        ${mostrarAbrir ? `<button class="btn pequeno claro"
          data-abrir-torneio-velho>Abrir o torneio</button>` : ""}
      </div>
    </div>`;
}
function ligarAvisoTorneioVelho() {
  tela.querySelectorAll("[data-abrir-torneio-velho]").forEach(b =>
    b.onclick = () => telaTorneio());
  tela.querySelectorAll("[data-excluir-torneio-velho]").forEach(b =>
    b.onclick = () => confirmar("Excluir todo o torneio?",
      "Times, PDFs importados e chaveamentos são apagados deste navegador "
      + "e da central (some também do aplicativo). Ao abrir o torneio de "
      + "novo, os times da sua própria região voltam automaticamente.",
      async () => {
        await excluirTorneio();
        toast("Torneio excluído.");
        if (S.telaAtual === "torneio") telaTorneio({ interno: true });
        else if (S.telaAtual === "admin") telaAdmin();
        else telaInicio();
      }));
}
/* Confere torneios/{uid} na central (1 leitura por abertura, só para
   quem pode ser organizador: dono/líder/ADM ou com torneio neste
   navegador) e, se for antigo, encaixa o cartão na tela atual. Nas
   próximas aberturas confere de novo: o aviso volta até excluir. */
async function conferirTorneioVelhoCentral() {
  if (!S.user || DEMO) return;
  if (torneioVelhoConferidoUid === S.user.uid) return;
  if (diasTorneioVelho() > 0) { torneioVelhoConferidoUid = S.user.uid; return; }
  const estado = estadoTorneio();
  if (!ehOrganizadorConhecido() && !estado.criadoEm
      && !torneioTemConteudo(estado)) return;
  torneioVelhoConferidoUid = S.user.uid;
  try {
    const doc = await dbGet(`torneios/${S.user.uid}`);
    if (!doc) return;
    const atualizadoEm = Number(doc.atualizadoEm) || 0;
    const excluidoEm = LS.get("torneioExcluidoEm", 0);
    if (excluidoEm && atualizadoEm <= excluidoEm) return;
    let criadoEm = Number(doc.criadoEm) || 0;
    if (!criadoEm && doc.estado) {
      try {
        const canonico = typeof doc.estado === "string"
          ? JSON.parse(doc.estado) : doc.estado;
        criadoEm = Number(canonico && canonico.criadoEm) || 0;
      } catch (e) { /* sem data legível: sem aviso */ }
    }
    const dias = criadoEm
      ? Math.floor((Date.now() - criadoEm) / 86400e3) : 0;
    if (dias <= 30) return;
    torneioVelhoCentral = { uid: S.user.uid, dias, atualizadoEm };
    if ((S.telaAtual === "inicio" || S.telaAtual === "admin")
        && !$("#aviso-torneio-velho")) {
      const html = avisoTorneioVelhoHtml(true);
      if (!html) return;
      const caixa = document.createElement("div");
      caixa.innerHTML = html;
      const cartao = caixa.firstElementChild;
      const faixaEl = S.telaAtual === "admin"
        ? tela.querySelector(".faixa") : null;
      if (faixaEl && faixaEl.nextSibling)
        tela.insertBefore(cartao, faixaEl.nextSibling);
      else if (faixaEl) tela.appendChild(cartao);
      else tela.prepend(cartao);
      ligarAvisoTorneioVelho();
    }
  } catch (e) {
    torneioVelhoConferidoUid = "";   // tenta de novo na próxima tela
  }
}

/* Aviso de nova atualização do app: central guarda a versão mais nova
   (config/versaoApp); se for maior que a anunciada aqui, avisa com link. */
function versaoMaior(nova, atual) {
  const a = String(nova || "").split("."), b = String(atual || "").split(".");
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = parseInt(a[i] || "0", 10) || 0, y = parseInt(b[i] || "0", 10) || 0;
    if (x !== y) return x > y;
  }
  return false;
}
async function conferirAtualizacaoApp() {
  try {
    const va = await dbGet("config/versaoApp");
    if (!va || !versaoMaior(va.versao, VERSAO_APP_ATUAL)) return;
    if (S.telaAtual !== "inicio" || $("#aviso-atualizacao")) return;
    const link = va.link || "https://github.com/caioalmeida555-eng/esportes-fju-app/releases/latest";
    const div = document.createElement("div");
    div.className = "cartao"; div.id = "aviso-atualizacao";
    div.innerHTML = `<h2>🔔 Nova atualização do aplicativo</h2>
      <p class="sub">Saiu a versão ${esc(va.versao)} do Esportes FJU para Android.</p>
      <a class="btn" style="display:block;text-align:center;text-decoration:none" href="${esc(link)}">Baixar a atualização</a>`;
    tela.prepend(div);
  } catch (e) { /* sem aviso se a central não responder */ }
}

/* Carrossel automático: troca a cada 3 segundos (v2.0; era 4), infinito (volta ao
   começo). Pausa enquanto a pessoa arrasta e RETOMA depois — inclusive
   quando o navegador cancela o toque ao rolar a página (pointercancel),
   que era o que matava o avanço automático na v1.5/site-1.7: o
   pointerdown parava o relógio e o pointerup nunca chegava. */
let carrosselTimer = null;
function iniciarCarrosselAutomatico(car) {
  if (carrosselTimer) { clearTimeout(carrosselTimer); carrosselTimer = null; }
  const total = car ? car.children.length : 0;
  if (!car || total <= 1) return;
  let idx = 0;
  const passo = () => car.firstElementChild.offsetWidth + 12;
  const agendar = () => {
    if (carrosselTimer) clearTimeout(carrosselTimer);
    carrosselTimer = setTimeout(avancar, 3000);
  };
  const avancar = () => {
    if (S.telaAtual !== "inicio" || !document.body.contains(car)) {
      carrosselTimer = null; return;
    }
    idx = (idx + 1) % total;
    car.scrollTo({ left: idx * passo(), behavior: "smooth" });
    agendar();
  };
  const pausar = () => {
    if (carrosselTimer) { clearTimeout(carrosselTimer); carrosselTimer = null; }
  };
  const retomar = () => {
    segurando = false; // tirou o dedo: volta a contar o tempo normal
    idx = Math.max(0, Math.min(total - 1, Math.round(car.scrollLeft / passo())));
    agendar();
  };
  // v2.6: arrastar com o mouse tambem volta/avanca (toque ja rola
  // nativo); pausa enquanto interage e retoma depois de soltar
  let arrasto = null, segurando = false;
  car.addEventListener("pointerdown", e => {
    segurando = true; pausar(); // tocar e segurar pausa a troca
    if (e.pointerType === "mouse")
      arrasto = { x: e.clientX, left: car.scrollLeft };
  });
  car.addEventListener("pointermove", e => {
    if (!arrasto) return;
    car.classList.add("arrastando");
    car.scrollLeft = arrasto.left - (e.clientX - arrasto.x);
  });
  const fimArrasto = () => {
    if (arrasto) {
      arrasto = null;
      car.classList.remove("arrastando");
      idx = Math.max(0, Math.min(total - 1, Math.round(car.scrollLeft / passo())));
      car.scrollTo({ left: idx * passo(), behavior: "smooth" });
    }
  };
  car.addEventListener("pointerup", fimArrasto);
  car.addEventListener("pointercancel", fimArrasto);
  car.addEventListener("pointerup", retomar);
  car.addEventListener("pointercancel", retomar);
  car.addEventListener("touchend", retomar, { passive: true });
  car.addEventListener("touchcancel", retomar, { passive: true });
  agendar();
}

/* Banner empilhado (v2.0, prévia aprovada): até 10 cartas sobrepostas —
   a da frente grande em pé, a anterior e a próxima aparecendo atrás nas
   laterais como pilha de cartas. Troca a cada 4 segundos, infinito;
   pausa com o toque/arrastar e com o mouse em cima (hover) e retoma
   depois. Pontinhos clicáveis e arrastar para o lado também trocam. */
let bannerTimer = null;
function iniciarBannerEmpilhado(pilha) {
  if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
  if (!pilha) return;
  const cartas = [...pilha.querySelectorAll(".banner-carta")];
  const pontos = [...pilha.querySelectorAll(".banner-pontos button")];
  const total = cartas.length;
  if (total <= 1) return;
  let idx = 0, pausado = false, toqueX = null, segurando = false;
  function desenhar() {
    cartas.forEach((carta, i) => {
      let d = i - idx;
      if (d > total / 2) d -= total;
      if (d < -total / 2) d += total;
      carta.className = "banner-carta" + (d === 0 ? " frente"
        : d === 1 ? " atras-direita" : d === -1 ? " atras-esquerda" : " escondida");
      carta.setAttribute("aria-hidden", d === 0 ? "false" : "true");
    });
    pontos.forEach((pt, i) => pt.classList.toggle("ativo", i === idx));
  }
  function agendar() {
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = pausado ? null : setTimeout(avancar, 4000);
  }
  function avancar() {
    if (S.telaAtual !== "inicio" || !document.body.contains(pilha)) {
      bannerTimer = null; return;
    }
    idx = (idx + 1) % total;
    desenhar(); agendar();
  }
  function irPara(i) { idx = ((i % total) + total) % total; desenhar(); agendar(); }
  const pausar = () => { pausado = true; if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; } };
  const retomar = () => { if (segurando) return; pausado = false; agendar(); };
  // tocar e SEGURAR pausa a troca (para ler); arrastar volta/avanca;
  // ao tirar o dedo, volta a contar o tempo normal e continua
  pilha.addEventListener("pointerdown", e => {
    toqueX = e.clientX; segurando = true; pausar();
    try { pilha.setPointerCapture(e.pointerId); } catch (err) {}
  });
  const soltar = e => {
    if (toqueX !== null && e.clientX !== undefined) {
      const dx = e.clientX - toqueX;
      if (dx <= -40) irPara(idx + 1);
      else if (dx >= 40) irPara(idx - 1);
    }
    toqueX = null; segurando = false; retomar();
  };
  pilha.addEventListener("pointerup", soltar);
  pilha.addEventListener("pointercancel", () => { toqueX = null; segurando = false; retomar(); });
  pilha.addEventListener("mouseenter", pausar);
  pilha.addEventListener("mouseleave", retomar);
  pilha.addEventListener("focusin", pausar);
  pilha.addEventListener("focusout", retomar);
  pontos.forEach((pt, i) => pt.onclick = () => irPara(i));
  desenhar(); agendar();
}

/* Feedback (v2.0): a pessoa escreve na tela inicial e fica salvo na
   central (coleção feedback, só o dono lê). A área do dono mostra os
   últimos 7 dias e apaga os antigos — o reset semanal. Campos exatos
   das regras: uid, nome, regiao, regiaoId, texto (máx. 1000), ts. */
async function enviarFeedback(textoBruto, botao) {
  const texto = (textoBruto || "").trim().slice(0, 1000);
  if (texto.length < 3) { toast("Escreva seu feedback primeiro."); return false; }
  if (!S.user || !S.perfil) { toast("Entre com sua conta para enviar o feedback."); return false; }
  if (botao) { botao.disabled = true; botao.textContent = "Enviando…"; }
  try {
    const ts = Date.now();
    await dbSet(`feedback/${S.user.uid}_${ts}`, {
      uid: S.user.uid,
      nome: (S.perfil.nomeCompleto || "").slice(0, 120),
      regiao: (S.perfil.regiaoNome || "").slice(0, 80),
      regiaoId: (S.perfil.regiaoId || "").slice(0, 80),
      texto, ts, expireAt: expiraEm(7),
    });
    toast("Feedback enviado! Obrigado por ajudar o projeto. 🙏");
    return true;
  } catch (e) {
    registrarErro("inicio", "enviar feedback: " + (e.code || "") + " " + (e.message || e));
    toast("Não consegui enviar agora. Confira a internet e tente de novo.");
    return false;
  } finally {
    if (botao) { botao.disabled = false; botao.textContent = "Enviar feedback"; }
  }
}

/* ---------------- tela inicial ---------------- */
function telaInicio() {
  S.telaAtual = "inicio"; mostrarTopo(true);
  const r = S.regiao || {};
  const banners = (S.banners && S.banners.length) ? S.banners
    : (S.banner ? [S.banner] : []);
  const bannerHtml = banners.length > 1
    ? `<div class="banner-pilha" id="banner-pilha" aria-label="Banners do evento">
         <div class="banner-cartas">${banners.map((src, i) =>
           `<div class="banner-carta${i === 0 ? " frente" : ""}"><img src="${src}" alt="Banner do evento ${i + 1}" draggable="false"></div>`).join("")}</div>
         <div class="banner-pontos">${banners.map((_, i) =>
           `<button type="button" class="${i === 0 ? "ativo" : ""}" aria-label="Ver banner ${i + 1}"></button>`).join("")}</div>
       </div>`
    : banners.length === 1
    ? `<div class="banner"><img src="${banners[0]}" alt="Banner do evento"></div>`
    : `<div class="banner"><div class="banner-vazio"><img src="icons/logo.png?v=2" alt="">
         <strong>CAMPEONATO<br>FJU</strong><span>O banner do evento aparece aqui</span></div></div>`;
  const msgHtml = r.mensagem ? `
    <div class="cartao msg-lider">
      <div class="avatar">${r.liderFoto ? `<img src="data:image/jpeg;base64,${r.liderFoto}" alt="">` : "L"}</div>
      <div><h2>Mensagem do líder</h2><div class="hora">${esc(horaMensagem(r.mensagemTs))}</div>
      <p class="texto">${esc(r.mensagem)}</p></div>
    </div>` : "";
  // cartão do ADM SEMPRE visível, igual ao aplicativo: mesmo sem
  // recado, mostra o círculo "A" e "Nenhum recado do ADM por enquanto."
  const subAdm = r.mensagemAdm
    ? assinaturaAdm(r.mensagemAdmNome) +
      (horaMensagem(r.mensagemAdmTs) ? "  •  " + horaMensagem(r.mensagemAdmTs) : "")
    : "";
  const msgAdmHtml = `
    <div class="cartao msg-lider msg-adm">
      <div class="msg-adm-topo">
        <div class="avatar">${esc(r.mensagemAdm
          ? ((r.mensagemAdmNome || "A").trim()[0] || "A").toUpperCase() : "A")}</div>
        <div><h2>Mensagem do ADM</h2>
        ${subAdm ? `<div class="assinatura">${esc(subAdm)}</div>` : ""}</div>
      </div>
      <p class="texto">${esc(r.mensagemAdm || "Nenhum recado do ADM por enquanto.")}</p>
    </div>`;
  const carHtml = S.carrossel.length ? `
    <div class="carrossel" id="carrossel">${S.carrossel.map(src => `<figure><img src="${src}" alt="Foto do evento" loading="lazy"></figure>`).join("")}</div>
    <div class="pontinhos" id="pontinhos">${S.carrossel.map((_, i) => `<span class="${i === 0 ? "ativo" : ""}"></span>`).join("")}</div>`
    : `<div class="carrossel-vazio">As fotos dos eventos aparecem aqui.</div>`;
  const idVideo = idVideoYouTube(r.linkVideo);
  const videoHtml = idVideo ? `
    <h2 class="secao-titulo">Vídeo da semana</h2>
    <div class="video-semana">
      <iframe src="https://www.youtube-nocookie.com/embed/${idVideo}?rel=0"
        title="Vídeo da semana" loading="lazy" allowfullscreen
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerpolicy="strict-origin-when-cross-origin"></iframe>
    </div>` : "";
  const linkGrupo = normalizarLinkGrupoWhatsApp(r.linkWhatsApp);
  const grupoHtml = linkGrupo ? `
    <div style="padding:4px 16px 0">
      <a class="btn" href="${esc(linkGrupo)}" target="_blank" rel="noopener noreferrer"
         style="text-decoration:none">Entrar no grupo do WhatsApp</a>
    </div>` : "";
  tela.innerHTML = `
    ${avisoTorneioVelhoHtml(true)}
    ${bannerHtml}
    ${msgHtml}
    ${msgAdmHtml}
    ${grupoHtml}
    <h2 class="secao-titulo">Carrossel de imagens</h2>
    ${carHtml}
    ${videoHtml}
    <!-- v2.11 ordem aprovada: projetos logo abaixo do vídeo,
         Novidades expandidas logo abaixo dos projetos e a
         inscrição nas modalidades por último -->
    <div id="v211-projetos"></div>
    <div id="v211-novidades"></div>
    <h2 class="secao-titulo">Modalidades</h2>
    <p class="secao-sub">Toque numa modalidade para se inscrever</p>
    <div class="grade-modalidades">
      ${window.MODALIDADES.map(m => `
        <button class="modalidade" data-modalidade="${esc(m.nome)}">
          <span class="circulo-icone">${m.svg}</span>
          <strong>${esc(m.nome)}</strong>
          <span>${ehModalidadeIndividual(m.nome)
            ? "individual • " + vagasDe(m.nome) + " vagas"
            : vagasDe(m.nome) + " no time"}</span>
        </button>`).join("")}
    </div>
    <div class="cartao" style="margin-top:16px">
      <h2>Já tem o código de um time?</h2>
      <p class="sub">Digite o código que o capitão compartilhou para entrar no time dele.</p>
      <input class="campo" id="ini-codigo" placeholder="Ex.: ABC234" style="text-transform:uppercase" maxlength="6">
      <button class="btn claro" id="ini-entrar-time">Entrar no time</button>
    </div>
    <div class="cartao">
      <h2>💬 Feedback</h2>
      <p class="sub">O que você achou do projeto? Conte aqui — sua opinião ajuda a melhorar o Esportes FJU.</p>
      <textarea class="campo" id="ini-feedback" rows="3" maxlength="1000"
        placeholder="Escreva seu feedback…"></textarea>
      <button class="btn claro" id="ini-feedback-enviar">Enviar feedback</button>
    </div>`;
  tela.querySelectorAll("[data-modalidade]").forEach(b => b.onclick = () => telaEscolhaGenero(b.dataset.modalidade));
  $("#ini-entrar-time").onclick = () => {
    const cod = $("#ini-codigo").value.trim().toUpperCase();
    if (cod.length < 4) { toast("Digite o código do time."); return; }
    telaJogador(cod);
  };
  $("#ini-feedback-enviar").onclick = async ev => {
    if (await enviarFeedback($("#ini-feedback").value, ev.target))
      $("#ini-feedback").value = "";
  };
  iniciarBannerEmpilhado($("#banner-pilha"));
  const car = $("#carrossel");
  if (car) {
    car.onscroll = () => {
      const i = Math.round(car.scrollLeft / (car.firstElementChild.offsetWidth + 12));
      $("#pontinhos").querySelectorAll("span").forEach((p, j) => p.classList.toggle("ativo", j === i));
    };
    iniciarCarrosselAutomatico(car);
  }
  ligarAvisoTorneioVelho();
  conferirTorneioVelhoCentral();
  conferirAtualizacaoApp();
  if (window.V27) V27.montarHome();   // v2.7: hub Novidades + seções
  window.scrollTo(0, 0);
}

/* ---------------- inscrições ---------------- */
function faixa(titulo, sub, selo) {
  return `<div class="faixa"><button type="button" class="seta-voltar" aria-label="Voltar" title="Voltar" onclick="voltarSite()">←</button><div class="cresce"><h2>${esc(titulo)}</h2><p>${esc(sub)}</p></div>${selo ? `<span class="selo">${esc(selo)}</span>` : ""}</div>`;
}

/* v1.9: tocar na modalidade abre primeiro Masculino/Feminino; depois o
   fluxo segue naquele gênero (equipe: capitão+link; individual: direto). */
function telaEscolhaGenero(modalidade) {
  if (!modalidade) { telaInicio(); return; }
  S.modalidadeAtual = modalidade;
  S.telaAtual = "escolhaGenero"; mostrarTopo(true);
  const individual = ehModalidadeIndividual(modalidade);
  tela.innerHTML = `
    ${faixa(modalidade, individual
      ? "Modalidade individual: inscrição direta, sem capitão nem time"
      : "Modalidade de equipe: o capitão cria o time e convida os jogadores")}
    <div class="cartao">
      <h2>Masculino ou Feminino?</h2>
      <p class="sub">Escolha para fazer a inscrição de ${esc(modalidade)}.</p>
      <div class="grade-genero">
        <button class="btn-genero" data-genero="masculino">
          <strong>Masculino</strong><span>${individual ? "inscrição individual" : "times masculinos"}</span>
        </button>
        <button class="btn-genero" data-genero="feminino">
          <strong>Feminino</strong><span>${individual ? "inscrição individual" : "times femininos"}</span>
        </button>
      </div>
      <button class="btn branco" id="gen-voltar">Voltar</button>
    </div>`;
  tela.querySelectorAll("[data-genero]").forEach(b => b.onclick = () => {
    S.generoAtual = b.dataset.genero;
    if (individual) telaIndividual(modalidade, S.generoAtual);
    else telaCapitao(modalidade, S.generoAtual);
  });
  $("#gen-voltar").onclick = () => voltarSite() || telaInicio();
  window.scrollTo(0, 0);
}
/* Times já criados da modalidade naquele gênero (resumo público), para a
   pessoa ver e entrar num time existente em vez de criar outro. */
async function carregarTimesDoGenero(modalidade, genero) {
  const caixa = $("#cap-times-genero");
  if (!caixa) return;
  try {
    const publicos = await dbList(`regioes/${S.perfil.regiaoId}/timesPublicos`);
    const doGenero = publicos
      .filter(t => t.modalidade === modalidade && generoDe(t) === genero)
      .sort((a, b) => String(a.nomeTime || "").localeCompare(String(b.nomeTime || ""), "pt-BR"));
    if (!document.body.contains(caixa)) return;
    caixa.innerHTML = `
      <div class="cartao">
        <h2>Times ${rotuloGenero(genero).toLowerCase()}s de ${esc(modalidade)}</h2>
        <p class="sub">Na sua região (${esc(S.perfil.regiaoNome)}). Toque em Entrar para se inscrever num time que já existe.</p>
        ${doGenero.length ? doGenero.map(t => {
          const vagas = t.vagas || vagasDe(modalidade);
          const lotado = (t.membros || 1) >= vagas;
          const meu = S.user && t.criadoPorUid === S.user.uid;
          return `<div class="linha-item">
            <div class="cresce"><strong>${esc(t.nomeTime)}</strong>
              <div class="mini">Capitão: ${esc(t.capitaoNome || "")} • ${t.membros || 1} de ${vagas} vagas${meu ? " • você é o capitão" : ""}</div></div>
            ${meu ? `<button class="btn pequeno" data-gerenciar-time="${esc(t._id)}">Gerenciar meu time</button>`
              : `<button class="btn pequeno ${lotado ? "claro" : ""}" data-entrar-time="${esc(t._id)}" ${lotado ? "disabled" : ""}>${lotado ? "Lotado" : "Entrar"}</button>`}
          </div>`;
        }).join("") : `<p class="sub">Nenhum time ${rotuloGenero(genero).toLowerCase()} de ${esc(modalidade)} ainda nesta região. Crie o primeiro acima!</p>`}
      </div>`;
    caixa.querySelectorAll("[data-entrar-time]").forEach(b =>
      b.onclick = () => telaJogador(b.dataset.entrarTime));
    caixa.querySelectorAll("[data-gerenciar-time]").forEach(b =>
      b.onclick = () => telaGerenciarTime(b.dataset.gerenciarTime));
  } catch (e) { caixa.innerHTML = ""; }
}
/* Modalidade individual: inscrição direta (nome, idade, WhatsApp), sem
   time, capitão nem link. Documento em regioes/{id}/times com
   individual:true e sem resumo público. */
function telaIndividual(modalidade, genero) {
  genero = genero === "feminino" ? "feminino" : "masculino";
  S.modalidadeAtual = modalidade; S.generoAtual = genero;
  S.telaAtual = "inscIndividual"; mostrarTopo(true);
  tela.innerHTML = `
    ${faixa(modalidade + " — " + rotuloGenero(genero), "Inscrição individual, sem capitão nem time")}
    <div class="cartao">
      <p class="sub">É só você: preencha seus dados e confirme. Não precisa criar time nem compartilhar link.</p>
      <label class="rotulo" for="ind-nome">Seu nome</label>
      <input class="campo" id="ind-nome" placeholder="Seu nome completo" value="${esc(S.perfil.nomeCompleto || "")}">
      <label class="rotulo" for="ind-idade">Sua idade</label>
      <input class="campo" id="ind-idade" type="number" min="5" max="99" step="1" required placeholder="Ex.: 19" inputmode="numeric" autocomplete="off">
      <label class="rotulo">Cidade/região</label>
      <div id="ind-cidade"></div>
      <label class="rotulo" for="ind-whats">WhatsApp válido</label>
      <input class="campo" id="ind-whats" placeholder="(83) 9 9999-9999" inputmode="tel" autocomplete="tel">
      <p class="erro-txt" id="ind-erro" hidden></p>
      <button class="btn" id="ind-confirmar">Confirmar minha inscrição</button>
      <button class="btn branco" id="ind-voltar">Voltar</button>
    </div>`;
  const seletor = seletorCidade(S.perfil.regiaoNome);
  $("#ind-cidade").appendChild(seletor.el);
  $("#ind-voltar").onclick = () => voltarSite() || telaInicio();
  $("#ind-confirmar").onclick = async ev => {
    const nome = $("#ind-nome").value.trim(), whats = $("#ind-whats").value.trim();
    const idade = window.PdfInscricoes.idadeValida($("#ind-idade").value);
    const erro = $("#ind-erro");
    const falhar = msg => { erro.hidden = false; erro.textContent = msg; };
    if (nome.length < 2) return falhar("Escreva seu nome.");
    if (idade === null) return falhar("Coloque sua idade (de 5 a 99 anos).");
    if (!seletor.valor) return falhar("Escolha a cidade/região.");
    if (!whatsappValido(whats)) return falhar("WhatsApp inválido. Confira o DDD e o número.");
    if (!travarEnvio(ev.target, "Confirmando na central…")) return;
    const regiaoId = idRegiao(seletor.valor), agora = Date.now();
    const limite = (regiaoId === S.perfil.regiaoId) ? vagasDe(modalidade)
      : ((window.MODALIDADES.find(m => m.nome === modalidade) || {}).vagas || 20);
    try {
      const idInsc = idInscricaoIndividual(modalidade, genero, S.user.uid);
      const pathInsc = `regioes/${regiaoId}/times/${idInsc}`;
      if (await dbGet(pathInsc).catch(() => null)) {
        destravarEnvio(ev.target, "Confirmar minha inscrição");
        return falhar("Você já está inscrito em " + modalidade
          + " (" + rotuloGenero(genero).toLowerCase() + ") nesta região.");
      }
      const total = await contadorAtual(regiaoId, modalidade, genero);
      if (total !== null && total >= limite) {
        destravarEnvio(ev.target, "Confirmar minha inscrição");
        return falhar("As vagas de " + modalidade + " ("
          + rotuloGenero(genero).toLowerCase() + ") acabaram: "
          + total + " de " + limite + ". Fale com o líder ou entre na lista de espera nas Novidades.");
      }
      const ops = [
        { tipo: "set", path: pathInsc, dados: {
            modalidade, genero, individual: true, nomeTime: nome,
            capitao: { nome, idade, whats: whatsappFormatado(whats) },
            jogadores: [], criadoPorUid: S.user.uid,
            criadoEm: agora, atualizadoEm: agora } },
        opContador(regiaoId, modalidade, genero, 1, limite),
      ];
      try {
        await dbBatch(ops);
      } catch (e) {
        if (e && e.code === "permission-denied") throw e;   /* lotou na central */
        enfileirarInscricao({ id: idInsc, tipo: "individual",
          rotulo: modalidade + " (" + rotuloGenero(genero).toLowerCase() + ")",
          ops, conferirPath: pathInsc });
        telaInscricaoAguardando(modalidade + " — " + rotuloGenero(genero));
        return;
      }
      telaInscricaoConfirmada(modalidade, genero, nome, seletor.valor);
      mostrarAvisoMenor(idade, seletor.valor);
    } catch (e) {
      registrarErro("inscIndividual", "inscrição individual: " + (e.code || "") + " " + (e.message || e));
      destravarEnvio(ev.target, "Confirmar minha inscrição");
      falhar(e && e.code === "permission-denied"
        ? "As vagas de " + modalidade + " (" + rotuloGenero(genero).toLowerCase()
          + ") acabaram ou a inscrição foi recusada pela central."
        : "Não consegui confirmar na central. Confira a internet e tente de novo.");
    }
  };
  window.scrollTo(0, 0);
}
function telaInscricaoConfirmada(modalidade, genero, nome, regiaoNome) {
  S.modalidadeAtual = modalidade; S.generoAtual = genero;
  voltandoSite = true;
  try { S.telaAtual = "inscConfirmada"; } finally { voltandoSite = false; }
  pilhaSite.length = 0;
  mostrarTopo(true);
  tela.innerHTML = `
    ${faixa("Inscrição confirmada! 🎉", modalidade + " — " + rotuloGenero(genero))}
    <div class="cartao">
      <p class="sub"><strong>${esc(nome)}</strong>, sua inscrição individual em
        <strong>${esc(modalidade)} (${rotuloGenero(genero).toLowerCase()})</strong>
        ${regiaoNome ? "em " + esc(regiaoNome) + " " : ""}foi registrada na central.</p>
      <p class="sub">Não precisa de capitão, time nem link. É só aguardar as orientações do líder da região.</p>
      <button class="btn" id="conf-inicio">Voltar ao início</button>
    </div>`;
  $("#conf-inicio").onclick = telaInicio;
  window.scrollTo(0, 0);
}
function telaCapitao(modalidade, genero) {
  genero = genero === "feminino" ? "feminino" : "masculino";
  S.modalidadeAtual = modalidade; S.generoAtual = genero;
  S.telaAtual = "inscCapitao"; mostrarTopo(true);
  const vagas = vagasDe(modalidade);
  tela.innerHTML = `
    ${faixa("Capitão de " + modalidade + " — " + rotuloGenero(genero), "Crie seu time e convide os jogadores")}
    <div class="cartao">
      <p class="sub">Time <strong>${rotuloGenero(genero).toLowerCase()}</strong> com até <strong>${vagas} jogadores</strong>, contando os reservas.</p>
      <label class="rotulo" for="cap-time">Nome do time</label>
      <input class="campo" id="cap-time" placeholder="Ex.: Guerreiros da Fé" maxlength="80">
      <label class="rotulo" for="cap-nome">Seu nome (capitão)</label>
      <input class="campo" id="cap-nome" placeholder="Seu nome completo" value="${esc(S.perfil.nomeCompleto || "")}">
      <label class="rotulo" for="cap-idade">Sua idade</label>
      <input class="campo" id="cap-idade" type="number" min="5" max="99" step="1" required placeholder="Ex.: 19" inputmode="numeric" autocomplete="off">
      <label class="rotulo">Cidade/região</label>
      <div id="cap-cidade"></div>
      <label class="rotulo" for="cap-whats">WhatsApp válido</label>
      <input class="campo" id="cap-whats" placeholder="(83) 9 9999-9999" inputmode="tel" autocomplete="tel">
      <p class="erro-txt" id="cap-erro" hidden></p>
      <button class="btn" id="cap-criar">Criar time e me inscrever</button>
      <button class="btn branco" id="cap-voltar">Voltar</button>
    </div>
    <div id="cap-times-genero"><div class="carregando">Procurando times ${rotuloGenero(genero).toLowerCase()}s de ${esc(modalidade)}…</div></div>`;
  const seletor = seletorCidade(S.perfil.regiaoNome);
  $("#cap-cidade").appendChild(seletor.el);
  $("#cap-voltar").onclick = () => voltarSite() || telaInicio();
  carregarTimesDoGenero(modalidade, genero);
  $("#cap-criar").onclick = async ev => {
    const nomeTime = $("#cap-time").value.trim(), nome = $("#cap-nome").value.trim(), whats = $("#cap-whats").value.trim();
    const idade = window.PdfInscricoes.idadeValida($("#cap-idade").value);
    const erro = $("#cap-erro");
    const falhar = msg => { erro.hidden = false; erro.textContent = msg; };
    if (nomeTime.length < 2) return falhar("Escreva o nome do time.");
    if (nome.length < 2) return falhar("Escreva seu nome.");
    if (idade === null) return falhar("Coloque sua idade (de 5 a 99 anos).");
    if (!seletor.valor) return falhar("Escolha a cidade/região.");
    if (!whatsappValido(whats)) return falhar("WhatsApp inválido. Confira o DDD e o número.");
    if (!travarEnvio(ev.target, "Criando na central…")) return;
    const regiaoId = idRegiao(seletor.valor), codigo = gerarCodigo(6), agora = Date.now();
    const pathMarcador = pathMarcadorCapitao(regiaoId, modalidade, genero, S.user.uid);
    if (await dbGet(pathMarcador).catch(() => null)) {
      destravarEnvio(ev.target, "Criar time e me inscrever");
      return falhar("Você já é capitão de um time de " + modalidade + " ("
        + rotuloGenero(genero).toLowerCase() + ") nesta região. "
        + "Gerencie ou exclua aquele time para criar outro.");
    }
    const ops = [
      { tipo: "set", path: pathMarcador, dados: { uid: S.user.uid, modalidadeId: slug(modalidade), genero, codigo, criadoEm: agora } },
      opContador(regiaoId, modalidade, genero, 1, vagas),
      { tipo: "set", path: `regioes/${regiaoId}/times/${codigo}`, dados: {
          modalidade, genero, nomeTime, regiaoNome: seletor.valor,
          capitao: { nome, idade, igreja: "", whats: whatsappFormatado(whats) },
          jogadores: [], vagas, criadoPorUid: S.user.uid, criadoEm: agora, atualizadoEm: agora } },
      { tipo: "set", path: `regioes/${regiaoId}/timesPublicos/${codigo}`, dados: {
          modalidade, genero, nomeTime, capitaoNome: nome, membros: 1, vagas, criadoPorUid: S.user.uid, atualizadoEm: agora } },
    ];
    try {
      await dbBatch(ops);
      telaConvite(codigo, nomeTime, modalidade, regiaoId, seletor.valor, genero);
      mostrarAvisoMenor(idade, seletor.valor);
    } catch (e) {
      if (!(e && e.code === "permission-denied")) {
        enfileirarInscricao({ id: "time_" + codigo, tipo: "capitao",
          rotulo: "time " + nomeTime + " (código " + codigo + ")",
          ops, conferirPath: `regioes/${regiaoId}/times/${codigo}` });
        telaInscricaoAguardando("Time " + nomeTime + " • código " + codigo);
        return;
      }
      registrarErro("inscCapitao", "criar time: " + (e.code || "") + " " + (e.message || e));
      destravarEnvio(ev.target, "Criar time e me inscrever");
      falhar("Não consegui criar o time na central. Você já pode ser capitão "
        + "de um time desta modalidade/gênero, ou confira a internet e tente de novo.");
    }
  };
  window.scrollTo(0, 0);
}
function linkConvite(codigo, regiaoId) {
  return `${location.origin}${location.pathname}?time=${codigo}&regiao=${encodeURIComponent(regiaoId)}`;
}
function telaConvite(codigo, nomeTime, modalidade, regiaoId, regiaoNome, genero) {
  genero = genero === "feminino" ? "feminino" : "masculino";
  S.generoAtual = genero;
  S.conviteAtual = [codigo, nomeTime, modalidade, regiaoId, regiaoNome, genero];
  S.telaAtual = "convite"; mostrarTopo(true);
  const link = linkConvite(codigo, regiaoId);
  tela.innerHTML = `
    ${faixa("Time criado!", nomeTime + " • " + modalidade + " — " + rotuloGenero(genero))}
    <div class="cartao">
      <p class="sub">Compartilhe o link ou o código com os jogadores do seu time. Cada um faz a própria inscrição.</p>
      <div class="codigo-time">${esc(codigo)}</div>
      <input class="campo" id="conv-link" readonly value="${esc(link)}">
      <button class="btn" id="conv-compartilhar">Compartilhar convite</button>
      <button class="btn claro" id="conv-copiar">Copiar link</button>
      <button class="btn branco" id="conv-gerenciar">Gerenciar meu time</button>
      <p class="sub">Errou ou o time desistiu? Em Gerenciar meu time dá para remover um jogador ou excluir o time inteiro.</p>
      <button class="btn branco" id="conv-inicio">Voltar ao início</button>
    </div>`;
  $("#conv-compartilhar").onclick = async () => {
    const texto = `Entre no meu time ${nomeTime} (${modalidade} ${rotuloGenero(genero).toLowerCase()}) no Esportes FJU! Código: ${codigo}`;
    if (navigator.share) { try { await navigator.share({ title: "Esportes FJU", text: texto, url: link }); } catch (e) {} }
    else { await navigator.clipboard.writeText(texto + "\n" + link); toast("Convite copiado!"); }
  };
  $("#conv-copiar").onclick = async () => { await navigator.clipboard.writeText(link); toast("Link copiado!"); };
  $("#conv-gerenciar").onclick = () => telaGerenciarTime(codigo);
  $("#conv-inicio").onclick = telaInicio;
}
async function telaJogador(codigo) {
  S.codigoJogadorAtual = codigo;
  S.telaAtual = "inscJogador"; mostrarTopo(true);
  tela.innerHTML = `<div class="carregando">Procurando o time ${esc(codigo)}…</div>`;
  const regiaoId = S.perfil.regiaoId;
  let pub = null;
  try { pub = await dbGet(`regioes/${regiaoId}/timesPublicos/${codigo}`); } catch (e) {}
  if (S.telaAtual !== "inscJogador") return; // saiu pelo logo/voltar enquanto carregava
  if (!pub) {
    tela.innerHTML = `${faixa("Time não encontrado", "Confira o código e a cidade")}
      <div class="cartao"><p class="sub">Não achei um time com o código <strong>${esc(codigo)}</strong> em ${esc(S.perfil.regiaoNome)}. O código precisa ser da mesma cidade do time.</p>
      <button class="btn" onclick="telaInicio()">Voltar ao início</button></div>`;
    return;
  }
  const vagas = pub.vagas || vagasDe(pub.modalidade);
  const lotado = (pub.membros || 1) >= vagas;
  S.modalidadeAtual = pub.modalidade; S.generoAtual = generoDe(pub);
  tela.innerHTML = `
    ${faixa(pub.nomeTime, pub.modalidade + " — " + rotuloGenero(generoDe(pub)) + " • capitão " + (pub.capitaoNome || ""))}
    <div class="cartao">
      <p class="sub"><strong>${pub.membros || 1} de ${vagas}</strong> vagas preenchidas, contando os reservas.</p>
      ${lotado ? `<p class="erro-txt">Este time já lotou.</p>` : `
      <label class="rotulo" for="jog-nome">Seu nome</label>
      <input class="campo" id="jog-nome" placeholder="Seu nome completo" value="${esc(S.perfil.nomeCompleto || "")}">
      <label class="rotulo" for="jog-idade">Sua idade</label>
      <input class="campo" id="jog-idade" type="number" min="5" max="99" step="1" required placeholder="Ex.: 19" inputmode="numeric" autocomplete="off">
      <label class="rotulo">Cidade/região</label>
      <div id="jog-cidade"></div>
      <label class="rotulo" for="jog-whats">WhatsApp válido</label>
      <input class="campo" id="jog-whats" placeholder="(83) 9 9999-9999" inputmode="tel" autocomplete="tel">
      <p class="erro-txt" id="jog-erro" hidden></p>
      <button class="btn" id="jog-confirmar">Confirmar minha inscrição</button>`}
      <button class="btn branco" id="jog-voltar">Voltar</button>
    </div>`;
  $("#jog-voltar").onclick = telaInicio;
  if (lotado) return;
  const seletor = seletorCidade(S.perfil.regiaoNome);
  $("#jog-cidade").appendChild(seletor.el);
  $("#jog-confirmar").onclick = async ev => {
    const nome = $("#jog-nome").value.trim(), whats = $("#jog-whats").value.trim();
    const idade = window.PdfInscricoes.idadeValida($("#jog-idade").value);
    const erro = $("#jog-erro");
    const falhar = msg => { erro.hidden = false; erro.textContent = msg; };
    if (nome.length < 2) return falhar("Escreva seu nome.");
    if (idade === null) return falhar("Coloque sua idade (de 5 a 99 anos).");
    if (!whatsappValido(whats)) return falhar("WhatsApp inválido. Confira o DDD e o número.");
    if (!seletor.valor) return falhar("Escolha a cidade/região.");
    if (!travarEnvio(ev.target, "Confirmando na central…")) return;
    const agora = Date.now();
    const ops = [
      { tipo: "arrayUnion", path: `regioes/${regiaoId}/times/${codigo}`, campo: "jogadores",
        valor: { nome, idade, igreja: "", whats: whatsappFormatado(whats), regiao: seletor.valor || S.perfil.regiaoNome, criadoEm: agora },
        dados: { atualizadoEm: agora } },
      { tipo: "increment", path: `regioes/${regiaoId}/timesPublicos/${codigo}`, campo: "membros", valor: 1, dados: { atualizadoEm: agora } },
      opContador(regiaoId, pub.modalidade, generoDe(pub), 1, vagas),
    ];
    try {
      await dbBatch(ops);
      toast(`Inscrição confirmada no time ${pub.nomeTime}!`);
      telaInicio();
      mostrarAvisoMenor(idade, S.perfil.regiaoNome);
    } catch (e) {
      if (!(e && e.code === "permission-denied")) {
        enfileirarInscricao({ id: "jog_" + codigo + "_" + whatsappDigitos(whats),
          tipo: "jogador", rotulo: "time " + pub.nomeTime, ops,
          conferirPath: "" });
        telaInscricaoAguardando("Time " + pub.nomeTime);
        return;
      }
      registrarErro("inscJogador", "entrar no time: " + (e.code || "") + " " + (e.message || e));
      destravarEnvio(ev.target, "Confirmar minha inscrição");
      falhar("Não consegui confirmar na central. O time pode ter lotado; confira e tente de novo.");
    }
  };
  window.scrollTo(0, 0);
}

/* ---------------- excluir time / remover jogador (v2.10) ---------------- */
/* Quem pode: líder/ADM/dono (administração) ou o capitão que criou o
   time. Sempre confirma antes; apaga inscrição completa + resumo
   público em lote atômico. Inscrição individual apaga só o documento. */
function excluirTimeSite(time, depois) {
  const individual = ehInscricaoIndividual(time);
  const nome = individual ? (time.capitao && time.capitao.nome) : time.nomeTime;
  confirmar(individual ? "Remover esta inscrição?" : "Excluir o time " + nome + "?",
    individual
      ? "A inscrição de " + nome + " em " + time.modalidade
        + " será apagada para todo mundo. Não tem como desfazer."
      : "O time inteiro será apagado, com o capitão e todos os jogadores, "
        + "para todo mundo. Use quando o time foi criado duplicado ou "
        + "desistiu. Não tem como desfazer.",
    async () => {
      try {
        const ops = [{ tipo: "delete",
          path: `regioes/${S.perfil.regiaoId}/times/${time._id}` }];
        const pessoas = individual ? 1 : 1 + (time.jogadores || []).length;
        if (!individual) {
          ops.push({ tipo: "delete",
            path: `regioes/${S.perfil.regiaoId}/timesPublicos/${time._id}` });
          if (time.criadoPorUid) ops.push({ tipo: "delete",
            path: pathMarcadorCapitao(S.perfil.regiaoId, time.modalidade,
              generoDe(time), time.criadoPorUid) });
        }
        /* libera as vagas no contador, se ele já existir */
        const total = await contadorAtual(S.perfil.regiaoId,
          time.modalidade, generoDe(time));
        if (total !== null && total > 0)
          ops.push(opContador(S.perfil.regiaoId, time.modalidade,
            generoDe(time), -Math.min(pessoas, total), vagasDe(time.modalidade)));
        await dbBatch(ops);
        toast(individual ? "Inscrição removida." : "Time " + nome + " excluído.");
        if (depois) depois();
      } catch (e) {
        registrarErro("excluirTime", "excluir time: " + (e.code || "") + " " + (e.message || e));
        toast("Não consegui excluir na central. Confira a internet e tente de novo.");
      }
    });
}
function removerJogadorSite(time, indice, depois) {
  const jogador = (time.jogadores || [])[indice];
  if (!jogador) { toast("Jogador não encontrado. Atualize a lista e tente de novo."); return; }
  confirmar("Remover " + jogador.nome + " do time?",
    jogador.nome + " sai do time " + time.nomeTime
      + " e a vaga abre para outra pessoa entrar. Não tem como desfazer.",
    async () => {
      try {
        const agora = Date.now();
        const ops = [
          { tipo: "update", path: `regioes/${S.perfil.regiaoId}/times/${time._id}`,
            dados: { jogadores: time.jogadores.filter((_, i) => i !== indice),
                     atualizadoEm: agora } },
          { tipo: "increment", path: `regioes/${S.perfil.regiaoId}/timesPublicos/${time._id}`,
            campo: "membros", valor: -1, dados: { atualizadoEm: agora } },
        ];
        const total = await contadorAtual(S.perfil.regiaoId,
          time.modalidade, generoDe(time));
        if (total !== null && total > 0)
          ops.push(opContador(S.perfil.regiaoId, time.modalidade,
            generoDe(time), -1, vagasDe(time.modalidade)));
        await dbBatch(ops);
        toast(jogador.nome + " removido do time.");
        if (depois) depois();
      } catch (e) {
        registrarErro("removerJogador", "remover jogador: " + (e.code || "") + " " + (e.message || e));
        toast("Não consegui remover na central. Confira a internet e tente de novo.");
      }
    });
}
/* Tela do capitão: jogadores do próprio time, remover e excluir. */
async function telaGerenciarTime(codigo) {
  S.telaAtual = "gerenciarTime"; mostrarTopo(true);
  tela.innerHTML = `<div class="carregando">Buscando o seu time…</div>`;
  let time = null;
  try { time = await dbGet(`regioes/${S.perfil.regiaoId}/times/${codigo}`); }
  catch (e) { registrarErro("gerenciarTime", "buscar time: " + (e.message || e)); }
  if (S.telaAtual !== "gerenciarTime") return;
  if (!time) {
    tela.innerHTML = `${faixa("Time não encontrado", "Confira o código e a cidade")}
      <div class="cartao"><p class="sub">Não achei esse time na sua região. Ele pode já ter sido excluído.</p>
      <button class="btn" onclick="telaInicio()">Voltar ao início</button></div>`;
    return;
  }
  time._id = codigo;
  const jogadores = time.jogadores || [];
  tela.innerHTML = `
    ${faixa("Gerenciar meu time", time.nomeTime + " • " + time.modalidade
      + " — " + rotuloGenero(generoDe(time)))}
    <div class="cartao">
      <h2>${esc(time.nomeTime)}</h2>
      <p class="sub">Capitão: ${esc(time.capitao && time.capitao.nome)} • código ${esc(codigo)}
        • ${1 + jogadores.length} de ${time.vagas || vagasDe(time.modalidade)} vagas</p>
      ${jogadores.length ? `<p class="sub"><strong>Jogadores que já entraram</strong></p>`
        + jogadores.map((j, i) => `
        <div class="linha-item">
          <div class="cresce"><strong>${i + 2}. ${esc(j.nome)}</strong>
            <div class="mini">${esc(window.PdfInscricoes.textoIdade(j))}</div></div>
          <button class="btn pequeno perigo" data-remover-jogador="${i}">Remover</button>
        </div>`).join("")
        : `<p class="sub">Nenhum jogador entrou ainda. Compartilhe o código ${esc(codigo)} com a galera.</p>`}
      <button class="btn perigo" id="ger-excluir">Excluir este time</button>
      <p class="sub">Excluir apaga o time e todas as inscrições dele, para todo mundo.
        Use quando o time foi criado duplicado ou desistiu de participar.</p>
      <button class="btn branco" id="ger-voltar">Voltar</button>
    </div>`;
  tela.querySelectorAll("[data-remover-jogador]").forEach(b =>
    b.onclick = () => removerJogadorSite(time, Number(b.dataset.removerJogador),
      () => telaGerenciarTime(codigo)));
  $("#ger-excluir").onclick = () => excluirTimeSite(time, telaInicio);
  $("#ger-voltar").onclick = () => voltarSite() || telaInicio();
  window.scrollTo(0, 0);
}

/* ---------------- administração: acesso ---------------- */
async function papelAtual() {
  if (S.ehDono) { S.nomeAdm = ""; return "dono"; }
  if (S.regiao && S.regiao.liderUid === S.user.uid) { S.nomeAdm = ""; return "lider"; }
  try {
    const sessao = await dbGet(`regioes/${S.perfil.regiaoId}/sessoesAdm/${S.user.uid}`);
    if (sessao) {
      // nome p/ assinar a mensagem do ADM: o guardado neste aparelho
      // (confere pela chave) ou, na falta, a chave da sessão enfeitada
      const guardado = LS.get("nomeAdm", "");
      S.nomeAdm = (guardado && slug(guardado) === sessao.nomeChave) ? guardado
        : (sessao.nomeChave || "").split("-").filter(Boolean)
            .map(p => p[0].toUpperCase() + p.slice(1)).join(" ");
      return "adm";
    }
  } catch (e) {}
  S.nomeAdm = "";
  return null;
}
async function abrirAdministracao() {
  const papel = await papelAtual();
  if (papel) { S.papel = papel; telaAdmin(); return; }
  const nomeL = lerNomeAdmLembrado();   /* só o nome; senha nunca fica guardada */
  abrirModal(`
    <h2>Administração</h2>
    <p class="sub">ADM: coloque o nome e a senha que o líder passou para você.</p>
    <label class="rotulo" for="adm-nome">Nome do ADM</label>
    <input class="campo" id="adm-nome" value="${esc(nomeL)}" autocomplete="username">
    <label class="rotulo" for="adm-senha">Senha</label>
    ${campoComOlhinho("adm-senha", `autocomplete="current-password"`)}
    <label class="lembrar"><input type="checkbox" id="adm-lembrar" ${nomeL ? "checked" : ""}> Lembrar meu nome neste aparelho (a senha não fica guardada)</label>
    <p class="erro-txt" id="adm-erro" hidden></p>
    <button class="btn" id="adm-entrar">Entrar na administração</button>
    <button class="btn claro" id="adm-lider">Sou o líder da região</button>
    <button class="btn branco" id="adm-dono">Área do dono</button>`);
  $("#adm-entrar").onclick = async ev => {
    const nome = $("#adm-nome").value.trim(), senha = $("#adm-senha").value;
    const erro = $("#adm-erro");
    if (!nome || !senha) { erro.hidden = false; erro.textContent = "Coloque o nome e a senha do ADM."; return; }
    ev.target.disabled = true; ev.target.textContent = "Conferindo na central…";
    try {
      const regiaoId = S.perfil.regiaoId;
      await dbSet(`regioes/${regiaoId}/sessoesAdm/${S.user.uid}`, {
        nomeChave: slug(nome), senhaHash: await senhaHashAdm(regiaoId, nome, senha), criadoEm: Date.now(),
      });
      if ($("#adm-lembrar").checked) guardarNomeAdmLembrado(nome);
      else guardarNomeAdmLembrado("");
      S.papel = "adm"; S.nomeAdm = nome; LS.set("nomeAdm", nome);
      fecharModal(); telaAdmin();
    } catch (e) {
      registrarErro("admAcesso", "entrar ADM: " + (e.code || "") + " " + (e.message || e));
      ev.target.disabled = false; ev.target.textContent = "Entrar na administração";
      erro.hidden = false;
      erro.textContent = "Nome ou senha não conferem, ou o acesso foi apagado pelo líder.";
    }
  };
  $("#adm-lider").onclick = telaSouLider;
  $("#adm-dono").onclick = telaCodigoDono;
}
function telaSouLider() {
  abrirModal(`
    <h2>Sou o líder da região</h2>
    <p class="sub">Coloque o código de convite que o dono entregou para você. Ele só funciona uma vez.</p>
    <label class="rotulo" for="lid-codigo">Código de líder</label>
    ${campoComOlhinho("lid-codigo", `placeholder="FJU-XXXXXXXX" style="text-transform:uppercase"`)}
    <p class="erro-txt" id="lid-erro" hidden></p>
    <button class="btn" id="lid-entrar">Registrar como líder</button>
    <button class="btn branco" onclick="fecharModal()">Cancelar</button>`);
  $("#lid-entrar").onclick = async ev => {
    const codigo = $("#lid-codigo").value.trim().toUpperCase();
    const erro = $("#lid-erro");
    if (!codigo) { erro.hidden = false; erro.textContent = "Coloque o código de líder."; return; }
    ev.target.disabled = true; ev.target.textContent = "Conferindo na central…";
    const regiaoId = S.perfil.regiaoId, agora = Date.now();
    try {
      await dbUpdate(`regioes/${regiaoId}`, {
        liderUid: S.user.uid, liderNome: S.perfil.nomeCompleto,
        conviteHash: await hashConvite(codigo), atualizadoEm: agora, versao: agora,
      });
      try { await dbDelete(`regioes/${regiaoId}/privado/convite`); } catch (e) {}
      try { await dbUpdate(`regioes/${regiaoId}`, { conviteHash: "" }); } catch (e) {}
      S.regiao.liderUid = S.user.uid; S.regiao.liderNome = S.perfil.nomeCompleto;
      S.papel = "lider"; fecharModal();
      toast("Você agora é o líder de " + S.perfil.regiaoNome + "!");
      telaAdmin();
    } catch (e) {
      registrarErro("souLider", "código de líder: " + (e.code || "") + " " + (e.message || e));
      ev.target.disabled = false; ev.target.textContent = "Registrar como líder";
      erro.hidden = false;
      erro.textContent = "Código não confere, já foi usado ou a região já tem líder.";
    }
  };
}
function telaCodigoDono() {
  abrirModal(`
    <h2>Área do dono</h2>
    <p class="sub">Coloque o código de dono para gerar códigos de líder e trocar líderes.</p>
    <label class="rotulo" for="dono-codigo">Código de dono</label>
    ${campoComOlhinho("dono-codigo", `style="text-transform:uppercase"`)}
    <p class="erro-txt" id="dono-erro" hidden></p>
    <button class="btn" id="dono-entrar">Entrar na área do dono</button>
    <button class="btn branco" onclick="fecharModal()">Cancelar</button>`);
  $("#dono-entrar").onclick = async () => {
    const codigo = $("#dono-codigo").value.trim().toUpperCase();
    if (await sha256(codigo) !== DONO_HASH) {
      const erro = $("#dono-erro"); erro.hidden = false; erro.textContent = "Código de dono não confere.";
      return;
    }
    fecharModal(); telaDono();
  };
}

/* ---------------- imagens: compressão no navegador ---------------- */
function comprimirImagem(arquivo, maxLarg, maxAlt) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width: w, height: h } = img;
      const escala = Math.min(1, maxLarg / w, maxAlt / h);
      w = Math.round(w * escala); h = Math.round(h * escala);
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      let qualidade = 0.85, dataUrl = canvas.toDataURL("image/jpeg", qualidade);
      while (dataUrl.length > 500000 && qualidade > 0.35) {
        qualidade -= 0.1;
        dataUrl = canvas.toDataURL("image/jpeg", qualidade);
      }
      resolve({ dataUrl, base64: dataUrl.split(",")[1] });
    };
    img.onerror = reject;
    img.src = url;
  });
}
/* Foto de perfil: recorte quadrado central, 256x256, JPEG leve (base64
   pequeno guardado no perfil; a do líder também vai para o cartão do
   recado de toda a região). */
function comprimirFotoPerfil(arquivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const lado = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 256;
      canvas.getContext("2d").drawImage(img,
        (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
      let qualidade = 0.82, dataUrl = canvas.toDataURL("image/jpeg", qualidade);
      while (dataUrl.length > 60000 && qualidade > 0.4) {
        qualidade -= 0.1;
        dataUrl = canvas.toDataURL("image/jpeg", qualidade);
      }
      resolve(dataUrl.split(",")[1]);
    };
    img.onerror = reject;
    img.src = url;
  });
}
async function salvarFotoPerfil(base64) {
  S.perfil.fotoPerfil = base64;
  await dbUpdate(`usuarios/${S.user.uid}`, { fotoPerfil: base64, atualizadoEm: Date.now() });
  if (S.regiao && S.regiao.liderUid === S.user.uid) {
    await dbUpdate(`regioes/${S.perfil.regiaoId}`, { liderFoto: base64, atualizadoEm: Date.now() });
    S.regiao.liderFoto = base64;
  }
  LS.set("perfil", { uid: S.user.uid, perfil: S.perfil });
  mostrarTopo(true);
}
function escolherImagem(maxLarg, maxAlt, aoEscolher) {
  const input = document.createElement("input");
  input.type = "file"; input.accept = "image/*";
  input.onchange = async () => {
    if (!input.files[0]) return;
    try { aoEscolher(await comprimirImagem(input.files[0], maxLarg, maxAlt)); }
    catch (e) { registrarErro(S.telaAtual, "comprimir imagem: " + (e.message || e)); toast("Não consegui ler essa imagem."); }
  };
  input.click();
}

function escolherImagens(maxLarg, maxAlt, maximo, aoEscolher) {
  const input = document.createElement("input");
  input.type = "file"; input.accept = "image/*"; input.multiple = true;
  input.onchange = async () => {
    const arquivos = [...(input.files || [])].slice(0, maximo);
    if (!arquivos.length) return;
    try {
      const imgs = [];
      for (const arq of arquivos) imgs.push(await comprimirImagem(arq, maxLarg, maxAlt));
      aoEscolher(imgs);
    } catch (e) {
      registrarErro(S.telaAtual, "comprimir imagens: " + (e.message || e));
      toast("Não consegui ler uma dessas imagens.");
    }
  };
  input.click();
}

/* ---------------- administração ---------------- */
function telaAdmin() {
  S.telaAtual = "admin"; mostrarTopo(true);
  const r = S.regiao, papel = S.papel || "adm";
  const selo = papel === "lider" ? "LÍDER" : papel === "dono" ? "DONO" : "ADM";
  tela.innerHTML = `
    ${faixa("Administração", S.perfil.regiaoNome, selo)}
    ${avisoTorneioVelhoHtml(true)}
    <div class="cartao">
      <h2>Banners do evento</h2>
      <p class="sub">Até ${MAX_BANNERS} banners em pilha de cartas no topo da tela inicial,
        trocando a cada 4 segundos • ${(S.banners || []).length} de ${MAX_BANNERS}</p>
      <div id="adm-banners-lista">
        ${(S.banners || []).map((src, i) => `
          <div class="linha-item"><img class="thumb thumb-banner" src="${src}" alt="">
            <span class="cresce">Banner ${i + 1}</span>
            <button class="btn pequeno perigo" data-remover-banner="${i}">Remover</button></div>`).join("")
          || `<p class="sub">Ainda não há banner.</p>`}
      </div>
      <div id="adm-banner-previa"></div>
      <div class="linha-botoes">
        <button class="btn pequeno" id="adm-banner-add">Adicionar banners</button>
        ${(S.banners || []).length ? `<button class="btn pequeno perigo" id="adm-banner-apagar-todos">Apagar todos</button>` : ""}
      </div>
    </div>
    <div class="cartao">
      <h2>Mensagens para a região</h2>
      <p class="sub">Dois recados fixos na tela inicial: o do líder em cima e o do ADM logo abaixo, assinado.</p>
      <p style="margin-top:10px"><strong>Mensagem do líder</strong></p>
      ${r.mensagem ? `<p>${esc(r.mensagem)}</p>` : `<p class="sub">Nenhuma mensagem do líder ainda.</p>`}
      ${papel === "adm"
        ? `<p class="sub">Só o líder pode escrever ou remover a mensagem do líder. A sua vai no espaço do ADM, aqui embaixo.</p>`
        : `<div class="linha-botoes">
             <button class="btn pequeno" id="adm-msg-lider">${r.mensagem ? "Editar mensagem do líder" : "Escrever mensagem do líder"}</button>
             ${r.mensagem ? `<button class="btn pequeno perigo" id="adm-msg-lider-remover">Remover</button>` : ""}
           </div>`}
      <p style="margin-top:14px"><strong>Mensagem do ADM</strong>${r.mensagemAdm ? ` <span class="mini" style="color:var(--cinza)">${esc(assinaturaAdm(r.mensagemAdmNome))}</span>` : ""}</p>
      ${r.mensagemAdm ? `<p>${esc(r.mensagemAdm)}</p>` : `<p class="sub">Nenhuma mensagem do ADM ainda.</p>`}
      ${papel === "adm" || papel === "dono"
        ? (papel === "dono" || !r.mensagemAdm || slug(r.mensagemAdmNome || "") === slug(S.nomeAdm || "")
            ? `<div class="linha-botoes">
                 <button class="btn pequeno" id="adm-msg-adm">${r.mensagemAdm ? (papel === "dono" ? "Editar mensagem" : "Editar minha mensagem") : "Escrever mensagem"}</button>
                 ${r.mensagemAdm ? `<button class="btn pequeno perigo" id="adm-msg-adm-remover">Remover</button>` : ""}
               </div>`
            : `<p class="sub">Esta mensagem é de ${esc(assinaturaAdm(r.mensagemAdmNome))}: só ele (ou o líder/dono) pode editar ou remover.</p>`)
        : (r.mensagemAdm
            ? `<div class="linha-botoes"><button class="btn pequeno perigo" id="adm-msg-adm-remover">Remover mensagem do ADM</button></div>`
            : `<p class="sub">Quem publica aqui é o ADM (e o dono), assinado com o nome.</p>`)}
    </div>
    <div class="cartao">
      <h2>Grupo de WhatsApp da região</h2>
      <p class="sub">Botão na tela inicial para entrar no grupo. Sem link, o botão não aparece para ninguém.</p>
      ${normalizarLinkGrupoWhatsApp(r.linkWhatsApp) ? `<p><strong>Atual:</strong> ${esc(normalizarLinkGrupoWhatsApp(r.linkWhatsApp))}</p>` : ""}
      <label class="rotulo" for="adm-grupo-link">Link de convite do grupo</label>
      <input class="campo" id="adm-grupo-link" type="url" inputmode="url" autocomplete="off"
             placeholder="https://chat.whatsapp.com/…" maxlength="200"
             value="${esc(normalizarLinkGrupoWhatsApp(r.linkWhatsApp))}">
      <div class="linha-botoes">
        <button class="btn pequeno" id="adm-grupo-salvar">Salvar link</button>
        ${normalizarLinkGrupoWhatsApp(r.linkWhatsApp) ? `<button class="btn pequeno perigo" id="adm-grupo-remover">Remover</button>` : ""}
      </div>
    </div>
    <div class="cartao">
      <h2>Vídeo da semana (YouTube)</h2>
      <p class="sub">Cole o link de um vídeo do YouTube: ele toca dentro da tela inicial,
        logo abaixo do carrossel, só para a sua região. Sem link, nada aparece.</p>
      ${normalizarLinkVideo(r.linkVideo) ? `<p><strong>Atual:</strong> ${esc(normalizarLinkVideo(r.linkVideo))}</p>` : ""}
      <label class="rotulo" for="adm-video-link">Link do vídeo no YouTube</label>
      <input class="campo" id="adm-video-link" type="url" inputmode="url" autocomplete="off"
             placeholder="https://www.youtube.com/watch?v=…" maxlength="300"
             value="${esc(normalizarLinkVideo(r.linkVideo))}">
      <div class="linha-botoes">
        <button class="btn pequeno" id="adm-video-salvar">Salvar vídeo</button>
        ${normalizarLinkVideo(r.linkVideo) ? `<button class="btn pequeno perigo" id="adm-video-remover">Remover</button>` : ""}
      </div>
    </div>
    <div class="cartao">
      <h2>Carrossel</h2>
      <p class="sub">Fotos de lado • ${S.carrossel.length} de ${MAX_CARROSSEL}</p>
      <div id="adm-car-lista">
        ${S.carrossel.map((src, i) => `
          <div class="linha-item"><img class="thumb" src="${src}" alt="">
            <span class="cresce">Imagem ${i + 1}</span>
            <button class="btn pequeno perigo" data-remover-car="${i}">Remover</button></div>`).join("")}
      </div>
      <div id="adm-car-previa"></div>
      <div class="linha-botoes"><button class="btn pequeno" id="adm-car-add">Adicionar imagens</button></div>
    </div>
    <div class="cartao">
      <h2>Administradores</h2>
      <p class="sub">Cada ADM tem nome e senha. Só o líder cria e apaga.</p>
      <div class="linha-botoes">
        <button class="btn pequeno" id="adm-novo-adm">Novo ADM</button>
        <button class="btn pequeno claro" id="adm-apagar-adm">Apagar ADM</button>
      </div>
    </div>
    <div class="cartao">
      <h2>Inscrições recebidas</h2>
      <p class="sub">Inscritos separados por modalidade e gênero (masculino/feminino), com nome, idade e contato.</p>
      <div class="linha-botoes">
        <button class="btn pequeno" id="adm-inscricoes">Ver inscrições</button>
        <button class="btn pequeno claro" id="adm-pdf">Baixar PDF das inscrições</button>
      </div>
    </div>
    <div class="cartao">
      <h2>🏆 Torneio — sorteio de times</h2>
      <p class="sub">Importe os PDFs das regiões, embaralhe os times de cada modalidade
        de equipe e acompanhe o chaveamento até o campeão.</p>
      <div class="linha-botoes">
        <button class="btn pequeno" id="adm-torneio">Abrir o torneio</button>
      </div>
    </div>
    <div class="cartao">
      <button type="button" class="vagas-toggle" id="adm-vagas-toggle"
              aria-expanded="false" aria-controls="adm-vagas-lista">
        <span>Jogadores por modalidade</span>
        <span class="vagas-toggle-acao" id="adm-vagas-acao">Mostrar ▾</span>
      </button>
      <div id="adm-vagas-lista" hidden>
        <p class="sub" style="margin-top:10px">Quantidade contando os reservas. Toque numa modalidade para ajustar.</p>
        ${window.MODALIDADES.map(m => `
          <button class="btn claro" data-vagas="${esc(m.nome)}" style="text-align:left">
            ${esc(m.nome)}: ${ehModalidadeIndividual(m.nome)
              ? "inscrição individual • " + vagasDe(m.nome) + " vagas"
              : m.reservas ? m.campo + " em campo + reservas = " + vagasDe(m.nome) + " no time"
              : vagasDe(m.nome) + " no time"}</button>`).join("")}
      </div>
    </div>
    <div class="cartao">
      <h2>Registro de erros</h2>
      <p class="sub">Falhas registradas neste aparelho e envio para a central de desenvolvimento.</p>
      <div class="linha-botoes"><button class="btn pequeno claro" id="adm-erros">Ver registro de erros</button></div>
    </div>
    <button class="btn branco" id="adm-voltar">Voltar ao início</button>`;
  ligarAvisoTorneioVelho();
  conferirTorneioVelhoCentral();
  $("#adm-voltar").onclick = telaInicio;
  const ligarSe = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  ligarSe("#adm-msg-lider", () => escreverMensagem("lider"));
  ligarSe("#adm-msg-lider-remover", () => removerMensagem("lider"));
  ligarSe("#adm-msg-adm", () => escreverMensagem("adm"));
  ligarSe("#adm-msg-adm-remover", () => removerMensagem("adm"));
  $("#adm-vagas-toggle").onclick = () => {
    const lista = $("#adm-vagas-lista"), abrir = lista.hidden;
    lista.hidden = !abrir;
    $("#adm-vagas-toggle").setAttribute("aria-expanded", String(abrir));
    $("#adm-vagas-acao").textContent = abrir ? "Fechar ▴" : "Mostrar ▾";
  };
  const salvarLinkGrupo = async (link, botao) => {
    if (botao) botao.disabled = true;
    try {
      const agora = Date.now();
      await dbUpdate(`regioes/${S.perfil.regiaoId}`,
        { linkWhatsApp: link, versao: agora, atualizadoEm: agora });
      S.regiao.linkWhatsApp = link;
      toast(link ? "Link do grupo salvo! O botão já aparece na tela inicial."
                 : "Link do grupo removido.");
      telaAdmin();
    } catch (e) {
      registrarErro("admin", "link do grupo: " + (e.code || "") + " " + (e.message || e));
      if (botao) botao.disabled = false;
      toast("Não consegui salvar. Confira a internet e o seu acesso.");
    }
  };
  $("#adm-grupo-salvar").onclick = ev => {
    const link = normalizarLinkGrupoWhatsApp($("#adm-grupo-link").value);
    if (!link) {
      toast("Esse link não é de grupo do WhatsApp. Cole o link que começa com chat.whatsapp.com.");
      return;
    }
    salvarLinkGrupo(link, ev.target);
  };
  const btnRemoverGrupo = $("#adm-grupo-remover");
  if (btnRemoverGrupo) btnRemoverGrupo.onclick = () =>
    confirmar("Remover o link do grupo?",
      "O botão de entrar no grupo some da tela inicial de todo mundo da região.",
      () => salvarLinkGrupo("", btnRemoverGrupo));
  const salvarLinkVideo = async (link, botao) => {
    if (botao) botao.disabled = true;
    try {
      const agora = Date.now();
      await dbUpdate(`regioes/${S.perfil.regiaoId}`,
        { linkVideo: link, versao: agora, atualizadoEm: agora });
      S.regiao.linkVideo = link;
      toast(link ? "Vídeo salvo! Já aparece na tela inicial da região."
                 : "Vídeo removido.");
      telaAdmin();
    } catch (e) {
      registrarErro("admin", "link do vídeo: " + (e.code || "") + " " + (e.message || e));
      if (botao) botao.disabled = false;
      toast("Não consegui salvar. Confira a internet e o seu acesso.");
    }
  };
  $("#adm-video-salvar").onclick = ev => {
    const link = normalizarLinkVideo($("#adm-video-link").value);
    if (!link) {
      toast("Esse link não é de vídeo do YouTube. Cole o link do vídeo (youtube.com ou youtu.be).");
      return;
    }
    salvarLinkVideo(link, ev.target);
  };
  const btnRemoverVideo = $("#adm-video-remover");
  if (btnRemoverVideo) btnRemoverVideo.onclick = () =>
    confirmar("Remover o vídeo da semana?",
      "O vídeo some da tela inicial de todo mundo da região.",
      () => salvarLinkVideo("", btnRemoverVideo));
  $("#adm-torneio").onclick = () => telaTorneio();
  $("#adm-inscricoes").onclick = () => telaInscricoesAdm(null);
  $("#adm-pdf").onclick = ev => baixarPdfInscricoes(ev.target);
  $("#adm-erros").onclick = telaErros;
  const soLider = () => { if (papel === "adm") { toast("Só o líder cria e apaga administradores."); return false; } return true; };
  $("#adm-novo-adm").onclick = () => { if (soLider()) telaAdms(); };
  $("#adm-apagar-adm").onclick = () => { if (soLider()) telaAdms(); };
  tela.querySelectorAll("[data-vagas]").forEach(b => b.onclick = () => ajustarVagas(b.dataset.vagas));
  tela.querySelectorAll("[data-remover-car]").forEach(b => b.onclick = () => {
    confirmar("Remover esta imagem?", "Ela sai do carrossel da tela inicial de todo mundo da região.", async () => {
      S.carrossel.splice(parseInt(b.dataset.removerCar, 10), 1);
      await publicarCarrossel();
      telaAdmin();
    });
  });
  tela.querySelectorAll("[data-remover-banner]").forEach(b => b.onclick = () => {
    confirmar("Remover este banner?", "Ele sai da pilha de banners da tela inicial de todo mundo da região.", async () => {
      const antes = S.banners.slice();
      S.banners.splice(parseInt(b.dataset.removerBanner, 10), 1);
      if (await publicarBanners()) { toast("Banner removido."); telaAdmin(); }
      else S.banners = antes;
    });
  });
  const btnApagarBanners = $("#adm-banner-apagar-todos");
  if (btnApagarBanners) btnApagarBanners.onclick = () =>
    confirmar("Apagar todos os banners?", "A pilha de banners sai da tela inicial de todo mundo da região.", async () => {
      const antes = S.banners.slice();
      S.banners = [];
      if (await publicarBanners()) { toast("Banners apagados."); telaAdmin(); }
      else S.banners = antes;
    });
  $("#adm-banner-add").onclick = () => {
    const faltam = MAX_BANNERS - (S.banners || []).length;
    if (faltam <= 0) {
      toast(`Já são ${MAX_BANNERS} banners, que é o máximo. Remova um para colocar outro.`);
      return;
    }
    escolherImagens(900, 1200, faltam, imgs => {
      $("#adm-banner-previa").innerHTML = `
        <p class="sub" style="margin-top:12px">Prévia — ${imgs.length === 1 ? "é assim que vai ficar" : imgs.length + " banners novos"}:</p>
        <div class="previa-banners">${imgs.map(img =>
          `<img class="previa-img previa-banner" src="${img.dataUrl}" alt="Prévia do banner">`).join("")}</div>
        <button class="btn" id="adm-banner-publicar">Publicar ${imgs.length === 1 ? "banner" : imgs.length + " banners"}</button>`;
      $("#adm-banner-publicar").onclick = async ev => {
        ev.target.disabled = true; ev.target.textContent = "Publicando na central…";
        const antes = S.banners.slice();
        S.banners = [...antes, ...imgs.map(i => i.dataUrl)].slice(0, MAX_BANNERS);
        if (await publicarBanners()) { toast("Banner publicado!"); telaAdmin(); }
        else { S.banners = antes; ev.target.disabled = false; ev.target.textContent = "Publicar banner"; }
      };
    });
  };
  $("#adm-car-add").onclick = () => {
    if (S.carrossel.length >= MAX_CARROSSEL) {
      toast(`O carrossel já tem ${MAX_CARROSSEL} imagens, que é o máximo. Remova uma para colocar outra.`);
      return;
    }
    escolherImagem(900, 900, img => {
      $("#adm-car-previa").innerHTML = `
        <p class="sub" style="margin-top:12px">Prévia — é assim que vai ficar:</p>
        <img class="previa-img previa-car" src="${img.dataUrl}" alt="Prévia da imagem">
        <button class="btn" id="adm-car-publicar">Publicar no carrossel</button>`;
      $("#adm-car-publicar").onclick = async ev => {
        ev.target.disabled = true; ev.target.textContent = "Publicando na central…";
        S.carrossel.push(img.dataUrl);
        if (await publicarCarrossel()) { toast("Imagem publicada!"); telaAdmin(); }
        else { S.carrossel.pop(); ev.target.disabled = false; ev.target.textContent = "Publicar no carrossel"; }
      };
    });
  };
  window.scrollTo(0, 0);
}
/* Publica a pilha inteira: imagens/ban0..ban9 (apaga os que sobrarem),
   regioes.qtdBanners + versaoBanners (conferência leve/cache) e mantém
   o banner antigo (imagens/banner + bannerVersao) sincronizado com o
   primeiro, para versões antigas do app/site continuarem vendo banner. */
async function publicarBanners() {
  const id = S.perfil.regiaoId, agora = Date.now();
  const banners = (S.banners || []).slice(0, MAX_BANNERS);
  try {
    const ops = banners.map((src, i) => ({
      tipo: "set", path: `regioes/${id}/imagens/ban${i}`,
      dados: { base64: src.split(",")[1], versao: agora + i, atualizadoEm: agora },
    }));
    for (let i = banners.length; i < MAX_BANNERS; i++)
      ops.push({ tipo: "delete", path: `regioes/${id}/imagens/ban${i}` });
    if (banners.length) ops.push({
      tipo: "set", path: `regioes/${id}/imagens/banner`,
      dados: { base64: banners[0].split(",")[1], versao: agora, atualizadoEm: agora } });
    else ops.push({ tipo: "delete", path: `regioes/${id}/imagens/banner` });
    ops.push({ tipo: "update", path: `regioes/${id}`, dados: {
      qtdBanners: banners.length, versaoBanners: agora,
      bannerVersao: banners.length ? agora : 0,
      versao: agora, atualizadoEm: agora } });
    await dbBatch(ops);
    S.banners = banners;
    S.banner = banners[0] || null;
    S.regiao.qtdBanners = banners.length;
    S.regiao.versaoBanners = agora;
    S.regiao.bannerVersao = banners.length ? agora : 0;
    LS.set("bannersCache", { id, versao: agora, banners });
    return true;
  } catch (e) {
    registrarErro("admin", "publicar banners: " + (e.code || "") + " " + (e.message || e));
    toast("Não consegui publicar na central. Confira a internet e o seu acesso.");
    return false;
  }
}
async function publicarCarrossel() {
  const id = S.perfil.regiaoId, agora = Date.now();
  try {
    const ops = S.carrossel.map((src, i) => ({
      tipo: "set", path: `regioes/${id}/imagens/car${i}`,
      dados: { base64: src.split(",")[1], versao: agora + i, atualizadoEm: agora },
    }));
    for (let i = S.carrossel.length; i < MAX_CARROSSEL; i++)
      ops.push({ tipo: "delete", path: `regioes/${id}/imagens/car${i}` });
    ops.push({ tipo: "update", path: `regioes/${id}`, dados: {
      carrosselVersoes: S.carrossel.map((_, i) => agora + i), versao: agora, atualizadoEm: agora } });
    await dbBatch(ops);
    S.regiao.carrosselVersoes = S.carrossel.map((_, i) => agora + i);
    if (S.carrossel.join("").length < 3500000)
      LS.set("carrosselCache", { id, versoes: S.regiao.carrosselVersoes,
        imagens: S.carrossel.slice() });
    return true;
  } catch (e) {
    registrarErro("admin", "publicar carrossel: " + (e.code || "") + " " + (e.message || e));
    toast("Não consegui publicar na central. Confira a internet e o seu acesso.");
    return false;
  }
}
/* Dois espaços de mensagem: "lider" (só líder/dono escreve, edita e
   remove) e "adm" (ADM escreve/edita/remove a própria, assinada com o
   nome dele; líder/dono só remove a do ADM). Os controles já vêm
   escondidos para quem não pode, e aqui a regra é conferida de novo. */
function podeMexerMensagem(espaco, acao) {
  const papel = S.papel || "";
  if (espaco === "lider") return papel === "lider" || papel === "dono";
  if (acao === "remover" && (papel === "lider" || papel === "dono")) return true;
  if (papel === "dono") return true; // dono também posta/edita no espaço do ADM (v2.4)
  if (papel !== "adm") return false;
  const atual = S.regiao && S.regiao.mensagemAdm;
  return !atual || slug(S.regiao.mensagemAdmNome || "") === slug(S.nomeAdm || "");
}
function autorMensagemAdm() {
  // ADM assina com o nome dele; dono assina com o nome do perfil (v2.4)
  if ((S.papel || "") === "dono")
    return ((S.perfil && S.perfil.nomeCompleto) || "").trim() || "Dono";
  return S.nomeAdm || "";
}
function escreverMensagem(espaco) {
  if (!podeMexerMensagem(espaco, "escrever")) {
    toast(espaco === "lider" ? "Só o líder pode escrever a mensagem do líder."
                             : "Você não pode escrever neste espaço de mensagem.");
    return;
  }
  const ehAdm = espaco === "adm";
  abrirModal(`
    <h2>${ehAdm ? "Mensagem do ADM" : "Mensagem do líder"}</h2>
    <p class="sub">Vai como recado para todos de ${esc(S.perfil.regiaoNome)}${ehAdm ? ", assinada como " + esc(assinaturaAdm(autorMensagemAdm())) : ""}.</p>
    <textarea class="campo" id="msg-texto" rows="4" maxlength="1000" placeholder="Escreva o recado…">${esc((ehAdm ? S.regiao.mensagemAdm : S.regiao.mensagem) || "")}</textarea>
    <button class="btn" id="msg-publicar">Publicar mensagem</button>
    <button class="btn branco" onclick="fecharModal()">Cancelar</button>`);
  $("#msg-publicar").onclick = async ev => {
    const m = $("#msg-texto").value.trim();
    if (!m) { toast("Escreva a mensagem primeiro."); return; }
    ev.target.disabled = true; ev.target.textContent = "Publicando…";
    const agora = Date.now();
    try {
      const camposMsg = ehAdm
        ? { mensagemAdm: m, mensagemAdmNome: autorMensagemAdm(), mensagemAdmTs: agora, versao: agora, atualizadoEm: agora }
        : { mensagem: m, mensagemTs: agora, versao: agora, atualizadoEm: agora };
      if (!ehAdm && S.regiao && S.regiao.liderUid === S.user.uid) camposMsg.liderFoto = S.perfil.fotoPerfil || "";
      /* recado novo entra na fila de notificação no MESMO lote: o
         remetente só ouve a filaPush (não varre todas as regiões) */
      const idPush = S.perfil.regiaoId + "_" + espaco + "_" + agora;
      await dbBatch([
        { tipo: "update", path: `regioes/${S.perfil.regiaoId}`, dados: camposMsg },
        { tipo: "set", path: `filaPush/${idPush}`, dados: {
            regiaoId: S.perfil.regiaoId, tipo: ehAdm ? "adm" : "lider",
            criadoEm: agora, expireAt: expiraEm(7) } },
      ]);
      if (ehAdm) {
        S.regiao.mensagemAdm = m; S.regiao.mensagemAdmNome = autorMensagemAdm(); S.regiao.mensagemAdmTs = agora;
        LS.set("msgAdmVistaTs_" + S.perfil.regiaoId, agora);
      } else {
        if (camposMsg.liderFoto !== undefined) S.regiao.liderFoto = camposMsg.liderFoto;
        S.regiao.mensagem = m; S.regiao.mensagemTs = agora;
        LS.set("msgVistaTs_" + S.perfil.regiaoId, agora);
      }
      fecharModal(); toast("Mensagem publicada!"); telaAdmin();
    } catch (e) {
      registrarErro("admin", "publicar mensagem: " + (e.code || "") + " " + (e.message || e));
      ev.target.disabled = false; ev.target.textContent = "Publicar mensagem";
      toast("Não consegui publicar. Confira a internet e o seu acesso.");
    }
  };
}
function removerMensagem(espaco) {
  if (!podeMexerMensagem(espaco, "remover")) {
    toast(espaco === "lider" ? "Só o líder pode remover a mensagem do líder."
                             : "Você não pode remover esta mensagem.");
    return;
  }
  const ehAdm = espaco === "adm";
  confirmar(ehAdm ? "Remover a mensagem do ADM?" : "Remover a mensagem do líder?",
    "Ela sai da tela inicial de todo mundo da região.", async () => {
      const agora = Date.now();
      try {
        const campos = ehAdm
          ? { mensagemAdm: "", mensagemAdmNome: "", mensagemAdmTs: 0, versao: agora, atualizadoEm: agora }
          : { mensagem: "", mensagemTs: 0, versao: agora, atualizadoEm: agora };
        await dbUpdate(`regioes/${S.perfil.regiaoId}`, campos);
        if (ehAdm) { S.regiao.mensagemAdm = ""; S.regiao.mensagemAdmNome = ""; S.regiao.mensagemAdmTs = 0; }
        else { S.regiao.mensagem = ""; S.regiao.mensagemTs = 0; }
        toast("Mensagem removida."); telaAdmin();
      } catch (e) {
        registrarErro("admin", "remover mensagem: " + (e.code || "") + " " + (e.message || e));
        toast("Não consegui remover. Confira a internet e o seu acesso.");
      }
    });
}
function ajustarVagas(modalidade) {
  const atual = vagasDe(modalidade);
  abrirModal(`
    <h2>${esc(modalidade)}</h2>
    <p class="sub">${ehModalidadeIndividual(modalidade)
      ? "Quantas vagas de inscrição individual?"
      : "Quantos jogadores no time, contando os reservas?"}</p>
    <input class="campo" id="vagas-num" type="number" min="1" max="60" value="${atual}" inputmode="numeric">
    <button class="btn" id="vagas-salvar">Salvar</button>
    <button class="btn branco" onclick="fecharModal()">Cancelar</button>`);
  $("#vagas-salvar").onclick = async ev => {
    const n = parseInt($("#vagas-num").value, 10);
    if (!n || n < 1 || n > 60) { toast("Coloque um número de 1 a 60."); return; }
    ev.target.disabled = true;
    const vagas = Object.assign({}, S.regiao.vagas || {}, { [modalidade]: n });
    try {
      await dbUpdate(`regioes/${S.perfil.regiaoId}`, { vagas, versao: Date.now(), atualizadoEm: Date.now() });
      S.regiao.vagas = vagas;
      await sincronizarContadoresEMarcadores();
      fecharModal(); toast("Vagas ajustadas!"); telaAdmin();
    } catch (e) {
      registrarErro("admin", "ajustar vagas: " + (e.message || e));
      ev.target.disabled = false; toast("Não consegui salvar agora.");
    }
  };
}


/* Admin salvou vagas: (re)cria os 40 contadores (20 modalidades x
   M/F) com o total real de pessoas e os marcadores de capitão dos
   times que já existem — migração/backfill do modelo da central. */
async function sincronizarContadoresEMarcadores() {
  const regiaoId = S.perfil.regiaoId, agora = Date.now();
  const times = await dbList(`regioes/${regiaoId}/times`).catch(() => []);
  const totais = {};
  const ops = [];
  for (const t of times) {
    const chave = chaveContador(t.modalidade, generoDe(t));
    totais[chave] = (totais[chave] || 0)
      + (ehInscricaoIndividual(t) ? 1 : 1 + (t.jogadores || []).length);
    if (!ehInscricaoIndividual(t) && t.criadoPorUid) {
      ops.push({ tipo: "set",
        path: pathMarcadorCapitao(regiaoId, t.modalidade, generoDe(t), t.criadoPorUid),
        dados: { uid: t.criadoPorUid, modalidadeId: slug(t.modalidade), genero: generoDe(t), codigo: t._id, criadoEm: t.criadoEm || agora } });
    }
  }
  for (const m of window.MODALIDADES) {
    for (const genero of ["masculino", "feminino"]) {
      ops.push({ tipo: "set",
        path: `regioes/${regiaoId}/contadores/${chaveContador(m.nome, genero)}`,
        dados: { total: totais[chaveContador(m.nome, genero)] || 0,
          vagas: vagasDe(m.nome), atualizadoEm: agora } });
    }
  }
  for (let i = 0; i < ops.length; i += 400) await dbBatch(ops.slice(i, i + 400));
}

/* ---------------- administradores (só o líder) ---------------- */
async function telaAdms() {
  S.telaAtual = "adms"; mostrarTopo(true);
  tela.innerHTML = `<div class="carregando">Carregando administradores…</div>`;
  let adms = [];
  try { adms = (await dbList(`regioes/${S.perfil.regiaoId}/adms`)).filter(a => a.ativo !== false); }
  catch (e) { registrarErro("adms", "listar ADMs: " + (e.message || e)); }
  /* migração de segurança: ADM antigo com senha em texto puro vira
     só hash e o campo senha é apagado da central na hora. */
  const comSenhaPura = adms.filter(a => a.senha);
  if (comSenhaPura.length) {
    try {
      const ops = [];
      for (const a of comSenhaPura) {
        ops.push({ tipo: "deleteField",
          path: `regioes/${S.perfil.regiaoId}/adms/${a._id}`, campo: "senha",
          dados: { senhaHash: a.senhaHash
              || await senhaHashAdm(S.perfil.regiaoId, a.nome, a.senha),
            atualizadoEm: Date.now() } });
        delete a.senha;
      }
      await dbBatch(ops);
      toast("Segurança: senhas antigas de ADM viraram código secreto (hash).");
    } catch (e) { /* tenta de novo na próxima abertura */ }
  }
  if (S.telaAtual !== "adms") return; // saiu pelo logo/voltar enquanto carregava
  tela.innerHTML = `
    ${faixa("Administradores", S.perfil.regiaoNome)}
    <div class="cartao">
      <h2>${adms.length} ${adms.length === 1 ? "administrador" : "administradores"}</h2>
      <p class="sub">Apagar tira o acesso na hora. Por segurança, a senha de cada ADM
        fica guardada só como código secreto (hash): ninguém consegue ver a senha
        depois de criada. Esqueceu? Apague e crie o ADM de novo com outra senha.</p>
      ${adms.map(a => `
        <div class="linha-item">
          <div class="cresce"><strong>${esc(a.nome)}</strong><div class="mini">Senha guardada como código secreto</div></div>
          <button class="btn pequeno perigo" data-apagar-adm="${esc(a._id)}" data-nome="${esc(a.nome)}">Apagar</button>
        </div>`).join("") || `<p class="sub">Nenhum ADM ainda. Crie o primeiro abaixo.</p>`}
    </div>
    <div class="cartao">
      <h2>Novo administrador</h2>
      <label class="rotulo" for="novo-adm-nome">Nome do ADM</label>
      <input class="campo" id="novo-adm-nome" placeholder="Ex.: Carlos">
      <label class="rotulo" for="novo-adm-senha">Senha dele</label>
      ${campoComOlhinho("novo-adm-senha", `placeholder="Senha que você vai passar para ele"`)}
      <button class="btn" id="novo-adm-criar">Adicionar administrador</button>
    </div>
    <button class="btn branco" id="adms-voltar">Voltar à administração</button>`;
  ligarOlhinhos(tela);
  $("#adms-voltar").onclick = () => voltarSite();
  tela.querySelectorAll("[data-apagar-adm]").forEach(b => b.onclick = () => {
    confirmar("Apagar " + b.dataset.nome + "?", "Ele perde o acesso de administrador na hora.", async () => {
      try {
        await dbUpdate(`regioes/${S.perfil.regiaoId}/adms/${b.dataset.apagarAdm}`, { ativo: false, atualizadoEm: Date.now() });
        toast("Administrador apagado."); telaAdms();
      } catch (e) { registrarErro("adms", "apagar ADM: " + (e.message || e)); toast("Não consegui apagar agora."); }
    });
  });
  $("#novo-adm-criar").onclick = async ev => {
    const nome = $("#novo-adm-nome").value.trim(), senha = $("#novo-adm-senha").value;
    if (nome.length < 2 || senha.length < 3) { toast("Coloque o nome e uma senha de pelo menos 3 caracteres."); return; }
    ev.target.disabled = true;
    const regiaoId = S.perfil.regiaoId;
    try {
      /* só o hash sobe para a central — a senha em texto puro não
         fica guardada em lugar nenhum */
      await dbSet(`regioes/${regiaoId}/adms/${slug(nome)}`, {
        nome, senhaHash: await senhaHashAdm(regiaoId, nome, senha), ativo: true, atualizadoEm: Date.now(),
      });
      abrirModal(`<h2>ADM ${esc(nome)} criado</h2>
        <p class="sub">Nome: <strong>${esc(nome)}</strong><br>Senha: <strong>${esc(senha)}</strong></p>
        <p class="sub">Toque em Copiar e envie a senha para ele agora: ela não fica
          guardada e não dá para ver de novo depois.</p>
        <button class="btn" id="novo-adm-copiar">Copiar</button>
        <button class="btn branco" id="novo-adm-fechar">Fechar</button>`);
      $("#novo-adm-copiar").onclick = () => copiarTextoSite(senha);
      $("#novo-adm-fechar").onclick = () => { fecharModal(); telaAdms(); };
    } catch (e) {
      registrarErro("adms", "criar ADM: " + (e.message || e));
      ev.target.disabled = false; toast("Não consegui criar agora.");
    }
  };
  window.scrollTo(0, 0);
}


/* ---------------- PDF de inscrições (layout da prévia aprovada) ---------------- */
let jspdfPromise = null;
function carregarJsPdf() {
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!jspdfPromise) {
    jspdfPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "js/jspdf.umd.min.js";   // jsPDF 2.5.2 (MIT), no próprio site
      script.onload = () => resolve(window.jspdf.jsPDF);
      script.onerror = () => { jspdfPromise = null; reject(new Error("não carregou o gerador de PDF")); };
      document.head.appendChild(script);
    });
  }
  return jspdfPromise;
}
function imagemParaDataUrl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 330; canvas.height = 330;
      canvas.getContext("2d").drawImage(img, 0, 0, 330, 330);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = reject;
    img.src = src;
  });
}
async function logoDataUrl() {
  const resp = await fetch("icons/logo.png?v=2");
  const blob = await resp.blob();
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result);
    leitor.onerror = reject;
    leitor.readAsDataURL(blob);
  });
}
async function baixarPdfInscricoes(botao) {
  const textoOriginal = botao ? botao.textContent : "";
  if (botao) { botao.disabled = true; botao.textContent = "Gerando PDF…"; }
  try {
    const times = await dbList(`regioes/${S.perfil.regiaoId}/times`);
    const grupos = window.PdfInscricoes.agrupar(times, window.MODALIDADES);
    if (!grupos.length) {
      toast("Ainda não há inscrições nesta região para gerar o PDF.");
      return;
    }
    const [JsPDF, logo] = await Promise.all([carregarJsPdf(), logoDataUrl().catch(() => null)]);
    const simbolos = {};
    for (const grupo of grupos) {
      const modalidade = window.MODALIDADES.find(m => m.nome === grupo.nome);
      if (!modalidade) continue;
      const svg = window.PdfInscricoes.svgSimbolo(modalidade);
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      try { simbolos[grupo.nome] = await imagemParaDataUrl(url); }
      catch (e) { /* sem símbolo, o PDF sai mesmo assim */ }
      URL.revokeObjectURL(url);
    }
    const hoje = new Date();
    const data = hoje.toLocaleDateString("pt-BR",
      { day: "numeric", month: "long", year: "numeric" });
    const doc = window.PdfInscricoes.gerar(
      { cidade: S.perfil.regiaoNome, data, modalidades: grupos, logo, simbolos }, JsPDF);
    const iso = hoje.toISOString().slice(0, 10);
    doc.save(`inscricoes-esportes-fju-${slug(S.perfil.regiaoNome)}-${iso}.pdf`);
    toast("PDF das inscrições baixado!");
  } catch (e) {
    registrarErro("admInscricoes", "gerar PDF: " + (e.code || "") + " " + (e.message || e));
    toast("Não consegui gerar o PDF. Confira a internet e o seu acesso e tente de novo.");
  } finally {
    if (botao) { botao.disabled = false; botao.textContent = textoOriginal; }
  }
}

/* PDF final do torneio (v2.3): participantes, passo a passo das
   rodadas com ganhadores e campeão em destaque, de todas as
   modalidades. Botão aparece quando há campeão. */
async function baixarPdfTorneio(estado, botao) {
  const temCampeao = Object.values(estado.chaves || {})
    .some(c => c && c.campeao);
  if (!temCampeao) { toast("O PDF final fica pronto quando houver um campeão."); return; }
  const textoOriginal = botao ? botao.textContent : "";
  if (botao) { botao.disabled = true; botao.textContent = "Gerando PDF…"; }
  try {
    const abas = [];
    for (const mod of modalidadesEquipe()) {
      for (const genero of ["masculino", "feminino"]) {
        const chave = chaveTorneio(mod.nome, genero);
        const times = estado.times.filter(t =>
          chaveTorneio(t.modalidade, t.genero) === chave);
        if (!times.length) continue;
        const c = estado.chaves[chave] || { rodadas: [], campeao: null };
        abas.push({ modalidade: mod.nome, genero, times,
                    rodadas: c.rodadas || [], campeao: c.campeao || null });
      }
    }
    const [JsPDF, logo] = await Promise.all(
      [carregarJsPdf(), logoDataUrl().catch(() => null)]);
    const hoje = new Date();
    const data = hoje.toLocaleDateString("pt-BR",
      { day: "numeric", month: "long", year: "numeric" });
    const doc = window.PdfInscricoes.gerarTorneio(
      { cidade: (S.perfil && S.perfil.regiaoNome) || "", data, logo, abas },
      JsPDF);
    doc.save("torneio-esportes-fju-final.pdf");
    toast("PDF final do torneio baixado! 🏆");
  } catch (e) {
    registrarErro("torneio", "gerar PDF final: " + (e.message || e));
    toast("Não consegui gerar o PDF. Confira a internet e tente de novo.");
  } finally {
    if (botao) { botao.disabled = false; botao.textContent = textoOriginal; }
  }
}

/* ---------------- inscrições na ADM ---------------- */
async function telaInscricoesAdm(modalidadeFiltro, generoFiltro) {
  S.filtroInscAdmAtual = modalidadeFiltro;
  S.generoInscAdmAtual = generoFiltro === "feminino" ? "feminino" : "masculino";
  const genero = S.generoInscAdmAtual;
  S.telaAtual = "admInscricoes"; mostrarTopo(true);
  tela.innerHTML = `<div class="carregando">Carregando inscrições…</div>`;
  let times = [];
  try { times = await dbList(`regioes/${S.perfil.regiaoId}/times`); }
  catch (e) { registrarErro("admInscricoes", "listar times: " + (e.message || e)); }
  if (S.telaAtual !== "admInscricoes") return; // saiu pelo logo/voltar enquanto carregava
  let selecionada = modalidadeFiltro;
  if (!selecionada) {
    const comInscricao = window.MODALIDADES.find(m => times.some(t => t.modalidade === m.nome));
    selecionada = comInscricao ? comInscricao.nome : window.MODALIDADES[0].nome;
  }
  const pessoa = (p, capitao, remover) => `
    <div class="linha-item pessoa-item">
      <div class="cresce pessoa-dados">
        <strong>${esc(p.nome)}</strong>
        <span class="pessoa-idade">${esc(window.PdfInscricoes.textoIdade(p))}</span>
        <span class="pessoa-contato">${esc(p.whats)}</span>
        ${capitao ? `<span class="pessoa-capitao">CAPITÃO</span>` : ""}
        ${ehMenorIdade(p) ? `<span class="pessoa-menor">MENOR DE 18</span>` : ""}
      </div>
      <a class="btn pequeno claro" style="text-decoration:none" target="_blank" rel="noopener"
         href="https://wa.me/${whatsappDigitos(p.whats)}">WhatsApp</a>
      <button class="btn pequeno" data-contato="${esc(p.nome)}|${esc(p.whats)}">+ Contatos</button>
      ${remover ? `<button class="btn pequeno perigo" ${remover}>Remover</button>` : ""}
    </div>`;
  const pessoasDe = docs => docs.reduce((a, t) =>
    a + (ehInscricaoIndividual(t) ? 1 : 1 + (t.jogadores || []).length), 0);
  const contagem = (modalidade, docs) => ehModalidadeIndividual(modalidade)
    ? pessoasDe(docs) + (pessoasDe(docs) === 1 ? " inscrito" : " inscritos")
    : docs.filter(t => !ehInscricaoIndividual(t)).length +
      (docs.filter(t => !ehInscricaoIndividual(t)).length === 1 ? " time" : " times");
  const daModalidade = times.filter(t => t.modalidade === selecionada);
  const doGenero = daModalidade.filter(t => generoDe(t) === genero);
  const individuais = doGenero.filter(ehInscricaoIndividual);
  const timesDoGenero = doGenero.filter(t => !ehInscricaoIndividual(t));
  const individual = ehModalidadeIndividual(selecionada);
  tela.innerHTML = `
    ${faixa("Inscrições", "Separadas por modalidade e gênero")}
    <div class="cartao">
      <h2>PDF das inscrições</h2>
      <p class="sub">Todas as modalidades com inscrições desta região, masculino e feminino separados, com nome, idade e contato de cada pessoa.</p>
      <div class="linha-botoes"><button class="btn pequeno" id="insc-pdf">Baixar PDF das inscrições</button></div>
    </div>
    ${window.MODALIDADES.map(m => {
      const docs = times.filter(t => t.modalidade === m.nome);
      return `<button class="mod-linha ${m.nome === selecionada ? "sel" : ""}" data-mod="${esc(m.nome)}">
        ${esc(m.nome)}<span class="qtd">${contagem(m.nome, docs)} ›</span></button>`;
    }).join("")}
    <h2 class="secao-titulo">${esc(selecionada)} — ${rotuloGenero(genero)}</h2>
    <div class="filtro-genero">
      ${["masculino", "feminino"].map(g => `
        <button data-genero-adm="${g}" class="${g === genero ? "sel" : ""}">
          ${rotuloGenero(g)} (${contagem(selecionada, daModalidade.filter(t => generoDe(t) === g))})
        </button>`).join("")}
    </div>
    ${individuais.length ? `
      <div class="cartao">
        <h2>Inscritos individuais</h2>
        <p class="sub">${esc(selecionada)} ${rotuloGenero(genero).toLowerCase()} • ${individuais.length} ${individuais.length === 1 ? "inscrito" : "inscritos"}, sem capitão nem time.</p>
        ${individuais.map(t => pessoa(t.capitao || {}, false,
          `data-excluir-inscricao="${esc(t._id)}"`)).join("")}
      </div>` : ""}
    ${timesDoGenero.map(t => {
      const membros = 1 + (t.jogadores || []).length;
      return `<div class="cartao">
        <h2>${esc(t.nomeTime)}</h2>
        <p class="sub">${esc(selecionada)} ${rotuloGenero(generoDe(t)).toLowerCase()} • Capitão: ${esc(t.capitao && t.capitao.nome)} • ${membros} de ${t.vagas || vagasDe(selecionada)} vagas
          • código ${esc(t._id)}</p>
        ${pessoa(t.capitao, true)}
        ${(t.jogadores || []).length ? `<p class="sub" style="margin-top:10px"><strong>Jogadores</strong></p>` +
          t.jogadores.map((j, i) => pessoa(j, false,
            `data-remover-jogador-adm="${esc(t._id)}|${i}"`)).join("") : ""}
        <button class="btn perigo" data-excluir-time="${esc(t._id)}">Excluir este time</button>
      </div>`;
    }).join("")}
    ${!doGenero.length ? `<div class="cartao"><p class="sub">Nenhuma inscrição de ${esc(selecionada)} ${rotuloGenero(genero).toLowerCase()} ainda nesta região.</p></div>` : ""}
    <button class="btn branco" id="insc-voltar">Voltar à administração</button>`;
  tela.querySelectorAll("[data-mod]").forEach(b => b.onclick = () => telaInscricoesAdm(b.dataset.mod, genero));
  tela.querySelectorAll("[data-genero-adm]").forEach(b => b.onclick = () => telaInscricoesAdm(selecionada, b.dataset.generoAdm));
  tela.querySelectorAll("[data-contato]").forEach(b => b.onclick = () => {
    const [nome, whats] = b.dataset.contato.split("|");
    salvarContato(nome, whats);
  });
  const recarregarAdm = () => telaInscricoesAdm(selecionada, genero);
  tela.querySelectorAll("[data-excluir-time]").forEach(b => b.onclick = () => {
    const t = times.find(x => x._id === b.dataset.excluirTime);
    if (t) excluirTimeSite(t, recarregarAdm);
  });
  tela.querySelectorAll("[data-excluir-inscricao]").forEach(b => b.onclick = () => {
    const t = times.find(x => x._id === b.dataset.excluirInscricao);
    if (t) excluirTimeSite(t, recarregarAdm);
  });
  tela.querySelectorAll("[data-remover-jogador-adm]").forEach(b => b.onclick = () => {
    const [codigo, indice] = b.dataset.removerJogadorAdm.split("|");
    const t = times.find(x => x._id === codigo);
    if (t) removerJogadorSite(t, Number(indice), recarregarAdm);
  });
  $("#insc-pdf").onclick = ev => baixarPdfInscricoes(ev.target);
  $("#insc-voltar").onclick = telaAdmin;
  window.scrollTo(0, 0);
}
function salvarContato(nome, whats) {
  // baixa um cartão de contato (vCard) já preenchido: o celular oferece salvar
  const vcard = ["BEGIN:VCARD", "VERSION:3.0", `FN:${nome}`, `TEL;TYPE=CELL:+${whatsappDigitos(whats)}`, "END:VCARD"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([vcard], { type: "text/vcard" }));
  a.download = nome.replace(/[^\p{L}\p{N} ]/gu, "") + ".vcf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Contato pronto para salvar: " + nome);
}

/* ---------------- registro de erros ---------------- */
function telaErros() {
  S.telaAtual = "erros"; mostrarTopo(true);
  const lista = LS.get("erros", []);
  tela.innerHTML = `
    ${faixa("Registro de erros", "Falhas registradas neste aparelho")}
    <div class="cartao">
      <p class="sub">As falhas também são enviadas para a central de desenvolvimento para correção,
        sem senha, sem código e sem WhatsApp de ninguém.</p>
      <button class="btn" id="erros-enviar">Enviar falhas para a central de desenvolvimento</button>
      <p class="ajuda" id="erros-retorno"></p>
    </div>
    <div class="cartao">
      ${lista.length ? lista.map(e => `
        <div class="linha-item"><div class="cresce">
          <div class="mini">${esc(e.dataHora)} • tela ${esc(e.tela)} ${e.enviado ? "• enviado" : "• na fila"}</div>
          <div>${esc(e.mensagem)}</div>
        </div></div>`).join("") : `<p class="sub">Nenhuma falha registrada. 🎉</p>`}
    </div>
    <button class="btn branco" id="erros-voltar">Voltar</button>`;
  $("#erros-voltar").onclick = () => S.papel ? telaAdmin() : telaInicio();
  $("#erros-enviar").onclick = async ev => {
    ev.target.disabled = true; ev.target.textContent = "Enviando…";
    const ok = await enviarErros();
    $("#erros-retorno").textContent = ok
      ? "Falhas enviadas para a central de desenvolvimento. Obrigado!"
      : "Sem internet agora: as falhas ficam na fila e são enviadas depois, sozinhas.";
    ev.target.disabled = false; ev.target.textContent = "Enviar falhas para a central de desenvolvimento";
    setTimeout(telaErros, 600);
  };
  window.scrollTo(0, 0);
}

/* ---------------- área do dono ---------------- */
async function telaDono() {
  S.telaAtual = "dono"; mostrarTopo(true);
  tela.innerHTML = `<div class="carregando">Carregando a área do dono…</div>`;
  const aviso = S.ehDono ? "" : `
    <div class="aviso-vermelho">
      <strong>Conta Google ainda não é a do dono na central</strong>
      <p>Você está conectado como ${esc(S.user.email || "")}. Para gerar código e trocar líder na
      central, a conta do dono precisa estar registrada na central. Sem isso, as ações são recusadas.</p>
    </div>`;
  tela.innerHTML = `
    ${faixa("Área do dono", "Gere o código de líder de cada região", "DONO")}
    <p class="sub" style="margin:0 4px 12px">Entregue o código só ao líder de verdade.</p>
    ${aviso}
    <div class="cartao">
      <label class="rotulo">Cidade/região do código</label>
      <div id="dono-cidade"></div>
      <div id="dono-info" style="margin-top:12px"></div>
      <button class="btn" id="dono-gerar">Gerar código de líder</button>
      <button class="btn perigo" id="dono-trocar">Trocar líder (apagar o atual)</button>
      <p class="ajuda">Trocar líder apaga o acesso do líder antigo e desativa os ADMs dele.
        Banner, mensagens e inscrições da região ficam.</p>
    </div>
    <div class="cartao">
      <h2>Pessoas cadastradas</h2>
      <p class="sub">Quem já fez login com o Google. Só o dono vê esta lista.</p>
      <div id="dono-usuarios"><p class="sub">Carregando…</p></div>
    </div>
    <div class="cartao">
      <h2>Líderes por região</h2>
      <p class="sub">Quem já usou o código e entrou como líder, e onde o código ainda está aguardando uso.</p>
      <div id="dono-regioes"><p class="sub">Carregando…</p></div>
    </div>
    <div class="cartao">
      <h2>💬 Feedback das pessoas</h2>
      <p class="sub">Feedback dos últimos 7 dias. Os mais antigos são apagados
        automaticamente (reset semanal, para não acumular).</p>
      <div id="dono-feedback"><p class="sub">Carregando…</p></div>
    </div>
    <div class="cartao">
      <h2>Nova região</h2>
      <p class="sub">Além das cidades da Paraíba, cadastre uma região extra na lista.</p>
      <input class="campo" id="dono-nova-regiao" placeholder="Nome da região">
      <button class="btn claro" id="dono-cadastrar">Cadastrar região</button>
    </div>
    <button class="btn branco" id="dono-admin">Administração da minha região</button>
    <button class="btn branco" id="dono-sair">Sair da área do dono</button>`;
  const seletor = seletorCidade(S.perfil.regiaoNome);
  $("#dono-cidade").appendChild(seletor.el);
  async function info() {
    const id = idRegiao(seletor.valor);
    let doc = null;
    try { doc = await dbGet(`regioes/${id}`); } catch (e) {}
    let situacao = "Sem líder registrado";
    if (doc && doc.liderUid) situacao = "✅ Líder registrado: " + (doc.liderNome || "registrado");
    else {
      try {
        const convite = await dbGet(`regioes/${id}/privado/convite`);
        if (convite) situacao = "⏳ Código de líder aguardando uso";
      } catch (e) { /* sem permissão de dono na central: fica o básico */ }
    }
    $("#dono-info").innerHTML = `<strong>${esc(seletor.valor)}</strong><div class="mini" style="color:var(--cinza)">
      ${esc(situacao)}</div>`;
    return doc;
  }
  seletor.el.addEventListener("mudou", info);
  info();
  async function garantirRegiao(id, nome) {
    let doc = await dbGet(`regioes/${id}`);
    if (!doc) {
      const agora = Date.now();
      doc = { nome, igrejas: [], mensagem: "", mensagemTs: 0, mensagemAdm: "", mensagemAdmNome: "", mensagemAdmTs: 0, vagas: {}, liderUid: "", liderNome: "",
              bannerVersao: 0, carrosselVersoes: [], linkVideo: "", qtdBanners: 0, versaoBanners: 0,
              versao: agora, atualizadoEm: agora };
      await dbSet(`regioes/${id}`, doc);
    }
    return doc;
  }
  $("#dono-gerar").onclick = async ev => {
    if (!seletor.valor) { toast("Escolha a cidade/região."); return; }
    ev.target.disabled = true; ev.target.textContent = "Gerando na central…";
    const id = idRegiao(seletor.valor), codigo = gerarCodigo(8, "FJU-");
    try {
      await garantirRegiao(id, seletor.valor);
      await dbSet(`regioes/${id}/privado/convite`, { codigoHash: await hashConvite(codigo), criadoEm: Date.now() });
      abrirModal(`<h2>Código de líder — ${esc(seletor.valor)}</h2>
        <p class="sub">Entregue só ao líder de verdade. Ele usa uma vez, na tela "Sou o líder da região", e o código morre.</p>
        <div class="codigo-time">${esc(codigo)}</div>
        <button class="btn" id="dono-copiar-cod">Copiar código</button>
        <button class="btn branco" onclick="fecharModal()">Fechar</button>`);
      $("#dono-copiar-cod").onclick = () => copiarTextoSite(codigo);
      info();
    } catch (e) {
      registrarErro("dono", "gerar código: " + (e.code || "") + " " + (e.message || e));
      toast("Não consegui gerar na central. Você precisa estar logado com a conta do dono.");
    }
    ev.target.disabled = false; ev.target.textContent = "Gerar código de líder";
  };
  $("#dono-trocar").onclick = () => {
    if (!seletor.valor) { toast("Escolha a cidade/região."); return; }
    confirmar("Trocar o líder de " + seletor.valor + "?",
      "O líder antigo perde o acesso na hora e os ADMs dele são desativados. Depois gere um código novo para o novo líder.",
      async () => {
        const id = idRegiao(seletor.valor), agora = Date.now();
        try {
          const adms = await dbList(`regioes/${id}/adms`);
          const ops = adms.filter(a => a.ativo !== false).map(a => ({
            tipo: "update", path: `regioes/${id}/adms/${a._id}`, dados: { ativo: false, atualizadoEm: agora } }));
          ops.push({ tipo: "update", path: `regioes/${id}`, dados: {
            liderUid: "", liderNome: "", conviteHash: "", atualizadoEm: agora, versao: agora } });
          await dbBatch(ops);
          toast("Líder antigo apagado. Gere o código do novo líder.");
          info();
        } catch (e) {
          registrarErro("dono", "trocar líder: " + (e.code || "") + " " + (e.message || e));
          toast("Não consegui trocar agora. Você precisa estar logado com a conta do dono.");
        }
      });
  };
  $("#dono-cadastrar").onclick = async ev => {
    const nome = $("#dono-nova-regiao").value.trim();
    if (nome.length < 2) { toast("Escreva o nome da região."); return; }
    ev.target.disabled = true;
    try {
      const id = idRegiao(nome);
      await garantirRegiao(id, nomeExibicao(nome));
      const config = (await dbGet("config/app")) || { regioes: [] };
      const regioes = config.regioes || [];
      if (!regioes.some(r => r.id === id)) regioes.push({ id, nome: nomeExibicao(nome) });
      await dbSet("config/app", { regioes, atualizadoEm: Date.now() });
      toast("Região cadastrada: " + nomeExibicao(nome));
      $("#dono-nova-regiao").value = "";
    } catch (e) {
      registrarErro("dono", "cadastrar região: " + (e.message || e));
      toast("Não consegui cadastrar agora.");
    }
    ev.target.disabled = false;
  };
  $("#dono-admin").onclick = async () => { S.papel = await papelAtual() || "dono"; telaAdmin(); };
  $("#dono-sair").onclick = telaInicio;
  carregarAreaDono();
  window.scrollTo(0, 0);
}

/* Área do dono (v2.0): pessoas cadastradas (coleção usuarios), situação
   do líder em cada região que já existe na central (líder registrado x
   código aguardando uso em privado/convite) e feedback da semana
   (filtra > 7 dias e apaga os antigos). Tudo leitura só do dono nas
   regras; se a conta Google não for a do dono, cada cartão avisa. */
async function carregarAreaDono() {
  const aindaDono = () => S.telaAtual === "dono";
  const semAcesso = `<p class="sub">Não consegui ler na central. Entre com a conta Google do dono para ver isto.</p>`;
  // pessoas cadastradas
  (async () => {
    try {
      const usuarios = (await dbList("usuarios"))
        .sort((a, b) => String(a.nomeCompleto || "").localeCompare(String(b.nomeCompleto || ""), "pt-BR"));
      if (!aindaDono() || !$("#dono-usuarios")) return;
      $("#dono-usuarios").innerHTML = `
        <p><strong>${usuarios.length}</strong> ${usuarios.length === 1 ? "pessoa cadastrada" : "pessoas cadastradas"}</p>
        ${usuarios.map(u => `
          <div class="linha-item"><div class="cresce">
            <strong>${esc(u.nomeCompleto || "Sem nome")}</strong>
            <div class="mini">${esc(u.regiaoNome || u.regiaoId || "sem região")}</div>
          </div></div>`).join("") || `<p class="sub">Ninguém cadastrado ainda.</p>`}`;
    } catch (e) {
      if (aindaDono() && $("#dono-usuarios")) $("#dono-usuarios").innerHTML = semAcesso;
    }
  })();
  // líderes por região
  (async () => {
    try {
      const regioes = (await dbList("regioes"))
        .sort((a, b) => String(a.nome || a._id).localeCompare(String(b.nome || b._id), "pt-BR"));
      const linhas = await Promise.all(regioes.map(async r => {
        if (r.liderUid) return { nome: r.nome || r._id, situacao: "lider", lider: r.liderNome || "registrado" };
        let aguardando = false;
        try { aguardando = !!(await dbGet(`regioes/${r._id}/privado/convite`)); } catch (e) {}
        return { nome: r.nome || r._id, situacao: aguardando ? "aguardando" : "sem-codigo" };
      }));
      if (!aindaDono() || !$("#dono-regioes")) return;
      const comLider = linhas.filter(l => l.situacao === "lider").length;
      const aguardando = linhas.filter(l => l.situacao === "aguardando").length;
      $("#dono-regioes").innerHTML = `
        <p><strong>${comLider}</strong> com líder registrado • <strong>${aguardando}</strong> com código aguardando uso
           • ${linhas.length} ${linhas.length === 1 ? "região na central" : "regiões na central"}</p>
        ${linhas.map(l => `
          <div class="linha-item"><div class="cresce">
            <strong>${esc(l.nome)}</strong>
            <div class="mini">${l.situacao === "lider" ? "✅ Líder registrado: " + esc(l.lider)
              : l.situacao === "aguardando" ? "⏳ Código aguardando uso"
              : "Sem líder e sem código gerado"}</div>
          </div></div>`).join("") || `<p class="sub">Nenhuma região na central ainda.</p>`}`;
    } catch (e) {
      if (aindaDono() && $("#dono-regioes")) $("#dono-regioes").innerHTML = semAcesso;
    }
  })();
  // feedback: mostra 7 dias, apaga os antigos
  (async () => {
    try {
      const todos = await dbList("feedback");
      const limite = Date.now() - 7 * 86400e3;
      const recentes = todos.filter(f => (f.ts || 0) >= limite)
        .sort((a, b) => (b.ts || 0) - (a.ts || 0));
      const antigos = todos.filter(f => (f.ts || 0) < limite);
      let apagados = 0;
      if (antigos.length) {
        try {
          for (let i = 0; i < antigos.length; i += 400)   // lote do Firestore: máx. 500
            await dbBatch(antigos.slice(i, i + 400)
              .map(f => ({ tipo: "delete", path: `feedback/${f._id}` })));
          apagados = antigos.length;
        } catch (e) { /* sem permissão: só filtra na tela */ }
      }
      if (!aindaDono() || !$("#dono-feedback")) return;
      $("#dono-feedback").innerHTML = `
        <p><strong>${recentes.length}</strong> ${recentes.length === 1 ? "feedback" : "feedbacks"} nos últimos 7 dias${apagados
          ? ` • ${apagados} antigo${apagados === 1 ? "" : "s"} apagado${apagados === 1 ? "" : "s"} na limpeza semanal` : ""}</p>
        ${recentes.map(f => `
          <div class="linha-item"><div class="cresce">
            <strong>${esc(f.nome || "Sem nome")}</strong>
            <div class="mini">${esc(f.regiao || "")}${f.ts ? " • " + esc(horaMensagem(f.ts)) : ""}</div>
            <div style="white-space:pre-wrap;word-break:break-word">${esc(f.texto || "")}</div>
          </div></div>`).join("") || `<p class="sub">Nenhum feedback nesta semana ainda.</p>`}`;
    } catch (e) {
      if (aindaDono() && $("#dono-feedback")) $("#dono-feedback").innerHTML = semAcesso;
    }
  })();
}

/* ---------------- torneio: sorteio e chaveamento (v2.1, administração) ----------------
   Líder/ADM organiza os confrontos das modalidades de EQUIPE (individual
   não entra: cada um se apresenta por vez). Times vêm dos PDFs de
   inscrições das outras regiões (importados aqui), dos times da própria
   região (AUTOMÁTICOS ao abrir a tela, direto da central) ou digitados
   na mão. Embaralha, monta as rodadas, confirma/corrige o vencedor de
   cada jogo (todas as rodadas, inclusive as antigas) e avança até o
   campeão. Ímpar: a liderança escolhe folga (um avança direto) ou
   repescagem (um perdedor volta).
   Guardado neste navegador (localStorage) E na central, em
   torneios/{uid}, no formato canônico do app — site e app enxergam o
   mesmo torneio. Sem login ou no modo demonstração, fica só local. */
function chaveTorneio(modalidade, genero) { return modalidade + "|" + genero; }
function embaralharLista(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const rnd = new Uint32Array(1); crypto.getRandomValues(rnd);
    const j = rnd[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/* Monta uma rodada a partir dos classificados. Ímpar com mais de um:
   repescagem traz um perdedor da rodada anterior (se houver) para
   fechar o par; senão o último fica de folga e avança direto. */
function montarRodadaTorneio(ids, modo, perdedores) {
  const participantes = ids.slice();
  let repescado = null;
  if (participantes.length > 1 && participantes.length % 2 === 1
      && modo === "repescagem" && perdedores && perdedores.length) {
    repescado = perdedores[0];
    participantes.push(repescado);
  }
  const jogos = [];
  for (let i = 0; i + 1 < participantes.length; i += 2) {
    jogos.push({ a: participantes[i], b: participantes[i + 1], vencedor: null,
      folga: false, repescagem: participantes[i + 1] === repescado });
  }
  if (participantes.length % 2 === 1 && participantes.length > 1) {
    const ultimo = participantes[participantes.length - 1];
    jogos.push({ a: ultimo, b: null, vencedor: ultimo, folga: true, repescagem: false });
  }
  return { jogos, repescado };
}
/* Rodada terminou: ganhadores emparelham de novo, até sobrar o campeão. */
function avancarChaveTorneio(chave) {
  chave.campeao = null;
  for (;;) {
    const rodada = chave.rodadas[chave.rodadas.length - 1];
    if (!rodada || !rodada.length || rodada.some(j => !j.vencedor)) return;
    const ganhadores = rodada.map(j => j.vencedor);
    if (ganhadores.length === 1) { chave.campeao = ganhadores[0]; return; }
    const perdedores = rodada.filter(j => j.b && j.vencedor !== j.a).map(j => j.a)
      .concat(rodada.filter(j => j.b && j.vencedor !== j.b).map(j => j.b));
    chave.rodadas.push(montarRodadaTorneio(ganhadores, chave.modo, embaralharLista(perdedores)).jogos);
  }
}
function estadoTorneio() {
  const salvo = LS.get("torneioV2", null);
  if (salvo && Array.isArray(salvo.times) && salvo.chaves) {
    if (!Array.isArray(salvo.pdfs)) salvo.pdfs = [];
    if (typeof salvo.aba !== "string") salvo.aba = "";
    salvo.criadoEm = Number(salvo.criadoEm) || 0;
    salvo.atualizadoEm = Number(salvo.atualizadoEm) || 0;
    return salvo;
  }
  return { times: [], pdfs: [], chaves: {}, aba: "", criadoEm: 0, atualizadoEm: 0 };
}
/* Identidade de um time no torneio: nome + região + modalidade + gênero,
   tudo normalizado (sem acento/caixa/espaço sobrando). É o que impede
   duplicar ao importar o PDF da própria região ou ao atualizar os times
   automáticos da região. */
function chaveTimeTorneio(t) {
  return [t.nome, t.regiao || "", t.modalidade,
    t.genero === "feminino" ? "feminino" : "masculino"]
    .map(x => normalizarBusca(x)).join("|");
}
function torneioTemConteudo(estado) {
  return !!(estado && (estado.times.length || estado.pdfs.length
    || Object.keys(estado.chaves || {}).length));
}

/* ----- formato canônico (o do app) <-> formato do site -----
   Canônico: {times:[{id,nome,regiao,modalidade,genero,jogadores:[]}],
     importacoes:[{regiao,arquivo,times,ts}],
     chaves:{"Modalidade|genero":{modo,partidas:[{rodada,a,b,vencedor,
       folga,repescagem}],campeao}},criadoEm,atualizadoEm}
   Site: rodadas[] aninhadas, pdfs[], vencedor/campeao/b = null.
   Na conversão, "" vira null e vice-versa; "rodada" no canônico é
   1-based (1ª rodada = 1) e a leitura aceita 0 ou 1-based, agrupando
   pelos valores em ordem. jogadores vai como veio (o site não preenche:
   lista vazia nos times criados aqui, preservada nos vindos do app). */
function siteParaCanonicoTorneio(estado) {
  const chaves = {};
  for (const [chave, c] of Object.entries(estado.chaves || {})) {
    const partidas = [];
    (c.rodadas || []).forEach((rodada, r) => {
      for (const j of rodada) partidas.push({
        rodada: r + 1, a: j.a || "", b: j.b || "",
        vencedor: j.vencedor || "", folga: !!j.folga,
        repescagem: !!j.repescagem,
        ...(j.pontosA != null ? { pontosA: j.pontosA } : {}),
        ...(j.pontosB != null ? { pontosB: j.pontosB } : {}),
      });
    });
    chaves[chave] = {
      modo: c.modo === "repescagem" ? "repescagem" : "folga",
      partidas, campeao: c.campeao || "",
    };
  }
  return {
    times: (estado.times || []).map(t => ({
      id: t.id, nome: t.nome, regiao: t.regiao || "",
      modalidade: t.modalidade,
      genero: t.genero === "feminino" ? "feminino" : "masculino",
      jogadores: Array.isArray(t.jogadores) ? t.jogadores : [],
    })),
    importacoes: (estado.pdfs || []).map(pdf => ({
      regiao: pdf.regiao || "", arquivo: pdf.nomeArquivo || "",
      times: Array.isArray(pdf.timesLista) ? pdf.timesLista
        : (Number(pdf.qtd) || 0),
      ts: Number(pdf.quando) || 0,
    })),
    chaves,
    criadoEm: Number(estado.criadoEm) || 0,
    atualizadoEm: Number(estado.atualizadoEm) || 0,
  };
}
function canonicoParaSiteTorneio(canonico, abaAtual) {
  const regiaoPropria = normalizarBusca((S.perfil && S.perfil.regiaoNome) || "");
  const times = [], idsVistos = new Set();
  for (const t of (Array.isArray(canonico.times) ? canonico.times : [])) {
    if (!t || !t.nome || !t.modalidade) continue;
    const id = String(t.id || ("t" + Date.now().toString(36) + gerarCodigo(6)));
    if (idsVistos.has(id)) continue;
    idsVistos.add(id);
    times.push({
      id, nome: String(t.nome), regiao: String(t.regiao || ""),
      modalidade: String(t.modalidade),
      genero: t.genero === "feminino" ? "feminino" : "masculino",
      jogadores: Array.isArray(t.jogadores) ? t.jogadores : [],
      /* origem não existe no canônico: time da própria região conta como
         automático (pode ser podado se sumir da central e não estiver
         em chaveamento); os demais, como importados. */
      origem: regiaoPropria && normalizarBusca(t.regiao || "") === regiaoPropria
        ? "regiao" : "pdf",
    });
  }
  const pdfs = (Array.isArray(canonico.importacoes) ? canonico.importacoes : [])
    .map(imp => ({
      nomeArquivo: String((imp && imp.arquivo) || ""),
      regiao: String((imp && imp.regiao) || ""),
      qtd: Array.isArray(imp && imp.times) ? imp.times.length
        : (Number(imp && imp.times) || 0),
      ...(Array.isArray(imp && imp.times) ? { timesLista: imp.times } : {}),
      quando: Number(imp && imp.ts) || 0,
    }));
  const chaves = {};
  for (const [chave, c] of Object.entries(canonico.chaves || {})) {
    const porRodada = new Map();
    for (const partida of (c && Array.isArray(c.partidas) ? c.partidas : [])) {
      const rodada = Number(partida.rodada) || 0;
      if (!porRodada.has(rodada)) porRodada.set(rodada, []);
      porRodada.get(rodada).push({
        a: partida.a || null, b: partida.b || null,
        vencedor: partida.vencedor || null,
        folga: !!partida.folga, repescagem: !!partida.repescagem,
        pontosA: partida.pontosA != null ? partida.pontosA : null,
        pontosB: partida.pontosB != null ? partida.pontosB : null,
      });
    }
    chaves[chave] = {
      modo: c && c.modo === "repescagem" ? "repescagem" : "folga",
      rodadas: [...porRodada.keys()].sort((x, y) => x - y)
        .map(rodada => porRodada.get(rodada)),
      campeao: (c && c.campeao) || null,
    };
  }
  return {
    times, pdfs, chaves, aba: abaAtual || "",
    criadoEm: Number(canonico.criadoEm) || 0,
    atualizadoEm: Number(canonico.atualizadoEm) || 0,
  };
}

/* ----- torneio na central: torneios/{uid} -----
   {uid, regiaoId, regiaoNome, estado (string JSON canônica),
    criadoEm, atualizadoEm}. Sem login/demonstração: só local. */
let torneioCentralErroEm = 0;
function registrarErroTorneioCentral(e) {
  const agora = Date.now();
  if (agora - torneioCentralErroEm < 5 * 60e3) return;   // sem spam
  torneioCentralErroEm = agora;
  registrarErro("torneio", "central do torneio: "
    + ((e && e.code) || "") + " " + ((e && e.message) || e));
}
function assinaturaTorneio(estado) {
  const canonico = siteParaCanonicoTorneio(estado);
  canonico.atualizadoEm = 0;   // só o conteúdo, sem o relógio
  return JSON.stringify(canonico);
}
function marcarAssinaturaTorneio(estado) {
  if (S.user) LS.set("torneioAssinaturaCentral",
    { uid: S.user.uid, assinatura: assinaturaTorneio(estado) });
}
function assinaturaConfereTorneio(estado) {
  const guardada = LS.get("torneioAssinaturaCentral", null);
  return !!(S.user && guardada && guardada.uid === S.user.uid
    && guardada.assinatura === assinaturaTorneio(estado));
}
async function publicarTorneioPublico(estado) {
  try {
    if (DEMO || !S.user) return;
    const canonico = siteParaCanonicoTorneio(estado);
    canonico.times = canonico.times.map(t => ({ ...t, jogadores: (t.jogadores || []).map(j => ({ nome: j.nome || j })) }));
    await dbSet("torneiosPublicos/" + S.user.uid, {
      uid: S.user.uid, regiaoId: (S.perfil && S.perfil.regiaoId) || "",
      regiaoNome: (S.perfil && S.perfil.regiaoNome) || "",
      estado: JSON.stringify(canonico), atualizadoEm: Date.now(),
      expireAt: expiraEm(30),
    });
  } catch (e) { /* espelho público é bônus: nunca trava o torneio */ }
}
async function enviarTorneioCentral(estado, forcar) {
  if (!S.user || DEMO) return false;
  if (!forcar && assinaturaConfereTorneio(estado)) return true;
  const canonico = siteParaCanonicoTorneio(estado);
  try {
    await dbSet(`torneios/${S.user.uid}`, {
      uid: S.user.uid,
      regiaoId: (S.perfil && S.perfil.regiaoId) || "",
      regiaoNome: (S.perfil && S.perfil.regiaoNome) || "",
      estado: JSON.stringify(canonico),
      criadoEm: canonico.criadoEm, atualizadoEm: canonico.atualizadoEm,
    });
    marcarAssinaturaTorneio(estado);
    publicarTorneioPublico(estado);
    return true;
  } catch (e) { registrarErroTorneioCentral(e); return false; }
}
/* Salva neste navegador e, logado, na central (assíncrono, erro
   silencioso). criadoEm nasce na primeira gravação e é preservado.
   Se só mudou a aba (não entra no canônico), não gasta escrita na
   central nem mexe no atualizadoEm. */
function salvarTorneio(estado) {
  if (!estado.criadoEm) estado.criadoEm = Date.now();
  const excluidoEm = LS.get("torneioExcluidoEm", 0);
  if (excluidoEm && estado.criadoEm > excluidoEm) LS.del("torneioExcluidoEm");
  if (assinaturaConfereTorneio(estado)) { LS.set("torneioV2", estado); return Promise.resolve(false); }
  estado.atualizadoEm = Date.now();
  LS.set("torneioV2", estado);
  return enviarTorneioCentral(estado);
}
/* Excluir/limpar apaga deste navegador E da central. A marca de exclusão
   impede o documento antigo de "ressuscitar" se a exclusão na central
   falhar (sem internet) e a tela abrir de novo. */
async function excluirTorneio() {
  torneioVelhoCentral = null;
  LS.del("torneioV2");
  LS.del("torneioAssinaturaCentral");
  LS.set("torneioExcluidoEm", Date.now());
  torneioRegiaoAutoChave = "";   // próxima abertura busca a região de novo
  torneioRegiaoAutoStatus = "";
  if (S.user && !DEMO) {
    try { await dbDelete(`torneios/${S.user.uid}`); }
    catch (e) { registrarErroTorneioCentral(e); }
  }
}

/* ----- times da própria região: upsert + poda -----
   Entra quem é de equipe na central; quem já está (mesma chave
   normalizada, venha de PDF/manual/app) é atualizado sem duplicar e
   passa a contar como da região. Próprio que sumiu da central sai,
   EXCETO se estiver referenciado em algum chaveamento. */
function sincronizarTimesRegiaoTorneio(estado, docs) {
  const regiaoNome = (S.perfil && S.perfil.regiaoNome) || "";
  const novos = (docs || [])
    .filter(t => t.nomeTime && !ehInscricaoIndividual(t)
      && !ehModalidadeIndividual(t.modalidade))
    .map(t => ({ nome: t.nomeTime, regiao: regiaoNome,
      modalidade: t.modalidade, genero: generoDe(t) }));
  const chavesNovos = new Set(novos.map(chaveTimeTorneio));
  let adicionados = 0, mudou = false;
  for (const novo of novos) {
    const existente = estado.times.find(t =>
      chaveTimeTorneio(t) === chaveTimeTorneio(novo));
    if (existente) {
      if (existente.origem !== "regiao") { existente.origem = "regiao"; mudou = true; }
      if (existente.nome !== novo.nome) { existente.nome = novo.nome; mudou = true; }
      if (existente.regiao !== novo.regiao) { existente.regiao = novo.regiao; mudou = true; }
      if (existente.modalidade !== novo.modalidade) { existente.modalidade = novo.modalidade; mudou = true; }
      continue;
    }
    estado.times.push({ id: "t" + Date.now().toString(36) + gerarCodigo(6),
      nome: novo.nome, regiao: novo.regiao, modalidade: novo.modalidade,
      genero: novo.genero, jogadores: [], origem: "regiao" });
    adicionados++; mudou = true;
  }
  const referenciados = new Set();
  for (const c of Object.values(estado.chaves || {})) {
    if (c.campeao) referenciados.add(c.campeao);
    for (const rodada of (c.rodadas || []))
      for (const j of rodada) {
        if (j.a) referenciados.add(j.a);
        if (j.b) referenciados.add(j.b);
        if (j.vencedor) referenciados.add(j.vencedor);
      }
  }
  const antes = estado.times.length;
  estado.times = estado.times.filter(t =>
    !(t.origem === "regiao"
      && normalizarBusca(t.regiao) === normalizarBusca(regiaoNome)
      && !chavesNovos.has(chaveTimeTorneio(t))
      && !referenciados.has(t.id)));
  const removidos = antes - estado.times.length;
  if (removidos) mudou = true;
  if (adicionados && !estado.aba && estado.times.length) {
    const primeiro = estado.times[estado.times.length - adicionados];
    if (primeiro) estado.aba = chaveTorneio(primeiro.modalidade, primeiro.genero);
  }
  return { adicionados, removidos, total: novos.length, mudou };
}

/* ----- abertura da tela: central + região automática -----
   Central: lê torneios/{uid} e adota se o atualizadoEm de lá for maior
   (o app pode ter mexido); se o daqui for maior, empurra para lá.
   Região: busca os times da própria região 1x por sessão (flag por
   conta+região), sem loop de redesenho — redesenhos internos chamam
   telaTorneio({interno:true}) e não disparam isto de novo. */
let torneioSincronizando = false;
let torneioRegiaoAutoChave = "";
let torneioRegiaoAutoStatus = "";   // "" | "buscando" | "ok" | "erro"
async function sincronizarTorneioAoAbrir() {
  if (torneioSincronizando) return;
  torneioSincronizando = true;
  let mudou = false;
  try {
    if (S.user && !DEMO) {
      try {
        const doc = await dbGet(`torneios/${S.user.uid}`);
        const local = estadoTorneio();
        const excluidoEm = LS.get("torneioExcluidoEm", 0);
        if (doc && doc.estado) {
          const docAtualizado = Number(doc.atualizadoEm) || 0;
          if (excluidoEm && docAtualizado <= excluidoEm) {
            dbDelete(`torneios/${S.user.uid}`).catch(registrarErroTorneioCentral);
          } else {
            let canonico = null;
            try {
              canonico = typeof doc.estado === "string"
                ? JSON.parse(doc.estado) : doc.estado;
            } catch (e) { canonico = null; }
            if (canonico && Array.isArray(canonico.times)) {
              const canonAtualizado = Number(canonico.atualizadoEm) || docAtualizado;
              const agoraLocal = estadoTorneio();   // relê: pode ter editado esperando
              if (canonAtualizado > (agoraLocal.atualizadoEm || 0)) {
                const adotado = canonicoParaSiteTorneio(canonico, agoraLocal.aba);
                const criados = [adotado.criadoEm, agoraLocal.criadoEm,
                  Number(doc.criadoEm) || 0].filter(Boolean);
                adotado.criadoEm = criados.length ? Math.min(...criados) : 0;
                LS.set("torneioV2", adotado);
                marcarAssinaturaTorneio(adotado);
                mudou = true;
              } else if ((agoraLocal.atualizadoEm || 0) > canonAtualizado
                  && torneioTemConteudo(agoraLocal)) {
                const criados = [agoraLocal.criadoEm,
                  Number(doc.criadoEm) || 0].filter(Boolean);
                if (criados.length) agoraLocal.criadoEm = Math.min(...criados);
                LS.set("torneioV2", agoraLocal);
                await enviarTorneioCentral(agoraLocal, true);
              }
            }
          }
        } else if (torneioTemConteudo(local)) {
          await enviarTorneioCentral(local, true);   // primeira subida
        }
      } catch (e) { registrarErroTorneioCentral(e); }
    }
    if (S.perfil && S.perfil.regiaoId) {
      const chaveSessao = (S.user ? S.user.uid : "") + "|" + S.perfil.regiaoId;
      if (torneioRegiaoAutoChave !== chaveSessao) {
        torneioRegiaoAutoChave = chaveSessao;
        torneioRegiaoAutoStatus = "buscando";
        try {
          const docs = await dbList(`regioes/${S.perfil.regiaoId}/times`);
          const estado = estadoTorneio();
          const res = sincronizarTimesRegiaoTorneio(estado, docs);
          torneioRegiaoAutoStatus = "ok";
          if (res.mudou) { salvarTorneio(estado); mudou = true; }
        } catch (e) {
          torneioRegiaoAutoChave = "";   // tenta de novo na próxima abertura
          torneioRegiaoAutoStatus = "erro";
          registrarErro("torneio", "times da região (automático): "
            + ((e && e.code) || "") + " " + ((e && e.message) || e));
          const aviso = $("#tor-regiao-auto");
          if (aviso && S.telaAtual === "torneio")
            aviso.textContent = "Sua região (automática): não consegui buscar "
              + "os times agora. Confira a internet e toque em "
              + "“Atualizar times da minha região”.";
        }
      }
    }
  } finally {
    torneioSincronizando = false;
  }
  if (mudou && S.telaAtual === "torneio") {
    const y = window.scrollY;
    const campos = ["tor-pdf-regiao", "tor-manual-nome", "tor-manual-regiao"]
      .map(id => { const el = document.getElementById(id);
        return [id, el ? el.value : ""]; });
    telaTorneio({ interno: true });
    for (const [id, valor] of campos) {
      const el = document.getElementById(id);
      if (el && valor) el.value = valor;
    }
    window.scrollTo(0, y);
  }
}
function modalidadesEquipe() {
  return window.MODALIDADES.filter(m => !ehModalidadeIndividual(m.nome));
}

/* ----- leitura do PDF de inscrições -----
   1) dados estruturados, se o PDF trouxer (marcador FJU_TORNEIO_V1 em
      base64 nos metadados — o PDF gerado aqui no site já traz — ou um
      JSON com "times" embutido);
   2) senão, lê o texto dos streams do PDF (jsPDF comprime com Flate:
      descompacta com DecompressionStream do navegador, sem biblioteca)
      e reconhece as seções "Modalidade — Masculino/Feminino" e os
      cartões de time (nome do time seguido de "N jogadores"). */
function decodificarBase64Utf8(b64) {
  const bin = atob(b64.replace(/\s+/g, ""));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder("utf-8").decode(bytes);
}
function normalizarTimesEstruturados(brutos, regiaoPadrao) {
  if (!Array.isArray(brutos)) return [];
  return brutos.map(t => ({
    nome: String((t && (t.nome || t.nomeTime)) || "").trim(),
    regiao: String((t && (t.regiao || t.regiaoNome || t.cidade)) || regiaoPadrao || "").trim(),
    modalidade: String((t && t.modalidade) || "").trim(),
    genero: t && t.genero === "feminino" ? "feminino" : "masculino",
    jogadores: t && Array.isArray(t.jogadores) ? t.jogadores : [],
  })).filter(t => t.nome && t.modalidade && !ehModalidadeIndividual(t.modalidade));
}
function extrairEstruturadoTorneio(texto) {
  if (!texto) return null;
  const marcador = /FJU_TORNEIO_V1:([A-Za-z0-9+/=]{20,})/.exec(texto);
  if (marcador) {
    try {
      const dados = JSON.parse(decodificarBase64Utf8(marcador[1]));
      const times = normalizarTimesEstruturados(dados.times || dados, dados.regiao || dados.cidade);
      if (times.length) return { regiao: dados.regiao || dados.cidade || "", times };
    } catch (e) { /* cai para a leitura de texto */ }
  }
  const pos = texto.indexOf('"times"');
  if (pos >= 0) {
    const inicio = texto.lastIndexOf("{", pos);
    if (inicio >= 0) {
      let nivel = 0, emTexto = false, escapado = false;
      for (let i = inicio; i < texto.length; i++) {
        const c = texto[i];
        if (emTexto) {
          if (escapado) escapado = false;
          else if (c === "\\") escapado = true;
          else if (c === '"') emTexto = false;
        } else if (c === '"') emTexto = true;
        else if (c === "{") nivel++;
        else if (c === "}" && --nivel === 0) {
          try {
            const dados = JSON.parse(texto.slice(inicio, i + 1));
            const times = normalizarTimesEstruturados(dados.times, dados.regiao || dados.cidade);
            if (times.length) return { regiao: dados.regiao || dados.cidade || "", times };
          } catch (e) { /* não era JSON válido */ }
          break;
        }
      }
    }
  }
  return null;
}
const WINANSI_EXTRA = { 0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…",
  0x86: "†", 0x87: "‡", 0x88: "ˆ", 0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ",
  0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–",
  0x97: "—", 0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ" };
function bytesPdfParaTexto(bytes) {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let t = "";
    for (let i = 2; i + 1 < bytes.length; i += 2)
      t += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return t;
  }
  return [...bytes].map(b => WINANSI_EXTRA[b] || String.fromCharCode(b)).join("");
}
function decodificarLiteralPdf(literal) {
  const bytes = [];
  for (let i = 0; i < literal.length; i++) {
    const c = literal[i];
    if (c !== "\\") { bytes.push(c.charCodeAt(0) & 0xff); continue; }
    const prox = literal[++i];
    if (prox === undefined) break;
    if ("nrtbf".includes(prox)) bytes.push({ n: 10, r: 13, t: 9, b: 8, f: 12 }[prox]);
    else if ("()\\".includes(prox)) bytes.push(prox.charCodeAt(0));
    else if (prox >= "0" && prox <= "7") {
      let octal = prox;
      while (octal.length < 3 && literal[i + 1] >= "0" && literal[i + 1] <= "7")
        octal += literal[++i];
      bytes.push(parseInt(octal, 8) & 0xff);
    } else if (prox !== "\n" && prox !== "\r") bytes.push(prox.charCodeAt(0) & 0xff);
  }
  return bytesPdfParaTexto(bytes);
}
function decodificarHexPdf(hex) {
  const limpo = hex.replace(/\s+/g, "");
  const bytes = [];
  for (let i = 0; i < limpo.length; i += 2)
    bytes.push(parseInt(limpo.slice(i, i + 2).padEnd(2, "0"), 16));
  return bytesPdfParaTexto(bytes);
}
function linhasDoConteudoPdf(conteudo) {
  const linhas = [];
  const re = /\[((?:\s*(?:\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>|-?\d+(?:\.\d+)?))+)\]\s*TJ|\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*(?:Tj|'|")/g;
  let m;
  while ((m = re.exec(conteudo)) !== null) {
    if (m[1] !== undefined) {           // [ (parte) -20 (parte) ] TJ
      let texto = "";
      const reParte = /\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>|-?\d+(?:\.\d+)?/g;
      let parte;
      while ((parte = reParte.exec(m[1])) !== null) {
        const p = parte[0];
        if (p[0] === "(") texto += decodificarLiteralPdf(p.slice(1, -1));
        else if (p[0] === "<") texto += decodificarHexPdf(p.slice(1, -1));
        else if (parseFloat(p) < -180 && texto && !texto.endsWith(" ")) texto += " ";
      }
      linhas.push(texto);
    } else if (m[2] !== undefined) {
      linhas.push(decodificarHexPdf(m[2]));
    } else {
      const literal = /^\((?:\\.|[^\\()])*\)/.exec(m[0]);
      if (literal) linhas.push(decodificarLiteralPdf(literal[0].slice(1, -1)));
    }
  }
  return linhas.map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}
async function descompactarStreamPdf(bytes) {
  if (typeof DecompressionStream === "undefined") return null;
  for (const formato of ["deflate", "deflate-raw"]) {
    try {
      const fluxo = new Blob([bytes]).stream()
        .pipeThrough(new DecompressionStream(formato));
      /* bytes crus, sem decodificar UTF-8: o texto do jsPDF é WinAnsi
         (Á, ã, — são bytes únicos) e o UTF-8 quebraria os acentos */
      const crus = new Uint8Array(await new Response(fluxo).arrayBuffer());
      let texto = "";
      for (let i = 0; i < crus.length; i += 32768)
        texto += String.fromCharCode(...crus.subarray(i, i + 32768));
      return texto;
    } catch (e) { /* tenta o próximo formato */ }
  }
  return null;
}
async function extrairTextoPdf(arquivo) {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let bruto = "";
  for (let i = 0; i < bytes.length; i += 32768)
    bruto += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const estruturado = extrairEstruturadoTorneio(bruto);
  if (estruturado) return { estruturado, linhas: [] };
  const linhas = [];
  const reStream = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = reStream.exec(bruto)) !== null) {
    const inicio = m.index + m[0].indexOf(m[1]);
    const conteudoBytes = bytes.subarray(inicio, inicio + m[1].length);
    const conteudo = await descompactarStreamPdf(conteudoBytes) || m[1];
    const doStream = extrairEstruturadoTorneio(conteudo);
    if (doStream) return { estruturado: doStream, linhas: [] };
    linhas.push(...linhasDoConteudoPdf(conteudo));
  }
  if (!linhas.length) linhas.push(...linhasDoConteudoPdf(bruto));
  return { estruturado: null, linhas };
}
function analisarTextoPdfInscricoes(linhas) {
  const titulos = new Map();
  for (const mod of window.MODALIDADES) {
    for (const genero of ["masculino", "feminino"]) {
      titulos.set(normalizarBusca(mod.nome + " — " + rotuloGenero(genero)),
        { modalidade: mod.nome, genero });
    }
  }
  let regiao = "", atual = null;
  const times = [], vistos = new Set();
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    if (!regiao) {
      const cab = /^(.+?)\s*[•·]\s*\d{1,2}\/\d{1,2}\/\d{2,4}/.exec(linha);
      if (cab && !/inscri/i.test(cab[1])) regiao = cab[1].trim();
    }
    const titulo = titulos.get(normalizarBusca(linha.replace(/\s+-\s+/g, " — ")));
    if (titulo) {
      const seguinte = linhas[i + 1] || "";
      /* No resumo a linha seguinte é número/"Individual"; na seção de
         verdade vem "N jogadores • M times" (ou inscritos, se individual). */
      if (/jogador|inscrito/i.test(seguinte))
        atual = ehModalidadeIndividual(titulo.modalidade) ? null : titulo;
      continue;
    }
    if (!atual) continue;
    let nome = "";
    if (/^\d+\s+jogador(?:es)?$/.test(linha) && i > 0) nome = linhas[i - 1];
    const rotulado = /^time\s*:\s*(.+)$/i.exec(linha);
    if (rotulado) nome = rotulado[1].trim();
    if (!nome || nome === "Lista de inscritos" || /^\d+\./.test(nome)
        || /jogador|inscrito|CAPITÃO|resumo/i.test(nome) || nome.length > 80) continue;
    const chave = normalizarBusca(atual.modalidade + "|" + atual.genero + "|" + nome);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    times.push({ nome, modalidade: atual.modalidade, genero: atual.genero, regiao: "" });
  }
  for (const t of times) t.regiao = regiao;
  return { regiao, times };
}

function telaTorneio(opcoes) {
  S.telaAtual = "torneio"; mostrarTopo(true);
  const estado = estadoTorneio();
  const regiaoNome = (S.perfil && S.perfil.regiaoNome) || "";
  const avisoVelhoHtml = avisoTorneioVelhoHtml(false);
  const regiaoAutoHtml = regiaoNome ? `
      <p class="ajuda" id="tor-regiao-auto">${torneioRegiaoAutoStatus === "erro"
        ? "Sua região (automática): não consegui buscar os times agora. Confira a internet e toque em “Atualizar times da minha região”."
        : `Sua região (automática) ✓ — os times de ${esc(regiaoNome)} entram sozinhos ao abrir o torneio, sem importar PDF.`}</p>` : "";
  const combos = [];
  for (const mod of modalidadesEquipe()) {
    for (const genero of ["masculino", "feminino"]) {
      const chave = chaveTorneio(mod.nome, genero);
      if (estado.times.some(t => chaveTorneio(t.modalidade, t.genero) === chave))
        combos.push({ chave, modalidade: mod.nome, genero });
    }
  }
  if (!combos.some(c => c.chave === estado.aba))
    estado.aba = combos.length ? combos[0].chave : "";
  const aba = combos.find(c => c.chave === estado.aba) || null;
  const timesAba = aba ? estado.times.filter(t =>
    chaveTorneio(t.modalidade, t.genero) === aba.chave) : [];
  const chave = aba ? estado.chaves[aba.chave] : null;
  const porId = id => estado.times.find(t => t.id === id) || { nome: "Time removido", regiao: "" };

  const abasHtml = combos.length ? `<div class="torneio-abas">${combos.map(c => {
    const dup = combos.some(o => o.modalidade === c.modalidade && o.genero !== c.genero);
    return `<button type="button" class="torneio-aba${c.chave === estado.aba ? " sel" : ""}"
      data-aba="${esc(c.chave)}">${esc(c.modalidade)}${dup ? " • " + (c.genero === "feminino" ? "Fem." : "Masc.") : ""}</button>`;
  }).join("")}</div>` : "";

  const pdfsHtml = estado.pdfs.length ? `
    <div class="cartao">
      <h2>PDFs das regiões importados</h2>
      ${estado.pdfs.map(pdf => `
        <div class="linha-item">
          <span class="torneio-check">✓</span>
          <div class="cresce"><strong>${esc(pdf.regiao || pdf.nomeArquivo)}</strong>
            <div class="mini">${pdf.qtd} ${pdf.qtd === 1 ? "time" : "times"} • ${esc(pdf.nomeArquivo)}</div></div>
          <span class="torneio-selo">PDF lido</span>
        </div>`).join("")}
    </div>` : "";

  const opcoesEquipe = modalidadesEquipe().map(m =>
    `<option value="${esc(m.nome)}">${esc(m.nome)}</option>`).join("");

  let chaveHtml = "";
  if (aba && chave && chave.rodadas && chave.rodadas.length) {
    let numeroJogo = 0;
    const rodadasHtml = chave.rodadas.map((rodada, r) => {
      const ehFinal = rodada.length === 1 && !rodada[0].folga
        && (chave.campeao || r === chave.rodadas.length - 1)
        && rodada.every(j => j.a && j.b);
      const jogosHtml = rodada.map((jogo, j) => {
        if (!jogo.folga) numeroJogo++;
        if (jogo.folga) {
          const t = porId(jogo.a);
          return `<div class="torneio-folga"><div class="cresce">
              <strong>${esc(t.nome)}</strong> <span class="mini">${esc(t.regiao)}</span></div>
            <span class="torneio-selo forte">Folga: avança direto</span></div>`;
        }
        const lado = (id, repescagem) => {
          const t = porId(id);
          const venceu = jogo.vencedor === id;
          const perdeu = jogo.vencedor && !venceu;
          return `<button type="button" class="torneio-time${venceu ? " venceu" : ""}${perdeu ? " perdeu" : ""}"
              data-vencedor="${r}|${j}|${esc(id)}" title="Toque se este time ganhou">
              <strong>${esc(t.nome)}${venceu ? " ✓" : ""}</strong>
              <span>${esc(t.regiao)}${repescagem ? " • repescagem" : ""}${venceu ? " • ganhou" : ""}${jogo[id === jogo.a ? "pontosA" : "pontosB"] != null ? " • " + jogo[id === jogo.a ? "pontosA" : "pontosB"] + " pontos" : ""}</span>
            </button>`;
        };
        return `<div class="torneio-jogo">
            <span class="torneio-numero">${ehFinal ? "Final" : "Jogo " + numeroJogo}</span>
            ${lado(jogo.a, false)}<span class="torneio-x">×</span>${lado(jogo.b, jogo.repescagem)}
          </div>
          ${jogo.vencedor ? `<div class="torneio-corrigir">
            <span>${esc(porId(jogo.vencedor).nome)} venceu este jogo.</span>
            <button type="button" class="btn pequeno claro" data-corrigir="${r}|${j}">↩ Corrigir vencedor</button>
          </div>` : ""}`;
      }).join("");
      return `<h3 class="torneio-rodada">${ehFinal ? "Final" : (r + 1) + "ª rodada"}
          <span>${rodada.some(j => !j.vencedor) ? "toque no ganhador" : "ganhadores avançam"}</span></h3>
        ${jogosHtml}`;
    }).join("");
    const campeaoHtml = chave.campeao ? `
      <div class="torneio-campeao"><div class="trofeu">🏆</div>
        <strong>CAMPEÃO: ${esc(porId(chave.campeao).nome.toUpperCase())}</strong>
        <span>${esc(porId(chave.campeao).regiao)} • ${esc(aba.modalidade)} ${esc(rotuloGenero(aba.genero))}</span>
        <button class="btn" data-pdf-final>🏆 Baixar PDF final do torneio</button>
      </div>` : "";
    chaveHtml = `<h2 class="secao-titulo">Chaveamento</h2>
      <p class="secao-sub">Ganhadores avançam até o campeão. Em <strong>todas as
        rodadas, inclusive nas antigas</strong>: toque no time que ganhou e
        confirme o vencedor. Marcou errado? Toque em
        <strong>“Corrigir vencedor”</strong> naquele jogo (ou toque no outro
        time) — as rodadas seguintes são refeitas a partir dali.</p>
      ${rodadasHtml}${campeaoHtml}
      <div class="linha-botoes">
        <button class="btn pequeno claro" id="tor-reembaralhar">↻ Embaralhar de novo</button>
        <button class="btn pequeno perigo" id="tor-apagar-chave">Apagar chaveamento</button>
      </div>`;
  }

  tela.innerHTML = `
    ${faixa("Sorteio do torneio", "Líder e ADM organizam os confrontos", "TORNEIO")}
    ${avisoVelhoHtml}
    ${pdfsHtml}
    <div class="cartao">
      <h2>Importar times</h2>
      <p class="sub">Coloque os PDFs de inscrições das outras regiões: o site lê os times
        de cada modalidade de equipe. Modalidades individuais não entram no sorteio.</p>
      ${regiaoAutoHtml}
      <label class="rotulo" for="tor-pdf-regiao">Região do PDF (se não vier no arquivo)</label>
      <input class="campo" id="tor-pdf-regiao" placeholder="Ex.: Alhandra" maxlength="80">
      <div class="torneio-grade">
        <div><label class="rotulo" for="tor-pdf-modalidade">Modalidade (reserva)</label>
          <select class="campo" id="tor-pdf-modalidade">${opcoesEquipe}</select></div>
        <div><label class="rotulo" for="tor-pdf-genero">Gênero (reserva)</label>
          <select class="campo" id="tor-pdf-genero">
            <option value="masculino">Masculino</option>
            <option value="feminino">Feminino</option>
          </select></div>
      </div>
      <button class="btn" id="tor-importar-pdf">+ Importar PDF de outra região</button>
      ${regiaoNome ? `<button class="btn claro" id="tor-times-regiao">Atualizar times da minha região (${esc(regiaoNome)})</button>` : ""}
      <p class="ajuda" id="tor-importar-retorno"></p>
    </div>
    ${abasHtml}
    ${aba ? `
    <h2 class="secao-titulo">Times de ${esc(aba.modalidade.toLowerCase())} — ${esc(rotuloGenero(aba.genero).toLowerCase())} (${timesAba.length})</h2>
    <div class="torneio-times">
      ${timesAba.map(t => `
        <div class="torneio-chip">
          <span class="torneio-inicial">${esc((t.nome.trim()[0] || "?").toUpperCase())}</span>
          <div class="cresce"><strong>${esc(t.nome)}</strong><div class="mini">${esc(t.regiao)}</div></div>
          <button type="button" class="torneio-remover" data-remover-time="${esc(t.id)}"
            title="Remover time" aria-label="Remover ${esc(t.nome)}">×</button>
        </div>`).join("") || `<p class="sub">Nenhum time nesta modalidade ainda.</p>`}
    </div>
    <div class="cartao">
      <h2>Se sobrar 1 time, a liderança escolhe:</h2>
      <div class="torneio-modo">
        <button type="button" class="${(!chave || chave.modo !== "repescagem") ? "sel" : ""}" data-modo="folga">✓ Folga</button>
        <button type="button" class="${chave && chave.modo === "repescagem" ? "sel" : ""}" data-modo="repescagem">Repescagem</button>
      </div>
      <p class="ajuda">Folga: um time avança direto. Repescagem: um perdedor volta para fechar o par.
        Vale para as próximas rodadas ímpares.</p>
      <button class="btn" id="tor-embaralhar" ${timesAba.length < 2 ? "disabled" : ""}>⇄ Embaralhar times</button>
      ${timesAba.length < 2 ? `<p class="ajuda">Precisa de pelo menos 2 times para embaralhar.</p>` : ""}
    </div>
    ${chaveHtml}` : `
    <div class="cartao"><p class="sub">Nenhum time ainda. Os times da sua região entram
      sozinhos; importe um PDF de outra região ou adicione um time na mão aqui embaixo.</p></div>`}
    <div class="cartao">
      <h2>Adicionar time na mão</h2>
      <label class="rotulo" for="tor-manual-nome">Nome do time</label>
      <input class="campo" id="tor-manual-nome" placeholder="Ex.: Águias" maxlength="80">
      <label class="rotulo" for="tor-manual-regiao">Região</label>
      <input class="campo" id="tor-manual-regiao" placeholder="Ex.: Alhandra" maxlength="80">
      <div class="torneio-grade">
        <div><label class="rotulo" for="tor-manual-modalidade">Modalidade</label>
          <select class="campo" id="tor-manual-modalidade">${opcoesEquipe}</select></div>
        <div><label class="rotulo" for="tor-manual-genero">Gênero</label>
          <select class="campo" id="tor-manual-genero">
            <option value="masculino">Masculino</option>
            <option value="feminino">Feminino</option>
          </select></div>
      </div>
      <button class="btn claro" id="tor-manual-add">Adicionar time</button>
    </div>
    <div class="aviso-torneo">Modalidades individuais não precisam de sorteio:
      cada um se apresenta por vez.</div>
    ${Object.values(estado.chaves).some(c => c && c.campeao)
      ? `<button class="btn" data-pdf-final>🏆 Baixar PDF final do torneio</button>` : ""}
    ${(estado.times.length || estado.pdfs.length
      || Object.keys(estado.chaves).length || estado.criadoEm)
      ? `<button class="btn perigo" id="tor-limpar">Limpar todo o torneio</button>` : ""}
    <button class="btn branco" id="tor-voltar">Voltar à administração</button>`;

  const redesenhar = () => {
    salvarTorneio(estado);
    const y = window.scrollY;
    telaTorneio({ interno: true });
    window.scrollTo(0, y);
  };
  const adicionarTimes = (novos, origem) => {
    let adicionados = 0;
    for (const t of novos) {
      if (!t.nome || !t.modalidade || ehModalidadeIndividual(t.modalidade)) continue;
      const existe = estado.times.some(x =>
        chaveTimeTorneio(x) === chaveTimeTorneio(t));
      if (existe) continue;
      estado.times.push({ id: "t" + Date.now().toString(36) + gerarCodigo(6),
        nome: t.nome, regiao: t.regiao || "", modalidade: t.modalidade,
        genero: t.genero === "feminino" ? "feminino" : "masculino",
        jogadores: Array.isArray(t.jogadores) ? t.jogadores : [], origem });
      adicionados++;
    }
    if (adicionados && !estado.aba && estado.times.length) {
      const primeiro = estado.times[estado.times.length - adicionados];
      estado.aba = chaveTorneio(primeiro.modalidade, primeiro.genero);
    }
    return adicionados;
  };

  $("#tor-voltar").onclick = () => voltarSite() || telaAdmin();
  tela.querySelectorAll("[data-aba]").forEach(b => b.onclick = () => {
    estado.aba = b.dataset.aba; redesenhar();
  });
  tela.querySelectorAll("[data-remover-time]").forEach(b => b.onclick = () => {
    const time = porId(b.dataset.removerTime);
    confirmar("Remover " + time.nome + "?",
      "O time sai do torneio e o chaveamento desta modalidade é apagado.", () => {
        estado.times = estado.times.filter(t => t.id !== time.id);
        delete estado.chaves[chaveTorneio(time.modalidade, time.genero)];
        redesenhar();
      });
  });
  tela.querySelectorAll("[data-modo]").forEach(b => b.onclick = () => {
    if (!aba) return;
    const atual = estado.chaves[aba.chave]
      || { modo: "folga", rodadas: [], campeao: null };
    atual.modo = b.dataset.modo;
    estado.chaves[aba.chave] = atual;
    redesenhar();
  });
  const embaralhar = () => {
    if (!aba || timesAba.length < 2) return;
    const modo = (estado.chaves[aba.chave] || {}).modo || "folga";
    const ordem = embaralharLista(timesAba.map(t => t.id));
    const nova = { modo, rodadas: [montarRodadaTorneio(ordem, modo, []).jogos],
      campeao: null, embaralhadoEm: Date.now() };
    avancarChaveTorneio(nova);
    estado.chaves[aba.chave] = nova;
    redesenhar();
    toast("Times embaralhados! Confrontos sorteados.");
  };
  const btnEmbaralhar = $("#tor-embaralhar");
  if (btnEmbaralhar) btnEmbaralhar.onclick = () => {
    if (chave && chave.rodadas && chave.rodadas.some(r => r.some(j => j.vencedor && !j.folga)))
      confirmar("Embaralhar de novo?",
        "O chaveamento atual, com os vencedores já marcados, é apagado.", embaralhar);
    else embaralhar();
  };
  const btnReembaralhar = $("#tor-reembaralhar");
  if (btnReembaralhar) btnReembaralhar.onclick = () =>
    confirmar("Embaralhar de novo?",
      "O chaveamento atual, com os vencedores já marcados, é apagado.", embaralhar);
  const btnApagarChave = $("#tor-apagar-chave");
  if (btnApagarChave) btnApagarChave.onclick = () =>
    confirmar("Apagar o chaveamento?",
      "Os times ficam; só os confrontos e vencedores desta modalidade somem.", () => {
        delete estado.chaves[aba.chave]; redesenhar();
      });
  tela.querySelectorAll("[data-vencedor]").forEach(b => b.onclick = () => {
    const [r, j, id] = b.dataset.vencedor.split("|");
    const rodada = parseInt(r, 10), jogoIdx = parseInt(j, 10);
    const jogo = estado.chaves[aba.chave].rodadas[rodada][jogoIdx];
    if (jogo.vencedor === id) { toast(porId(id).nome + " já está marcado como vencedor."); return; }
    const trocando = !!jogo.vencedor;
    abrirModal(`
      <h2>${trocando ? "Corrigir o vencedor?" : "Confirmar vencedor?"}</h2>
      <p class="sub"><strong>${esc(porId(id).nome)}</strong> (${esc(porId(id).regiao)})
        venceu ${esc(porId(jogo.a === id ? jogo.b : jogo.a).nome)}?
        ${trocando ? "As rodadas seguintes são refeitas a partir daqui." : ""}</p>
      <p class="sub">Placar (opcional): quantos pontos fez cada time?</p>
      <div style="display:flex;gap:10px;align-items:center">
        <label style="flex:1">${esc(porId(jogo.a).nome)}<input class="campo" id="tor-pontos-a" type="number" min="0" max="999" inputmode="numeric" value="${jogo.pontosA != null ? jogo.pontosA : ""}"></label>
        <strong>×</strong>
        <label style="flex:1">${esc(porId(jogo.b).nome)}<input class="campo" id="tor-pontos-b" type="number" min="0" max="999" inputmode="numeric" value="${jogo.pontosB != null ? jogo.pontosB : ""}"></label>
      </div>
      <button class="btn" id="tor-confirmar-vencedor">✓ Confirmar</button>
      <button class="btn branco" onclick="fecharModal()">↩ Corrigir / voltar</button>`);
    $("#tor-confirmar-vencedor").onclick = () => {
      fecharModal();
      const chaveAtual = estado.chaves[aba.chave];
      chaveAtual.rodadas = chaveAtual.rodadas.slice(0, rodada + 1);
      chaveAtual.rodadas[rodada][jogoIdx].vencedor = id;
      const pa = $("#tor-pontos-a").value.trim(), pb = $("#tor-pontos-b").value.trim();
      chaveAtual.rodadas[rodada][jogoIdx].pontosA = pa === "" ? null : Math.max(0, parseInt(pa, 10) || 0);
      chaveAtual.rodadas[rodada][jogoIdx].pontosB = pb === "" ? null : Math.max(0, parseInt(pb, 10) || 0);
      avancarChaveTorneio(chaveAtual);
      redesenhar();
      if (chaveAtual.campeao) toast("🏆 Campeão: " + porId(chaveAtual.campeao).nome + "!");
    };
  });
  tela.querySelectorAll("[data-corrigir]").forEach(b => b.onclick = () => {
    const [r, j] = b.dataset.corrigir.split("|").map(n => parseInt(n, 10));
    confirmar("Corrigir o vencedor deste jogo?",
      "O vencedor marcado é desfeito e as rodadas seguintes são refeitas.", () => {
        const chaveAtual = estado.chaves[aba.chave];
        chaveAtual.rodadas = chaveAtual.rodadas.slice(0, r + 1);
        chaveAtual.rodadas[r][j].vencedor = null;
        chaveAtual.rodadas[r][j].pontosA = null; chaveAtual.rodadas[r][j].pontosB = null;
        chaveAtual.campeao = null;
        redesenhar();
      });
  });
  $("#tor-importar-pdf").onclick = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "application/pdf,.pdf"; input.multiple = true;
    input.onchange = async () => {
      const arquivos = [...(input.files || [])];
      if (!arquivos.length) return;
      const retorno = $("#tor-importar-retorno");
      retorno.textContent = "Lendo PDF…";
      const regiaoManual = $("#tor-pdf-regiao").value.trim();
      const modalidadeReserva = $("#tor-pdf-modalidade").value;
      const generoReserva = $("#tor-pdf-genero").value;
      const resumos = [];
      for (const arquivo of arquivos) {
        try {
          const { estruturado, linhas } = await extrairTextoPdf(arquivo);
          let achados = estruturado
            ? estruturado.times
            : analisarTextoPdfInscricoes(linhas).times;
          const regiaoPdf = (estruturado && estruturado.regiao)
            || (achados[0] && achados[0].regiao) || regiaoManual
            || arquivo.name.replace(/\.pdf$/i, "");
          achados = achados.map(t => ({
            nome: t.nome,
            regiao: t.regiao || regiaoPdf,
            modalidade: t.modalidade || modalidadeReserva,
            genero: t.genero || generoReserva,
          }));
          const adicionados = adicionarTimes(achados, "pdf");
          if (achados.length) {
            estado.pdfs = estado.pdfs.filter(pdf =>
              !(pdf.nomeArquivo === arquivo.name && pdf.regiao === regiaoPdf));
            estado.pdfs.push({ nomeArquivo: arquivo.name, regiao: regiaoPdf,
              qtd: achados.length, quando: Date.now() });
          }
          resumos.push(achados.length
            ? `${arquivo.name}: ${achados.length} ${achados.length === 1 ? "time lido" : "times lidos"} (${adicionados} novo${adicionados === 1 ? "" : "s"}) de ${regiaoPdf}.`
            : `${arquivo.name}: não achei times de equipe neste PDF. Confira se é o PDF de inscrições ou adicione os times na mão.`);
        } catch (e) {
          registrarErro("torneio", "importar PDF: " + (e.message || e));
          resumos.push(`${arquivo.name}: não consegui ler este PDF.`);
        }
      }
      salvarTorneio(estado);
      const y = window.scrollY;
      telaTorneio({ interno: true });
      window.scrollTo(0, y);
      const novoRetorno = $("#tor-importar-retorno");
      if (novoRetorno) novoRetorno.textContent = resumos.join(" ");
      toast("Importação terminada.");
    };
    input.click();
  };
  const btnTimesRegiao = $("#tor-times-regiao");
  if (btnTimesRegiao && S.perfil && S.perfil.regiaoId) btnTimesRegiao.onclick = async ev => {
    ev.target.disabled = true; ev.target.textContent = "Buscando na central…";
    try {
      const docs = await dbList(`regioes/${S.perfil.regiaoId}/times`);
      const res = sincronizarTimesRegiaoTorneio(estado, docs);
      torneioRegiaoAutoChave = (S.user ? S.user.uid : "") + "|" + S.perfil.regiaoId;
      torneioRegiaoAutoStatus = "ok";
      redesenhar();
      toast(res.total
        ? `Sua região atualizada: ${res.adicionados} ${res.adicionados === 1 ? "time novo" : "times novos"}${res.removidos ? `, ${res.removidos} removido${res.removidos === 1 ? "" : "s"}` : ""}.`
        : "Nenhum time de equipe inscrito na sua região ainda.");
    } catch (e) {
      registrarErro("torneio", "times da região: " + (e.code || "") + " " + (e.message || e));
      ev.target.disabled = false;
      ev.target.textContent = `Atualizar times da minha região (${regiaoNome})`;
      toast("Não consegui buscar. Confira a internet e o seu acesso.");
    }
  };
  $("#tor-manual-add").onclick = () => {
    const nome = $("#tor-manual-nome").value.trim();
    const regiao = $("#tor-manual-regiao").value.trim() || regiaoNome;
    if (nome.length < 2) { toast("Escreva o nome do time."); return; }
    const modalidade = $("#tor-manual-modalidade").value;
    const genero = $("#tor-manual-genero").value;
    const adicionados = adicionarTimes([{ nome, regiao, modalidade, genero }], "manual");
    estado.aba = chaveTorneio(modalidade, genero);
    redesenhar();
    toast(adicionados ? "Time adicionado!" : "Esse time já está no torneio.");
  };
  const pedirExclusaoTorneio = () =>
    confirmar("Excluir todo o torneio?",
      "Times, PDFs importados e chaveamentos são apagados deste navegador "
      + "e da central (some também do aplicativo). Ao abrir o torneio de "
      + "novo, os times da sua própria região voltam automaticamente.",
      async () => {
        await excluirTorneio();
        telaTorneio({ interno: true });
        toast("Torneio excluído.");
      });
  tela.querySelectorAll("[data-pdf-final]").forEach(b =>
    b.onclick = () => baixarPdfTorneio(estado, b));
  const btnLimpar = $("#tor-limpar");
  if (btnLimpar) btnLimpar.onclick = pedirExclusaoTorneio;
  ligarAvisoTorneioVelho();

  /* Abertura de verdade (não redesenho interno): lê o torneio da central
     e traz os times da própria região automaticamente, 1x por sessão. */
  if (!opcoes || !opcoes.interno) sincronizarTorneioAoAbrir();
}

/* ---------------- perfil, créditos, topo ---------------- */
function telaPerfil() {
  abrirModal(`
    <h2>Meu perfil</h2>
    <p class="sub">${esc(S.perfil.nomeCompleto)}<br>${esc(S.user.email || "")}<br>${esc(S.perfil.regiaoNome)}</p>
    <div style="display:flex;align-items:center;gap:14px;margin:10px 0">
      <div class="avatar" style="width:72px;height:72px;font-size:30px">${S.perfil.fotoPerfil ? `<img src="data:image/jpeg;base64,${S.perfil.fotoPerfil}" alt="">` : esc((S.perfil.nomeCompleto || "?").trim()[0].toUpperCase())}</div>
      <p class="sub" style="margin:0">${S.perfil.fotoPerfil ? "Esta é a sua foto de perfil." : "Sem foto de perfil ainda. Coloque uma foto da galeria — se você for o líder, ela aparece no recado para toda a região."}</p>
    </div>
    <button class="btn claro" id="perfil-foto">${S.perfil.fotoPerfil ? "Trocar foto de perfil" : "Colocar foto de perfil"}</button>
    ${S.perfil.fotoPerfil ? `<button class="btn branco" id="perfil-sem-foto">Remover foto de perfil</button>` : ""}
    <label class="rotulo">Trocar de cidade/região</label>
    <div id="perfil-cidade"></div>
    <button class="btn claro" id="perfil-trocar">Usar esta cidade</button>
    <button class="btn claro" id="perfil-notif">🔔 Notificações dos recados</button>
    <button class="btn branco" id="perfil-erros">Registro de erros</button>
    <button class="btn perigo" id="perfil-sair">Sair da conta</button>
    <button class="btn branco" onclick="fecharModal()">Fechar</button>`);
  const seletor = seletorCidade(S.perfil.regiaoNome);
  $("#perfil-cidade").appendChild(seletor.el);
  $("#perfil-foto").onclick = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*";
    input.onchange = async () => {
      if (!input.files[0]) return;
      try {
        await salvarFotoPerfil(await comprimirFotoPerfil(input.files[0]));
        fecharModal(); toast("Foto de perfil guardada!"); telaInicio();
      } catch (e) {
        registrarErro(S.telaAtual, "foto de perfil: " + (e.message || e));
        toast("Não consegui guardar a foto. Tente outra imagem.");
      }
    };
    input.click();
  };
  const bSemFoto = $("#perfil-sem-foto");
  if (bSemFoto) bSemFoto.onclick = async () => {
    try {
      await salvarFotoPerfil("");
      fecharModal(); toast("Foto de perfil removida."); telaInicio();
    } catch (e) { toast("Não consegui remover a foto. Confira a internet."); }
  };
  $("#perfil-trocar").onclick = async () => {
    if (!seletor.valor) { toast("Escolha a cidade."); return; }
    const novaId = idRegiao(seletor.valor);
    const trocou = novaId !== S.perfil.regiaoId;
    S.perfil.regiaoNome = seletor.valor;
    S.perfil.regiaoId = novaId;
    S.papel = null; S.nomeAdm = "";
    /* update (não set): trocar de região não apaga a foto de perfil */
    try { await dbUpdate(`usuarios/${S.user.uid}`, { regiaoId: novaId,
      regiaoNome: seletor.valor, email: S.user.email || "",
      atualizadoEm: Date.now() }); } catch (e) {}
    LS.set("perfil", { uid: S.user.uid, perfil: S.perfil });
    if (trocou) {
      /* nada da região antiga pode aparecer na nova: limpa caches e
         estado em memória antes de carregar a região nova */
      ["regiaoCache", "bannersCache", "carrosselCache",
       "v28DadosGuardados", "v27EstadoCache"].forEach(k => LS.del(k));
      S.regiao = null; S.banner = null; S.banners = []; S.carrossel = [];
      if (window.V27 && V27.trocarRegiao) V27.trocarRegiao();
    }
    fecharModal(); await carregarRegiao(); telaInicio();
    sincronizarAssinaturaPush();
  };
  $("#perfil-notif").onclick = () => {
    if (pushSuportado() && Notification.permission === "granted" && LS.get("notifAtiva", false)) {
      confirmar("Desativar notificações?", "Você deixa de receber os recados novos neste aparelho.", () => desativarNotificacoes());
    } else { fecharModal(); LS.del("notifDispensadoEm"); mostrarAvisoNotif(); ativarNotificacoes(); }
  };
  $("#perfil-erros").onclick = () => { fecharModal(); telaErros(); };
  $("#perfil-sair").onclick = async () => {
    fecharModal();
    S.user = null; S.perfil = null; S.papel = null; S.nomeAdm = ""; S.ehDono = false;
    if (!DEMO && auth) await auth.signOut();
    telaEntrada();
  };
}
function telaCreditos() {
  abrirModal(`
    <h2>Créditos dos ícones</h2>
    <p class="sub">Os símbolos das modalidades são de conjuntos profissionais gratuitos:</p>
    <p class="sub">• Material Symbols (Google) — licença Apache 2.0<br>
    • Font Awesome Free — licença CC BY 4.0 (fontawesome.com)<br>
    • game-icons.net, autor Delapouite — licença CC BY 3.0<br>
    • Símbolo do BMX — domínio público (Wikimedia Commons)</p>
    <button class="btn" onclick="fecharModal()">Fechar</button>`);
}
/* Tocar no símbolo/logo do canto superior esquerdo volta para a tela
   inicial de qualquer tela (o topo é o mesmo em todas). Limpa a pilha
   do voltar para o início virar a base de novo, sem empilhar a tela
   de onde a pessoa saiu. Já estando no início, só sobe para o topo. */
function voltarInicioPeloLogo() {
  if (!S.perfil || S.telaAtual === "entrada") return;
  fecharModal(); fecharPopRecado();
  if (S.telaAtual === "inicio") { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
  voltandoSite = true;
  try { telaInicio(); } finally { voltandoSite = false; }
  pilhaSite.length = 0;
}
$("#btn-logo-inicio").onclick = voltarInicioPeloLogo;
$("#btn-adm").onclick = abrirAdministracao;
$("#btn-perfil").onclick = telaPerfil;
$("#btn-creditos").onclick = telaCreditos;
$("#btn-sino").onclick = () => {
  if (S.regiao && (S.regiao.mensagem || S.regiao.mensagemAdm)) mostrarPopRecado();
  else toast("Nenhuma mensagem da região ainda.");
};


/* ---------------- notificações do site (Web Push) ----------------
   A pessoa permite e recebe o recado novo no celular mesmo com o site
   fechado. A assinatura fica na central ligada à região dela; quem envia
   é o remetente gratuito (ver remetente/ e CENTRAL.md). A chave pública
   abaixo é pública por desenho; a privada NUNCA fica no site. */
const VAPID_PUBLIC = "BGrlmI2E_cTFJqggslj1glt1ntrhi7-bivqpiqyzX-5CosI5ijgeOICzwUu_OYr2jNtXceRo0JDTYTUnmza_mG8";
let promptInstalar = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; mostrarAvisoNotif(); });
window.addEventListener("appinstalled", () => { LS.set("notifInstalado", true); mostrarAvisoNotif(); });
const ehIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
const ehAndroid = () => /Android/i.test(navigator.userAgent || "");
const instaladoNaTela = () => LS.get("notifInstalado", false)
  || (window.matchMedia && matchMedia("(display-mode: standalone)").matches)
  || navigator.standalone === true;
const pushSuportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
function chaveVapidBytes() {
  const b64 = VAPID_PUBLIC.replace(/-/g, "+").replace(/_/g, "/");
  const bruto = atob(b64 + "=".repeat((4 - b64.length % 4) % 4));
  return Uint8Array.from(bruto, c => c.charCodeAt(0));
}
async function salvarAssinaturaPush(assinatura) {
  if (!assinatura || DEMO || !S.user || !S.perfil) return false;
  const json = assinatura.toJSON();
  const id = (await sha256(json.endpoint)).slice(0, 40);
  await dbSet(`assinaturasPush/${id}`, {
    uid: S.user.uid, regiaoId: S.perfil.regiaoId, regiaoNome: S.perfil.regiaoNome,
    endpoint: json.endpoint, chaves: json.keys || {},
    plataforma: ehIOS() ? "iphone" : ehAndroid() ? "android" : "computador",
    criadoEm: LS.get("notifCriadoEm", Date.now()), atualizadoEm: Date.now()
  });
  LS.set("notifAtiva", true); LS.set("notifCriadoEm", LS.get("notifCriadoEm", Date.now()));
  return true;
}
function detalheErroPush(e) {
  const ua = (navigator.userAgent || "").slice(0, 120);
  return `${(e && e.name) || "Erro"}: ${(e && e.message) || e} | permissão=${Notification.permission} | ${ua}`;
}
/* Assina no serviço de push com novas tentativas: no Chrome Android a
   primeira chamada às vezes falha com "Registration failed - push service
   error" (serviço do aparelho ocupado/atrasado) e passa na seguinte.
   Garante o service worker registrado e atualizado antes de assinar. */
async function assinarPush() {
  const registro = await navigator.serviceWorker.register("sw.js");
  try { await registro.update(); } catch (e) {}
  await navigator.serviceWorker.ready;
  let assinatura = await registro.pushManager.getSubscription();
  if (assinatura) return assinatura;
  let ultimoErro = null;
  for (let tentativa = 1; tentativa <= 4; tentativa++) {
    try {
      return await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveVapidBytes() });
    } catch (e) {
      ultimoErro = e;
      if (tentativa < 4) await new Promise(r => setTimeout(r, tentativa * 2500));
    }
  }
  throw ultimoErro;
}
async function ativarNotificacoes() {
  if (!S.user || !S.perfil) { toast("Entre primeiro com sua conta e cidade, depois ative as notificações."); window.scrollTo(0, 0); return; }
  if (!pushSuportado()) { toast("Este navegador não aceita notificação do site."); return; }
  try {
    const permissao = await Notification.requestPermission();
    if (permissao !== "granted") { toast("Sem permissão não dá para avisar. Você pode permitir depois nos ajustes do navegador."); mostrarAvisoNotif(); return; }
    LS.set("notifQuerAtivar", true);
    toast("Ativando as notificações…");
    const assinatura = await assinarPush();
    await salvarAssinaturaPush(assinatura);
    toast("Pronto! Você vai receber os recados novos no celular. 🔔");
    mostrarAvisoNotif();
  } catch (e) {
    registrarErro("notificacoes", "ativar: " + detalheErroPush(e));
    abrirModal(`<h2>Não consegui ativar a notificação</h2>
      <p class="sub">O serviço de notificação do seu celular recusou o cadastro agora. Isso costuma se resolver assim:</p>
      <ol style="text-align:left;line-height:1.7">
        <li>Confira se o <strong>Chrome</strong> e os <strong>Serviços do Google Play</strong> estão atualizados na Play Store</li>
        <li>Nos ajustes do celular, permita notificações para o Chrome</li>
        <li>Feche e abra o site de novo e toque em ativar outra vez</li>
      </ol>
      <p class="sub">Enquanto isso, os recados continuam aparecendo aqui no site e no aplicativo.</p>
      <button class="btn-principal" onclick="fecharModal()">Entendi</button>`);
  }
}
async function desativarNotificacoes() {
  try {
    const registro = await navigator.serviceWorker.ready;
    const assinatura = await registro.pushManager.getSubscription();
    if (assinatura) {
      const id = (await sha256(assinatura.endpoint)).slice(0, 40);
      try { await dbDelete(`assinaturasPush/${id}`); } catch (e) {}
      await assinatura.unsubscribe();
    }
  } catch (e) {}
  LS.del("notifAtiva"); LS.del("notifDispensadoEm"); LS.del("notifQuerAtivar");
  toast("Notificações desativadas neste aparelho.");
  mostrarAvisoNotif();
}
/* Se a pessoa já permitiu, mantém a assinatura salva/atualizada na central
   (ex.: trocou de cidade) sem pedir nada de novo. */
async function sincronizarAssinaturaPush() {
  if (DEMO || !pushSuportado() || Notification.permission !== "granted" || !S.user || !S.perfil) return;
  try {
    const registro = await navigator.serviceWorker.ready;
    let assinatura = await registro.pushManager.getSubscription();
    /* Permissão já dada mas assinatura nunca criada (falha anterior no
       aparelho): tenta assinar de novo sozinho ao abrir o site. */
    if (!assinatura && LS.get("notifQuerAtivar", false)) {
      try { assinatura = await assinarPush(); }
      catch (e) { registrarErro("notificacoes", "reativar sozinho: " + detalheErroPush(e)); }
    }
    if (assinatura) await salvarAssinaturaPush(assinatura);
  } catch (e) {}
}
function mostrarAvisoNotif() {
  const caixa = $("#aviso-notif");
  if (!caixa) return;
  const dispensadoEm = LS.get("notifDispensadoEm", 0);
  const dispensadoRecente = dispensadoEm && (Date.now() - dispensadoEm < 30 * 24 * 3600e3);
  const ativa = pushSuportado() && Notification.permission === "granted" && LS.get("notifAtiva", false);
  if (ativa || dispensadoRecente) { caixa.hidden = true; caixa.innerHTML = ""; return; }
  let passos = "", botoes = "";
  if (ehIOS() && !instaladoNaTela()) {
    passos = `<p>No <strong>iPhone</strong>, para receber a notificação é preciso adicionar o site à tela inicial primeiro:</p>
      <ol><li>Toque no botão <strong>Compartilhar</strong> (quadradinho com seta para cima)</li>
      <li>Toque em <strong>“Adicionar à Tela de Início”</strong> e confirme</li>
      <li>Abra o <strong>Esportes FJU</strong> pelo ícone novo e toque em <strong>Permitir notificações</strong></li></ol>`;
  } else if (ehAndroid() && !instaladoNaTela()) {
    passos = `<p>Para receber os recados mesmo com o site fechado, adicione o Esportes FJU à tela inicial do celular:</p>
      <ol><li>Toque nos <strong>três pontinhos</strong> do navegador</li>
      <li>Toque em <strong>“Adicionar à tela inicial”</strong> ou <strong>“Instalar aplicativo”</strong></li>
      <li>Depois toque em <strong>Permitir notificações</strong> aqui embaixo</li></ol>`;
    if (promptInstalar) botoes += `<button class="btn claro" id="notif-instalar">Adicionar à tela inicial</button>`;
  } else if (!instaladoNaTela()) {
    passos = `<p>Adicione o Esportes FJU à tela inicial do celular (nos três pontinhos do navegador, “Adicionar à tela inicial”) e permita as notificações para receber os recados novos.</p>`;
  }
  if (pushSuportado() && !(ehIOS() && !instaladoNaTela())) {
    botoes += `<button class="btn" id="notif-permitir">🔔 Permitir notificações</button>`;
  }
  caixa.innerHTML = `
    <strong>🔔 Quer receber os recados no celular?</strong>
    <p>Se você quiser receber notificação do nosso site, adicione o Esportes FJU à tela inicial do seu celular e permita as notificações. Assim, quando o líder mandar um recado novo, ele chega no seu celular mesmo com o site fechado.</p>
    ${passos}
    <div class="linha-botoes">${botoes}<button class="btn branco" id="notif-agora-nao">Agora não</button></div>`;
  caixa.hidden = false;
  const bp = $("#notif-permitir"); if (bp) bp.onclick = ativarNotificacoes;
  const bi = $("#notif-instalar");
  if (bi) bi.onclick = async () => { try { promptInstalar.prompt(); const r = await promptInstalar.userChoice; if (r.outcome === "accepted") LS.set("notifInstalado", true); } catch (e) {} promptInstalar = null; mostrarAvisoNotif(); };
  $("#notif-agora-nao").onclick = () => { LS.set("notifDispensadoEm", Date.now()); caixa.hidden = true; };
}

/* ---------------- início do site ---------------- */
async function iniciar() {
  aplicarVersaoBaixar();
  /* Entrada rápida (v1.9): intro curta (700 ms, pula ao tocar) e o site
     carrega em paralelo atrás dela — a intro não soma com o tempo de
     login/central, e o cartão "Também tem o aplicativo!" é só um cartão
     no fim da página, sem bloquear nem atrasar a entrada. */
  const fill = $("#barrinha-fill");
  requestAnimationFrame(() => fill.style.width = "100%");
  let resolverIntro;
  const esperaIntro = new Promise(r => {
    resolverIntro = r;
    setTimeout(r, PARAMS.has("semintro") ? 60 : 400);
  });
  const intro = $("#intro");
  if (intro) intro.addEventListener("click", () => resolverIntro(), { once: true });
  let introEscondida = false;
  const esconderIntro = () => {
    if (introEscondida) return;
    introEscondida = true;
    $("#app").hidden = false;
    const i = $("#intro");
    if (i) { i.style.opacity = "0"; setTimeout(() => i.remove(), 200); }
  };
  esperaIntro.then(esconderIntro);
  tela.innerHTML = `<div class="carregando">Entrando…</div>`;
  const codigoTime = PARAMS.get("time"), regiaoLink = PARAMS.get("regiao");
  if (codigoTime) {
    S.pendenteTime = { codigo: codigoTime.toUpperCase(), regiaoId: regiaoLink || "",
      regiaoNome: regiaoLink === ID_CAPITAL ? NOME_CAPITAL : "" };
  }
  if (DEMO) {
    demoSeed();
    if (PARAMS.has("entrar")) { LS.set("entradaPendente", { nome: "Caio Almeida", regiaoNome: NOME_CAPITAL, regiaoId: ID_CAPITAL }); }
    S.user = { uid: "demo-dono", email: "dono@exemplo.com", photoURL: "" };
    if (PARAMS.has("entrada")) telaEntrada();
    else await depoisDoLogin();
    if (PARAMS.get("tela") === "admin") { S.papel = "dono"; telaAdmin(); }
    if (PARAMS.get("tela") === "inscricao") telaCapitao("Futsal", "masculino");
    if (PARAMS.get("tela") === "genero") telaEscolhaGenero("Futsal");
    if (PARAMS.get("tela") === "individual") telaIndividual("Natação", "feminino");
    if (PARAMS.get("tela") === "adms") telaAdms();
    if (PARAMS.get("tela") === "inscricoes") telaInscricoesAdm(null);
    if (PARAMS.get("tela") === "dono") telaDono();
    return;
  }
  firebase.initializeApp(window.FIREBASE_CONFIG);
  auth = firebase.auth();
  db = firebase.firestore();
  try { await comTimeout(auth.getRedirectResult(), 2500, null); } catch (e) {
    registrarErro("entrada", "retorno do login: " + (e.code || "") + " " + (e.message || e));
  }
  let primeira = true;
  auth.onAuthStateChanged(async user => {
    if (primeira) {
      primeira = false;
      enviarErros().catch(() => {});
    }
    if (user) {
      if (!S.user || S.user.uid !== user.uid) {
        S.user = { uid: user.uid, email: user.email, photoURL: user.photoURL };
        await depoisDoLogin();
      }
    } else if (!S.user) {
      telaEntrada(); mostrarAvisoNotif();
    }
  });
  registrarServiceWorker();
}

/* Site sempre atualizado: registra, força a conferência de versão nova a
   cada abertura e, quando ela assume, recarrega uma vez sozinho — ninguém
   fica preso na cópia velha guardada no celular. */
function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  let recarregando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (recarregando) return;
    try {
      if (sessionStorage.getItem("fju-sw-recarregou") === VERSAO_SITE) return;
      sessionStorage.setItem("fju-sw-recarregou", VERSAO_SITE);
    } catch (e) { /* sem sessionStorage, recarrega mesmo assim uma vez */ }
    recarregando = true;
    location.reload();
  });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
    reg.update().catch(() => {});
    reg.addEventListener("updatefound", () => {
      const novo = reg.installing;
      if (!novo) return;
      novo.addEventListener("statechange", () => {
        if (novo.state === "installed" && navigator.serviceWorker.controller)
          novo.postMessage({ tipo: "PULAR_ESPERA" });
      });
    });
  }).catch(() => {});
}
iniciar();

/* Baixar o aplicativo: destaque no Android; no iPhone, usar o site mesmo. */
(function(){
  var ua = navigator.userAgent || "";
  var ehIphone = /iPhone|iPad|iPod/i.test(ua);
  if (ehIphone) {
    var caixa = document.getElementById("baixar-app");
    var frase = document.getElementById("baixar-frase");
    if (caixa) caixa.classList.add("iphone");
    if (frase) frase.textContent = "No iPhone você pode usar este site mesmo, igualzinho ao aplicativo. O download abaixo é para Android.";
  }
})();
