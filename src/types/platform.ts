export type NavSection =
  | 'executive'
  | 'customers'
  | 'models'
  | 'products'
  | 'keys'
  | 'subscriptions'
  | 'billing'
  | 'forecasting'
  | 'pricing'
  | 'intelligence'
  | 'fraud'
  | 'infrastructure'
  | 'assistant'
  | 'support'
  | 'reports'
  | 'admin'
  | 'portal';

export interface AuthUser {
  userId: string;
  email: string;
  fullName: string;
  roleName: string;
  scope: 'internal' | 'customer';
  customerId: string | null;
}

export interface AuthStatus {
  adminClaimed: boolean;
  envPasscodeConfigured: boolean;
  platformName: string;
}
