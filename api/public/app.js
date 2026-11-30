(function () {
  const DEVICE = 'esp32-alarme-01';
  const API = '/api/devices/' + DEVICE;
  const INTERVALO_MS = 2000;
  const PENDENTE_MAX_S = 20;
  const $ = (id) => document.getElementById(id);

  let atuadorAtual = null;
  let enviando = false;
  let ultimaChave = null;
  let disparoPendente = null;   // receivedAt do disparo ainda não reconhecido
  let reconhecido = null;       // receivedAt do último disparo reconhecido

  // chave guardada só na sessão do navegador
  let chaveMemoria = '';
  function getChave() {
    try { return sessionStorage.getItem('alarme_chave') || chaveMemoria; } catch (e) { return chaveMemoria; }
  }
  function setChave(v) {
    chaveMemoria = v;
    try { if (v) sessionStorage.setItem('alarme_chave', v); else sessionStorage.removeItem('alarme_chave'); } catch (e) {}
  }
  function abrirChave() {
    $('campoChave').value = '';
    $('modalChave').showModal();
  }

  function fmtData(iso) {
    return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '--';
  }
  function fmtCurta(iso) {
    return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--';
  }
  let faviconAlarme = null;
  function setFavicon(alarme) {
    if (faviconAlarme === alarme) return;
    faviconAlarme = alarme;
    const cor = alarme ? '%23ff4d3d' : '%2333ff66';
    const forma = alarme
      ? "%3Cpath d='M7 18v-6a5 5 0 0 1 10 0v6z' fill='" + cor + "'/%3E%3Cpath d='M5 18h14v3H5zM12 2.5v2.5M4.5 6l1.7 1.7M19.5 6l-1.7 1.7' stroke='" + cor + "' stroke-width='1.8' fill='" + cor + "' stroke-linecap='round'/%3E"
      : "%3Cpath d='M12 3.5l7 2.6v5.6c0 4.4-3 7.4-7 8.8-4-1.4-7-4.4-7-8.8V6.1z' fill='" + cor + "'/%3E%3Cpath d='M8.8 12l2.2 2.2 4.2-4.4' stroke='%23050805' stroke-width='2' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E";
    $('favicon').setAttribute('href', "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='4' fill='%23050805'/%3E" + forma + "%3C/svg%3E");
  }
  function fmtHora(iso) {
    return iso ? new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '--';
  }
  function fmtDuracao(seg) {
    if (seg == null) return '--';
    if (seg < 60) return seg + ' s';
    const m = Math.floor(seg / 60);
    if (m < 60) return m + ' min ' + (seg % 60) + ' s';
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function fmtUptime(ms) {
    return typeof ms === 'number' ? Math.round(ms / 1000) + ' s' : '--';
  }
  function setTexto(id, texto, classe) {
    const el = $(id);
    el.textContent = texto;
    if (classe !== undefined) {
      el.className = el.className.replace(/\b(ok|alerta|espera|mudo|piscando)\b/g, '').trim();
      if (classe) el.className = (el.className + ' ' + classe).trim();
    }
  }
  function setLed(id, cor) {
    $(id).className = 'led' + (cor ? ' on-' + cor : '');
  }
  function log(texto, tipo) {
    const box = $('log');
    const d = document.createElement('div');
    if (tipo) d.className = tipo;
    d.textContent = fmtHora(new Date().toISOString()) + '  ' + texto;
    box.appendChild(d);
    while (box.children.length > 60) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  async function pegar(caminho) {
    const r = await fetch(API + caminho);
    let body = {};
    try { body = await r.json(); } catch (e) {}
    return { ok: r.ok, status: r.status, body };
  }

  // Disparo = armado + movimento depois de armar, ainda não reconhecido
  function detectarDisparo(hi, ac, armado) {
    if (!armado || !hi.ok) return;
    const desde = ac.confirmedAt ? new Date(ac.confirmedAt).getTime() : 0;
    const ev = hi.body.history.find((h) => h.sensorPIR && new Date(h.receivedAt).getTime() >= desde);
    if (ev && ev.receivedAt !== reconhecido && ev.receivedAt !== disparoPendente) {
      disparoPendente = ev.receivedAt;
      log('!! DISPARO – ZONA 1 – movimento às ' + fmtHora(ev.receivedAt), 'err');
    }
  }

  function renderStatusGeral(armado, pendente, ac) {
    const status = $('statusGeral');
    const icone = $('statusIcone').firstElementChild;
    let texto, classe, ic;
    if (disparoPendente) { texto = 'ALARME DISPARADO'; classe = 'alerta'; ic = 'i-siren'; }
    else if (pendente) { texto = 'AGUARDANDO CONFIRMAÇÃO'; classe = 'espera'; ic = 'i-shield'; }
    else if (armado) { texto = 'SISTEMA ARMADO'; classe = 'ok'; ic = 'i-shield'; }
    else if (ac) { texto = 'SISTEMA DESARMADO'; classe = 'mudo'; ic = 'i-shield-off'; }
    else { texto = 'ESTADO DESCONHECIDO'; classe = 'mudo'; ic = 'i-shield-off'; }
    status.className = classe + (disparoPendente || pendente ? ' piscando' : '');
    $('statusTexto').textContent = texto;
    icone.setAttribute('href', '#' + ic);
    document.body.classList.toggle('disparo', !!disparoPendente);
    document.title = (disparoPendente ? '!! DISPARO – ' : '') + 'Central de Alarme PIR';
    setFavicon(!!disparoPendente);
    if (disparoPendente) $('alarmeTexto').textContent = 'ALARME DISPARADO – ZONA 1 – ' + fmtHora(disparoPendente);
  }

  function renderLeds(armado, pendente, pr) {
    setLed('ledArmado', armado ? 'verde' : '');
    setLed('ledDisparo', disparoPendente ? 'vermelho' : '');
    setLed('ledPendente', pendente ? 'ambar' : '');
    if (!pr || !pr.ok) setLed('ledCom', 'vermelho');
    else setLed('ledCom', pr.body.online ? 'verde' : 'vermelho');
  }

  function renderSensor(r, armado, ac) {
    if (!r.ok) {
      setTexto('sensorGrande', r.status === 404 ? 'SEM DADOS' : 'INDISPONÍVEL', 'mudo');
      return;
    }
    const s = r.body.state;
    const desde = ac && ac.confirmedAt ? new Date(ac.confirmedAt).getTime() : 0;
    const movimentoAgora = armado && s.sensorPIR && new Date(s.receivedAt).getTime() >= desde;
    if (!armado) setTexto('sensorGrande', 'ZONA INATIVA', 'mudo');
    else if (movimentoAgora) setTexto('sensorGrande', '!! MOVIMENTO !!', 'alerta piscando');
    else setTexto('sensorGrande', 'ZONA LIVRE', 'ok');
    setTexto('sensorHora', fmtCurta(s.receivedAt));
    setTexto('sensorUptime', fmtUptime(s.timestamp));
  }

  function renderAtuador(r) {
    if (!r.ok) {
      atuadorAtual = null;
      setTexto('atuadorGrande', r.status === 404 ? 'SEM DADOS' : 'INDISPONÍVEL', 'mudo');
      return;
    }
    const a = r.body.actuator;
    atuadorAtual = a;
    if (a.confirmed === 'ON') setTexto('atuadorGrande', 'ARMADO', 'ok');
    else if (a.confirmed === 'OFF') setTexto('atuadorGrande', 'DESARMADO', 'mudo');
    else setTexto('atuadorGrande', 'DESCONHECIDO', 'mudo');

    setTexto('atuadorDesejado', a.desired === 'ON' ? 'ARMAR' : a.desired === 'OFF' ? 'DESARMAR' : '--');
    if (a.status === 'pending') {
      const seg = Math.round((Date.now() - new Date(a.sentAt).getTime()) / 1000);
      setTexto('atuadorStatus', 'PENDENTE (há ' + fmtDuracao(seg) + ')', 'espera piscando');
    } else {
      setTexto('atuadorStatus', 'CONFIRMADO', 'ok');
    }
    setTexto('atuadorConfirmadoEm', fmtCurta(a.confirmedAt));

    const chave = a.requestId + ':' + a.status;
    if (ultimaChave !== null && chave !== ultimaChave && a.status === 'confirmed') {
      log('< CONFIRMADO pelo ESP32: sistema ' + (a.confirmed === 'ON' ? 'ARMADO' : 'DESARMADO') + ' (' + a.requestId + ')', 'conf');
    }
    ultimaChave = chave;
  }

  function renderPresenca(r) {
    if (!r.ok) {
      setTexto('presencaGrande', r.status === 404 ? 'SEM DADOS' : 'INDISPONÍVEL', 'mudo');
      return;
    }
    const p = r.body;
    if (p.online) setTexto('presencaGrande', 'ONLINE', 'ok');
    else setTexto('presencaGrande', 'OFFLINE', 'alerta');
    setTexto('presencaHora', fmtCurta(p.lastSeen));
    setTexto('presencaHa', fmtDuracao(p.secondsSinceLastSeen));
  }

  function renderHistorico(r) {
    const corpo = $('histCorpo');
    corpo.textContent = '';
    if (!r.ok) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 4; td.className = 'mudo';
      td.textContent = r.status === 404 ? 'sem registros' : 'histórico indisponível';
      tr.appendChild(td); corpo.appendChild(tr);
      return;
    }
    r.body.history.forEach((h, i) => {
      const tr = document.createElement('tr');
      const cel = (t, c) => { const td = document.createElement('td'); td.textContent = t; if (c) td.className = c; tr.appendChild(td); };
      cel(String(i + 1).padStart(2, '0'), 'mudo');
      cel(fmtData(h.receivedAt));
      cel(h.sensorPIR ? 'MOVIMENTO' : 'LIVRE', h.sensorPIR ? 'alerta' : 'ok');
      cel(fmtUptime(h.timestamp));
      corpo.appendChild(tr);
    });
  }

  // Regras dos botões:
  //  - armado confirmado    -> Armar bloqueado
  //  - desarmado confirmado -> Desarmar bloqueado
  //  - comando pendente     -> ambos bloqueados (até PENDENTE_MAX_S)
  function atualizarBotoes() {
    const a = atuadorAtual;
    const semEstado = !a;
    let pendente = false;
    if (a && a.status === 'pending') {
      const seg = (Date.now() - new Date(a.sentAt).getTime()) / 1000;
      pendente = seg < PENDENTE_MAX_S;
    }
    const ocupado = enviando || pendente;
    const armado = !!a && a.confirmed === 'ON';
    const desarmado = !!a && a.confirmed === 'OFF';
    $('btnOn').disabled = semEstado || ocupado || armado;
    $('btnOff').disabled = semEstado || ocupado || desarmado;
  }

  function mostrarApi(ok, texto) {
    setTexto('apiStatus', texto, ok ? 'ok' : 'alerta');
  }

  async function atualizar() {
    try {
      const [st, ac, pr, hi] = await Promise.all([
        pegar('/state'), pegar('/actuator'), pegar('/presence'), pegar('/history?limit=10'),
      ]);
      const banner = $('banner');
      const todos = [st, ac, pr, hi];
      if (todos.some((x) => x.status === 503)) {
        banner.style.display = 'block';
        banner.textContent = '!! BANCO DE DADOS (REDIS) INDISPONÍVEL !!';
        mostrarApi(true, 'ONLINE (REDIS OFFLINE)');
      } else if (todos.every((x) => x.status === 404)) {
        banner.style.display = 'block';
        banner.textContent = '!! DISPOSITIVO ' + DEVICE + ' NÃO ENCONTRADO !!';
        mostrarApi(true, 'ONLINE');
      } else {
        banner.style.display = 'none';
        mostrarApi(true, 'ONLINE');
      }

      const a = ac.ok ? ac.body.actuator : null;
      const armado = !!a && a.confirmed === 'ON';
      const pendente = !!a && a.status === 'pending';

      renderAtuador(ac);
      detectarDisparo(hi, a, armado);
      renderSensor(st, armado, a);
      renderPresenca(pr);
      renderHistorico(hi);
      renderStatusGeral(armado, pendente, a);
      renderLeds(armado, pendente, pr);
      atualizarBotoes();
    } catch (e) {
      mostrarApi(false, 'OFFLINE');
      setLed('ledCom', 'vermelho');
      const banner = $('banner');
      banner.style.display = 'block';
      banner.textContent = '!! SEM CONEXÃO COM A API !!';
    }
  }

  async function enviar(cmd) {
    const chaveAcesso = getChave();
    if (!chaveAcesso) {
      log('< informe a chave de acesso para enviar comandos', 'err');
      abrirChave();
      return;
    }
    enviando = true;
    atualizarBotoes();
    const nome = cmd === 'ON' ? 'ARMAR' : 'DESARMAR';
    log('> enviando comando ' + nome + '...', 'pend');
    try {
      const r = await fetch(API + '/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': chaveAcesso },
        body: JSON.stringify({ command: cmd }),
      });
      let b = {};
      try { b = await r.json(); } catch (e) {}
      if (r.status === 202) log('< ACEITO pela API (' + b.actuator.requestId + '), status PENDENTE', 'pend');
      else if (r.status === 401 || r.status === 403) {
        log('< ACESSO NEGADO (' + r.status + '): chave inválida', 'err');
        setChave('');
        abrirChave();
      }
      else log('< ERRO ' + r.status + ' ' + (b.erro || ''), 'err');
    } catch (e) {
      log('< FALHA DE REDE: API inacessível', 'err');
    }
    enviando = false;
    await atualizar();
  }

  function reconhecer() {
    if (!disparoPendente) return;
    log('< disparo reconhecido (' + fmtHora(disparoPendente) + ')');
    reconhecido = disparoPendente;
    disparoPendente = null;
    atualizar();
  }

  $('btnOn').addEventListener('click', () => enviar('ON'));
  $('btnOff').addEventListener('click', () => enviar('OFF'));
  $('btnAck').addEventListener('click', reconhecer);

  const modal = $('modalLog');
  $('btnLog').addEventListener('click', () => {
    modal.showModal();
    $('log').scrollTop = $('log').scrollHeight;
  });
  $('btnFechar').addEventListener('click', () => modal.close());

  const modalChave = $('modalChave');
  $('btnChave').addEventListener('click', abrirChave);
  $('btnChaveCancelar').addEventListener('click', () => modalChave.close());
  $('formChave').addEventListener('submit', (e) => {
    e.preventDefault();
    setChave($('campoChave').value.trim());
    modalChave.close();
    log('> chave de acesso registrada nesta sessão');
  });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

  const relogio = () => { $('relogio').textContent = fmtData(new Date().toISOString()); };
  relogio();
  setInterval(relogio, 1000);

  log('> central iniciada');
  atualizar();
  setInterval(atualizar, INTERVALO_MS);
})();
