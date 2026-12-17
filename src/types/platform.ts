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
  | 'rag'
  | 'support'
  | 'reports'
  | 'security'
  | 'admin'
  | 'portal';

export interface AuthUser {
  userId: string;
  email: string;
  fullName: string;
  roleName: string;
  scope: 'internal' | 'customer';
  customerId: string | null;
  mfaEnabled?: boolean;
  mfaVerified?: boolean;
}

export interface AuthStatus {
  adminClaimed: boolean;
  envPasscodeConfigured: boolean;
  platformName: string;
}
