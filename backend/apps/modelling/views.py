from django.db.models import Avg, StdDev, Count
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.common.viewsets import module_api
from apps.governance.models import SystemConfig
from apps.interventions.models import BiocharBatch, RestorationOption
from apps.sites.models import Plot

from . import serializers as s
from .models import BufferEvent, GHGCategory, MCParameter, ModelRun, Snapshot
from .services import economics, montecarlo, rothc


class SnapshotViewSet(viewsets.ModelViewSet):
    module = "modelling"
    queryset = Snapshot.objects.all()
    serializer_class = s.SnapshotSerializer

    @action(detail=True, methods=["post"])
    def lock(self, request, pk=None):
        snap = self.get_object()
        snap.locked, snap.locked_at = True, timezone.now()
        snap.save()
        return Response(s.SnapshotSerializer(snap).data)


def _mc_params():
    params = [p.to_param() for p in MCParameter.objects.filter(active=True)]
    # keep the biochar input in step with the LCA ledger
    net = sum(BiocharBatch.objects.values_list("net_tco2e", flat=True)) or 1.0
    for p in params:
        if p.key == "BC":
            p.a, p.b = max(1.0, net), max(1.0, net) * 0.15
    return params


def run_montecarlo(n=None, method=None, user=None, snapshot=None):
    cfg = SystemConfig.get()
    n = int(n or cfg.mc_iterations)
    n = max(500, min(n, 100_000))
    method = method or cfg.mc_method
    run = ModelRun.objects.create(model=ModelRun.Model.MONTECARLO, snapshot=snapshot, status=ModelRun.Status.RUNNING,
                                  params={"n": n, "method": method}, run_by=user)
    try:
        res = montecarlo.run(_mc_params(), n=n, method=method, ci=cfg.ci_level, threshold_pct=cfg.uncertainty_threshold_pct)
        run.result, run.status = res, ModelRun.Status.COMPLETE
    except Exception as exc:  # report the failure on the run record
        run.status, run.message = ModelRun.Status.FAILED, str(exc)
    run.finished = timezone.now()
    run.save()
    return run


def run_rothc_scenarios(clay=25.0, soc=48.0):
    climate = rothc.Climate(
        temp_c=[22, 22, 21, 18, 15, 12, 12, 13, 16, 18, 19, 21],
        rain_mm=[95, 100, 95, 60, 35, 20, 25, 30, 50, 75, 85, 90],
        evap_mm=[170, 140, 130, 95, 75, 60, 65, 90, 120, 150, 160, 175],
    )
    site = rothc.Site(clay_pct=clay, soc_t_ha=soc, dpm_rpm=0.67)
    base = rothc.run(site, climate, 1.6, years=30)
    graze = rothc.run(site, climate, [1.6] + [2.4] * 30, years=30)
    bc = rothc.run(site, climate, [1.6] + [2.4] * 30, years=30, biochar_c_t_ha=8.0, biochar_fperm=0.8)
    return {
        "years": [2026 + y for y in base.years],
        "series": [
            {"name": "No action", "values": base.soc},
            {"name": "Rotational grazing", "values": graze.soc},
            {"name": "Grazing + biochar", "values": [a + b for a, b in zip(bc.soc, bc.biochar)]},
        ],
    }


class ModelRunViewSet(viewsets.ModelViewSet):
    module = "modelling"
    queryset = ModelRun.objects.select_related("snapshot", "run_by")
    filterset_fields = ["model", "status"]

    def get_serializer_class(self):
        return s.ModelRunDetailSerializer if self.action == "retrieve" else s.ModelRunSerializer

    @action(detail=False, methods=["post"])
    def start(self, request):
        model = request.data.get("model")
        snap = Snapshot.objects.filter(label=request.data.get("snapshot")).first() or Snapshot.objects.first()
        if model == ModelRun.Model.MONTECARLO:
            run = run_montecarlo(request.data.get("n"), request.data.get("method"), request.user, snap)
        elif model == ModelRun.Model.ROTHC:
            run = ModelRun.objects.create(model=model, snapshot=snap, run_by=request.user, status=ModelRun.Status.COMPLETE,
                                          result=run_rothc_scenarios(), finished=timezone.now())
        elif model == ModelRun.Model.BIOMASS:
            rows = list(Plot.objects.values("biome__name", "treatment").annotate(agb=Avg("agb_t_ha"), n=Count("id")))
            run = ModelRun.objects.create(model=model, snapshot=snap, run_by=request.user, status=ModelRun.Status.COMPLETE,
                                          result={"rows": rows}, finished=timezone.now())
        elif model in (ModelRun.Model.SWAT, ModelRun.Model.LDN):
            run = ModelRun.objects.create(
                model=model, snapshot=snap, run_by=request.user, status=ModelRun.Status.EXTERNAL,
                message="Export inputs from this snapshot, run SWAT+ / Trends.Earth on the model server, then upload outputs.")
        else:
            return Response({"detail": "Unknown model"}, status=400)
        return Response(s.ModelRunSerializer(run).data, status=201)


class MCParameterViewSet(viewsets.ModelViewSet):
    module = "modelling"
    queryset = MCParameter.objects.all()
    serializer_class = s.MCParameterSerializer
    pagination_class = None


class GHGCategoryViewSet(viewsets.ModelViewSet):
    module = "modelling"
    queryset = GHGCategory.objects.select_related("snapshot")
    serializer_class = s.GHGCategorySerializer
    filterset_fields = {"snapshot__label": ["exact"]}
    pagination_class = None


class BufferEventViewSet(viewsets.ModelViewSet):
    module = "modelling"
    queryset = BufferEvent.objects.all()
    serializer_class = s.BufferEventSerializer


@module_api("modelling", ["GET", "POST"])
def montecarlo_view(request):
    """GET: latest completed run (runs one if none). POST {n, method}: new run."""
    if request.method == "POST":
        run = run_montecarlo(request.data.get("n"), request.data.get("method"), request.user)
    else:
        run = ModelRun.objects.filter(model="montecarlo", status="Complete").first() or run_montecarlo(user=request.user)
    if run.status != ModelRun.Status.COMPLETE:
        return Response({"detail": run.message or "Run failed"}, status=500)
    params = s.MCParameterSerializer(MCParameter.objects.filter(active=True), many=True).data
    return Response({"run": s.ModelRunSerializer(run).data, "result": run.result, "parameters": params})


@module_api("modelling")
def sample_size_view(request):
    rows = (Plot.objects.filter(treatment="Restoring", tco2_ha__isnull=False)
            .values("biome__name").annotate(n=Count("id"), mean=Avg("tco2_ha"), sd=StdDev("tco2_ha")))
    out = []
    for r in rows:
        cv = (r["sd"] or 0) / r["mean"] * 100 if r["mean"] else 0
        need = montecarlo.sample_size(cv)
        out.append({"id": r["biome__name"], "stratum": r["biome__name"], "plots": r["n"], "mean": round(r["mean"] or 0),
                    "cv_pct": round(cv), "needed": need, "status": "OK" if r["n"] >= need else "More plots needed"})
    return Response(out)


RISK_PCT = {"Low": 2, "Medium": 5, "High": 9}


@module_api("modelling", ["GET", "POST"])
def buffer_view(request):
    """Risk-based buffer % and the 5-year ledger. POST {risk:{fire:'High',...}} to update ratings."""
    cfg = SystemConfig.get()
    if request.method == "POST":
        risk = {**cfg.buffer_risk, **{k: v for k, v in (request.data.get("risk") or {}).items() if v in RISK_PCT}}
        cfg.buffer_risk = risk
        cfg.save()
    pct = sum(RISK_PCT.get(v, 5) for v in cfg.buffer_risk.values())
    mc = ModelRun.objects.filter(model="montecarlo", status="Complete").first()
    base = (mc.result or {}).get("conservative", 0) if mc else 0
    events = {(e.year, e.kind): e.tco2e for e in BufferEvent.objects.all()}
    ledger, bal = [], 0.0
    for i, year in enumerate(range(2026, 2031)):
        iss = events.get((year, "Issuance"), round(base * (1 + 0.12 * i)))
        rev = events.get((year, "Reversal"), 0)
        con = round(iss * pct / 100)
        bal += con - rev
        ledger.append({"id": year, "year": year, "issuable": round(iss), "to_buffer": con, "reversals": round(rev),
                       "net_to_market": round(iss - con), "balance": round(bal)})
    return Response({"risk": cfg.buffer_risk, "risk_pct": RISK_PCT, "buffer_pct": pct, "ledger": ledger})


@module_api("modelling")
def economics_view(request):
    cfg = SystemConfig.get()
    price = float(request.query_params.get("price", cfg.carbon_price_zar))
    water = float(request.query_params.get("water", cfg.water_value_zar_m3))
    disc = float(request.query_params.get("discount", cfg.discount_rate_pct))
    opts = list(RestorationOption.objects.all())
    rows = [economics.option_economics(o, price, water, disc) for o in opts]
    code = request.query_params.get("option") or (opts[0].code if opts else None)
    var = None
    sel = next((o for o in opts if o.code == code), None)
    if sel:
        var = {"option": sel.code, **economics.value_at_risk(sel, price, water, disc, n=int(request.query_params.get("n", 2000)))}
    macc = sorted([r for r in rows if r["cost_per_tco2e"] is not None], key=lambda r: r["cost_per_tco2e"])
    return Response({"assumptions": {"price": price, "water": water, "discount": disc}, "options": rows, "macc": macc, "var": var})


@module_api("modelling")
def rothc_view(request):
    clay = float(request.query_params.get("clay", 25))
    soc = float(request.query_params.get("soc", 48))
    return Response(run_rothc_scenarios(clay, soc))
