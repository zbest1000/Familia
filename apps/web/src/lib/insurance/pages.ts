import type { Route } from "next";

export const PLANS: Route = "/records/insurance";
export const NEW_PLAN: Route = "/records/insurance/new";
/** To show at a counter. */
export const cardPage = (id: string): Route => `/records/insurance/${id}`;
export const editPlanPage = (id: string): Route => `/records/insurance/${id}/edit`;

/** The key of what was typed about a plan, for useDraft and useSaving. */
export const planKey = (id: string) => `insurance:${id}`;
