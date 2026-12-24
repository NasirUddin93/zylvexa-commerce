/**
 * Canonical permission catalog. Backend authorization checks these keys explicitly;
 * frontends may use them only to hide UI (never as a security boundary).
 */
export const PERMISSIONS = {
  TENANT_MANAGE: 'tenant.manage',
  SUBSCRIPTION_MANAGE: 'subscription.manage',

  MEMBERS_READ: 'members.read',
  MEMBERS_INVITE: 'users.invite',
  MEMBERS_MANAGE: 'members.manage',

  ROLES_READ: 'roles.read',
  ROLES_MANAGE: 'roles.manage',

  BRANCHES_READ: 'branches.read',
  BRANCHES_MANAGE: 'branches.manage',

  WAREHOUSES_READ: 'warehouses.read',
  WAREHOUSES_MANAGE: 'warehouses.manage',

  PRODUCTS_READ: 'products.read',
  PRODUCTS_CREATE: 'products.create',
  PRODUCTS_UPDATE: 'products.update',
  PRODUCTS_DELETE: 'products.delete',
  CATEGORIES_MANAGE: 'categories.manage',
  BRANDS_MANAGE: 'brands.manage',

  INVENTORY_READ: 'inventory.read',
  INVENTORY_ADJUST: 'inventory.adjust',
  INVENTORY_TRANSFER: 'inventory.transfer',
  INVENTORY_RESERVE: 'inventory.reserve',

  PURCHASES_READ: 'purchases.read',
  PURCHASES_MANAGE: 'purchases.manage',
  PURCHASES_APPROVE: 'purchases.approve',
  PURCHASES_PAY: 'purchases.pay',

  POS_SELL: 'pos.sell',
  POS_DISCOUNT: 'pos.discount',
  POS_REFUND: 'pos.refund',
  POS_MANAGE: 'pos.manage',

  REPORTS_VIEW: 'reports.view',

  AUDIT_READ: 'audit.read',

  // Reserved for later phases (seeded now so role definitions stay stable).
  ORDERS_READ: 'orders.read',
  ORDERS_MANAGE: 'orders.manage',
  ORDERS_REFUND: 'orders.refund',
  CUSTOMERS_READ: 'customers.read',
  CUSTOMERS_MANAGE: 'customers.manage',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: PermissionKey[] = Object.values(PERMISSIONS);

export const PERMISSION_DESCRIPTIONS: Record<PermissionKey, string> = {
  'tenant.manage': 'Update business profile and settings',
  'subscription.manage': 'Manage the SaaS subscription',
  'members.read': 'View employees',
  'users.invite': 'Invite employees',
  'members.manage': 'Suspend employees and change their roles or branch access',
  'roles.read': 'View roles and permissions',
  'roles.manage': 'Create and edit roles',
  'branches.read': 'View branches',
  'branches.manage': 'Create and edit branches',
  'warehouses.read': 'View warehouses',
  'warehouses.manage': 'Create and edit warehouses',
  'products.read': 'View products',
  'products.create': 'Create products',
  'products.update': 'Edit products',
  'products.delete': 'Archive products',
  'categories.manage': 'Manage product categories',
  'brands.manage': 'Manage product brands',
  'inventory.read': 'View stock levels and movements',
  'inventory.adjust': 'Adjust stock',
  'inventory.transfer': 'Transfer stock between warehouses',
  'inventory.reserve': 'Reserve and release stock',
  'audit.read': 'View audit logs',
  'pos.sell': 'Sell through POS',
  'pos.discount': 'Give discounts on POS sales',
  'pos.refund': 'Take back goods sold through POS, and view every POS sale',
  'pos.manage': 'Manage POS terminals, and view and close every cashier session',
  'orders.read': 'View orders',
  'orders.manage': 'Manage orders',
  'orders.refund': 'Issue refunds',
  'customers.read': 'View customers',
  'customers.manage': 'Manage customers',
  'purchases.read': 'View suppliers and purchases',
  'purchases.manage': 'Manage suppliers, purchase orders, goods receipts and supplier returns',
  'purchases.approve': 'Approve or reject purchase orders',
  'purchases.pay': 'View what is owed to suppliers, and record and void supplier payments',
  'reports.view': 'View reports',
};

const P = PERMISSIONS;

export interface SystemRoleDefinition {
  name: string;
  description: string;
  /** Members holding this role can access every branch. */
  allBranches: boolean;
  permissions: PermissionKey[];
}

/** Default roles created for every new tenant. */
export const SYSTEM_ROLES: SystemRoleDefinition[] = [
  {
    name: 'Owner',
    description: 'All business permissions',
    allBranches: true,
    permissions: ALL_PERMISSIONS,
  },
  {
    name: 'Admin',
    description: 'Business management',
    allBranches: true,
    permissions: ALL_PERMISSIONS.filter((p) => p !== P.SUBSCRIPTION_MANAGE),
  },
  {
    name: 'Manager',
    description: 'Branch operations',
    allBranches: false,
    permissions: [
      P.MEMBERS_READ,
      P.ROLES_READ,
      P.BRANCHES_READ,
      P.WAREHOUSES_READ,
      P.PRODUCTS_READ,
      P.PRODUCTS_CREATE,
      P.PRODUCTS_UPDATE,
      P.CATEGORIES_MANAGE,
      P.BRANDS_MANAGE,
      P.INVENTORY_READ,
      P.INVENTORY_ADJUST,
      P.INVENTORY_TRANSFER,
      P.INVENTORY_RESERVE,
      P.POS_SELL,
      P.POS_DISCOUNT,
      P.POS_REFUND,
      P.POS_MANAGE,
      P.ORDERS_READ,
      P.ORDERS_MANAGE,
      P.CUSTOMERS_READ,
      P.CUSTOMERS_MANAGE,
      P.PURCHASES_READ,
      P.PURCHASES_MANAGE,
      P.PURCHASES_APPROVE,
      P.REPORTS_VIEW,
    ],
  },
  {
    name: 'Cashier',
    description: 'POS operations',
    allBranches: false,
    permissions: [
      P.BRANCHES_READ,
      P.WAREHOUSES_READ,
      P.PRODUCTS_READ,
      P.INVENTORY_READ,
      P.POS_SELL,
      P.ORDERS_READ,
      P.CUSTOMERS_READ,
    ],
  },
  {
    name: 'Inventory Manager',
    description: 'Stock operations',
    allBranches: false,
    permissions: [
      P.BRANCHES_READ,
      P.WAREHOUSES_READ,
      P.PRODUCTS_READ,
      P.INVENTORY_READ,
      P.INVENTORY_ADJUST,
      P.INVENTORY_TRANSFER,
      P.INVENTORY_RESERVE,
      P.PURCHASES_READ,
      P.PURCHASES_MANAGE,
    ],
  },
  {
    name: 'Accountant',
    description: 'Financial reports',
    allBranches: true,
    permissions: [
      P.BRANCHES_READ,
      P.WAREHOUSES_READ,
      P.PRODUCTS_READ,
      P.INVENTORY_READ,
      P.ORDERS_READ,
      P.PURCHASES_READ,
      P.PURCHASES_PAY,
      P.REPORTS_VIEW,
      P.AUDIT_READ,
    ],
  },
  {
    name: 'Sales Staff',
    description: 'Sales and customer operations',
    allBranches: false,
    permissions: [
      P.BRANCHES_READ,
      P.PRODUCTS_READ,
      P.INVENTORY_READ,
      P.ORDERS_READ,
      P.ORDERS_MANAGE,
      P.CUSTOMERS_READ,
      P.CUSTOMERS_MANAGE,
    ],
  },
];
