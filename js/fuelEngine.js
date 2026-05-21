// fuelEngine.js — Ultra-Precise Physics-Based Fuel Consumption Engine
// ═══════════════════════════════════════════════════════════════════════
// Models: Aerodynamic drag (Cd·A·v²), Rolling resistance (Cr·m·g),
//         Acceleration kinetic energy, Cold start decay, Idle consumption,
//         Drivetrain losses, Load-dependent thermal efficiency,
//         Fuel-type energy density, Engine auxiliary power
// ═══════════════════════════════════════════════════════════════════════

import Storage from './storage.js';

// ── Physical Constants ──────────────────────────────────────────────
const RHO        = 1.225;   // Air density kg/m³ (sea level, 15°C)
const GRAVITY    = 9.81;    // m/s²
const DRIVETRAIN = 0.88;    // Transmission + final drive efficiency

// ── Fuel Properties Database ────────────────────────────────────────
// energy: MJ per liter (lower heating value)
// baseEff: peak thermal efficiency
// idleA/idleB: idle consumption = idleA + idleB * (engineCC/1000) [L/h]
const FUEL_DB = {
    Benzin: { energy: 34.2, baseEff: 0.30, idleA: 0.35, idleB: 0.40 },
    Dizel:  { energy: 38.6, baseEff: 0.36, idleA: 0.25, idleB: 0.30 },
    LPG:    { energy: 25.5, baseEff: 0.28, idleA: 0.40, idleB: 0.50 },
};

// ── Vehicle Aerodynamics Presets ────────────────────────────────────
const BODY_PRESETS = {
    sedan:     { Cd: 0.30, A: 2.15, Cr: 0.010 },
    hatchback: { Cd: 0.32, A: 2.10, Cr: 0.011 },
    suv:       { Cd: 0.36, A: 2.65, Cr: 0.013 },
    pickup:    { Cd: 0.42, A: 2.80, Cr: 0.014 },
    coupe:     { Cd: 0.28, A: 2.00, Cr: 0.010 },
    minivan:   { Cd: 0.35, A: 2.50, Cr: 0.012 },
    default:   { Cd: 0.32, A: 2.20, Cr: 0.011 },
};


// ═══════════════════════════════════════════════════════════════════════
//  FuelEngine — The Core Physics Calculator
// ═══════════════════════════════════════════════════════════════════════
class FuelEngine {

    /**
     * @param {Object} profile — Vehicle profile
     *   profile.engineCC        — Engine displacement in cc (e.g. 1600)
     *   profile.hp              — Horsepower
     *   profile.mass            — Vehicle mass in kg (optional, estimated if missing)
     *   profile.fuelType        — 'Benzin' | 'Dizel' | 'LPG'
     *   profile.ratedConsumption — Manufacturer's L/100km (used for calibration)
     *   profile.bodyType        — 'sedan' | 'suv' | 'hatchback' etc. (optional)
     */
    constructor(profile = {}) {
        // ── Vehicle parameters ─────────────────────────────────
        this.engineCC  = profile.engineCC  || 1600;
        this.hp        = profile.hp        || 110;
        this.mass      = profile.mass      || this._estimateMass(this.engineCC);
        this.fuelType  = profile.fuelType  || 'Benzin';
        this.ratedCons = profile.ratedConsumption || 7.5; // L/100km

        // Aerodynamics from body type preset
        const body = BODY_PRESETS[profile.bodyType] || BODY_PRESETS.default;
        this.Cd = body.Cd;
        this.A  = body.A;
        this.Cr = body.Cr;

        // Fuel properties
        this.fuel = FUEL_DB[this.fuelType] || FUEL_DB.Benzin;

        // Max engine power in Watts
        this.maxPowerW = this.hp * 745.7;

        // Auxiliary power (accessories, internal friction) — kW
        // Scales with engine size: alternator, water pump, oil pump, AC idle
        this.auxPowerW = 800 + 250 * (this.engineCC / 1000);

        // ── Calibration ────────────────────────────────────────
        // Calculate what the physics model predicts at 80 km/h
        // Then derive a calibration factor so our model matches the user's rated value
        this._calibrationFactor = this._computeCalibration();

        // ── Trip State ─────────────────────────────────────────
        this.tripStart     = null;
        this.prevSpeed     = 0;
        this.prevTimestamp  = null;
        this.accumIdle     = 0;   // accumulated idle fuel (L)
        this.accumCruise   = 0;   // accumulated cruise fuel (L)
        this.accumAccel    = 0;   // accumulated acceleration fuel (L)
        this.accumColdStart = 0;  // accumulated cold start extra fuel (L)
        this.accumTotal    = 0;   // total accumulated fuel (L)
        this.totalIdleSec  = 0;   // total idle time (seconds)
    }


    // ═══════════════════════════════════════════════════════════════
    //  CORE PHYSICS — Steady-State Consumption at Speed
    // ═══════════════════════════════════════════════════════════════

    /**
     * Calculates fuel consumption (L/100km) at a constant speed.
     * Uses full physics model: drag + rolling + aux + load-dependent efficiency
     */
    consumptionAtSpeed(speedKmh) {
        if (speedKmh <= 0) return 0;
        const raw = this._rawConsumption(speedKmh);
        return raw * this._calibrationFactor;
    }

    /**
     * Raw physics-based consumption (before calibration)
     */
    _rawConsumption(speedKmh) {
        const v = speedKmh / 3.6; // m/s

        // 1. Aerodynamic drag force: F = 0.5 · ρ · Cd · A · v²
        const F_drag = 0.5 * RHO * this.Cd * this.A * v * v;

        // 2. Rolling resistance: F = Cr · m · g
        //    Slight speed correction: Cr increases ~2% per 10 km/h above 80
        const Cr_eff = this.Cr * (1 + 0.002 * Math.max(0, speedKmh - 80));
        const F_roll = Cr_eff * this.mass * GRAVITY;

        // 3. Total road-load force
        const F_total = F_drag + F_roll;

        // 4. Power at wheels
        const P_wheels = F_total * v;

        // 5. Engine power (accounting for drivetrain losses)
        const P_engine = P_wheels / DRIVETRAIN;

        // 6. Total power demand (engine + auxiliaries)
        const P_total = P_engine + this.auxPowerW;

        // 7. Load-dependent thermal efficiency
        //    Engine is most efficient at ~60-80% load, less efficient at low/high load
        const loadFraction = Math.min(P_total / this.maxPowerW, 1.0);
        const efficiency = this._loadEfficiency(loadFraction);

        // 8. Fuel power needed
        const P_fuel = P_total / efficiency;

        // 9. Fuel flow (L/s) — P_fuel(W) / (energy_density(J/L))
        const fuelFlow = P_fuel / (this.fuel.energy * 1e6);

        // 10. Convert to L/100km: (L/s) / (m/s) * 100,000
        return (fuelFlow / v) * 100000;
    }


    /**
     * Load-dependent thermal efficiency
     * Peak efficiency at ~65% load, drops at very low load (pumping losses)
     * and at very high load (enrichment)
     */
    _loadEfficiency(loadFraction) {
        const base = this.fuel.baseEff;
        // Efficiency multiplier curve (peaks at ~0.65 load)
        // At 0% load → ~45% of base efficiency
        // At 65% load → 100% of base efficiency  
        // At 100% load → ~90% of base efficiency (enrichment)
        let mult;
        if (loadFraction <= 0.02) {
            mult = 0.45;
        } else if (loadFraction <= 0.65) {
            // Smooth ramp from 0.45 to 1.0
            const t = (loadFraction - 0.02) / 0.63;
            mult = 0.45 + 0.55 * (1 - Math.pow(1 - t, 2));
        } else {
            // Slight drop-off at very high load
            const t = (loadFraction - 0.65) / 0.35;
            mult = 1.0 - 0.10 * t;
        }
        return base * Math.max(mult, 0.35);
    }


    // ═══════════════════════════════════════════════════════════════
    //  CALIBRATION — Anchors model to user's real vehicle
    // ═══════════════════════════════════════════════════════════════

    _computeCalibration() {
        // Calculate what physics says at 80 km/h (optimal range)
        const physicsAt80 = this._rawConsumption(80);
        if (physicsAt80 <= 0) return 1.0;
        // The calibration factor scales the entire curve to match rated consumption
        return this.ratedCons / physicsAt80;
    }


    // ═══════════════════════════════════════════════════════════════
    //  IDLE CONSUMPTION
    // ═══════════════════════════════════════════════════════════════

    /**
     * Returns idle fuel consumption in liters for a given duration
     * @param {number} seconds — duration of idle
     */
    idleFuel(seconds) {
        const lph = this.fuel.idleA + this.fuel.idleB * (this.engineCC / 1000);
        return (lph * seconds) / 3600;
    }

    /** Idle consumption rate in L/h */
    get idleRateLph() {
        return this.fuel.idleA + this.fuel.idleB * (this.engineCC / 1000);
    }


    // ═══════════════════════════════════════════════════════════════
    //  COLD START PENALTY
    // ═══════════════════════════════════════════════════════════════

    /**
     * Returns a multiplier (>1.0) for cold start conditions.
     * Exponentially decays from +20% at t=0 to +0% at t≈5min
     */
    coldStartMultiplier(elapsedSeconds) {
        if (elapsedSeconds >= 300) return 1.0; // 5 min warmup complete
        const elapsedMin = elapsedSeconds / 60;
        // 20% extra at start, τ = 1.5 minutes
        return 1.0 + 0.20 * Math.exp(-elapsedMin / 1.5);
    }


    // ═══════════════════════════════════════════════════════════════
    //  ACCELERATION ENERGY
    // ═══════════════════════════════════════════════════════════════

    /**
     * Extra fuel needed to accelerate from v1 to v2 (km/h)
     * Based on kinetic energy change: 0.5 · m · (v2² - v1²)
     * Accounts for rotational inertia (+5%) and drivetrain/thermal losses
     */
    accelerationFuel(fromKmh, toKmh) {
        if (toKmh <= fromKmh) return 0;
        const v1 = fromKmh / 3.6;
        const v2 = toKmh / 3.6;

        // Kinetic energy change (with 5% rotational inertia factor)
        const dKE = 0.5 * this.mass * 1.05 * (v2 * v2 - v1 * v1);

        // Energy from fuel (accounting for drivetrain + thermal efficiency)
        // At acceleration, engine operates at higher load → better efficiency
        const loadFrac = Math.min(0.7, 0.4 + (toKmh / 200));
        const eff = this._loadEfficiency(loadFrac);
        const fuelEnergy = dKE / (DRIVETRAIN * eff);

        // Convert Joules to Liters
        return fuelEnergy / (this.fuel.energy * 1e6);
    }


    // ═══════════════════════════════════════════════════════════════
    //  SEGMENT CALCULATOR — Used by GPS tracker per GPS tick
    // ═══════════════════════════════════════════════════════════════

    /**
     * Calculate fuel for a single GPS segment
     * @param {number} distKm     — Distance of segment (km)
     * @param {number} speedKmh   — Current speed (km/h)
     * @param {number} prevSpeed  — Previous speed (km/h)
     * @param {number} dtSeconds  — Time delta (seconds)
     * @param {number} tripElapsed — Total elapsed trip time (seconds)
     * @returns {{ total, cruise, accel, idle, coldExtra }}
     */
    calcSegment(distKm, speedKmh, prevSpeed, dtSeconds, tripElapsed) {
        const result = { total: 0, cruise: 0, accel: 0, idle: 0, coldExtra: 0 };

        // ── Idle ──
        if (speedKmh < 2 && distKm < 0.002) {
            result.idle = this.idleFuel(dtSeconds);
            result.total = result.idle;
            return result;
        }

        // ── Cruise component ──
        const consumption = this.consumptionAtSpeed(speedKmh);
        result.cruise = distKm * (consumption / 100);

        // ── Acceleration component ──
        if (prevSpeed !== null && speedKmh > prevSpeed + 2) {
            result.accel = this.accelerationFuel(prevSpeed, speedKmh);
        }

        // ── Deceleration — engine fuel cut-off ──
        if (prevSpeed !== null && prevSpeed > speedKmh + 5 && speedKmh > 5) {
            // During engine braking, fuel injectors cut off → near zero consumption
            // Only ~20% of normal cruise fuel consumed (engine friction only)
            result.cruise *= 0.15;
        }

        // ── Cold start extra ──
        const coldMult = this.coldStartMultiplier(tripElapsed);
        if (coldMult > 1.001) {
            const baseFuel = result.cruise + result.accel;
            result.coldExtra = baseFuel * (coldMult - 1.0);
        }

        result.total = result.cruise + result.accel + result.idle + result.coldExtra;
        return result;
    }


    // ═══════════════════════════════════════════════════════════════
    //  TRIP ESTIMATOR — For the Trip Cost Calculator
    // ═══════════════════════════════════════════════════════════════

    /**
     * Estimate fuel for a planned trip
     * @param {number} distanceKm — Trip distance
     * @param {number} avgSpeedKmh — Average speed
     * @param {Object} opts — { cityPercent, coldStart, idleMinutes, passengers }
     */
    estimateTrip(distanceKm, avgSpeedKmh, opts = {}) {
        const cityPct      = opts.cityPercent ?? 0;   // 0-100
        const coldStart     = opts.coldStart ?? true;
        const idleMinutes   = opts.idleMinutes ?? 0;
        const passengers    = opts.passengers ?? 1;

        // Extra mass from passengers (avg 75kg each, minus driver already counted)
        const extraMass = Math.max(0, (passengers - 1)) * 75;
        const origMass = this.mass;
        this.mass += extraMass;
        this._calibrationFactor = this._computeCalibration();

        // Split trip into city and highway portions
        const cityDist = distanceKm * (cityPct / 100);
        const hwDist   = distanceKm - cityDist;

        // City driving: lower average speed with stop-and-go
        const citySpeed = Math.min(avgSpeedKmh, 35);
        const hwSpeed   = avgSpeedKmh;

        // Cruise fuel
        const cityFuel = cityDist > 0 ? cityDist * (this.consumptionAtSpeed(citySpeed) / 100) : 0;
        const hwFuel   = hwDist > 0   ? hwDist * (this.consumptionAtSpeed(hwSpeed) / 100) : 0;
        let cruiseFuel = cityFuel + hwFuel;

        // City stop-and-go acceleration overhead (~15% extra in city)
        const cityAccelExtra = cityFuel * 0.15 * (cityPct / 100);

        // Cold start
        let coldFuel = 0;
        if (coldStart) {
            // ~0.05L extra for cold start warm-up (first 5 minutes)
            coldFuel = 0.03 + 0.02 * (this.engineCC / 1000);
        }

        // Idle fuel
        const idleFuel = this.idleFuel(idleMinutes * 60);

        // Total
        const totalFuel = cruiseFuel + cityAccelExtra + coldFuel + idleFuel;

        // Restore mass
        this.mass = origMass;
        this._calibrationFactor = this._computeCalibration();

        return {
            totalLiters:      +totalFuel.toFixed(4),
            cruiseLiters:     +cruiseFuel.toFixed(4),
            accelExtra:       +cityAccelExtra.toFixed(4),
            coldStartLiters:  +coldFuel.toFixed(4),
            idleLiters:       +idleFuel.toFixed(4),
            consumptionL100:  distanceKm > 0 ? +((totalFuel / distanceKm) * 100).toFixed(2) : 0,
        };
    }


    /**
     * Generate consumption curve data for visualization
     * Returns array of { speed, consumption } from 10-180 km/h
     */
    getConsumptionCurve(step = 2) {
        const data = [];
        for (let s = 10; s <= 180; s += step) {
            data.push({ speed: s, consumption: +this.consumptionAtSpeed(s).toFixed(2) });
        }
        return data;
    }

    /**
     * Find optimal speed (lowest L/100km)
     */
    getOptimalSpeed() {
        let bestSpeed = 60, bestCons = Infinity;
        for (let s = 30; s <= 120; s += 1) {
            const c = this.consumptionAtSpeed(s);
            if (c < bestCons) { bestCons = c; bestSpeed = s; }
        }
        return { speed: bestSpeed, consumption: +bestCons.toFixed(2) };
    }


    // ═══════════════════════════════════════════════════════════════
    //  UTILITY
    // ═══════════════════════════════════════════════════════════════

    _estimateMass(cc) {
        if (!cc || cc <= 0) return 1300;
        // Polynomial fit: compact cars ~1050kg, large sedans ~1700kg
        return Math.round(850 + 0.32 * cc);
    }

    /** Get a snapshot of all engine parameters (for UI display) */
    getParams() {
        const opt = this.getOptimalSpeed();
        return {
            mass:       this.mass,
            engineCC:   this.engineCC,
            hp:         this.hp,
            fuelType:   this.fuelType,
            Cd:         this.Cd,
            A:          this.A,
            Cr:         this.Cr,
            ratedCons:  this.ratedCons,
            calibration: +this._calibrationFactor.toFixed(3),
            idleLph:    +this.idleRateLph.toFixed(2),
            optimalSpeed: opt.speed,
            optimalCons:  opt.consumption,
            fuelEnergy: this.fuel.energy,
            thermalEff: this.fuel.baseEff,
        };
    }
}


// ═══════════════════════════════════════════════════════════════════════
//  Factory — Creates a FuelEngine from current Storage state
// ═══════════════════════════════════════════════════════════════════════
export function createEngineFromStorage() {
    const vehicle  = Storage.get('vehicle') || {};
    const settings = Storage.get('settings') || {};
    return new FuelEngine({
        engineCC:         vehicle.engine || 1600,
        hp:               vehicle.hp || 110,
        mass:             vehicle.weight || 0, // 0 = auto-estimate
        fuelType:         vehicle.fuelType || settings.fuelType || 'Benzin',
        ratedConsumption: settings.consumption || 7.5,
        bodyType:         vehicle.bodyType || 'default',
    });
}

export default FuelEngine;
