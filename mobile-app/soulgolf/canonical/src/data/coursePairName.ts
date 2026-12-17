import { identityName } from './courseIdentity';

export function coursePairName(courseName: string) {
  const prefix = /^(.+?)\s+course\s+at\s+(.+?\b(?:golf (?:club|course|country club)|country club))$/i.exec(courseName);
  if (prefix) {
    const names = prefix[1].match(/[a-z0-9]+/gi);
    // An explicit separator or two conventional nine-hole labels distinguishes a rotation
    // from a single named course such as “Pine Hills Course at …”.
    const nineLabel = /^(?:one|two|three|four|first|second|third|north|south|east|west|[1-9])$/i;
    if (names?.length === 2 && identityName(names[0]) !== identityName(names[1]) &&
        (/[\/&]/.test(prefix[1]) || names.every(name => nineLabel.test(name)))) {
      return {facility:prefix[2],names};
    }
  }
  const match = /^(.+?\b(?:golf (?:club|course|country club)|country club))\s+(.+?)(?:\s+course)?$/i.exec(courseName);
  if (!match || /^at\s/i.test(match[2])) return undefined;
  const names = match[2].match(/[a-z0-9]+/gi);
  if (names?.length !== 2 || identityName(names[0]) === identityName(names[1])) return undefined;
  return { facility: match[1], names };
}
