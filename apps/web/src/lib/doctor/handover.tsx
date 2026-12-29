"use client";

import { t } from "@familia/copy";
import { doctorCodeInWords, type DoctorShareSecret } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";

import { SECOND_BUTTON } from "@/lib/buttons";
import { QrCode } from "@/lib/qr-code";

/** The link, to scan or to send, and the code, to say. Only on the screen: nothing keeps them. */
export function Handover({
  secret: { url, code },
  onClose,
}: {
  secret: DoctorShareSecret;
  onClose: () => void;
}) {
  return (
    <Card className="mt-6 flex flex-col items-start gap-4">
      <Heading level={2} data-focus tabIndex={-1} className="!text-xl outline-none">
        {t("en", "doctor.ready.title")}
      </Heading>
      <Text>{t("en", "doctor.ready.scan")}</Text>
      <QrCode text={url} label={t("en", "doctor.ready.qr")} />
      <div className="flex w-full flex-col gap-1">
        <label htmlFor="doctor-link" className="text-sm font-medium">
          {t("en", "doctor.ready.link")}
        </label>
        <input
          id="doctor-link"
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
          className="min-h-11 w-full min-w-0 rounded-md border border-ink-400 bg-white px-3 py-2 text-sm"
        />
      </div>
      <div>
        <Text className="font-medium">{t("en", "doctor.ready.code")}</Text>
        <p data-testid="doctor-code" className="text-4xl font-semibold tabular-nums">
          {doctorCodeInWords(code)}
        </p>
        <Text emphasis="secondary" className="mt-1 text-sm">
          {t("en", "doctor.ready.code.about")}
        </Text>
      </div>
      <button type="button" onClick={onClose} className={SECOND_BUTTON}>
        {t("en", "doctor.ready.close")}
      </button>
    </Card>
  );
}
