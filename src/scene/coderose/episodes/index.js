// The code sculptures, after FORM//FLUX (https://github.com/Sxnjiq/formflux, MIT).
// Each loads only when chosen; the watch and the astronaut are not brought over.
export const SCULPTURES = [
  { id: 'code', label: 'Code rose', load: () => import('./rose.js') },
  { id: 'butterfly', label: 'Butterfly', load: () => import('./butterfly.js') },
  { id: 'cherry', label: 'Cherry tree', load: () => import('./cherry.js') },
  { id: 'bouquet', label: 'Bouquet', load: () => import('./bouquet.js') },
]

export const getSculpture = (id) => SCULPTURES.find((s) => s.id === id)
