// Optional weather-aware suggestions using Open-Meteo (free, no API key).
// Location comes from browser geolocation (with permission) or a typed city name.

export async function geocodeCity(name) {
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`,
  )
  if (!res.ok) throw new Error('Could not reach the weather service')
  const json = await res.json()
  const hit = json.results?.[0]
  if (!hit) throw new Error(`Couldn't find “${name}”`)
  return { lat: hit.latitude, lon: hit.longitude, place: [hit.name, hit.country].filter(Boolean).join(', ') }
}

export function browserLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available in this browser'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, place: 'your location' }),
      () => reject(new Error('Location permission was declined')),
      { timeout: 10000, maximumAge: 30 * 60 * 1000 },
    )
  })
}

export async function fetchWeather({ lat, lon }) {
  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day,cloud_cover&timezone=auto`,
  )
  if (!res.ok) throw new Error('Could not reach the weather service')
  const json = await res.json()
  return interpret(json.current)
}

function interpret(c) {
  const code = c.weather_code
  const night = c.is_day === 0
  let kind = 'clear'
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) kind = 'rain'
  else if ([95, 96, 99].includes(code)) kind = 'storm'
  else if ([71, 73, 75, 77, 85, 86].includes(code)) kind = 'snow'
  else if ([45, 48].includes(code)) kind = 'fog'
  else if (code === 3 || c.cloud_cover > 70) kind = 'cloudy'
  else if (code === 1 || code === 2) kind = 'partly'

  const map = {
    rain: { label: 'Rainy', icon: '🌧️', moods: ['peaceful', 'nostalgic', 'sad'], ambient: 'rain' },
    storm: { label: 'Stormy', icon: '⛈️', moods: ['nostalgic', 'lonely', 'peaceful'], ambient: 'rain' },
    snow: { label: 'Snowy', icon: '❄️', moods: ['dreamy', 'peaceful', 'romantic'], ambient: 'wind' },
    fog: { label: 'Misty', icon: '🌫️', moods: ['dreamy', 'nostalgic', 'peaceful'], ambient: 'wind' },
    cloudy: { label: 'Cloudy', icon: '☁️', moods: ['dreamy', 'relaxed', 'nostalgic'], ambient: 'wind' },
    partly: { label: 'A few clouds', icon: '⛅', moods: ['relaxed', 'happy', 'dreamy'], ambient: 'night' },
    clear: { label: 'Clear skies', icon: '☀️', moods: ['happy', 'energetic', 'romantic'], ambient: 'night' },
  }
  const out = { ...map[kind], kind, temp: Math.round(c.temperature_2m), night }
  if (night && (kind === 'clear' || kind === 'partly')) {
    out.label = 'Clear night'
    out.icon = '🌙'
    out.moods = ['romantic', 'peaceful', 'dreamy']
  }
  return out
}
