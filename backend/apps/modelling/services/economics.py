"""Per-hectare economics of restoration options: NPV, IRR, cost per tCO2e,
the marginal abatement cost curve and Monte Carlo value-at-risk."""
from __future__ import annotations

import numpy as np

HORIZON = 20


def _annuity(n: int, r: float) -> float:
    return sum(1 / (1 + r) ** (t + 1) for t in range(n))


def _irr(cashflows: list[float]) -> float | None:
    f = lambda x: sum(v / (1 + x) ** t for t, v in enumerate(cashflows))  # noqa: E731
    lo, hi = -0.99, 2.0
    if f(lo) * f(hi) > 0:
        return None
    for _ in range(80):
        mid = (lo + hi) / 2
        if f(lo) * f(mid) <= 0:
            hi = mid
        else:
            lo = mid
    return (lo + hi) / 2 * 100


def option_economics(opt, carbon_price: float, water_value: float, discount_pct: float,
                     price_mul: float = 1.0, cost_mul: float = 1.0, water_capture: float = 0.1) -> dict:
    r = discount_pct / 100
    af = _annuity(HORIZON, r)
    yrs = min(opt.opex_years, HORIZON)
    pv_cost = (opt.capex_per_ha + opt.opex_per_ha_yr * _annuity(yrs, r)
               + opt.opex_per_ha_yr * 0.2 * (af - _annuity(yrs, r))) * cost_mul
    benefit = opt.tco2_per_ha_yr * carbon_price * price_mul + opt.water_m3_per_ha_yr * water_value * water_capture
    npv = benefit * af - pv_cost
    cf = [-opt.capex_per_ha * cost_mul] + [
        benefit - (opt.opex_per_ha_yr if t < yrs else opt.opex_per_ha_yr * 0.2) * cost_mul for t in range(HORIZON)
    ]
    irr = _irr(cf)
    return {
        "code": opt.code, "name": opt.name, "pv_cost": round(pv_cost), "npv": round(npv),
        "irr_pct": None if irr is None else round(irr, 1),
        "cost_per_tco2e": round(pv_cost / (opt.tco2_per_ha_yr * af)) if opt.tco2_per_ha_yr else None,
        "potential_tco2e_yr": round(opt.tco2_per_ha_yr * opt.suitable_ha),
        "jobs_per_100ha": opt.jobs_per_100ha,
    }


def value_at_risk(opt, carbon_price, water_value, discount_pct, n=2000, seed=None):
    """NPV distribution: carbon price lognormal (±35%), costs triangular (−15% to +40%)."""
    rng = np.random.default_rng(seed)
    pm = np.exp(-0.06 + 0.35 * rng.standard_normal(n))
    cm = rng.triangular(0.85, 1.0, 1.4, n)
    npv = np.array([option_economics(opt, carbon_price, water_value, discount_pct, p, c)["npv"] for p, c in zip(pm, cm)])
    hist, edges = np.histogram(npv, bins=20)
    return {
        "p_npv_positive_pct": round(float((npv > 0).mean() * 100), 1),
        "npv_p5": round(float(np.percentile(npv, 5))),
        "npv_p50": round(float(np.percentile(npv, 50))),
        "npv_p95": round(float(np.percentile(npv, 95))),
        "histogram": {"counts": hist.tolist(), "edges": edges.tolist()},
    }
