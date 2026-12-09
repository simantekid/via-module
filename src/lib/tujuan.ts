import { config } from '../config/env';
import { ViaGameInputs } from '../types/via';

// Format: gameuserid|gamezoneid|gameusername (zone & username opsional).
export function hasGameSeparator(tujuan: string): boolean {
  return tujuan.includes(config.gameTujuanSeparator);
}

export function parseGameTujuan(tujuan: string): ViaGameInputs | null {
  const [userId, zoneId, username] = tujuan.split(config.gameTujuanSeparator).map((v) => v.trim());
  if (!userId) return null;
  return {
    gameuserid: userId,
    gamezoneid: zoneId ?? '',
    gameusername: username ?? '',
  };
}
