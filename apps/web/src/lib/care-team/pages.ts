import type { Route } from "next";

export const LIST: Route = "/records/care-team";
export const NEW: Route = "/records/care-team/new";
export const memberPage = (id: string): Route => `/records/care-team/${id}`;
export const editPage = (id: string): Route => `/records/care-team/${id}/edit`;

/** Under which the form of one of them keeps what was typed. "new" for a new one. */
export const draftKey = (id: string) => `care-team:${id}`;
