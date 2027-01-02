const DISCIPLINES = ['Poesía', 'Declamación', 'Música', 'Artes visuales', 'Escultura'];

const NOTICIAS_CATEGORIES = ['Blogs de opinión', 'Reportaje de eventos', 'Periodismo musical', 'Entrevistas'];

// Premios MRGNT 2026. The ids are stored on each nominee and match the data-category
// attributes in public/premios.html, so don't rename them once nominees exist.
const PREMIOS_CATEGORIES = [
  { id: 'artista', number: '01', group: 'Música', title: 'Artista del año' },
  { id: 'cancion', number: '02', group: 'Música', title: 'Canción del año' },
  { id: 'disco', number: '03', group: 'Música', title: 'Disco o EP del año' },
  { id: 'acto-en-vivo', number: '04', group: 'Música', title: 'Acto en vivo del año' },
  { id: 'presentacion', number: '05', group: 'Música', title: 'Presentación en vivo del año' },
  { id: 'artista-mrgnt', number: '06', group: 'Música', title: 'Artista MRGNT' },
  { id: 'pintor', number: '07', group: 'Artes visuales', title: 'Pintor del año' },
  { id: 'escultor', number: '08', group: 'Artes visuales', title: 'Escultor del año' },
  { id: 'fotografo', number: '09', group: 'Artes visuales', title: 'Fotógrafo del año' },
  { id: 'diseno-moda', number: '10', group: 'Artes visuales', title: 'Diseño o moda del año' },
  { id: 'venue', number: '11', group: 'Comunidad', title: 'Venue o espacio' },
  { id: 'mrgnt', number: '12', group: 'Comunidad', title: 'mrGNT del año' },
];
const PREMIOS_MAX_PER_CATEGORY = 5;
const PREMIOS_MAX_PER_NOMINEE = 2;
// 1 to 21 February 2027, whole days in Mexico City. closesAt is the first moment it is closed.
const PREMIOS_VOTING = { opensAt: '2027-02-01T00:00:00-06:00', closesAt: '2027-02-22T00:00:00-06:00' };

module.exports = {
  DISCIPLINES, NOTICIAS_CATEGORIES, PREMIOS_CATEGORIES, PREMIOS_MAX_PER_CATEGORY, PREMIOS_MAX_PER_NOMINEE,
  PREMIOS_VOTING,
};
