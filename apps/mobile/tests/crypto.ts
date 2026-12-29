let made = 0;

/** Another one each time, and never a real one. */
export const randomUUID = () => `00000000-0000-4000-8000-${String(++made).padStart(12, "0")}`;
