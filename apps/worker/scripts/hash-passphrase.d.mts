export function hashPassphrase(passphrase: string, salt?: Uint8Array): Promise<string>;
export function matchesHash(passphrase: string, stored: string | undefined): Promise<boolean>;
