import asyncio
import os
import time
from collections import deque
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from backend.schemas import (
    CoordinatesRequest,
    ElevationResponse,
    GeocodeRequest,
    LocationResponse,
    NearbyRequest,
    NearbyResponse,
    StaticMapReferenceResponse,
    StreetViewResponse,
)
from backend.services.maps import MapsService, MapsServiceError, get_maps_service


router = APIRouter(prefix="/api/maps", tags=["maps"])
RATE_LIMIT_REQUESTS = 30
RATE_LIMIT_WINDOW_SECONDS = 60
_request_times: dict[str, deque[float]] = {}
_rate_limit_lock = asyncio.Lock()


async def enforce_maps_rate_limit(request: Request) -> None:
    client_address = request.client.host if request.client else "unknown"
    now = time.monotonic()
    async with _rate_limit_lock:
        recent_requests = _request_times.setdefault(client_address, deque())
        while recent_requests and now - recent_requests[0] >= RATE_LIMIT_WINDOW_SECONDS:
            recent_requests.popleft()
        if len(recent_requests) >= RATE_LIMIT_REQUESTS:
            raise HTTPException(
                status_code=429,
                detail="Location service request limit reached. Please wait before trying again.",
                headers={"Retry-After": str(RATE_LIMIT_WINDOW_SECONDS)},
            )
        recent_requests.append(now)
        if len(_request_times) > 2048:
            expired_addresses = [
                address
                for address, timestamps in _request_times.items()
                if not timestamps or now - timestamps[-1] >= RATE_LIMIT_WINDOW_SECONDS
            ]
            for address in expired_addresses:
                _request_times.pop(address, None)
            if len(_request_times) > 2048:
                _request_times.pop(next(iter(_request_times)))


MapsServiceDependency = Annotated[MapsService, Depends(get_maps_service)]


@router.get("/status")
async def maps_configuration_status():
    return {
        "server_key_configured": bool(os.getenv("GOOGLE_MAPS_SERVER_API_KEY", "").strip()),
        "browser_key_configured": bool(os.getenv("VITE_GOOGLE_MAPS_BROWSER_API_KEY", "").strip()),
        "map_id_configured": bool(os.getenv("VITE_GOOGLE_MAPS_MAP_ID", "").strip()),
        "live_api_verified": False,
    }


async def _call_maps_service(operation):
    try:
        return await operation
    except MapsServiceError as error:
        raise HTTPException(status_code=error.status_code, detail=error.message) from error


@router.post("/geocode", response_model=LocationResponse, dependencies=[Depends(enforce_maps_rate_limit)])
async def geocode_address(body: GeocodeRequest, maps: MapsServiceDependency):
    return await _call_maps_service(maps.geocode(body.address, body.country_code))


@router.post(
    "/reverse-geocode",
    response_model=LocationResponse,
    dependencies=[Depends(enforce_maps_rate_limit)],
)
async def reverse_geocode(body: CoordinatesRequest, maps: MapsServiceDependency):
    return await _call_maps_service(maps.reverse_geocode(body.latitude, body.longitude))


@router.post("/elevation", response_model=ElevationResponse, dependencies=[Depends(enforce_maps_rate_limit)])
async def get_elevation(body: CoordinatesRequest, maps: MapsServiceDependency):
    return await _call_maps_service(maps.elevation(body.latitude, body.longitude))


@router.post("/nearby", response_model=NearbyResponse, dependencies=[Depends(enforce_maps_rate_limit)])
async def get_nearby_places(body: NearbyRequest, maps: MapsServiceDependency):
    return await _call_maps_service(
        maps.nearby_places(
            body.latitude,
            body.longitude,
            body.radius_meters,
            body.categories,
            body.max_results,
        )
    )


@router.post(
    "/street-view",
    response_model=StreetViewResponse,
    dependencies=[Depends(enforce_maps_rate_limit)],
)
async def get_street_view(body: CoordinatesRequest, maps: MapsServiceDependency):
    return await _call_maps_service(maps.street_view(body.latitude, body.longitude))


@router.get(
    "/static-map/reference",
    response_model=StaticMapReferenceResponse,
    dependencies=[Depends(enforce_maps_rate_limit)],
)
async def get_static_map_reference(
    maps: MapsServiceDependency,
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
):
    return maps.static_map_reference(latitude, longitude)
