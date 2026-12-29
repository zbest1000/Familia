import { t } from "@familia/copy";
import { useEffect, useRef, useState } from "react";

import { usePage } from "../../../ui/page";

import type { Form } from "../../../lib/use-form";

/**
 * Saves a form with a button that is neither `SaveFoot` nor `SaveButton`, and does what they do: if
 * a field is wrong, the page goes there. `problem` names that field, for near the button.
 */
export function useSave({
  submit,
  wrong,
  problem,
}: Pick<Form<object>, "submit" | "wrong" | "problem">) {
  const { showField, labelOf } = usePage();
  const [tried, setTried] = useState(0);
  const now = useRef(wrong);
  now.current = wrong;
  useEffect(() => {
    if (tried > 0 && now.current) showField(now.current.name, now.current.problem);
  }, [tried, showField]);

  const field = wrong && (wrong.label ?? labelOf(wrong.name));
  return {
    problem:
      wrong && field ? t("en", "phone.records.fix", { field, problem: wrong.problem }) : problem,
    save: async () => {
      if (!(await submit({ quietly: true }))) setTried((times) => times + 1);
    },
  };
}
