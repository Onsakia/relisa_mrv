"""Compact RothC-26.3 soil carbon model with an optional biochar pool.

Monthly time step, five pools (DPM, RPM, BIO, HUM, IOM) following Coleman &
Jenkinson's RothC-26.3 description. The biochar pool decays so that the
100-year remaining fraction equals Fperm (IPCC 2019 Refinement default by
pyrolysis temperature). Validate against the official RothC code before using
the output in a report.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

K = {"DPM": 10.0, "RPM": 0.3, "BIO": 0.66, "HUM": 0.02}  # per year


@dataclass
class Climate:
    temp_c: list[float]  # 12 monthly means
    rain_mm: list[float]
    evap_mm: list[float]  # open-pan evaporation


@dataclass
class Site:
    clay_pct: float
    depth_cm: float = 30
    dpm_rpm: float = 1.44  # 1.44 crops/improved grassland, 0.67 unimproved grassland/scrub, 0.25 woodland
    soc_t_ha: float = 50.0


@dataclass
class Result:
    years: list[int] = field(default_factory=list)
    soc: list[float] = field(default_factory=list)
    biochar: list[float] = field(default_factory=list)


def _rate_temp(t):
    return 0.0 if t < -5 else 47.91 / (1 + math.exp(106.06 / (t + 18.27)))


def _co2_fraction(clay):
    x = 1.67 * (1.85 + 1.60 * math.exp(-0.0786 * clay))
    return x / (x + 1)


def run(site: Site, climate: Climate, plant_c_t_ha_yr: list[float] | float, years: int = 30,
        covered: list[bool] | None = None, biochar_c_t_ha: float = 0.0, biochar_fperm: float = 0.8,
        spin_up_years: int = 500) -> Result:
    """Run the model; plant_c may be a constant or a per-year list (t C/ha/yr)."""
    iom = 0.049 * site.soc_t_ha ** 1.139
    pools = {"DPM": 0.0, "RPM": 0.0, "BIO": 0.0, "HUM": 0.0}
    covered = covered or [True] * 12
    max_tsmd = -(20 + 1.3 * site.clay_pct - 0.01 * site.clay_pct ** 2) * (site.depth_cm / 23)
    frac_co2 = _co2_fraction(site.clay_pct)
    k_bc = -math.log(biochar_fperm) / 100 if 0 < biochar_fperm < 1 else 0.0

    def step_year(c_in):
        acc = 0.0
        for m in range(12):
            et = climate.evap_mm[m] * 0.75
            acc = min(0.0, max(max_tsmd, acc + climate.rain_mm[m] - et))
            b = 1.0 if acc > 0.444 * max_tsmd else 0.2 + 0.8 * (max_tsmd - acc) / (max_tsmd - 0.444 * max_tsmd)
            a = _rate_temp(climate.temp_c[m])
            c = 0.6 if covered[m] else 1.0
            inp = c_in / 12
            pools["DPM"] += inp * site.dpm_rpm / (1 + site.dpm_rpm)
            pools["RPM"] += inp / (1 + site.dpm_rpm)
            decomposed = 0.0
            for p in ("DPM", "RPM", "BIO", "HUM"):
                loss = pools[p] * (1 - math.exp(-a * b * c * K[p] / 12))
                pools[p] -= loss
                decomposed += loss
            kept = decomposed * (1 - frac_co2)
            pools["BIO"] += kept * 0.46
            pools["HUM"] += kept * 0.54

    first = plant_c_t_ha_yr if isinstance(plant_c_t_ha_yr, (int, float)) else plant_c_t_ha_yr[0]
    for _ in range(spin_up_years):  # spin up to equilibrium at the starting input
        step_year(first)
    scale = (site.soc_t_ha - iom) / max(1e-9, sum(pools.values()))
    for p in pools:
        pools[p] *= scale

    res = Result()
    bc = biochar_c_t_ha
    for y in range(years + 1):
        res.years.append(y)
        res.soc.append(round(sum(pools.values()) + iom, 2))
        res.biochar.append(round(bc, 2))
        c_in = plant_c_t_ha_yr if isinstance(plant_c_t_ha_yr, (int, float)) else plant_c_t_ha_yr[min(y, len(plant_c_t_ha_yr) - 1)]
        step_year(c_in)
        bc *= math.exp(-k_bc)
    return res
