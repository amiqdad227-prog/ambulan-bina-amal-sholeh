(() => {
    'use strict';

    const dataKey = 'ambulans-pages-demo-v1';
    const sessionKey = 'ambulans-pages-demo-session-v1';
    const validStatuses = new Set(['requested', 'scheduled', 'ongoing', 'completed', 'cancelled']);
    let state;
    let initializationError = null;

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function localDateTime(date) {
        const pad = (value) => String(value).padStart(2, '0');
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    function recordedAt() {
        return new Date().toISOString().slice(0, 19).replace('T', ' ');
    }

    function createInitialState() {
        const now = recordedAt();
        const users = [
            { id: 1, name: 'Administrator', username: 'admin', password: 'admin123', role: 'admin', phone: '081200000001', active: 1, created_at: now },
            { id: 2, name: 'Ruslan', username: 'ruslan', password: 'ruslan123', role: 'driver', phone: '081200000002', active: 1, created_at: now },
            { id: 3, name: 'Budi Santoso', username: 'budi', password: 'budi123', role: 'driver', phone: '081200000003', active: 1, created_at: now }
        ];
        const ambulances = [
            { id: 1, code: 'Ambulans 01', plate: 'B 1234 AMB', active: 1 },
            { id: 2, code: 'Ambulans 02', plate: 'B 5678 AMB', active: 1 },
            { id: 3, code: 'Ambulans 03', plate: 'B 9012 AMB', active: 1 }
        ];
        const statuses = ['requested', 'scheduled', 'ongoing', 'completed', 'cancelled', 'completed', 'scheduled', 'ongoing', 'completed', 'cancelled', 'requested', 'completed'];
        const purposes = ['Antar pasien', 'Kontrol kesehatan', 'Rujukan rumah sakit'];
        const destinations = ['RSUD Kota', 'Klinik Sehat', 'Puskesmas Kecamatan'];
        const loans = [];
        const reports = [];

        for (let index = 0; index < 12; index += 1) {
            const start = new Date();
            start.setDate(start.getDate() + 1 + Math.floor(index / 3));
            start.setHours(8, 0, 0, 0);
            const end = new Date(start);
            end.setHours(end.getHours() + 2);
            const late = index === 10;
            const loan = {
                id: index + 1,
                borrower_name: `Peminjam Contoh ${index + 1}`,
                borrower_phone: `0813000000${String(index + 1).padStart(2, '0')}`,
                purpose: purposes[index % purposes.length],
                pickup_location: 'Kantor layanan',
                destination: destinations[index % destinations.length],
                start_at: localDateTime(start),
                end_at: localDateTime(end),
                ambulance_id: ambulances[index % ambulances.length].id,
                driver_id: users[1 + (index % 2)].id,
                status: statuses[index],
                notes: late ? 'Contoh entri susulan' : '',
                is_late_entry: late ? 1 : 0,
                actual_event_at: late ? localDateTime(new Date(start.getTime() - 60 * 60 * 1000)) : null,
                created_by: 1,
                created_at: now
            };
            loans.push(loan);

            if ([3, 5, 8, 11].includes(index)) {
                reports.push({
                    id: reports.length + 1,
                    loan_id: loan.id,
                    driver_id: loan.driver_id,
                    start_km: 12000 + index * 37,
                    end_km: 12045 + index * 37,
                    fuel: '3/4',
                    actual_start_at: loan.start_at,
                    actual_end_at: loan.end_at,
                    destination: loan.destination,
                    purpose: loan.purpose,
                    issue: '',
                    notes: '',
                    status: 'submitted',
                    review_note: '',
                    created_at: now,
                    reviewed_at: null
                });
            }
        }

        return {
            users,
            ambulances,
            loans,
            reports,
            nextIds: { user: 4, ambulance: 4, loan: 13, report: reports.length + 1 }
        };
    }

    function saveState(nextState) {
        try {
            localStorage.setItem(dataKey, JSON.stringify(nextState));
        } catch {
            throw new Error('Data demo tidak bisa disimpan di browser ini. Periksa ruang penyimpanan browser.');
        }
    }

    function loadState() {
        let raw;
        try {
            raw = localStorage.getItem(dataKey);
        } catch {
            throw new Error('Browser tidak mengizinkan penyimpanan lokal untuk demo ini.');
        }
        if (!raw) {
            const initialState = createInitialState();
            saveState(initialState);
            return initialState;
        }
        try {
            const stored = JSON.parse(raw);
            if (!stored || !Array.isArray(stored.users) || !Array.isArray(stored.ambulances) ||
                !Array.isArray(stored.loans) || !Array.isArray(stored.reports) || !stored.nextIds) {
                throw new Error('Format data demo tidak lengkap.');
            }
            return stored;
        } catch (error) {
            throw new Error(`Data demo lokal tidak dapat dibaca: ${error.message}`);
        }
    }

    try {
        state = loadState();
    } catch (error) {
        initializationError = error;
    }

    function fail(message, status = 422, details = {}) {
        const error = new Error(message);
        error.status = status;
        error.details = details;
        throw error;
    }

    function commit(change) {
        const nextState = clone(state);
        const result = change(nextState);
        saveState(nextState);
        state = nextState;
        return result;
    }

    function publicUser(user) {
        if (!user) return null;
        const { password, ...result } = user;
        return clone(result);
    }

    function currentUser() {
        let id;
        try {
            id = Number(localStorage.getItem(sessionKey));
        } catch {
            throw new Error('Browser tidak mengizinkan penyimpanan sesi demo.');
        }
        const user = state.users.find((item) => item.id === id);
        if (!user || !Number(user.active)) return null;
        return user;
    }

    function requireRole(role) {
        const user = currentUser();
        if (!user) fail('Silakan masuk terlebih dahulu.', 401);
        if (role && user.role !== role) fail('Anda tidak memiliki izin untuk tindakan ini.', 403);
        return user;
    }

    function cleanText(data, key, label, max = 180) {
        const value = String(data[key] || '').trim();
        if (!value || value.length > max) {
            fail(`${label} wajib diisi (maksimal ${max} karakter).`);
        }
        return value;
    }

    function hashPassword(password) {
        let hash = 2166136261;
        for (let index = 0; index < password.length; index += 1) {
            hash ^= password.charCodeAt(index);
            hash = Math.imul(hash, 16777619);
        }
        return `demo:${(hash >>> 0).toString(16).padStart(8, '0')}`;
    }

    function validDateTime(value) {
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(value || ''))) return false;
        const date = new Date(value);
        return !Number.isNaN(date.getTime()) &&
            `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` === value;
    }

    function asDate(value) {
        return new Date(String(value || '').replace(' ', 'T')).getTime();
    }

    function findConflict(ambulanceId, startAt, endAt, excludeId = 0) {
        const start = asDate(startAt);
        const end = asDate(endAt);
        if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
        const conflict = state.loans.find((loan) =>
            loan.status !== 'cancelled' &&
            Number(loan.id) !== Number(excludeId) &&
            Number(loan.ambulance_id) === Number(ambulanceId) &&
            asDate(loan.start_at) < end &&
            asDate(loan.end_at) > start
        );
        if (!conflict) return null;
        const unit = state.ambulances.find((item) => Number(item.id) === Number(conflict.ambulance_id));
        const driver = state.users.find((item) => Number(item.id) === Number(conflict.driver_id));
        return {
            ...conflict,
            ambulance_code: unit ? unit.code : '',
            ambulance_plate: unit ? unit.plate : '',
            driver_name: driver ? driver.name : ''
        };
    }

    function availableAmbulances(startAt, endAt, excludeId) {
        return state.ambulances
            .filter((unit) => Number(unit.active))
            .filter((unit) => !findConflict(unit.id, startAt, endAt, excludeId))
            .sort((left, right) => left.code.localeCompare(right.code))
            .map((unit) => ({ id: unit.id, code: unit.code, plate: unit.plate }));
    }

    function loanWithRelations(loan) {
        const unit = state.ambulances.find((item) => Number(item.id) === Number(loan.ambulance_id));
        const driver = state.users.find((item) => Number(item.id) === Number(loan.driver_id));
        const report = state.reports.find((item) => Number(item.loan_id) === Number(loan.id));
        return {
            ...clone(loan),
            ambulance_code: unit ? unit.code : '',
            ambulance_plate: unit ? unit.plate : '',
            driver_name: driver ? driver.name : '',
            report_id: report ? report.id : null,
            report_status: report ? report.status : null,
            report_actual_start_at: report ? report.actual_start_at : null,
            report_actual_end_at: report ? report.actual_end_at : null,
            report_destination: report ? report.destination : null,
            report_purpose: report ? report.purpose : null,
            report_created_at: report ? report.created_at : null,
            report_start_km: report ? report.start_km : null,
            report_end_km: report ? report.end_km : null,
            report_fuel: report ? report.fuel : null,
            report_issue: report ? report.issue : null,
            report_notes: report ? report.notes : null,
            report_status: report ? report.status : null,
            report_review_note: report ? report.review_note : null,
            report_reviewed_at: report ? report.reviewed_at : null
        };
    }

    function reportWithRelations(report) {
        const loan = state.loans.find((item) => Number(item.id) === Number(report.loan_id));
        const unit = loan && state.ambulances.find((item) => Number(item.id) === Number(loan.ambulance_id));
        const driver = state.users.find((item) => Number(item.id) === Number(report.driver_id));
        return {
            ...clone(report),
            borrower_name: loan ? loan.borrower_name : '',
            loan_purpose: loan ? loan.purpose : '',
            start_at: loan ? loan.start_at : '',
            end_at: loan ? loan.end_at : '',
            ambulance_code: unit ? unit.code : '',
            driver_name: driver ? driver.name : ''
        };
    }

    function getData() {
        const user = requireRole();
        const isAdmin = user.role === 'admin';
        const visibleLoans = state.loans
            .filter((loan) => isAdmin || Number(loan.driver_id) === Number(user.id))
            .sort((left, right) => String(right.start_at).localeCompare(String(left.start_at)));
        const visibleReports = state.reports
            .filter((report) => isAdmin || Number(report.driver_id) === Number(user.id))
            .sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)));
        const drivers = isAdmin
            ? state.users.filter((item) => item.role === 'driver').sort((left, right) => left.name.localeCompare(right.name)).map(publicUser)
            : [];
        const counts = isAdmin
            ? {
                active_loans: state.loans.filter((loan) => ['scheduled', 'ongoing'].includes(loan.status)).length,
                available_units: state.ambulances.filter((unit) => Number(unit.active)).length,
                active_drivers: state.users.filter((item) => item.role === 'driver' && Number(item.active)).length,
                pending_reports: state.reports.filter((report) => report.status === 'submitted').length
            }
            : {
                active_loans: visibleLoans.filter((loan) => ['scheduled', 'ongoing'].includes(loan.status)).length,
                available_units: 0,
                active_drivers: 0,
                pending_reports: 0
            };

        return {
            users: isAdmin ? state.users.filter((item) => item.role === 'admin').map(publicUser) : [],
            drivers,
            ambulances: isAdmin ? clone(state.ambulances) : [],
            loans: visibleLoans.map(loanWithRelations),
            reports: visibleReports.map(reportWithRelations),
            counts
        };
    }

    function saveDriver(data) {
        const user = requireRole('admin');
        const id = Number(data.id) || 0;
        const name = cleanText(data, 'name', 'Nama sopir');
        const username = cleanText(data, 'username', 'Nama pengguna', 50);
        const phone = cleanText(data, 'phone', 'Nomor telepon', 40);
        const existing = id ? state.users.find((item) => item.id === id && item.role === 'driver') : null;
        if (id && !existing) fail('Akun sopir tidak ditemukan.', 404);
        if (state.users.some((item) => item.username === username && item.id !== id)) {
            fail('Nama pengguna tersebut sudah digunakan.', 422);
        }
        const password = String(data.password || '');
        if (!existing && !password) fail('Kata sandi wajib diisi untuk akun baru.');
        commit((next) => {
            if (existing) {
                const target = next.users.find((item) => item.id === id);
                target.name = name;
                target.username = username;
                target.phone = phone;
                target.active = data.active ? 1 : 0;
                if (password) target.password = hashPassword(password);
            } else {
                next.users.push({
                    id: next.nextIds.user++,
                    name,
                    username,
                    password: hashPassword(password),
                    role: 'driver',
                    phone,
                    active: data.active ? 1 : 0,
                    created_at: recordedAt(),
                    created_by: user.id
                });
            }
        });
        return { ok: true };
    }

    function saveAdmin(data) {
        requireRole('admin');
        const id = Number(data.id) || 0;
        const name = cleanText(data, 'name', 'Nama admin');
        const username = cleanText(data, 'username', 'Nama pengguna', 50);
        const phone = cleanText(data, 'phone', 'Nomor telepon', 40);
        const password = String(data.password || '');
        const existing = id ? state.users.find((item) => item.id === id && item.role === 'admin') : null;
        if (id && !existing) fail('Akun Admin tidak ditemukan.', 404);
        if (state.users.some((item) => item.username === username && item.id !== id)) {
            fail('Nama pengguna tersebut sudah digunakan.', 422);
        }
        if (!existing && !password) fail('Kata sandi wajib diisi untuk akun baru.');
        commit((next) => {
            if (existing) {
                const target = next.users.find((item) => item.id === id);
                target.name = name;
                target.username = username;
                target.phone = phone;
                target.active = data.active ? 1 : 0;
                if (password) target.password = hashPassword(password);
            } else {
                next.users.push({
                    id: next.nextIds.user++,
                    name,
                    username,
                    password: hashPassword(password),
                    role: 'admin',
                    phone,
                    active: data.active ? 1 : 0,
                    created_at: recordedAt()
                });
            }
        });
        return { ok: true };
    }

    function saveAmbulance(data) {
        requireRole('admin');
        const id = Number(data.id) || 0;
        const code = cleanText(data, 'code', 'Kode unit', 40);
        const plate = cleanText(data, 'plate', 'Nomor polisi', 40);
        const existing = id ? state.ambulances.find((item) => item.id === id) : null;
        if (id && !existing) fail('Unit ambulans tidak ditemukan.', 404);
        commit((next) => {
            if (existing) {
                const target = next.ambulances.find((item) => item.id === id);
                target.code = code;
                target.plate = plate;
                target.active = data.active ? 1 : 0;
            } else {
                next.ambulances.push({ id: next.nextIds.ambulance++, code, plate, active: data.active ? 1 : 0 });
            }
        });
        return { ok: true };
    }

    function saveLoan(data) {
        const user = requireRole('admin');
        const id = Number(data.id) || 0;
        const borrower = cleanText(data, 'borrower_name', 'Nama peminjam');
        const phone = cleanText(data, 'borrower_phone', 'Nomor telepon peminjam', 40);
        const purpose = cleanText(data, 'purpose', 'Keperluan');
        const pickup = cleanText(data, 'pickup_location', 'Lokasi penjemputan');
        const destination = cleanText(data, 'destination', 'Tujuan');
        const start = String(data.start_at || '');
        const end = String(data.end_at || '');
        const ambulanceId = Number(data.ambulance_id) || 0;
        const driverId = Number(data.driver_id) || 0;
        const notes = String(data.notes || '').trim();
        const lateEntry = data.is_late_entry === '1' || data.is_late_entry === true;
        const actualEventAt = String(data.actual_event_at || '');
        const status = String(data.status || 'scheduled');
        if (!validStatuses.has(status)) fail('Status peminjaman tidak valid.');
        if (!validDateTime(start) || !validDateTime(end)) {
            fail('Waktu mulai dan selesai wajib diisi dengan format yang benar.');
        }
        if (lateEntry && !validDateTime(actualEventAt)) {
            fail('Waktu kejadian aktual wajib diisi untuk entri susulan.');
        }
        const unit = state.ambulances.find((item) => item.id === ambulanceId && Number(item.active));
        const driver = state.users.find((item) => item.id === driverId && item.role === 'driver' && Number(item.active));
        if (!unit || !driver) fail('Pilih unit ambulans dan sopir aktif yang tersedia.');
        if (id && !state.loans.some((loan) => loan.id === id)) fail('Peminjaman tidak ditemukan.', 404);
        const conflict = status === 'cancelled' ? null : findConflict(ambulanceId, start, end, id);
        if (conflict) {
            fail(`Jadwal ambulans bertabrakan dengan peminjaman #${conflict.id} (${conflict.borrower_name}).`, 409, {
                available_ambulances: availableAmbulances(start, end, id)
            });
        }

        commit((next) => {
            const existing = id ? next.loans.find((loan) => loan.id === id) : null;
            const loan = {
                ...(existing || {
                    id: next.nextIds.loan++,
                    created_by: user.id,
                    created_at: recordedAt()
                }),
                borrower_name: borrower,
                borrower_phone: phone,
                purpose,
                pickup_location: pickup,
                destination,
                start_at: start.replace('T', ' '),
                end_at: end.replace('T', ' '),
                ambulance_id: ambulanceId,
                driver_id: driverId,
                status,
                notes,
                is_late_entry: lateEntry ? 1 : 0,
                actual_event_at: lateEntry ? actualEventAt.replace('T', ' ') : null
            };
            if (existing) Object.assign(existing, loan);
            else next.loans.push(loan);
        });
        return { ok: true };
    }

    function moveLoan(data) {
        requireRole('admin');
        const loanId = Number(data.id) || 0;
        const ambulanceId = Number(data.ambulance_id) || 0;
        const loan = state.loans.find((item) => item.id === loanId && item.status !== 'cancelled');
        const unit = state.ambulances.find((item) => item.id === ambulanceId && Number(item.active));
        if (!loan || !unit) fail('Peminjaman atau ambulans aktif tidak ditemukan.', 404);
        const conflict = findConflict(ambulanceId, loan.start_at, loan.end_at, loanId);
        if (conflict) {
            fail(`Ambulans tersebut berbenturan dengan peminjaman #${conflict.id} (${conflict.borrower_name}).`, 409);
        }
        commit((next) => {
            next.loans.find((item) => item.id === loanId).ambulance_id = ambulanceId;
        });
        return { ok: true };
    }

    function updateLoanStatus(data) {
        requireRole('admin');
        const loanId = Number(data.id) || 0;
        const status = String(data.status || '');
        if (!validStatuses.has(status)) fail('Perubahan status tidak valid.');
        const loan = state.loans.find((item) => item.id === loanId);
        if (!loan) fail('Peminjaman tidak ditemukan.', 404);
        if (status !== 'cancelled') {
            const conflict = findConflict(loan.ambulance_id, loan.start_at, loan.end_at, loanId);
            if (conflict) fail(`Jadwal ambulans bertabrakan dengan peminjaman #${conflict.id}.`, 409);
        }
        commit((next) => {
            next.loans.find((item) => item.id === loanId).status = status;
        });
        return { ok: true };
    }

    function reviewReport(data) {
        requireRole('admin');
        const reportId = Number(data.report_id) || 0;
        const status = String(data.status || '');
        const reviewNote = String(data.review_note || '').trim();
        if (!['submitted', 'reviewed'].includes(status)) fail('Status laporan tidak valid.');
        const report = state.reports.find((item) => item.id === reportId);
        if (!report) fail('Laporan tidak ditemukan.', 404);
        commit((next) => {
            const target = next.reports.find((item) => item.id === reportId);
            target.status = status;
            target.review_note = reviewNote;
            target.reviewed_at = status === 'reviewed' ? recordedAt() : null;
        });
        return { ok: true };
    }

    function backupData() {
        requireRole('admin');
        return { data: clone(state), exported_at: recordedAt() };
    }

    function restoreData(data) {
        requireRole('admin');
        if (!data || !Array.isArray(data.users) || !Array.isArray(data.ambulances) ||
            !Array.isArray(data.loans) || !Array.isArray(data.reports) || !data.nextIds) {
            fail('File cadangan tidak memiliki format data aplikasi yang valid.');
        }
        commit((next) => {
            next.users = data.users;
            next.ambulances = data.ambulances;
            next.loans = data.loans;
            next.reports = data.reports;
            next.nextIds = data.nextIds;
        });
        return { ok: true };
    }

    function submitReport(data) {
        const user = requireRole('driver');
        const loanId = Number(data.loan_id) || 0;
        const actualStart = String(data.actual_start_at || '');
        const actualEnd = String(data.actual_end_at || '');
        const destination = cleanText(data, 'destination', 'Tujuan');
        const purpose = cleanText(data, 'purpose', 'Keperluan');
        const startKm = Number(data.start_km);
        const endKm = Number(data.end_km);
        const fuel = cleanText(data, 'fuel', 'Bahan bakar', 40);
        const issue = String(data.issue || '').trim();
        const notes = String(data.notes || '').trim();
        if (!validDateTime(actualStart) || !validDateTime(actualEnd)) {
            fail('Jam keluar dan masuk aktual wajib diisi dengan format yang benar.');
        }
        if (!Number.isInteger(startKm) || startKm < 0 || !Number.isInteger(endKm) || endKm < startKm) {
            fail('KM akhir harus berupa angka dan tidak boleh kurang dari KM awal.');
        }
        if (!state.loans.some((loan) => loan.id === loanId && loan.driver_id === user.id)) {
            fail('Peminjaman tidak ditemukan atau bukan tugas Anda.', 404);
        }
        if (state.reports.some((report) => report.loan_id === loanId)) {
            fail('Laporan untuk peminjaman ini sudah dikirim.', 409);
        }
        commit((next) => {
            next.reports.push({
                id: next.nextIds.report++,
                loan_id: loanId,
                driver_id: user.id,
                start_km: startKm,
                end_km: endKm,
                fuel,
                actual_start_at: actualStart.replace('T', ' '),
                actual_end_at: actualEnd.replace('T', ' '),
                destination,
                purpose,
                issue,
                notes,
                status: 'submitted',
                review_note: '',
                created_at: recordedAt(),
                reviewed_at: null
            });
        });
        return { ok: true };
    }

    function handleRequest(action, options) {
        const body = options.body || {};
        if (action === 'me') return { user: publicUser(currentUser()) };
        if (action === 'login') {
            const username = String(body.username || '').trim();
            const password = String(body.password || '');
            const account = state.users.find((item) => item.username === username);
            if (account && !Number(account.active)) fail('Akun Anda telah dinonaktifkan. Hubungi Admin untuk mengaktifkannya kembali.', 403);
            if (!account) fail('Nama pengguna atau kata sandi tidak sesuai.', 401);
            const passwordMatches = account.password === hashPassword(password) ||
                (!String(account.password).startsWith('demo:') && account.password === password);
            if (!passwordMatches) fail('Nama pengguna atau kata sandi tidak sesuai.', 401);
            if (!String(account.password).startsWith('demo:')) {
                commit((next) => {
                    const target = next.users.find((item) => item.id === account.id);
                    target.password = hashPassword(password);
                });
            }
            try {
                localStorage.setItem(sessionKey, String(account.id));
            } catch {
                throw new Error('Browser tidak dapat menyimpan sesi demo.');
            }
            return { user: publicUser(account) };
        }
        if (action === 'logout') {
            requireRole();
            try {
                localStorage.removeItem(sessionKey);
            } catch {
                throw new Error('Browser tidak dapat mengakhiri sesi demo.');
            }
            return { ok: true };
        }
        if (action === 'data') return getData();
        if (action === 'admin.save') return saveAdmin(body);
        if (action === 'driver.save') return saveDriver(body);
        if (action === 'ambulance.save') return saveAmbulance(body);
        if (action === 'loan.save') return saveLoan(body);
        if (action === 'loan.move') return moveLoan(body);
        if (action === 'loan.status') return updateLoanStatus(body);
        if (action === 'report.submit') return submitReport(body);
        if (action === 'report.review') return reviewReport(body);
        if (action === 'backup') return backupData();
        if (action === 'restore') return restoreData(body.data);
        fail('Permintaan tidak dikenali.', 404);
    }

    window.ambulansDemoStore = {
        async request(action, options = {}) {
            if (initializationError) throw initializationError;
            try {
                return handleRequest(action, options);
            } catch (error) {
                if (error instanceof Error) throw error;
                throw new Error('Terjadi kesalahan saat memproses demo.');
            }
        }
    };
})();
