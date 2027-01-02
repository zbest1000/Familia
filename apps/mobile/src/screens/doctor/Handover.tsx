import { t } from "@familia/copy";
import { doctorCodeInWords, type DoctorShareSecret } from "@familia/domain";
import { useState } from "react";
import { Share, View } from "react-native";

import { errand } from "../../lib/lock/away";
import { Button, Fact, Facts, Part, Problem, Text } from "../../ui";
import { CardFrame } from "../me/CardView";
import { QrCode } from "../me/QrCode";

import { styles } from "./parts";

/**
 * The link, to scan or to send, and the code, to say. Only on the screen that shows it: nothing keeps
 * them, and neither may get into a route, a log or the words of an error.
 */
export function Handover({
  secret: { url, code },
  onClose,
}: {
  secret: DoctorShareSecret;
  onClose: () => void;
}) {
  const [notShared, setNotShared] = useState(false);

  async function onShare() {
    setNotShared(false);
    try {
      // Only this excuses a moment away. The page itself doesn't: whoever picks up the phone would find
      // the link and the code together. They can be shown again after the fresh check.
      // Only the link. With the code beside it, whoever reads that message could open all of it.
      await errand(() => Share.share({ message: url }));
    } catch {
      setNotShared(true);
    }
  }

  return (
    <View style={styles.parts}>
      <View style={styles.part}>
        <Text>{t("en", "doctor.ready.scan")}</Text>
        <CardFrame>
          <QrCode text={url} label={t("en", "doctor.ready.qr")} />
        </CardFrame>
      </View>
      <Part title={t("en", "doctor.ready.code")}>
        {/* Read digit by digit, as they say it. */}
        <View accessible accessibilityLabel={[...code].join(" ")}>
          <Text variant="number">{doctorCodeInWords(code)}</Text>
        </View>
        <Text>{t("en", "doctor.ready.code.about")}</Text>
      </Part>
      <View style={styles.part}>
        <Button label={t("en", "phone.doctor.ready.share")} onPress={() => void onShare()} />
        <Problem text={notShared ? t("en", "phone.card.shareFailed") : null} />
        <Facts>
          <Fact copies name={t("en", "doctor.ready.link")} value={url} />
        </Facts>
        <Button look="second" label={t("en", "doctor.ready.close")} onPress={onClose} />
      </View>
    </View>
  );
}
