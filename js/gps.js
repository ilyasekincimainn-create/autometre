// gps.js — Real-Time GPS Trip Tracker Module (No Simulation)
// All data is 100% real: speed, distance, cost — derived from actual GPS coordinates.
// Uses physics-based FuelEngine for ultra-precise fuel consumption
import Storage from './storage.js';
import { createEngineFromStorage } from './fuelEngine.js';
import BackgroundAudio from './background-audio.js';

// Ekran uyanık kalsın (Wake Lock API)
let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch(e) {}
}
async function releaseWakeLock() {
  if (wakeLock) {
    try { await wakeLock.release(); } catch(e) {}
    wakeLock = null;
  }
}



const GPS_STATUS = {
    IDLE: 'idle',
    WAITING: 'waiting',    // Waiting for first GPS fix
    TRACKING: 'tracking',  // Actively receiving GPS data
    NO_GPS: 'no_gps',      // GPS not available or denied
    ERROR: 'error'
};

class GPSTracker {
    constructor() {
        this.watchId = null;
        this.coords = [];
        this.totalKm = 0;
        this.startTime = null;
        this.movingTime = 0;        // Only counts time when actually moving
        this.totalElapsed = 0;      // Total wall-clock time since start
        this.currentSpeed = 0;      // km/h — real GPS speed
        this.maxSpeed = 0;
        this.isRunning = false;
        this.lastPosition = null;
        this.lastMoveTime = null;   // Last time device was detected moving
        this.onUpdate = null;       // callback({elapsed, movingTime, km, speed, cost, status, gpsAccuracy})
        this.onStatusChange = null; // callback(status, message)
        this.status = GPS_STATUS.IDLE;
        this.gpsAccuracy = null;    // GPS accuracy in meters
        this.positionCount = 0;     // How many GPS positions received
        this._movingThreshold = 2;  // km/h — below this = stationary
        this._jitterFilter = 0.005; // km — filter GPS noise < 5 meters
        this.totalFuelUsed = 0;     // Liters — accumulated per GPS segment
        this.lastGPSUpdate = null;
        this.gpsHealthCheck = null;
        this.lastNotificationUpdate = 0;

        // ── Physics Engine ──
        this.fuelEngine = null;     // FuelEngine instance (created on start)
        this.fuelBreakdown = { cruise: 0, accel: 0, idle: 0, coldExtra: 0 };
        this.backgroundAudio = new BackgroundAudio();

        document.addEventListener('visibilitychange', async () => {
            if (document.visibilityState === 'visible' && this.isRunning) {
                try {
                    if ('wakeLock' in navigator) {
                        wakeLock = await navigator.wakeLock.request('screen');
                    }
                } catch(e) {}
                
                if (!this.watchId) {
                    this._startWatch();
                }
            }
        });
    }

    // Haversine formula — real distance between two GPS coordinates
    haversine(lat1, lon1, lat2, lon2) {
        const R = 6371; // Earth radius in km
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLon / 2) ** 2;
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    // Simplify coordinates logic to prevent huge localStorage size
    _simplifyCoords(coords) {
        if (coords.length < 2) return coords;
        const result = [coords[0]];
        for (let i = 1; i < coords.length; i++) {
            const prev = result[result.length - 1];
            const curr = coords[i];
            const dist = this.haversine(prev.lat, prev.lng, curr.lat, curr.lng);
            if (dist > 0.05) result.push(curr); // 50 metre
        }
        result.push(coords[coords.length - 1]);
        return result;
    }

    formatTime(seconds) {
        const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
        const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
        const s = Math.floor(seconds % 60).toString().padStart(2, '0');
        return `${h}:${m}:${s}`;
    }

    // ── Physics-based fuel calculation via FuelEngine ──
    // Replaces the old step-function multiplier with continuous physics model
    _initFuelEngine() {
        this.fuelEngine = createEngineFromStorage();
        this.fuelEngine.tripStart = Date.now();
        this.fuelBreakdown = { cruise: 0, accel: 0, idle: 0, coldExtra: 0 };
    }

    // Get fuel cost — uses physics-engine accumulated fuel
    _getCost() {
        const settings = Storage.get('settings');
        const price = settings?.fuelPrice || 43.5;          // ₺/L
        return +(this.totalFuelUsed * price).toFixed(2);
    }

    // Get vehicle info for display
    getVehicleInfo() {
        const vehicle = Storage.get('vehicle');
        const settings = Storage.get('settings');
        // vehicle.fuelType is the source of truth (set in Araç Profilim)
        const fuelType = vehicle?.fuelType || settings?.fuelType || 'Benzin';
        return {
            name: `${vehicle?.brand || '—'} ${vehicle?.model || '—'}`,
            plate: vehicle?.plate || '—',
            fuelType,
            consumption: settings?.consumption || 7.5,
            fuelPrice: settings?.fuelPrice || 43.5,
            year: vehicle?.year || '—'
        };
    }

    _setStatus(status, message) {
        this.status = status;
        if (this.onStatusChange) {
            this.onStatusChange(status, message);
        }
    }

    _updateNotification() {
        if ('serviceWorker' in navigator && 'Notification' in window && Notification.permission === 'granted') {
            navigator.serviceWorker.ready.then(registration => {
                const timeStr = this.formatTime(this.totalElapsed);
                const distStr = this.totalKm.toFixed(2) + ' km';
                const costStr = '₺' + this._getCost().toFixed(2);
                registration.showNotification('Sürüş Takibi Aktif — AutoMate Pro', {
                    body: `⏱️ Süre: ${timeStr} | 🛣️ Mesafe: ${distStr} | 💰 Maliyet: ${costStr}`,
                    icon: 'https://cdn-icons-png.flaticon.com/512/846/846338.png',
                    tag: 'automate-pro-trip-tracking',
                    sticky: true,
                    ongoing: true,
                    silent: true
                });
            }).catch(e => {});
        }
    }

    _emitUpdate() {
        if (this.onUpdate) {
            this.onUpdate({
                totalElapsed: this.totalElapsed,
                movingTime: this.movingTime,
                formattedTotalTime: this.formatTime(this.totalElapsed),
                formattedMovingTime: this.formatTime(this.movingTime),
                km: +this.totalKm.toFixed(2),
                speed: +this.currentSpeed.toFixed(1),
                maxSpeed: +this.maxSpeed.toFixed(1),
                cost: this._getCost(),
                fuelUsed: +this.totalFuelUsed.toFixed(3),
                avgConsumption: this.totalKm > 0.1 ? +((this.totalFuelUsed / this.totalKm) * 100).toFixed(1) : 0,
                status: this.status,
                gpsAccuracy: this.gpsAccuracy,
                positionCount: this.positionCount,
                isMoving: this.currentSpeed >= this._movingThreshold
            });
        }
        if (this.isRunning) {
            const now = Date.now();
            if (now - this.lastNotificationUpdate >= 5000) {
                this.lastNotificationUpdate = now;
                this._updateNotification();
            }
        }
    }

    _startTimer() {
        this.startTime = Date.now();
        localStorage.setItem('amp_trip_active', JSON.stringify({
            startTime: this.startTime,
            startCoord: null
        }));

        this.lastGPSUpdate = Date.now();
        this.gpsHealthCheck = setInterval(() => {
            if (!this.isRunning) return;
            const timeSinceLastUpdate = Date.now() - this.lastGPSUpdate;
            
            if (timeSinceLastUpdate > 15000) {
                const statusEl = document.getElementById('gpsText');
                if (statusEl) statusEl.textContent = 'GPS sinyali zayıf...';
                const dotEl = document.getElementById('gpsDot');
                if (dotEl) dotEl.className = 'gps-status-dot status-amber';
            }
        }, 10000);
    }

    _handlePosition(pos) {
        const { latitude, longitude, speed, accuracy } = pos.coords;
        const now = Date.now();

        this.positionCount++;
        this.gpsAccuracy = accuracy ? +accuracy.toFixed(0) : null;
        this.lastGPSUpdate = now;

        // First GPS fix received — update status
        if (this.status === GPS_STATUS.WAITING) {
            this._setStatus(GPS_STATUS.TRACKING, 'GPS bağlantısı sağlandı');
        }

        const prevCoord = this.coords[this.coords.length - 1];

        if (prevCoord) {
            const timeDiff = (now - prevCoord.time) / 1000; // saniye
            const dist = this.haversine(prevCoord.lat, prevCoord.lng, latitude, longitude);

            // Hız hesabı: GPS speed varsa kullan, yoksa mesafe/süre
            // AMA: timeDiff çok büyükse (>30sn) hız 0 kabul et
            // Bu arka plandan dönüşte hız fırlamasını önler
            let calculatedSpeed = 0;
            if (timeDiff > 0 && timeDiff <= 30) {
                calculatedSpeed = (dist / timeDiff) * 3600; // km/h
            }

            const gpsSpeed = speed != null ? speed * 3.6 : null;

            // GPS speed güvenilirse kullan, değilse hesaplananı
            // İkisi de mantıklı değilse 0
            let finalSpeed = 0;
            if (gpsSpeed !== null && gpsSpeed >= 0 && gpsSpeed < 300) {
                finalSpeed = gpsSpeed;
            } else if (calculatedSpeed >= 0 && calculatedSpeed < 300) {
                finalSpeed = calculatedSpeed;
            }

            // Zero out speed if stationary
            if (finalSpeed < this._movingThreshold) {
                finalSpeed = 0;
            }

            this.currentSpeed = finalSpeed;

            // Mesafeyi sadece timeDiff makul ve hareket varsa ekle
            if (timeDiff <= 30 && dist > 0.005) { // 5 metre minimum
                this.totalKm += dist;

                // ── Physics-based segment fuel calculation ──
                if (this.fuelEngine) {
                    const tripElapsed = this.startTime ? (now - this.startTime) / 1000 : 0;
                    const seg = this.fuelEngine.calcSegment(
                        dist, finalSpeed,
                        prevCoord.speed || 0,
                        timeDiff, tripElapsed
                    );
                    this.totalFuelUsed += seg.total;
                    this.fuelBreakdown.cruise   += seg.cruise;
                    this.fuelBreakdown.accel    += seg.accel;
                    this.fuelBreakdown.coldExtra += seg.coldExtra;
                }

                if (this.lastMoveTime) {
                    const moveTimeDelta = (now - this.lastMoveTime) / 1000;
                    if (moveTimeDelta <= 30) {
                        this.movingTime += moveTimeDelta;
                    }
                }
                this.lastMoveTime = now;
            } else {
                // ── Idle fuel consumption ──
                if (this.currentSpeed < this._movingThreshold && this.fuelEngine && timeDiff <= 30) {
                    const idleFuel = this.fuelEngine.idleFuel(timeDiff);
                    this.totalFuelUsed += idleFuel;
                    this.fuelBreakdown.idle += idleFuel;
                }
                if (this.currentSpeed < this._movingThreshold) {
                    this.lastMoveTime = null;
                }
            }
        } else {
            this.currentSpeed = 0;
            this.lastMoveTime = null;
        }

        if (this.currentSpeed > this.maxSpeed) {
            this.maxSpeed = this.currentSpeed;
        }

        if (this.startTime) {
            this.totalElapsed = Math.floor((now - this.startTime) / 1000);
        }

        const newCoord = { lat: latitude, lng: longitude, time: now, accuracy, speed: this.currentSpeed };
        this.lastPosition = newCoord;
        this.coords.push(newCoord);
        this._emitUpdate();
    }

    _startWatch() {
        if (this.watchId !== null) {
            navigator.geolocation.clearWatch(this.watchId);
        }
        try {
            this.watchId = navigator.geolocation.watchPosition(
                (pos) => this._handlePosition(pos),
                (err) => {
                    switch (err.code) {
                        case 1: // PERMISSION_DENIED
                            this._setStatus(GPS_STATUS.NO_GPS, 'GPS izni reddedildi. Lütfen konum iznini açın.');
                            break;
                        case 2: // POSITION_UNAVAILABLE
                            this._setStatus(GPS_STATUS.ERROR, 'GPS sinyali alınamıyor. Açık alanda deneyin.');
                            break;
                        case 3: // TIMEOUT
                            this._setStatus(GPS_STATUS.ERROR, 'GPS zaman aşımı. Tekrar deniyor...');
                            break;
                        default:
                            this._setStatus(GPS_STATUS.ERROR, `GPS hatası: ${err.message}`);
                    }
                },
                {
                    enableHighAccuracy: true,
                    maximumAge: 1000,
                    timeout: 10000
                }
            );
        } catch (e) {
            this._setStatus(GPS_STATUS.ERROR, `GPS başlatılamadı: ${e.message}`);
        }
    }

    async start(onUpdate, onStatusChange) {
        if (this.isRunning) return { success: false, reason: 'already_running' };

        await requestWakeLock();

        // Start background audio loops to prevent mobile browser freeze
        if (this.backgroundAudio) {
            this.backgroundAudio.start();
        }

        // Request notification permission and show initial status
        if ('Notification' in window) {
            if (Notification.permission === 'default') {
                await Notification.requestPermission();
            }
            this.lastNotificationUpdate = Date.now();
            this._updateNotification();
        }

        // Reset state
        this.isRunning = true;
        this.totalKm = 0;
        this.totalFuelUsed = 0;
        this.totalElapsed = 0;
        this.movingTime = 0;

        // Initialize physics engine for this trip
        this._initFuelEngine();
        this.currentSpeed = 0;
        this.maxSpeed = 0;
        this.coords = [];
        this.lastPosition = null;
        this.lastMoveTime = null;
        this.gpsAccuracy = null;
        this.positionCount = 0;
        this.onUpdate = onUpdate;
        this.onStatusChange = onStatusChange;

        // Check GPS availability
        if (!navigator.geolocation) {
            this._setStatus(GPS_STATUS.NO_GPS, 'Bu cihazda GPS bulunmuyor');
            this._startTimer();
            return { success: true, hasGPS: false };
        }

        // Start waiting for GPS
        this._setStatus(GPS_STATUS.WAITING, 'GPS sinyali aranıyor...');
        this._startTimer();
        this._startWatch();
        return { success: true, hasGPS: true };
    }

    async stop() {
        if (!this.isRunning) return null;

        await releaseWakeLock();

        // Stop background audio loops
        if (this.backgroundAudio) {
            this.backgroundAudio.stop();
        }

        // Close background persistent notification
        if ('serviceWorker' in navigator && 'Notification' in window && Notification.permission === 'granted') {
            navigator.serviceWorker.ready.then(registration => {
                registration.getNotifications({ tag: 'automate-pro-trip-tracking' }).then(notifications => {
                    notifications.forEach(n => n.close());
                });
            }).catch(e => {});
        }

        this.isRunning = false;
        this._setStatus(GPS_STATUS.IDLE);

        if (this.watchId !== null) {
            navigator.geolocation.clearWatch(this.watchId);
            this.watchId = null;
        }
        if (this.gpsHealthCheck) {
            clearInterval(this.gpsHealthCheck);
            this.gpsHealthCheck = null;
        }

        const totalSeconds = this.startTime ? Math.floor((Date.now() - this.startTime) / 1000) : 0;
        localStorage.removeItem('amp_trip_active');

        // Calculate averages from real data
        const avgSpeed = this.movingTime > 0
            ? +((this.totalKm / (this.movingTime / 3600))).toFixed(1)
            : 0;

        const avgConsumption = this.totalKm > 0.1
            ? +((this.totalFuelUsed / this.totalKm) * 100).toFixed(1)
            : 0;

        return {
            totalKm: +this.totalKm.toFixed(2),
            totalSeconds: totalSeconds,
            movingSeconds: Math.floor(this.movingTime),
            avgSpeed,
            maxSpeed: +this.maxSpeed.toFixed(1),
            cost: this._getCost(),
            fuelUsed: +this.totalFuelUsed.toFixed(3),
            avgConsumption,
            fuelBreakdown: { ...this.fuelBreakdown },
            engineParams: this.fuelEngine ? this.fuelEngine.getParams() : null,
            coords: this._simplifyCoords(this.coords),
            positionCount: this.positionCount,
            vehicleInfo: this.getVehicleInfo()
        };
    }
}

export default GPSTracker;
export { GPS_STATUS };
