// Each mood has its own visual identity: colours drive the particles, sky tint
// and UI accents; `related` is the fallback graph used when a mood has no songs.
export const MOODS = [
  {
    id: 'romantic', label: 'Romantic', emoji: '❤️', line: 'hearts beating as one',
    color: '#ff3d6e', glow: '#ff8fab', sky: '#3a0a2a', particle: '#ff9ab5',
    related: ['dreamy', 'peaceful', 'nostalgic'],
  },
  {
    id: 'happy', label: 'Happy', emoji: '☀️', line: 'sunlight in your chest',
    color: '#ffc861', glow: '#ffe2a1', sky: '#2c1d38', particle: '#ffd98a',
    related: ['energetic', 'romantic', 'relaxed'],
  },
  {
    id: 'sad', label: 'Sad', emoji: '🌧️', line: 'rain that softens everything',
    color: '#6f8fcf', glow: '#a9c1f0', sky: '#0b1634', particle: '#a8c4ff',
    related: ['lonely', 'nostalgic', 'peaceful'],
  },
  {
    id: 'peaceful', label: 'Peaceful', emoji: '🌙', line: 'a quiet, silver hush',
    color: '#a9b8ff', glow: '#dfe5ff', sky: '#101a3c', particle: '#dde4ff',
    related: ['relaxed', 'dreamy', 'romantic'],
  },
  {
    id: 'nostalgic', label: 'Nostalgic', emoji: '✨', line: 'golden yesterdays',
    color: '#e8b86b', glow: '#ffdca8', sky: '#2a1a2e', particle: '#ffd9a0',
    related: ['romantic', 'sad', 'dreamy'],
  },
  {
    id: 'lonely', label: 'Lonely', emoji: '💭', line: 'one star, still shining',
    color: '#8a7fc4', glow: '#c4bcf0', sky: '#120f30', particle: '#c9c0ff',
    related: ['sad', 'peaceful', 'nostalgic'],
  },
  {
    id: 'energetic', label: 'Energetic', emoji: '⚡', line: 'electric and alive',
    color: '#ff6b3d', glow: '#ffb08a', sky: '#2e0f24', particle: '#ffb48f',
    related: ['happy', 'romantic', 'dreamy'],
  },
  {
    id: 'dreamy', label: 'Dreamy', emoji: '🌸', line: 'floating through petals',
    color: '#e58cff', glow: '#f5c8ff', sky: '#2a0f3e', particle: '#f3c4ff',
    related: ['romantic', 'peaceful', 'relaxed'],
  },
  {
    id: 'relaxed', label: 'Relaxed', emoji: '🍃', line: 'slow breaths, soft wind',
    color: '#6fd6b0', glow: '#bff2de', sky: '#0b2230', particle: '#c4f5e2',
    related: ['peaceful', 'dreamy', 'happy'],
  },
  {
    // a whole section of its own: plays only the Bollywood songs
    id: 'bollywood', label: 'Bollywood', emoji: '🪔', line: 'dil se, sirf tumhare liye',
    color: '#ff9a3c', glow: '#ffd3a3', sky: '#2e1020', particle: '#ffc98c',
    related: ['sad', 'romantic'], wide: true,
  },
  {
    // second Bollywood section, for the masala songs: music folder name 'chatpate'
    id: 'chatpate', label: 'Bollywood Chatpate', emoji: '🌶️', line: 'thoda masala, thoda dhamaal',
    color: '#ff4a3d', glow: '#ffb09a', sky: '#2e0c16', particle: '#ffab8c',
    related: ['bollywood', 'energetic'], wide: true,
  },
]

export const MOOD_MAP = Object.fromEntries(MOODS.map((m) => [m.id, m]))

export const DEFAULT_MOOD = {
  id: null, label: 'Moonlight', emoji: '🌹', line: 'the night is yours',
  color: '#ff4d73', glow: '#ffb3c6', sky: '#1a0f35', particle: '#ffd1dc',
  related: [],
}

export const getMood = (id) => (id && MOOD_MAP[id]) || DEFAULT_MOOD
