/**
 * All that a wallet card says about its person. Google keeps each card on its servers, and both
 * wallets copy theirs to the cloud. So this has nothing about health, no ID of ours and no
 * last name, and nothing may be added that a stranger should not read there.
 */
export type WalletCard = {
  /** The page that opens with their code. It is on the card as a QR code and as a link. */
  url: string;
  /** Null unless the person chose to have it there. */
  firstName: string | null;
};
