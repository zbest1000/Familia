import { z } from "zod";

const VISIBLE = /[^\p{White_Space}\p{Cc}\p{Default_Ignorable_Code_Point}]/u;

export const isVisible = (text: string): boolean => VISIBLE.test(text);

/** Text that must say something: not empty, and not only spaces or invisible signs. */
export const visibleText = (maxLength: number) =>
  z.string().trim().min(1).max(maxLength).regex(VISIBLE, "write something that can be seen");
