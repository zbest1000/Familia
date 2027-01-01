import { AskSheet, Button } from "../../../ui";

import { useAsk, type Asking } from "./use-ask";

/** A quiet button for something that can't be undone. It asks in a sheet, which is seen at once. */
export function AskFirst({
  open,
  label,
  title,
  text,
  yes,
  no,
  ...asking
}: Asking & {
  reload: () => Promise<void>;
  open: string;
  /** What a screen reader says for the button, if there are several alike. */
  label?: string;
  title: string;
  /** What happens. */
  text: string;
  yes: string;
  no: string;
}) {
  const { open: ask, close, yes: onYes, ...state } = useAsk(asking);
  return (
    <>
      <Button
        look="quiet"
        label={open}
        {...(label && { accessibilityLabel: label })}
        onPress={ask}
      />
      <AskSheet {...state} {...{ title, text, yes, no, onYes }} onNo={close} />
    </>
  );
}
