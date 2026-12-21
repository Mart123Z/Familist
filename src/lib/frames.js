// Cadres de photo de profil : un dessin posé par-dessus l'avatar (fr = clé du cadre).
const urls = import.meta.glob('../frames/*.svg', { eager: true, query: '?url', import: 'default' });
const url = (k) => urls['../frames/' + k + '.svg'];

/** Groupes de cadres proposés dans « Mon profil » : [titre, [[clé, nom], …]]. */
export const FRAME_GROUPS = [
  ['Couleurs et dégradés', [['bleu', 'Bleu Familist'], ['corail', 'Corail'], ['or', 'Or'], ['arcenciel', 'Arc-en-ciel'], ['coucher', 'Coucher de soleil'], ['ocean', 'Océan']]],
  ['Motifs', [['neon', 'Néon'], ['galaxie', 'Galaxie'], ['pois', 'Pois'], ['mariniere', 'Marinière'], ['damier', 'Damier'], ['leopard', 'Léopard'], ['fleurs', 'Fleurs des champs']]],
  ['Pays', [['france', 'France'], ['japon', 'Japon'], ['italie', 'Italie'], ['espagne', 'Espagne'], ['allemagne', 'Allemagne'], ['belgique', 'Belgique'], ['portugal', 'Portugal'], ['suisse', 'Suisse'], ['bresil', 'Brésil'], ['usa', 'États-Unis']]],
  ['Gourmand', [['pizza', 'Pizza'], ['donut', 'Donut'], ['pasteque', 'Pastèque'], ['citron', 'Citron'], ['sucredorge', 'Sucre d’orge']]],
  ['Fêtes', [['noel', 'Noël'], ['halloween', 'Halloween']]]
];

export const FRAMES = FRAME_GROUPS.flatMap(([, l]) => l);

/** Adresse du dessin d'un cadre, ou null s'il n'existe pas. */
export const frameUrl = (k) => (k && FRAMES.some(([x]) => x === k) ? url(k) || null : null);
