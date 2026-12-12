import {useEffect,useRef} from 'react';
import content from '../content/search.json';

export const SITE_INTRO_ID='site-intro-title';

interface IntroHeading {closest(selector:'details'):{open:boolean}|null;scrollIntoView(options?:ScrollIntoViewOptions):void}
/** The intro sits in a collapsed guide on the home page, so a link to
 * /#site-intro-title (the static guides use one) would land on hidden content
 * that the browser cannot scroll to. Open the guide and bring the heading into view. */
export function revealTargetedIntro(heading:IntroHeading|null,hash:string){
 if(!heading||hash!=='#'+SITE_INTRO_ID)return false;
 const details=heading.closest('details');
 if(details&&!details.open)details.open=true;
 heading.scrollIntoView({block:'start'});
 return true;
}

export function SearchIntroduction(){
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  const reveal=()=>revealTargetedIntro(heading.current,window.location.hash);
  reveal();
  window.addEventListener('hashchange',reveal);
  return ()=>window.removeEventListener('hashchange',reveal);
 },[]);
 return <section className="site-intro" aria-labelledby={SITE_INTRO_ID}>
  <h2 id={SITE_INTRO_ID} ref={heading}>{content.heading}</h2>
  <p>{content.description}</p><p>{content.detail}</p>
  <h3>{content.holdAngle.heading}</h3><p>{content.holdAngle.description}</p>
  <nav aria-label="훈련 안내">{content.links.map(link=><a key={link.href} href={link.href}>{link.label}</a>)}</nav>
 </section>;
}
