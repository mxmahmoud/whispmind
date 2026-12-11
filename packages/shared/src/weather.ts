// The weather widget's data, as the server hands it to the browser (from Open-Meteo: see apps/server/src/weather.ts).

/** A place found by its name, to show its weather. */
export interface WeatherPlace {
  name: string;
  latitude: number;
  longitude: number;
  /** Region and country, to tell places of the same name apart. */
  region: string;
}

/** The weather now and over the next days at one place. Codes are WMO weather codes; temperatures in °C, wind in km/h. */
export interface WeatherForecast {
  current: { temperature: number; apparentTemperature: number; weatherCode: number; windSpeed: number };
  days: { date: string; weatherCode: number; max: number; min: number }[];
}
