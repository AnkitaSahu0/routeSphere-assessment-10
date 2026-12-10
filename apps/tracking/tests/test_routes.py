import pytest
from pydantic import ValidationError
from fastapi.testclient import TestClient
from apps.tracking.app.main import OptimizeRequest, Stop, app, optimize_route

def test_optimizer_orders_stops_and_reports_distance():
    request = OptimizeRequest(origin_lat=41.88, origin_lng=-87.63, capacity_kg=1000, stops=[
        Stop(id="near",lat=41.90,lng=-87.62,weight_kg=100),
        Stop(id="far",lat=42.10,lng=-87.70,weight_kg=150),
    ])
    result = optimize_route(request)
    assert result["stops"][0]["id"] == "near"
    assert result["distance_km"] > 0
    assert result["algorithm"] == "nearest-neighbor-haversine-v1"
    assert result["total_weight_kg"] == 250

def test_optimizer_rejects_capacity_overflow():
    request = OptimizeRequest(origin_lat=0,origin_lng=0,capacity_kg=25,stops=[
        Stop(id="heavy",lat=1,lng=1,weight_kg=30),
    ])
    with pytest.raises(ValueError, match="exceeds vehicle capacity"):
        optimize_route(request)

def test_invalid_coordinates_are_rejected():
    with pytest.raises(ValidationError):
        Stop(id="invalid",lat=91,lng=0)

def test_stop_rejects_inverted_delivery_window():
    with pytest.raises(ValidationError, match="window_end must be after window_start"):
        Stop(id="bad-window",lat=1,lng=1,window_start="2026-12-12T10:00:00",window_end="2026-12-12T09:00:00")

def test_route_endpoint_requires_service_auth(monkeypatch):
    monkeypatch.setenv("TRACKING_SHARED_SECRET", "assessment-test-key")
    client=TestClient(app)
    response=client.post("/v1/routes/optimize",json={"origin_lat":0,"origin_lng":0,"capacity_kg":25,"stops":[{"id":"a","lat":1,"lng":1,"weight_kg":2}]})
    assert response.status_code == 401
    response=client.post("/v1/routes/optimize",headers={"x-service-key":"assessment-test-key"},json={"origin_lat":0,"origin_lng":0,"capacity_kg":25,"stops":[{"id":"a","lat":1,"lng":1,"weight_kg":2}]})
    assert response.status_code == 200
    assert response.json()["algorithm"] == "nearest-neighbor-haversine-v1"
