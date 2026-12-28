"""여행일별 장소 예보와 알림의 공통 응답."""

from datetime import date as Date
from typing import Literal

from pydantic import BaseModel

type WeatherIcon = Literal[
    "sun", "cloud", "partly_cloudy", "rain", "snow", "sleet", "fog", "unknown"
]


class Period(BaseModel):
    label: str
    icon: WeatherIcon
    precipitation_probability: float | None
    temperature_c: float | None


class PlaceWeather(BaseModel):
    name: str
    times: list[str]
    morning: Period | None = None
    afternoon: Period | None = None
    daily: Period | None = None


class PlaceWeatherBrief(BaseModel):
    date: Date
    places: list[PlaceWeather]
