/* ── DEFINISI TEMA WARNA ── */

const temaTerang = {
  '--bg':         '#eef2fb',
  '--bg2':        '#dde5f5',
  '--bg3':        '#d0dbee',
  '--bg3s':       '#d0dbee',
  '--bg4':        '#c2d0e8',
  '--border':     'rgba(99,102,241,0.18)',
  '--border2':    'rgba(99,102,241,0.32)',
  '--border3':    'rgba(99,102,241,0.55)',
  '--text':       '#0f172a',
  '--text2':      '#334155',
  '--text3':      '#64748b',
  '--indigo':     '#4f46e5',
  '--indigo-l':   '#6366f1',
  '--indigo-dim': 'rgba(99,102,241,0.14)',
  '--cyan':       '#0891b2',
  '--cyan-dim':   'rgba(8,145,178,0.12)',
  '--orange':     '#ea580c',
  '--orange-dim': 'rgba(234,88,12,0.12)',
  '--green':      '#16a34a',
  '--green-dim':  'rgba(22,163,74,0.12)',
  '--yellow':     '#ca8a04',
  '--yellow-dim': 'rgba(202,138,4,0.12)',
  '--red':        '#dc2626',
  '--red-dim':    'rgba(220,38,38,0.12)',
};

const temaGelap = {
  '--bg':         '#060810',
  '--bg2':        '#0b0e1a',
  '--bg3':        '#10142000',
  '--bg3s':       '#101420',
  '--bg4':        '#161b2c',
  '--border':     'rgba(99,102,241,0.10)',
  '--border2':    'rgba(99,102,241,0.22)',
  '--border3':    'rgba(99,102,241,0.5)',
  '--text':       '#f0f4ff',
  '--text2':      '#8892b0',
  '--text3':      '#3d4a6a',
  '--indigo':     '#6366f1',
  '--indigo-l':   '#a5b4fc',
  '--indigo-dim': 'rgba(99,102,241,0.13)',
  '--cyan':       '#22d3ee',
  '--cyan-dim':   'rgba(34,211,238,0.1)',
  '--orange':     '#fb923c',
  '--orange-dim': 'rgba(251,146,60,0.10)',
  '--green':      '#4ade80',
  '--green-dim':  'rgba(74,222,128,0.10)',
  '--yellow':     '#facc15',
  '--yellow-dim': 'rgba(250,204,21,0.09)',
  '--red':        '#f87171',
  '--red-dim':    'rgba(248,113,113,0.10)',
};

/* ── FUNGSI TERAPKAN TEMA ── */
function applyTheme(isTerang) {
  const tema = isTerang ? temaTerang : temaGelap;
  const root = document.documentElement;

  for (const [prop, val] of Object.entries(tema)) {
    root.style.setProperty(prop, val);
  }

  // Body background langsung ikut tema
  document.body.style.background = isTerang ? '#eef2fb' : '#060810';

  // Welcome page background
  const wp = document.getElementById('welcomePage');
  if (wp) wp.style.background = isTerang ? '#eef2fb' : '#060810';

  // Welcome card background tweak
  const wc = document.querySelector('.welcome-card');
  if (wc) wc.style.background = isTerang
    ? 'rgba(220,229,245,0.92)'
    : 'rgba(11,14,26,0.85)';
}

/* ── TOGGLE LDR (GELAP / TERANG) ── */
let ldrWelcomeState = false;

window.handleLdrToggle = function (checkbox) {
  ldrWelcomeState = checkbox.checked;

  const label = document.getElementById('ldrLabelWelcome');
  const icon  = document.getElementById('ldrIconWelcome');

  if (ldrWelcomeState) {
    label.textContent = 'TERANG';
    label.className   = 'toggle-state-label terang';
    icon.textContent  = '☀️';
  } else {
    label.textContent = 'GELAP';
    label.className   = 'toggle-state-label gelap';
    icon.textContent  = '🌙';
  }

  applyTheme(ldrWelcomeState);
};

/* ── MASUK KE DASHBOARD ── */
window.masukDashboard = function () {
  const welcome   = document.getElementById('welcomePage');
  const dashboard = document.getElementById('dashboardPage');

  welcome.classList.add('fade-out');

  setTimeout(() => {
    welcome.style.display   = 'none';
    dashboard.style.display = 'block';

    requestAnimationFrame(() => {
      dashboard.style.opacity = '1';
      // Tunggu 200ms agar browser selesai hitung layout
      // sebelum Chart.js atau komponen lain diinisialisasi
      setTimeout(() => {
        buildRelayCards();
        initModeButton();
        updateLogBadge();
      }, 200);
    });
  }, 700);
};

/* ── KELUAR DARI DASHBOARD ── */
window.keluarDashboard = function () {
  const welcome   = document.getElementById('welcomePage');
  const dashboard = document.getElementById('dashboardPage');

  // Putuskan koneksi MQTT jika masih terhubung
  if (typeof client !== 'undefined' && client && client.isConnected()) {
    client.disconnect();
    // Reset variabel client ke null (didefinisikan di app.js)
    // eslint-disable-next-line no-global-assign
    client = null;
  }

  // Fade out dashboard
  dashboard.style.opacity = '0';

  setTimeout(() => {
    dashboard.style.display = 'none';

    // Tampilkan kembali welcome page
    welcome.style.display   = 'flex';
    welcome.classList.remove('fade-out');
    welcome.style.opacity   = '1';
    welcome.style.transform = '';
  }, 500);
};

/* ── JAM REAL-TIME (LIVE CLOCK) ── */
setInterval(() => {
  const el = document.getElementById('liveTime');
  if (el) el.textContent = new Date().toTimeString().slice(0, 8);
}, 1000);

/* ── SIDEBAR TOGGLE ── */
window.toggleSidebar = function () {
  const sidebar   = document.getElementById('sidebar');
  const overlay   = document.getElementById('sidebarOverlay');
  const main      = document.querySelector('.main');
  const isOpening = sidebar && !sidebar.classList.contains('open');

  // Simpan posisi scroll sebelum sidebar dibuka (mencegah scroll jump di HP)
  const scrollY = window.scrollY;

  if (sidebar) sidebar.classList.toggle('open');
  if (overlay) overlay.classList.toggle('active');

  // Restore scroll position agar halaman tidak loncat ke atas
  if (isOpening) {
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollY, behavior: 'instant' });
    });
  }

  // Saat sidebar terbuka, cegah body ikut scroll di mobile
  if (main) {
    main.style.touchAction = isOpening ? 'none' : '';
  }
};

/* ── CEGAH AUTO-SCROLL SAAT INPUT DI SIDEBAR DIFOKUS ── */
document.addEventListener('DOMContentLoaded', function () {
  const sidebarInner = document.getElementById('sidebarInner');
  if (!sidebarInner) return;

  sidebarInner.addEventListener('focusin', function (e) {
    if (e.target.tagName === 'INPUT') {
      const scrollY = window.scrollY;
      // Dua kali restore: satu langsung, satu setelah keyboard muncul
      setTimeout(() => window.scrollTo({ top: scrollY, behavior: 'instant' }), 50);
      setTimeout(() => window.scrollTo({ top: scrollY, behavior: 'instant' }), 300);
    }
  });
});
