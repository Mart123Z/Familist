// Icônes au trait, reprises de la maquette.
const I = ({ d, size = 24, sw = 2, children, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={sw}
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...p}>
    {d ? <path d={d} /> : children}
  </svg>
);

export const TAB_ICONS = {
  courses: 'M6 6h15l-1.5 9h-12zM6 6 5 3H2M9 20h.01M18 20h.01',
  menus: 'M7 3v8a3 3 0 0 0 3 3v7M7 3v5M10 3v5M17 21V3c-2 1-3 4-3 8h3',
  tasks: 'M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11',
  family: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6'
};

export const Tab = ({ name }) => <I d={TAB_ICONS[name]} />;
export const Check = (p) => <I d="M5 12l5 5 9-10" sw={3} size={16} {...p} />;
export const Plus = (p) => <I d="M12 5v14M5 12h14" sw={2.6} size={22} {...p} />;
export const Back = (p) => <I d="M15 18l-6-6 6-6" sw={2.2} size={20} {...p} />;
export const Next = (p) => <I d="M9 6l6 6-6 6" sw={2.2} size={20} {...p} />;
export const Send = (p) => <I d="M5 12h14M13 6l6 6-6 6" sw={2.2} size={18} {...p} />;
export const Search = (p) => (
  <I size={18} {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>
);
export const Lock = (p) => (
  <I size={14} sw={2.4} {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></I>
);
export const Info = (p) => (
  <I size={18} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></I>
);
export const Camera = (p) => (
  <I size={20} {...p}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></I>
);
// Logo Familist : un Z manuscrit coché, en un seul trait.
export const Logo = ({ size = 46, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="9.5"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...p}>
    <path d="M18 25C30 21 43 21 55 23C46 35 35 47 25 58C22 62 24 65 29 65C36 65 41 66 46 70C50 73 53 77 56 80C62 66 70 50 84 34" />
  </svg>
);
export const Up = (p) => <I d="M18 15l-6-6-6 6" sw={2.2} size={18} {...p} />;
export const Down = (p) => <I d="M6 9l6 6 6-6" sw={2.2} size={18} {...p} />;
export const Trash = (p) => <I d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" size={18} {...p} />;
