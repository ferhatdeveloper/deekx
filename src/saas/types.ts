export type TenantPlan = 'free' | 'pro' | 'enterprise';

export type TenantFeatures = {
  recording: boolean;
  unattended: boolean;
  branding: boolean;
  multiAgent: boolean;
};

export type Tenant = {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  idServer?: string;
  pubKey?: string;
  features: TenantFeatures;
  plan: TenantPlan;
};

export type TenantUserRole = 'owner' | 'admin' | 'agent' | 'viewer';

export type TenantUser = {
  id: string;
  displayName: string;
  role: TenantUserRole;
};
