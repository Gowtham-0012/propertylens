import math
import os
from typing import Any

import httpx


GEOCODING_URL = "https://maps.googleapis.com/maps/api/geocode/json"
ELEVATION_URL = "https://maps.googleapis.com/maps/api/elevation/json"
STREET_VIEW_METADATA_URL = "https://maps.googleapis.com/maps/api/streetview/metadata"
PLACES_NEARBY_URL = "https://places.googleapis.com/v1/places:searchNearby"


class MapsServiceError(Exception):
    def __init__(self, status_code: int, message: str):
        self.status_code = status_code
        self.message = message
        super().__init__(message)


class MapsService:
    def __init__(
        self,
        api_key: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self._api_key = (api_key or os.getenv("GOOGLE_MAPS_SERVER_API_KEY", "")).strip()
        self._transport = transport

    def _require_key(self) -> str:
        if not self._api_key:
            raise MapsServiceError(
                503,
                "Google Maps server API key is not configured. Set GOOGLE_MAPS_SERVER_API_KEY in the root .env file.",
            )
        return self._api_key

    async def _get_json(
        self,
        url: str,
        params: dict[str, Any],
        allow_zero_results: bool = False,
    ) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(8.0, connect=3.0),
                transport=self._transport,
            ) as client:
                response = await client.get(url, params=params)
        except httpx.TimeoutException as error:
            raise MapsServiceError(504, "Google Maps request timed out. Please try again.") from error
        except httpx.RequestError as error:
            raise MapsServiceError(502, "Google Maps could not be reached. Please try again.") from error

        return self._parse_response(response, allow_zero_results=allow_zero_results)

    async def _post_json(
        self,
        url: str,
        headers: dict[str, str],
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(8.0, connect=3.0),
                transport=self._transport,
            ) as client:
                response = await client.post(url, headers=headers, json=payload)
        except httpx.TimeoutException as error:
            raise MapsServiceError(504, "Google Maps request timed out. Please try again.") from error
        except httpx.RequestError as error:
            raise MapsServiceError(502, "Google Maps could not be reached. Please try again.") from error

        return self._parse_response(response)

    @staticmethod
    def _parse_response(
        response: httpx.Response,
        allow_zero_results: bool = False,
    ) -> dict[str, Any]:
        try:
            body = response.json()
        except ValueError as error:
            raise MapsServiceError(502, "Google Maps returned an unreadable response.") from error

        google_error = body.get("error")
        google_status = google_error.get("status") if isinstance(google_error, dict) else None
        if google_status == "RESOURCE_EXHAUSTED":
            raise MapsServiceError(429, "Google Maps quota or rate limit reached. Try again later.")
        if google_status in ("PERMISSION_DENIED", "UNAUTHENTICATED"):
            raise MapsServiceError(
                503,
                "Google Maps denied the request. Check API enablement, key restrictions, and billing configuration.",
            )
        if google_error and response.is_success:
            raise MapsServiceError(502, "Google Maps returned an error. Please try again later.")

        if not response.is_success:
            if response.status_code in (401, 403):
                raise MapsServiceError(
                    503,
                    "Google Maps denied the request. Check API enablement, key restrictions, and billing configuration.",
                )
            if response.status_code == 429:
                raise MapsServiceError(429, "Google Maps quota or rate limit reached. Try again later.")
            raise MapsServiceError(502, "Google Maps returned an error. Please try again later.")

        status = body.get("status")
        if status in (None, "OK"):
            return body
        if status == "ZERO_RESULTS" and allow_zero_results:
            return body
        if status == "ZERO_RESULTS":
            raise MapsServiceError(404, "Google Maps could not find a matching result.")
        if status in ("REQUEST_DENIED", "OVER_DAILY_LIMIT"):
            raise MapsServiceError(
                503,
                "Google Maps denied the request. Check API enablement, key restrictions, and billing configuration.",
            )
        if status == "OVER_QUERY_LIMIT":
            raise MapsServiceError(429, "Google Maps quota or rate limit reached. Try again later.")
        if status in ("INVALID_REQUEST", "NOT_FOUND"):
            raise MapsServiceError(422, "Google Maps could not process this location.")
        if status == "UNKNOWN_ERROR":
            raise MapsServiceError(502, "Google Maps returned a temporary error. Please try again.")

        raise MapsServiceError(502, "Google Maps returned an error. Please try again later.")

    async def geocode(self, address: str, country_code: str | None = None) -> dict[str, Any]:
        params: dict[str, str] = {"address": address, "key": self._require_key()}
        if country_code:
            params["components"] = f"country:{country_code}"
        payload = await self._get_json(GEOCODING_URL, params)
        results = payload.get("results", [])
        if not results:
            raise MapsServiceError(404, "Google Maps could not find a matching property address.")
        result = results[0]
        geometry = result.get("geometry", {}).get("location")
        if not geometry:
            raise MapsServiceError(502, "Google Maps returned an address without coordinates.")
        return self._location_response(result, geometry, source="geocoding")

    async def reverse_geocode(self, latitude: float, longitude: float) -> dict[str, Any]:
        payload = await self._get_json(
            GEOCODING_URL,
            {
                "latlng": f"{latitude},{longitude}",
                "key": self._require_key(),
            },
        )
        results = payload.get("results", [])
        if not results:
            raise MapsServiceError(404, "Google Maps could not identify an address at this marker.")
        result = results[0]
        return self._location_response(
            result,
            {"lat": latitude, "lng": longitude},
            source="reverse-geocoding",
        )

    async def elevation(self, latitude: float, longitude: float) -> dict[str, Any]:
        payload = await self._get_json(
            ELEVATION_URL,
            {
                "locations": f"{latitude},{longitude}",
                "key": self._require_key(),
            },
        )
        results = payload.get("results", [])
        if not results:
            raise MapsServiceError(404, "Elevation data is unavailable for this location.")
        elevation = results[0].get("elevation")
        if not isinstance(elevation, (int, float)):
            raise MapsServiceError(502, "Google Maps returned invalid elevation data.")
        return {
            "elevation_meters": float(elevation),
            "resolution_meters": results[0].get("resolution"),
        }

    async def nearby_places(
        self,
        latitude: float,
        longitude: float,
        radius_meters: float,
        categories: list[str],
        max_results: int,
    ) -> dict[str, Any]:
        api_key = self._require_key()
        place_types = sorted({place_type for category in categories for place_type in PLACE_TYPES[category]})
        payload = await self._post_json(
            PLACES_NEARBY_URL,
            {
                "X-Goog-Api-Key": api_key,
                "X-Goog-FieldMask": (
                    "places.id,places.displayName,places.primaryType,"
                    "places.primaryTypeDisplayName,places.formattedAddress,places.location"
                ),
            },
            {
                "includedTypes": place_types,
                "maxResultCount": max_results,
                "locationRestriction": {
                    "circle": {
                        "center": {"latitude": latitude, "longitude": longitude},
                        "radius": radius_meters,
                    }
                },
            },
        )
        places = []
        for place in payload.get("places", []):
            coordinates = place.get("location") or {}
            place_lat = coordinates.get("latitude")
            place_lng = coordinates.get("longitude")
            display_name = place.get("displayName") or {}
            primary_type = place.get("primaryType", "")
            category = TYPE_CATEGORY.get(primary_type)
            if not category or not isinstance(place_lat, (int, float)) or not isinstance(place_lng, (int, float)):
                continue
            places.append(
                {
                    "place_id": place.get("id"),
                    "name": display_name.get("text", "Unnamed place"),
                    "category": category,
                    "category_label": (place.get("primaryTypeDisplayName") or {}).get("text", category.replace("_", " ").title()),
                    "latitude": float(place_lat),
                    "longitude": float(place_lng),
                    "formatted_address": place.get("formattedAddress"),
                    "distance_meters": round(
                        _distance_meters(latitude, longitude, float(place_lat), float(place_lng))
                    ),
                }
            )
        return {"places": places}

    async def street_view(self, latitude: float, longitude: float) -> dict[str, Any]:
        payload = await self._get_json(
            STREET_VIEW_METADATA_URL,
            {
                "location": f"{latitude},{longitude}",
                "key": self._require_key(),
            },
            allow_zero_results=True,
        )
        status = payload.get("status")
        if status == "ZERO_RESULTS":
            return {
                "available": False,
                "pano_id": None,
                "imagery_date": None,
                "latitude": None,
                "longitude": None,
                "copyright": None,
            }
        if status != "OK":
            raise MapsServiceError(502, "Google Maps could not check Street View availability.")
        location = payload.get("location") or {}
        return {
            "available": True,
            "pano_id": payload.get("pano_id"),
            "imagery_date": payload.get("date"),
            "latitude": location.get("lat"),
            "longitude": location.get("lng"),
            "copyright": payload.get("copyright"),
        }

    @staticmethod
    def static_map_reference(latitude: float, longitude: float) -> dict[str, Any]:
        return {
            "provider": "Google Maps Static API",
            "endpoint": "https://maps.googleapis.com/maps/api/staticmap",
            "parameters": {
                "center": f"{latitude},{longitude}",
                "zoom": "17",
                "size": "640x360",
                "scale": "2",
                "maptype": "roadmap",
                "markers": f"color:red|{latitude},{longitude}",
            },
            "api_key_environment_variable": "GOOGLE_MAPS_SERVER_API_KEY",
            "attribution_required": True,
            "storage_note": "Do not persist map content; use only as permitted by Google Maps Platform terms.",
        }

    @staticmethod
    def _location_response(
        result: dict[str, Any],
        coordinates: dict[str, float],
        source: str,
    ) -> dict[str, Any]:
        components = result.get("address_components", [])
        return {
            "formatted_address": result.get("formatted_address"),
            "latitude": coordinates.get("lat"),
            "longitude": coordinates.get("lng"),
            "city": _address_component(components, ("locality", "postal_town", "sublocality_level_1")),
            "state": _address_component(components, ("administrative_area_level_1",)),
            "postal_code": _address_component(components, ("postal_code",)),
            "country": _address_component(components, ("country",)),
            "country_code": _address_component(components, ("country",), short=True),
            "place_id": result.get("place_id"),
            "partial_match": bool(result.get("partial_match", False)),
            "source": source,
        }


PLACE_TYPES = {
    "hospitals": ("hospital",),
    "schools": ("school",),
    "supermarkets": ("supermarket",),
    "pharmacies": ("pharmacy",),
    "public_transport": ("transit_station", "bus_station", "train_station", "subway_station", "light_rail_station"),
    "parks": ("park",),
}
TYPE_CATEGORY = {
    place_type: category
    for category, place_types in PLACE_TYPES.items()
    for place_type in place_types
}


def _address_component(
    components: list[dict[str, Any]],
    types: tuple[str, ...],
    short: bool = False,
) -> str | None:
    for component in components:
        if any(component_type in component.get("types", []) for component_type in types):
            value = component.get("short_name" if short else "long_name")
            if value:
                return value
    return None


def _distance_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_radius_meters = 6_371_000
    lat1_rad, lat2_rad = math.radians(lat1), math.radians(lat2)
    delta_lat = math.radians(lat2 - lat1)
    delta_lng = math.radians(lng2 - lng1)
    haversine = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1_rad) * math.cos(lat2_rad) * math.sin(delta_lng / 2) ** 2
    )
    return earth_radius_meters * 2 * math.atan2(math.sqrt(haversine), math.sqrt(1 - haversine))


def get_maps_service() -> MapsService:
    return MapsService()
