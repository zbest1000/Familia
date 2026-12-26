import { z } from "zod";

// Without this Zod builds code from strings, which the website's
// Content-Security-Policy refuses. Schemas read it when they are made, so import
// `z` from here.
z.config({ jitless: true });

export { z };
