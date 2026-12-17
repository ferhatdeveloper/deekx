import type { ContactGroup } from './types';

/** Demo adres defteri — Alpemix Listem yapısı */
export const SEED_GROUPS: ContactGroup[] = [
  {
    id: 'staff',
    name: 'Yetkililer',
    kind: 'staff',
    expanded: true,
    contacts: [
      { id: 'c1', name: 'Dunya', presence: 'away', favorite: true, rustdeskId: '' },
      { id: 'c2', name: 'Ferhat', presence: 'online', favorite: true, rustdeskId: '' },
      { id: 'c3', name: 'Ibrahim', presence: 'online', favorite: true, rustdeskId: '123456789' },
      { id: 'c4', name: 'Veli', presence: 'away', favorite: true, rustdeskId: '' },
      { id: 'c5', name: 'Yusuf', presence: 'online', favorite: true, unread: 1, rustdeskId: '' },
      { id: 'c6', name: 'Arzengroup', presence: 'offline', underlined: true },
      { id: 'c7', name: 'Hasim', presence: 'offline' },
      { id: 'c8', name: 'Lsu', presence: 'offline' },
      { id: 'c9', name: 'Mehmet', presence: 'offline' },
      { id: 'c10', name: 'Mustafa', presence: 'offline' },
      { id: 'c11', name: 'Onder', presence: 'offline' },
      { id: 'c12', name: 'Orhan', presence: 'offline' },
      { id: 'c13', name: 'Ramazan', presence: 'offline' },
      { id: 'c14', name: 'Salih', presence: 'offline' },
      { id: 'c15', name: 'Seda', presence: 'offline' },
      { id: 'c16', name: 'Suleyman', presence: 'offline' },
      { id: 'c17', name: 'Tuba', presence: 'offline' },
    ],
  },
  {
    id: 'org-tr',
    name: 'Arzengroup-Türkiye',
    kind: 'org',
    expanded: false,
    contacts: [
      { id: 'o1', name: 'Ankara Ofis', presence: 'online', rustdeskId: '' },
      { id: 'o2', name: 'İstanbul Ofis', presence: 'offline' },
      { id: 'o3', name: 'Depo', presence: 'offline' },
      { id: 'o4', name: 'Muhasebe PC', presence: 'offline' },
    ],
  },
  {
    id: 'lovan',
    name: 'Lovangroup',
    kind: 'org',
    expanded: false,
    contacts: [{ id: 'l1', name: 'Lovan Destek', presence: 'offline' }],
  },
  {
    id: 'customers',
    name: 'Müşteriler',
    kind: 'customers',
    expanded: false,
    contacts: [
      { id: 'm1', name: 'Demo Müşteri A', presence: 'online', rustdeskId: '' },
      { id: 'm2', name: 'Demo Müşteri B', presence: 'online', rustdeskId: '' },
      { id: 'm3', name: 'Demo Müşteri C', presence: 'offline' },
    ],
  },
  {
    id: 'colleagues',
    name: 'Çalışma Arkadaşlarım',
    kind: 'colleagues',
    expanded: true,
    contacts: [],
  },
];

export const SELF_USER = {
  name: 'Ferhat',
  presence: 'online' as const,
};
