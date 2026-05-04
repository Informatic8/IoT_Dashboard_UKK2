let client = null;
let msgCount = 0;
const MAX_POINTS = 40;

// Buffer semua data log untuk keperluan download
const logDataBuffer = [];

// Status relay lokal
const relayStates = [false, false, false, false];

// lastRelayManualUntil = timestamp ABSOLUT sampai kapan relay terkunci dari override payload sensor.
// Lock 1 detik cukup — ESP32 langsung publishData() setelah terima perintah (<1 detik round-trip).
let lastRelayManualUntil = 0;
const RELAY_MANUAL_LOCK_MS = 2000;

// ── THROTTLE 3 DETIK (chart + log tabel diupdate bersamaan) ──
let lastUpdateTime = 0;
const UPDATE_INTERVAL = 2000; // ms

// ── UTILS ──
function ts() {
  return new Date().toTimeString().slice(0, 8);
}

// ── SAFE ELEMENT HELPER ──
function setEl(id, fn) {
  const el = document.getElementById(id);
  if (el) fn(el);
  else console.warn('[Dashboard] Element tidak ditemukan: #' + id);
}

// ── LOG TABLE ──
let logRowCounter = 0;
const lastSensorState = { temp: '--', humi: '--', ldr: null };

function updateLogBadge() {
  const badge = document.getElementById('logRowCount');
  if (badge) badge.textContent = logRowCounter + ' DATA';
}

function addTableRow() {
  const now = Date.now();
  if (now - lastUpdateTime < UPDATE_INTERVAL) return;
  lastUpdateTime = now;

  const tbody = document.getElementById('logBody');
  if (!tbody) return;

  const placeholder = tbody.querySelector('.log-placeholder-row');
  if (placeholder) placeholder.remove();

  logRowCounter++;
  const no = logRowCounter;
  const t  = ts();

  const ldrState = lastSensorState.ldr;
  let ldrText = '\u2014';
  let ldrHTML = '<span class="ldr-cell-wait">\u2014</span>';
  if (ldrState === true)  { ldrHTML = '<span class="ldr-cell ldr-cell-terang">\u2600 TERANG</span>'; ldrText = 'TERANG'; }
  if (ldrState === false) { ldrHTML = '<span class="ldr-cell ldr-cell-gelap">\u25CF GELAP</span>';   ldrText = 'GELAP';  }

  const tr = document.createElement('tr');
  tr.className = 'log-row log-row-new';
  tr.innerHTML =
    '<td class="col-no"><span class="row-no">' + String(no).padStart(2,'0') + '</span></td>' +
    '<td class="col-suhu"><span class="val-temp">' + (lastSensorState.temp !== '--' ? parseFloat(lastSensorState.temp).toFixed(1) : '--') + '</span></td>' +
    '<td class="col-hum"><span class="val-hum">' + (lastSensorState.humi !== '--' ? parseFloat(lastSensorState.humi).toFixed(1) : '--') + '</span></td>' +
    '<td class="col-ldr">' + ldrHTML + '</td>' +
    '<td class="col-update"><span class="val-time">' + t + '</span></td>';

  tbody.insertBefore(tr, tbody.firstChild);
  setTimeout(function() { tr.classList.remove('log-row-new'); }, 2000);
  while (tbody.children.length > 60) tbody.lastChild.remove();

  logDataBuffer.push({
    no:    no,
    suhu:  lastSensorState.temp !== '--' ? parseFloat(lastSensorState.temp).toFixed(1) : '--',
    humi:  lastSensorState.humi !== '--' ? parseFloat(lastSensorState.humi).toFixed(1) : '--',
    ldr:   ldrText,
    waktu: t
  });

  updateLogBadge();
  var wrap = document.querySelector('.log-table-wrap');
  if (wrap) wrap.scrollTop = 0;
}

function addLog(msg, type) {
  console.log('[' + (type || 'INFO') + '] ' + ts() + ' ' + msg);
}

function setStatus(type, text) {
  var badge     = document.getElementById('statusBadge');
  var label     = document.getElementById('statusLabel');
  var liveDot   = document.querySelector('.log-live-dot');
  var liveLabel = document.querySelector('.log-live-label');

  if (!badge || !label) return;

  badge.className = 'status-pill' + (type === 'ok' ? ' connected' : type === 'err' ? ' error' : '');
  label.textContent = text;

  var isOnline = (type === 'ok');
  if (liveDot)   liveDot.classList.toggle('live', isOnline);
  if (liveLabel) liveLabel.classList.toggle('live', isOnline);
}

// ── RELAY UI ──
function buildRelayCards() {
  var grid = document.getElementById('relayGrid');
  if (!grid) return;
  grid.innerHTML = '';
  for (var i = 0; i < 4; i++) {
    var card = document.createElement('div');
    card.className = 'relay-card';
    card.id = 'relay' + i;
    card.innerHTML =
      '<div class="relay-top">' +
        '<span class="relay-name">RELAY ' + (i + 1) + '</span>' +
        '<span class="relay-indicator" id="ri' + i + '"></span>' +
      '</div>' +
      '<div class="relay-status" id="rs' + i + '">\u25A0 OFF</div>' +
      '<div class="relay-btns">' +
        '<button class="btn-relay btn-relay-on" onclick="sendRelay(' + i + ',\'ON\')">ON</button>' +
        '<button class="btn-relay btn-relay-off" onclick="sendRelay(' + i + ',\'OFF\')">OFF</button>' +
      '</div>';
    grid.appendChild(card);
  }
}

// ── MODE LED GLOBAL (AUTO / MANUAL) ──
let ledGlobalMode = 'manual';

window.sendAll = function (cmd) {
  if (cmd === 'ALL_ON') {
    // ── FIX #1: Set lock SEBELUM update UI ──
    lastRelayManualUntil = Date.now() + RELAY_MANUAL_LOCK_MS;
    for (var i = 0; i < 4; i++) updateRelayCard(i, true);
  }
  if (cmd === 'ALL_OFF') {
    lastRelayManualUntil = Date.now() + RELAY_MANUAL_LOCK_MS;
    for (var i = 0; i < 4; i++) updateRelayCard(i, false);
  }

  if (cmd === 'TOGGLE_MODE') {
    ledGlobalMode = (ledGlobalMode === 'auto') ? 'manual' : 'auto';
    var isAuto = ledGlobalMode === 'auto';
    var btn = document.getElementById('btnModeToggle');

    document.querySelectorAll('.btn-relay').forEach(function(b) {
      b.disabled = isAuto;
      b.style.opacity = isAuto ? '0.35' : '';
      b.style.cursor  = isAuto ? 'not-allowed' : '';
    });

    if (btn) {
      btn.textContent = isAuto ? 'AUTO' : 'MANUAL';
      btn.className   = 'btn-all ' + (isAuto ? 'btn-all-auto' : 'btn-all-');
    }

    addLog('Mode LED: ' + ledGlobalMode.toUpperCase() + ' — semua relay di-reset OFF', 'ok');
    // Lock 1 detik untuk AUTO maupun MANUAL — indikator langsung ikut tanpa jeda
    lastRelayManualUntil = Date.now() + RELAY_MANUAL_LOCK_MS;
    for (var i = 0; i < 4; i++) updateRelayCard(i, false);
    publish(isAuto ? 'AUTO_ON' : 'AUTO_OFF');
    return;
  }

  publish(cmd);
};

function updateRelayCard(i, state) {
  relayStates[i] = state;
  var card   = document.getElementById('relay' + i);
  var status = document.getElementById('rs' + i);
  if (!card || !status) return;
  card.className     = 'relay-card' + (state ? ' active' : '');
  status.textContent = state ? '\u25B6 ON \u2014 AKTIF' : '\u25A0 OFF';
}

// ── INIT MODE BUTTON ──
// Dipanggil setelah buildRelayCards() agar tombol relay sudah ada di DOM
function initModeButton() {
  var btn = document.getElementById('btnModeToggle');
  if (!btn) return;
  // Default: MANUAL — tombol relay aktif, tombol mode tampil MANUAL
  btn.textContent = 'MANUAL';
  btn.className   = 'btn-all btn-all-manual';
  document.querySelectorAll('.btn-relay').forEach(function(b) {
    b.disabled      = false;
    b.style.opacity = '';
    b.style.cursor  = '';
  });
}
function publish(msg) {
  if (!client || !client.isConnected()) {
    addLog('Tidak terhubung ke broker!', 'err');
    return;
  }
  var topicEl = document.getElementById('cfgPub');
  if (!topicEl) return;
  var topic = topicEl.value.trim();
  var m = new Paho.MQTT.Message(msg);
  m.destinationName = topic;
  client.send(m);
  addLog('[-> ' + topic + '] ' + msg, 'pub');
}

window.sendRelay = function (i, state) {
  // ── FIX #1: Set lock SEBELUM update UI ──
  lastRelayManualUntil = Date.now() + RELAY_MANUAL_LOCK_MS;
  updateRelayCard(i, state === 'ON');
  publish('R' + (i + 1) + '_' + state);
};

// ── MESSAGE HANDLER ──
function onMessage(topic, payload) {
  var t = ts();
  msgCount++;

  setEl('vTime',     function(el) { el.textContent = t; });
  setEl('vTimeSub',  function(el) { el.textContent = 'Update: ' + t; });

  try {
    var d = JSON.parse(payload);
    var anyUpdate = false;

    if (d.temp !== undefined) {
      var valT = parseFloat(d.temp);
      lastSensorState.temp = d.temp;
      setEl('vTemp', function(el) {
        el.innerHTML = '<span class="val-num">' + valT.toFixed(1) + '</span><span class="val-unit"> \u00B0C</span>';
      });
      setEl('subTemp', function(el) { el.textContent = 'DHT11 \u00B7 ' + t; });
      anyUpdate = true;
    }

    if (d.humi !== undefined) {
      var valH = parseFloat(d.humi);
      lastSensorState.humi = d.humi;
      setEl('vHum', function(el) {
        el.innerHTML = '<span class="val-num">' + valH.toFixed(1) + '</span><span class="val-unit"> %</span>';
      });
      setEl('subHum', function(el) { el.textContent = 'DHT11 \u00B7 ' + t; });
      anyUpdate = true;
    }

    if (d.ldr !== undefined) {
      var terang = (d.ldr === 1 || d.ldr === '1');
      lastSensorState.ldr = terang;
      setEl('vLdr', function(el) {
        el.innerHTML = '<span class="ldr-pill ' + (terang ? 'ldr-terang' : 'ldr-gelap') + '">' + (terang ? '\u2600 TERANG' : '\uD83C\uDF19 GELAP') + '</span>';
      });
      setEl('subLdr', function(el) { el.textContent = 'LDR \u00B7 ' + t; });
      anyUpdate = true;
    }

    // Sync mode AUTO/MANUAL dari payload Arduino
    if (d.mode !== undefined) {
      var hwAuto = (d.mode === 'AUTO');
      // Update UI mode jika berbeda dari state web saat ini
      if ((hwAuto && ledGlobalMode !== 'auto') || (!hwAuto && ledGlobalMode !== 'manual')) {
        ledGlobalMode = hwAuto ? 'auto' : 'manual';
        var modeBtn = document.getElementById('btnModeToggle');
        document.querySelectorAll('.btn-relay').forEach(function(b) {
          b.disabled = hwAuto;
          b.style.opacity = hwAuto ? '0.35' : '';
          b.style.cursor  = hwAuto ? 'not-allowed' : '';
        });
        if (modeBtn) {
          modeBtn.textContent = hwAuto ? 'AUTO' : 'MANUAL';
          modeBtn.className   = 'btn-all ' + (hwAuto ? 'btn-all-auto' : 'btn-all-manual');
        }
        // Saat mode berubah: reset relay ke OFF, lock hanya berlaku untuk MANUAL
        for (var ri = 0; ri < 4; ri++) updateRelayCard(ri, false);
        if (!hwAuto) lastRelayManualUntil = Date.now() + RELAY_MANUAL_LOCK_MS;
      }
    }

    // Update indikator relay dari payload hardware
    if (d.r && Array.isArray(d.r)) {
      if (ledGlobalMode === 'auto') {
        // AUTO: langsung update tanpa lock — Arduino yang pegang kendali relay
        d.r.forEach(function(v, i) { updateRelayCard(i, v === 1 || v === '1'); });
      } else {
        // MANUAL: update hanya jika lock sudah habis (proteksi dari override klik user)
        if (Date.now() > lastRelayManualUntil) {
          d.r.forEach(function(v, i) { updateRelayCard(i, v === 1 || v === '1'); });
        }
      }
    }

    if (anyUpdate) addTableRow();

  } catch (e) {
    addLog('[WARN] Bukan JSON valid: ' + payload.slice(0, 60), 'err');
  }

  addLog('[<- ' + topic + '] ' + payload.slice(0, 90));
}

// ── DOWNLOAD CSV ──
window.downloadCSV = function () {
  if (logDataBuffer.length === 0) {
    alert('Belum ada data untuk diunduh.');
    return;
  }

  var header = 'NO,SUHU (C),KELEMBABAN (%),LDR,WAKTU\n';
  var rows = logDataBuffer.map(function(r) {
    return r.no + ',' + r.suhu + ',' + r.humi + ',' + r.ldr + ',' + r.waktu;
  }).join('\n');

  var csvContent = header + rows;
  var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  var url  = URL.createObjectURL(blob);
  var a    = document.createElement('a');
  var now  = new Date();
  var nama = 'log_mqtt_' + now.toISOString().slice(0,10) + '_' + now.toTimeString().slice(0,8).replace(/:/g,'-') + '.csv';

  a.href     = url;
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

// ── CONNECT / DISCONNECT ──
window.toggleConnect = function () {
  if (client && client.isConnected()) {
    client.disconnect();
    client = null;
    setEl('btnConn', function(el) {
      el.classList.remove('disconnect');
      document.getElementById('btnConnLabel').textContent = 'HUBUNGKAN';
    });
    setStatus('', 'OFFLINE');
    addLog('Koneksi diputus oleh pengguna.', 'err');
    return;
  }

  var url      = document.getElementById('cfgBroker') ? document.getElementById('cfgBroker').value.trim() : '';
  var user     = document.getElementById('cfgUser')   ? document.getElementById('cfgUser').value.trim()   : '';
  var pass     = document.getElementById('cfgPass')   ? document.getElementById('cfgPass').value.trim()   : '';
  var topicSub = document.getElementById('cfgSub')    ? document.getElementById('cfgSub').value.trim()    : '';

  if (!url) { addLog('URL broker tidak boleh kosong!', 'err'); return; }

  var host, port, path;
  try {
    var u = new URL(url);
    host = u.hostname;
    port = parseInt(u.port) || 8884;
    path = u.pathname || '/mqtt';
  } catch (e) {
    addLog('URL broker tidak valid!', 'err');
    return;
  }

  var cid = 'smk_dash_' + Math.random().toString(36).slice(2, 9);
  client = new Paho.MQTT.Client(host, port, path, cid);

  client.onConnectionLost = function (r) {
    setStatus('err', 'TERPUTUS');
    addLog('Koneksi terputus: ' + r.errorMessage, 'err');
    setEl('btnConn', function(el) {
      el.classList.remove('disconnect');
      document.getElementById('btnConnLabel').textContent = 'HUBUNGKAN';
    });
  };

  client.onMessageArrived = function (m) {
    onMessage(m.destinationName, m.payloadString);
  };

  setStatus('', 'CONNECTING...');
  addLog('Menghubungkan ke ' + host + ':' + port + '...');

  client.connect({
    useSSL: url.startsWith('wss'),
    userName: user,
    password: pass,
    timeout: 10,
    onSuccess: function () {
      setStatus('ok', 'ONLINE');
      addLog('Terhubung! Subscribe -> ' + topicSub, 'ok');
      client.subscribe(topicSub);
      setEl('btnConn', function(el) {
        el.classList.add('disconnect');
        document.getElementById('btnConnLabel').textContent = 'PUTUSKAN';
      });
    },
    onFailure: function (e) {
      setStatus('err', 'GAGAL');
      addLog('Gagal: ' + e.errorMessage, 'err');
      setEl('btnConn', function(el) {
        el.classList.remove('disconnect');
        document.getElementById('btnConnLabel').textContent = 'HUBUNGKAN';
      });
      client = null;
    }
  });
};

window.clearLog = function () {
  var tbody = document.getElementById('logBody');
  if (tbody) {
    tbody.innerHTML =
      '<tr class="log-placeholder-row">' +
        '<td colspan="5"><span class="log-placeholder">// Log dibersihkan.</span></td>' +
      '</tr>';
  }
  logRowCounter = 0;
  logDataBuffer.length = 0;
  updateLogBadge();
};

// ── INIT ──
document.addEventListener('DOMContentLoaded', function () {
  buildRelayCards();
  initModeButton();
  updateLogBadge();
});
