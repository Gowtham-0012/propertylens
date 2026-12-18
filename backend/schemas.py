from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class MapsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CoordinatesRequest(MapsRequest):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class GeocodeRequest(MapsRequest):
    address: str = Field(min_length=5, max_length=400)
    country_code: str | None = Field(default=None, pattern=r"^[A-Za-z]{2}$")

    @field_validator("address")
    @classmethod
    def normalize_address(cls, value: str) -> str:
        normalized = " ".join(value.split())
        if len(normalized) < 5:
            raise ValueError("Enter a complete property address.")
        if any(ord(character) < 32 for character in normalized):
            raise ValueError("Address contains unsupported control characters.")
        return normalized


class NearbyRequest(CoordinatesRequest):
    radius_meters: float = Field(default=1500, ge=100, le=5000)
    categories: list[
        Literal["hospitals", "schools", "supermarkets", "pharmacies", "public_transport", "parks"]
    ] = Field(
        default=[
            "hospitals",
            "schools",
            "supermarkets",
            "pharmacies",
            "public_transport",
            "parks",
        ],
        min_length=1,
        max_length=6,
    )
    max_results: int = Field(default=20, ge=1, le=20)


class LocationResponse(BaseModel):
    formatted_address: str | None
    latitude: float
    longitude: float
    city: str | None
    state: str | None
    postal_code: str | None
    country: str | None
    country_code: str | None
    place_id: str | None
    partial_match: bool = False
    source: str


class ElevationResponse(BaseModel):
    elevation_meters: float
    resolution_meters: float | None = None


class NearbyPlace(BaseModel):
    place_id: str | None
    name: str
    category: str
    category_label: str
    latitude: float
    longitude: float
    formatted_address: str | None
    distance_meters: int


class NearbyResponse(BaseModel):
    places: list[NearbyPlace]


class StreetViewResponse(BaseModel):
    available: bool
    pano_id: str | None = None
    imagery_date: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    copyright: str | None = None


class StaticMapReferenceResponse(BaseModel):
    provider: str
    endpoint: str
    parameters: dict[str, str]
    api_key_environment_variable: str
    attribution_required: bool
    storage_note: str
