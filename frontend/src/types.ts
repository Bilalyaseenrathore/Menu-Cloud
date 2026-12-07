export type SubscriptionStatus = "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED";
export type RestaurantStatus = "ACTIVE" | "SUSPENDED" | "ARCHIVED";

export interface Admin {
  id: string;
  email: string;
  role: "SUPER_ADMIN" | "OWNER" | "TEAM_MEMBER";
  displayName?: string | null;
}
export interface Subscription {
  id: string; restaurantId: string | null; planCode: string; status: SubscriptionStatus;
  startsAt: string; endsAt: string | null; createdAt: string; updatedAt: string;
}
export interface Restaurant {
  id: string; restaurantCode: string; name: string; slug: string; contactEmail: string | null;
  status: RestaurantStatus; createdAt: string; updatedAt: string;
  subscriptions?: Subscription[];
}
export interface RestaurantList { items: Restaurant[]; page: number; limit: number; total: number }
export interface MenuVersion {
  id: string; versionNumber: number; objectKey: string; originalFilename: string;
  contentType: string; sizeBytes: number; checksum: string | null; createdAt: string; imageUrl: string;
}
export interface MenuHistory { items: MenuVersion[]; page: number; limit: number; total: number }
export interface PublicMenu {
  restaurant: { id: string; name?: string; slug?: string };
  currentVersion: MenuVersion;
  pollingIntervalMs: number;
}
export interface RestaurantSummary {
  restaurants: { total: number; active: number; inactive: number };
  subscriptions: { total: number; active: number; inactive: number; expired: number };
  recentRestaurants: Restaurant[];
}
export interface MenuSummary { totalMenus: number; totalVersions: number; restaurantsWithMenus: number }
export interface ActivityLog {
  id: string;
  actorAdminId: string;
  action: string;
  entityType?: string;
  entityId?: string;
  restaurantId?: string;
  versionNumber?: number | null;
  createdAt: string;
  details?: Record<string, unknown> | null;
}
