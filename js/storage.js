// storage.js — AutoMate Pro Storage Module
// Single localStorage key: 'automate_pro_v2'

const STORAGE_KEY = 'automate_pro_v2';

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

function getDefaultData() {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const trips = [];
    const fuelUps = [];

    const maintenance = [
        { id: generateId(), title: 'Yağ Değişimi', emoji: '🛢️', type: 'km', interval: 10000, lastKm: 0, lastDate: null, history: [] },
        { id: generateId(), title: 'Hava Filtresi', emoji: '🌀', type: 'km', interval: 15000, lastKm: 0, lastDate: null, history: [] },
        { id: generateId(), title: 'Lastik Rotasyonu', emoji: '🔄', type: 'km', interval: 10000, lastKm: 0, lastDate: null, history: [] },
        { id: generateId(), title: 'Fren Kontrolü', emoji: '🛑', type: 'km', interval: 20000, lastKm: 0, lastDate: null, history: [] },
        { id: generateId(), title: 'Akü', emoji: '🔋', type: 'day', interval: 365, lastKm: 0, lastDate: null, history: [] },
        { id: generateId(), title: 'Muayene', emoji: '🔍', type: 'day', interval: 365, lastKm: 0, lastDate: null, history: [] },
        { id: generateId(), title: 'Sigorta', emoji: '📋', type: 'day', interval: 365, lastKm: 0, lastDate: null, history: [] }
    ];

    return {
        vehicle: {},
        settings: {
            fuelType: 'Benzin',
            fuelPrice: 43.17,
            consumption: 8
        },
        trips,
        fuelUps,
        maintenance,
        documents: {},
        monthlyCache: {}
    };
}

const Storage = {
    _data: null,

    _load() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                this._data = JSON.parse(raw);
                // Ensure all expected keys exist
                const defaults = getDefaultData();
                for (const key of Object.keys(defaults)) {
                    if (!(key in this._data)) {
                        this._data[key] = defaults[key];
                    }
                }
            } else {
                this._data = getDefaultData();
                this._persist();
            }
        } catch (e) {
            console.warn('Storage load error, using defaults:', e);
            this._data = getDefaultData();
            this._persist();
        }
    },

    _persist() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this._data));
        } catch (e) {
            console.error('Storage save error:', e);
        }
    },

    get(key) {
        if (!this._data) this._load();
        if (key) return this._data[key];
        return this._data;
    },

    save(key, value) {
        if (!this._data) this._load();
        this._data[key] = value;
        this._persist();
    },

    update(key, updater) {
        if (!this._data) this._load();
        this._data[key] = updater(this._data[key]);
        this._persist();
    },

    addTrip(trip) {
        if (!this._data) this._load();
        trip.id = trip.id || generateId();
        this._data.trips.unshift(trip);
        this._persist();
    },

    removeTrip(id) {
        if (!this._data) this._load();
        this._data.trips = this._data.trips.filter(t => t.id !== id);
        this._persist();
    },

    addFuelUp(fuelUp) {
        if (!this._data) this._load();
        fuelUp.id = fuelUp.id || generateId();
        this._data.fuelUps.unshift(fuelUp);
        this._persist();
    },

    removeFuelUp(id) {
        if (!this._data) this._load();
        this._data.fuelUps = this._data.fuelUps.filter(f => f.id !== id);
        this._persist();
    },

    addMaintenanceItem(item) {
        if (!this._data) this._load();
        item.id = item.id || generateId();
        if (!item.history) item.history = [];
        this._data.maintenance.push(item);
        this._persist();
    },

    removeMaintenanceItem(id) {
        if (!this._data) this._load();
        this._data.maintenance = this._data.maintenance.filter(m => m.id !== id);
        this._persist();
    },

    completeMaintenance(id, cost, note) {
        if (!this._data) this._load();
        const item = this._data.maintenance.find(m => m.id === id);
        if (item) {
            const vehicle = this._data.vehicle;
            item.history.push({
                date: new Date().toISOString(),
                km: vehicle.currentKm || 0,
                cost: cost || 0,
                note: note || ''
            });
            if (item.type === 'km') {
                item.lastKm = vehicle.currentKm || 0;
            }
            item.lastDate = new Date().toISOString();
            this._persist();
        }
    },

    getMonthlySpending(monthsBack = 6) {
        if (!this._data) this._load();
        const result = [];
        const now = new Date();
        for (let i = monthsBack - 1; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const month = d.getMonth();
            const year = d.getFullYear();
            const monthLabel = d.toLocaleDateString('tr-TR', { month: 'short' });

            let tripCost = 0;
            let fuelCost = 0;
            let maintenanceCost = 0;

            this._data.trips.forEach(t => {
                const td = new Date(t.date);
                if (td.getMonth() === month && td.getFullYear() === year) {
                    tripCost += t.cost || 0;
                }
            });

            this._data.fuelUps.forEach(f => {
                const fd = new Date(f.date);
                if (fd.getMonth() === month && fd.getFullYear() === year) {
                    fuelCost += f.total || 0;
                }
            });

            this._data.maintenance.forEach(m => {
                (m.history || []).forEach(h => {
                    const hd = new Date(h.date);
                    if (hd.getMonth() === month && hd.getFullYear() === year) {
                        maintenanceCost += h.cost || 0;
                    }
                });
            });

            result.push({
                month: monthLabel,
                year,
                tripCost,
                fuelCost,
                maintenanceCost,
                total: tripCost + fuelCost + maintenanceCost
            });
        }
        return result;
    },

    getCurrentMonthStats() {
        if (!this._data) this._load();
        const now = new Date();
        const month = now.getMonth();
        const year = now.getFullYear();

        let totalKm = 0, totalCost = 0, tripCount = 0, longestTrip = 0, fuelCost = 0;
        let totalConsumptionKm = 0;

        this._data.trips.forEach(t => {
            const td = new Date(t.date);
            if (td.getMonth() === month && td.getFullYear() === year) {
                totalKm += t.km || 0;
                totalCost += t.cost || 0;
                tripCount++;
                if ((t.km || 0) > longestTrip) longestTrip = t.km;
            }
        });

        this._data.fuelUps.forEach(f => {
            const fd = new Date(f.date);
            if (fd.getMonth() === month && fd.getFullYear() === year) {
                fuelCost += f.total || 0;
            }
        });

        const consumption = totalKm > 0 ? +((this._data.settings.consumption || 7.5)).toFixed(1) : 0;

        // Previous month for comparison
        const prevMonth = month === 0 ? 11 : month - 1;
        const prevYear = month === 0 ? year - 1 : year;
        let prevTotalCost = 0;
        this._data.trips.forEach(t => {
            const td = new Date(t.date);
            if (td.getMonth() === prevMonth && td.getFullYear() === prevYear) {
                prevTotalCost += t.cost || 0;
            }
        });
        this._data.fuelUps.forEach(f => {
            const fd = new Date(f.date);
            if (fd.getMonth() === prevMonth && fd.getFullYear() === prevYear) {
                prevTotalCost += f.total || 0;
            }
        });

        const totalSpending = totalCost + fuelCost;
        const changePercent = prevTotalCost > 0 ? (((totalSpending - prevTotalCost) / prevTotalCost) * 100) : 0;

        return {
            totalKm: +totalKm.toFixed(1),
            totalSpending: +totalSpending.toFixed(2),
            tripCount,
            fuelCost: +fuelCost.toFixed(2),
            longestTrip: +longestTrip.toFixed(1),
            consumption,
            changePercent: +changePercent.toFixed(1),
            prevTotalCost: +prevTotalCost.toFixed(2)
        };
    },

    getTotalStats() {
        if (!this._data) this._load();
        let totalKm = 0, totalSpending = 0;
        this._data.trips.forEach(t => {
            totalKm += t.km || 0;
            totalSpending += t.cost || 0;
        });
        this._data.fuelUps.forEach(f => {
            totalSpending += f.total || 0;
        });
        this._data.maintenance.forEach(m => {
            (m.history || []).forEach(h => {
                totalSpending += h.cost || 0;
            });
        });

        const monthly = this.getMonthlySpending(12);
        const monthlyAvg = monthly.length > 0 ? monthly.reduce((s, m) => s + m.total, 0) / monthly.length : 0;
        const costPerKm = totalKm > 0 ? totalSpending / totalKm : 0;

        return {
            totalKm: +totalKm.toFixed(1),
            totalSpending: +totalSpending.toFixed(2),
            monthlyAvg: +monthlyAvg.toFixed(2),
            costPerKm: +costPerKm.toFixed(2)
        };
    },

    reset() {
        this._data = getDefaultData();
        this._persist();
    },

    exportData() {
        if (!this._data) this._load();
        const blob = new Blob([JSON.stringify(this._data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const date = new Date().toISOString().split('T')[0];
        a.href = url;
        a.download = `automate-backup-${date}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    },

    importData(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = JSON.parse(e.target.result);
                    if (data && typeof data === 'object') {
                        this._data = data;
                        this._persist();
                        resolve(true);
                    } else {
                        reject(new Error('Geçersiz veri formatı'));
                    }
                } catch (err) {
                    reject(new Error('JSON parse hatası: ' + err.message));
                }
            };
            reader.onerror = () => reject(new Error('Dosya okuma hatası'));
            reader.readAsText(file);
        });
    }
};

// Initialize on module load
Storage._load();

export default Storage;
export { generateId };
