const localApi = "http://localhost:4000";

export const API = process.env.NEXT_PUBLIC_API_URL ?? (
  process.env.NODE_ENV === "development" ? localApi : ""
);

export const API_CONFIGURED = Boolean(API) || process.env.NEXT_PUBLIC_API_CONFIGURED === "true";
