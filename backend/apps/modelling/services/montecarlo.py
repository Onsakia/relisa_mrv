"""Monte Carlo uncertainty engine (IPCC Approach 2).

Every input is a probability distribution. The engine draws all inputs together
(simple random or Latin Hypercube), evaluates the accounting model for each draw
and reports percentiles, the uncertainty half-width, a conservative deduction and
a variance-based sensitivity ranking.

Sensitivity uses squared Spearman rank correlations normalised to 100%. This is a
fast first-order approximation; switch to SALib Sobol indices for formal reports.
"""
from __future__ import annotations

from dataclasses import dataclass
from time import perf_counter

import numpy as np
from scipy import stats

C_TO_CO2 = 44 / 12


@dataclass
class Param:
    key: str
    label: str
    module: str
    dist: str  # N, LN, T, U
    a: float
    b: float
    c: float | None = None


def ppf(p: Param, u: np.ndarray) -> np.ndarray:
    """Inverse CDF for each supported distribution."""
    if p.dist == "N":  # a = mean, b = sd
        return stats.norm.ppf(u, loc=p.a, scale=p.b)
    if p.dist == "LN":  # a = arithmetic mean, b = log-sd
        mu = np.log(p.a) - p.b ** 2 / 2
        return np.exp(mu + p.b * stats.norm.ppf(u))
    if p.dist == "T":  # a = min, b = mode, c = max
        width = p.c - p.a
        return stats.triang.ppf(u, c=(p.b - p.a) / width if width else 0.5, loc=p.a, scale=width or 1e-9)
    if p.dist == "U":  # a = min, b = max
        return p.a + (p.b - p.a) * u
    raise ValueError(f"Unknown distribution {p.dist}")


def central(p: Param) -> float:
    return p.b if p.dist == "T" else (p.a + p.b) / 2 if p.dist == "U" else p.a


def restoration_net(x: dict[str, np.ndarray]) -> np.ndarray:
    """Net removals, tCO2e/yr, for thicket, grassland/savanna and wetland strata.

    biomass gain × CF × (1 + root:shoot) + SOC gain × BD error, converted to CO2,
    plus net biochar, minus leakage and fire/drought reversals.
    """
    g = lambda k, d=0.0: x.get(k, d)  # noqa: E731
    thk = g("A_thk") * (g("g_thk") * g("CF", 0.47) * (1 + g("RS", 0.3)) + g("s_thk") * g("BD", 1.0))
    grs = g("A_grs") * (g("g_grs") * g("CF", 0.47) * (1 + g("RS", 0.3)) + g("s_grs") * g("BD", 1.0))
    wet = g("A_wet") * g("s_wet") * g("BD", 1.0)
    return ((thk + grs + wet) * C_TO_CO2 + g("BC")) * (1 - g("LK") - g("FR"))


MODELS = {"restoration_net": restoration_net}


def run(params: list[Param], n: int = 10_000, method: str = "LHS", seed: int | None = None,
        ci: int = 90, threshold_pct: float = 15.0, model: str = "restoration_net") -> dict:
    t0 = perf_counter()
    rng = np.random.default_rng(seed)
    X = {}
    for p in params:
        if method == "LHS":
            u = (rng.permutation(n) + rng.random(n)) / n
        else:
            u = rng.random(n)
        X[p.key] = ppf(p, np.clip(u, 1e-12, 1 - 1e-12))
    out = MODELS[model](X)
    q = lambda v: float(np.percentile(out, v))  # noqa: E731
    mean = float(out.mean())
    p = {k: q(v) for k, v in {"p2_5": 2.5, "p5": 5, "p25": 25, "p50": 50, "p75": 75, "p95": 95, "p97_5": 97.5}.items()}
    hw90 = (p["p95"] - p["p5"]) / 2 / mean * 100 if mean else None
    hw95 = (p["p97_5"] - p["p2_5"]) / 2 / mean * 100 if mean else None
    u = hw95 if ci == 95 else hw90
    deduction = max(0.0, (u or 0) - threshold_pct)
    rho = {k: float(stats.spearmanr(v, out).statistic) for k, v in X.items()}
    total = sum(r * r for r in rho.values()) or 1
    sens = sorted(
        [{"key": pr.key, "label": pr.label, "module": pr.module, "rho": round(rho[pr.key], 3),
          "share_pct": round(rho[pr.key] ** 2 / total * 100, 1)} for pr in params],
        key=lambda r: -r["share_pct"],
    )
    hist, edges = np.histogram(out, bins=30)
    deterministic = float(MODELS[model]({pr.key: np.array([central(pr)]) for pr in params})[0])
    return {
        "n": n, "method": method, "ci": ci, "seconds": round(perf_counter() - t0, 3),
        "mean": mean, "sd": float(out.std(ddof=1)), **p,
        "halfwidth90_pct": hw90, "halfwidth95_pct": hw95,
        "uncertainty_pct": u, "threshold_pct": threshold_pct, "deduction_pct": deduction,
        "conservative": mean * (1 - deduction / 100), "deterministic": deterministic,
        "sensitivity": sens,
        "histogram": {"counts": hist.tolist(), "edges": edges.tolist()},
    }


def sample_size(cv_pct: float, error_pct: float = 10, z: float = 1.645) -> int:
    """Plots needed for ±error_pct at the confidence given by z (1.645 = 90%)."""
    return int(np.ceil((z * cv_pct / error_pct) ** 2)) if cv_pct else 0
