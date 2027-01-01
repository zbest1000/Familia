// What a pretend phone says that it has: a face, a finger, or nothing.

export const AuthenticationType = { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 };
/** Face ID, until a test changes it. */
export const kinds = { list: [AuthenticationType.FACIAL_RECOGNITION] };
export const supportedAuthenticationTypesAsync = async (): Promise<number[]> => kinds.list;
