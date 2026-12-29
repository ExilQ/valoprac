import {Moon,Sun} from 'lucide-react';
import {message,useLocale} from '../../i18n/locale';
import {setThemePreference,useTheme} from './theme';

/** 13.65: one tap between the light and dark look from the top bar. "Follow the system" stays in settings. */
export function ThemeToggle(){
 useLocale();
 const theme=useTheme(),dark=theme.resolved==='dark',label=message(dark?'theme.toLight':'theme.toDark');
 return <button type="button" className="theme-toggle" aria-label={label} title={label} data-sound="nav"
  onClick={()=>setThemePreference(dark?'light':'dark')}>
  {dark?<Sun size={17} aria-hidden="true"/>:<Moon size={17} aria-hidden="true"/>}
 </button>;
}
