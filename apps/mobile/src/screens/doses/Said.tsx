import { Problem, Text } from "../../ui";

/** What became of the last tap. `useSend` has read it aloud already. */
export function Said({ said }: { said: { text: string; failed: boolean } | null }) {
  if (!said) return null;
  return said.failed ? (
    <Problem text={said.text} />
  ) : (
    <Text variant="bodySmall" strong>
      {said.text}
    </Text>
  );
}
