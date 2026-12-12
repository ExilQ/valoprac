import { describe, expect, it } from 'vitest';
import { MAX_SETTINGS_FILE_BYTES, acceptsSettingsFile } from '../config/valorantSettingsImport';

describe('VALORANT settings file selection', () => {
  it('accepts renamed copies of the settings file', () => {
    // Downloads and copies are renamed by the browser or the file manager.
    for (const name of ['RiotUserSettings.ini', 'riotusersettings.INI', 'RiotUserSettings (1).ini', 'RiotUserSettings - Copy.ini', 'settings.txt'])
      expect(acceptsSettingsFile({ name, size: 4096 }), name).toBe(true);
  });
  it('rejects other file types and oversized files', () => {
    expect(acceptsSettingsFile({ name: 'RiotUserSettings.ini.exe', size: 10 })).toBe(false);
    expect(acceptsSettingsFile({ name: 'crosshair.png', size: 10 })).toBe(false);
    expect(acceptsSettingsFile({ name: 'RiotUserSettings.ini', size: MAX_SETTINGS_FILE_BYTES + 1 })).toBe(false);
    expect(acceptsSettingsFile({ name: 'RiotUserSettings.ini', size: MAX_SETTINGS_FILE_BYTES })).toBe(true);
  });
});
