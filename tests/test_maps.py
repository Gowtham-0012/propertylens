import unittest

import httpx

from backend.main import app
from backend.routes.maps import _request_times, get_maps_service
from backend.services.maps import (
    ELEVATION_URL,
    GEOCODING_URL,
    PLACES_NEARBY_URL,
    STREET_VIEW_METADATA_URL,
    MapsService,
    MapsServiceError,
)


ADDRESS_COMPONENTS = [
    {"long_name": "Austin", "short_name": "Austin", "types": ["locality", "political"]},
    {
        "long_name": "Texas",
        "short_name": "TX",
        "types": ["administrative_area_level_1", "political"],
    },
    {"long_name": "78701", "short_name": "78701", "types": ["postal_code"]},
    {"long_name": "United States", "short_name": "US", "types": ["country", "political"]},
]


def geocode_body():
    return {
        "status": "OK",
        "results": [
            {
                "formatted_address": "123 Main Street, Austin, TX 78701, USA",
                "place_id": "mock-place-id",
                "address_components": ADDRESS_COMPONENTS,
                "geometry": {"location": {"lat": 30.2672, "lng": -97.7431}},
            }
        ],
    }


class MapsServiceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.requests = []

        def handler(request: httpx.Request) -> httpx.Response:
            self.requests.append(request)
            if request.url.path.endswith("/geocode/json"):
                return httpx.Response(200, json=geocode_body())
            if request.url.path.endswith("/elevation/json"):
                return httpx.Response(
                    200,
                    json={"status": "OK", "results": [{"elevation": 149.4, "resolution": 4.77}]},
                )
            if request.url == httpx.URL(PLACES_NEARBY_URL):
                return httpx.Response(
                    200,
                    json={
                        "places": [
                            {
                                "id": "places/mock-school",
                                "displayName": {"text": "Mock School"},
                                "primaryType": "school",
                                "primaryTypeDisplayName": {"text": "School"},
                                "formattedAddress": "1 School Road",
                                "location": {"latitude": 30.2772, "longitude": -97.7431},
                            }
                        ]
                    },
                )
            if request.url.path.endswith("/streetview/metadata"):
                return httpx.Response(
                    200,
                    json={
                        "status": "OK",
                        "pano_id": "temporary-mock-pano",
                        "date": "2024-06",
                        "location": {"lat": 30.2673, "lng": -97.7432},
                        "copyright": "Mock attribution",
                    },
                )
            return httpx.Response(404, json={"error": "unexpected mock request"})

        self.service = MapsService(
            api_key="mock-server-key",
            transport=httpx.MockTransport(handler),
        )

    async def test_geocoding_normalizes_address_components_without_hardcoded_region(self):
        result = await self.service.geocode("123 Main Street, Austin, TX 78701, USA")

        self.assertEqual(result["formatted_address"], "123 Main Street, Austin, TX 78701, USA")
        self.assertEqual(result["city"], "Austin")
        self.assertEqual(result["state"], "Texas")
        self.assertEqual(result["postal_code"], "78701")
        self.assertEqual(result["country"], "United States")
        self.assertEqual(result["country_code"], "US")
        self.assertEqual(result["latitude"], 30.2672)
        self.assertEqual(self.requests[0].url.host, "maps.googleapis.com")
        self.assertEqual(self.requests[0].url.params["key"], "mock-server-key")

    async def test_elevation_uses_validated_single_coordinate_request(self):
        result = await self.service.elevation(30.2672, -97.7431)

        self.assertEqual(result["elevation_meters"], 149.4)
        self.assertEqual(self.requests[-1].url.path, httpx.URL(ELEVATION_URL).path)

    async def test_nearby_places_use_places_new_field_mask_and_compute_distance(self):
        result = await self.service.nearby_places(
            30.2672,
            -97.7431,
            1500,
            ["schools"],
            20,
        )

        self.assertEqual(len(result["places"]), 1)
        self.assertEqual(result["places"][0]["category"], "schools")
        self.assertAlmostEqual(result["places"][0]["distance_meters"], 1112, delta=3)
        request = self.requests[-1]
        self.assertEqual(request.method, "POST")
        self.assertEqual(request.url, httpx.URL(PLACES_NEARBY_URL))
        self.assertEqual(request.headers["X-Goog-Api-Key"], "mock-server-key")
        self.assertIn("places.location", request.headers["X-Goog-FieldMask"])

    async def test_street_view_metadata_and_unavailable_response(self):
        result = await self.service.street_view(30.2672, -97.7431)

        self.assertTrue(result["available"])
        self.assertEqual(result["imagery_date"], "2024-06")
        self.assertEqual(result["copyright"], "Mock attribution")
        self.assertEqual(self.requests[-1].url.path, httpx.URL(STREET_VIEW_METADATA_URL).path)

        def unavailable_handler(request):
            return httpx.Response(200, json={"status": "ZERO_RESULTS"})

        unavailable = MapsService("mock-key", httpx.MockTransport(unavailable_handler))
        self.assertFalse((await unavailable.street_view(0, 0))["available"])

    async def test_missing_key_and_invalid_key_have_safe_errors(self):
        missing_key_service = MapsService(api_key="")
        with self.assertRaises(MapsServiceError) as missing:
            await missing_key_service.geocode("123 Main Street, Austin, TX")
        self.assertEqual(missing.exception.status_code, 503)
        self.assertNotIn("mock-server-key", missing.exception.message)

        def denied_handler(request):
            return httpx.Response(200, json={"status": "REQUEST_DENIED", "error_message": "key details"})

        denied_service = MapsService("mock-server-key", httpx.MockTransport(denied_handler))
        with self.assertRaises(MapsServiceError) as denied:
            await denied_service.geocode("123 Main Street, Austin, TX")
        self.assertEqual(denied.exception.status_code, 503)
        self.assertNotIn("key details", denied.exception.message)

    async def test_no_results_quota_and_timeout_are_reported_without_provider_details(self):
        def no_results_handler(request):
            return httpx.Response(200, json={"status": "ZERO_RESULTS"})

        with self.assertRaises(MapsServiceError) as no_results:
            await MapsService("mock-key", httpx.MockTransport(no_results_handler)).geocode(
                "Unmatched address"
            )
        self.assertEqual(no_results.exception.status_code, 404)

        def quota_handler(request):
            return httpx.Response(
                429,
                json={"error": {"status": "RESOURCE_EXHAUSTED", "message": "provider quota detail"}},
            )

        with self.assertRaises(MapsServiceError) as quota:
            await MapsService("mock-key", httpx.MockTransport(quota_handler)).elevation(0, 0)
        self.assertEqual(quota.exception.status_code, 429)
        self.assertNotIn("provider quota detail", quota.exception.message)

        def timeout_handler(request):
            raise httpx.ReadTimeout("mock timeout")

        with self.assertRaises(MapsServiceError) as timed_out:
            await MapsService("mock-key", httpx.MockTransport(timeout_handler)).elevation(0, 0)
        self.assertEqual(timed_out.exception.status_code, 504)

    def test_static_map_reference_never_contains_an_api_key(self):
        result = self.service.static_map_reference(30.2672, -97.7431)

        self.assertEqual(result["provider"], "Google Maps Static API")
        self.assertTrue(result["attribution_required"])
        self.assertNotIn("mock-server-key", str(result))
        self.assertEqual(result["parameters"]["center"], "30.2672,-97.7431")


class MapsRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        )

    async def asyncTearDown(self):
        app.dependency_overrides.pop(get_maps_service, None)
        await self.client.aclose()

    async def test_location_route_validation_and_status(self):
        app.dependency_overrides[get_maps_service] = lambda: MapsService(api_key="")
        response = await self.client.post(
            "/api/maps/geocode",
            json={"address": "123 Main Street, Austin, TX"},
        )
        self.assertEqual(response.status_code, 503)
        self.assertIn("GOOGLE_MAPS_SERVER_API_KEY", response.json()["detail"])

        invalid_coordinates = await self.client.post(
            "/api/maps/elevation",
            json={"latitude": 91, "longitude": -97},
        )
        self.assertEqual(invalid_coordinates.status_code, 422)

        status_response = await self.client.get("/api/maps/status")
        self.assertEqual(status_response.status_code, 200)
        self.assertIn("live_api_verified", status_response.json())

    async def test_geocode_route_uses_mock_service_response(self):
        class FakeMapsService:
            async def geocode(self, address, country_code=None):
                return {
                    "formatted_address": "123 Main Street, Austin, TX 78701, USA",
                    "latitude": 30.2672,
                    "longitude": -97.7431,
                    "city": "Austin",
                    "state": "Texas",
                    "postal_code": "78701",
                    "country": "United States",
                    "country_code": "US",
                    "place_id": "mock-place-id",
                    "partial_match": False,
                    "source": "geocoding",
                }

        app.dependency_overrides[get_maps_service] = lambda: FakeMapsService()
        response = await self.client.post(
            "/api/maps/geocode",
            json={"address": "123 Main Street, Austin, TX 78701, USA"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["city"], "Austin")
        self.assertEqual(response.json()["latitude"], 30.2672)

    async def test_request_limit_is_enforced_without_upstream_calls(self):
        _request_times.clear()
        url = "/api/maps/static-map/reference?latitude=30&longitude=-97"
        responses = [await self.client.get(url) for _ in range(31)]
        self.assertEqual(responses[29].status_code, 200)
        self.assertEqual(responses[30].status_code, 429)
        self.assertEqual(responses[30].headers["retry-after"], "60")


if __name__ == "__main__":
    unittest.main()
