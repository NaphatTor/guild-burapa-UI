import { MEMBERS } from './member';

const seenFlowerNames = new Set<string>();

export const STARTER_FLOWERS: string[] = [
  ...MEMBERS.flatMap((member) => member.seeds),
].filter((flower) => {
  const name = flower.trim().replace(/\s+/g, ' ').toLocaleLowerCase('th');
  if (seenFlowerNames.has(name)) return false;
  seenFlowerNames.add(name);
  return true;
});
