"use strict";
/* PDF de inscrições do Esportes FJU — layout idêntico à prévia aprovada
   (previa-pdf-inscricoes.pdf / gerar-previa-pdf.py): A4, margens 15/10/16 mm,
   fundo verde clarinho, cabeçalho e faixas verde escuro arredondados, resumo
   por modalidade, times em cartões brancos e jogadores em duas colunas.
   Geração no navegador com jsPDF (MIT, vendorizado em js/jspdf.umd.min.js,
   licença em js/jspdf.LICENSE.txt). Este arquivo também roda em Node para o
   teste que gera o PDF de exemplo com o mesmo código. */
(function (global) {
  const PT = 25.4 / 72;               // ponto -> mm
  const LARG = 210, ALT = 297;        // A4 em mm
  const MARGEM = 15, FUNDO = 16;
  const UTIL = LARG - 2 * MARGEM;     // 180 mm
  /* A prévia (ReportLab) tem margem superior de 10 mm + padding de moldura
     de 6 pt: o conteúdo começa a 12,12 mm e termina a 278,88 mm. */
  const TOPO = 10 + 6 * (25.4 / 72);
  const LIMITE = ALT - FUNDO - 6 * (25.4 / 72);
  const COR = {
    escuro: [11, 107, 52],            // #0B6B34
    medio: [46, 158, 91],             // #2E9E5B
    claro: [231, 243, 234],           // #E7F3EA (fundo da página)
    circulo: [217, 237, 221],         // #D9EDDE
    cinza: [90, 107, 94],             // #5A6B5E
    vermelho: [192, 57, 43],          // marca de menor de 18
    texto: [22, 48, 30],              // #16301E
    branco: [255, 255, 255],
    linha: [220, 233, 223],           // #DCE9DF
    subtitulo: [217, 237, 221],       // #D9EDDE
  };
  const PADRAO = 6 * PT;              // padding padrão de tabela da prévia (6 pt)

  /* ---------- idade (capitão e jogador, campo "idade" na central) ---------- */
  function idadeValida(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    const n = typeof valor === "number" ? valor : (/^\d{1,3}$/.test(String(valor).trim()) ? parseInt(valor, 10) : NaN);
    return Number.isInteger(n) && n >= 5 && n <= 99 ? n : null;
  }
  function ehMenor(pessoa) {
    const idade = idadeValida(pessoa && pessoa.idade);
    return idade !== null && idade < 18;
  }
  function textoIdade(pessoa) {
    const idade = idadeValida(pessoa && pessoa.idade);
    return idade === null ? "idade não informada" : idade + " anos";
  }

  /* ---------- gênero e modalidade individual (v1.9) ----------
     Antigos sem "genero" contam como masculino. A lista de individuais
     fica embutida aqui também (reserva): vale o campo "individual" da
     modalidade em dados.js quando ele existe. */
  const MODALIDADES_INDIVIDUAIS = ["Jiu-jitsu", "BMX", "Tênis de mesa",
    "Xadrez", "Dama", "Dominó", "Atletismo", "Natação", "Skate"];
  function generoDe(doc) {
    return doc && doc.genero === "feminino" ? "feminino" : "masculino";
  }
  function rotuloGenero(genero) {
    return genero === "feminino" ? "Feminino" : "Masculino";
  }
  function ehModalidadeIndividual(nome, modalidades) {
    const m = (modalidades || []).find(x => x && typeof x === "object" && x.nome === nome);
    if (m && typeof m.individual === "boolean") return m.individual;
    return MODALIDADES_INDIVIDUAIS.includes(nome);
  }

  /* ---------- agrupamento por modalidade + gênero ----------
     Cada grupo: {nome, genero, rotuloGenero, titulo, individual, times,
     inscritos, totalPessoas}. Inscrição individual (individual:true) vira
     pessoa na lista "inscritos" (sem capitão/time); documento antigo de
     time continua time, mesmo em modalidade hoje individual. */
  /* semContatos=true: idade e contato nem entram no agrupamento
     (versão "PDF sem contatos": só nome/modalidade/gênero/time/
     capitão, sem WhatsApp, sem idade e sem selo de menor). */
  function agrupar(times, modalidades, semContatos) {
    const ordem = (modalidades || []).map(m => (typeof m === "string" ? m : m.nome));
    const grupos = new Map();
    for (const t of times || []) {
      if (!t || !t.modalidade) continue;
      const genero = generoDe(t);
      const chave = t.modalidade + "\u0000" + genero;
      if (!grupos.has(chave)) grupos.set(chave, { nome: t.modalidade, genero, docs: [] });
      grupos.get(chave).docs.push(t);
    }
    const posicao = nome => {
      const i = ordem.indexOf(nome);
      return i >= 0 ? i : ordem.length;
    };
    const ordenados = [...grupos.values()].sort((a, b) =>
      posicao(a.nome) - posicao(b.nome) ||
      a.nome.localeCompare(b.nome, "pt-BR") ||
      (a.genero === b.genero ? 0 : a.genero === "masculino" ? -1 : 1));
    return ordenados.map(grupo => {
      const docs = grupo.docs.slice().sort((a, b) =>
        (a.criadoEm || a.atualizadoEm || 0) - (b.criadoEm || b.atualizadoEm || 0) ||
        String(a.nomeTime || (a.capitao && a.capitao.nome) || "")
          .localeCompare(String(b.nomeTime || (b.capitao && b.capitao.nome) || ""), "pt-BR"));
      const pessoa = (p, nomePadrao, capitao) => semContatos
        ? { nome: (p && p.nome) || nomePadrao, capitao }
        : { nome: (p && p.nome) || nomePadrao, idade: p && p.idade,
            contato: (p && p.whats) || "", capitao };
      const inscritos = docs.filter(t => t.individual === true).map(t => ({
        ...pessoa(t.capitao, "Inscrito", false), individual: true,
      }));
      const timesGrupo = docs.filter(t => t.individual !== true).map(t => ({
        nomeTime: t.nomeTime || "Time sem nome",
        jogadores: [
          pessoa(t.capitao, "Capitão", true),
          ...(t.jogadores || []).map(j => pessoa(j, "Jogador", false)),
        ],
      }));
      const totalPessoas = inscritos.length +
        timesGrupo.reduce((a, t) => a + t.jogadores.length, 0);
      return {
        nome: grupo.nome, genero: grupo.genero,
        rotuloGenero: rotuloGenero(grupo.genero),
        titulo: grupo.nome + " — " + rotuloGenero(grupo.genero),
        individual: ehModalidadeIndividual(grupo.nome, modalidades) ||
          (inscritos.length > 0 && timesGrupo.length === 0),
        times: timesGrupo, inscritos, totalPessoas,
      };
    });
  }

  /* Símbolo da modalidade como SVG (mesmo desenho de js/dados.js) dentro do
     círculo verde clarinho, igual à prévia: círculo r=108 em 220 e desenho
     reduzido com translate(24,24) scale(0.78). */
  function svgSimbolo(modalidade) {
    const interno = String((modalidade && modalidade.svg) || "")
      .replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
    return '<svg xmlns="http://www.w3.org/2000/svg" width="330" height="330" viewBox="0 0 220 220">' +
      '<circle cx="110" cy="110" r="108" fill="#D9EDDE"/>' +
      '<g transform="translate(24,24) scale(0.78)">' + interno + "</g></svg>";
  }

  /* ---------- desenho (medidas em mm, fontes em pt, como na prévia) ---------- */
  function fonte(doc, estilo, tamanho, cor) {
    doc.setFont("helvetica", estilo);
    doc.setFontSize(tamanho);
    doc.setTextColor(cor[0], cor[1], cor[2]);
  }
  /* Quebra sem estourar: nome longo (inclusive palavra única sem
     espaço) é partido em pedaços que cabem na largura — nenhuma
     linha passa da margem. */
  function quebrar(doc, texto, estilo, tamanho, largura) {
    fonte(doc, estilo, tamanho, COR.texto);
    const bruto = String(texto ?? "").replace(/\s+/g, " ").trim();
    if (!bruto) return [""];
    const larguraMax = Math.max(4, largura);
    const cabe = t => doc.getTextWidth(t) <= larguraMax;
    const linhasQuebradas = [];
    let atual = "";
    const empurrar = () => { if (atual) { linhasQuebradas.push(atual); atual = ""; } };
    for (const palavra of bruto.split(" ")) {
      let resto = palavra;
      while (resto) {
        const tentativa = atual ? atual + " " + resto : resto;
        if (cabe(tentativa)) { atual = tentativa; resto = ""; break; }
        if (atual) { empurrar(); continue; }
        /* palavra sozinha maior que a linha: corta no maior pedaço */
        let corte = resto.length;
        while (corte > 1 && !cabe(resto.slice(0, corte))) corte--;
        linhasQuebradas.push(resto.slice(0, corte));
        resto = resto.slice(corte);
      }
    }
    empurrar();
    return linhasQuebradas.length ? linhasQuebradas : [""];
  }
  /* Linha de base como na prévia: primeira linha em topo + tamanho da
     fonte, seguintes espaçadas pelo leading. */
  function linhas(doc, lista, x, topo, estilo, tamanho, leading, cor, alinhamento) {
    fonte(doc, estilo, tamanho, cor);
    lista.forEach((linha, i) => {
      doc.text(linha, x, topo + tamanho * PT + i * leading * PT,
               alinhamento ? { align: alinhamento } : undefined);
    });
    return lista.length * leading * PT;
  }
  function fundoPagina(doc) {
    doc.setFillColor(COR.claro[0], COR.claro[1], COR.claro[2]);
    doc.rect(0, 0, LARG, ALT, "F");
  }
  function novaPagina(doc) {
    doc.addPage("a4", "portrait");
    fundoPagina(doc);
    return TOPO;
  }
  /* Espaçador como na prévia: se não couber no fim da página, ele passa
     para o topo da página seguinte (é o que desloca a faixa na página 2). */
  function espaco(doc, y, mm) {
    return y + mm > LIMITE ? novaPagina(doc) + mm : y + mm;
  }

  /* dados.semContatos=true gera a versão sem WhatsApp, sem idade e
     sem selo de menor (só nome/modalidade/gênero/time/capitão), com
     o aviso discreto "sem contatos" no subtítulo, no rodapé e no
     título do documento. */
  function gerar(dados, JsPDF) {
    const semContatos = !!(dados && dados.semContatos);
    const grupos = dados.modalidades || [];
    const totalTimes = grupos.reduce((s, g) => s + (g.times || []).length, 0);
    const totalJog = grupos.reduce((s, g) => s + (g.totalPessoas != null ? g.totalPessoas
      : (g.inscritos || []).length +
        (g.times || []).reduce((a, t) => a + t.jogadores.length, 0)), 0);
    const totalModalidades = new Set(grupos.map(g => g.nome)).size;
    const doc = new JsPDF({ unit: "mm", format: "a4", orientation: "portrait",
                            compress: true });
    /* v2.0: dados estruturados do torneio nos metadados (só nome do
       time, modalidade, gênero e região — sem WhatsApp e sem idade
       de ninguém, nas duas versões), para a importação do sorteio
       ler os times sem erro. PDFs antigos sem isto continuam lidos
       pelo texto. */
    const timesTorneio = grupos.flatMap(g => (g.times || []).map(t => ({
      nome: t.nomeTime, modalidade: g.nome,
      genero: g.genero || "masculino", regiao: dados.cidade || "",
    })));
    let marcadorTorneio = "";
    try {
      const json = JSON.stringify({ regiao: dados.cidade || "", times: timesTorneio });
      const bytes = new TextEncoder().encode(json);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 32768)
        bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
      marcadorTorneio = "FJU_TORNEIO_V1:" + btoa(bin);
    } catch (e) { /* sem marcador, a leitura pelo texto continua valendo */ }
    dados.embutidoTorneio = !!marcadorTorneio; // quem chama avisa se faltar
    doc.setProperties({
      title: "Inscrições — Esportes FJU" + (semContatos ? " (sem contatos)" : ""),
      author: "Esportes FJU", keywords: marcadorTorneio });
    fundoPagina(doc);
    let y = TOPO;

    /* ---- cabeçalho: logo 26 mm + título/cidade/data/totais ---- */
    const titulo = quebrar(doc, "Inscrições — Esportes FJU", "bold", 26, UTIL - 32 - PADRAO - 5);
    const sub1 = quebrar(doc, dados.cidade + "  •  " + dados.data +
      (semContatos ? "  •  sem contatos" : ""), "normal", 12.5, UTIL - 32 - PADRAO - 5);
    const sub2 = quebrar(doc, totalJog + (totalJog === 1 ? " pessoa inscrita" : " pessoas inscritas") +
      (totalTimes ? " em " + totalTimes + (totalTimes === 1 ? " time" : " times") : "") +
      ", em " + totalModalidades +
      (totalModalidades === 1 ? " modalidade" : " modalidades") +
      " (masculino e feminino separados)",
      "normal", 12.5, UTIL - 32 - PADRAO - 5);
    const altTextoCab = (titulo.length * 30 + (sub1.length + sub2.length) * 16) * PT;
    const altCab = Math.max(26, altTextoCab) + 10;
    doc.setFillColor(COR.escuro[0], COR.escuro[1], COR.escuro[2]);
    doc.roundedRect(MARGEM, y, UTIL, altCab, 6 * PT, 6 * PT, "F");
    if (dados.logo) doc.addImage(dados.logo, "PNG", MARGEM + 5, y + (altCab - 26) / 2, 26, 26);
    let ty = y + (altCab - altTextoCab) / 2;
    ty += linhas(doc, titulo, MARGEM + 32 + PADRAO, ty, "bold", 26, 30, COR.branco);
    ty += linhas(doc, sub1, MARGEM + 32 + PADRAO, ty, "normal", 12.5, 16, COR.subtitulo);
    linhas(doc, sub2, MARGEM + 32 + PADRAO, ty, "normal", 12.5, 16, COR.subtitulo);
    y = espaco(doc, y + altCab, 5);

    /* ---- resumo por modalidade ---- */
    if (y + 18 * PT + 2.5 + 10 > LIMITE) y = novaPagina(doc);
    y = espaco(doc, y + linhas(doc, ["Resumo por modalidade"], MARGEM + PADRAO, y, "bold", 15, 18, COR.escuro), 2.5);
    const colunas = [UTIL * 0.55, UTIL * 0.2, UTIL * 0.25];
    const linhasResumo = [
      { cab: true, celulas: ["Modalidade", "Times", "Jogadores"] },
      ...grupos.map(g => ({ celulas: [g.titulo || g.nome,
        (g.times || []).length ? String(g.times.length)
          : (g.inscritos || []).length ? "Individual" : "0",
        String(g.totalPessoas != null ? g.totalPessoas
          : (g.inscritos || []).length +
            (g.times || []).reduce((a, t) => a + t.jogadores.length, 0))] })),
      { total: true, celulas: ["Total", String(totalTimes), String(totalJog)] },
    ].map(l => {
      const tamanho = l.cab ? 11 : 11.5, leading = l.cab ? 14 : 15;
      const textos = l.celulas.map((c, i) =>
        quebrar(doc, c, l.cab || l.total || i > 0 ? "bold" : "normal", tamanho, colunas[i] - 8));
      return { ...l, tamanho, leading, textos,
               altura: Math.max(...textos.map(t => t.length)) * leading * PT + 5.2 };
    });
    let i = 0;
    while (i < linhasResumo.length) {
      const segmento = [];
      let altSeg = 0;
      while (i < linhasResumo.length && y + altSeg + linhasResumo[i].altura <= LIMITE) {
        segmento.push(linhasResumo[i]); altSeg += linhasResumo[i].altura; i++;
      }
      if (!segmento.length) { y = novaPagina(doc); continue; }
      doc.saveGraphicsState();
      doc.roundedRect(MARGEM, y, UTIL, altSeg, 5 * PT, 5 * PT, null);
      doc.clip();
      doc.discardPath();
      let ry = y;
      segmento.forEach((l, idx) => {
        const corFundo = l.cab ? COR.escuro : l.total ? COR.circulo : COR.branco;
        doc.setFillColor(corFundo[0], corFundo[1], corFundo[2]);
        doc.rect(MARGEM, ry, UTIL, l.altura, "F");
        if (!l.cab && !l.total && !(idx === segmento.length - 1 && i >= linhasResumo.length)) {
          doc.setDrawColor(COR.circulo[0], COR.circulo[1], COR.circulo[2]);
          doc.setLineWidth(0.6 * PT);
          doc.line(MARGEM, ry + l.altura, MARGEM + UTIL, ry + l.altura);
        }
        let cx = MARGEM;
        l.textos.forEach((texto, c) => {
          const estilo = l.cab || l.total || c > 0 ? "bold" : "normal";
          const cor = l.cab ? COR.branco : COR.texto;
          if (c === 0 && !l.cab) linhas(doc, texto, cx + 4, ry + 2.6, estilo, l.tamanho, l.leading, cor);
          else linhas(doc, texto, cx + colunas[c] / 2, ry + 2.6, estilo, l.tamanho, l.leading, cor, "center");
          cx += colunas[c];
        });
        ry += l.altura;
      });
      doc.restoreGraphicsState();
      y += altSeg;
      if (i < linhasResumo.length) y = novaPagina(doc);
    }
    y = espaco(doc, y, 6);

    /* ---- seções por modalidade ---- */
    for (const grupo of grupos) {
      const timesGrupo = grupo.times || [], inscritos = grupo.inscritos || [];
      const qtd = grupo.totalPessoas != null ? grupo.totalPessoas
        : inscritos.length + timesGrupo.reduce((a, t) => a + t.jogadores.length, 0);
      const soIndividual = inscritos.length > 0 && timesGrupo.length === 0;
      if (LIMITE - y < 75) y = novaPagina(doc);   // CondPageBreak(75mm) da prévia
      const nomeMod = quebrar(doc, grupo.titulo || grupo.nome, "bold", 19, UTIL - 23 - PADRAO - PADRAO);
      const partesQtd = [qtd + (soIndividual
        ? (qtd === 1 ? " inscrito" : " inscritos")
        : (qtd === 1 ? " jogador" : " jogadores"))];
      if (timesGrupo.length) partesQtd.push(timesGrupo.length +
        (timesGrupo.length === 1 ? " time" : " times"));
      if (soIndividual) partesQtd.push("inscrição individual, sem capitão");
      else if (inscritos.length) partesQtd.push(inscritos.length +
        (inscritos.length === 1 ? " inscrição individual" : " inscrições individuais"));
      const qtdMod = quebrar(doc, partesQtd.join("  •  "),
        "normal", 11.5, UTIL - 23 - PADRAO - PADRAO);
      const altTextoFaixa = (nomeMod.length * 22 + qtdMod.length * 15) * PT;
      const altFaixa = Math.max(17, altTextoFaixa) + 6;
      doc.setFillColor(COR.escuro[0], COR.escuro[1], COR.escuro[2]);
      doc.roundedRect(MARGEM, y, UTIL, altFaixa, 6 * PT, 6 * PT, "F");
      const simbolo = dados.simbolos &&
        (dados.simbolos[grupo.nome] || dados.simbolos[grupo.titulo]);
      if (simbolo) doc.addImage(simbolo, "PNG", MARGEM + 4, y + (altFaixa - 17) / 2, 17, 17);
      let fy = y + (altFaixa - altTextoFaixa) / 2;
      fy += linhas(doc, nomeMod, MARGEM + 23 + PADRAO, fy, "bold", 19, 22, COR.branco);
      linhas(doc, qtdMod, MARGEM + 23 + PADRAO, fy, "normal", 11.5, 15, COR.subtitulo);
      y = espaco(doc, y + altFaixa, 4);

      if (inscritos.length) {
        y = espaco(doc, cartaoTime(doc, { nomeTime: "Lista de inscritos",
          jogadores: inscritos, individual: true }, y, semContatos), 4.5);
      }
      for (const time of timesGrupo)
        y = espaco(doc, cartaoTime(doc, time, y, semContatos), 4.5);
      y = espaco(doc, y, 3);
    }

    /* ---- rodapé em todas as páginas (sem "dados de exemplo") ---- */
    const paginas = doc.getNumberOfPages();
    for (let p = 1; p <= paginas; p++) {
      doc.setPage(p);
      fonte(doc, "normal", 9, COR.cinza);
      doc.text(semContatos ? "Esportes FJU • sem contatos" : "Esportes FJU",
        MARGEM, ALT - 12);
      doc.text("Página " + p, LARG - MARGEM, ALT - 12, { align: "right" });
    }
    return doc;
  }

  /* Cartão branco do time: cabeçalho + jogadores em duas colunas numerados
     (1..metade à esquerda, resto à direita, como na prévia). Com
     semContatos, o detalhe é só o CAPITÃO (sem idade/contato/menor). */
  function cartaoTime(doc, time, y, semContatos) {
    const xCartao = MARGEM + 4, largCartao = UTIL - 8;   // cartão centrado, 172 mm
    const xConteudo = xCartao + 4;                       // padding de 4 mm
    const nomeTime = quebrar(doc, time.nomeTime, "bold", 14.5, UTIL * 0.75);
    const qtdTime = time.jogadores.length + (time.individual
      ? (time.jogadores.length === 1 ? " inscrito" : " inscritos")
      : (time.jogadores.length === 1 ? " jogador" : " jogadores"));
    const altCab = Math.max(nomeTime.length * 17, 13) * PT + 3 * PT + 1;
    const metade = Math.ceil(time.jogadores.length / 2);
    const pares = [];
    for (let k = 0; k < metade; k++) {
      pares.push([time.jogadores[k], time.jogadores[k + metade] || null]);
    }
    const celula = (jog, numero) => {
      if (!jog) return null;
      const nome = quebrar(doc, numero + ". " + jog.nome, "bold", 12, (UTIL - 8) / 2 - 6);
      const detalheBase = semContatos ? (jog.capitao ? "CAPITÃO" : "")
        : textoIdade(jog) + "  •  " + (jog.contato || "contato não informado")
          + (jog.capitao ? "  •  CAPITÃO" : "")
          + (ehMenor(jog) ? "  •  MENOR DE 18" : "");
      const detalhe = detalheBase
        ? quebrar(doc, detalheBase, "normal", 10.5, (UTIL - 8) / 2 - 6)
        : [];
      return { jog, nome, detalhe, detalheBase,
               altura: (nome.length * 15 + detalhe.length * 13.5) * PT };
    };
    const linhasGrade = pares.map((par, k) => {
      const celulas = [celula(par[0], k + 1), celula(par[1], k + metade + 1)];
      return { celulas,
               altura: Math.max(...celulas.map(c => c ? c.altura : 0)) + 3.2 };
    });
    const altGrade = linhasGrade.reduce((s, l) => s + l.altura, 0);
    const alturaTotal = 3.5 + altCab + 3 * PT + 3 * PT + altGrade + 3;

    const desenharCabecalho = topo => {
      linhas(doc, nomeTime, xConteudo, topo + 3.5 + 3 * PT, "bold", 14.5, 17, COR.escuro);
      const topoQtd = topo + 3.5 + 3 * PT +
        Math.max(0, (nomeTime.length * 17 * PT - 13 * PT) / 2);
      linhas(doc, [qtdTime], xConteudo + UTIL * 0.75, topoQtd, "normal", 10.5, 13, COR.cinza);
      return topo + 3.5 + altCab + 3 * PT + 3 * PT;
    };
    const desenharLinha = (linha, topo, ultima) => {
      linha.celulas.forEach((c, col) => {
        if (!c) return;
        const x = xConteudo + col * ((UTIL - 8) / 2);
        let cy = topo + 1.6;
        cy += linhas(doc, c.nome, x, cy, "bold", 12, 15, COR.texto);
        c.detalhe.forEach((texto, li) => {
          const base = cy + 10.5 * PT + li * 13.5 * PT;
          // CAPITÃO em verde e MENOR DE 18 em vermelho, o resto em cinza
          const marcas = [["CAPITÃO", COR.medio], ["MENOR DE 18", COR.vermelho]];
          let resto = texto, cx = x;
          while (resto) {
            let achou = null;
            for (const [marca, cor] of marcas) {
              const pos = resto.indexOf(marca);
              if (pos >= 0 && (!achou || pos < achou.pos)) achou = { marca, cor, pos };
            }
            if (!achou) {
              fonte(doc, "normal", 10.5, COR.cinza);
              doc.text(resto, cx, base);
              break;
            }
            if (achou.pos > 0) {
              const antes = resto.slice(0, achou.pos);
              fonte(doc, "normal", 10.5, COR.cinza);
              doc.text(antes, cx, base);
              cx += doc.getTextWidth(antes);
            }
            fonte(doc, "bold", 10.5, achou.cor);
            doc.text(achou.marca, cx, base);
            cx += doc.getTextWidth(achou.marca);
            resto = resto.slice(achou.pos + achou.marca.length);
          }
        });
      });
      if (!ultima) {
        doc.setDrawColor(COR.linha[0], COR.linha[1], COR.linha[2]);
        doc.setLineWidth(0.5 * PT);
        doc.line(xConteudo, topo + linha.altura, xCartao + largCartao, topo + linha.altura);
      }
    };
    const fundoCartao = (topo, altura) => {
      doc.setFillColor(COR.branco[0], COR.branco[1], COR.branco[2]);
      doc.roundedRect(xCartao, topo, largCartao, altura, 6 * PT, 6 * PT, "F");
    };

    if (y + alturaTotal <= LIMITE || alturaTotal > LIMITE - TOPO && y === TOPO) {
      if (y + alturaTotal > LIMITE && alturaTotal <= LIMITE - TOPO) y = novaPagina(doc);
    } else if (alturaTotal <= LIMITE - TOPO) {
      y = novaPagina(doc);
    }
    if (y + alturaTotal <= LIMITE) {
      fundoCartao(y, alturaTotal);
      let gy = desenharCabecalho(y);
      linhasGrade.forEach((linha, idx) => {
        desenharLinha(linha, gy, idx === linhasGrade.length - 1);
        gy += linha.altura;
      });
      return y + alturaTotal;
    }
    /* Time maior que uma página: continua em cartões nas páginas seguintes. */
    let restante = linhasGrade.slice();
    let primeiro = true;
    while (restante.length) {
      const altCabecalho = primeiro ? 3.5 + altCab + 6 * PT : 3.5;
      const cabem = [];
      let alt = altCabecalho + 3;
      while (restante.length && y + alt + restante[0].altura <= LIMITE) {
        alt += restante[0].altura;
        cabem.push(restante.shift());
      }
      if (!cabem.length) { y = novaPagina(doc); continue; }
      fundoCartao(y, alt);
      let gy = primeiro ? desenharCabecalho(y) : y + 3.5;
      cabem.forEach((linha, idx) => {
        desenharLinha(linha, gy, !restante.length && idx === cabem.length - 1);
        gy += linha.altura;
      });
      y += alt;
      primeiro = false;
      if (restante.length) y = novaPagina(doc);
    }
    return y;
  }


  /* PDF final do torneio (v2.3): participantes/times de cada
     modalidade, passo a passo das rodadas com ganhadores e campeão em
     destaque — mesmo visual do PDF de inscrições. dados:
     {cidade, data, logo, abas:[{modalidade, genero, times:[{id,nome,
     regiao,jogadores:[{nome,capitao}]}], rodadas:[[{a,b,vencedor,folga,
     repescagem}]], campeao}]}. Sem WhatsApp de ninguém. */
  function gerarTorneio(dados, JsPDF) {
    const doc = new JsPDF({ unit: "mm", format: "a4",
                            orientation: "portrait", compress: true });
    doc.setProperties({ title: "Torneio — Esportes FJU",
                        author: "Esportes FJU" });
    const OURO = [245, 183, 49];
    fundoPagina(doc);
    let y = TOPO;
    const garantir = altura => { if (y + altura > LIMITE && y > TOPO) y = novaPagina(doc); };
    const bloco = (texto, estilo, tamanho, leading, cor, x) => {
      const lista = quebrar(doc, texto, estilo, tamanho, UTIL - (x ? x - MARGEM : 0));
      garantir(lista.length * leading * PT + 2);
      y += linhas(doc, lista, x || MARGEM, y, estilo, tamanho, leading, cor) + 2;
    };

    const abas = dados.abas || [];
    const totalTimes = abas.reduce((s, a) => s + (a.times || []).length, 0);
    const altCab = 36;
    doc.setFillColor(COR.escuro[0], COR.escuro[1], COR.escuro[2]);
    doc.roundedRect(MARGEM, y, UTIL, altCab, 6 * PT, 6 * PT, "F");
    if (dados.logo) doc.addImage(dados.logo, "PNG", MARGEM + 5, y + 5, 26, 26);
    let ty = y + 6;
    ty += linhas(doc, quebrar(doc, "Torneio — Esportes FJU", "bold", 25, UTIL - 37),
      MARGEM + 32, ty, "bold", 25, 29, COR.branco);
    ty += linhas(doc, quebrar(doc, "Resultado final  •  " + (dados.cidade || "")
      + "  •  " + (dados.data || ""), "normal", 12.5, UTIL - 37),
      MARGEM + 32, ty, "normal", 12.5, 16, COR.subtitulo);
    linhas(doc, quebrar(doc, totalTimes + (totalTimes === 1
      ? " time participante" : " times participantes") + ", em " + abas.length
      + (abas.length === 1 ? " modalidade" : " modalidades"),
      "normal", 12.5, UTIL - 37), MARGEM + 32, ty, "normal", 12.5, 16, COR.subtitulo);
    y = espaco(doc, y + altCab, 6);

    for (const aba of abas) {
      const porId = id => (aba.times || []).find(t => t.id === id)
        || { nome: "Time removido", regiao: "" };
      const tituloAba = quebrar(doc,
        aba.modalidade + " — " + rotuloGenero(aba.genero),
        "bold", 18, UTIL - 10);
      const altFaixaAba = Math.max(15, tituloAba.length * 22 * PT + 7);
      garantir(altFaixaAba + 4);
      doc.setFillColor(COR.escuro[0], COR.escuro[1], COR.escuro[2]);
      doc.roundedRect(MARGEM, y, UTIL, altFaixaAba, 6 * PT, 6 * PT, "F");
      linhas(doc, tituloAba, MARGEM + 5, y + 3.5, "bold", 18, 22, COR.branco);
      y = espaco(doc, y + altFaixaAba, 4);

      if (aba.campeao) {
        const campeao = porId(aba.campeao);
        const nomeCampeao = quebrar(doc,
          String(campeao.nome || "").toUpperCase(), "bold", 22, UTIL - 10);
        const regiaoCampeao = campeao.regiao
          ? quebrar(doc, campeao.regiao, "normal", 12, UTIL - 10) : [];
        const altCampeao = 8 + nomeCampeao.length * 26 * PT
          + regiaoCampeao.length * 15 * PT + 4;
        garantir(altCampeao + 5);
        doc.setFillColor(OURO[0], OURO[1], OURO[2]);
        doc.roundedRect(MARGEM, y, UTIL, altCampeao, 8 * PT, 8 * PT, "F");
        let cy = y + 2;
        cy += linhas(doc, ["CAMPEÃO"], LARG / 2, cy, "normal", 20, 24, COR.texto, "center");
        cy += linhas(doc, nomeCampeao, LARG / 2, cy, "bold", 22, 26, COR.texto, "center");
        if (regiaoCampeao.length)
          linhas(doc, regiaoCampeao, LARG / 2, cy, "normal", 12, 15, COR.texto, "center");
        y = espaco(doc, y + altCampeao, 5);
      }

      bloco("Participantes (" + (aba.times || []).length + ")", "bold", 15, 18, COR.escuro);
      for (const time of aba.times || []) {
        const nomeTimePdf = quebrar(doc, time.nome + (time.id === aba.campeao
          ? "  (campeão)" : ""), "bold", 13.5, UTIL * 0.62);
        const regiaoTimePdf = time.regiao
          ? quebrar(doc, time.regiao, "normal", 11, UTIL * 0.3) : [];
        const altCartaoTime = Math.max(10.5,
          Math.max(nomeTimePdf.length * 16, regiaoTimePdf.length * 14) * PT + 5);
        garantir(altCartaoTime + 2);
        doc.setFillColor(COR.branco[0], COR.branco[1], COR.branco[2]);
        doc.roundedRect(MARGEM, y, UTIL, altCartaoTime, 5 * PT, 5 * PT, "F");
        linhas(doc, nomeTimePdf, MARGEM + 4, y + 2.5, "bold", 13.5, 16, COR.texto);
        if (regiaoTimePdf.length)
          linhas(doc, regiaoTimePdf, MARGEM + UTIL - 4, y + 2.5,
            "normal", 11, 14, COR.cinza, "right");
        y += altCartaoTime + 1.5;
        const nomes = (time.jogadores || []).filter(j => j && j.nome)
          .map(j => j.nome + (j.capitao ? " (capitão)" : "")).join(", ");
        if (nomes) bloco("Jogadores: " + nomes, "normal", 11, 14, COR.cinza);
      }
      y = espaco(doc, y, 3);

      const rodadas = aba.rodadas || [];
      if (rodadas.length) {
        bloco("Passo a passo das rodadas", "bold", 15, 18, COR.escuro);
        let numeroJogo = 0;
        rodadas.forEach((rodada, r) => {
          const ehFinal = rodada.length === 1 && !rodada[0].folga
            && rodada[0].a && rodada[0].b && r > 0
            && (aba.campeao || r === rodadas.length - 1);
          bloco(ehFinal ? "Final" : (r + 1) + "ª rodada",
            "bold", 13.5, 17, COR.medio);
          for (const jogo of rodada) {
            if (jogo.folga || !jogo.b) {
              bloco("• " + porId(jogo.a).nome + " — folga, avançou direto",
                "normal", 12, 15, COR.texto);
              continue;
            }
            numeroJogo++;
            bloco("Jogo " + numeroJogo + ": " + porId(jogo.a).nome
              + (jogo.pontosA != null ? " " + jogo.pontosA : "") + " × "
              + (jogo.pontosB != null ? jogo.pontosB + " " : "")
              + porId(jogo.b).nome + (jogo.repescagem ? " (repescagem)" : ""),
              "normal", 12.5, 16, COR.texto);
            if (jogo.vencedor)
              bloco("Ganhador: " + porId(jogo.vencedor).nome,
                "bold", 12.5, 16, COR.escuro, MARGEM + 6);
            else
              bloco("Aguardando o ganhador", "normal", 12, 15, COR.cinza,
                MARGEM + 6);
          }
        });
      }
      y = espaco(doc, y, 6);
    }

    const paginas = doc.getNumberOfPages();
    for (let p = 1; p <= paginas; p++) {
      doc.setPage(p);
      fonte(doc, "normal", 9, COR.cinza);
      doc.text("Esportes FJU — Torneio", MARGEM, ALT - 12);
      doc.text("Página " + p, LARG - MARGEM, ALT - 12, { align: "right" });
    }
    return doc;
  }

  const api = { gerar, gerarTorneio, agrupar, svgSimbolo, idadeValida, textoIdade, ehMenor,
                generoDe, rotuloGenero, ehModalidadeIndividual, MODALIDADES_INDIVIDUAIS };
  global.PdfInscricoes = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
