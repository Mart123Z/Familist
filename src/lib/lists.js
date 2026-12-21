// Listes de tâches : celles de la famille (partagées) et les listes privées de chacun.
import { DEFAULT_LISTS, DEFAULT_FAMILY_LISTS } from './actions.js';

export function getLists(s) {
  const fam = s.member && s.family ? (s.family.lists || DEFAULT_FAMILY_LISTS).map((l) => ({ ...l, family: true })) : [];
  const mine = ((s.profile && s.profile.lists) || DEFAULT_LISTS).map((l) => ({ ...l, family: false }));
  return [...fam, ...mine];
}

export const isDefaultList = (l) => ['fam', 'perso', 'pro'].includes(l.id);

export function listTitle(l) {
  if (!l) return 'Tâches';
  if (l.family) return l.id === 'fam' && l.name === 'Famille' ? 'Tâches de la famille' : l.name;
  return 'Mes tâches ' + l.name.charAt(0).toLowerCase() + l.name.slice(1);
}

/** Les tâches qui apparaissent dans une liste (les tâches partagées vont dans la première liste famille). */
export function tasksOf(list, tasks, s) {
  const uid = s.user && s.user.uid;
  const fid = s.profile && s.profile.familyId;
  if (!list) return [];
  if (list.family) {
    const first = getLists(s).find((l) => l.family);
    return tasks.filter((t) => t.familyId === fid && t.vis === 'family' && (
      (t.fam && (t.list === list.id || (first && first.id === list.id && !getLists(s).some((l) => l.family && l.id === t.list))))
      || (!t.fam && t.shared && first && first.id === list.id)));
  }
  return tasks.filter((t) => t.owner === uid && !t.fam && t.list === list.id);
}

/** Qui peut modifier la tâche : son auteur, ou n'importe quel membre pour une tâche d'une liste famille. */
export const canEdit = (t, s) => !t.id || t.owner === s.user.uid || (t.fam && !!s.member && t.familyId === s.profile.familyId);

/** Couleurs proposées pour les listes, comme dans Rappels. */
export const LIST_COLORS = [
  ['#2457FF', 'Bleu'], ['#FF3B30', 'Rouge'], ['#FF9500', 'Orange'], ['#F2B600', 'Jaune'], ['#34C759', 'Vert'],
  ['#00A7A0', 'Turquoise'], ['#AF52DE', 'Violet'], ['#FF2D78', 'Rose'], ['#A2845E', 'Marron'], ['#8E8E93', 'Gris']
];
const DEFAULT_COLORS = { fam: '#2457FF', perso: '#FF9500', pro: '#AF52DE' };
export const listColor = (l) => (l && (l.color || DEFAULT_COLORS[l.id])) || '#2457FF';
