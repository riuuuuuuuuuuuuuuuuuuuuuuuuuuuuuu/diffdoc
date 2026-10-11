// Password-protected Word files (SPEC Stage 4 decision 47).
//
// An encrypted .docx is not a zip. Word stores it in the old Microsoft
// Compound File container (the one .doc files use), which holds the encrypted
// zip in a stream named EncryptedPackage (MS-OFFCRYPTO). This file reads the
// container's directory, and nothing else, to see whether that stream is
// there. It never tries a password and never reads the encrypted bytes.
//
// The container is a small file system: a 512-byte header, then sectors of
// 512 or 4096 bytes. The header lists the sectors of the allocation table
// (FAT), the FAT chains sectors together, and the directory is one such chain
// of 128-byte entries, each naming a stream.

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** Sector numbers at or above this are markers (end of chain, free, FAT or DIFAT sector), not sectors. */
const MAX_SECTOR = 0xfffffffa;
const END_OF_CHAIN = 0xfffffffe;
const STREAM = 2;

export const isCompoundFile = (bytes: Uint8Array) => SIGNATURE.every((b, i) => bytes[i] === b);

/**
 * True when the container's directory has a stream named EncryptedPackage,
 * false when it has none, undefined when the container cannot be read.
 * `bytes` must be the whole file. Every sector number is checked against the
 * file's length and every chain is cut off after as many steps as the file
 * has sectors, so a damaged or hostile container cannot loop.
 */
export function hasEncryptedPackage(bytes: Uint8Array): boolean | undefined {
  if (bytes.length < 512 || !isCompoundFile(bytes)) return undefined;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const shift = data.getUint16(0x1e, true);
  if (shift !== 9 && shift !== 12) return undefined;
  const size = 1 << shift;
  const sectors = Math.floor((bytes.length - 512) / size) + 1;
  const offset = (n: number) => (n < MAX_SECTOR && (n + 1) * size + size <= bytes.length ? (n + 1) * size : undefined);

  // The FAT's own sectors: 109 listed in the header, the rest in a chain of DIFAT sectors.
  const fatSectors: number[] = [];
  const fatCount = data.getUint32(0x2c, true);
  for (let k = 0; k < 109 && fatSectors.length < fatCount; k++) fatSectors.push(data.getUint32(0x4c + 4 * k, true));
  let difat = data.getUint32(0x44, true);
  for (let steps = 0; fatSectors.length < fatCount && difat < MAX_SECTOR; steps++) {
    const at = offset(difat);
    if (at === undefined || steps > sectors) return undefined;
    for (let k = 0; k < size / 4 - 1 && fatSectors.length < fatCount; k++) fatSectors.push(data.getUint32(at + 4 * k, true));
    difat = data.getUint32(at + size - 4, true);
  }
  if (fatSectors.length < fatCount) return undefined;
  const next = (n: number): number | undefined => {
    const fat = fatSectors[Math.floor(n / (size / 4))];
    const at = fat === undefined ? undefined : offset(fat);
    return at === undefined ? undefined : data.getUint32(at + 4 * (n % (size / 4)), true);
  };

  const names = new TextDecoder('utf-16le');
  let sector = data.getUint32(0x30, true);
  for (let steps = 0; sector !== END_OF_CHAIN; steps++) {
    const at = offset(sector);
    if (at === undefined || steps > sectors) return undefined;
    for (let entry = at; entry < at + size; entry += 128) {
      const length = data.getUint16(entry + 0x40, true);
      if (length < 2 || length > 64) continue;
      const name = names.decode(bytes.subarray(entry, entry + length - 2));
      if (name === 'EncryptedPackage' && bytes[entry + 0x42] === STREAM) return true;
    }
    const following = next(sector);
    if (following === undefined) return undefined;
    sector = following;
  }
  return false;
}
