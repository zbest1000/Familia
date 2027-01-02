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
