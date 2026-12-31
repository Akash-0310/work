// The code sculptures, after FORM//FLUX (https://github.com/Sxnjiq/formflux, MIT).
// Each loads only when chosen; the bouquet (bouquet.js) is not offered; the watch, the astronaut and the cherry tree are not brought over.
export const SCULPTURES = [
  { id: 'code', label: 'Unique rose', load: () => import('./rose.js') },
  { id: 'butterfly', label: 'Butterfly', load: () => import('./butterfly.js') },
]

export const getSculpture = (id) => SCULPTURES.find((s) => s.id === id)
