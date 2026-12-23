"""Parameter types shared by the tool signatures.

The TypeScript server states its constraints in zod; this states the same ones
in annotated types, so the two publish matching JSON Schema. Bounds are
deliberate: a bare ``int`` makes pydantic emit no maximum, and an unbounded
integer invites a model to pass 9999 rooms.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal, TypeAlias

from pydantic import BaseModel, ConfigDict, Field

from . import spec


def _literal(enum_name: str) -> Any:
    """A ``Literal`` built from a spec enum, so values cannot drift."""
    return Literal[tuple(spec.values(enum_name))]  # type: ignore[misc]


# ── Enums, all sourced from spec/tools.json ──────────────────────────────────
Cabin: TypeAlias = _literal("cabin")
Alliance: TypeAlias = _literal("alliance")
FlightSortBy: TypeAlias = _literal("flightSortBy")
HotelSortBy: TypeAlias = _literal("hotelSortBy")
PropertyType: TypeAlias = _literal("propertyType")
CarSortBy: TypeAlias = _literal("carSortBy")
SortOrder: TypeAlias = _literal("sortOrder")
CarClass: TypeAlias = _literal("carClass")
Transmission: TypeAlias = _literal("transmission")
PriceMode: TypeAlias = _literal("priceMode")
LookupKind: TypeAlias = _literal("lookupKind")
LocationType: TypeAlias = _literal("locationType")
Vertical: TypeAlias = _literal("vertical")
ReviewSort: TypeAlias = _literal("reviewSort")
TravelerType: TypeAlias = _literal("travelerType")
ReviewSource: TypeAlias = _literal("reviewSource")
MonitorStatus: TypeAlias = _literal("monitorStatus")
ReportChannel: TypeAlias = _literal("reportChannel")
ReportCadence: TypeAlias = _literal("reportCadence")
#: Checks a day a monitor may ask for. Ktemia runs the monitor job on four
#: six-hourly slots, which 1, 2 and 4 divide evenly; 3 would not.
ChecksPerDay: TypeAlias = Literal[1, 2, 4]
#: A monitor id, matched against its real shape rather than taken as any
#: string: it goes into the request path, so a model that passes a hotel name
#: should be refused here instead of reaching the API as a different URL.
MonitorId: TypeAlias = Annotated[str, Field(pattern=r"^mon_[A-Za-z0-9_-]{6,32}$")]
#: A calendar month of the stay, 1 = January, matching the TypeScript schema.
StayMonth: TypeAlias = Annotated[int, Field(ge=1, le=12)]

#: An identifier that may arrive unquoted. See ``result.id_string``.
IdLike: TypeAlias = str | int | float

#: ISO 3166-1 alpha-2, matching the TypeScript ``z.string().length(2)``.
Country: TypeAlias = Annotated[str, Field(min_length=2, max_length=2)]


class Passengers(BaseModel):
    """Flight passenger counts: the three kinds a flight search accepts.

    ``extra="forbid"`` so a misspelled count - or a retired one such as
    seniors - surfaces as a validation error rather than being silently
    dropped and searched for one adult.
    """

    model_config = ConfigDict(extra="forbid")

    adults: Annotated[int, Field(ge=0, le=9)] | None = None
    children: Annotated[int, Field(ge=0, le=9)] | None = None
    infantsOnLap: Annotated[int, Field(ge=0, le=9)] | None = None


class Bags(BaseModel):
    """Bags each flight traveller brings, priced into the fare when set.

    ``extra="forbid"`` for the same reason as :class:`Passengers`, and because
    the API itself rejects unknown keys with a 400.
    """

    model_config = ConfigDict(extra="forbid")

    checked: Annotated[int, Field(ge=0, le=2)] | None = None
    carryOn: Annotated[int, Field(ge=0, le=1)] | None = None


class Leg(BaseModel):
    """One leg of a multi-city flight itinerary."""

    model_config = ConfigDict(extra="forbid")

    origin: str
    destination: str
    date: str
