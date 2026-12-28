/** A picture of one color, 160 by 100, as a photo of a card. */
export const CARD_PHOTO = {
  name: "card.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    // eslint-disable-next-line no-secrets/no-secrets -- the picture itself
    "iVBORw0KGgoAAAANSUhEUgAAAKAAAABkCAIAAACO1KzYAAAAsUlEQVR42u3RAQkAAAgEsc9jJLMZ1hoig0twS/XocbEAsAALsAALsAALMGABFmABFmABFmDAAizAAizAAizAAgxYgAVYgAVYgAUYsAALsAALsAALMGABFmABFmABFmABBizAAizAAizAAgxYgAVYgAVYgAUYsAuABViABViABViAAQuwAAuwAAuwAAMWYAEWYAEWYAEWYMACLMACLMACLMCABViABViABViAAQuwAOteC6blVBuKUyFIAAAAAElFTkSuQmCC",
    "base64",
  ),
};
