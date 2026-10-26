export interface GuildMember {
  id: string;
  gameName: string;
  nickname: string;
  active: boolean;
  seeds: string[];
}

export function memberDisplayName(member: GuildMember): string {
  return member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName;
}
