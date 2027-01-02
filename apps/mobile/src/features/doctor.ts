import { ConnectScreen } from "../screens/connect/ConnectScreen";
import { RecordsToCheckScreen } from "../screens/connect/RecordsToCheckScreen";
import { RecordToCheckScreen } from "../screens/connect/RecordToCheckScreen";
import { DoctorNewScreen } from "../screens/doctor/DoctorNewScreen";
import { DoctorNotesScreen } from "../screens/doctor/DoctorNotesScreen";
import { DoctorReadyScreen } from "../screens/doctor/DoctorReadyScreen";
import { DoctorScreen } from "../screens/doctor/DoctorScreen";
import { PacketScreen } from "../screens/doctor/PacketScreen";

import type { Feature } from "./types";

/** A summary of the records as a PDF. */
export const packet: Feature = {
  key: "packet",
  place: "records",
  title: "nav.packet",
  route: "Packet",
  screen: PacketScreen,
};

/** Never give a link for a doctor or its code to one of these in the `params`. */
export const doctor: Feature = {
  key: "doctor",
  place: "me",
  title: "doctor.title",
  route: "Doctor",
  screen: DoctorScreen,
  more: [
    { route: "DoctorNew", title: "doctor.new.title", screen: DoctorNewScreen },
    { route: "DoctorReady", title: "doctor.ready.title", screen: DoctorReadyScreen },
    { route: "DoctorNotes", title: "doctor.inbox", screen: DoctorNotesScreen },
  ],
};

/** Other health systems, and what came from them and waits to be checked. */
export const connect: Feature = {
  key: "connect",
  place: "records",
  title: "connect.title",
  route: "Connect",
  screen: ConnectScreen,
  more: [
    { route: "RecordsToCheck", title: "connect.check.title", screen: RecordsToCheckScreen },
    // What it is called only says what they do there: the record may be sensitive.
    { route: "RecordToCheck", title: "connect.one.title", screen: RecordToCheckScreen },
  ],
};
