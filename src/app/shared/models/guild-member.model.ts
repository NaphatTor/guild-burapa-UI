export interface GuildMember {
  id: string;
  gameName: string;
  nickname: string;
  active: boolean;
  seeds: string[];
}

/** ชื่อที่แสดงของสมาชิก: ชื่อในเกม และตามด้วยชื่อเล่นในวงเล็บถ้ามี */
export function memberDisplayName(member: GuildMember): string {
  return member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName;
}
