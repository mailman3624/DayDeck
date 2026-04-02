export type UserRole = 'buyer' | 'seller' | 'admin';

export type SellerStatus = 'none' | 'pending' | 'verified' | 'rejected' | 'suspended';

export type AppUserProfile = {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  sellerStatus: SellerStatus;
  createdAt: string;
  updatedAt: string;
};

export function buildDefaultUserProfile(params: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}): AppUserProfile {
  const now = new Date().toISOString();

  return {
    uid: params.uid,
    email: params.email ?? '',
    displayName: params.displayName ?? '',
    role: 'buyer',
    sellerStatus: 'none',
    createdAt: now,
    updatedAt: now,
  };
}

export function hasAdminAccess(role?: string | null) {
  return String(role || '') === 'admin';
}
