(() => {
    'use strict';

    const app = document.getElementById('app');
    const toast = document.getElementById('toast');
    let user = null;
    let data = { users: [], drivers: [], ambulances: [], loans: [], reports: [], counts: {} };
    let page = 'schedule';
    let search = '';
    let filter = 'all';
    let fleetTab = 'fleet';
    let scheduleDate = new Date().toISOString().slice(0, 10);
    let editingLoan = null;
    let historyFilters = { from: '', to: '', borrower: '', ambulance: '', driver: '', noReport: false };
    let pendingStatusChange = null;
    let toastTimer;
    let sirenContext = null;
    let sirenNodes = [];
    let sirenResumeHandler = null;
    const savedTheme = localStorage.getItem('ambulans-theme');
    if (savedTheme === 'dark') document.documentElement.dataset.theme = 'dark';

    const svg = (name) => {
        const paths = {
            ambulance: '<path d="M3 8h13v9H3zM16 11h3l3 3v3h-6z"/><path d="M18 11v3h4M7 17a2 2 0 1 0 4 0m7 0a2 2 0 1 0 4 0M8 11h5m-2.5-2.5v5"/>',
            dashboard: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="11" width="7" height="10" rx="1"/><rect x="3" y="14" width="8" height="7" rx="1"/>',
            calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
            clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5h6v3H9zM8 12h8m-8 4h6"/>',
            fleet: '<path d="M3 7h18v13H3zM7 7V4h10v3M7 11h10m-9 5h3m3 0h3"/>',
            users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7-3a4 4 0 0 1 0 7m3 2a4 4 0 0 1 2 4"/>',
            history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/>',
            report: '<path d="M4 20V4m0 16h17M8 16v-4m4 4V7m4 9v-6m4 6V4"/>',
            logout: '<path d="M10 17l5-5-5-5m5 5H3m9-9h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-8"/>',
            plus: '<path d="M12 5v14m-7-7h14"/>',
            close: '<path d="m18 6-12 12M6 6l12 12"/>',
            search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
            check: '<path d="m5 12 4 4L19 6"/>',
            arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
            menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
            moon: '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
            sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>'
        };
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.dashboard}</svg>`;
    };

    const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
    const formatDate = (value, includeTime = true) => {
        if (!value) return '—';
        const normalized = String(value).replace(' ', 'T');
        const date = new Date(normalized);
        if (Number.isNaN(date.getTime())) return esc(value);
        return new Intl.DateTimeFormat('id-ID', {
            day: '2-digit', month: 'short', year: 'numeric',
            ...(includeTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {})
        }).format(date);
    };
    const dtValue = (value) => String(value || '').replace(' ', 'T').slice(0, 16);
    const statusNames = {
        requested: 'Diajukan', scheduled: 'Terjadwal', ongoing: 'Sedang berlangsung', completed: 'Selesai',
        cancelled: 'Dibatalkan', submitted: 'Menunggu tinjauan', reviewed: 'Sudah ditinjau',
        available: 'Tersedia', maintenance: 'Perawatan', active: 'Aktif', inactive: 'Nonaktif'
    };
    const statusBadge = (status) => `<span class="status status-${esc(status)}">${esc(statusNames[status] || status)}</span>`;
    const initials = (name) => String(name || 'U').split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
    const loanStatusLabel = (status) => statusNames[status] || status;

    function showToast(message, type = 'success') {
        toast.textContent = message;
        toast.className = `toast show ${type}`;
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => { toast.className = 'toast'; }, 3600);
    }

    async function api(action, options = {}) {
        try {
            return await window.ambulansDemoStore.request(action, options);
        } catch (error) {
            if (error.status === 401 && action !== 'login') {
                user = null;
                renderLogin();
            }
            throw error;
        }
    }

    async function refreshData() {
        data = await api('data');
    }

    function brand() {
        return `<div class="brand-mark"><span class="brand-icon">${svg('ambulance')}</span><span class="brand-name">Ambulans<small>layanan peminjaman</small></span></div>`;
    }

    function renderLogin() {
        app.innerHTML = `
            <section class="login-wrap">
                <div class="login-panel">
                    <div class="login-content">
                        <div class="login-brand"><span class="login-brand-icon">${svg('ambulance')}</span><span class="eyebrow">YAYASAN BINA AMAL SHOLEH</span></div>
                        <h1>Masuk ke Sistem Ambulans</h1>
                        <p>Masuk menggunakan akun admin atau sopir yang terdaftar.</p>
                        <form id="login-form">
                            <div class="field"><label for="username">Nama pengguna</label><input id="username" name="username" autocomplete="username" required autofocus placeholder="Masukkan nama pengguna"></div>
                            <div class="field"><label for="password">Kata sandi</label><input id="password" name="password" type="password" autocomplete="current-password" required placeholder="Masukkan kata sandi"></div>
                            <div id="login-error" class="field-hint" role="alert"></div>
                            <button class="btn btn-primary btn-full" type="submit">Masuk ${svg('arrow')}</button>
                        </form>
                        <div class="demo-note"><b>Akun demo</b><br>Admin: <b>admin</b> / <b>admin123</b><br>Sopir Ruslan: <b>ruslan</b> / <b>ruslan123</b><br>Sopir Budi: <b>budi</b> / <b>budi123</b><br>Mode contoh: data tersimpan di browser ini saja. Jangan masukkan data pribadi atau data operasional.</div>
                    </div>
                </div>
                <aside class="login-art">
                    <div class="art-grid"></div>
                    <div class="ambulance-art" aria-hidden="true">
                        <svg viewBox="0 0 560 220" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <g stroke="#f8fafc" stroke-linecap="round">
                                <path d="M31 69h76m-58 11h49m-80 17h75m-54 12h42m-81 19h85m-58 13h49m-74 20h82m-98 17h461" stroke-width="2.5"/>
                                <path d="M168 32h41m-27 7h30m84-13h46m-32 7h38" stroke-width="2"/>
                            </g>
                            <path d="M129 54a9 9 0 0 1 9-9h194a9 9 0 0 1 9 9v112H129V54Z" fill="#d71f3b" stroke="#f8fafc" stroke-width="4"/>
                            <path d="M341 55h71a12 12 0 0 1 10 5l43 58 22 14v29a7 7 0 0 1-7 7H341V55Z" fill="#d71f3b" stroke="#f8fafc" stroke-width="4"/>
                            <path d="M153 75h10v9h9v10h-9v9h-10v-9h-9V84h9v-9Z" fill="#fff"/>
                            <rect x="236" y="62" width="57" height="43" rx="4" fill="#101114" stroke="#f8fafc" stroke-width="4"/>
                            <path d="M308 60v106m33-44h124" stroke="#f8fafc" stroke-width="3"/>
                            <path d="M352 64h47a8 8 0 0 1 7 4l29 43h-83V64Z" fill="#101114" stroke="#f8fafc" stroke-width="4"/>
                            <path class="siren-light siren-light-red" d="M355 46h24l-3-10a9 9 0 0 0-18 0l-3 10Z" fill="#ff344e" stroke="#f8fafc" stroke-width="3"/>
                            <g class="ambulance-wheel">
                                <circle cx="203" cy="168" r="22" fill="#101114" stroke="#f8fafc" stroke-width="4"/>
                                <circle cx="203" cy="168" r="13" fill="#74777e" stroke="#f8fafc" stroke-width="2"/>
                            </g>
                            <g class="ambulance-wheel">
                                <circle cx="426" cy="168" r="22" fill="#101114" stroke="#f8fafc" stroke-width="4"/>
                                <circle cx="426" cy="168" r="13" fill="#74777e" stroke="#f8fafc" stroke-width="2"/>
                            </g>
                        </svg>
                    </div>
                    <div class="art-caption"><strong>Peminjaman ambulans, rapi dan tercatat</strong><span>Jadwal, riwayat, dan laporan pemakaian dalam satu layanan.</span></div>
                </aside>
            </section>`;
        document.getElementById('login-form').addEventListener('submit', login);
        stopSiren();
    }

    function clearSirenResumeHandler() {
        if (!sirenResumeHandler) return;
        document.removeEventListener('pointerdown', sirenResumeHandler);
        document.removeEventListener('keydown', sirenResumeHandler);
        sirenResumeHandler = null;
    }

    function listenForSirenResume(context) {
        if (sirenResumeHandler) return;
        sirenResumeHandler = () => {
            if (sirenContext !== context) {
                clearSirenResumeHandler();
                return;
            }
            if (context.state !== 'suspended') return;
            context.resume().catch((error) => {
                if (error.name !== 'NotAllowedError') {
                    console.error('Tidak dapat melanjutkan audio sirene.', error);
                    showToast('Sirene tidak dapat diputar.', 'error');
                }
            });
        };
        document.addEventListener('pointerdown', sirenResumeHandler);
        document.addEventListener('keydown', sirenResumeHandler);
    }

    function startSiren() {
        if (sirenContext) return;
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
            showToast('Browser ini tidak mendukung audio sirene.', 'error');
            return;
        }
        let context;
        try {
            context = new AudioContextClass();
            const tone = context.createOscillator();
            const sweep = context.createOscillator();
            const sweepDepth = context.createGain();
            const volume = context.createGain();
            tone.type = 'sine';
            tone.frequency.value = 760;
            sweep.frequency.value = 0.7;
            sweepDepth.gain.value = 170;
            volume.gain.value = 0.0175;
            sweep.connect(sweepDepth);
            sweepDepth.connect(tone.frequency);
            tone.connect(volume);
            volume.connect(context.destination);
            tone.start();
            sweep.start();
            sirenContext = context;
            sirenNodes = [tone, sweep, sweepDepth, volume];
            listenForSirenResume(context);
            context.addEventListener('statechange', () => {
                if (context.state === 'running' || context.state === 'closed') clearSirenResumeHandler();
                else if (context.state === 'suspended' && sirenContext === context) listenForSirenResume(context);
            });
            context.resume().catch((error) => {
                if (error.name !== 'NotAllowedError') {
                    console.error('Tidak dapat memutar audio sirene.', error);
                    showToast('Sirene tidak dapat diputar.', 'error');
                }
            });
        } catch (error) {
            console.error('Tidak dapat memutar audio sirene.', error);
            clearSirenResumeHandler();
            sirenContext = null;
            sirenNodes = [];
            if (context) {
                context.close().catch((closeError) => {
                    console.error('Tidak dapat menutup audio sirene.', closeError);
                });
            }
            showToast('Sirene tidak dapat diputar.', 'error');
        }
    }

    function stopSiren() {
        clearSirenResumeHandler();
        if (!sirenContext) return;
        const context = sirenContext;
        sirenContext = null;
        sirenNodes.forEach((node) => {
            if (typeof node.stop === 'function') node.stop();
            node.disconnect();
        });
        sirenNodes = [];
        context.close().catch((error) => {
            console.error('Tidak dapat menutup audio sirene.', error);
        });
    }

    function animateAmbulanceDeparture() {
        const loginWrap = document.querySelector('.login-wrap');
        const ambulance = loginWrap?.querySelector('.ambulance-art');
        if (!loginWrap || !ambulance || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return Promise.resolve();
        }
        loginWrap.classList.add('ambulance-departing');
        return new Promise((resolve) => {
            let timeout;
            const finish = () => {
                window.clearTimeout(timeout);
                ambulance.removeEventListener('animationend', finish);
                resolve();
            };
            ambulance.addEventListener('animationend', finish, { once: true });
            timeout = window.setTimeout(finish, 1400);
        });
    }

    async function login(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const submit = form.querySelector('button[type="submit"]');
        const errorBox = document.getElementById('login-error');
        submit.disabled = true;
        errorBox.textContent = '';
        try {
            const result = await api('login', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
            user = result.user;
            await refreshData();
            stopSiren();
            await animateAmbulanceDeparture();
            page = user.role === 'admin' ? 'schedule' : 'tasks';
            render();
        } catch (error) {
            errorBox.textContent = error.message;
        } finally {
            submit.disabled = false;
        }
    }

    async function logout() {
        try {
            await api('logout', { method: 'POST', body: {} });
            user = null;
            renderLogin();
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    function navItems() {
        if (user.role === 'driver') {
            return [['tasks', 'Tugas Saya', 'clipboard']];
        }
        return [
            ['schedule', 'Jadwal Peminjaman', 'calendar'],
            ['loans', 'Catat Peminjaman', 'clipboard'],
            ['fleet', 'Armada & Sopir', 'fleet'],
            ['reports', 'Laporan Sopir', 'report'],
            ['history', 'Riwayat Peminjaman', 'history'],
        ];
    }

    function render() {
        if (!user) {
            renderLogin();
            return;
        }
        const activeTitle = navItems().find((item) => item[0] === page)?.[1] || 'Tugas Saya';
        app.innerHTML = `
            <div class="layout">
                <aside class="sidebar" id="app-sidebar">
                    ${brand()}
                    <div class="nav-label">Menu ${user.role === 'admin' ? 'pengelola' : 'sopir'}</div>
                    <nav class="nav-list" aria-label="Navigasi utama">${navItems().map(([key, label, icon]) => `<button class="nav-item ${page === key ? 'active' : ''}" data-page="${key}">${svg(icon)}<span>${label}</span></button>`).join('')}</nav>
                    <div class="sidebar-spacer"></div>
                    <div class="side-user"><span class="avatar">${esc(initials(user.name))}</span><div class="side-user-name">${esc(user.name)}<small>${user.role === 'admin' ? 'Admin / Pengelola' : 'Sopir Ambulans'}</small></div></div>
                </aside>
                <main class="main-area">
                    <header class="topbar"><div class="topbar-left"><button class="mobile-menu" type="button" aria-label="Buka menu" aria-expanded="false" aria-controls="app-sidebar">${svg('menu')}</button><div><h1>${esc(activeTitle)}</h1><p>${new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}</p></div></div><div class="top-actions"><button class="btn btn-quiet btn-sm theme-toggle" data-action="toggle-theme" aria-label="Ganti tema">${svg(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}<span>${document.documentElement.dataset.theme === 'dark' ? 'Mode terang' : 'Mode gelap'}</span></button><button class="btn btn-quiet btn-sm header-logout" id="logout">${svg('logout')}<span>Keluar</span></button><span class="avatar">${esc(initials(user.name))}</span></div></header>
                    <div class="page-content" id="page-content">${pageMarkup()}</div>
                </main>
            </div>
            <button class="mobile-overlay" type="button" aria-label="Tutup menu"></button>
            <div id="modal-root"></div>`;
        bindNavigation();
        bindPageEvents();
    }

    function pageMarkup() {
        if (page === 'fleet') return fleetMarkup();
        if (page === 'loans') return loanFormMarkup();
        if (page === 'schedule') return scheduleMarkup();
        if (page === 'reports') return reportsMarkup();
        if (page === 'history') return historyMarkup();
        if (page === 'tasks') return tasksMarkup();
        return user.role === 'admin' ? scheduleMarkup() : tasksMarkup();
    }

    function resourceMarkup(type) {
        const fleet = type === 'fleet';
        const admin = type === 'admins';
        const title = fleet ? 'Armada ambulans' : (admin ? 'Data akun Admin' : 'Data sopir');
        const description = fleet ? 'Kelola unit ambulans yang digunakan dalam jadwal.' : (admin ? 'Kelola akun pengelola sistem.' : 'Kelola akun sopir yang dapat menerima penugasan.');
        const rows = fleet ? data.ambulances : (admin ? data.users : data.drivers);
        const list = rows.filter((item) => {
            const query = search.toLowerCase();
            const text = fleet ? `${item.code} ${item.plate}` : `${item.name} ${item.username} ${item.phone}`;
            return !query || text.toLowerCase().includes(query);
        });
        const table = fleet
            ? `<table><thead><tr><th>Nama ambulans</th><th>Nomor polisi</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${list.length ? list.map((item) => `<tr><td><strong>${esc(item.code)}</strong></td><td>${esc(item.plate)}</td><td>${Number(item.active) ? statusBadge('active') : statusBadge('inactive')}</td><td><button class="btn btn-quiet btn-sm" data-action="edit-ambulance" data-id="${esc(item.id)}">Ubah</button></td></tr>`).join('') : `<tr><td colspan="4"><div class="empty-state">Tidak ada unit yang cocok.</div></td></tr>`}</tbody></table>`
            : (admin
                ? `<table><thead><tr><th>Nama Admin</th><th>Nama pengguna</th><th>Nomor telepon</th><th>Status akun</th><th>Aksi</th></tr></thead><tbody>${list.length ? list.map((item) => `<tr><td><strong>${esc(item.name)}</strong></td><td>${esc(item.username)}</td><td>${esc(item.phone || '—')}</td><td>${item.active ? statusBadge('active') : statusBadge('inactive')}</td><td><button class="btn btn-quiet btn-sm" data-action="edit-admin" data-id="${esc(item.id)}">Ubah</button></td></tr>`).join('') : `<tr><td colspan="5"><div class="empty-state">Tidak ada Admin yang cocok.</div></td></tr>`}</tbody></table>`
                : `<table><thead><tr><th>Nama sopir</th><th>Nama pengguna</th><th>Nomor telepon</th><th>Status akun</th><th>Aksi</th></tr></thead><tbody>${list.length ? list.map((item) => `<tr><td><strong>${esc(item.name)}</strong></td><td>${esc(item.username)}</td><td>${esc(item.phone || '—')}</td><td>${item.active ? statusBadge('active') : statusBadge('inactive')}</td><td><button class="btn btn-quiet btn-sm" data-action="edit-driver" data-id="${esc(item.id)}">Ubah</button></td></tr>`).join('') : `<tr><td colspan="5"><div class="empty-state">Tidak ada sopir yang cocok.</div></td></tr>`}</tbody></table>`);
        return `<div class="resource-content"><div class="resource-heading"><div><h2>${title}</h2><p>${description}</p></div><button class="btn btn-primary" data-action="${fleet ? 'new-ambulance' : (admin ? 'new-admin' : 'new-driver')}">${svg('plus')} Tambah ${fleet ? 'unit' : (admin ? 'Admin' : 'sopir')}</button></div>
            <div class="card"><div class="toolbar"><div class="toolbar-left"><input class="search-input" type="search" data-search placeholder="Cari ${fleet ? 'kode atau nomor polisi' : 'nama atau nama pengguna'}…" value="${esc(search)}"></div><span class="muted">${list.length} data</span></div><div class="table-wrap">${table}</div></div></div>`;
    }

    function fleetMarkup() {
        return `<div class="page-heading"><div><h2>Kelola ambulans & sopir</h2><p>Tambah ambulans dan kelola akun sopir.</p></div></div>
            <div class="heading-actions" style="margin-bottom:12px"><button class="btn btn-quiet" data-action="backup">Cadangkan data</button><button class="btn btn-quiet" data-action="restore">Pulihkan data</button><input id="restore-file" type="file" accept=".json,application/json" hidden></div>
            <div class="tab-list" role="tablist" aria-label="Data armada"><button class="tab-button ${fleetTab === 'fleet' ? 'active' : ''}" data-resource-tab="fleet" role="tab" aria-selected="${fleetTab === 'fleet'}">Data ambulans</button><button class="tab-button ${fleetTab === 'drivers' ? 'active' : ''}" data-resource-tab="drivers" role="tab" aria-selected="${fleetTab === 'drivers'}">Data sopir</button><button class="tab-button ${fleetTab === 'admins' ? 'active' : ''}" data-resource-tab="admins" role="tab" aria-selected="${fleetTab === 'admins'}">Data Admin</button></div>
            ${resourceMarkup(fleetTab)}`;
    }

    function scheduleMarkup() {
        const parts = scheduleDate.split('-').map(Number);
        const nextDay = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1)).toISOString().slice(0, 10);
        const dayStart = `${scheduleDate} 00:00`;
        const dayEnd = `${nextDay} 00:00`;
        const units = [...data.ambulances].sort((a, b) => String(a.code).localeCompare(String(b.code)));
        const cards = units.length ? units.map((unit) => {
            const bookings = data.loans.filter((loan) => Number(loan.ambulance_id) === Number(unit.id)
                && loan.status !== 'cancelled'
                && String(loan.start_at) < dayEnd
                && String(loan.end_at) > dayStart)
                .sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
            return `<article class="schedule-card"><header><div><h3>${esc(unit.code)}</h3><span>${esc(unit.plate)}</span></div>${statusBadge(Number(unit.active) ? 'active' : 'inactive')}</header>
                <div class="schedule-bookings">${bookings.length ? bookings.map((loan) => {
                    const alternatives = availableAmbulancesFor(loan);
                    return `<div class="schedule-booking"><button class="booking-detail" data-action="view-loan" data-id="${esc(loan.id)}"><span class="schedule-time">${formatDate(loan.start_at)} – ${formatDate(loan.end_at)}</span><strong>${esc(loan.borrower_name)}</strong><span>${esc(loan.purpose)} · ${esc(loan.destination)} · ${esc(loan.driver_name)}</span>${statusBadge(loan.status)}</button>${loan.status !== 'cancelled' && alternatives.length ? `<div class="move-unit-row"><select aria-label="Pilih ambulans pengganti" data-move-unit="${esc(loan.id)}"><option value="">Pindahkan ke ambulans…</option>${alternatives.map((alternative) => `<option value="${esc(alternative.id)}">${esc(alternative.code)} · ${esc(alternative.plate)}</option>`).join('')}</select><button class="btn btn-quiet btn-sm" data-action="move-loan" data-id="${esc(loan.id)}">Pindahkan</button></div>` : ''}</div>`;
                }).join('') : `<div class="schedule-empty">${Number(unit.active) ? 'Belum ada peminjaman pada tanggal ini' : 'Ambulans nonaktif'}</div>`}</div></article>`;
        }).join('') : '<div class="card empty-state"><strong>Belum ada data ambulans</strong>Tambahkan unit ambulans pada menu Armada & Sopir.</div>';
        return `<div class="page-heading"><div><h2>Jadwal ambulans</h2><p>Periksa peminjaman setiap unit berdasarkan tanggal.</p></div><button class="btn btn-primary" data-action="new-loan">${svg('plus')} Catat peminjaman</button></div>
            <div class="schedule-filter card"><label for="schedule-date">Pilih tanggal</label><input id="schedule-date" type="date" required value="${esc(scheduleDate)}"><button class="btn btn-primary" data-action="show-schedule">Tampilkan</button></div>
            <div class="schedule-grid">${cards}</div>`;
    }

    function reportsMarkup() {
        const reports = [...data.reports].sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)));
        const rows = reports.length ? reports.map((report) => {
            const loan = data.loans.find((item) => Number(item.id) === Number(report.loan_id));
            return `<article class="card task-card"><div class="card-header"><div><h3>${esc(report.borrower_name)} — Peminjaman #${esc(report.loan_id)}</h3><small>${esc(report.driver_name)} · ${esc(report.ambulance_code)}</small></div>${statusBadge(report.status)}</div><div class="card-body"><div class="report-details">
                <div class="report-detail"><span>Keluar aktual</span><strong>${formatDate(report.actual_start_at)}</strong></div>
                <div class="report-detail"><span>Kembali aktual</span><strong>${formatDate(report.actual_end_at)}</strong></div>
                <div class="report-detail"><span>KM</span><strong>${esc(report.start_km)} → ${esc(report.end_km)}</strong></div>
                <div class="report-detail"><span>Bahan bakar</span><strong>${esc(report.fuel)}</strong></div>
                <div class="report-detail"><span>Tujuan</span><strong>${esc(report.destination)}</strong></div>
                <div class="report-detail"><span>Keperluan</span><strong>${esc(report.purpose)}</strong></div>
                <div class="report-detail"><span>Masalah</span><strong>${esc(report.issue || '—')}</strong></div>
                <div class="report-detail"><span>Catatan sopir</span><strong>${esc(report.notes || '—')}</strong></div>
            </div><div class="heading-actions task-actions">${report.status === 'submitted' ? `<button class="btn btn-primary btn-sm" data-action="review-report" data-id="${esc(report.id)}">Tinjau & tandai selesai</button>` : `<button class="btn btn-quiet btn-sm" data-action="review-report" data-id="${esc(report.id)}">Lihat tinjauan</button>`}</div></div></article>`;
        }).join('') : `<div class="card"><div class="empty-state"><strong>Belum ada laporan</strong>Laporan yang dikirim sopir akan tampil di sini.</div></div>`;
        return `<div class="page-heading"><div><h2>Laporan penggunaan sopir</h2><p>Tinjau waktu, kilometer, bahan bakar, masalah, dan catatan lapangan.</p></div></div>${rows}`;
    }

    function availableAmbulancesFor(loan) {
        const start = String(loan.start_at).replace('T', ' ');
        const end = String(loan.end_at).replace('T', ' ');
        return data.ambulances.filter((unit) => Number(unit.active) && Number(unit.id) !== Number(loan.ambulance_id)
            && !data.loans.some((other) => Number(other.id) !== Number(loan.id)
                && Number(other.ambulance_id) === Number(unit.id)
                && other.status !== 'cancelled'
                && String(other.start_at).replace('T', ' ') < end
                && String(other.end_at).replace('T', ' ') > start))
            .sort((a, b) => String(a.code).localeCompare(String(b.code)));
    }

    function historyMarkup() {
        const list = data.loans.filter((loan) => {
            const date = String(loan.start_at).slice(0, 10);
            return (!historyFilters.from || date >= historyFilters.from)
                && (!historyFilters.to || date <= historyFilters.to)
                && (!historyFilters.borrower || String(loan.borrower_name).toLowerCase().includes(historyFilters.borrower.toLowerCase()))
                && (!historyFilters.ambulance || Number(loan.ambulance_id) === Number(historyFilters.ambulance))
                && (!historyFilters.driver || Number(loan.driver_id) === Number(historyFilters.driver))
                && (!historyFilters.noReport || !loan.report_id);
        }).sort((a, b) => String(b.start_at).localeCompare(String(a.start_at)));
        const ambulanceOptions = data.ambulances.map((unit) => `<option value="${esc(unit.id)}" ${Number(historyFilters.ambulance) === Number(unit.id) ? 'selected' : ''}>${esc(unit.code)}</option>`).join('');
        const driverOptions = data.drivers.map((driver) => `<option value="${esc(driver.id)}" ${Number(historyFilters.driver) === Number(driver.id) ? 'selected' : ''}>${esc(driver.name)}</option>`).join('');
        return `<div class="page-heading"><div><h2>Riwayat peminjaman</h2><p>Filter catatan, status, ambulans, sopir, dan laporan.</p></div><button class="btn btn-quiet" data-action="print">${svg('report')} Cetak / Simpan PDF</button></div>
            <form class="card history-filters" id="history-filter-form"><div class="history-filter-grid">
                <div class="field"><label for="history-from">Dari tanggal</label><input id="history-from" name="from" type="date" value="${esc(historyFilters.from)}"></div>
                <div class="field"><label for="history-to">Sampai tanggal</label><input id="history-to" name="to" type="date" value="${esc(historyFilters.to)}"></div>
                <div class="field"><label for="history-borrower">Nama peminjam</label><input id="history-borrower" name="borrower" value="${esc(historyFilters.borrower)}"></div>
                <div class="field"><label for="history-ambulance">Ambulans</label><select id="history-ambulance" name="ambulance"><option value="">Semua ambulans</option>${ambulanceOptions}</select></div>
                <div class="field"><label for="history-driver">Sopir</label><select id="history-driver" name="driver"><option value="">Semua sopir</option>${driverOptions}</select></div>
                <label class="check-row history-no-report"><input name="noReport" type="checkbox" ${historyFilters.noReport ? 'checked' : ''}> Belum ada laporan</label>
            </div><div class="history-filter-actions"><button class="btn btn-primary" type="submit">Terapkan filter</button><button class="btn btn-quiet" type="button" data-action="clear-history-filters">Reset</button><span class="muted">${list.length} catatan</span></div></form>
            <div class="card"><div class="table-wrap"><table class="history-table"><thead><tr><th>Tanggal</th><th>Peminjam</th><th>Ambulans</th><th>Sopir</th><th>Status</th><th>Laporan</th><th>Detail</th></tr></thead><tbody>${historyLoanRows(list)}</tbody></table></div></div>`;
    }

    function historyLoanRows(loans) {
        if (!loans.length) return '<tr><td colspan="7"><div class="empty-state"><strong>Riwayat peminjaman tidak ditemukan</strong>Belum ada catatan yang sesuai dengan filter.</div></td></tr>';
        const statusOptions = [['requested', 'Diajukan'], ['scheduled', 'Terjadwal'], ['ongoing', 'Sedang berlangsung'], ['completed', 'Selesai'], ['cancelled', 'Dibatalkan']];
        return loans.map((loan) => {
            const pending = pendingStatusChange && Number(pendingStatusChange.id) === Number(loan.id) ? pendingStatusChange : null;
            const report = loan.report_id
                ? '<span class="status status-completed">Laporan dikirim</span>'
                : ['ongoing', 'completed'].includes(loan.status) ? '<span class="status status-requested">Belum ada laporan</span>' : '—';
            const statusControl = `<select class="history-status-select" data-status-select="${esc(loan.id)}" aria-label="Ubah status peminjaman">${statusOptions.map(([value, label]) => `<option value="${value}" ${(pending ? pending.status : loan.status) === value ? 'selected' : ''}>${label}</option>`).join('')}</select>${pending ? `<div class="status-confirmation"><span>Ubah ke ${esc(loanStatusLabel(pending.status))}?</span><button class="btn btn-primary btn-sm" data-action="confirm-status" data-id="${esc(loan.id)}">Ya</button><button class="btn btn-quiet btn-sm" data-action="cancel-status" data-id="${esc(loan.id)}">Batal</button></div>` : ''}`;
            return `<tr data-loan-row="${esc(loan.id)}"><td>${formatDate(loan.start_at)}<span class="subtext">s.d. ${formatDate(loan.end_at)}</span></td><td><strong>${esc(loan.borrower_name)}</strong><span class="subtext">${esc(loan.borrower_phone)}</span></td><td><strong>${esc(loan.ambulance_code)}</strong><span class="subtext">${esc(loan.ambulance_plate)}</span></td><td>${esc(loan.driver_name)}</td><td>${statusControl}</td><td>${report}</td><td><div class="history-row-actions"><button class="btn btn-quiet btn-sm" data-action="view-loan" data-id="${esc(loan.id)}">Detail</button><button class="btn btn-quiet btn-sm" data-action="edit-loan" data-id="${esc(loan.id)}">Ubah</button></div></td></tr>`;
        }).join('');
    }

    function tasksMarkup() {
        const list = [...data.loans].sort((a, b) => String(b.start_at).localeCompare(String(a.start_at))).filter((loan) => {
            const query = search.toLowerCase();
            return !query || `${loan.borrower_name} ${loan.purpose} ${loan.destination} ${loan.ambulance_code}`.toLowerCase().includes(query);
        });
        const cards = list.length ? list.map((loan) => `<article class="card task-card"><div class="card-header"><div><h3>${esc(loan.borrower_name)}</h3><small>${esc(loan.purpose)} · Peminjaman #${esc(loan.id)}</small></div>${statusBadge(loan.status)}</div><div class="card-body"><div class="report-details"><div class="report-detail"><span>Jadwal</span><strong>${formatDate(loan.start_at)} – ${formatDate(loan.end_at)}</strong></div><div class="report-detail"><span>Ambulans</span><strong>${esc(loan.ambulance_code)} · ${esc(loan.ambulance_plate)}</strong></div><div class="report-detail"><span>Kontak peminjam</span><strong>${esc(loan.borrower_phone)}</strong></div><div class="report-detail"><span>Penjemputan</span><strong>${esc(loan.pickup_location)}</strong></div><div class="report-detail"><span>Tujuan</span><strong>${esc(loan.destination)}</strong></div><div class="report-detail"><span>Catatan</span><strong>${esc(loan.notes || '—')}</strong></div></div><div class="heading-actions task-actions">${loan.report_id ? `<button class="btn btn-quiet btn-sm" data-action="view-loan" data-id="${esc(loan.id)}">Lihat laporan</button>` : `<button class="btn btn-primary btn-sm" data-action="send-report" data-id="${esc(loan.id)}">Kirim laporan</button>`}</div></div></article>`).join('') : `<div class="card"><div class="empty-state"><strong>Belum ada tugas</strong>Penugasan yang diberikan kepada Anda akan muncul di sini.</div></div>`;
        return `<div class="page-heading"><div><h2>Tugas saya</h2><p>Lihat seluruh peminjaman atas nama Anda dan kirim laporan perjalanan.</p></div><div class="heading-actions"><input class="search-input" type="search" data-search placeholder="Cari penugasan…" value="${esc(search)}"></div></div>${cards}`;
    }

    function bindNavigation() {
        const sidebar = app.querySelector('.sidebar');
        const menuButton = app.querySelector('.mobile-menu');
        const overlay = app.querySelector('.mobile-overlay');
        const setMenuOpen = (isOpen) => {
            sidebar.classList.toggle('open', isOpen);
            overlay.classList.toggle('show', isOpen);
            menuButton.setAttribute('aria-expanded', String(isOpen));
            menuButton.setAttribute('aria-label', isOpen ? 'Tutup menu' : 'Buka menu');
        };
        menuButton.addEventListener('click', () => setMenuOpen(!sidebar.classList.contains('open')));
        overlay.addEventListener('click', () => setMenuOpen(false));
        app.querySelectorAll('[data-page]').forEach((button) => button.addEventListener('click', () => {
            setMenuOpen(false);
            search = '';
            filter = 'all';
            if (button.dataset.page === 'loans') {
                openLoanForm();
                return;
            }
            page = button.dataset.page;
            render();
        }));
        document.getElementById('logout').addEventListener('click', logout);
    }

    function bindPageEvents() {
        const restoreFile = app.querySelector('#restore-file');
        if (restoreFile) restoreFile.addEventListener('change', async () => {
            const file = restoreFile.files?.[0];
            if (!file) return;
            try {
                const backup = JSON.parse(await file.text());
                await api('restore', { method: 'POST', body: { data: backup.data || backup } });
                await refreshData();
                render();
                showToast('Cadangan data berhasil dipulihkan.');
            } catch (error) {
                showToast(error instanceof SyntaxError ? 'File cadangan bukan JSON yang valid.' : error.message, 'error');
            }
        });
        app.querySelectorAll('[data-resource-tab]').forEach((button) => button.addEventListener('click', () => {
            fleetTab = button.dataset.resourceTab;
            search = '';
            render();
        }));
        const searchInput = app.querySelector('[data-search]');
        if (searchInput) searchInput.addEventListener('input', (event) => {
            search = event.target.value;
            const start = event.target.selectionStart;
            render();
            const next = app.querySelector('[data-search]');
            next.focus();
            next.setSelectionRange(start, start);
        });
        const filterSelect = app.querySelector('[data-filter]');
        if (filterSelect) filterSelect.addEventListener('change', (event) => { filter = event.target.value; render(); });
        const historyForm = app.querySelector('#history-filter-form');
        if (historyForm) historyForm.addEventListener('submit', (event) => {
            event.preventDefault();
            const formData = new FormData(historyForm);
            historyFilters = {
                from: String(formData.get('from') || ''),
                to: String(formData.get('to') || ''),
                borrower: String(formData.get('borrower') || '').trim(),
                ambulance: String(formData.get('ambulance') || ''),
                driver: String(formData.get('driver') || ''),
                noReport: formData.get('noReport') === 'on'
            };
            pendingStatusChange = null;
            render();
        });
        app.querySelectorAll('[data-status-select]').forEach((select) => select.addEventListener('change', () => {
            const loanId = Number(select.dataset.statusSelect);
            pendingStatusChange = select.value === data.loans.find((loan) => Number(loan.id) === loanId)?.status
                ? null
                : { id: loanId, status: select.value };
            render();
        }));
        app.querySelectorAll('[data-loan-row]').forEach((row) => row.addEventListener('click', (event) => {
            if (event.target.closest('button, select, input, a')) return;
            openLoanDetails(data.loans.find((loan) => Number(loan.id) === Number(row.dataset.loanRow)));
        }));
        const lateEntry = app.querySelector('[name="is_late_entry"]');
        if (lateEntry) lateEntry.addEventListener('change', () => {
            const lateField = app.querySelector('[data-late-entry-field]');
            if (lateField) {
                lateField.hidden = !lateEntry.checked;
                lateField.querySelector('input').required = lateEntry.checked;
            }
        });
        if (lateEntry) lateEntry.dispatchEvent(new Event('change'));
        const loanForm = app.querySelector('#loan-page-form');
        if (loanForm) loanForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const submit = loanForm.querySelector('[type="submit"]');
            const errorBox = loanForm.querySelector('[data-form-error]');
            submit.disabled = true;
            errorBox.hidden = true;
            errorBox.replaceChildren();
            try {
                await api('loan.save', { method: 'POST', body: Object.fromEntries(new FormData(loanForm)) });
                editingLoan = null;
                await refreshData();
                page = 'schedule';
                render();
                showToast('Peminjaman berhasil disimpan.');
            } catch (error) {
                errorBox.hidden = false;
                errorBox.textContent = error.message;
                const alternatives = error.details?.available_ambulances || [];
                if (alternatives.length) {
                    errorBox.insertAdjacentHTML('beforeend', `<div class="suggested-units">${alternatives.map((unit) => `<button class="btn btn-quiet btn-sm" type="button" data-action="select-ambulance" data-id="${esc(unit.id)}">${esc(unit.code)} · ${esc(unit.plate)}</button>`).join('')}</div>`);
                }
                submit.disabled = false;
            }
        });
    }

    async function handleAction(action, id) {
        try {
            if (action === 'print') { window.print(); return; }
            if (action === 'backup') {
                const result = await api('backup', { method: 'POST', body: {} });
                const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `backup-ambulans-${new Date().toISOString().slice(0, 10)}.json`;
                link.click();
                URL.revokeObjectURL(url);
                showToast('Cadangan data berhasil dibuat.');
                return;
            }
            if (action === 'restore') {
                document.getElementById('restore-file')?.click();
                return;
            }
            if (action === 'toggle-theme') {
                const dark = document.documentElement.dataset.theme !== 'dark';
                document.documentElement.dataset.theme = dark ? 'dark' : 'light';
                localStorage.setItem('ambulans-theme', dark ? 'dark' : 'light');
                render();
                return;
            }
            if (action === 'clear-history-filters') {
                historyFilters = { from: '', to: '', borrower: '', ambulance: '', driver: '', noReport: false };
                pendingStatusChange = null;
                render();
                return;
            }
            if (action === 'select-ambulance') {
                const field = document.querySelector('#modal-form select[name="ambulance_id"], #loan-page-form select[name="ambulance_id"]');
                const errorBox = document.querySelector('#modal-form [data-form-error], #loan-page-form [data-form-error]');
                if (field) field.value = String(id);
                if (errorBox) {
                    errorBox.hidden = true;
                    errorBox.replaceChildren();
                }
                return;
            }
            if (action === 'show-schedule') {
                const selectedDate = document.getElementById('schedule-date').value;
                if (!selectedDate) {
                    showToast('Pilih tanggal jadwal terlebih dahulu.', 'error');
                    return;
                }
                scheduleDate = selectedDate;
                render();
                return;
            }
            if (action === 'new-loan') { openLoanForm(); return; }
            if (action === 'edit-loan') { openLoanForm(data.loans.find((loan) => Number(loan.id) === id)); return; }
            if (action === 'view-loan') { openLoanDetails(data.loans.find((loan) => Number(loan.id) === id)); return; }
            if (action === 'send-report') { openReportForm(id); return; }
            if (action === 'move-loan') {
                const field = app.querySelector(`[data-move-unit="${id}"]`);
                if (!field || !field.value) {
                    showToast('Pilih ambulans pengganti terlebih dahulu.', 'error');
                    return;
                }
                await api('loan.move', { method: 'POST', body: { id, ambulance_id: field.value } });
                await refreshData();
                render();
                showToast('Ambulans peminjaman berhasil dipindahkan.');
                return;
            }
            if (action === 'confirm-status') {
                if (!pendingStatusChange || Number(pendingStatusChange.id) !== id) return;
                await api('loan.status', { method: 'POST', body: pendingStatusChange });
                pendingStatusChange = null;
                await refreshData();
                render();
                showToast('Status peminjaman berhasil diubah.');
                return;
            }
            if (action === 'cancel-status') {
                pendingStatusChange = null;
                render();
                return;
            }
            if (action === 'new-ambulance') { openAmbulanceForm(); return; }
            if (action === 'edit-ambulance') { openAmbulanceForm(data.ambulances.find((unit) => Number(unit.id) === id)); return; }
            if (action === 'new-driver') { openDriverForm(); return; }
            if (action === 'edit-driver') { openDriverForm(data.drivers.find((driver) => Number(driver.id) === id)); return; }
            if (action === 'new-admin') { openAdminForm(); return; }
            if (action === 'edit-admin') { openAdminForm(data.users.find((admin) => Number(admin.id) === id)); return; }
            if (action === 'review-report') { openReportReview(id); return; }
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    function modal(title, description, body, formId = 'modal-form', headerBadge = '') {
        const root = document.getElementById('modal-root');
        root.innerHTML = `<div class="modal-backdrop" data-dismiss><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div class="modal-heading"><div class="modal-title-row"><h3 id="modal-title">${esc(title)}</h3>${headerBadge}</div><p>${esc(description)}</p></div><button class="modal-close" type="button" aria-label="Tutup" data-close>×</button></header>${body}</section></div>`;
        root.querySelector('[data-dismiss]').addEventListener('click', (event) => { if (event.target === event.currentTarget) closeModal(); });
        root.querySelector('[data-close]').addEventListener('click', closeModal);
        const form = root.querySelector(`#${formId}`);
        if (form) form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const submit = form.querySelector('[type="submit"]');
            submit.disabled = true;
            try {
                await form._submitAction(event, form);
            } catch (error) {
                const errorBox = form.querySelector('[data-form-error]');
                if (errorBox) {
                    errorBox.hidden = false;
                    errorBox.textContent = error.message;
                    const alternatives = error.details?.available_ambulances || [];
                    if (alternatives.length) {
                        errorBox.insertAdjacentHTML('beforeend', `<div class="suggested-units">${alternatives.map((unit) => `<button class="btn btn-quiet btn-sm" type="button" data-action="select-ambulance" data-id="${esc(unit.id)}">${esc(unit.code)} · ${esc(unit.plate)}</button>`).join('')}</div>`);
                    }
                } else {
                    showToast(error.message, 'error');
                }
                submit.disabled = false;
            }
        });
        root.querySelector('input, select, textarea, button')?.focus();
    }

    function closeModal() {
        const root = document.getElementById('modal-root');
        if (root) root.innerHTML = '';
    }

    function modalForm(title, description, fields, submitLabel, action, formId = 'modal-form') {
        modal(title, description, `<form id="${formId}"><div class="form-error" data-form-error role="alert" hidden></div>${fields}<div class="modal-actions"><button class="btn btn-quiet" type="button" data-close>Batal</button><button class="btn btn-primary" type="submit">${submitLabel}</button></div></form>`, formId);
        const form = document.getElementById(formId);
        form._submitAction = async (_event, currentForm) => {
            const payload = Object.fromEntries(new FormData(currentForm));
            currentForm.querySelectorAll('input[type="checkbox"]').forEach((input) => { payload[input.name] = input.checked ? '1' : ''; });
            await api(action, { method: 'POST', body: payload });
            closeModal();
            await refreshData();
            render();
            showToast('Data berhasil disimpan.');
        };
        document.querySelectorAll('#modal-root [data-close]').forEach((button) => button.addEventListener('click', closeModal));
    }

    function openAdminForm(admin) {
        const editing = Boolean(admin);
        const fields = `<div class="form-grid">
            <div class="field"><label>Nama lengkap</label><input name="name" required maxlength="180" value="${esc(admin?.name || '')}"></div>
            <div class="field"><label>Nama pengguna</label><input name="username" required maxlength="50" value="${esc(admin?.username || '')}"></div>
            <div class="field"><label>Nomor telepon</label><input name="phone" type="tel" required value="${esc(admin?.phone || '')}"></div>
            <div class="field"><label>${editing ? 'Kata sandi baru (opsional)' : 'Kata sandi awal'}</label><input name="password" type="password" ${editing ? '' : 'required'} autocomplete="new-password"></div>
            ${editing ? `<input type="hidden" name="id" value="${esc(admin.id)}"><label class="check-row wide"><input name="active" type="checkbox" ${Number(admin.active) ? 'checked' : ''}> Akun Admin aktif</label>` : '<input type="hidden" name="active" value="1">'}
        </div>`;
        modalForm(editing ? 'Ubah akun Admin' : 'Tambah akun Admin', 'Akun ini dapat mengelola jadwal, pengguna, dan laporan.', fields, editing ? 'Simpan perubahan' : 'Tambah Admin', 'admin.save');
    }

    function openReportReview(reportId) {
        const report = data.reports.find((item) => Number(item.id) === Number(reportId));
        if (!report) return;
        const fields = `<div class="notice">${esc(report.borrower_name)} · ${esc(report.driver_name)} · Peminjaman #${esc(report.loan_id)}</div><div class="form-grid">
            <div class="field"><label>Status tinjauan</label><select name="status" required><option value="submitted" ${report.status === 'submitted' ? 'selected' : ''}>Menunggu tinjauan</option><option value="reviewed" ${report.status === 'reviewed' ? 'selected' : ''}>Sudah ditinjau</option></select></div>
            <input type="hidden" name="report_id" value="${esc(report.id)}">
            <div class="field wide"><label>Catatan tinjauan Admin</label><textarea name="review_note">${esc(report.review_note || '')}</textarea></div>
        </div>`;
        modalForm('Tinjau laporan sopir', 'Periksa laporan lapangan lalu ubah status tindak lanjutnya.', fields, 'Simpan tinjauan', 'report.review');
    }

    function openDriverForm(driver) {
        const editing = Boolean(driver);
        const fields = `<div class="form-grid">
            <div class="field"><label>Nama lengkap</label><input name="name" required maxlength="180" value="${esc(driver?.name || '')}"></div>
            <div class="field"><label>Nama pengguna</label><input name="username" required maxlength="50" value="${esc(driver?.username || '')}"></div>
            <div class="field"><label>Nomor telepon</label><input name="phone" type="tel" required value="${esc(driver?.phone || '')}"></div>
            <div class="field"><label>${editing ? 'Kata sandi baru (opsional)' : 'Kata sandi awal'}</label><input name="password" type="password" ${editing ? '' : 'required'} autocomplete="new-password" placeholder="${editing ? 'Biarkan kosong jika tidak diubah' : 'Masukkan kata sandi'}"></div>
            ${editing ? `<input type="hidden" name="id" value="${esc(driver.id)}"><label class="check-row wide"><input name="active" type="checkbox" ${Number(driver.active) ? 'checked' : ''}> Akun sopir aktif</label>` : '<input type="hidden" name="active" value="1">'}
        </div>`;
        modalForm(editing ? 'Ubah data sopir' : 'Tambah sopir', 'Akun ini digunakan sopir untuk masuk dan melihat penugasannya.', fields, editing ? 'Simpan perubahan' : 'Tambah sopir', 'driver.save');
    }

    function openAmbulanceForm(unit) {
        const editing = Boolean(unit);
        const fields = `<div class="form-grid">
            <div class="field"><label>Nama ambulans</label><input name="code" required maxlength="40" placeholder="Contoh: Ambulans 04" value="${esc(unit?.code || '')}"></div>
            <div class="field"><label>Nomor polisi</label><input name="plate" required maxlength="40" placeholder="Contoh: B 9876 AMB" value="${esc(unit?.plate || '')}"></div>
            ${editing ? `<input type="hidden" name="id" value="${esc(unit.id)}"><label class="check-row"><input name="active" type="checkbox" ${Number(unit.active) ? 'checked' : ''}> Unit aktif</label>` : '<input type="hidden" name="active" value="1">'}
        </div>`;
        modalForm(editing ? 'Ubah data ambulans' : 'Tambah unit ambulans', 'Atur nama ambulans, nomor polisi, dan status aktifnya.', fields, editing ? 'Simpan perubahan' : 'Tambah unit', 'ambulance.save');
    }

    function openLoanForm(loan) {
        editingLoan = loan || null;
        page = 'loans';
        render();
    }

    function loanFormMarkup() {
        const loan = editingLoan;
        const editing = Boolean(loan);
        const units = data.ambulances.filter((unit) => Number(unit.active) || Number(unit.id) === Number(loan?.ambulance_id));
        const drivers = data.drivers.filter((driver) => Number(driver.active) || Number(driver.id) === Number(loan?.driver_id));
        const options = (records, selected, label, detail) => records.length ? records.map((record) => `<option value="${esc(record.id)}" ${Number(record.id) === Number(selected) ? 'selected' : ''}>${esc(record[label])}${detail ? ` · ${esc(record[detail])}` : ''}</option>`).join('') : '';
        const fields = `<div class="form-grid">
            <div class="field"><label>Nama peminjam</label><input name="borrower_name" required maxlength="180" value="${esc(loan?.borrower_name || '')}"></div>
            <div class="field"><label>Nomor telepon peminjam</label><input name="borrower_phone" type="tel" required value="${esc(loan?.borrower_phone || '')}"></div>
            <div class="field wide"><label>Keperluan peminjaman</label><input name="purpose" required maxlength="180" value="${esc(loan?.purpose || '')}" placeholder="Contoh: antar pasien ke rumah sakit"></div>
            <div class="field"><label>Lokasi penjemputan</label><input name="pickup_location" required value="${esc(loan?.pickup_location || '')}"></div>
            <div class="field"><label>Tujuan</label><input name="destination" required value="${esc(loan?.destination || '')}"></div>
            <div class="field"><label>Waktu mulai</label><input name="start_at" type="datetime-local" required value="${dtValue(loan?.start_at)}"></div>
            <div class="field"><label>Waktu selesai</label><input name="end_at" type="datetime-local" required value="${dtValue(loan?.end_at)}"></div>
            <div class="field"><label>Unit ambulans</label><select name="ambulance_id" required><option value="">Pilih unit</option>${options(units, loan?.ambulance_id, 'code', 'plate')}</select></div>
            <div class="field"><label>Sopir</label><select name="driver_id" required><option value="">Pilih sopir</option>${options(drivers, loan?.driver_id, 'name', 'username')}</select></div>
            ${editing ? `<input type="hidden" name="status" value="${esc(loan.status)}"><input type="hidden" name="id" value="${esc(loan.id)}">` : '<input type="hidden" name="status" value="scheduled">' }
            <label class="check-row wide"><input name="is_late_entry" type="checkbox" ${Number(loan?.is_late_entry) ? 'checked' : ''}> Entri susulan</label>
            <div class="field wide" data-late-entry-field ${Number(loan?.is_late_entry) ? '' : 'hidden'}><label>Waktu kejadian aktual</label><input name="actual_event_at" type="datetime-local" value="${dtValue(loan?.actual_event_at)}"></div>
            <div class="field wide"><label>Catatan</label><textarea name="notes" placeholder="Catatan tambahan untuk sopir">${esc(loan?.notes || '')}</textarea></div>
            <div class="field-hint wide">Bentrok waktu diperiksa berdasarkan ambulans. Untuk entri susulan, isi waktu kejadian aktual.</div>
        </div>`;
        return `<div class="page-heading"><div><h2>${editing ? 'Ubah peminjaman' : 'Catat peminjaman'}</h2><p>Masukkan detail pengajuan dan tetapkan unit ambulans serta sopir.</p></div><button class="btn btn-quiet" data-page="schedule">Kembali ke jadwal</button></div>
            <section class="card loan-form-card"><form id="loan-page-form"><div class="card-body"><div class="form-error" data-form-error role="alert" hidden></div>${fields}<div class="modal-actions"><button class="btn btn-quiet" type="button" data-page="schedule">Batal</button><button class="btn btn-primary" type="submit">${editing ? 'Simpan perubahan' : 'Simpan peminjaman'}</button></div></div></form></section>`;
    }

    function openLoanDetails(loan) {
        if (!loan) return;
        const hasValue = (value) => {
            const text = String(value ?? '').trim();
            return text !== '' && text !== '—' && text !== '-';
        };
        const dateValue = (value) => new Date(String(value || '').replace(' ', 'T'));
        const formatTime = (date) => new Intl.DateTimeFormat('id-ID', {
            hour: '2-digit', minute: '2-digit', hour12: false
        }).format(date);
        const formatRange = (start, end, timeOnlyWhenSameDay = false) => {
            const startDate = dateValue(start);
            const endDate = dateValue(end);
            if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
                return `${formatDate(start)} – ${formatDate(end)}`;
            }
            if (startDate.toDateString() === endDate.toDateString()) {
                if (timeOnlyWhenSameDay) return `${formatTime(startDate)} – ${formatTime(endDate)}`;
                return `${formatDate(start, false)}, ${formatTime(startDate)} – ${formatTime(endDate)}`;
            }
            return `${formatDate(start)} – ${formatDate(end)}`;
        };
        const purpose = hasValue(loan.report_purpose) ? loan.report_purpose : loan.purpose;
        const destination = hasValue(loan.report_destination) ? loan.report_destination : loan.destination;
        const mainFields = [
            ['Peminjam & kontak', `${loan.borrower_name || '—'} • ${loan.borrower_phone || '—'}`],
            ['Keperluan', purpose],
            ['Rute', `${loan.pickup_location || '—'} → ${destination || '—'}`],
            ['Unit & sopir', `${loan.ambulance_code || '—'} (${loan.ambulance_plate || '—'}) • ${loan.driver_name || '—'}`],
            ['Jadwal', formatRange(loan.start_at, loan.end_at)]
        ];
        if (Number(loan.is_late_entry) === 1 || loan.is_late_entry === true) {
            mainFields.push(['Entri susulan', 'Ya']);
            if (hasValue(loan.actual_event_at)) mainFields.push(['Waktu kejadian aktual', formatDate(loan.actual_event_at)]);
        }
        const reportFields = [];
        if (loan.status === 'completed' && loan.report_id
            && hasValue(loan.report_actual_start_at) && hasValue(loan.report_actual_end_at)) {
            reportFields.push(['Realisasi waktu', formatRange(loan.report_actual_start_at, loan.report_actual_end_at, true)]);
        }
        if (loan.report_id) {
            if (loan.report_start_km !== null) reportFields.push(['KM awal', String(loan.report_start_km)]);
            if (loan.report_end_km !== null) reportFields.push(['KM akhir', String(loan.report_end_km)]);
            if (hasValue(loan.report_fuel)) reportFields.push(['Bahan bakar', loan.report_fuel]);
            if (hasValue(loan.report_issue)) reportFields.push(['Masalah perjalanan', loan.report_issue]);
            if (hasValue(loan.report_notes)) reportFields.push(['Catatan sopir', loan.report_notes]);
            if (hasValue(loan.report_review_note)) reportFields.push(['Catatan tinjauan', loan.report_review_note]);
        }
        if (hasValue(loan.notes)) reportFields.push(['Catatan', loan.notes]);
        const renderFields = (fields) => fields.map(([label, value]) => `
            <div class="loan-detail-item"><span>${esc(label)}</span><strong>${esc(value || '—')}</strong></div>`).join('');
        const mainSection = `<section class="loan-detail-section"><h4>Info utama peminjaman</h4><div class="loan-detail-grid">${renderFields(mainFields)}</div></section>`;
        const reportSection = reportFields.length
            ? `<section class="loan-detail-section"><h4>Laporan lapangan</h4><div class="loan-detail-grid">${renderFields(reportFields)}</div></section>`
            : '';
        const body = `<div class="loan-detail-body">${mainSection}${reportSection}</div>`;
        modal(`Peminjaman #${loan.id}`, 'Detail catatan peminjaman ambulans.', body, 'modal-form', statusBadge(loan.status));
    }

    function openReportForm(loanId) {
        const existing = data.reports.find((report) => Number(report.loan_id) === Number(loanId));
        if (existing) {
            showToast('Laporan untuk tugas ini sudah dikirim.');
            return;
        }
        const loan = data.loans.find((item) => Number(item.id) === Number(loanId));
        if (!loan) return;
        const fields = `<div class="notice">${esc(loan.ambulance_code)} · ${esc(loan.borrower_name)} · ${esc(loan.purpose)}</div><div class="form-grid">
            <input type="hidden" name="loan_id" value="${esc(loan.id)}">
            <div class="field"><label>Jam keluar aktual</label><input name="actual_start_at" type="datetime-local" required value="${dtValue(loan.start_at)}"></div>
            <div class="field"><label>Jam masuk aktual</label><input name="actual_end_at" type="datetime-local" required value="${dtValue(loan.end_at)}"></div>
            <div class="field"><label>KM awal</label><input name="start_km" type="number" min="0" step="1" required></div>
            <div class="field"><label>KM akhir</label><input name="end_km" type="number" min="0" step="1" required></div>
            <div class="field wide"><label>Bahan bakar</label><select name="fuel" required><option value="">Pilih kondisi bahan bakar</option><option value="Penuh">Penuh</option><option value="3/4">3/4</option><option value="1/2">1/2</option><option value="1/4">1/4</option><option value="Kosong">Kosong</option></select></div>
            <div class="field wide"><label>Tujuan</label><input name="destination" required value="${esc(loan.destination)}"></div>
            <div class="field wide"><label>Keperluan</label><textarea name="purpose" required>${esc(loan.purpose)}</textarea></div>
            <div class="field wide"><label>Masalah perjalanan</label><textarea name="issue" placeholder="Kerusakan, keterlambatan, kecelakaan, atau kondisi lain">${esc('')}</textarea></div>
            <div class="field wide"><label>Catatan sopir</label><textarea name="notes" placeholder="Catatan tambahan"></textarea></div>
        </div>`;
        modalForm('Laporan penggunaan ambulans', 'Catat waktu aktual, tujuan, dan keperluan perjalanan.', fields, 'Kirim laporan', 'report.submit');
    }

    app.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action]');
        if (button && app.contains(button)) handleAction(button.dataset.action, Number(button.dataset.id) || 0);
    });

    (async function init() {
        try {
            const session = await api('me');
            user = session.user;
            if (user) {
                await refreshData();
                render();
            } else {
                renderLogin();
            }
        } catch (error) {
            app.innerHTML = `<main class="loading-screen"><div><strong>Aplikasi tidak dapat dimuat</strong><p>${esc(error.message)}</p><button class="btn btn-quiet" onclick="location.reload()">Coba lagi</button></div></main>`;
        }
    })();
})();
