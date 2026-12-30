import { widgetPressed } from "../lib/glance/offer";

import { useGo } from "./go";
import { useOpened, type Outside } from "./open-from";

const ROUTES: Record<Outside, string> = {
  checkIn: "CheckIn",
  card: "Emergency",
  doses: "Doses",
};

/** Opens what a widget, the watch or Siri asked for, over whatever is there. It shows nothing. */
export function OpenFrom() {
  const go = useGo();
  useOpened((page, at) => {
    if (page === "doses") widgetPressed();
    // With another `asked` a check-in that is in front, and saved already, begins anew.
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    go.to(ROUTES[page], page === "checkIn" ? { asked: at } : undefined);
    return true;
  });
  return null;
}
