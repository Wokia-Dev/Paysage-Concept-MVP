export interface WeatherInfo {
  temperature: number;
  weatherCode: number;
  description: string;
  iconName: 'sun' | 'cloud' | 'cloud-rain' | 'cloud-snow' | 'cloud-lightning';
  windSpeed?: number;
}

export function getWeatherDescription(code: number): {
  description: string;
  iconName: WeatherInfo['iconName'];
} {
  if (code === 0) return { description: 'Ensoleillé', iconName: 'sun' };
  if (code === 1 || code === 2) return { description: 'Éclaircies', iconName: 'cloud' };
  if (code === 3) return { description: 'Couvert', iconName: 'cloud' };
  if (code >= 45 && code <= 48) return { description: 'Brume / Brouillard', iconName: 'cloud' };
  if (code >= 51 && code <= 67) return { description: 'Pluie fine', iconName: 'cloud-rain' };
  if (code >= 71 && code <= 77) return { description: 'Neige', iconName: 'cloud-snow' };
  if (code >= 80 && code <= 82) return { description: 'Averses', iconName: 'cloud-rain' };
  if (code >= 95) return { description: 'Orages', iconName: 'cloud-lightning' };
  return { description: 'Variable', iconName: 'cloud' };
}

/**
 * Récupère la météo en direct du chantier via Open-Meteo (sans clé API).
 * Retourne null lorsque l'appareil est hors-ligne ou en cas d'erreur réseau
 * afin de ne jamais afficher de valeurs météo fictives.
 */
export async function fetchChantierWeather(
  latitude = 45.8166,
  longitude = 4.7983
): Promise<WeatherInfo | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,wind_speed_10m`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const data = await res.json();

    const rawTemp = Number(data?.current?.temperature_2m);
    if (!Number.isFinite(rawTemp)) return null;

    const temp = Math.round(rawTemp);
    const code = Number(data.current?.weather_code ?? 1);
    const rawWind = Number(data?.current?.wind_speed_10m);
    const wind = Number.isFinite(rawWind) ? Math.round(rawWind) : undefined;
    const { description, iconName } = getWeatherDescription(code);

    return {
      temperature: temp,
      weatherCode: code,
      description,
      iconName,
      windSpeed: wind,
    };
  } catch {
    return null;
  }
}
