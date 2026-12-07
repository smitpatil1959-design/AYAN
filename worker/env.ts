import type { SupabaseClient, User } from "@supabase/supabase-js";
export type Env = {
  Bindings: {
    APP_ENV?: string;
    JOURNEY_RATE_LIMITER?: {
      limit(options: { key: string }): Promise<{ success: boolean }>;
    };
    SUPABASE_URL: string;
    SUPABASE_PUBLISHABLE_KEY: string;
    ALLOWED_ORIGINS: string;
    OCM_API_KEY?: string;
    STATION_SYNC_ENABLED?: string;
    VDYUT_FEED_ENABLED?: string;
    ORS_API_KEY?: string;
    ORS_BASE_URL?: string;
    PLACE_SEARCH_BASE_URL?: string;
    ORS_USE_AUTHORIZED?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
    API_RATE_LIMITER: {
      limit(options: { key: string }): Promise<{ success: boolean }>;
    };
  };
  Variables: { requestId: string; db: SupabaseClient; user: User };
};
