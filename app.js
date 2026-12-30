/* posts-<cliente> · app de aprovação (modelo da skill app-aprovacao, v2 de 19/12/2026, a partir do app da Sife).
   Feed, carrossel, reels gravados pelo cliente (capa + roteiro prévio + roteiro oficial em áudio), destaques (capa + stories) e Chat.
   TROCAR ao copiar: CHAVE, CLIENTE, QUEM (chave 'cliente'), os textos do chat e o ENVIO_URL depois do Apps Script.
   Sem ENVIO_URL os pedidos ficam só neste aparelho; com o URL do Apps Script vão para a planilha e o Drive. */
const ENVIO_URL = 'https://script.google.com/macros/s/AKfycby1JNQbGw8z6lAjxao0MWyAqR8Ps_k45TO636QEA7T8W2LgOiq-QiJFrgWaju5s085cAQ/exec';
const CHAVE = 'posts-studioluz-v1';
const CLIENTE = 'Mari';
const EQUIPE = ['Letícia'];  // quem é da StudioLuz (histórico em cinza; o resto aparece na cor do cliente)
const CHAVE_NOME = CHAVE + '-nome';
/* o nome é perguntado a cada vez que o link é aberto (vale para a aba aberta); o último fica sugerido */
let NOME = (() => { try { return sessionStorage.getItem(CHAVE_NOME) || ''; } catch { return ''; } })();
const autorDe = (a) => a.autor || CLIENTE;
const classeDe = (quem) => (EQUIPE.includes(quem) ? '' : 'cliente');
const NOMES = { planejado: 'planejado', standby: 'stand-by', ajuste_pedido: 'ajuste pedido', ajustado: 'ajustado', aprovado: 'aprovado', no_ar: 'no ar' };
const QUEM = { mari: '', cliente: 'reels' };
const ICONES = {
  carrossel: 'M19 3H9a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2ZM5 7H4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2h11a1 1 0 0 0 1-1v-1H7a2 2 0 0 1-2-2V7Z',
  reels: 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm6 6.2v6.6a.5.5 0 0 0 .76.43l5.4-3.3a.5.5 0 0 0 0-.86l-5.4-3.3a.5.5 0 0 0-.76.43Z'
};
let D = null, aba = 'feed', aberto = null, gravacao = null;

const $ = (s) => document.querySelector(s);
function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f);
  return e;
}
function svg(tipo) {
  if (!ICONES[tipo]) return null;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icone');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONES[tipo]); s.append(p); return s;
}
const dataCurta = (iso) => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
const fmtT = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
function lerT(txt) {
  const m = String(txt).trim().match(/^(?:(\d+):)?(\d+)$/); if (!m) return null;
  return (m[1] ? +m[1] * 60 : 0) + +m[2];
}
function quadroDoVideo(v) {
  try {
    if (v.readyState < 2) return '';
    const c = document.createElement('canvas'), w = 270;
    c.width = w; c.height = Math.round(w * (v.videoHeight || 16) / (v.videoWidth || 9));
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return ''; }
}
const agora = () => new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');

/* ---------- estado local ---------- */
let remotas = [];
function lerLocal() { try { return JSON.parse(localStorage.getItem(CHAVE)) || []; } catch { return []; } }
function lerTudo() {
  const vistos = new Set(remotas.map((a) => a.uid));
  return [...remotas, ...lerLocal().filter((a) => !vistos.has(a.uid)).map((a) => ({ ...a, local: true }))];
}
/* desfazer não apaga nada: grava uma ação 'desfazer' que anula a ação 'alvo' */
function desfeitas() { const m = new Map(); lerTudo().filter((a) => a.tipo === 'desfazer').forEach((a) => m.set(a.alvo, a)); return m; }
function ler() { const d = desfeitas(); return lerTudo().filter((a) => a.tipo !== 'desfazer' && !d.has(a.uid)); }
function historicoDe(id) { const d = desfeitas(); return lerTudo().filter((a) => mexeEm(a, id) && a.tipo !== 'desfazer').map((a) => (a.tipo === 'ordem' ? { ...a, para: a.datas[id], versao: achar(id).versao } : a)).map((a) => ({ ...a, desfeita: d.get(a.uid) })); }
const resumoDe = (a) => (a.id === 'chat' || a.id === 'ideias' || a.id === 'duvidas' ? (a.texto || 'mensagem') : textoDa(a));
function gravarDesfazer(a) { gravar({ id: a.id, tipo: 'desfazer', alvo: a.uid, versao: a.versao || 0, quando: agora(), texto: 'desfez: ' + resumoDe(a) }); avisar('Desfeito.'); if (D) { montarGrade(); if (aberto) desenhar(); } }
function desfazer(a) { if (confirm('Desfazer isto?\n\n' + autorDe(a) + ', ' + a.quando + ': ' + resumoDe(a))) gravarDesfazer(a); }
function arquivoB64(blob) {
  return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => ok(''); r.readAsDataURL(blob); });
}
async function gravar(acao, extra = {}) {
  acao.uid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  acao.autor = NOME || CLIENTE;
  const lista = lerLocal(); lista.push(acao);
  try { localStorage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* sem armazenamento: segue só na tela */ }
  if (!ENVIO_URL) return acao;
  const corpo = { ...acao, ...extra };
  if (extra.audioBlob) { corpo.audioB64 = await arquivoB64(extra.audioBlob); corpo.audioMime = extra.audioBlob.type; delete corpo.audioBlob; }
  fetch(ENVIO_URL, { method: 'POST', mode: 'no-cors', body: JSON.stringify(corpo) }).then(() => setTimeout(() => conferirSalvo(acao.uid), 2500)).catch(() => {});
  return acao;
}
/* o servidor recusa envios acima do limite por hora: se o pedido não apareceu na lista, avisa o cliente */
async function conferirSalvo(uid, vez = 1) {
  const antes = remotas; await carregarRemotas();
  if (remotas === antes || remotas.some((a) => a.uid === uid)) return;
  if (vez < 2) { setTimeout(() => conferirSalvo(uid, 2), 6000); return; }
  avisar('O app está cheio e seu último pedido não foi salvo. Avise a Mari para liberar o salvamento.');
  clearTimeout(avisar.t); $('#aviso').onclick = () => ($('#aviso').hidden = true);
}
function carregarRemotas() {
  if (!ENVIO_URL) return Promise.resolve();
  return fetch(ENVIO_URL + '?acoes=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
    remotas = j.acoes || []; if (D) { if (!(aba === 'chat' && !aberto && ((gravacao) || ($('#c-texto') && $('#c-texto').value)))) montarGrade(); if (aberto) desenhar(); }
  }).catch(() => {});
}
const acoesDe = (id) => ler().filter((a) => a.id === id);
/* onde o post está e em que data, considerando os pedidos de stand-by e de nova data */
const ehDeFeed = (p) => D.posts.includes(p);
const ehDestaque = (p) => p.tipo === 'destaque';
const destaques = () => D.destaques || [];
/* 'ordem' é uma ação só, do feed inteiro ({id: 'feed', datas: {post: data}}); para cada post ela vale como uma nova data */
const mexeEm = (a, id) => a.id === id || (a.tipo === 'ordem' && a.datas && a.datas[id]);
function agendaDe(p) {
  const a = ler().filter((x) => mexeEm(x, p.id) && ['standby', 'data', 'puxar', 'feed', 'ordem'].includes(x.tipo)).pop();
  return a && a.tipo === 'ordem' ? { ...a, tipo: 'data', dataIso: a.datas[p.id] } : a;
}
function lugarDe(p) {
  const ag = agendaDe(p);
  if (!ag) return ehDeFeed(p) ? 'feed' : 'standby';
  if (ag.tipo === 'standby') return 'standby';
  if (ag.tipo === 'feed') return 'feed';
  return 'feed';
}
function dataDe(p) { const ag = agendaDe(p); return ag && (ag.tipo === 'data' || ag.tipo === 'puxar') ? ag.dataIso : p.data; }
const todos = () => [...D.posts, ...D.standby];
function statusDe(p) {
  const ag = agendaDe(p); if (ag && ag.tipo === 'standby') return 'standby';
  const ult = acoesDe(p.id).filter((a) => a.versao === p.versao && ['aprovar', 'ajuste', 'ajuste_roteiro'].includes(a.tipo)).pop();
  if (!ult) return p.status;
  return ult.tipo === 'aprovar' ? 'aprovado' : 'ajuste_pedido';
}
function avisar(txt, acao) {
  const a = $('#aviso');
  a.replaceChildren(txt, ...(acao && acao.uid ? [el('button', { class: 'desfazer-aviso', onclick: () => { a.hidden = true; gravarDesfazer(acao); } }, 'Desfazer')] : []));
  a.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(() => (a.hidden = true), acao ? 7000 : 3200);
}

/* ---------- perfil e grade ---------- */
function montarPerfil() {
  const p = D.perfil;
  $('#usuario').textContent = p.usuario; $('#avatar').src = p.avatar;
  $('#n-posts').textContent = p.posts; $('#n-seguidores').textContent = p.seguidores; $('#n-seguindo').textContent = p.seguindo;
  $('#nome').textContent = p.nome; $('#categoria').textContent = p.categoria; $('#link').textContent = p.link;
  $('#bio').replaceChildren(...p.bio.map((l) => el('div', {}, l)));
  montarDestaques();
}
function montarDestaques() {
  const novos = destaques();
  if (!novos.length) { $('#destaques').replaceChildren(...D.perfil.destaques.map((d) => el('div', { class: 'destaque' }, el('img', { src: d.img, alt: '' }), el('span', {}, d.nome)))); return; }
  $('#destaques').replaceChildren(...novos.map((d) => { const st = statusDe(d);
    return el('button', { class: 'destaque novo r-' + st, onclick: () => abrir(d.id), 'aria-label': 'Destaque ' + d.nome + ', ' + NOMES[st] },
      el('img', { src: d.bolinha, alt: '' }), el('span', {}, d.nome), el('small', {}, el('i', { class: 'ponto s-' + st }), NOMES[st])); }));
  $('#dica-destaques').hidden = false;
}
function quadroPost(p) {
  const st = statusDe(p);
  const ag = agendaDe(p), mudou = ag && (ag.tipo === 'data' || ag.tipo === 'puxar');
  const rotulo = ehDestaque(p) ? 'destaque · ' + p.nome : (p.fixado ? '📌 ' : '') + (dataDe(p) ? (mudou ? '→ ' : '') + dataCurta(dataDe(p)) + ' ' : '') + (p.tipo === 'stories' ? 'stories ' + CLIENTE : p.tipo === 'reels' && p.quem === 'mari' ? 'reels' : QUEM[p.quem]);
  const org = { 'data-post': ehDeOrdem(p) ? p.id : null, 'data-sufixo': p.tipo === 'stories' ? 'stories ' + CLIENTE : p.tipo === 'reels' && p.quem === 'mari' ? 'reels' : QUEM[p.quem] };
  const aqui = p.link ? { class: 'quadro', href: p.link, target: '_blank', rel: 'noopener' } : { class: 'quadro', onclick: () => abrir(p.id) };
  return el(p.link ? 'a' : 'button', { ...aqui, ...org, 'aria-label': p.titulo + ', ' + NOMES[st] },
    el('img', { src: p.capa, alt: '', loading: 'lazy', draggable: 'false' }),
    p.previa && el('span', { class: 'tarja-previa' }, typeof p.previa === 'string' ? p.previa : 'prévia'),
    svg(p.tipo),
    el('span', { class: 'tarja' }, el('i', { class: 'ponto s-' + st }), rotulo));
}
function quadroNoAr(n) {
  return el('a', { class: 'quadro no-ar', href: n.link, target: '_blank', rel: 'noopener' },
    el('img', { src: n.capa, alt: 'Post no ar no Instagram', loading: 'lazy' }),
    el('span', { class: 'tarja' }, el('i', { class: 'ponto s-no_ar' }), n.fixado ? 'fixado' : 'no ar'));
}
function pendentes() { return [...todos().filter((p) => lugarDe(p) === 'feed' && !p.link && statusDe(p) !== 'aprovado' && statusDe(p) !== 'no_ar').sort((x, y) => (dataDe(x) || '').localeCompare(dataDe(y) || '')), ...destaques().filter((d) => statusDe(d) !== 'aprovado')]; }
function montarGrade() {
  if (ORG.ativo) return;  /* não redesenha no meio da organização */
  const g = $('#grade'); let itens = [], legenda = true;
  if (aba === 'chat') {
    legenda = false; itens = chatView();
  } else if (aba === 'feed') {
    const noFeed = todos().filter((p) => lugarDe(p) === 'feed' && dataDe(p));  /* posts com 'fixado' (1, 2, 3) vão para o topo, como no Instagram */
    itens = [...noFeed.filter((p) => p.fixado).sort((x, y) => x.fixado - y.fixado).map(quadroPost), ...D.no_ar.filter((n) => n.fixado).map(quadroNoAr),
      ...noFeed.filter((p) => !p.fixado).reverse().sort((x, y) => dataDe(y).localeCompare(dataDe(x))).map(quadroPost), ...D.no_ar.filter((n) => !n.fixado).map(quadroNoAr)];
  } else if (aba === 'aprovar') {
    itens = pendentes().map(quadroPost);
    if (!itens.length) itens = [el('p', { class: 'vazio' }, 'Tudo aprovado por aqui. Obrigada!')];
  } else {
    itens = todos().filter((p) => lugarDe(p) === 'standby').map(quadroPost); legenda = false;
    if (!itens.length) itens = [el('p', { class: 'vazio' }, 'Nenhum post em stand-by.')];
  }
  g.replaceChildren(...itens);
  $('#organizar').hidden = aba !== 'feed'; if (aba === 'feed') barraOrganizar();
  $('#legenda-status').replaceChildren(...(aba === 'chat' ? [el('span', {}, 'Ideias, dúvidas e sugestões: mande aqui por texto, link ou áudio. A resposta aparece nesta conversa.')] : legenda ? Object.keys(NOMES).map((k) => el('span', {}, el('i', { class: 'ponto s-' + k }), NOMES[k])) : [el('span', {}, 'Posts guardados, fora do feed por enquanto. Abra um para puxar para uma data.')]));
  $('#conta-aprovar').textContent = pendentes().length || '';
  montarDestaques();
  $('#conta-standby').textContent = todos().filter((p) => lugarDe(p) === 'standby').length || '';
  document.querySelectorAll('.abas button').forEach((b) => { const on = b.dataset.aba === aba; b.classList.toggle('ativa', on); b.setAttribute('aria-selected', on); });
  $('#rodape').textContent = 'Atualizado em ' + dataCurta(D.atualizado) + '. Toque num post para ver, aprovar ou pedir ajuste.';
}

/* ---------- organizar o feed: arrastar um post troca a ordem, e as datas já previstas se redistribuem ---------- */
const ORG = { ativo: false, datas: [], antes: {}, arrasto: null, timer: 0, inicio: null };
const ehDeOrdem = (p) => aba === 'feed' && !p.link && !p.fixado && !ehDestaque(p) && dataDe(p) && statusDe(p) !== 'no_ar';
const quadrosOrdem = () => [...document.querySelectorAll('#grade [data-post]')];
function mudancas() { const m = {}; quadrosOrdem().forEach((q, i) => { const id = q.dataset.post; if (ORG.datas[i] !== ORG.antes[id]) m[id] = ORG.datas[i]; }); return m; }
function barraOrganizar() {
  const b = $('#organizar');
  if (!ORG.ativo) return b.replaceChildren(el('button', { class: 'botao', onclick: entrarOrdem }, '⇅ Organizar o feed'), el('span', { class: 'dica' }, 'ou segure um post e arraste'));
  const n = Object.keys(mudancas()).length;
  b.replaceChildren(el('span', { class: 'dica' }, n ? n + (n === 1 ? ' post muda' : ' posts mudam') + ' de data' : 'Segure um post e arraste para outro lugar'),
    el('button', { class: 'botao', onclick: () => sairOrdem() }, 'Cancelar'),
    el('button', { class: 'botao primario', disabled: !n, onclick: salvarOrdem }, 'Salvar ordem'));
}
function entrarOrdem() {
  if (ORG.ativo) return; const qs = quadrosOrdem(); if (qs.length < 2) return avisar('Não há posts para reorganizar.');
  ORG.antes = Object.fromEntries(qs.map((q) => [q.dataset.post, dataDe(achar(q.dataset.post))]));
  ORG.datas = qs.map((q) => ORG.antes[q.dataset.post]);  /* as datas ficam no lugar; quem muda são os posts */
  ORG.ativo = true; document.body.classList.add('organizando'); barraOrganizar();
}
function sairOrdem() { soltar(); ORG.ativo = false; document.body.classList.remove('organizando'); montarGrade(); }
async function salvarOrdem() {
  const datas = mudancas(), ids = Object.keys(datas); if (!ids.length) return sairOrdem();
  const linhas = ids.sort((x, y) => datas[x].localeCompare(datas[y])).map((id) => dataCurta(datas[id]) + ' ' + achar(id).titulo + ' (era ' + dataCurta(ORG.antes[id]) + ')');
  const a = await gravar({ id: 'feed', tipo: 'ordem', versao: 0, quando: agora(), datas, texto: 'Nova ordem do feed: ' + linhas.join('; ') });
  sairOrdem(); avisar('Nova ordem salva.', a);
}
function pintarDatas() {
  quadrosOrdem().forEach((q, i) => { const mudou = ORG.datas[i] !== ORG.antes[q.dataset.post];
    q.classList.toggle('mudou', mudou); q.querySelector('.tarja').lastChild.textContent = (mudou ? '→ ' : '') + dataCurta(ORG.datas[i]) + ' ' + q.dataset.sufixo; });
}
function pegar(q, x, y) {
  entrarOrdem(); if (!ORG.ativo) return;
  const r = q.getBoundingClientRect(), copia = q.cloneNode(true); copia.removeAttribute('data-post'); copia.className = 'quadro arrastado';
  copia.style.width = r.width + 'px'; copia.style.height = r.height + 'px'; document.body.append(copia); q.classList.add('vaga');
  ORG.arrasto = { q, copia, dx: x - r.left, dy: y - r.top, x, y }; if (navigator.vibrate) navigator.vibrate(15);
  mover(x, y); rolar();
}
function mover(x, y) {
  const a = ORG.arrasto; if (!a) return; a.x = x; a.y = y;
  a.copia.style.transform = 'translate(' + (x - a.dx) + 'px,' + (y - a.dy) + 'px) scale(1.05)';
  const sob = document.elementFromPoint(x, Math.max(52, Math.min(y, innerHeight - 90))), alvo = sob && sob.closest('#grade [data-post]');
  if (!alvo || alvo === a.q) return;
  const qs = quadrosOrdem(); qs.indexOf(alvo) > qs.indexOf(a.q) ? alvo.after(a.q) : alvo.before(a.q);
  pintarDatas();
}
function rolar() {  /* perto da borda de cima ou de baixo, a página anda sozinha */
  const a = ORG.arrasto; if (!a) return; const zona = 110, h = innerHeight;
  const v = a.y < zona ? (a.y - zona) / 8 : a.y > h - zona ? (a.y - h + zona) / 8 : 0;
  if (v) { scrollBy(0, v); mover(a.x, a.y); } requestAnimationFrame(rolar);
}
function soltar() {
  clearTimeout(ORG.timer); ORG.inicio = null; const a = ORG.arrasto; if (!a) return;
  ORG.arrasto = null; a.copia.remove(); a.q.classList.remove('vaga'); ORG.solto = Date.now(); barraOrganizar();
}
function ligarArrasto() {
  const g = $('#grade'), quadro = (e) => e.target.closest && e.target.closest('[data-post]');
  const comecar = (q, x, y) => { clearTimeout(ORG.timer); if (!q || ORG.arrasto) return; ORG.inicio = { x, y }; ORG.timer = setTimeout(() => pegar(q, ORG.inicio.x, ORG.inicio.y), ORG.ativo ? 180 : 420); };
  const longe = (x, y) => ORG.inicio && Math.hypot(x - ORG.inicio.x, y - ORG.inicio.y) > 9;
  g.addEventListener('touchstart', (e) => { if (e.touches.length > 1) return soltar(); comecar(quadro(e), e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  g.addEventListener('touchmove', (e) => { const d = e.touches[0]; if (ORG.arrasto) { e.preventDefault(); mover(d.clientX, d.clientY); } else if (longe(d.clientX, d.clientY)) clearTimeout(ORG.timer); }, { passive: false });
  g.addEventListener('touchend', (e) => { if (ORG.arrasto) e.preventDefault(); soltar(); }); g.addEventListener('touchcancel', soltar);
  g.addEventListener('mousedown', (e) => { if (e.button === 0) comecar(quadro(e), e.clientX, e.clientY); });
  addEventListener('mousemove', (e) => { if (ORG.arrasto) mover(e.clientX, e.clientY); else if (longe(e.clientX, e.clientY)) clearTimeout(ORG.timer); });
  addEventListener('mouseup', soltar);
  g.addEventListener('dragstart', (e) => { if (quadro(e)) e.preventDefault(); });
  g.addEventListener('contextmenu', (e) => { if (quadro(e)) e.preventDefault(); });
  g.addEventListener('click', (e) => { if (ORG.ativo || Date.now() - (ORG.solto || 0) < 400) { e.preventDefault(); e.stopPropagation(); } }, true);
}

/* ---------- folha do post ---------- */
const achar = (id) => [...todos(), ...destaques()].find((p) => p.id === id);
function abrir(id, empurrar = true) {
  const p = achar(id); if (!p) return;
  aberto = p; blocoLegenda.editando = false; alternarForm.quadro = ''; alternarForm.aberto = false; alternarForm.modo = 'ajuste'; alternarForm.inteiro = false; pararGravacao(true);
  $('#p-titulo').textContent = p.titulo;
  $('#p-sub').textContent = ehDestaque(p) ? 'destaque · capa + ' + (p.slides.length - 1) + ' stories' : [dataDe(p) && dataCurta(dataDe(p)), p.tipo, p.slides.length > 1 && p.slides.length + ' slides'].filter(Boolean).join(' · ');
  desenhar();
  $('#folha').hidden = false; $('#folha').scrollTop = 0; document.body.style.overflow = 'hidden';
  if (empurrar) history.pushState({ id }, '', '#' + id);
}
function fechar() {
  pararGravacao(true); document.querySelectorAll('#folha video').forEach((v) => v.pause());
  aberto = null; $('#folha').hidden = true; document.body.style.overflow = ''; montarGrade();
}
function carrossel(p) {
  const midias = p.video ? [el('video', { src: p.video, poster: p.capa, controls: true, playsinline: true, preload: 'metadata' })]
    : p.slides.map((s, i) => el('img', { src: s, class: p.tipo === 'reels' || p.tipo === 'stories' || ehDestaque(p) ? 'vertical' : null, alt: p.tipo === 'reels' ? 'Capa do reels' : ehDestaque(p) ? (i ? 'Story ' + i : 'Capa do destaque') : 'Slide ' + (i + 1), loading: i ? 'lazy' : 'eager' }));
  const trilho = el('div', { class: 'trilho' }, midias);
  const n = midias.length, contador = el('span', { class: 'contador' }, '1/' + n);
  const pontos = el('div', { class: 'pontos' }, midias.map((_, i) => el('i', { class: i ? '' : 'atual' })));
  const ir = (d) => trilho.scrollBy({ left: d * trilho.clientWidth, behavior: 'smooth' });
  trilho.addEventListener('scroll', () => {
    const i = Math.round(trilho.scrollLeft / trilho.clientWidth);
    if (i === trilho.atual) return; trilho.atual = i;
    contador.textContent = i + 1 + '/' + n; [...pontos.children].forEach((x, k) => x.classList.toggle('atual', k === i));
    const sel = $('#f-slide'); if (sel && !alternarForm.inteiro) sel.value = String(i + 1);  // o campo do ajuste acompanha o slide da tela (menos depois de 'ajuste no post inteiro')
    slideAtual(i);
  }, { passive: true });
  trilho.atual = 0; carrossel.trilho = trilho; carrossel.video = p.video ? midias[0] : null; carrossel.ir = ir;
  if (n === 1) return [el('div', { class: 'carrossel' }, trilho)];
  return [el('div', { class: 'carrossel' }, trilho, contador,
    el('button', { class: 'seta esq', 'aria-label': 'Slide anterior', onclick: () => ir(-1) }, '‹'),
    el('button', { class: 'seta dir', 'aria-label': 'Próximo slide', onclick: () => ir(1) }, '›')), pontos];
}
/* ---------- textos dos slides e legenda: copiar, reescrever, editar ---------- */
function copiar(txt, msg) {
  const velho = () => {
    const t = el('textarea', { style: 'position:fixed;top:0;left:0;opacity:0' }); t.value = txt; document.body.append(t); t.select();
    try { document.execCommand('copy'); avisar(msg); } catch { avisar('Não deu para copiar: segure o dedo no texto e copie.'); }
    t.remove();
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(() => avisar(msg), velho); else velho();
}
const indiceAtual = () => (carrossel.trilho ? carrossel.trilho.atual || 0 : 0);
const textoDoSlide = (p, i) => (p.textos || [])[Math.min(i, (p.textos || []).length - 1)] || '';
const todosTextos = (p) => p.textos.map((t, k) => 'Slide ' + (k + 1) + '\n' + t).join('\n\n');
function slideAtual(i) {  // atualiza o texto do slide e a miniatura do formulário quando o slide muda
  const p = aberto; if (!p) return;
  const n = p.slides.length;
  const tt = $('#ts-titulo'), tx = $('#ts-texto'), mi = $('#f-mini'), mn = $('#f-mini-n');
  if (tt && n > 1) tt.textContent = 'Texto do slide ' + (i + 1);
  if (tx) tx.textContent = textoDoSlide(p, i) || '(sem texto neste slide)';
  if (mi) mi.src = p.slides[i]; if (mn) mn.textContent = 'Slide ' + (i + 1) + ' de ' + n;
}
function irParaSlide(i) { const t = carrossel.trilho; if (t) t.scrollTo({ left: i * t.clientWidth, behavior: 'smooth' }); }
function blocoTextos(p) {
  if (!p.textos || !p.textos.some(Boolean)) return null;
  const varios = p.slides.length > 1 && !p.video, i = indiceAtual();
  return el('div', { class: 'bloco' },
    el('h3', { id: 'ts-titulo' }, varios ? 'Texto do slide ' + (i + 1) : 'Texto da capa'),
    el('div', { class: 'texto-slide', id: 'ts-texto' }, textoDoSlide(p, i) || '(sem texto neste slide)'),
    el('div', { class: 'acoes' },
      el('button', { class: 'botao', onclick: () => copiar(textoDoSlide(p, indiceAtual()), varios ? 'Texto do slide ' + (indiceAtual() + 1) + ' copiado.' : 'Texto copiado.') }, varios ? '📋 Copiar este slide' : '📋 Copiar o texto'),
      varios && el('button', { class: 'botao', onclick: () => copiar(todosTextos(p), 'Textos dos ' + p.textos.length + ' slides copiados.') }, '📋 Copiar todos os slides')),
    el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: reescreverSlide }, '✏️ Reescrever este texto')));
}
function reescreverSlide() {
  const p = aberto, i = indiceAtual();
  alternarForm(true, 'ajuste');
  alternarForm.inteiro = false; marcarInteiro();
  const s = $('#f-slide'); if (s) s.value = String(i + 1);
  const t = $('#f-texto'); if (t) { t.value = 'Novo texto' + (p.slides.length > 1 && !p.video ? ' do slide ' + (i + 1) : ' da capa') + ':\n' + textoDoSlide(p, i); t.focus(); }
}
function blocoLegenda(p, minhas) {
  const ed = minhas.filter((a) => a.tipo === 'legenda').pop(), atual = ed ? ed.texto : p.legenda || '';
  if (blocoLegenda.editando) {
    const ta = el('textarea', { id: 'f-legenda', class: 'editar-legenda' }); ta.value = atual;
    return el('div', { class: 'bloco' }, el('h3', {}, 'Editar legenda'),
      el('p', { class: 'dica' }, 'Mude o que quiser e toque em Salvar. A equipe aplica no post.'), ta,
      el('div', { class: 'acoes' },
        el('button', { class: 'botao', onclick: () => { blocoLegenda.editando = false; redesenhar(); } }, 'Cancelar'),
        el('button', { class: 'botao', onclick: () => copiar($('#f-legenda').value, 'Legenda copiada.') }, '📋 Copiar'),
        el('button', { class: 'botao azul', onclick: salvarLegenda }, 'Salvar')));
  }
  return el('div', { class: 'bloco' }, el('h3', {}, 'Legenda'),
    ed && el('p', { class: 'dica' }, 'Editada por ' + autorDe(ed) + ' · ' + ed.quando + (ed.local ? ' · só neste aparelho' : '') + '. A equipe aplica no post.'),
    el('div', { class: 'legenda-post' + (atual ? '' : ' vazia') }, atual || 'Legenda ainda a definir.'),
    el('div', { class: 'acoes' },
      el('button', { class: 'botao', onclick: () => { blocoLegenda.editando = true; redesenhar(); setTimeout(() => { const t = $('#f-legenda'); if (t) { t.focus(); t.scrollIntoView({ block: 'center' }); } }, 50); } }, '✏️ Editar legenda'),
      el('button', { class: 'botao', onclick: () => copiar(atual, 'Legenda copiada.') }, '📋 Copiar legenda')),
    ed && p.legenda && el('details', { class: 'original' }, el('summary', {}, 'Ver a legenda original'), el('div', { class: 'legenda-post' }, p.legenda)));
}
async function salvarLegenda() {
  const p = aberto, novo = $('#f-legenda').value.trim();
  const ed = acoesDe(p.id).filter((a) => a.tipo === 'legenda').pop(), atual = ed ? ed.texto : p.legenda || '';
  if (!novo) return avisar('A legenda está vazia.');
  if (novo === atual.trim()) { blocoLegenda.editando = false; redesenhar(); return avisar('Nada mudou na legenda.'); }
  const a = await gravar(base('legenda', { texto: novo }));
  blocoLegenda.editando = false; redesenhar(); avisar('Legenda salva. A equipe aplica no post.', a);
}
function redesenhar() {  // redesenha mantendo o slide da tela e a rolagem da folha
  const i = indiceAtual(), y = $('#folha').scrollTop; desenhar();
  if (carrossel.trilho && i) { carrossel.trilho.scrollLeft = i * carrossel.trilho.clientWidth; carrossel.trilho.atual = i; slideAtual(i); }
  $('#folha').scrollTop = y;
}

function desenhar() {
  const p = aberto, st = statusDe(p), minhas = acoesDe(p.id);
  const doCliente = p.quem !== 'mari';  // qualquer chave de QUEM que não seja a Mari é o cliente
  const escolhida = minhas.filter((a) => a.tipo === 'opcao').pop();
  const oficiais = minhas.filter((a) => a.tipo === 'roteiro_oficial');
  const corpo = [...carrossel(p), blocoTextos(p)];

  corpo.push(el('div', { class: 'bloco' },
    el('div', { class: 'estado' },
      el('span', { class: 'pilula' }, el('i', { class: 'ponto s-' + st }), NOMES[st]),
      el('span', { class: 'pilula' }, 'versão ' + p.versao),
      el('span', { class: 'pilula' }, p.quem === 'mari' ? 'StudioLuz' : p.tipo === 'stories' ? 'você posta, ideia da Mari' : 'você grava, a Mari edita'),
      doCliente && oficiais.length > 0 && el('span', { class: 'pilula ok' }, '🎙 roteiro oficial enviado')),
    p.nota && el('div', { class: 'nota' }, p.nota),
    ehDestaque(p) && el('p', { class: 'dica' }, 'Arraste para ver a capa e cada story deste destaque. Aprove o destaque inteiro ou peça ajuste num story específico.'),
    p.tipo === 'stories' && el('p', { class: 'dica' }, 'É só uma ideia de texto para os seus stories. Aprove, peça ajuste ou mande por áudio como pretende falar.'),
    doCliente && p.tipo !== 'stories' && !p.video && el('p', { class: 'dica' }, 'Aqui você aprova a CAPA e o ROTEIRO PRÉVIO deste reels. Depois, mande o roteiro oficial por áudio, do jeito que vai falar.'),
    el('div', { class: 'acoes' },
      el('button', { class: 'botao primario', disabled: st === 'aprovado', onclick: aprovar }, st === 'aprovado' ? 'Aprovado ✓' : ehDestaque(p) ? 'Aprovar o destaque' : p.tipo === 'stories' ? 'Aprovar a ideia' : doCliente && !p.video ? 'Aprovar capa e roteiro' : 'Aprovar versão ' + p.versao),
      el('button', { class: 'botao', onclick: () => alternarForm(true, 'ajuste') }, 'Pedir ajuste'),
      p.video && el('button', { class: 'botao', onclick: ajusteNoMomento }, '⏸ Pedir ajuste neste momento')),
    p.drive && el('div', { class: 'acoes' }, el('a', { class: 'botao', href: p.drive, target: '_blank', rel: 'noopener' }, 'Ver / baixar o original (Drive)')),
    p.video && el('p', { class: 'dica' }, 'Para pedir ajuste num ponto do vídeo: pause nele e toque em "Pedir ajuste neste momento". Este vídeo é uma versão leve, só para aprovar.'),
    ''));

  if (doCliente && p.roteiro) corpo.push(el('div', { class: 'bloco' }, el('h3', {}, p.tipo === 'stories' ? 'Texto de cada story (ideia da Mari)' : 'Roteiro prévio (ideia da Mari)'),
    el('div', { class: 'roteiro' }, p.roteiro),
    el('p', { class: 'dica' }, 'É um ponto de partida. Fale com as suas palavras: grave o roteiro oficial ou diga o que mudar.'),
    el('div', { class: 'acoes' },
      el('button', { class: 'botao azul', onclick: () => alternarForm(true, 'oficial') }, '🎙 Mandar o roteiro oficial'),
      el('button', { class: 'botao', onclick: () => alternarForm(true, 'roteiro') }, 'Ajustar o roteiro'))));
  const noStandby = lugarDe(p) === 'standby', ag = agendaDe(p);
  if (!ehDestaque(p)) corpo.push(el('div', { class: 'bloco' }, el('h3', {}, 'Data e stand-by'),
    el('p', { class: 'dica' }, noStandby ? 'Este post está guardado em stand-by. Escolha uma data para ele voltar ao feed.' : 'Quer que este post fique guardado ou saia em outro dia? Peça aqui, o calendário muda na próxima atualização.'),
    el('div', { class: 'gravador' }, el('input', { id: 'f-data', type: 'date', min: '2026-12-19', value: dataDe(p) || '' }),
      el('button', { class: 'botao azul', onclick: () => mudarData(noStandby ? 'puxar' : 'data') }, noStandby ? 'Puxar para esta data' : 'Postar nesta data')),
    !noStandby && el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: pedirStandby }, 'Deixar em stand-by')),
    ag && ag.tipo === 'standby' && ehDeFeed(p) && el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: voltarFeed }, 'Voltar ao feed na data original ('+ dataCurta(p.data) +')'))));

  // versões do vídeo (ex.: com e sem banco de imagens): assistir troca o vídeo do player; escolher grava a escolha
  if (p.opcoes && p.opcoes.itens.some((o) => o.video)) corpo.push(el('div', { class: 'bloco' }, el('h3', {}, p.opcoes.pergunta),
    el('div', { class: 'versoes-video' }, p.opcoes.itens.map((o) => {
      const esc = escolhida && escolhida.texto === o.rotulo;
      return el('div', { class: 'versao-video' + (esc ? ' escolhida' : '') }, el('b', {}, o.rotulo + (esc ? ' ✓' : '')),
        el('div', { class: 'acoes' },
          el('button', { class: 'botao', onclick: () => { const v = carrossel.video; if (v) { v.src = o.video; v.load(); v.play().catch(() => {}); } } }, '▶ Assistir'),
          el('button', { class: 'botao' + (esc ? ' primario' : ''), onclick: () => escolher(o.rotulo) }, esc ? 'Escolhida' : 'Prefiro esta')));
    }))));
  else if (p.opcoes) corpo.push(el('div', { class: 'bloco' }, el('h3', {}, p.opcoes.pergunta),
    el('div', { class: 'opcoes' }, p.opcoes.itens.map((o) => el('button', { class: 'opcao' + (escolhida && escolhida.texto === o.rotulo ? ' escolhida' : ''), onclick: () => escolher(o.rotulo) },
      el('img', { src: o.img, alt: o.rotulo }), el('span', {}, o.rotulo + (escolhida && escolhida.texto === o.rotulo ? ' ✓' : '')))))));

  const modo = alternarForm.modo || 'ajuste', soVoz = modo === 'oficial';
  corpo.push(el('div', { class: 'bloco form', id: 'form', hidden: !alternarForm.aberto },
    el('h3', {}, modo === 'oficial' ? 'Roteiro oficial' : modo === 'roteiro' ? 'Ajuste no roteiro' : 'Pedir ajuste'),
    soVoz && el('p', { class: 'dica' }, 'Grave o roteiro do jeito que você vai falar no vídeo. Pode ser em partes: mande quantos áudios quiser.'),
    doCliente && modo === 'ajuste' && !p.video && el('label', { for: 'f-alvo' }, 'O que ajustar?'),
    doCliente && modo === 'ajuste' && !p.video && el('select', { id: 'f-alvo' }, el('option', { value: 'capa' }, 'A capa'), el('option', { value: 'roteiro' }, 'O roteiro'), el('option', { value: 'os dois' }, 'Os dois')),
    p.video && el('label', { for: 'f-momento' }, 'Em que momento? (minuto:segundo; deixe vazio para o vídeo inteiro)'),
    p.video && el('div', { class: 'gravador' }, el('input', { id: 'f-momento', type: 'text', inputmode: 'numeric', placeholder: '0:07', style: 'width:6em' }),
      el('button', { class: 'botao', onclick: usarPontoAtual }, 'Usar o ponto atual do vídeo')),
    p.video && el('div', { id: 'f-quadro' }),
    p.slides.length > 1 && !p.video && el('label', { for: 'f-slide' }, ehDestaque(p) ? 'Em qual parte?' : 'Em qual slide?'),
    p.slides.length > 1 && !p.video && el('div', { class: 'mini-slide' },
      el('button', { class: 'botao', 'aria-label': 'Slide anterior', onclick: () => carrossel.ir(-1) }, '‹'),
      el('img', { id: 'f-mini', src: p.slides[indiceAtual()], alt: 'Slide em que o ajuste vai' }),
      el('button', { class: 'botao', 'aria-label': 'Próximo slide', onclick: () => carrossel.ir(1) }, '›'),
      el('span', { id: 'f-mini-n', class: 'dica' }, (ehDestaque(p) ? 'Parte ' : 'Slide ') + (indiceAtual() + 1) + ' de ' + p.slides.length)),
    p.slides.length > 1 && !p.video && el('select', { id: 'f-slide', onchange: (e) => { alternarForm.inteiro = !e.target.value; marcarInteiro(); if (e.target.value) irParaSlide(+e.target.value - 1); } }, el('option', { value: '' }, ehDestaque(p) ? 'O destaque inteiro' : 'O post inteiro'), p.slides.map((_, i) => el('option', { value: i + 1 }, ehDestaque(p) ? (i ? 'Story ' + i : 'A capa') : 'Slide ' + (i + 1)))),
    p.slides.length > 1 && !p.video && el('div', { class: 'acoes' }, el('button', { class: 'botao', id: 'f-inteiro', onclick: ajusteInteiro }, ehDestaque(p) ? 'Ajuste no destaque inteiro' : 'Ajuste no post inteiro')),
    p.slides.length > 1 && !p.video && el('p', { class: 'dica', id: 'f-slide-dica' }, ''),
    el('label', {}, 'Fale (áudio)'),
    el('div', { class: 'gravador' }, el('button', { class: 'gravar', id: 'gravar', onclick: alternarGravacao }, '🎙 Gravar áudio'), el('span', { id: 'tempo', class: 'dica' })),
    el('label', { for: 'f-texto' }, soVoz ? 'Ou cole o roteiro escrito' : 'Ou escreva'),
    el('textarea', { id: 'f-texto', placeholder: soVoz ? 'Roteiro do jeito que você vai falar' : modo === 'roteiro' ? 'O que muda no roteiro?' : 'O que você quer mudar?' }),
    !soVoz && el('label', { for: 'f-ref' }, 'Link de um post de referência (opcional)'),
    !soVoz && el('input', { id: 'f-ref', type: 'url', inputmode: 'url', placeholder: 'https://www.instagram.com/p/...' }),
    modo === 'ajuste' && el('label', { for: 'f-fundo' }, 'Trocar a foto de fundo: cole o link (opcional)'),
    modo === 'ajuste' && el('input', { id: 'f-fundo', type: 'url', inputmode: 'url', placeholder: 'Link da foto ou do álbum' }),
    el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: () => alternarForm(false) }, 'Cancelar'), el('button', { class: 'botao azul', onclick: enviarAjuste }, 'Enviar')),
    !ENVIO_URL && el('p', { class: 'dica' }, 'Versão de teste: por enquanto o pedido fica guardado só neste aparelho.')));

  if (!ehDestaque(p)) corpo.push(blocoLegenda(p, minhas));

  const linhas = [...(p.historico || []).map((h) => ({ ...h, classe: classeDe(h.quem) })),
    ...historicoDe(p.id).map((a) => ({ versao: a.versao, quando: a.quando, quem: autorDe(a), classe: classeDe(autorDe(a)) + (a.desfeita ? ' desfeita' : ''), pendente: !!a.local, texto: textoDa(a), momento: a.momento, quadro: a.quadro, acao: a }))];
  corpo.push(el('div', { class: 'bloco' }, el('h3', {}, ehDestaque(p) ? 'Histórico deste destaque' : 'Histórico deste post'),
    linhas.length ? el('ul', { class: 'historico' }, linhas.map((h) => el('li', { class: h.classe },
      el('div', { class: 'cab' }, el('b', {}, h.quem), ' · ' + h.quando + ' · v' + h.versao, h.pendente && el('span', { class: 'pendente' }, 'só neste aparelho')),
      h.momento != null && el('button', { class: 'botao', style: 'margin:4px 0', onclick: () => irPara(h.momento) }, '▶ ir para ' + fmtT(h.momento)),
      h.quadro && el('img', { src: h.quadro, alt: 'Quadro do vídeo em ' + fmtT(h.momento || 0), style: 'width:64px;display:block;margin:4px 0;border-radius:6px' }),
      el('div', { class: 'texto-h' }, h.texto),
      h.acao && h.acao.desfeita && el('div', { class: 'dica' }, 'Desfeito por ' + autorDe(h.acao.desfeita) + ' · ' + h.acao.desfeita.quando),
      h.acao && !h.acao.desfeita && el('button', { class: 'link-desfazer', onclick: () => desfazer(h.acao) }, 'Desfazer')))) : el('div', { class: 'dica' }, 'Ainda sem pedidos.')));

  $('#folha-corpo').replaceChildren(...corpo.filter(Boolean));
}
function textoDa(a) {
  if (a.tipo === 'aprovar') return 'Aprovou a versão ' + a.versao + '.';
  if (a.tipo === 'legenda') return 'Editou a legenda.';
  if (a.tipo === 'opcao') return 'Escolheu: ' + a.texto + '.';
  if (a.tipo === 'puxar') return 'Pediu para puxar do stand-by para ' + a.texto + '.';
  if (a.tipo === 'ordem') return a.para ? 'Reorganizou o feed: este post foi para ' + dataCurta(a.para) + '. Desfazer volta a ordem de todos os posts movidos juntos.' : a.texto;
  if (a.tipo === 'data') return 'Pediu para postar em ' + a.texto + '.';
  if (a.tipo === 'standby') return 'Pediu para deixar em stand-by.';
  if (a.tipo === 'feed') return 'Pediu para voltar ao feed.';
  const rot = a.tipo === 'roteiro_oficial' ? 'Roteiro oficial:' : a.tipo === 'ajuste_roteiro' ? 'Ajuste no roteiro:' : a.alvo && 'Ajuste na ' + (a.alvo === 'os dois' ? 'capa e no roteiro' : a.alvo) + ':';
  return [rot, a.momento != null && fmtT(a.momento) + ':', a.slide && (String(a.id).startsWith('dest-') ? (a.slide === '1' ? 'Capa:' : 'Story ' + (a.slide - 1) + ':') : 'Slide ' + a.slide + ':'), a.texto, a.audio && '🎙 áudio de ' + a.audio + ' s' + (transcricaoDe(a) ? ' (transcrição: "' + transcricaoDe(a) + '")' : ''), a.ref && 'Referência: ' + a.ref, a.fundo && 'Foto de fundo: ' + a.fundo].filter(Boolean).join(' ');
}
const base = (tipo, extra = {}) => ({ id: aberto.id, tipo, versao: aberto.versao, quando: agora(), ...extra });
async function aprovar() { const a = await gravar(base('aprovar')); desenhar(); avisar('Versão ' + aberto.versao + ' aprovada.', a); }
async function escolher(rotulo) { const a = await gravar(base('opcao', { texto: rotulo })); desenhar(); avisar(rotulo + ' escolhida.', a); }
function mudarData(tipo) {
  const iso = $('#f-data').value; if (!iso) return avisar('Escolha uma data.');
  gravar(base(tipo, { dataIso: iso, texto: dataCurta(iso) })).then((a) => { desenhar(); avisar('Pedido anotado: ' + dataCurta(iso) + '. O calendário muda na próxima atualização.', a); });
}
async function pedirStandby() { const a = await gravar(base('standby')); desenhar(); avisar('Pedido anotado: o post vai para o stand-by.', a); }
async function voltarFeed() { const a = await gravar(base('feed')); desenhar(); avisar('Pedido anotado: o post volta ao feed.', a); }
function alternarForm(mostrar, modo) {
  const mudou = mostrar && modo && modo !== alternarForm.modo;
  const estavaAberto = alternarForm.aberto; alternarForm.aberto = !!mostrar;
  if (modo) alternarForm.modo = modo;
  if (mudou || !mostrar) pararGravacao(true);
  if (mudou) redesenhar();
  const f = $('#form'); f.hidden = !mostrar; if (mostrar) alternarForm.quadro = alternarForm.quadro || '';
  if (mostrar && !estavaAberto) alternarForm.inteiro = false;
  if (mostrar) { const s = $('#f-slide'); if (s) { s.value = alternarForm.inteiro ? '' : String(indiceAtual() + 1); slideAtual(indiceAtual()); marcarInteiro(); } f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
function ajusteInteiro() {  // trava o campo em 'post inteiro': passar os slides não muda mais a escolha
  alternarForm.inteiro = true; const s = $('#f-slide'); if (s) s.value = ''; marcarInteiro();
}
function marcarInteiro() {
  const b = $('#f-inteiro'), d = $('#f-slide-dica'); if (!b) return;
  const dest = aberto && ehDestaque(aberto), nome = dest ? 'destaque inteiro' : 'post inteiro';
  b.className = 'botao' + (alternarForm.inteiro ? ' primario' : ''); b.textContent = (alternarForm.inteiro ? '✓ ' : '') + 'Ajuste no ' + nome;
  if (d) d.textContent = alternarForm.inteiro ? 'O pedido vale para o ' + nome + '. Para voltar a um ' + (dest ? 'story' : 'slide') + ', escolha no campo acima.' : 'O campo acompanha o ' + (dest ? 'story' : 'slide') + ' que está na tela.';
}
function usarPontoAtual() {
  const vd = carrossel.video; if (!vd) return;
  vd.pause(); $('#f-momento').value = fmtT(vd.currentTime);
  alternarForm.quadro = quadroDoVideo(vd);
  const q = $('#f-quadro'); q.replaceChildren(...(alternarForm.quadro ? [el('img', { src: alternarForm.quadro, alt: 'Quadro pausado', style: 'width:90px;border-radius:6px' })] : []));
}
function ajusteNoMomento() { alternarForm(true); usarPontoAtual(); }
function irPara(t) {
  const vd = carrossel.video; if (!vd) return;
  $('#folha').scrollTo({ top: 0, behavior: 'smooth' }); vd.currentTime = t; vd.pause();
}
function enviarAjuste() {
  const v = (id) => ($(id) ? $(id).value.trim() : '');
  const mt = v('#f-momento'), mom = mt ? lerT(mt) : null;
  if (mt && mom == null) return avisar('Escreva o momento assim: 0:07.');
  const modo = alternarForm.modo || 'ajuste', tipo = modo === 'oficial' ? 'roteiro_oficial' : modo === 'roteiro' ? 'ajuste_roteiro' : 'ajuste';
  const acao = base(tipo, { slide: v('#f-slide'), alvo: v('#f-alvo'), momento: mom, quadro: mom != null ? (alternarForm.quadro || '') : '', texto: v('#f-texto'), ref: v('#f-ref'), fundo: v('#f-fundo'), audio: gravacao && gravacao.pronto ? gravacao.segundos : 0, transcricao: gravacao && gravacao.pronto ? (gravacao.transcricao || '').trim() : '' });
  if (!acao.texto && !acao.audio && !acao.ref && !acao.fundo) return avisar(modo === 'oficial' ? 'Grave um áudio ou cole o roteiro.' : 'Escreva, grave um áudio ou cole um link.');
  const blob = gravacao && gravacao.pronto ? gravacao.blob : null;
  gravar(acao, { audioBlob: blob, quadroB64: acao.quadro }); alternarForm.quadro = ''; alternarForm.aberto = false; pararGravacao(true); desenhar();
  avisar(modo === 'oficial' ? 'Roteiro oficial enviado. Obrigada!' : 'Pedido enviado.');
}

/* ---------- chat (ideias, dúvidas e sugestões) ----------
   Todos escrevem pelo próprio app (o nome vem da tela de entrada). "respostas" no conteudo.json ainda aparece, como mensagem da Mari.
   Mensagens antigas das abas Ideias (id 'ideias') e Dúvidas (id 'duvidas') aparecem aqui também. */
const CATEGORIAS = [['ideia', '💡 Ideia'], ['duvida', '❓ Dúvida'], ['sugestao', '✨ Sugestão'], ['gostei', '❤️ Post que gostei']];
let categoria = '';  // nenhuma marcada; tocar de novo desmarca
function linkar(txt) {
  const partes = String(txt || '').split(/(https?:\/\/\S+)/g);
  return partes.map((x) => (/^https?:\/\//.test(x) ? el('a', { href: x, target: '_blank', rel: 'noopener' }, x) : x));
}
const bolhaBot = (...c) => el('div', { class: 'bolha bot' }, ...c);
const respostaDa = (uid) => (D.respostas || []).find((r) => r.para === uid);
function catDa(a) { if (a.id === 'chat') return a.categoria || ''; return a.tipo === 'duvida' ? 'duvida' : a.resposta === 'gostei' ? 'gostei' : 'ideia'; }
/* conversa entre as pessoas: as minhas à direita com tiques, as dos outros à esquerda com o nome.
   ✓ = só neste aparelho (ainda enviando) · ✓✓ cinza = enviada · ✓✓ azul = alguém respondeu depois */
/* transcrição do áudio: vem do navegador (campo transcricao) ou do script transcrever_audios.py (ação id 'transcricao', campo para) */
function transcricaoDe(a) {
  if (!a || !a.audio) return '';
  if (a.transcricao) return a.transcricao;
  const t = ler().filter((x) => x.id === 'transcricao' && x.para === a.uid).pop() || ((D && D.transcricoes) || []).find((x) => x.para === a.uid);
  return t ? t.texto : '';
}
const momentoDe = (a) => { const n = parseInt(String(a.uid || '').slice(0, -4), 36); return isNaN(n) ? 0 : n; };
const souEu = (quem) => quem === (NOME || CLIENTE);
function chatView() {
  const ac = ler().filter((a) => a.id === 'chat' || (a.id === 'duvidas' && a.tipo === 'duvida') || (a.id === 'ideias' && ['ideia', 'ideia_explica'].includes(a.tipo)));
  const linhas = ac.map((a) => ({ a, quem: autorDe(a), t: momentoDe(a) }));
  for (const r of D.respostas || []) {  // respostas antigas escritas no conteudo.json
    const pai = linhas.find((l) => l.a.uid === r.para);
    linhas.push({ a: { texto: r.texto, quando: r.quando || '', uid: '' }, quem: r.quem || 'StudioLuz', t: pai ? pai.t + 1 : 0, fixa: true });
  }
  linhas.sort((x, y) => x.t - y.t);
  const msgs = linhas.map((l, i) => {
    const a = l.a, minha = souEu(l.quem), cat = l.fixa ? null : catDa(a);
    const rot = cat ? ((CATEGORIAS.find(([k]) => k === cat) || [])[1] || '') : '';
    const respondida = linhas.slice(i + 1).some((o) => o.quem !== l.quem);
    const tique = minha && !l.fixa && el('span', { class: 'tique' + (respondida ? ' lida' : ''), title: a.local ? 'enviando' : respondida ? 'respondida' : 'enviada' }, a.local ? '✓' : '✓✓');
    const cab = [minha ? '' : l.quem, rot, a.post ? 'sobre: ' + ((achar(a.post) || {}).titulo || a.post) : ''].filter(Boolean).join(' · ');
    return el('div', { class: 'bolha ' + (minha ? 'eu' : 'outro') }, cab && el('div', { class: 'sobre' }, cab),
      ...linkar(a.texto), a.audio ? el('div', {}, '🎙 áudio de ' + a.audio + ' s') : null,
      el('span', { class: 'quando' }, a.quando, minha && !l.fixa ? [' · ', el('a', { href: '#', class: 'link-desfazer', onclick: (e) => { e.preventDefault(); desfazer(a); } }, 'apagar')] : null, tique ? [' ', tique] : null));
  });
  let esperando = false;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const l = linhas[i], tr = transcricaoDe(l.a);
    const lado = souEu(l.quem) ? 'eu' : 'outro';
    if (tr) msgs.splice(i + 1, 0, el('div', { class: 'bolha transcricao ' + lado }, el('div', { class: 'sobre' }, '📝 Transcrição do áudio'), tr));
    else if (l.a.audio && ENVIO_URL && Date.now() - l.t < 3 * 60000) { esperando = true; msgs.splice(i + 1, 0, el('div', { class: 'bolha transcricao ' + lado }, '📝 transcrevendo…')); }
  }
  clearTimeout(chatView.t); if (esperando) chatView.t = setTimeout(carregarRemotas, 5000);
  if (!msgs.length) msgs.push(el('p', { class: 'chat-vazio' }, 'Nenhuma mensagem ainda.'));
  const opcoes = [...todos().filter((p) => lugarDe(p) === 'feed').sort((x, y) => (dataDe(x) || '').localeCompare(dataDe(y) || '')), ...destaques()];
  const comp = el('div', { class: 'composer' },
    el('p', { class: 'dica', style: 'margin:0' }, 'Marcar o tipo é opcional (toque de novo para desmarcar):'), el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Tipo de mensagem (opcional)' }, CATEGORIAS.map(([k, r]) => el('button', { class: 'chip' + (k === categoria ? ' ativa' : ''), role: 'radio', 'aria-checked': String(k === categoria), onclick: (ev) => { categoria = categoria === k ? '' : k; document.querySelectorAll('.chip').forEach((x) => { const on = x.dataset.cat === categoria; x.classList.toggle('ativa', on); x.setAttribute('aria-checked', String(on)); }); }, 'data-cat': k }, r))),
    el('select', { id: 'c-post' }, el('option', { value: '' }, 'Sobre um post ou destaque? (opcional)'), opcoes.map((p) => el('option', { value: p.id }, ehDestaque(p) ? 'Destaque · ' + p.nome : dataCurta(dataDe(p)) + ' · ' + p.titulo))),
    el('textarea', { id: 'c-texto', placeholder: 'Escreva, cole um link ou grave um áudio' }),
    el('div', { class: 'linha' }, el('button', { class: 'gravar', id: 'c-gravar', onclick: alternarGravacao }, '🎙 Gravar áudio'), el('span', { id: 'c-tempo', class: 'dica' }),
      el('button', { class: 'enviar', onclick: enviarChat }, 'Enviar')));
  setTimeout(() => { const t = document.querySelector('#grade .bolha:last-of-type'); if (t && aba === 'chat' && linhas.length) t.scrollIntoView({ block: 'nearest' }); }, 0);
  return [el('div', { class: 'chat' }, msgs), comp];
}
function enviarChat() {
  const texto = $('#c-texto').value.trim(), blob = gravacao && gravacao.pronto ? gravacao.blob : null, seg = blob ? gravacao.segundos : 0;
  if (!texto && !blob) return avisar('Escreva, cole um link ou grave um áudio.');
  gravar({ id: 'chat', tipo: 'chat', categoria, versao: 0, quando: agora(), post: $('#c-post').value, texto, audio: seg, transcricao: blob ? (gravacao.transcricao || '').trim() : '' }, { audioBlob: blob });
  pararGravacao(true); montarGrade(); avisar('Mensagem enviada.');
}

/* ---------- áudio ---------- */
async function alternarGravacao(ev) {
  const pf = ev && ev.currentTarget && ev.currentTarget.id.startsWith('c-') ? 'c-' : '';
  if (gravacao && gravacao.rec && gravacao.rec.state === 'recording') return pararGravacao(false);
  if (!navigator.mediaDevices || !window.MediaRecorder) return avisar('Este navegador não grava áudio. Escreva o pedido.');
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return avisar('Preciso da permissão do microfone para gravar.'); }
  const rec = new MediaRecorder(fluxo), partes = [], inicio = Date.now();
  const g = gravacao = { rec, fluxo, pronto: false, segundos: 0 };
  rec.ondataavailable = (e) => partes.push(e.data);
  rec.onstop = () => {
    fluxo.getTracks().forEach((t) => t.stop()); clearInterval(g.relogio);
    if (g.descartar) return;
    g.blob = new Blob(partes, { type: rec.mimeType }); g.pronto = true;
    g.segundos = Math.max(1, Math.round((Date.now() - inicio) / 1000));
    const b = $('#' + pf + 'gravar'); if (!b) return;
    b.classList.remove('gravando'); b.textContent = '🎙 Gravar de novo'; $('#' + pf + 'tempo').textContent = '';
    const antigo = b.parentNode.querySelector('audio'); if (antigo) antigo.remove();
    b.parentNode.append(el('audio', { controls: true, src: URL.createObjectURL(g.blob) }));
  };
  rec.start();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (SR && !ios) {
    try {
      const voz = new SR(); voz.lang = 'pt-BR'; voz.continuous = true; voz.interimResults = false; g.transcricao = '';
      voz.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) g.transcricao += e.results[i][0].transcript + ' '; };
      voz.onend = () => { if (g.rec.state === 'recording') { try { voz.start(); } catch {} } };
      voz.start(); g.voz = voz;
    } catch { /* sem transcrição no navegador: o script do computador transcreve depois */ }
  }
  $('#' + pf + 'gravar').classList.add('gravando'); $('#' + pf + 'gravar').textContent = '■ Parar';
  g.relogio = setInterval(() => { const t = $('#' + pf + 'tempo'); if (t) t.textContent = Math.round((Date.now() - inicio) / 1000) + ' s'; }, 500);
}
function pararGravacao(descartar) {
  if (!gravacao) return;
  gravacao.descartar = descartar;
  if (gravacao.rec && gravacao.rec.state === 'recording') gravacao.rec.stop();
  if (gravacao.voz) { try { gravacao.voz.stop(); } catch {} }
  if (descartar) gravacao = null;
}

/* ---------- início ---------- */
document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => { if (ORG.ativo) return avisar('Salve ou cancele a nova ordem primeiro.'); if (aba === 'chat') pararGravacao(true); aba = b.dataset.aba; montarGrade(); }));
$('#voltar').addEventListener('click', () => { if (history.state && history.state.id) history.back(); else { history.replaceState(null, '', location.pathname); fechar(); } });
window.addEventListener('popstate', () => { const id = decodeURIComponent(location.hash.slice(1)); if (id && achar(id)) abrir(id, false); else fechar(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aberto) $('#voltar').click(); });
/* ---------- quem está usando (pedido do nome, guardado neste aparelho) ---------- */
function mostrarNome() { $('#quem-sou').textContent = NOME ? 'Você: ' + NOME + ' · trocar' : 'Quem é você?'; }
function ultimoNome() { try { return localStorage.getItem(CHAVE_NOME) || ''; } catch { return ''; } }
function pedirNome(obrigatorio) {
  const fundo = el('div', { class: 'entrada' });
  const salvar = (n) => { n = String(n || '').trim(); if (!n) return avisar('Escreva o seu nome.');
    NOME = n; try { sessionStorage.setItem(CHAVE_NOME, n); localStorage.setItem(CHAVE_NOME, n); } catch {} fundo.remove(); mostrarNome(); if (D) { montarGrade(); if (aberto) desenhar(); } };
  const campo = el('input', { type: 'text', placeholder: 'Ou escreva o seu nome', autocomplete: 'name', onkeydown: (e) => { if (e.key === 'Enter') salvar(campo.value); } });
  fundo.append(el('div', { class: 'cartao' },
    el('b', {}, 'Quem está aprovando?'),
    el('p', { class: 'dica' }, 'Assim cada aprovação e cada pedido fica registrado com o nome certo.'),
    el('div', { class: 'escolhas' }, [CLIENTE, ...EQUIPE].map((n) => el('button', { class: 'botao' + (n === ultimoNome() ? ' primario' : ''), onclick: () => salvar(n) }, n))),
    campo, el('button', { class: 'botao azul', onclick: () => salvar(campo.value) }, 'Entrar'),
    !obrigatorio && el('button', { class: 'botao', onclick: () => fundo.remove() }, 'Cancelar')));
  document.body.append(fundo);
}
ligarArrasto();
$('#quem-sou').addEventListener('click', () => pedirNome(false));
mostrarNome();

fetch('posts.json', { cache: 'no-store' }).then((r) => r.json()).then((d) => {
  D = d; montarPerfil(); montarGrade(); carregarRemotas();
  if (!NOME) pedirNome(true);
  const id = decodeURIComponent(location.hash.slice(1)); if (id && achar(id)) abrir(id, false);
}).catch(() => { $('#grade').replaceChildren(el('p', { class: 'vazio' }, 'Não consegui carregar os posts. Atualize a página.')); });
