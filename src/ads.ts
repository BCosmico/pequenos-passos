// One AdSense ad after the sixth place card (plan 015, Ad rules). Import this only when __ADS_CLIENT__ is set.
// Nothing about the visitor is passed to Google here: no ages, favourites, location, search text or filters.
// A non-personalised ad is requested; Google's own script shows the consent message.
import css from './ads.css?inline';

type Lang = string;
const LABEL: Record<string, string> = { pt: 'Publicidade', en: 'Advertisement' };
const CARDS_BEFORE = 6;
const HEIGHT = 250; // fixed, so nothing moves when the ad arrives
const WAIT_SCRIPT = 20000; // the script never answers
const WAIT_AD = 10000; // no ad and no message
const WAIT_CHOICES = 5000;

declare global {
  interface Window { adsbygoogle?: any; googlefc?: any; __tcfapi?: (...args: any[]) => void }
}

export function createAd({ client, slot, lang }: { client: string; slot: string; lang: Lang }) {
  const element = document.createElement('li');
  element.className = 'ad';
  element.hidden = true;
  const label = document.createElement('p');
  label.className = 'ad-label';
  const ins = document.createElement('ins');
  ins.className = 'adsbygoogle';
  // Inline, as AdSense asks for a fixed-height responsive unit. No data-ad-format: "auto" changes the height.
  ins.style.cssText = `display:block;width:100%;height:${HEIGHT}px`;
  ins.dataset.adClient = client;
  ins.dataset.adSlot = slot;
  element.append(label, ins);
  const setLang = (next: Lang) => { label.textContent = LABEL[next] ?? LABEL.pt; };
  setLang(lang);
  if (!document.getElementById('ad-css')) {
    const tag = document.createElement('style');
    tag.id = 'ad-css';
    tag.textContent = css;
    document.head.append(tag);
  }

  let requested = false, scheduled = false, filled = false, closed = false, asking = false;
  let script: HTMLScriptElement | undefined, scriptFailed = false, scriptReady = false;
  let timer: number | undefined;
  const onScriptFail: (() => void)[] = [];

  // Closes the space for good. The <li> stays in the list; an ad that has not loaded loses its <ins>,
  // so that a late one cannot be shown unseen.
  function close() {
    if (filled) return;
    closed = true;
    clearTimeout(timer);
    observer.disconnect();
    // If the visitor is looking at the slot, keep its footprint until it leaves the viewport.
    const bounds = element.getBoundingClientRect();
    ins.remove();
    if (bounds.bottom <= 0 || bounds.top >= window.innerHeight || !bounds.height) {
      element.hidden = true;
      return;
    }
    element.style.height = bounds.height + 'px';
    label.hidden = true;
    const visibility = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) return;
      visibility.disconnect();
      element.hidden = true;
      element.style.height = '';
    });
    visibility.observe(element);
  }
  const arm = (ms: number) => {
    clearTimeout(timer);
    if (requested && !filled && !closed && !asking) timer = window.setTimeout(close, ms);
  };
  const observer = new MutationObserver(() => {
    const status = ins.getAttribute('data-ad-status');
    if (status === 'unfilled') close();
    else if (status) { filled = true; clearTimeout(timer); observer.disconnect(); }
  });

  const queue = () => {
    const fc = (window.googlefc ||= {});
    return (fc.callbackQueue ||= []);
  };

  // No time limit while the visitor is answering the consent message (IAB TCF events).
  function watchConsent() {
    queue().push({
      CONSENT_API_READY: () => window.__tcfapi?.('addEventListener', 2, (data: any, success: boolean) => {
        if (!success) return;
        if (data?.eventStatus === 'cmpuishown') { asking = true; clearTimeout(timer); }
        else if (data?.eventStatus === 'useractioncomplete' || data?.eventStatus === 'tcloaded') { asking = false; arm(WAIT_AD); }
      }),
    });
  }

  function loadScript() {
    if (script) return;
    (window.adsbygoogle ||= []).requestNonPersonalizedAds = 1; // before any request
    watchConsent();
    script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    script.onload = () => { scriptReady = true; arm(WAIT_AD); };
    script.onerror = () => { scriptFailed = true; close(); onScriptFail.splice(0).forEach((done) => done()); };
    document.head.append(script);
  }

  function request() {
    scheduled = false;
    // AdSense needs a visible unit with a width. If there is none yet, the next place() tries again.
    if (requested || closed || element.hidden || !element.isConnected || !ins.offsetWidth) return;
    requested = true;
    observer.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });
    loadScript();
    arm(scriptReady ? WAIT_AD : WAIT_SCRIPT);
    try { window.adsbygoogle.push({}); } catch { close(); }
  }

  return {
    element,
    setLang,
    /** Call after each list render, with the number of place cards shown. */
    place(visibleCards: number) {
      if (closed) {
        if (visibleCards < CARDS_BEFORE) element.hidden = true;
        return;
      }
      element.hidden = visibleCards < CARDS_BEFORE;
      if (!element.hidden && !requested && !scheduled) { scheduled = true; requestAnimationFrame(request); }
    },
    /** Reopens Google's consent message. Resolves false when it is not available (for example, blocked). */
    openChoices(): Promise<boolean> {
      if (scriptFailed) return Promise.resolve(false);
      loadScript(); // the visitor asked for it, even if no ad has been placed
      return new Promise((resolve) => {
        let settled = false;
        const done = (ok: boolean) => { if (!settled) { settled = true; clearTimeout(limit); resolve(ok); } };
        const limit = window.setTimeout(() => done(false), WAIT_CHOICES);
        onScriptFail.push(() => done(false));
        queue().push({
          CONSENT_API_READY: () => {
            if (settled) return; // too late: do not open a message out of nowhere
            try { window.googlefc.showRevocationMessage(); done(true); } catch { done(false); }
          },
        });
      });
    },
  };
}
