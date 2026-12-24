import {BOT_MOVEMENT_STYLES,type BotMovementStyleId} from '../engine/tactical/botMovementStyles';

/**
 * Names shown on screen for styles whose engine `name` came from a real person.
 * The engine text must not change: the style object is part of the replay
 * checksum, and its id is stored in settings, replays and challenge links.
 */
const DISPLAY_NAMES:Partial<Record<BotMovementStyleId,string>>={
  something:'한 발 와이드',
  primmie:'업다운 사격',
  flashback:'앉아 무빙',
  texture:'속공 선사격',
  karon:'멈춰 앉기',
  canezerra:'흔들고 스프레이',
  poppin:'논스톱 와이드',
};
export const botStyleName=(id:BotMovementStyleId)=>DISPLAY_NAMES[id]??BOT_MOVEMENT_STYLES[id].name;
