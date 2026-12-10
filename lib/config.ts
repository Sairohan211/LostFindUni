/**
 * Default campus map center coordinates and zoom level for Leaflet LocationPicker.
 * Edit these values to center the map on your campus or event venue.
 */
export const DEFAULT_MAP_CENTER = {
  lat: 17.4452,
  lng: 78.3494,
} as const;

export const DEFAULT_MAP_ZOOM = 17;

/** Matching Agent configuration constants */
export const MATCH_RADIUS_KM = 2;

export const WEIGHTS = {
  embedding: 0.4,
  attributes: 0.25,
  location: 0.2,
  time: 0.15,
} as const;

export const NOTIFY_BOTH_THRESHOLD = 80;
export const POSSIBLE_THRESHOLD = 50;
export const SHORTLIST_SIZE = 10;
export const RERANK_SIZE = 5;

/** Handover Agent configuration constants */
export const HANDOVER_TOKEN_TTL_HOURS = 72;
export const HANDOVER_MAX_LEAD_HOURS = 72;
export const HANDOVER_MIN_LEAD_MINUTES = 30;
export const HANDOVER_CODE_LENGTH = 12;

/** Trust score & rate-limiting configuration constants */
export const TRUST_REWARD_RETURN = 5;
export const TRUST_MAX = 100;
export const TRUST_MIN_CLAIM = 40;
export const TRUST_PENALTY_FAILED_VERIFY = 10;
export const TRUST_PENALTY_SPAM_CLAIMS = 20;
export const TRUST_SPAM_CLAIMS_THRESHOLD = 5;
export const CONFIRM_ATTEMPTS_PER_MINUTE = 5;
export const API_RATE_LIMIT_PER_MINUTE = 30;
export const INTAKE_RATE_LIMIT_PER_MINUTE = 10;
export const MATCHING_RATE_LIMIT_PER_MINUTE = 10;
export const SENSITIVE_CONFIDENCE_THRESHOLD = 0.6;

/** Pagination & signed URL lifetimes */
export const LIST_PAGE_SIZE = 20;
export const ADMIN_PAGE_SIZE = 20;
export const PUBLIC_SIGNED_URL_TTL_SECONDS = 600;
export const ADMIN_PRIVATE_SIGNED_URL_TTL_SECONDS = 300;
