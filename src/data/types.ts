export type Presence = 'online' | 'away' | 'offline';

export type Contact = {
  id: string;
  name: string;
  presence: Presence;
  favorite?: boolean;
  unread?: number;
  /** RustDesk peer ID — bağlanmak için */
  rustdeskId?: string;
  /** Sürekli erişim parolası (unattended) */
  unattendedPassword?: string;
  underlined?: boolean;
};

export type ContactGroup = {
  id: string;
  name: string;
  kind: 'staff' | 'org' | 'customers' | 'colleagues';
  expanded: boolean;
  contacts: Contact[];
};

export type ChatMessage = {
  id: string;
  from: 'me' | 'them';
  text: string;
  at: string;
  kind?: 'text' | 'offer' | 'system';
};

export type OfferKind =
  | 'support'
  | 'view'
  | 'unattended'
  | 'file'
  | 'terminal'
  | 'portForward'
  | 'camera'
  | 'rdp';

export type Offer = {
  id: string;
  kind: OfferKind;
  contactId: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  createdAt: string;
};
