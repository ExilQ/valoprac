import {initializeTheme} from './ui/theme/theme';
import {initializeLocale} from './i18n/locale';
import {lazy,Suspense} from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './app/ErrorBoundary';
import {watchStaleChunks} from './app/staleChunks';
import { App } from './app/App';
import './ui/styles.css';
import './ui/tokens.css';
import './ui/tactical.css';
initializeTheme();
watchStaleChunks();
// The engine mode is a page of its own, loaded only at /engine.
const EngineMode=lazy(()=>import('./engine-mode/EngineMode').then(m=>({default:m.EngineMode})));
const engine=/^\/engine(\.html|\/(index\.html)?)?$/.test(location.pathname);
const root=createRoot(document.getElementById('root')!);
void initializeLocale().then(()=>root.render(<ErrorBoundary>{engine?<Suspense fallback={null}><EngineMode/></Suspense>:<App/>}</ErrorBoundary>));
import './ui/premium.css';

import './ui/operator.css';

import './ui/precisionUtility.css';
import './ui/patchNotes.css';
import './ui/interfaceRefinement.css';
import './ui/designRefresh.css';
import './ui/gameLook.css';
// The letters come after the page: until then the system font stands in.
void import('./ui/fonts/fonts.css');
